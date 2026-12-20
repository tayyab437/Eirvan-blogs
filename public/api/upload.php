<?php
declare(strict_types=1);

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/media-security.php';

eirvanSendMediaSecurityHeaders('POST, OPTIONS', 'Authorization, Content-Type, X-Media-Filename');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    http_response_code(500);
    echo json_encode(['error' => 'Firebase configuration not available on server.']);
    exit;
}

eirvanRequireMediaUploadAccess($cfg);

$sourcePath = 'php://input';
$originalName = '';
$clientMime = 'application/octet-stream';

$uploadField = null;
if (isset($_FILES['file'])) {
    $uploadField = $_FILES['file'];
} elseif (isset($_FILES['upload'])) {
    $uploadField = $_FILES['upload'];
}

if (is_array($uploadField)) {
    $uploadErr = (int)($uploadField['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($uploadErr !== UPLOAD_ERR_OK) {
        if ($uploadErr === UPLOAD_ERR_INI_SIZE || $uploadErr === UPLOAD_ERR_FORM_SIZE) {
            http_response_code(413);
            echo json_encode(['error' => 'Uploaded media file exceeds the server maximum upload size limit.']);
            exit;
        }
        if ($uploadErr === UPLOAD_ERR_PARTIAL) {
            http_response_code(400);
            echo json_encode(['error' => 'Media upload was interrupted before completion. Please retry.']);
            exit;
        }
        if ($uploadErr === UPLOAD_ERR_NO_FILE) {
            http_response_code(400);
            echo json_encode(['error' => 'No media file payload was received.']);
            exit;
        }
        http_response_code(500);
        echo json_encode(['error' => 'Server temporary upload storage failed during transfer.']);
        exit;
    }

    $sourcePath = (string)($uploadField['tmp_name'] ?? '');
    if ($sourcePath === '' || !is_uploaded_file($sourcePath)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid multipart upload file reference.']);
        exit;
    }
    $originalName = (string)($uploadField['name'] ?? '');
    $clientMime = (string)($uploadField['type'] ?? 'application/octet-stream');
} else {
    $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLength > EIRVAN_MEDIA_VIDEO_MAX_BYTES) {
        http_response_code(413);
        echo json_encode(['error' => 'Media file exceeds maximum allowed 50 MB size limit.']);
        exit;
    }
    if (empty($_FILES) && empty($_POST) && $contentLength > 0) {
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

    $rawHeaderName = (string)($_SERVER['HTTP_X_MEDIA_FILENAME'] ?? '');
    $originalName = rawurldecode($rawHeaderName);
    $clientMime = (string)($_SERVER['CONTENT_TYPE'] ?? 'application/octet-stream');
}

$staged = eirvanStageValidatedMediaUpload($sourcePath, $originalName, $clientMime);
if (empty($staged['ok'])) {
    http_response_code((int)($staged['status'] ?? 400));
    echo json_encode(['error' => (string)($staged['reason'] ?? 'Invalid media upload payload.')]);
    exit;
}

http_response_code(201);
echo json_encode([
    'id' => $staged['id'],
    'name' => $staged['name'],
    'url' => $staged['url'],
    'mediaType' => $staged['mediaType'],
    'mimeType' => $staged['mimeType'],
    'sizeBytes' => $staged['sizeBytes'],
], JSON_UNESCAPED_SLASHES);
