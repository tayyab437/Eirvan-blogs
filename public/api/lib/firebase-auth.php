<?php
declare(strict_types=1);

/**
 * EIRVAN Firebase ID Token Verification & Admin Authorization Helper (PHP 8.x)
 *
 * Verifies RS256 JWT ID tokens signed by Firebase Authentication against Google's
 * rotating X.509 certificates without requiring Composer or Admin SDK service keys.
 */

const EIRVAN_STATIC_ADMIN_EMAILS = [
    'ashfaqtayyab318@gmail.com',
    'admin@eirvan.com',
    'admin@chroniclepulse.com',
];

function eirvanLoadFirebasePublicConfig(): ?array
{
    $candidates = [
        __DIR__ . '/../firebase-public-config.json',
        __DIR__ . '/../../../firebase-applet-config.json',
    ];
    foreach ($candidates as $file) {
        if (is_file($file)) {
            $raw = @file_get_contents($file);
            if ($raw !== false) {
                $decoded = json_decode($raw, true);
                if (is_array($decoded) && !empty($decoded['projectId']) && !empty($decoded['apiKey'])) {
                    return [
                        'projectId' => (string)$decoded['projectId'],
                        'apiKey' => (string)$decoded['apiKey'],
                        'firestoreDatabaseId' => !empty($decoded['firestoreDatabaseId'])
                            ? (string)$decoded['firestoreDatabaseId']
                            : '(default)',
                    ];
                }
            }
        }
    }
    return null;
}

function eirvanHttpRequest(string $method, string $url, ?array $headers = null, ?string $body = null, int $timeoutSec = 6): array
{
    $hdrs = $headers ?? [];
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $opts = [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $hdrs,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => $timeoutSec,
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_SSL_VERIFYPEER => true,
        ];
        if ($body !== null) {
            $opts[CURLOPT_POSTFIELDS] = $body;
        }
        curl_setopt_array($ch, $opts);
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return ['status' => $code, 'body' => is_string($resp) ? $resp : ''];
    }

    $headerText = implode("\r\n", $hdrs);
    if ($headerText !== '') {
        $headerText .= "\r\n";
    }
    $ctx = stream_context_create([
        'http' => [
            'method' => $method,
            'header' => $headerText,
            'content' => $body ?? '',
            'timeout' => $timeoutSec,
            'ignore_errors' => true,
        ],
    ]);
    $resp = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (isset($http_response_header) && is_array($http_response_header)) {
        foreach ($http_response_header as $hdr) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $hdr, $m)) {
                $status = (int)$m[1];
                break;
            }
        }
    }
    return ['status' => $status, 'body' => is_string($resp) ? $resp : ''];
}

function eirvanExtractBearerToken(): string
{
    $header = '';
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $header = (string)$_SERVER['HTTP_AUTHORIZATION'];
    } elseif (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $header = (string)$_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    } else {
        $envAuth = getenv('HTTP_AUTHORIZATION');
        $envRedirectAuth = getenv('REDIRECT_HTTP_AUTHORIZATION');
        if (is_string($envAuth) && $envAuth !== '') {
            $header = $envAuth;
        } elseif (is_string($envRedirectAuth) && $envRedirectAuth !== '') {
            $header = $envRedirectAuth;
        } elseif (function_exists('getallheaders')) {
            $all = getallheaders();
            if (is_array($all)) {
                foreach ($all as $k => $v) {
                    if (strtolower((string)$k) === 'authorization') {
                        $header = (string)$v;
                        break;
                    }
                }
            }
        }
    }
    if (preg_match('/^Bearer\s+(\S+)$/i', trim($header), $m)) {
        return $m[1];
    }
    return '';
}

function eirvanBase64UrlDecode(string $input): string
{
    $pad = strlen($input) % 4;
    if ($pad > 0) {
        $input .= str_repeat('=', 4 - $pad);
    }
    $decoded = base64_decode(strtr($input, '-_', '+/'), true);
    return is_string($decoded) ? $decoded : '';
}

function eirvanGetSecureCertCacheDir(): string
{
    $protectedBase = dirname(__DIR__, 2) . '/protected-products';
    $cacheDir = $protectedBase . '/cache';
    if (!is_dir($cacheDir) && !is_link($cacheDir)) {
        @mkdir($cacheDir, 0750, true);
    }
    return $cacheDir;
}

function eirvanAtomicWriteCacheFile(string $cacheFile, string $content): bool
{
    $dir = dirname($cacheFile);
    if (!is_dir($dir) || is_link($dir) || is_link($cacheFile) || !is_writable($dir)) {
        return false;
    }
    $tmp = $dir . '/.certs.tmp-' . bin2hex(random_bytes(6));
    $fp = @fopen($tmp, 'wb');
    if ($fp === false) {
        return false;
    }
    $len = strlen($content);
    $written = @fwrite($fp, $content);
    @fflush($fp);
    @fclose($fp);
    if ($written === false || $written !== $len) {
        @unlink($tmp);
        return false;
    }
    @chmod($tmp, 0640);
    if (!@rename($tmp, $cacheFile)) {
        @unlink($tmp);
        return false;
    }
    return true;
}

function eirvanFetchGoogleSecureTokenCerts(): array
{
    $cacheDir = eirvanGetSecureCertCacheDir();
    $cacheFile = $cacheDir . '/google-securetoken-certs.json';
    if (!is_link($cacheDir) && !is_link($cacheFile) && is_file($cacheFile) && (time() - (int)@filemtime($cacheFile)) < 3600) {
        $cached = json_decode((string)@file_get_contents($cacheFile), true);
        if (is_array($cached) && count($cached) > 0) {
            return $cached;
        }
    }

    $resp = eirvanHttpRequest(
        'GET',
        'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
        ['Accept: application/json'],
        null,
        5
    );
    if ($resp['status'] >= 200 && $resp['status'] < 300 && $resp['body'] !== '') {
        $certs = json_decode($resp['body'], true);
        if (is_array($certs) && count($certs) > 0) {
            eirvanAtomicWriteCacheFile($cacheFile, $resp['body']);
            return $certs;
        }
    }

    if (!is_link($cacheDir) && !is_link($cacheFile) && is_file($cacheFile)) {
        $stale = json_decode((string)@file_get_contents($cacheFile), true);
        if (is_array($stale)) {
            return $stale;
        }
    }
    return [];
}

function eirvanVerifyFirebaseIdToken(string $jwt, string $projectId): ?array
{
    if ($jwt === '' || $projectId === '' || !function_exists('openssl_verify')) {
        return null;
    }
    $parts = explode('.', $jwt);
    if (count($parts) !== 3) {
        return null;
    }

    [$h64, $p64, $s64] = $parts;
    $header = json_decode(eirvanBase64UrlDecode($h64), true);
    $payload = json_decode(eirvanBase64UrlDecode($p64), true);
    $sig = eirvanBase64UrlDecode($s64);

    if (!is_array($header) || !is_array($payload) || $sig === '') {
        return null;
    }
    if (($header['alg'] ?? '') !== 'RS256' || empty($header['kid'])) {
        return null;
    }

    $certs = eirvanFetchGoogleSecureTokenCerts();
    $kid = (string)$header['kid'];
    if (empty($certs[$kid]) || !is_string($certs[$kid])) {
        return null;
    }

    $pubKey = openssl_pkey_get_public($certs[$kid]);
    if ($pubKey === false) {
        return null;
    }

    $verified = openssl_verify($h64 . '.' . $p64, $sig, $pubKey, OPENSSL_ALGO_SHA256);
    if ($verified !== 1) {
        return null;
    }

    $now = time();
    $expectedIss = 'https://securetoken.google.com/' . $projectId;
    if (($payload['aud'] ?? '') !== $projectId) {
        return null;
    }
    if (($payload['iss'] ?? '') !== $expectedIss) {
        return null;
    }
    if (empty($payload['sub']) || !is_string($payload['sub'])) {
        return null;
    }
    if (!isset($payload['exp']) || (int)$payload['exp'] <= ($now - 30)) {
        return null;
    }
    if (isset($payload['iat']) && (int)$payload['iat'] > ($now + 60)) {
        return null;
    }

    $email = isset($payload['email']) && is_string($payload['email']) ? trim($payload['email']) : '';
    $emailVerified = ($payload['email_verified'] ?? false) === true;

    return [
        'uid' => (string)$payload['sub'],
        'email' => $email,
        'emailLower' => strtolower($email),
        'emailVerified' => $emailVerified,
        'adminClaim' => ($payload['admin'] ?? false) === true,
        'idToken' => $jwt,
    ];
}

function eirvanIsVerifiedAdmin(array $cfg, array $claims): bool
{
    if (empty($claims['emailVerified']) || empty($claims['emailLower'])) {
        return false;
    }
    if (!empty($claims['adminClaim'])) {
        return true;
    }
    if (in_array($claims['emailLower'], EIRVAN_STATIC_ADMIN_EMAILS, true)) {
        return true;
    }

    // Check dynamic email whitelist in Firestore (/adminEmails/{emailLower}) using caller's Bearer token
    $base = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId'])
    );
    $headers = [
        'Authorization: Bearer ' . $claims['idToken'],
        'Accept: application/json',
    ];

    $emailDocUrl = $base . '/adminEmails/' . rawurlencode($claims['emailLower']);
    $res = eirvanHttpRequest('GET', $emailDocUrl, $headers, null, 5);
    if ($res['status'] === 200 && $res['body'] !== '') {
        $doc = json_decode($res['body'], true);
        $storedEmail = strtolower(trim((string)($doc['fields']['email']['stringValue'] ?? '')));
        if ($storedEmail === $claims['emailLower']) {
            return true;
        }
    }

    // Check legacy UID whitelist (/admins/{uid})
    $uidDocUrl = $base . '/admins/' . rawurlencode($claims['uid']);
    $uidRes = eirvanHttpRequest('GET', $uidDocUrl, $headers, null, 5);
    if ($uidRes['status'] === 200 && $uidRes['body'] !== '') {
        $doc = json_decode($uidRes['body'], true);
        $storedEmail = strtolower(trim((string)($doc['fields']['email']['stringValue'] ?? '')));
        if ($storedEmail === $claims['emailLower']) {
            return true;
        }
    }

    return false;
}

function eirvanRequireVerifiedAdmin(array $cfg): array
{
    $token = eirvanExtractBearerToken();
    if ($token === '') {
        http_response_code(401);
        echo json_encode(['error' => 'Authentication token required.']);
        exit;
    }
    $claims = eirvanVerifyFirebaseIdToken($token, $cfg['projectId']);
    if ($claims === null) {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid or expired Firebase authentication token.']);
        exit;
    }
    if (!eirvanIsVerifiedAdmin($cfg, $claims)) {
        http_response_code(403);
        echo json_encode(['error' => 'Verified administrator authorization required.']);
        exit;
    }
    return $claims;
}
