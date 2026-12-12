<?php
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/product-security.php';

function eirvanNewsletterJsonError(int $status, string $message, bool $smtpConfigured = false): void
{
    header('Content-Type: application/json; charset=utf-8');
    http_response_code($status);
    echo json_encode([
        'ok' => false,
        'emailDelivered' => false,
        'smtpConfigured' => $smtpConfigured,
        'error' => $message,
    ]);
    exit;
}

function eirvanNewsletterEscapeCsvCell(string $value): string
{
    $normalized = preg_replace('/[\r\n]+/', ' ', $value) ?? '';
    if ($normalized !== '' && in_array($normalized[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
        $normalized = "'" . $normalized;
    }
    if (preg_match('/[,"\n\r]/', $normalized)) {
        return '"' . str_replace('"', '""', $normalized) . '"';
    }
    return $normalized;
}

function eirvanEnforceNewsletterRateLimit(?string $cacheDirOverride = null): array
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
            'error' => 'Newsletter requests are temporarily unavailable.',
        ];
    }

    $rateFile = $cacheDir . '/newsletter-' . substr($hash, 0, 24) . '.json';
    if (is_link($rateFile) || (file_exists($rateFile) && (!is_file($rateFile) || !is_writable($rateFile)))) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Newsletter requests are temporarily unavailable.',
        ];
    }

    $now = time();
    $windowSeconds = 3600;
    $maxRequests = 12;

    $fp = @fopen($rateFile, 'c+');
    if ($fp === false) {
        return [
            'allowed' => false,
            'status' => 503,
            'error' => 'Newsletter requests are temporarily unavailable.',
        ];
    }

    $result = [
        'allowed' => false,
        'status' => 503,
        'error' => 'Newsletter requests are temporarily unavailable.',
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
                'error' => 'Newsletter request limit reached for this hour. Please try again later.',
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
                    'error' => 'Newsletter requests are temporarily unavailable.',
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

function eirvanNormalizeNewsletterEmail(string $rawEmail): ?string
{
    $email = strtolower(trim($rawEmail));
    if (
        $email === '' ||
        strlen($email) > 254 ||
        preg_match('/[\r\n\t\x00-\x1f]/', $email) ||
        !filter_var($email, FILTER_VALIDATE_EMAIL)
    ) {
        return null;
    }
    return $email;
}

function eirvanFetchCommunitySettingsState(array $cfg): array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/communitySettings/global?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $res = eirvanHttpRequest('GET', $url, ['Accept: application/json'], null, 5);
    if ($res['status'] === 200 && $res['body'] !== '') {
        $doc = json_decode($res['body'], true);
        if (is_array($doc) && !empty($doc['fields']) && is_array($doc['fields'])) {
            $fields = $doc['fields'];
            return [
                'newsletterEnabled' => !isset($fields['newsletterEnabled']['booleanValue']) || (bool)$fields['newsletterEnabled']['booleanValue'],
                'smtpConfigured' => isset($fields['smtpConfigured']['booleanValue']) && (bool)$fields['smtpConfigured']['booleanValue'],
            ];
        }
    }
    return [
        'newsletterEnabled' => true,
        'smtpConfigured' => false,
    ];
}

function eirvanFsStringArrayField(array $items): array
{
    $values = [];
    $seen = [];
    foreach ($items as $item) {
        if (!is_string($item)) {
            continue;
        }
        $clean = trim(strip_tags($item));
        $clean = substr(preg_replace('/\s+/', ' ', $clean) ?? '', 0, 60);
        if ($clean === '' || isset($seen[$clean])) {
            continue;
        }
        $seen[$clean] = true;
        $values[] = ['stringValue' => $clean];
        if (count($values) >= 10) {
            break;
        }
    }
    return ['arrayValue' => count($values) > 0 ? ['values' => $values] : new stdClass()];
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    eirvanNewsletterJsonError(500, 'Firebase configuration not available.');
}

// Admin-only CSV Export (GET ?action=export)
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $action = (string)($_GET['action'] ?? '');
    if ($action !== 'export') {
        eirvanNewsletterJsonError(400, 'Unsupported newsletter query action.');
    }

    $claims = eirvanRequireVerifiedAdmin($cfg);

    $baseDocUrl = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/newsletterSubscribers?pageSize=500',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId'])
    );
    $res = eirvanHttpRequest(
        'GET',
        $baseDocUrl,
        [
            'Authorization: Bearer ' . $claims['idToken'],
            'Accept: application/json',
        ],
        null,
        8
    );

    if ($res['status'] < 200 || $res['status'] >= 300) {
        eirvanNewsletterJsonError(502, 'Unable to read newsletter subscribers from Firestore.');
    }

    $decoded = json_decode($res['body'], true);
    $docs = is_array($decoded['documents'] ?? null) ? $decoded['documents'] : [];

    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="eirvan-newsletter-subscribers.csv"');

    $lines = [];
    $lines[] = implode(',', [
        'id',
        'email',
        'status',
        'verified',
        'consentGranted',
        'source',
        'preferredTopics',
        'createdAt',
        'confirmedAt',
        'unsubscribedAt',
    ]);

    foreach ($docs as $doc) {
        if (!is_array($doc) || !is_array($doc['fields'] ?? null)) {
            continue;
        }
        $f = $doc['fields'];
        $nameParts = explode('/', (string)($doc['name'] ?? ''));
        $docId = (string)end($nameParts);
        $topics = [];
        if (isset($f['preferredTopics']['arrayValue']['values']) && is_array($f['preferredTopics']['arrayValue']['values'])) {
            foreach ($f['preferredTopics']['arrayValue']['values'] as $tv) {
                if (isset($tv['stringValue']) && is_string($tv['stringValue'])) {
                    $topics[] = $tv['stringValue'];
                }
            }
        }
        $lines[] = implode(',', [
            eirvanNewsletterEscapeCsvCell((string)($f['id']['stringValue'] ?? $docId)),
            eirvanNewsletterEscapeCsvCell((string)($f['email']['stringValue'] ?? '')),
            eirvanNewsletterEscapeCsvCell((string)($f['status']['stringValue'] ?? 'pending')),
            !empty($f['verified']['booleanValue']) ? 'true' : 'false',
            !empty($f['consentGranted']['booleanValue']) ? 'true' : 'false',
            eirvanNewsletterEscapeCsvCell((string)($f['source']['stringValue'] ?? 'modal')),
            eirvanNewsletterEscapeCsvCell(implode(' | ', $topics)),
            eirvanNewsletterEscapeCsvCell((string)($f['createdAt']['stringValue'] ?? '')),
            eirvanNewsletterEscapeCsvCell((string)($f['confirmedAt']['stringValue'] ?? '')),
            eirvanNewsletterEscapeCsvCell((string)($f['unsubscribedAt']['stringValue'] ?? '')),
        ]);
    }

    echo implode("\n", $lines);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    eirvanNewsletterJsonError(405, 'Method not allowed.');
}

header('Content-Type: application/json; charset=utf-8');

$rateResult = eirvanEnforceNewsletterRateLimit();
if (empty($rateResult['allowed'])) {
    eirvanNewsletterJsonError(
        (int)($rateResult['status'] ?? 503),
        (string)($rateResult['error'] ?? 'Newsletter requests are temporarily unavailable.')
    );
}

$rawBody = file_get_contents('php://input');
$input = is_string($rawBody) ? json_decode($rawBody, true) : null;
if (!is_array($input)) {
    eirvanNewsletterJsonError(400, 'Invalid JSON payload.');
}

if (!empty($input['honeypot']) && trim((string)$input['honeypot']) !== '') {
    eirvanNewsletterJsonError(400, 'Automated submission rejected.');
}

$settingsState = eirvanFetchCommunitySettingsState($cfg);
$smtpConfigured = (bool)$settingsState['smtpConfigured'];
$action = strtolower(trim((string)($input['action'] ?? 'subscribe')));

$fsDocBase = sprintf(
    'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents',
    rawurlencode($cfg['projectId']),
    rawurlencode($cfg['firestoreDatabaseId'])
);

if ($action === 'subscribe') {
    if (empty($settingsState['newsletterEnabled'])) {
        eirvanNewsletterJsonError(403, 'Newsletter signups are currently paused.', $smtpConfigured);
    }

    $email = eirvanNormalizeNewsletterEmail((string)($input['email'] ?? ''));
    if ($email === null) {
        eirvanNewsletterJsonError(400, 'Please provide a valid email address.', $smtpConfigured);
    }
    if (($input['consentGranted'] ?? false) !== true) {
        eirvanNewsletterJsonError(400, 'Explicit subscription consent confirmation is required.', $smtpConfigured);
    }

    $allowedSources = ['modal', 'footer', 'account', 'article'];
    $rawSource = trim((string)($input['source'] ?? 'modal'));
    $source = in_array($rawSource, $allowedSources, true) ? $rawSource : 'modal';

    $consentStatement = trim(strip_tags((string)($input['consentStatement'] ?? 'I consent to receive EIRVAN editorial dispatches and occasional sponsor updates.')));
    $consentStatement = substr(preg_replace('/\s+/', ' ', $consentStatement) ?? '', 0, 300);
    if ($consentStatement === '') {
        $consentStatement = 'I consent to receive EIRVAN editorial dispatches and occasional sponsor updates.';
    }

    $topicsRaw = is_array($input['preferredTopics'] ?? null) ? $input['preferredTopics'] : [];
    $uidRaw = trim((string)($input['uid'] ?? ''));
    $uidClean = preg_match('/^[a-zA-Z0-9_-]{1,128}$/', $uidRaw) ? $uidRaw : '';

    $emailHash = hash('sha256', $email);
    $verifyTokenHash = hash('sha256', bin2hex(random_bytes(32)));
    $unsubTokenHash = hash('sha256', bin2hex(random_bytes(32)));
    $nowIso = gmdate('Y-m-d\TH:i:s\Z');

    $fields = [
        'id' => ['stringValue' => $emailHash],
        'email' => ['stringValue' => $email],
        'emailHash' => ['stringValue' => $emailHash],
        'status' => ['stringValue' => 'pending'],
        'verified' => ['booleanValue' => false],
        'consentGranted' => ['booleanValue' => true],
        'consentStatement' => ['stringValue' => $consentStatement],
        'source' => ['stringValue' => $source],
        'preferredTopics' => eirvanFsStringArrayField($topicsRaw),
        'verificationTokenHash' => ['stringValue' => $verifyTokenHash],
        'unsubscribeTokenHash' => ['stringValue' => $unsubTokenHash],
        'createdAt' => ['stringValue' => $nowIso],
        'updatedAt' => ['stringValue' => $nowIso],
    ];
    if ($uidClean !== '') {
        $fields['uid'] = ['stringValue' => $uidClean];
    }

    $createUrl = $fsDocBase . '/newsletterSubscribers?documentId=' . rawurlencode($emailHash) . '&key=' . rawurlencode($cfg['apiKey']);
    $res = eirvanHttpRequest(
        'POST',
        $createUrl,
        ['Content-Type: application/json'],
        (string)json_encode(['fields' => $fields]),
        6
    );

    if ($res['status'] === 409) {
        // Non-enumerating response: never disclose existing subscriber state
        http_response_code(200);
        echo json_encode([
            'ok' => true,
            'status' => 'pending',
            'subscriberId' => $emailHash,
            'emailDelivered' => false,
            'smtpConfigured' => $smtpConfigured,
            'message' => $smtpConfigured
                ? 'Subscription request processed. If eligible, check your inbox or sign in on /account to manage preferences.'
                : 'Subscription request recorded. Outbound email delivery (SMTP/ESP) is not configured on this server; signed-in readers can manage status on /account.',
        ]);
        exit;
    }

    if ($res['status'] < 200 || $res['status'] >= 300) {
        eirvanNewsletterJsonError(502, 'Unable to record newsletter subscription right now.', $smtpConfigured);
    }

    http_response_code(201);
    echo json_encode([
        'ok' => true,
        'status' => 'pending',
        'subscriberId' => $emailHash,
        'emailDelivered' => false,
        'smtpConfigured' => $smtpConfigured,
        'message' => $smtpConfigured
            ? 'Pending subscription created. Outbound email dispatch adapter must be hooked to send confirmation links.'
            : 'Pending subscription recorded securely. Outbound confirmation emails are not sent because SMTP/ESP delivery is not configured on this server.',
    ]);
    exit;
}

if ($action === 'confirm' || $action === 'unsubscribe') {
    $id = strtolower(trim((string)($input['id'] ?? '')));
    $token = trim((string)($input['token'] ?? ''));

    if (!preg_match('/^[a-f0-9]{64}$/', $id) || strlen($token) < 16 || strlen($token) > 256) {
        eirvanNewsletterJsonError(400, 'Invalid subscriber identifier or token.', $smtpConfigured);
    }

    $tokenProofHash = hash('sha256', $token);
    $nowIso = gmdate('Y-m-d\TH:i:s\Z');

    if ($action === 'confirm') {
        $rotatedVerifyHash = hash('sha256', 'consumed:' . bin2hex(random_bytes(32)));
        $maskParams = implode('&', [
            'updateMask.fieldPaths=status',
            'updateMask.fieldPaths=verified',
            'updateMask.fieldPaths=confirmedAt',
            'updateMask.fieldPaths=updatedAt',
            'updateMask.fieldPaths=tokenProofHash',
            'updateMask.fieldPaths=verificationTokenHash',
            'currentDocument.exists=true',
            'key=' . rawurlencode($cfg['apiKey']),
        ]);
        $patchUrl = $fsDocBase . '/newsletterSubscribers/' . rawurlencode($id) . '?' . $maskParams;
        $patchBody = [
            'fields' => [
                'status' => ['stringValue' => 'verified'],
                'verified' => ['booleanValue' => true],
                'confirmedAt' => ['stringValue' => $nowIso],
                'updatedAt' => ['stringValue' => $nowIso],
                'tokenProofHash' => ['stringValue' => $tokenProofHash],
                'verificationTokenHash' => ['stringValue' => $rotatedVerifyHash],
            ],
        ];
    } else {
        $maskParams = implode('&', [
            'updateMask.fieldPaths=status',
            'updateMask.fieldPaths=verified',
            'updateMask.fieldPaths=unsubscribedAt',
            'updateMask.fieldPaths=updatedAt',
            'updateMask.fieldPaths=tokenProofHash',
            'currentDocument.exists=true',
            'key=' . rawurlencode($cfg['apiKey']),
        ]);
        $patchUrl = $fsDocBase . '/newsletterSubscribers/' . rawurlencode($id) . '?' . $maskParams;
        $patchBody = [
            'fields' => [
                'status' => ['stringValue' => 'unsubscribed'],
                'verified' => ['booleanValue' => false],
                'unsubscribedAt' => ['stringValue' => $nowIso],
                'updatedAt' => ['stringValue' => $nowIso],
                'tokenProofHash' => ['stringValue' => $tokenProofHash],
            ],
        ];
    }

    $res = eirvanHttpRequest(
        'PATCH',
        $patchUrl,
        ['Content-Type: application/json'],
        (string)json_encode($patchBody),
        6
    );

    if ($res['status'] < 200 || $res['status'] >= 300) {
        eirvanNewsletterJsonError(400, 'Invalid, expired, or already used newsletter token.', $smtpConfigured);
    }

    http_response_code(200);
    echo json_encode([
        'ok' => true,
        'status' => $action === 'confirm' ? 'verified' : 'unsubscribed',
        'subscriberId' => $id,
        'emailDelivered' => false,
        'smtpConfigured' => $smtpConfigured,
        'message' => $action === 'confirm'
            ? 'Subscription confirmed successfully.'
            : 'You have been unsubscribed from EIRVAN newsletter dispatches.',
    ]);
    exit;
}

eirvanNewsletterJsonError(400, 'Unsupported newsletter action.', $smtpConfigured);
