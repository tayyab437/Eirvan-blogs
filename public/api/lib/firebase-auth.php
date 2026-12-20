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

const EIRVAN_CERT_CACHE_FRESH_TTL_SEC = 3600;
const EIRVAN_CERT_CACHE_MAX_STALE_SEC = 21600;

function eirvanParseCertMap(string $raw): array
{
    if ($raw === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded) || count($decoded) === 0) {
        return [];
    }
    $valid = [];
    foreach ($decoded as $kid => $pem) {
        if (is_string($kid) && $kid !== '' && is_string($pem) && str_contains($pem, 'BEGIN CERTIFICATE')) {
            $valid[$kid] = $pem;
        }
    }
    return $valid;
}

function eirvanFetchGoogleSecureTokenCerts(bool $forceRefresh = false): array
{
    $cacheDir = eirvanGetSecureCertCacheDir();
    $cacheFile = $cacheDir . '/google-securetoken-certs.json';
    $hasSafeCache = !is_link($cacheDir) && !is_link($cacheFile) && is_file($cacheFile);
    $now = time();
    $mtime = $hasSafeCache ? (int)@filemtime($cacheFile) : 0;
    $cacheAge = ($hasSafeCache && $mtime > 0 && $now >= $mtime) ? ($now - $mtime) : PHP_INT_MAX;

    if (!$forceRefresh && $hasSafeCache && $cacheAge < EIRVAN_CERT_CACHE_FRESH_TTL_SEC) {
        $cached = eirvanParseCertMap((string)@file_get_contents($cacheFile));
        if (count($cached) > 0) {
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
        $certs = eirvanParseCertMap($resp['body']);
        if (count($certs) > 0) {
            eirvanAtomicWriteCacheFile($cacheFile, $resp['body']);
            return $certs;
        }
    }

    if ($hasSafeCache && $cacheAge <= EIRVAN_CERT_CACHE_MAX_STALE_SEC) {
        $stale = eirvanParseCertMap((string)@file_get_contents($cacheFile));
        if (count($stale) > 0) {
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
    if (($header['alg'] ?? '') !== 'RS256' || empty($header['kid']) || !is_string($header['kid'])) {
        return null;
    }

    $kid = $header['kid'];
    $certs = eirvanFetchGoogleSecureTokenCerts(false);
    if (empty($certs[$kid]) || !is_string($certs[$kid])) {
        $certs = eirvanFetchGoogleSecureTokenCerts(true);
    }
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
    if (!isset($payload['exp']) || (int)$payload['exp'] <= $now) {
        return null;
    }
    if (isset($payload['nbf']) && (int)$payload['nbf'] > ($now + 60)) {
        return null;
    }
    if (isset($payload['iat']) && (int)$payload['iat'] > ($now + 60)) {
        return null;
    }
    if (isset($payload['auth_time']) && (int)$payload['auth_time'] > ($now + 60)) {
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

function eirvanDecodeFsFieldString(?array $field): string
{
    if (!is_array($field) || !isset($field['stringValue']) || !is_string($field['stringValue'])) {
        return '';
    }
    return trim($field['stringValue']);
}

function eirvanDecodeFsFieldBool(?array $field, bool $default = false): bool
{
    if (!is_array($field) || !isset($field['booleanValue'])) {
        return $default;
    }
    return (bool)$field['booleanValue'];
}

function eirvanIsFirestoreUnavailableResponse(array $resp): bool
{
    $status = (int)($resp['status'] ?? 0);
    return $status === 0 || $status === 429 || $status >= 500;
}

function eirvanResolveStaffAccessDetailed(array $cfg, array $claims): array
{
    if (empty($claims['emailVerified']) || empty($claims['emailLower']) || empty($claims['uid'])) {
        return ['status' => 'denied', 'reason' => 'unverified_email', 'access' => null];
    }

    $uid = (string)$claims['uid'];
    $emailLower = (string)$claims['emailLower'];

    if ($emailLower === 'ashfaqtayyab318@gmail.com') {
        return [
            'status' => 'authorized',
            'reason' => 'super_admin',
            'access' => [
                'canonicalRole' => 'super_admin',
                'canPublish' => true,
                'canManageMedia' => true,
                'canUploadMedia' => true,
                'canMedia' => true,
                'status' => 'active',
            ],
        ];
    }

    $base = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId'])
    );
    $headers = [
        'Authorization: Bearer ' . $claims['idToken'],
        'Accept: application/json',
    ];

    $userFields = null;
    $userRes = eirvanHttpRequest('GET', $base . '/adminUsers/' . rawurlencode($uid), $headers, null, 5);
    if (eirvanIsFirestoreUnavailableResponse($userRes)) {
        return ['status' => 'unavailable', 'reason' => 'firestore_user_lookup_unavailable', 'access' => null];
    }
    if ($userRes['status'] !== 200 && $userRes['status'] !== 404) {
        return ['status' => 'denied', 'reason' => 'firestore_user_lookup_denied', 'access' => null];
    }
    if ($userRes['status'] === 200) {
        $doc = json_decode($userRes['body'], true);
        if (!is_array($doc) || !is_array($doc['fields'] ?? null)) {
            return ['status' => 'unavailable', 'reason' => 'malformed_firestore_user_doc', 'access' => null];
        }
        $userFields = $doc['fields'];
    }

    if (is_array($userFields)) {
        $uBoundUid = eirvanDecodeFsFieldString($userFields['uid'] ?? null);
        $uEmail = strtolower(eirvanDecodeFsFieldString($userFields['email'] ?? null));
        $uStatus = strtolower(eirvanDecodeFsFieldString($userFields['status'] ?? null));
        if ($uBoundUid !== '' && $uBoundUid !== $uid) {
            return ['status' => 'denied', 'reason' => 'uid_mismatch', 'access' => null];
        }
        if ($uEmail !== '' && $uEmail !== $emailLower) {
            return ['status' => 'denied', 'reason' => 'uid_mismatch', 'access' => null];
        }
        if ($uStatus === 'revoked') {
            return ['status' => 'denied', 'reason' => 'revoked', 'access' => null];
        }
        if ($uStatus !== 'active') {
            return ['status' => 'denied', 'reason' => 'inactive_staff_status', 'access' => null];
        }
    }

    $emailFields = null;
    $emailRes = eirvanHttpRequest('GET', $base . '/adminEmails/' . rawurlencode($emailLower), $headers, null, 5);
    if (eirvanIsFirestoreUnavailableResponse($emailRes)) {
        return ['status' => 'unavailable', 'reason' => 'firestore_email_lookup_unavailable', 'access' => null];
    }
    if ($emailRes['status'] !== 200 && $emailRes['status'] !== 404) {
        return ['status' => 'denied', 'reason' => 'firestore_email_lookup_denied', 'access' => null];
    }
    if ($emailRes['status'] === 200) {
        $doc = json_decode($emailRes['body'], true);
        if (!is_array($doc) || !is_array($doc['fields'] ?? null)) {
            return ['status' => 'unavailable', 'reason' => 'malformed_firestore_email_doc', 'access' => null];
        }
        $emailFields = $doc['fields'];
    }

    if (is_array($emailFields)) {
        $storedEmail = strtolower(eirvanDecodeFsFieldString($emailFields['email'] ?? null));
        $boundUid = eirvanDecodeFsFieldString($emailFields['uid'] ?? null);
        $eStatus = strtolower(eirvanDecodeFsFieldString($emailFields['status'] ?? null));
        if ($eStatus === '') {
            $eStatus = 'invited';
        }
        if ($storedEmail === '' || $storedEmail !== $emailLower) {
            return ['status' => 'denied', 'reason' => 'uid_mismatch', 'access' => null];
        }
        if ($boundUid !== '' && $boundUid !== $uid) {
            return ['status' => 'denied', 'reason' => 'uid_mismatch', 'access' => null];
        }
        if ($eStatus === 'revoked') {
            return ['status' => 'denied', 'reason' => 'revoked', 'access' => null];
        }
        if (!in_array($eStatus, ['invited', 'active'], true)) {
            return ['status' => 'denied', 'reason' => 'inactive_invite_status', 'access' => null];
        }
    }

    if (is_array($userFields)) {
        $uRole = strtolower(eirvanDecodeFsFieldString($userFields['role'] ?? null));
        if (!in_array($uRole, ['super_admin', 'admin', 'admin_editor', 'editor'], true)) {
            return ['status' => 'denied', 'reason' => 'invalid_staff_role', 'access' => null];
        }
        $canPublish = $uRole !== 'editor'
            ? true
            : eirvanDecodeFsFieldBool($userFields['canPublish'] ?? null, false);
        $canManageMedia = $uRole !== 'editor'
            ? true
            : eirvanDecodeFsFieldBool($userFields['canManageMedia'] ?? null, false);
        $canUploadMedia = $canManageMedia
            || ($uRole === 'editor' && eirvanDecodeFsFieldBool($userFields['canUploadMedia'] ?? null, false));
        return [
            'status' => 'authorized',
            'reason' => 'admin_users',
            'access' => [
                'canonicalRole' => $uRole,
                'canPublish' => $canPublish,
                'canManageMedia' => $canManageMedia,
                'canUploadMedia' => $canUploadMedia,
                'canMedia' => $canManageMedia,
                'status' => 'active',
            ],
        ];
    }

    if (is_array($emailFields)) {
        $eRole = strtolower(eirvanDecodeFsFieldString($emailFields['role'] ?? null));
        $eStatus = strtolower(eirvanDecodeFsFieldString($emailFields['status'] ?? null));
        if ($eStatus === '') {
            $eStatus = 'invited';
        }
        if (!in_array($eRole, ['admin', 'admin_editor', 'editor'], true)) {
            return ['status' => 'denied', 'reason' => 'invalid_invite_role', 'access' => null];
        }
        $canPublish = $eRole === 'editor'
            ? eirvanDecodeFsFieldBool($emailFields['canPublish'] ?? null, false)
            : true;
        $canManageMedia = $eRole !== 'editor'
            ? true
            : eirvanDecodeFsFieldBool($emailFields['canManageMedia'] ?? null, false);
        $canUploadMedia = $canManageMedia
            || ($eRole === 'editor' && eirvanDecodeFsFieldBool($emailFields['canUploadMedia'] ?? null, false));
        return [
            'status' => 'authorized',
            'reason' => 'admin_emails',
            'access' => [
                'canonicalRole' => $eRole,
                'canPublish' => $canPublish,
                'canManageMedia' => $canManageMedia,
                'canUploadMedia' => $canUploadMedia,
                'canMedia' => $canManageMedia,
                'status' => $eStatus,
            ],
        ];
    }

    if (!empty($claims['adminClaim']) || in_array($emailLower, EIRVAN_STATIC_ADMIN_EMAILS, true)) {
        return [
            'status' => 'authorized',
            'reason' => !empty($claims['adminClaim']) ? 'custom_claim' : 'static_allowlist',
            'access' => [
                'canonicalRole' => 'admin',
                'canPublish' => true,
                'canManageMedia' => true,
                'canUploadMedia' => true,
                'canMedia' => true,
                'status' => 'active',
            ],
        ];
    }

    // Legacy UID whitelist (/admins/{uid})
    $uidRes = eirvanHttpRequest('GET', $base . '/admins/' . rawurlencode($uid), $headers, null, 5);
    if (eirvanIsFirestoreUnavailableResponse($uidRes)) {
        return ['status' => 'unavailable', 'reason' => 'firestore_legacy_lookup_unavailable', 'access' => null];
    }
    if ($uidRes['status'] !== 200 && $uidRes['status'] !== 404) {
        return ['status' => 'denied', 'reason' => 'firestore_legacy_lookup_denied', 'access' => null];
    }
    if ($uidRes['status'] === 200) {
        $doc = json_decode($uidRes['body'], true);
        if (!is_array($doc) || !is_array($doc['fields'] ?? null)) {
            return ['status' => 'unavailable', 'reason' => 'malformed_firestore_legacy_doc', 'access' => null];
        }
        $storedEmail = strtolower(eirvanDecodeFsFieldString($doc['fields']['email'] ?? null));
        $legacyRole = strtolower(eirvanDecodeFsFieldString($doc['fields']['role'] ?? null));
        $legacyStatus = strtolower(eirvanDecodeFsFieldString($doc['fields']['status'] ?? null));
        if ($storedEmail === '' || $storedEmail !== $emailLower) {
            return ['status' => 'denied', 'reason' => 'uid_mismatch', 'access' => null];
        }
        if ($legacyStatus !== '' && $legacyStatus !== 'active') {
            return ['status' => 'denied', 'reason' => $legacyStatus === 'revoked' ? 'revoked' : 'inactive_staff_status', 'access' => null];
        }
        $canonical = $legacyRole === 'editor'
            ? 'editor'
            : ($legacyRole === 'admin_editor' ? 'admin_editor' : 'admin');
        $canPublish = $canonical !== 'editor'
            ? true
            : eirvanDecodeFsFieldBool($doc['fields']['canPublish'] ?? null, false);
        $canManageMedia = $canonical !== 'editor'
            ? true
            : eirvanDecodeFsFieldBool($doc['fields']['canManageMedia'] ?? null, false);
        $canUploadMedia = $canManageMedia
            || ($canonical === 'editor' && eirvanDecodeFsFieldBool($doc['fields']['canUploadMedia'] ?? null, false));
        return [
            'status' => 'authorized',
            'reason' => 'legacy_admins',
            'access' => [
                'canonicalRole' => $canonical,
                'canPublish' => $canPublish,
                'canManageMedia' => $canManageMedia,
                'canUploadMedia' => $canUploadMedia,
                'canMedia' => $canManageMedia,
                'status' => 'active',
            ],
        ];
    }

    return ['status' => 'denied', 'reason' => 'not_invited', 'access' => null];
}

function eirvanResolveStaffAccess(array $cfg, array $claims): ?array
{
    $resolved = eirvanResolveStaffAccessDetailed($cfg, $claims);
    return ($resolved['status'] ?? '') === 'authorized' ? ($resolved['access'] ?? null) : null;
}

function eirvanIsVerifiedAdmin(array $cfg, array $claims): bool
{
    $access = eirvanResolveStaffAccess($cfg, $claims);
    return $access !== null && in_array($access['canonicalRole'], ['super_admin', 'admin'], true);
}

function eirvanRequireVerifiedRole(array $cfg, array $allowedRoles): array
{
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');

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
    $resolved = eirvanResolveStaffAccessDetailed($cfg, $claims);
    if (($resolved['status'] ?? '') === 'unavailable') {
        http_response_code(503);
        echo json_encode(['error' => 'Authorization verification service temporarily unavailable. Please retry.']);
        exit;
    }
    $access = $resolved['access'] ?? null;
    if (($resolved['status'] ?? '') !== 'authorized' || !is_array($access) || !in_array($access['canonicalRole'], $allowedRoles, true)) {
        http_response_code(403);
        echo json_encode(['error' => 'Verified editorial or administrator authorization required.']);
        exit;
    }
    return array_merge($claims, $access);
}

function eirvanRequireVerifiedAdmin(array $cfg): array
{
    return eirvanRequireVerifiedRole($cfg, ['super_admin', 'admin']);
}
