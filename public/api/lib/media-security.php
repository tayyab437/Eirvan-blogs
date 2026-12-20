<?php
declare(strict_types=1);

/**
 * EIRVAN Editorial Media Security, Authorization & Storage Validation Library (PHP 8.x)
 */

const EIRVAN_MEDIA_IMAGE_MAX_BYTES = 15728640; // 15 MB
const EIRVAN_MEDIA_VIDEO_MAX_BYTES = 52428800; // 50 MB

const EIRVAN_MEDIA_FORMATS = [
    'jpg' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/jpeg',
        'finfoMimes' => ['image/jpeg', 'image/pjpeg'],
        'clientMimes' => ['image/jpeg', 'image/jpg', 'image/pjpeg'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'jpeg' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/jpeg',
        'finfoMimes' => ['image/jpeg', 'image/pjpeg'],
        'clientMimes' => ['image/jpeg', 'image/jpg', 'image/pjpeg'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'jfif' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/jpeg',
        'finfoMimes' => ['image/jpeg', 'image/pjpeg'],
        'clientMimes' => ['image/jpeg', 'image/jpg', 'image/pjpeg'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'png' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/png',
        'finfoMimes' => ['image/png', 'image/x-png'],
        'clientMimes' => ['image/png', 'image/x-png'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'webp' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/webp',
        'finfoMimes' => ['image/webp'],
        'clientMimes' => ['image/webp'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'avif' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/avif',
        'finfoMimes' => ['image/avif', 'image/heif', 'image/heic', 'application/octet-stream'],
        'clientMimes' => ['image/avif'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'gif' => [
        'mediaType' => 'image',
        'canonicalMime' => 'image/gif',
        'finfoMimes' => ['image/gif'],
        'clientMimes' => ['image/gif'],
        'maxBytes' => EIRVAN_MEDIA_IMAGE_MAX_BYTES,
    ],
    'mp4' => [
        'mediaType' => 'video',
        'canonicalMime' => 'video/mp4',
        'finfoMimes' => ['video/mp4', 'application/mp4', 'video/x-m4v'],
        'clientMimes' => ['video/mp4', 'application/mp4'],
        'maxBytes' => EIRVAN_MEDIA_VIDEO_MAX_BYTES,
    ],
    'webm' => [
        'mediaType' => 'video',
        'canonicalMime' => 'video/webm',
        'finfoMimes' => ['video/webm', 'application/octet-stream'],
        'clientMimes' => ['video/webm'],
        'maxBytes' => EIRVAN_MEDIA_VIDEO_MAX_BYTES,
    ],
    'mov' => [
        'mediaType' => 'video',
        'canonicalMime' => 'video/quicktime',
        'finfoMimes' => ['video/quicktime', 'video/mp4'],
        'clientMimes' => ['video/quicktime'],
        'maxBytes' => EIRVAN_MEDIA_VIDEO_MAX_BYTES,
    ],
    'ogv' => [
        'mediaType' => 'video',
        'canonicalMime' => 'video/ogg',
        'finfoMimes' => ['video/ogg', 'application/ogg'],
        'clientMimes' => ['video/ogg', 'application/ogg'],
        'maxBytes' => EIRVAN_MEDIA_VIDEO_MAX_BYTES,
    ],
];

const EIRVAN_MEDIA_MIME_DEFAULT_EXT = [
    'image/jpeg' => 'jpg',
    'image/jpg' => 'jpg',
    'image/pjpeg' => 'jpg',
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/avif' => 'avif',
    'image/gif' => 'gif',
    'video/mp4' => 'mp4',
    'video/webm' => 'webm',
    'video/quicktime' => 'mov',
    'video/ogg' => 'ogv',
];

const EIRVAN_BLOCKED_MEDIA_MIMES = [
    'text/html',
    'application/xhtml+xml',
    'application/javascript',
    'text/javascript',
    'image/svg+xml',
    'application/x-httpd-php',
    'text/x-php',
    'text/php',
    'application/php',
    'application/x-php',
    'application/x-sh',
    'text/x-shellscript',
    'application/x-executable',
    'application/x-msdownload',
    'application/x-dosexec',
    'text/xml',
    'application/xml',
];

function eirvanSendMediaSecurityHeaders(string $allowedMethods, string $allowedHeaders = 'Authorization, Content-Type'): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: ' . $allowedMethods);
    header('Access-Control-Allow-Headers: ' . $allowedHeaders);
}

function eirvanRequireMediaListAccess(array $cfg): array
{
    $caller = eirvanRequireVerifiedRole($cfg, ['super_admin', 'admin', 'admin_editor', 'editor']);
    if (
        ($caller['canonicalRole'] ?? '') === 'editor'
        && empty($caller['canManageMedia'])
        && empty($caller['canMedia'])
    ) {
        http_response_code(403);
        echo json_encode(['error' => 'Explicit media management permission (canManageMedia) is required for editor accounts to list media.']);
        exit;
    }
    return $caller;
}

function eirvanRequireMediaUploadAccess(array $cfg): array
{
    $caller = eirvanRequireVerifiedRole($cfg, ['super_admin', 'admin', 'admin_editor', 'editor']);
    if (
        ($caller['canonicalRole'] ?? '') === 'editor'
        && empty($caller['canManageMedia'])
        && empty($caller['canUploadMedia'])
        && empty($caller['canMedia'])
    ) {
        http_response_code(403);
        echo json_encode(['error' => 'Explicit media permission (canManageMedia or canUploadMedia) is required for editor accounts to upload media.']);
        exit;
    }
    return $caller;
}

function eirvanRequireMediaReadUploadAccess(array $cfg): array
{
    return eirvanRequireMediaListAccess($cfg);
}

function eirvanRequireMediaDeleteAccess(array $cfg): array
{
    return eirvanRequireVerifiedAdmin($cfg);
}

function eirvanMediaSanitizeHost(?string $rawHost): string
{
    $candidate = strtolower(trim((string)$rawHost));
    if (preg_match('/^(?:(?:www\.)?eirvan\.com|localhost(?::\d{1,5})?|127\.0\.0\.1(?::\d{1,5})?)$/', $candidate)) {
        return $candidate;
    }
    return 'eirvan.com';
}

function eirvanMediaBuildPublicUrl(string $relPath): string
{
    $host = eirvanMediaSanitizeHost($_SERVER['HTTP_HOST'] ?? 'eirvan.com');
    $isLocal = str_starts_with($host, 'localhost') || str_starts_with($host, '127.0.0.1');
    $isHttps = !empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off';
    $scheme = ($isLocal && !$isHttps) ? 'http' : 'https';
    $cleanRel = ltrim(str_replace('\\', '/', $relPath), '/');
    return "{$scheme}://{$host}/uploads/media/{$cleanRel}";
}

function eirvanMediaNormalizeContainmentPath(string $path): string
{
    $normalized = str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $path);
    $normalized = rtrim($normalized, DIRECTORY_SEPARATOR);
    if (PHP_OS_FAMILY === 'Windows') {
        $normalized = strtolower($normalized);
    }
    return $normalized;
}

function eirvanMediaIsPathStrictlyInsideBase(string $realPath, string $realBaseDir): bool
{
    $normTarget = eirvanMediaNormalizeContainmentPath($realPath);
    $normBase = eirvanMediaNormalizeContainmentPath($realBaseDir);
    if ($normBase === '' || $normTarget === '') {
        return false;
    }
    return str_starts_with($normTarget, $normBase . DIRECTORY_SEPARATOR);
}

function eirvanMediaPathHasSymlinkSegment(string $targetPath, string $baseDir): bool
{
    $normBase = eirvanMediaNormalizeContainmentPath($baseDir);
    $cursor = rtrim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $targetPath), DIRECTORY_SEPARATOR);
    if ($normBase === '' || $cursor === '') {
        return true;
    }

    while (true) {
        clearstatcache(true, $cursor);
        if (@is_link($cursor)) {
            return true;
        }
        $normCursor = eirvanMediaNormalizeContainmentPath($cursor);
        if ($normCursor === $normBase) {
            return false;
        }
        $parent = dirname($cursor);
        if ($parent === $cursor || !str_starts_with($normCursor, $normBase . DIRECTORY_SEPARATOR)) {
            return true;
        }
        $cursor = $parent;
    }
}

function eirvanMediaResolveBaseDir(bool $createIfMissing = false): ?string
{
    $publicDir = dirname(__DIR__, 2);
    $realPublicDir = realpath($publicDir);
    if ($realPublicDir === false || !is_dir($realPublicDir)) {
        return null;
    }

    $uploadsDir = $publicDir . DIRECTORY_SEPARATOR . 'uploads';
    clearstatcache(true, $uploadsDir);
    if (is_link($uploadsDir)) {
        return null;
    }
    if (!is_dir($uploadsDir)) {
        if (!$createIfMissing || !@mkdir($uploadsDir, 0755, true)) {
            return null;
        }
        clearstatcache(true, $uploadsDir);
        if (is_link($uploadsDir)) {
            return null;
        }
    }
    $realUploadsDir = realpath($uploadsDir);
    if (
        $realUploadsDir === false ||
        !is_dir($realUploadsDir) ||
        is_link($realUploadsDir) ||
        !eirvanMediaIsPathStrictlyInsideBase($realUploadsDir, $realPublicDir)
    ) {
        return null;
    }

    $mediaDir = $uploadsDir . DIRECTORY_SEPARATOR . 'media';
    clearstatcache(true, $mediaDir);
    if (is_link($mediaDir)) {
        return null;
    }
    if (!is_dir($mediaDir)) {
        if (!$createIfMissing || !@mkdir($mediaDir, 0755, true)) {
            return null;
        }
        clearstatcache(true, $mediaDir);
        if (is_link($mediaDir)) {
            return null;
        }
    }

    $real = realpath($mediaDir);
    if (
        $real === false ||
        !is_dir($real) ||
        is_link($real) ||
        !eirvanMediaIsPathStrictlyInsideBase($real, $realUploadsDir)
    ) {
        return null;
    }
    return $real;
}

function eirvanHasCompoundDangerousExtension(string $fileName): bool
{
    return preg_match(
        '/\.(?:php\d*|phtml|phar|pht|phps|cgi|pl|py|rb|sh|bash|exe|bat|cmd|com|msi|dll|asp|aspx|jsp|shtml|html?|xhtml|svg|js|mjs|ts|ini|htpasswd|htaccess)\./i',
        $fileName
    ) === 1;
}

function eirvanContainsActiveContentMarkers(string $bytes): bool
{
    return preg_match(
        '/(?:<\?php|<\?=|<script\b|<iframe\b|<svg(?:\s|>)|<!DOCTYPE\s+html|<html\b)/i',
        $bytes
    ) === 1;
}

function eirvanValidateMediaUploadDescriptor(string $originalName, string $clientMime): array
{
    if (strpos($originalName, "\0") !== false) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Invalid null byte in media filename.'];
    }

    $cleanBase = basename(str_replace('\\', '/', trim($originalName)));
    if ($cleanBase === '' || $cleanBase === '.' || $cleanBase === '..' || str_starts_with($cleanBase, '.')) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Invalid or hidden media filename rejected.'];
    }

    if (eirvanHasCompoundDangerousExtension($cleanBase)) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Compound script or executable filename rejected.'];
    }

    $normalizedClientMime = strtolower(trim(explode(';', $clientMime)[0]));
    if ($normalizedClientMime !== '' && in_array($normalizedClientMime, EIRVAN_BLOCKED_MEDIA_MIMES, true)) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Blocked script or active document MIME type: ' . $normalizedClientMime];
    }

    $rawExt = strtolower((string)pathinfo($cleanBase, PATHINFO_EXTENSION));
    if ($rawExt !== '') {
        if (!isset(EIRVAN_MEDIA_FORMATS[$rawExt])) {
            return ['ok' => false, 'status' => 400, 'reason' => 'Unsupported media file extension: .' . $rawExt];
        }
        $targetExt = $rawExt;
    } else {
        if (!isset(EIRVAN_MEDIA_MIME_DEFAULT_EXT[$normalizedClientMime])) {
            return ['ok' => false, 'status' => 400, 'reason' => 'Missing or unsupported media extension and Content-Type.'];
        }
        $targetExt = EIRVAN_MEDIA_MIME_DEFAULT_EXT[$normalizedClientMime];
    }

    $formatRule = EIRVAN_MEDIA_FORMATS[$targetExt];
    if (
        $normalizedClientMime !== '' &&
        $normalizedClientMime !== 'application/octet-stream' &&
        !in_array($normalizedClientMime, $formatRule['clientMimes'], true)
    ) {
        return [
            'ok' => false,
            'status' => 400,
            'reason' => "Uploaded Content-Type ({$normalizedClientMime}) does not match .{$targetExt} media format.",
        ];
    }

    $stemRaw = (string)pathinfo($cleanBase, PATHINFO_FILENAME);
    $safeBase = preg_replace('/[^a-z0-9_-]+/i', '-', $stemRaw);
    $safeBase = trim((string)$safeBase, '-_');
    if ($safeBase === '') {
        $safeBase = $formatRule['mediaType'] === 'video' ? 'video' : 'image';
    }
    $safeBase = strtolower(substr($safeBase, 0, 48));

    $safeDisplayName = preg_replace('/[^a-zA-Z0-9._\- ]+/', '-', $cleanBase);
    $safeDisplayName = trim((string)$safeDisplayName, ' .-');
    if ($safeDisplayName === '') {
        $safeDisplayName = $safeBase . '.' . $targetExt;
    }
    $safeDisplayName = substr($safeDisplayName, 0, 200);

    return [
        'ok' => true,
        'ext' => $targetExt,
        'safeBase' => $safeBase,
        'displayName' => $safeDisplayName,
        'rule' => $formatRule,
    ];
}

function eirvanInspectAvifContainer(string $headBytes): array
{
    $len = strlen($headBytes);
    if ($len < 16 || substr($headBytes, 4, 4) !== 'ftyp') {
        return ['ok' => false, 'reason' => 'File bytes do not match AVIF ISO BMFF container signature.'];
    }
    $unpacked = unpack('Nsize', substr($headBytes, 0, 4));
    $ftypSize = (int)($unpacked['size'] ?? 0);
    if ($ftypSize < 16 || $ftypSize > 512) {
        return ['ok' => false, 'reason' => 'AVIF ftyp box size is invalid.'];
    }

    $majorBrand = substr($headBytes, 8, 4);
    $compatibleBrands = [];
    $brandLimit = min($ftypSize, $len);
    for ($offset = 16; $offset + 4 <= $brandLimit; $offset += 4) {
        $compatibleBrands[] = substr($headBytes, $offset, 4);
    }

    $hasAvifBrand = in_array($majorBrand, ['avif', 'avis'], true)
        || in_array('avif', $compatibleBrands, true)
        || in_array('avis', $compatibleBrands, true);
    if (!$hasAvifBrand || !in_array($majorBrand, ['avif', 'avis', 'mif1', 'msf1'], true)) {
        return ['ok' => false, 'reason' => 'File ftyp brands do not identify a valid AVIF image container.'];
    }

    if ($len >= $ftypSize + 8) {
        $nextBoxType = substr($headBytes, $ftypSize + 4, 4);
        if (!in_array($nextBoxType, ['meta', 'mdat', 'moov', 'free', 'skip', 'uuid', 'iprp', 'pitm'], true)) {
            return ['ok' => false, 'reason' => 'AVIF payload does not contain a valid ISO BMFF follow-up box after ftyp.'];
        }
    }

    return ['ok' => true];
}

function eirvanInspectWebmContainer(string $headBytes): array
{
    $len = strlen($headBytes);
    if ($len < 16 || substr($headBytes, 0, 4) !== "\x1A\x45\xDF\xA3") {
        return ['ok' => false, 'reason' => 'File bytes do not match WebM EBML header signature.'];
    }

    $headerWindow = substr($headBytes, 0, 128);
    if (preg_match('/\x42\x82([\x81-\x8F])([^\x00]{4,15})/', $headerWindow, $m) !== 1) {
        return ['ok' => false, 'reason' => 'EBML container is missing a valid DocType element.'];
    }
    $docTypeLen = ord($m[1]) & 0x7F;
    $docType = substr($m[2], 0, $docTypeLen);
    if (strtolower($docType) !== 'webm') {
        return ['ok' => false, 'reason' => 'EBML DocType is not webm.'];
    }

    return ['ok' => true];
}

function eirvanInspectMediaMagicAndSafety(string $headBytes, string $targetExt): array
{
    $len = strlen($headBytes);
    if ($len === 0) {
        return ['ok' => false, 'reason' => 'Uploaded media payload is empty.'];
    }

    if (eirvanContainsActiveContentMarkers($headBytes)) {
        return ['ok' => false, 'reason' => 'Suspicious script or markup signature detected in media payload.'];
    }

    if (in_array($targetExt, ['jpg', 'jpeg', 'jfif'], true)) {
        if ($len < 4 || substr($headBytes, 0, 3) !== "\xFF\xD8\xFF" || ord($headBytes[3]) < 0xC0) {
            return ['ok' => false, 'reason' => 'File bytes do not match JPEG image signature.'];
        }
        return ['ok' => true];
    }

    if ($targetExt === 'png') {
        if ($len < 16 || substr($headBytes, 0, 8) !== "\x89PNG\r\n\x1A\n" || substr($headBytes, 12, 4) !== 'IHDR') {
            return ['ok' => false, 'reason' => 'File bytes do not match PNG image signature (PNG+IHDR).'];
        }
        return ['ok' => true];
    }

    if ($targetExt === 'gif') {
        $hdr = substr($headBytes, 0, 6);
        if ($len < 13 || ($hdr !== 'GIF87a' && $hdr !== 'GIF89a')) {
            return ['ok' => false, 'reason' => 'File bytes do not match GIF87a/GIF89a image signature.'];
        }
        return ['ok' => true];
    }

    if ($targetExt === 'webp') {
        if (
            $len < 16 ||
            substr($headBytes, 0, 4) !== 'RIFF' ||
            substr($headBytes, 8, 4) !== 'WEBP' ||
            !in_array(substr($headBytes, 12, 4), ['VP8 ', 'VP8L', 'VP8X'], true)
        ) {
            return ['ok' => false, 'reason' => 'File bytes do not match WebP RIFF/WEBP image signature.'];
        }
        return ['ok' => true];
    }

    if ($targetExt === 'avif') {
        return eirvanInspectAvifContainer($headBytes);
    }

    if ($targetExt === 'mp4') {
        if ($len < 12 || substr($headBytes, 4, 4) !== 'ftyp') {
            return ['ok' => false, 'reason' => 'File bytes do not match MP4 container signature (ftyp).'];
        }
        $brand = substr($headBytes, 8, 4);
        if ($brand === 'qt  ' || preg_match('/^[a-zA-Z0-9 _-]{4}$/', $brand) !== 1) {
            return ['ok' => false, 'reason' => 'Invalid MP4 major brand signature.'];
        }
        return ['ok' => true];
    }

    if ($targetExt === 'mov') {
        if ($len < 8) {
            return ['ok' => false, 'reason' => 'MOV payload is too small to verify header signature.'];
        }
        $boxType = substr($headBytes, 4, 4);
        $brand = $len >= 12 ? substr($headBytes, 8, 4) : '';
        $isQuickTime = ($boxType === 'ftyp' && ($brand === 'qt  ' || preg_match('/^[a-zA-Z0-9 _-]{4}$/', $brand) === 1))
            || in_array($boxType, ['moov', 'wide', 'mdat', 'free', 'skip', 'pnot'], true);
        if (!$isQuickTime) {
            return ['ok' => false, 'reason' => 'File bytes do not match QuickTime/MOV container signature.'];
        }
        return ['ok' => true];
    }

    if ($targetExt === 'webm') {
        return eirvanInspectWebmContainer($headBytes);
    }

    if ($targetExt === 'ogv') {
        if ($len < 5 || substr($headBytes, 0, 5) !== "OggS\x00") {
            return ['ok' => false, 'reason' => 'File bytes do not match OGG/OGV container signature (OggS).'];
        }
        return ['ok' => true];
    }

    return ['ok' => false, 'reason' => 'Unsupported media format.'];
}

function eirvanVerifyImageStructureFallback(string $filePath, string $targetExt): array
{
    $imageTypeMap = [
        'jpg' => IMAGETYPE_JPEG,
        'jpeg' => IMAGETYPE_JPEG,
        'jfif' => IMAGETYPE_JPEG,
        'png' => IMAGETYPE_PNG,
        'gif' => IMAGETYPE_GIF,
        'webp' => IMAGETYPE_WEBP,
    ];
    if (!isset($imageTypeMap[$targetExt])) {
        return ['ok' => true];
    }
    if (!function_exists('getimagesize')) {
        return ['ok' => false, 'reason' => 'Server lacks both Fileinfo and getimagesize image inspection support.'];
    }
    $info = @getimagesize($filePath);
    if (!is_array($info) || ($info[2] ?? 0) !== $imageTypeMap[$targetExt]) {
        return ['ok' => false, 'reason' => "Image structure verification failed for .{$targetExt} without Fileinfo."];
    }
    return ['ok' => true];
}

function eirvanStageValidatedMediaUpload(string $sourcePath, string $originalName, string $clientMime): array
{
    $descriptor = eirvanValidateMediaUploadDescriptor($originalName, $clientMime);
    if (empty($descriptor['ok'])) {
        return $descriptor;
    }

    $targetExt = (string)$descriptor['ext'];
    $rule = $descriptor['rule'];
    $maxBytes = (int)$rule['maxBytes'];

    $baseDir = eirvanMediaResolveBaseDir(true);
    if ($baseDir === null || !is_writable($baseDir)) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Editorial media storage directory is unavailable or not writable.'];
    }

    $year = gmdate('Y');
    $month = gmdate('m');
    $yearDir = $baseDir . DIRECTORY_SEPARATOR . $year;
    clearstatcache(true, $yearDir);
    if (is_link($yearDir)) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Invalid media year storage symlink configuration.'];
    }
    if (!is_dir($yearDir) && !@mkdir($yearDir, 0755, true)) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Unable to initialize media year storage directory.'];
    }

    $destDir = $yearDir . DIRECTORY_SEPARATOR . $month;
    clearstatcache(true, $destDir);
    if (is_link($destDir) || eirvanMediaPathHasSymlinkSegment($destDir, $baseDir)) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Invalid media month storage symlink configuration.'];
    }
    if (!is_dir($destDir) && !@mkdir($destDir, 0755, true)) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Unable to initialize media month storage directory.'];
    }

    $realDestDir = realpath($destDir);
    if (
        $realDestDir === false ||
        !eirvanMediaIsPathStrictlyInsideBase($realDestDir, $baseDir) ||
        !is_writable($realDestDir)
    ) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Media destination directory failed containment or write checks.'];
    }

    $srcFp = @fopen($sourcePath, 'rb');
    if ($srcFp === false) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Unable to read uploaded media stream.'];
    }

    $tmpPath = $baseDir . DIRECTORY_SEPARATOR . '.upload.tmp-' . bin2hex(random_bytes(8));
    $dstFp = @fopen($tmpPath, 'xb');
    if ($dstFp === false) {
        @fclose($srcFp);
        return ['ok' => false, 'status' => 500, 'reason' => 'Unable to allocate temporary media staging file.'];
    }

    $totalBytes = 0;
    $headSample = '';
    $tailBuffer = '';
    $committed = false;

    try {
        while (!feof($srcFp)) {
            $chunk = fread($srcFp, 65536);
            if ($chunk === false) {
                return ['ok' => false, 'status' => 400, 'reason' => 'Interrupted while reading uploaded media stream.'];
            }
            if ($chunk === '') {
                break;
            }

            $chunkLen = strlen($chunk);
            $totalBytes += $chunkLen;
            if ($totalBytes > $maxBytes) {
                $limitMb = (int)round($maxBytes / (1024 * 1024));
                return ['ok' => false, 'status' => 413, 'reason' => "File exceeds maximum allowed {$limitMb} MB size limit."];
            }

            if (strlen($headSample) < 65536) {
                $headSample .= substr($chunk, 0, 65536 - strlen($headSample));
            }

            $scanWindow = $tailBuffer . $chunk;
            if (eirvanContainsActiveContentMarkers($scanWindow)) {
                return ['ok' => false, 'status' => 400, 'reason' => 'Rejected payload containing active script or markup markers.'];
            }
            $tailBuffer = strlen($chunk) > 64 ? substr($chunk, -64) : $chunk;

            $written = @fwrite($dstFp, $chunk);
            if ($written === false || $written !== $chunkLen) {
                return ['ok' => false, 'status' => 507, 'reason' => 'Failed to write uploaded media bytes to disk.'];
            }
        }

        if (!@fflush($dstFp)) {
            return ['ok' => false, 'status' => 500, 'reason' => 'Failed to flush uploaded media to disk.'];
        }

        @fclose($srcFp);
        $srcFp = null;
        @fclose($dstFp);
        $dstFp = null;

        if ($totalBytes === 0) {
            return ['ok' => false, 'status' => 400, 'reason' => 'Uploaded media file is empty.'];
        }

        $finfoAvailable = false;
        $detectedMime = '';
        if (function_exists('finfo_open')) {
            $finfo = @finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo !== false) {
                $finfoAvailable = true;
                $detectedMime = strtolower(trim((string)@finfo_file($finfo, $tmpPath)));
                @finfo_close($finfo);
            }
        } elseif (function_exists('mime_content_type')) {
            $finfoAvailable = true;
            $detectedMime = strtolower(trim((string)@mime_content_type($tmpPath)));
        }

        if ($finfoAvailable) {
            if ($detectedMime === '') {
                return ['ok' => false, 'status' => 400, 'reason' => 'Unable to verify file MIME signature on server.'];
            }
            if (in_array($detectedMime, EIRVAN_BLOCKED_MEDIA_MIMES, true)) {
                return ['ok' => false, 'status' => 400, 'reason' => "Blocked file content type detected: {$detectedMime}"];
            }
            if (!in_array($detectedMime, $rule['finfoMimes'], true)) {
                return [
                    'ok' => false,
                    'status' => 400,
                    'reason' => "Detected content type ({$detectedMime}) does not match .{$targetExt} media format.",
                ];
            }
        } else {
            $fallbackCheck = eirvanVerifyImageStructureFallback($tmpPath, $targetExt);
            if (empty($fallbackCheck['ok'])) {
                return ['ok' => false, 'status' => 400, 'reason' => (string)$fallbackCheck['reason']];
            }
        }

        $magicCheck = eirvanInspectMediaMagicAndSafety($headSample, $targetExt);
        if (empty($magicCheck['ok'])) {
            return ['ok' => false, 'status' => 400, 'reason' => (string)$magicCheck['reason']];
        }

        $ts = time();
        $randHex = bin2hex(random_bytes(8));
        $finalFileName = sprintf('%s-%d-%s.%s', (string)$descriptor['safeBase'], $ts, $randHex, $targetExt);
        $targetPath = $realDestDir . DIRECTORY_SEPARATOR . $finalFileName;

        if (file_exists($targetPath) || is_link($targetPath)) {
            return ['ok' => false, 'status' => 409, 'reason' => 'Generated destination filename already exists. Please retry.'];
        }

        if (!@rename($tmpPath, $targetPath)) {
            return ['ok' => false, 'status' => 500, 'reason' => 'Failed to move validated media file into uploads directory.'];
        }

        @chmod($targetPath, 0644);
        $committed = true;
        $relPath = "{$year}/{$month}/{$finalFileName}";

        return [
            'ok' => true,
            'id' => substr((string)$descriptor['safeBase'], 0, 48) . '-' . $ts . '-' . substr($randHex, 0, 6),
            'name' => (string)$descriptor['displayName'],
            'filename' => $finalFileName,
            'relPath' => $relPath,
            'url' => eirvanMediaBuildPublicUrl($relPath),
            'mediaType' => (string)$rule['mediaType'],
            'mimeType' => (string)$rule['canonicalMime'],
            'sizeBytes' => $totalBytes,
        ];
    } finally {
        if (is_resource($srcFp)) {
            @fclose($srcFp);
        }
        if (is_resource($dstFp)) {
            @fclose($dstFp);
        }
        if (!$committed && is_file($tmpPath)) {
            @unlink($tmpPath);
        }
    }
}

function eirvanValidateDeleteMediaTarget(string $rawTarget): array
{
    $trimmed = trim($rawTarget);
    if ($trimmed === '') {
        return ['ok' => false, 'status' => 400, 'reason' => 'Media filename is required.'];
    }

    if (
        strpos($trimmed, "\0") !== false ||
        strpos($trimmed, '%') !== false ||
        strpos($trimmed, '\\') !== false ||
        strpos($trimmed, '..') !== false ||
        str_starts_with($trimmed, '/') ||
        str_ends_with($trimmed, '/') ||
        strpos($trimmed, '//') !== false
    ) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Invalid media path or traversal sequence rejected.'];
    }

    $segments = explode('/', $trimmed);
    foreach ($segments as $seg) {
        if ($seg === '' || $seg === '.' || $seg === '..' || str_starts_with($seg, '.')) {
            return ['ok' => false, 'status' => 400, 'reason' => 'Hidden or invalid media path segment rejected.'];
        }
    }

    if (count($segments) === 1) {
        $fileName = $segments[0];
        $mode = 'filename';
    } elseif (count($segments) === 3 && preg_match('/^(?:19|20)\d{2}$/', $segments[0]) && preg_match('/^(?:0[1-9]|1[0-2])$/', $segments[1])) {
        $fileName = $segments[2];
        $mode = 'relpath';
    } else {
        return ['ok' => false, 'status' => 400, 'reason' => 'Invalid media target format.'];
    }

    if (eirvanHasCompoundDangerousExtension($fileName)) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Suspicious compound extension rejected.'];
    }

    if (
        strlen($fileName) > 200 ||
        preg_match('/^[^.\x00-\x1F\x7F\/\\\\][^\/\x00-\x1F\x7F\\\\]*\.(?:jpg|jpeg|jfif|png|webp|avif|gif|mp4|webm|mov|ogv)$/i', $fileName) !== 1
    ) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Invalid media filename.'];
    }

    return [
        'ok' => true,
        'mode' => $mode,
        'target' => $trimmed,
        'fileName' => $fileName,
    ];
}
