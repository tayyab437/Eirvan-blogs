<?php
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/product-security.php';

function eirvanInquiryError(int $status, string $message): void
{
    http_response_code($status);
    echo json_encode(['error' => $message]);
    exit;
}

function eirvanValidateInquiryWebsite(string $rawUrl): ?string
{
    $trimmed = trim($rawUrl);
    if ($trimmed === '') {
        return '';
    }
    if (strlen($trimmed) > 500 || preg_match('/[\r\n\t\x00-\x1f]/', $trimmed) || !preg_match('/^https?:\/\//i', $trimmed)) {
        return null;
    }
    $parts = @parse_url($trimmed);
    if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host']) || !empty($parts['user']) || !empty($parts['pass'])) {
        return null;
    }
    $host = strtolower(trim((string)$parts['host'], '[]'));
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.localhost') || str_ends_with($host, '.local') || strpos($host, '.') === false) {
        return null;
    }
    if (filter_var($host, FILTER_VALIDATE_IP) && filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
        return null;
    }
    return $trimmed;
}

function eirvanEnforceInquiryRateLimit(?string $cacheDirOverride = null): array
{
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $hash = hash('sha256', $ip);
    $cacheDir = $cacheDirOverride !== null
        ? rtrim($cacheDirOverride, "/\\")
        : dirname(__DIR__) . '/protected-products/cache';
    $baseDir = dirname($cacheDir);
    if (
        $cacheDir === '' ||
        is_link($baseDir) ||
        is_link($cacheDir) ||
        !is_dir($cacheDir) ||
        !is_writable($cacheDir)
    ) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Sponsorship inquiry submissions are temporarily unavailable.',
        ];
    }
    $rateFile = $cacheDir . '/sponsor-inq-' . substr($hash, 0, 24) . '.json';
    if (is_link($rateFile) || (file_exists($rateFile) && (!is_file($rateFile) || !is_writable($rateFile)))) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Sponsorship inquiry submissions are temporarily unavailable.',
        ];
    }
    $now = time();
    $windowSeconds = 3600;
    $maxRequests = 5;

    $fp = @fopen($rateFile, 'c+');
    if ($fp === false) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Sponsorship inquiry submissions are temporarily unavailable.',
        ];
    }
    $result = [
        'allowed' => false,
        'status' => 503,
        'error' => 'Sponsorship inquiry submissions are temporarily unavailable.',
    ];
    try {
        if (!@flock($fp, LOCK_EX)) {
            return $result;
        }
        $raw = stream_get_contents($fp);
        if ($raw === false) {
            return $result;
        }
        $timestamps = [];
        if ($raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                foreach ($decoded as $ts) {
                    if (is_int($ts) && $ts >= ($now - $windowSeconds)) {
                        $timestamps[] = $ts;
                    }
                }
            }
        }
        if (count($timestamps) >= $maxRequests) {
            $result = [
                'allowed' => false,
                'status' => 429,
                'error' => 'Inquiry submission limit reached for this hour. Please try again later.',
            ];
        } else {
            $timestamps[] = $now;
            $encoded = json_encode($timestamps);
            if (
                $encoded === false ||
                !@ftruncate($fp, 0) ||
                !@rewind($fp) ||
                @fwrite($fp, $encoded) !== strlen($encoded) ||
                !@fflush($fp)
            ) {
                return [
                    'allowed' => false,
                    'status' => 503,
                    'error' => 'Sponsorship inquiry submissions are temporarily unavailable.',
                ];
            }
            @chmod($rateFile, 0640);
            $result = ['allowed' => true, 'status' => 200, 'error' => ''];
        }
    } finally {
        @flock($fp, LOCK_UN);
        @fclose($fp);
    }
    return $result;
}

$rateResult = eirvanEnforceInquiryRateLimit();
if (empty($rateResult['allowed'])) {
    eirvanInquiryError(
        (int)($rateResult['status'] ?? 503),
        (string)($rateResult['error'] ?? 'Sponsorship inquiry submissions are temporarily unavailable.')
    );
}

$rawBody = file_get_contents('php://input');
$input = is_string($rawBody) ? json_decode($rawBody, true) : null;
if (!is_array($input)) {
    eirvanInquiryError(400, 'Invalid JSON request payload.');
}

if (!empty($input['honeypot']) && trim((string)$input['honeypot']) !== '') {
    eirvanInquiryError(400, 'Automated submission rejected.');
}

$companyName = trim((string)($input['companyName'] ?? ''));
$contactName = trim((string)($input['contactName'] ?? ''));
$contactEmail = strtolower(trim((string)($input['contactEmail'] ?? '')));
$websiteRaw = trim((string)($input['websiteUrl'] ?? ''));
$campaignType = trim((string)($input['campaignType'] ?? ''));
$budgetRange = trim((string)($input['budgetRange'] ?? ''));
$goals = trim((string)($input['goals'] ?? ''));
$message = trim((string)($input['message'] ?? ''));

if (strlen($companyName) < 2 || strlen($companyName) > 140) {
    eirvanInquiryError(400, 'Company or brand name must be between 2 and 140 characters.');
}
if (strlen($contactName) < 2 || strlen($contactName) > 120) {
    eirvanInquiryError(400, 'Contact person name must be between 2 and 120 characters.');
}
if (strlen($contactEmail) > 254 || !filter_var($contactEmail, FILTER_VALIDATE_EMAIL)) {
    eirvanInquiryError(400, 'Please enter a valid contact email address.');
}

$websiteUrl = eirvanValidateInquiryWebsite($websiteRaw);
if ($websiteUrl === null) {
    eirvanInquiryError(400, 'Website URL must use https:// or http:// and point to a public domain.');
}

if (strlen($campaignType) < 2 || strlen($campaignType) > 120) {
    eirvanInquiryError(400, 'Desired campaign type is required.');
}
if (strlen($goals) > 500) {
    eirvanInquiryError(400, 'Campaign goals cannot exceed 500 characters.');
}
if (strlen($message) < 10 || strlen($message) > 3000) {
    eirvanInquiryError(400, 'Inquiry message must be between 10 and 3000 characters.');
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    eirvanInquiryError(500, 'Firebase configuration not available.');
}

$inquiryId = 'spinq_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(5));
$nowIso = gmdate('Y-m-d\TH:i:s\Z');

$fields = [
    'id' => ['stringValue' => $inquiryId],
    'companyName' => ['stringValue' => $companyName],
    'contactName' => ['stringValue' => $contactName],
    'contactEmail' => ['stringValue' => $contactEmail],
    'campaignType' => ['stringValue' => $campaignType],
    'goals' => ['stringValue' => $goals],
    'message' => ['stringValue' => $message],
    'status' => ['stringValue' => 'new'],
    'createdAt' => ['stringValue' => $nowIso],
    'updatedAt' => ['stringValue' => $nowIso],
];
if ($websiteUrl !== '') {
    $fields['websiteUrl'] = ['stringValue' => $websiteUrl];
}
if ($budgetRange !== '') {
    $fields['budgetRange'] = ['stringValue' => substr($budgetRange, 0, 80)];
}

$writeUrl = sprintf(
    'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/sponsorshipInquiries?documentId=%s&key=%s',
    rawurlencode($cfg['projectId']),
    rawurlencode($cfg['firestoreDatabaseId']),
    rawurlencode($inquiryId),
    rawurlencode($cfg['apiKey'])
);

$res = eirvanHttpRequest(
    'POST',
    $writeUrl,
    ['Content-Type: application/json'],
    (string)json_encode(['fields' => $fields]),
    5
);

if ($res['status'] < 200 || $res['status'] >= 300) {
    eirvanInquiryError(502, 'Unable to record sponsorship inquiry right now.');
}

http_response_code(201);
echo json_encode([
    'ok' => true,
    'inquiryId' => $inquiryId,
    'createdAt' => $nowIso,
]);
