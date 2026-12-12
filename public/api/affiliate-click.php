<?php
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/product-security.php';

function eirvanAffiliateSendError(int $status, string $message): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message]);
    exit;
}

function eirvanIsValidExternalAffiliateUrl(string $rawUrl): ?string
{
    $trimmed = trim($rawUrl);
    if ($trimmed === '' || strlen($trimmed) > 2000) {
        return null;
    }
    if (preg_match('/[\r\n\t\x00-\x1f]/', $trimmed)) {
        return null;
    }
    if (!preg_match('/^https?:\/\//i', $trimmed)) {
        return null;
    }
    $parts = @parse_url($trimmed);
    if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
        return null;
    }
    $scheme = strtolower((string)$parts['scheme']);
    if ($scheme !== 'https' && $scheme !== 'http') {
        return null;
    }
    if (!empty($parts['user']) || !empty($parts['pass'])) {
        return null;
    }
    $host = strtolower(trim((string)$parts['host'], '[]'));
    if (
        $host === '' ||
        $host === 'localhost' ||
        str_ends_with($host, '.localhost') ||
        str_ends_with($host, '.local') ||
        str_ends_with($host, '.internal') ||
        strpos($host, '.') === false
    ) {
        return null;
    }
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        if (
            filter_var(
                $host,
                FILTER_VALIDATE_IP,
                FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
            ) === false
        ) {
            return null;
        }
    }
    return $trimmed;
}

function eirvanEnforceAffiliateRateLimit(?string $cacheDirOverride = null): array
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
            'error' => 'Affiliate tracking is temporarily unavailable.',
        ];
    }
    $rateFile = $cacheDir . '/aff-rate-' . substr($hash, 0, 24) . '.json';
    if (is_link($rateFile) || (file_exists($rateFile) && (!is_file($rateFile) || !is_writable($rateFile)))) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Affiliate tracking is temporarily unavailable.',
        ];
    }
    $now = time();
    $windowSeconds = 60;
    $maxRequests = 90;

    $fp = @fopen($rateFile, 'c+');
    if ($fp === false) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Affiliate tracking is temporarily unavailable.',
        ];
    }
    $result = [
        'allowed' => false,
        'status' => 503,
        'error' => 'Affiliate tracking is temporarily unavailable.',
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
                'error' => 'Too many requests. Please try again shortly.',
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
                    'error' => 'Affiliate tracking is temporarily unavailable.',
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

function eirvanFetchFirestoreSingleDoc(array $cfg, string $collection, string $docId): ?array
{
    $safeId = eirvanSanitizeSafeId($docId);
    if ($safeId === '') {
        return null;
    }
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/%s/%s?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($collection),
        rawurlencode($safeId),
        rawurlencode($cfg['apiKey'])
    );
    $res = eirvanHttpRequest('GET', $url, ['Accept: application/json'], null, 5);
    if ($res['status'] === 200 && $res['body'] !== '') {
        $doc = json_decode($res['body'], true);
        if (is_array($doc) && !empty($doc['fields'])) {
            return eirvanDecodeFsDocument($doc);
        }
    }
    return null;
}

$rateResult = eirvanEnforceAffiliateRateLimit();
if (empty($rateResult['allowed'])) {
    eirvanAffiliateSendError(
        (int)($rateResult['status'] ?? 503),
        (string)($rateResult['error'] ?? 'Affiliate tracking is temporarily unavailable.')
    );
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    eirvanAffiliateSendError(500, 'Firebase configuration not available.');
}

$input = [];
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $rawBody = file_get_contents('php://input');
    $decoded = is_string($rawBody) ? json_decode($rawBody, true) : null;
    if (is_array($decoded)) {
        $input = $decoded;
    }
} else {
    $input = $_GET;
}

$productId = eirvanSanitizeSafeId((string)($input['productId'] ?? ''));
$offerId = eirvanSanitizeSafeId((string)($input['offerId'] ?? ''));
$articleId = eirvanSanitizeSafeId((string)($input['articleId'] ?? ''));
$placement = preg_replace('/[^a-zA-Z0-9_-]/', '', substr((string)($input['placement'] ?? ''), 0, 64));
$template = preg_replace('/[^a-zA-Z0-9_-]/', '', substr((string)($input['template'] ?? ''), 0, 64));
$rawSource = trim((string)($input['source'] ?? ($_SERVER['REQUEST_METHOD'] === 'GET' ? 'redirect' : 'article')));
$allowedSources = ['article', 'store', 'product-detail', 'redirect'];
$source = in_array($rawSource, $allowedSources, true) ? $rawSource : 'article';
$mode = ((string)($input['mode'] ?? ($_SERVER['REQUEST_METHOD'] === 'GET' ? 'go' : 'track'))) === 'track' ? 'track' : 'go';

if ($productId === '' || $offerId === '') {
    eirvanAffiliateSendError(400, 'Valid productId and offerId parameters are required.');
}

// Resolve product & offer directly from Firestore (never trusts any URL parameter in request)
$product = eirvanFetchFirestoreSingleDoc($cfg, 'affiliateProducts', $productId);
if ($product === null || ($product['status'] ?? 'draft') !== 'published') {
    eirvanAffiliateSendError(404, 'Affiliate product is unavailable.');
}

$offer = eirvanFetchFirestoreSingleDoc($cfg, 'affiliateOffers', $offerId);
if (
    $offer === null ||
    ($offer['productId'] ?? '') !== $productId ||
    empty($offer['isActive'])
) {
    eirvanAffiliateSendError(404, 'Affiliate offer is inactive or unavailable.');
}

$platformId = eirvanSanitizeSafeId((string)($offer['platformId'] ?? ''));
if ($platformId === '') {
    eirvanAffiliateSendError(400, 'Offer marketplace platform is misconfigured.');
}

$verifiedUrl = eirvanIsValidExternalAffiliateUrl((string)($offer['affiliateUrl'] ?? ''));
if ($verifiedUrl === null) {
    eirvanAffiliateSendError(400, 'Affiliate destination URL failed security validation.');
}

$clickId = 'clk_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(5));
$createdAt = gmdate('Y-m-d\TH:i:s\Z');

$fields = [
    'id' => ['stringValue' => $clickId],
    'productId' => ['stringValue' => $productId],
    'platformId' => ['stringValue' => $platformId],
    'offerId' => ['stringValue' => $offerId],
    'source' => ['stringValue' => $source],
    'createdAt' => ['stringValue' => $createdAt],
];
if ($articleId !== '') {
    $fields['articleId'] = ['stringValue' => $articleId];
}
if ($placement !== '') {
    $fields['placement'] = ['stringValue' => $placement];
}
if ($template !== '') {
    $fields['template'] = ['stringValue' => $template];
}

$writeUrl = sprintf(
    'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/affiliateClicks?documentId=%s&key=%s',
    rawurlencode($cfg['projectId']),
    rawurlencode($cfg['firestoreDatabaseId']),
    rawurlencode($clickId),
    rawurlencode($cfg['apiKey'])
);

$encodedClickBody = json_encode(['fields' => $fields]);
if ($encodedClickBody === false) {
    eirvanAffiliateSendError(500, 'Unable to prepare affiliate click record.');
}

$writeRes = eirvanHttpRequest(
    'POST',
    $writeUrl,
    ['Content-Type: application/json', 'Accept: application/json'],
    $encodedClickBody,
    3
);

$writeStatus = (int)($writeRes['status'] ?? 0);
$writeBody = (string)($writeRes['body'] ?? '');
$writeDecoded = $writeBody !== '' ? json_decode($writeBody, true) : null;
$expectedDocSuffix = '/documents/affiliateClicks/' . $clickId;
$writeAccepted =
    $writeStatus >= 200 &&
    $writeStatus < 300 &&
    is_array($writeDecoded) &&
    !empty($writeDecoded['name']) &&
    is_string($writeDecoded['name']) &&
    str_ends_with($writeDecoded['name'], $expectedDocSuffix) &&
    !empty($writeDecoded['fields']) &&
    is_array($writeDecoded['fields']);

if ($mode === 'track' || $_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!$writeAccepted) {
        eirvanAffiliateSendError(502, 'Unable to record affiliate click right now.');
    }
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok' => true,
        'clickId' => $clickId,
        'createdAt' => $createdAt,
    ]);
    exit;
}

header('Location: ' . $verifiedUrl, true, 302);
exit;
