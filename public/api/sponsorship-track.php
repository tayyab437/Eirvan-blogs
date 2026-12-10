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

function eirvanSponsorshipTrackError(int $status, string $message): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message]);
    exit;
}

function eirvanIsValidPublicTargetUrl(string $rawUrl): ?string
{
    $trimmed = trim($rawUrl);
    if ($trimmed === '' || strlen($trimmed) > 2000 || preg_match('/[\r\n\t\x00-\x1f]/', $trimmed)) {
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
        if (filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
            return null;
        }
    }
    return $trimmed;
}

function eirvanEnforceSponsorTrackRateLimit(?string $cacheDirOverride = null): array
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
            'error' => 'Sponsorship tracking is temporarily unavailable.',
        ];
    }
    $rateFile = $cacheDir . '/sponsor-track-' . substr($hash, 0, 24) . '.json';
    if (is_link($rateFile) || (file_exists($rateFile) && (!is_file($rateFile) || !is_writable($rateFile)))) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Sponsorship tracking is temporarily unavailable.',
        ];
    }
    $now = time();
    $windowSeconds = 60;
    $maxRequests = 120;

    $fp = @fopen($rateFile, 'c+');
    if ($fp === false) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Sponsorship tracking is temporarily unavailable.',
        ];
    }
    $result = [
        'allowed' => false,
        'status' => 503,
        'error' => 'Sponsorship tracking is temporarily unavailable.',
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
                    'error' => 'Sponsorship tracking is temporarily unavailable.',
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

function eirvanFetchSponsorDoc(array $cfg, string $collection, string $docId): ?array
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

function eirvanIsSponsorScheduleActive(?string $startDate, ?string $endDate): bool
{
    $now = time();
    if ($startDate !== null && trim($startDate) !== '') {
        $startTs = strtotime($startDate);
        if ($startTs !== false && $startTs > $now) {
            return false;
        }
    }
    if ($endDate !== null && trim($endDate) !== '') {
        $endTs = strtotime($endDate);
        if ($endTs !== false && $endTs < $now) {
            return false;
        }
    }
    return true;
}

$rateResult = eirvanEnforceSponsorTrackRateLimit();
if (empty($rateResult['allowed'])) {
    eirvanSponsorshipTrackError(
        (int)($rateResult['status'] ?? 503),
        (string)($rateResult['error'] ?? 'Sponsorship tracking is temporarily unavailable.')
    );
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    eirvanSponsorshipTrackError(500, 'Firebase configuration not available.');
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

$campaignId = eirvanSanitizeSafeId((string)($input['campaignId'] ?? ''));
$placementId = eirvanSanitizeSafeId((string)($input['placementId'] ?? ''));
$sponsoredProductId = eirvanSanitizeSafeId((string)($input['sponsoredProductId'] ?? ''));
$articleId = eirvanSanitizeSafeId((string)($input['articleId'] ?? ''));
$placementSlot = preg_replace('/[^a-zA-Z0-9_-]/', '', substr((string)($input['placementSlot'] ?? ''), 0, 64));

$allowedTypes = ['impression', 'click', 'article_view', 'product_click'];
$rawType = trim((string)($input['eventType'] ?? ($_SERVER['REQUEST_METHOD'] === 'GET' ? 'click' : 'impression')));
$eventType = in_array($rawType, $allowedTypes, true) ? $rawType : '';

$allowedSources = ['homepage', 'article', 'store', 'advertise', 'redirect'];
$rawSource = trim((string)($input['source'] ?? ($_SERVER['REQUEST_METHOD'] === 'GET' ? 'redirect' : 'homepage')));
$source = in_array($rawSource, $allowedSources, true) ? $rawSource : 'homepage';

$mode = ((string)($input['mode'] ?? ($_SERVER['REQUEST_METHOD'] === 'GET' ? 'go' : 'track'))) === 'track' ? 'track' : 'go';

if ($campaignId === '' || $eventType === '') {
    eirvanSponsorshipTrackError(400, 'Valid campaignId and eventType parameters are required.');
}

$campaign = eirvanFetchSponsorDoc($cfg, 'sponsorshipCampaigns', $campaignId);
if (
    $campaign === null ||
    ($campaign['status'] ?? 'draft') !== 'active' ||
    !eirvanIsSponsorScheduleActive($campaign['startDate'] ?? null, $campaign['endDate'] ?? null)
) {
    eirvanSponsorshipTrackError(404, 'Sponsorship campaign is inactive or unavailable.');
}

$resolvedTargetUrl = (string)($campaign['targetUrl'] ?? '');
$advertiserId = eirvanSanitizeSafeId((string)($campaign['advertiserId'] ?? ''));

if ($placementId !== '') {
    $placement = eirvanFetchSponsorDoc($cfg, 'sponsoredPlacements', $placementId);
    if (
        $placement === null ||
        ($placement['campaignId'] ?? '') !== $campaignId ||
        ($placement['status'] ?? 'draft') !== 'active' ||
        !eirvanIsSponsorScheduleActive($placement['startDate'] ?? null, $placement['endDate'] ?? null)
    ) {
        eirvanSponsorshipTrackError(404, 'Sponsored placement is inactive or unavailable.');
    }
    if (!empty($placement['targetUrl'])) {
        $resolvedTargetUrl = (string)$placement['targetUrl'];
    }
    if ($placementSlot === '' && !empty($placement['slot'])) {
        $placementSlot = preg_replace('/[^a-zA-Z0-9_-]/', '', substr((string)$placement['slot'], 0, 64));
    }
}

if ($sponsoredProductId !== '') {
    $spProduct = eirvanFetchSponsorDoc($cfg, 'sponsoredProducts', $sponsoredProductId);
    if (
        $spProduct === null ||
        ($spProduct['campaignId'] ?? '') !== $campaignId ||
        ($spProduct['status'] ?? 'draft') !== 'published' ||
        !eirvanIsSponsorScheduleActive($spProduct['startDate'] ?? null, $spProduct['endDate'] ?? null)
    ) {
        eirvanSponsorshipTrackError(404, 'Sponsored product is inactive or unavailable.');
    }
    if ($placementId === '' && !empty($spProduct['targetUrl'])) {
        $resolvedTargetUrl = (string)$spProduct['targetUrl'];
    }
}

$verifiedUrl = eirvanIsValidPublicTargetUrl($resolvedTargetUrl);
if ($mode === 'go' && $verifiedUrl === null) {
    eirvanSponsorshipTrackError(400, 'Sponsored destination URL failed validation.');
}

$eventId = 'spev_' . base_convert((string)time(), 10, 36) . '_' . bin2hex(random_bytes(5));
$createdAt = gmdate('Y-m-d\TH:i:s\Z');

$fields = [
    'id' => ['stringValue' => $eventId],
    'eventType' => ['stringValue' => $eventType],
    'campaignId' => ['stringValue' => $campaignId],
    'source' => ['stringValue' => $source],
    'createdAt' => ['stringValue' => $createdAt],
];
if ($advertiserId !== '') {
    $fields['advertiserId'] = ['stringValue' => $advertiserId];
}
if ($placementId !== '') {
    $fields['placementId'] = ['stringValue' => $placementId];
}
if ($placementSlot !== '') {
    $fields['placementSlot'] = ['stringValue' => $placementSlot];
}
if ($articleId !== '') {
    $fields['articleId'] = ['stringValue' => $articleId];
}
if ($sponsoredProductId !== '') {
    $fields['sponsoredProductId'] = ['stringValue' => $sponsoredProductId];
}

$writeUrl = sprintf(
    'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/sponsorshipEvents?documentId=%s&key=%s',
    rawurlencode($cfg['projectId']),
    rawurlencode($cfg['firestoreDatabaseId']),
    rawurlencode($eventId),
    rawurlencode($cfg['apiKey'])
);

$encodedEventBody = json_encode(['fields' => $fields]);
if ($encodedEventBody === false) {
    eirvanSponsorshipTrackError(500, 'Unable to prepare sponsorship event.');
}

$writeRes = eirvanHttpRequest(
    'POST',
    $writeUrl,
    ['Content-Type: application/json', 'Accept: application/json'],
    $encodedEventBody,
    5
);

$writeStatus = (int)($writeRes['status'] ?? 0);
$writeBody = (string)($writeRes['body'] ?? '');
$writeDecoded = $writeBody !== '' ? json_decode($writeBody, true) : null;
$expectedDocSuffix = '/documents/sponsorshipEvents/' . $eventId;
$writeAccepted =
    $writeStatus >= 200 &&
    $writeStatus < 300 &&
    is_array($writeDecoded) &&
    !empty($writeDecoded['name']) &&
    is_string($writeDecoded['name']) &&
    str_ends_with($writeDecoded['name'], $expectedDocSuffix) &&
    !empty($writeDecoded['fields']) &&
    is_array($writeDecoded['fields']);

if (!$writeAccepted) {
    eirvanSponsorshipTrackError(502, 'Unable to record sponsorship event right now.');
}

if ($mode === 'track' || $_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok' => true,
        'eventId' => $eventId,
        'createdAt' => $createdAt,
    ]);
    exit;
}

header('Location: ' . $verifiedUrl, true, 302);
exit;
