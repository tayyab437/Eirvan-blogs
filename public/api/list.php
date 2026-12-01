<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');

$baseDir = __DIR__ . '/../uploads/media';
$files = [];

if (is_dir($baseDir)) {
    $iterator = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($baseDir, RecursiveDirectoryIterator::SKIP_DOTS),
        RecursiveIteratorIterator::SELF_FIRST
    );

    $host = $_SERVER['HTTP_HOST'] ?? 'eirvan.com';
    $protocol = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'https';

    foreach ($iterator as $file) {
        if ($file->isFile()) {
            $filePath = $file->getPathname();
            $relPath = str_replace(realpath($baseDir) . DIRECTORY_SEPARATOR, '', realpath($filePath));
            $relPath = str_replace(DIRECTORY_SEPARATOR, '/', $relPath);
            $url = "{$protocol}://{$host}/uploads/media/{$relPath}";
            $mimeType = mime_content_type($filePath) ?: 'application/octet-stream';
            $size = filesize($filePath);
            $time = date('c', filemtime($filePath));
            $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
            $mediaType = in_array($ext, ['mp4', 'webm', 'mov', 'ogg'], true) ? 'video' : 'image';
            $name = basename($filePath);
            $id = md5($relPath);

            $files[] = [
                'id' => $id,
                'name' => $name,
                'url' => $url,
                'mediaType' => $mediaType,
                'mimeType' => $mimeType,
                'sizeBytes' => $size,
                'createdAt' => $time
            ];
        }
    }
}

echo json_encode(['files' => $files]);
