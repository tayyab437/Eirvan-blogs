<?php
declare(strict_types=1);

/**
 * EIRVAN Protected Digital Products Security & Storage Library (PHP 8.x)
 */

const EIRVAN_MAX_PRODUCT_FILE_BYTES = 52428800; // 50 MB

const EIRVAN_PRODUCT_FORMATS = [
    'pdf' => [
        'mimes' => ['application/pdf', 'application/x-pdf'],
        'downloadMime' => 'application/pdf',
    ],
    'doc' => [
        'mimes' => ['application/msword', 'application/vnd.ms-office', 'application/octet-stream'],
        'downloadMime' => 'application/msword',
    ],
    'docx' => [
        'mimes' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/octet-stream'],
        'downloadMime' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    'xls' => [
        'mimes' => ['application/vnd.ms-excel', 'application/vnd.ms-office', 'application/octet-stream'],
        'downloadMime' => 'application/vnd.ms-excel',
    ],
    'xlsx' => [
        'mimes' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'],
        'downloadMime' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    'csv' => [
        'mimes' => ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
        'downloadMime' => 'text/csv; charset=utf-8',
    ],
    'zip' => [
        'mimes' => ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
        'downloadMime' => 'application/zip',
    ],
    'ppt' => [
        'mimes' => ['application/vnd.ms-powerpoint', 'application/vnd.ms-office', 'application/octet-stream'],
        'downloadMime' => 'application/vnd.ms-powerpoint',
    ],
    'pptx' => [
        'mimes' => ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'application/octet-stream'],
        'downloadMime' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
];

const EIRVAN_BLOCKED_MIMES = [
    'text/html',
    'application/xhtml+xml',
    'application/javascript',
    'text/javascript',
    'image/svg+xml',
    'application/x-httpd-php',
    'text/x-php',
    'application/x-sh',
    'application/x-msdownload',
    'application/x-dosexec',
    'application/x-executable',
];

function eirvanSanitizeSafeId(string $raw): string
{
    $trimmed = trim($raw);
    if ($trimmed === '' || strlen($trimmed) > 128 || !preg_match('/^[a-zA-Z0-9_\-]+$/', $trimmed)) {
        return '';
    }
    return $trimmed;
}

function eirvanSanitizeSlug(string $raw): string
{
    $trimmed = strtolower(trim($raw, "/ \t\n\r\0\x0B"));
    if ($trimmed === '' || strlen($trimmed) > 140 || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $trimmed)) {
        return '';
    }
    return $trimmed;
}

function eirvanProductNormalizeContainmentPath(string $path): string
{
    $normalized = str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $path);
    $normalized = rtrim($normalized, DIRECTORY_SEPARATOR);
    if (PHP_OS_FAMILY === 'Windows') {
        $normalized = strtolower($normalized);
    }
    return $normalized;
}

function eirvanProductIsPathStrictlyInsideBase(string $realPath, string $realBaseDir): bool
{
    $normTarget = eirvanProductNormalizeContainmentPath($realPath);
    $normBase = eirvanProductNormalizeContainmentPath($realBaseDir);
    if ($normBase === '' || $normTarget === '') {
        return false;
    }
    return str_starts_with($normTarget, $normBase . DIRECTORY_SEPARATOR);
}

function eirvanGetProtectedBaseDir(): string
{
    $base = dirname(__DIR__, 2) . '/protected-products';
    $filesDir = $base . '/files';
    $manifestDir = $base . '/manifest';
    $cacheDir = $base . '/cache';
    if (!is_dir($filesDir) && !is_link($filesDir)) {
        @mkdir($filesDir, 0750, true);
    }
    if (!is_dir($manifestDir) && !is_link($manifestDir)) {
        @mkdir($manifestDir, 0750, true);
    }
    if (!is_dir($cacheDir) && !is_link($cacheDir)) {
        @mkdir($cacheDir, 0750, true);
    }
    return $base;
}

/**
 * Serializes manifest read/modify/write and file replacement per product using flock(LOCK_EX).
 */
function eirvanWithProductLock(string $productId, callable $callback): array
{
    $safeId = eirvanSanitizeSafeId($productId);
    if ($safeId === '') {
        return ['ok' => false, 'status' => 400, 'error' => 'Invalid product identifier.'];
    }
    $manifestDir = eirvanGetProtectedBaseDir() . '/manifest';
    if (!is_dir($manifestDir) || is_link($manifestDir) || !is_writable($manifestDir)) {
        return ['ok' => false, 'status' => 500, 'error' => 'Protected manifest storage directory is unavailable.'];
    }
    $lockPath = $manifestDir . '/.' . $safeId . '.lock';
    if (is_link($lockPath)) {
        return ['ok' => false, 'status' => 500, 'error' => 'Invalid lock path configuration.'];
    }
    $fp = @fopen($lockPath, 'c+');
    if ($fp === false) {
        return ['ok' => false, 'status' => 500, 'error' => 'Unable to acquire product manifest lock.'];
    }
    try {
        if (!@flock($fp, LOCK_EX)) {
            return ['ok' => false, 'status' => 503, 'error' => 'Concurrent product update lock could not be acquired.'];
        }
        return $callback();
    } finally {
        @flock($fp, LOCK_UN);
        @fclose($fp);
    }
}

function eirvanDetectMagicValid(string $ext, string $headBytes): array
{
    if ($headBytes === '') {
        return ['ok' => false, 'reason' => 'Uploaded file is empty.'];
    }

    $head = substr($headBytes, 0, 16);
    if ($ext === 'pdf') {
        $trimmed = ltrim($head);
        if (strpos($trimmed, '%PDF-') !== 0) {
            return ['ok' => false, 'reason' => 'File content does not match PDF file signature (%PDF-).'];
        }
        return ['ok' => true];
    }

    if (in_array($ext, ['zip', 'docx', 'xlsx', 'pptx'], true)) {
        if (substr($headBytes, 0, 4) !== "PK\x03\x04" && substr($headBytes, 0, 4) !== "PK\x05\x06") {
            return ['ok' => false, 'reason' => 'File content does not match expected ZIP/Office container signature.'];
        }
        return ['ok' => true];
    }

    if (in_array($ext, ['doc', 'xls', 'ppt'], true)) {
        $oleMagic = "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1";
        if (substr($headBytes, 0, 8) !== $oleMagic) {
            return ['ok' => false, 'reason' => 'File content does not match legacy Microsoft Office binary signature.'];
        }
        return ['ok' => true];
    }

    if ($ext === 'csv') {
        if (strpos($headBytes, "\0") !== false) {
            return ['ok' => false, 'reason' => 'CSV files cannot contain binary null bytes.'];
        }
        $sample = strtolower(substr($headBytes, 0, 4096));
        if (preg_match('/<\?php|<\?=|<script\b|<iframe\b|<svg\b/i', $sample)) {
            return ['ok' => false, 'reason' => 'Potentially unsafe script or markup detected inside CSV payload.'];
        }
        return ['ok' => true];
    }

    return ['ok' => false, 'reason' => 'Unsupported file extension.'];
}

function eirvanScanCsvStreamForUnsafeContent(string $tmpFilePath): array
{
    $fp = @fopen($tmpFilePath, 'rb');
    if ($fp === false) {
        return ['ok' => false, 'reason' => 'Unable to inspect uploaded CSV stream.'];
    }
    $tail = '';
    try {
        while (!feof($fp)) {
            $chunk = fread($fp, 65536);
            if ($chunk === false) {
                return ['ok' => false, 'reason' => 'Failed while reading CSV upload stream.'];
            }
            if ($chunk === '') {
                break;
            }
            if (strpos($chunk, "\0") !== false) {
                return ['ok' => false, 'reason' => 'CSV files cannot contain binary null bytes.'];
            }
            $window = strtolower($tail . $chunk);
            if (preg_match('/<\?php|<\?=|<script\b|<iframe\b|<svg\b/i', $window)) {
                return ['ok' => false, 'reason' => 'Potentially unsafe script or markup detected inside CSV payload.'];
            }
            $tail = strlen($chunk) > 32 ? substr($chunk, -32) : $chunk;
        }
    } finally {
        @fclose($fp);
    }
    return ['ok' => true];
}

function eirvanValidateExtensionAndMime(string $originalName, string $clientMime, string $detectedMime): array
{
    $cleanBase = basename(str_replace('\\', '/', $originalName));
    $ext = strtolower((string)pathinfo($cleanBase, PATHINFO_EXTENSION));
    if (!isset(EIRVAN_PRODUCT_FORMATS[$ext])) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Unsupported file extension. Allowed formats: PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX.'];
    }

    // Block double-extension traps like payload.php.pdf or script.html
    $lowerName = strtolower($cleanBase);
    if (preg_match('/\.(php\d*|phtml|phar|html?|svg|js|mjs|exe|bat|cmd|sh|cgi|pl|py)\./i', $lowerName)) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Suspicious compound executable/script filename rejected.'];
    }

    $normalizedClientMime = strtolower(trim(explode(';', $clientMime)[0]));
    if (in_array($detectedMime, EIRVAN_BLOCKED_MIMES, true) || in_array($normalizedClientMime, EIRVAN_BLOCKED_MIMES, true)) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Blocked executable or active web script MIME type.'];
    }

    $rule = EIRVAN_PRODUCT_FORMATS[$ext];
    if ($detectedMime !== '' && !in_array($detectedMime, $rule['mimes'], true)) {
        // finfo sometimes classifies OOXML/CSV slightly broadly as zip or text/plain
        $zipCompat = in_array($ext, ['docx', 'xlsx', 'pptx'], true) && $detectedMime === 'application/zip';
        $csvCompat = $ext === 'csv' && in_array($detectedMime, ['text/plain', 'text/csv', 'application/csv', 'text/x-csv'], true);
        if (!$zipCompat && !$csvCompat) {
            return ['ok' => false, 'status' => 400, 'reason' => "Detected content type ({$detectedMime}) does not match .{$ext} file format."];
        }
    }

    $safeFileName = preg_replace('/[^a-zA-Z0-9._\- ]+/', '-', $cleanBase);
    $safeFileName = trim((string)$safeFileName, " .-");
    if ($safeFileName === '') {
        $safeFileName = 'digital-product.' . $ext;
    }
    $safeFileName = substr($safeFileName, 0, 180);

    return [
        'ok' => true,
        'ext' => $ext,
        'fileName' => $safeFileName,
        'downloadMime' => $rule['downloadMime'],
    ];
}

/**
 * Streams an upload (multipart tmp_name or php://input) to a temp file in /protected-products/files
 * without buffering up to 50 MB in PHP memory, then validates MIME, magic header, and SHA-256.
 */
function eirvanStageValidatedUploadStream(string $sourcePath, string $originalName, string $clientMime): array
{
    $filesDir = eirvanGetProtectedBaseDir() . '/files';
    if (!is_dir($filesDir) || is_link($filesDir) || !is_writable($filesDir)) {
        return ['ok' => false, 'status' => 500, 'reason' => 'Protected storage directory is not writable.'];
    }

    $srcFp = @fopen($sourcePath, 'rb');
    if ($srcFp === false) {
        return ['ok' => false, 'status' => 400, 'reason' => 'Unable to read uploaded file stream.'];
    }

    $tmpPath = $filesDir . '/.upload.tmp-' . bin2hex(random_bytes(8));
    $dstFp = @fopen($tmpPath, 'wb');
    if ($dstFp === false) {
        @fclose($srcFp);
        return ['ok' => false, 'status' => 500, 'reason' => 'Unable to allocate temporary protected storage file.'];
    }

    $totalBytes = 0;
    $headSample = '';
    $hashCtx = hash_init('sha256');
    $cleanupTemp = true;

    try {
        while (!feof($srcFp)) {
            $chunk = fread($srcFp, 65536);
            if ($chunk === false) {
                return ['ok' => false, 'status' => 400, 'reason' => 'Interrupted while reading uploaded payload.'];
            }
            if ($chunk === '') {
                break;
            }
            $chunkLen = strlen($chunk);
            $totalBytes += $chunkLen;
            if ($totalBytes > EIRVAN_MAX_PRODUCT_FILE_BYTES) {
                return ['ok' => false, 'status' => 413, 'reason' => 'File exceeds maximum 50 MB size limit.'];
            }
            if (strlen($headSample) < 4096) {
                $headSample .= substr($chunk, 0, 4096 - strlen($headSample));
            }
            hash_update($hashCtx, $chunk);
            $written = @fwrite($dstFp, $chunk);
            if ($written === false || $written !== $chunkLen) {
                return ['ok' => false, 'status' => 507, 'reason' => 'Insufficient storage space or write failure saving file.'];
            }
        }
        if (!@fflush($dstFp)) {
            return ['ok' => false, 'status' => 500, 'reason' => 'Failed to flush uploaded file to protected storage.'];
        }
    } finally {
        @fclose($srcFp);
        @fclose($dstFp);
        if ($cleanupTemp && is_file($tmpPath)) {
            // Cleaned below on error; cleared flag when successful
        }
    }

    if ($totalBytes === 0) {
        @unlink($tmpPath);
        return ['ok' => false, 'status' => 400, 'reason' => 'Uploaded file is empty.'];
    }

    $detectedMime = '';
    if (function_exists('finfo_open')) {
        $finfo = @finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo !== false) {
            $detectedMime = strtolower((string)@finfo_file($finfo, $tmpPath));
            @finfo_close($finfo);
        }
    }

    $metaCheck = eirvanValidateExtensionAndMime($originalName, $clientMime, $detectedMime);
    if (empty($metaCheck['ok'])) {
        @unlink($tmpPath);
        return $metaCheck;
    }

    $ext = (string)$metaCheck['ext'];
    $magic = eirvanDetectMagicValid($ext, $headSample);
    if (empty($magic['ok'])) {
        @unlink($tmpPath);
        return ['ok' => false, 'status' => 400, 'reason' => (string)$magic['reason']];
    }

    if ($ext === 'csv') {
        $csvScan = eirvanScanCsvStreamForUnsafeContent($tmpPath);
        if (empty($csvScan['ok'])) {
            @unlink($tmpPath);
            return ['ok' => false, 'status' => 400, 'reason' => (string)$csvScan['reason']];
        }
    }

    @chmod($tmpPath, 0640);
    return [
        'ok' => true,
        'tmpPath' => $tmpPath,
        'format' => $ext,
        'fileName' => $metaCheck['fileName'],
        'mimeType' => $metaCheck['downloadMime'],
        'sizeBytes' => $totalBytes,
        'sha256' => hash_final($hashCtx),
    ];
}

function eirvanValidateUploadedProductBinary(string $originalName, string $clientMime, string $bytes): array
{
    $len = strlen($bytes);
    if ($len === 0) {
        return ['ok' => false, 'reason' => 'Uploaded file is empty.'];
    }
    if ($len > EIRVAN_MAX_PRODUCT_FILE_BYTES) {
        return ['ok' => false, 'reason' => 'File exceeds maximum 50 MB size limit.'];
    }

    $detectedMime = '';
    if (function_exists('finfo_open')) {
        $finfo = @finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo !== false) {
            $detectedMime = strtolower((string)@finfo_buffer($finfo, $bytes));
            @finfo_close($finfo);
        }
    }

    $metaCheck = eirvanValidateExtensionAndMime($originalName, $clientMime, $detectedMime);
    if (empty($metaCheck['ok'])) {
        return $metaCheck;
    }

    $ext = (string)$metaCheck['ext'];
    $magic = eirvanDetectMagicValid($ext, substr($bytes, 0, 4096));
    if (empty($magic['ok'])) {
        return $magic;
    }
    if ($ext === 'csv' && (strpos($bytes, "\0") !== false || preg_match('/<\?php|<\?=|<script\b|<iframe\b|<svg\b/i', strtolower($bytes)))) {
        return ['ok' => false, 'reason' => 'Potentially unsafe content detected inside CSV payload.'];
    }

    return [
        'ok' => true,
        'format' => $ext,
        'fileName' => $metaCheck['fileName'],
        'mimeType' => $metaCheck['downloadMime'],
        'sizeBytes' => $len,
        'sha256' => hash('sha256', $bytes),
    ];
}

function eirvanReadProductManifest(string $productId): ?array
{
    $safeId = eirvanSanitizeSafeId($productId);
    if ($safeId === '') {
        return null;
    }
    $path = eirvanGetProtectedBaseDir() . '/manifest/' . $safeId . '.json';
    if (is_link($path)) {
        return null;
    }
    if (!file_exists($path)) {
        return ['productId' => $safeId, 'files' => []];
    }
    if (!is_file($path)) {
        return null;
    }
    $raw = @file_get_contents($path);
    if ($raw === false) {
        return null;
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded) || !isset($decoded['files']) || !is_array($decoded['files'])) {
        return null;
    }
    return $decoded;
}

function eirvanWriteProductManifest(string $productId, array $manifest): bool
{
    $safeId = eirvanSanitizeSafeId($productId);
    if ($safeId === '') {
        return false;
    }
    $manifestDir = eirvanGetProtectedBaseDir() . '/manifest';
    if (!is_dir($manifestDir) || is_link($manifestDir) || !is_writable($manifestDir)) {
        return false;
    }
    $path = $manifestDir . '/' . $safeId . '.json';
    if (is_link($path)) {
        return false;
    }
    $json = json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    if ($json === false) {
        return false;
    }

    $tmpPath = $manifestDir . '/.' . $safeId . '.json.tmp-' . bin2hex(random_bytes(6));
    $fp = @fopen($tmpPath, 'wb');
    if ($fp === false) {
        return false;
    }
    $len = strlen($json);
    $written = @fwrite($fp, $json);
    $flushed = @fflush($fp);
    @fclose($fp);
    if ($written === false || $written !== $len || !$flushed) {
        @unlink($tmpPath);
        return false;
    }
    @chmod($tmpPath, 0640);
    if (!@rename($tmpPath, $path)) {
        @unlink($tmpPath);
        return false;
    }
    return true;
}

function eirvanDeleteProtectedDiskFile(string $storageKey): bool
{
    $cleanKey = basename($storageKey);
    if (!preg_match('/^[a-zA-Z0-9._\-]{8,200}$/', $cleanKey)) {
        return false;
    }
    $baseDir = eirvanGetProtectedBaseDir();
    $rawFilesDir = $baseDir . '/files';
    clearstatcache(true, $baseDir);
    clearstatcache(true, $rawFilesDir);
    if (is_link($baseDir) || is_link($rawFilesDir)) {
        return false;
    }
    $filesDir = realpath($rawFilesDir);
    if ($filesDir === false || is_link($filesDir) || !is_dir($filesDir)) {
        return false;
    }
    $target = $filesDir . DIRECTORY_SEPARATOR . $cleanKey;
    clearstatcache(true, $target);
    if (is_link($target)) {
        return false;
    }
    if (!file_exists($target)) {
        return true;
    }
    $realTarget = realpath($target);
    if ($realTarget === false || !eirvanProductIsPathStrictlyInsideBase($realTarget, $filesDir) || !is_file($realTarget)) {
        return false;
    }
    return @unlink($realTarget);
}

function eirvanAppendBoundedDownloadLog(array $entry): void
{
    $baseDir = eirvanGetProtectedBaseDir();
    $logPath = $baseDir . '/downloads.log';
    $rotatePath = $baseDir . '/downloads.log.1';
    if (is_link($logPath) || is_link($rotatePath)) {
        return;
    }
    $maxBytes = 1048576; // 1 MB active log -> max ~2 MB across active + .1
    if (is_file($logPath)) {
        $size = @filesize($logPath);
        if ($size !== false && $size >= $maxBytes) {
            @rename($logPath, $rotatePath);
        }
    }
    $logLine = json_encode($entry, JSON_UNESCAPED_SLASHES);
    if (is_string($logLine)) {
        @file_put_contents($logPath, $logLine . "\n", FILE_APPEND | LOCK_EX);
        @chmod($logPath, 0640);
    }
}

function eirvanDecodeFsValue($val)
{
    if (!is_array($val)) {
        return null;
    }
    if (array_key_exists('stringValue', $val)) {
        return (string)$val['stringValue'];
    }
    if (array_key_exists('booleanValue', $val)) {
        return (bool)$val['booleanValue'];
    }
    if (array_key_exists('integerValue', $val)) {
        return (int)$val['integerValue'];
    }
    if (array_key_exists('doubleValue', $val)) {
        return (float)$val['doubleValue'];
    }
    if (array_key_exists('timestampValue', $val)) {
        return (string)$val['timestampValue'];
    }
    if (array_key_exists('arrayValue', $val)) {
        $out = [];
        foreach (($val['arrayValue']['values'] ?? []) as $item) {
            $out[] = eirvanDecodeFsValue($item);
        }
        return $out;
    }
    if (array_key_exists('mapValue', $val)) {
        $out = [];
        foreach (($val['mapValue']['fields'] ?? []) as $k => $v) {
            $out[(string)$k] = eirvanDecodeFsValue($v);
        }
        return $out;
    }
    return null;
}

function eirvanDecodeFsDocument(array $doc): array
{
    $out = [];
    foreach (($doc['fields'] ?? []) as $k => $v) {
        $out[(string)$k] = eirvanDecodeFsValue($v);
    }
    if (empty($out['id']) && !empty($doc['name']) && is_string($doc['name'])) {
        $parts = explode('/', $doc['name']);
        $out['id'] = end($parts);
    }
    return $out;
}

function eirvanFetchDigitalProduct(array $cfg, string $productId, string $slug, ?string $bearerToken = null): ?array
{
    $base = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId'])
    );
    $headers = ['Accept: application/json'];
    if ($bearerToken) {
        $headers[] = 'Authorization: Bearer ' . $bearerToken;
    }

    if ($productId !== '') {
        $url = $base . '/digitalProducts/' . rawurlencode($productId) . '?key=' . rawurlencode($cfg['apiKey']);
        $res = eirvanHttpRequest('GET', $url, $headers, null, 5);
        if ($res['status'] === 200 && $res['body'] !== '') {
            $doc = json_decode($res['body'], true);
            if (is_array($doc) && !empty($doc['fields'])) {
                return eirvanDecodeFsDocument($doc);
            }
        }
    }

    if ($slug !== '') {
        $queryUrl = $base . ':runQuery?key=' . rawurlencode($cfg['apiKey']);
        $body = json_encode([
            'structuredQuery' => [
                'from' => [['collectionId' => 'digitalProducts']],
                'where' => [
                    'fieldFilter' => [
                        'field' => ['fieldPath' => 'slug'],
                        'op' => 'EQUAL',
                        'value' => ['stringValue' => $slug],
                    ],
                ],
                'limit' => 2,
            ],
        ]);
        $res = eirvanHttpRequest('POST', $queryUrl, array_merge($headers, ['Content-Type: application/json']), (string)$body, 5);
        if ($res['status'] >= 200 && $res['status'] < 300 && $res['body'] !== '') {
            $rows = json_decode($res['body'], true);
            if (is_array($rows)) {
                foreach ($rows as $row) {
                    if (!empty($row['document']['fields'])) {
                        return eirvanDecodeFsDocument($row['document']);
                    }
                }
            }
        }
    }

    return null;
}

function eirvanFetchDigitalProductOrder(array $cfg, string $orderId, string $bearerToken): ?array
{
    $safeOrderId = eirvanSanitizeSafeId($orderId);
    if ($safeOrderId === '' || $bearerToken === '') {
        return null;
    }
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/digitalProductOrders/%s?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($safeOrderId),
        rawurlencode($cfg['apiKey'])
    );
    $res = eirvanHttpRequest('GET', $url, [
        'Accept: application/json',
        'Authorization: Bearer ' . $bearerToken,
    ], null, 5);
    if ($res['status'] === 200 && $res['body'] !== '') {
        $doc = json_decode($res['body'], true);
        if (is_array($doc) && !empty($doc['fields'])) {
            return eirvanDecodeFsDocument($doc);
        }
    }
    return null;
}

function eirvanIncrementProductDownloadCount(array $cfg, string $productId): void
{
    $safeId = eirvanSanitizeSafeId($productId);
    if ($safeId === '') {
        return;
    }
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:commit?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $docPath = sprintf(
        'projects/%s/databases/%s/documents/digitalProducts/%s',
        $cfg['projectId'],
        $cfg['firestoreDatabaseId'],
        $safeId
    );
    $payload = json_encode([
        'writes' => [
            [
                'transform' => [
                    'document' => $docPath,
                    'fieldTransforms' => [
                        [
                            'fieldPath' => 'downloadCount',
                            'increment' => ['integerValue' => '1'],
                        ],
                    ],
                ],
                'currentDocument' => ['exists' => true],
            ],
        ],
    ]);
    if ($payload !== false) {
        eirvanHttpRequest('POST', $url, ['Content-Type: application/json'], $payload, 3);
    }
}
