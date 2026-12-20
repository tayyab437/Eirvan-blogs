<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Product-Id, X-File-Id, X-File-Filename, X-File-Label, X-File-Sample, X-File-Primary, X-Replace-File-Id');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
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

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    http_response_code(500);
    echo json_encode(['error' => 'Firebase configuration not available on server.']);
    exit;
}

$admin = eirvanRequireVerifiedAdmin($cfg);

$productId = eirvanSanitizeSafeId((string)($_SERVER['HTTP_X_PRODUCT_ID'] ?? $_POST['productId'] ?? ''));
if ($productId === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Valid X-Product-Id identifier is required.']);
    exit;
}

$requestedFileId = eirvanSanitizeSafeId((string)($_SERVER['HTTP_X_FILE_ID'] ?? ''));
$fileId = $requestedFileId !== '' ? $requestedFileId : ('file-' . time() . '-' . bin2hex(random_bytes(3)));
$replaceFileId = eirvanSanitizeSafeId((string)($_SERVER['HTTP_X_REPLACE_FILE_ID'] ?? ''));

$isSample = ((string)($_SERVER['HTTP_X_FILE_SAMPLE'] ?? '0')) === '1'
    || strtolower((string)($_SERVER['HTTP_X_FILE_SAMPLE'] ?? '')) === 'true';
$isPrimary = ((string)($_SERVER['HTTP_X_FILE_PRIMARY'] ?? '0')) === '1'
    || strtolower((string)($_SERVER['HTTP_X_FILE_PRIMARY'] ?? '')) === 'true';

$sourcePath = 'php://input';
$originalName = 'product-file';
$clientMime = 'application/octet-stream';

if (isset($_FILES['file'])) {
    $uploadErr = (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($uploadErr !== UPLOAD_ERR_OK) {
        if ($uploadErr === UPLOAD_ERR_INI_SIZE || $uploadErr === UPLOAD_ERR_FORM_SIZE) {
            http_response_code(413);
            echo json_encode(['error' => 'Uploaded file exceeds the server maximum upload size limit.']);
            exit;
        }
        if ($uploadErr === UPLOAD_ERR_PARTIAL) {
            http_response_code(400);
            echo json_encode(['error' => 'File upload was interrupted before completion. Please retry.']);
            exit;
        }
        if ($uploadErr === UPLOAD_ERR_NO_FILE) {
            http_response_code(400);
            echo json_encode(['error' => 'No file payload was received.']);
            exit;
        }
        http_response_code(500);
        echo json_encode(['error' => 'Server temporary upload storage failed during transfer.']);
        exit;
    }
    $sourcePath = (string)($_FILES['file']['tmp_name'] ?? '');
    if ($sourcePath === '' || !is_uploaded_file($sourcePath)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid multipart upload file reference.']);
        exit;
    }
    $originalName = (string)($_FILES['file']['name'] ?? 'product-file');
    $clientMime = (string)($_FILES['file']['type'] ?? 'application/octet-stream');
} else {
    $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLength > EIRVAN_MAX_PRODUCT_FILE_BYTES) {
        http_response_code(413);
        echo json_encode(['error' => 'File exceeds maximum 50 MB size limit.']);
        exit;
    }
    if (empty($_FILES) && empty($_POST) && $contentLength > 0) {
        // Check if raw stream has bytes; if PHP post_max_size discarded it, report 413
        $probe = @fopen('php://input', 'rb');
        $firstByte = $probe !== false ? fread($probe, 1) : '';
        if ($probe !== false) {
            @fclose($probe);
        }
        if ($firstByte === '' || $firstByte === false) {
            http_response_code(413);
            echo json_encode(['error' => 'Upload payload rejected by server post_max_size configuration.']);
            exit;
        }
    }
    $rawHeaderName = (string)($_SERVER['HTTP_X_FILE_FILENAME'] ?? 'product-file.bin');
    $originalName = rawurldecode($rawHeaderName);
    $clientMime = (string)($_SERVER['CONTENT_TYPE'] ?? 'application/octet-stream');
}

$staged = eirvanStageValidatedUploadStream($sourcePath, $originalName, $clientMime);
if (empty($staged['ok'])) {
    http_response_code((int)($staged['status'] ?? 400));
    echo json_encode(['error' => (string)($staged['reason'] ?? 'Invalid digital product file.')]);
    exit;
}

$tmpPath = (string)$staged['tmpPath'];
$rawLabel = rawurldecode((string)($_SERVER['HTTP_X_FILE_LABEL'] ?? ''));
$label = trim($rawLabel) !== '' ? substr(trim($rawLabel), 0, 200) : (string)$staged['fileName'];

$storageKey = sprintf(
    '%s-%s-%s.%s.dat',
    substr($productId, 0, 48),
    substr($fileId, 0, 48),
    bin2hex(random_bytes(6)),
    (string)$staged['format']
);

$baseDir = eirvanGetProtectedBaseDir();
$targetPath = $baseDir . '/files/' . $storageKey;

if (is_link($targetPath) || !@rename($tmpPath, $targetPath)) {
    @unlink($tmpPath);
    http_response_code(500);
    echo json_encode(['error' => 'Failed to move uploaded file into protected storage directory.']);
    exit;
}
@chmod($targetPath, 0640);

$nowIso = gmdate('Y-m-d\TH:i:s\Z');
$privateRecord = [
    'id' => $fileId,
    'fileName' => $staged['fileName'],
    'storageKey' => $storageKey,
    'sha256' => $staged['sha256'],
    'mimeType' => $staged['mimeType'],
    'sizeBytes' => $staged['sizeBytes'],
    'isSample' => $isSample,
    'isPrimary' => $isPrimary,
    'uploadedAt' => $nowIso,
];

$publicRecord = [
    'id' => $fileId,
    'fileName' => $staged['fileName'],
    'label' => $label,
    'format' => $staged['format'],
    'mimeType' => $staged['mimeType'],
    'sizeBytes' => $staged['sizeBytes'],
    'isSample' => $isSample,
    'isPrimary' => $isPrimary,
    'uploadedAt' => $nowIso,
];

$lockResult = eirvanWithProductLock($productId, static function () use (
    $productId,
    $fileId,
    $replaceFileId,
    $isPrimary,
    $nowIso,
    $privateRecord,
    $label,
    $staged,
    $admin,
    $storageKey
): array {
    $manifest = eirvanReadProductManifest($productId);
    if ($manifest === null) {
        eirvanDeleteProtectedDiskFile($storageKey);
        return ['ok' => false, 'status' => 500, 'error' => 'Protected product manifest is unreadable or corrupted. Previous files preserved.'];
    }

    $existingFiles = is_array($manifest['files'] ?? null) ? $manifest['files'] : [];
    $nextFiles = [];
    $oldStorageKeysToDelete = [];

    foreach ($existingFiles as $entry) {
        if (!is_array($entry) || empty($entry['id'])) {
            continue;
        }
        $eid = (string)$entry['id'];
        if ($eid === $fileId || ($replaceFileId !== '' && $eid === $replaceFileId)) {
            if (!empty($entry['storageKey']) && $entry['storageKey'] !== $storageKey) {
                $oldStorageKeysToDelete[] = (string)$entry['storageKey'];
            }
            continue;
        }
        if ($isPrimary) {
            $entry['isPrimary'] = false;
        }
        $nextFiles[] = $entry;
    }

    $nextFiles[] = array_merge($privateRecord, [
        'label' => $label,
        'format' => $staged['format'],
        'uploadedByUid' => $admin['uid'],
    ]);

    $manifest['productId'] = $productId;
    $manifest['updatedAt'] = $nowIso;
    $manifest['files'] = array_values($nextFiles);

    if (!eirvanWriteProductManifest($productId, $manifest)) {
        // Roll back newly uploaded binary immediately; never touch old binaries or old manifest
        eirvanDeleteProtectedDiskFile($storageKey);
        return ['ok' => false, 'status' => 500, 'error' => 'Failed to persist protected product manifest. Previous files remain intact.'];
    }

    // Commit succeeded: now safely delete replaced older binaries
    foreach ($oldStorageKeysToDelete as $oldKey) {
        eirvanDeleteProtectedDiskFile($oldKey);
    }

    return ['ok' => true];
});

if (empty($lockResult['ok'])) {
    // Ensure newly uploaded file cannot linger if lock acquisition itself failed
    if (is_file($targetPath)) {
        eirvanDeleteProtectedDiskFile($storageKey);
    }
    http_response_code((int)($lockResult['status'] ?? 500));
    echo json_encode(['error' => (string)($lockResult['error'] ?? 'Failed to save product upload.')]);
    exit;
}

http_response_code(201);
echo json_encode([
    'file' => $publicRecord,
    'privateFile' => $privateRecord,
], JSON_UNESCAPED_SLASHES);
