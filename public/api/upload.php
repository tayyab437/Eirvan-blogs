<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type, X-Media-Filename');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

$fileData = null;
$originalName = 'upload';
$mimeType = 'application/octet-stream';

if (isset($_FILES['file']) && $_FILES['file']['error'] === UPLOAD_ERR_OK) {
    $fileData = file_get_contents($_FILES['file']['tmp_name']);
    $originalName = $_FILES['file']['name'];
    $mimeType = $_FILES['file']['type'] ?? mime_content_type($_FILES['file']['tmp_name']);
} elseif (isset($_FILES['upload']) && $_FILES['upload']['error'] === UPLOAD_ERR_OK) {
    $fileData = file_get_contents($_FILES['upload']['tmp_name']);
    $originalName = $_FILES['upload']['name'];
    $mimeType = $_FILES['upload']['type'] ?? mime_content_type($_FILES['upload']['tmp_name']);
} else {
    $raw = file_get_contents('php://input');
    if (!empty($raw)) {
        $fileData = $raw;
        $originalName = isset($_SERVER['HTTP_X_MEDIA_FILENAME']) ? urldecode($_SERVER['HTTP_X_MEDIA_FILENAME']) : 'upload.bin';
        $mimeType = $_SERVER['CONTENT_TYPE'] ?? 'application/octet-stream';
    }
}

if (empty($fileData)) {
    http_response_code(400);
    echo json_encode(['error' => 'No file uploaded or upload error.']);
    exit;
}

$sizeBytes = strlen($fileData);
$mimeType = strtolower(trim(explode(';', $mimeType)[0]));

$allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];
$allowedVideoTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'];

$isImage = in_array($mimeType, $allowedImageTypes, true);
$isVideo = in_array($mimeType, $allowedVideoTypes, true);

if (!$isImage && !$isVideo) {
    http_response_code(400);
    echo json_encode(['error' => 'Unsupported media type: ' . $mimeType]);
    exit;
}

$maxBytes = $isImage ? (15 * 1024 * 1024) : (50 * 1024 * 1024);
if ($sizeBytes > $maxBytes) {
    http_response_code(400);
    echo json_encode(['error' => 'File exceeds maximum allowed size.']);
    exit;
}

$year = date('Y');
$month = date('m');
$uploadDir = __DIR__ . '/../uploads/media/' . $year . '/' . $month . '/';

if (!file_exists($uploadDir)) {
    mkdir($uploadDir, 0755, true);
}

$ext = pathinfo($originalName, PATHINFO_EXTENSION);
if (empty($ext)) {
    $ext = $isImage ? 'jpg' : 'mp4';
}
$safeBase = preg_replace('/[^a-z0-9_-]/i', '-', pathinfo($originalName, PATHINFO_FILENAME));
$safeBase = trim($safeBase, '-');
if (empty($safeBase)) {
    $safeBase = $isImage ? 'image' : 'video';
}
$safeBase = substr($safeBase, 0, 48);

$filename = $safeBase . '-' . time() . '-' . substr(md5(uniqid()), 0, 6) . '.' . strtolower($ext);
$targetPath = $uploadDir . $filename;

if (file_put_contents($targetPath, $fileData) === false) {
    http_response_code(500);
    echo json_encode(['error' => 'Failed to save file on server disk.']);
    exit;
}

$host = $_SERVER['HTTP_HOST'] ?? 'eirvan.com';
$protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'https';
$publicUrl = "{$protocol}://{$host}/uploads/media/{$year}/{$month}/{$filename}";
$assetId = $safeBase . '-' . time() . '-' . substr(md5($filename), 0, 6);

echo json_encode([
    'id' => $assetId,
    'name' => $originalName,
    'url' => $publicUrl,
    'mediaType' => $isVideo ? 'video' : 'image',
    'mimeType' => $mimeType,
    'sizeBytes' => $sizeBytes
]);
