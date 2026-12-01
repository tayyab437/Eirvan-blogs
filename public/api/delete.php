<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'DELETE') {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

$filename = $_GET['filename'] ?? '';
if (empty($filename)) {
    $uri = $_SERVER['REQUEST_URI'] ?? '';
    $parts = explode('/', trim($uri, '/'));
    $filename = end($parts);
}

$filename = basename($filename);
if (empty($filename)) {
    http_response_code(400);
    echo json_encode(['error' => 'Invalid filename']);
    exit;
}

$baseDir = realpath(__DIR__ . '/../uploads/media');
$found = false;

if ($baseDir && is_dir($baseDir)) {
    $iterator = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($baseDir, RecursiveDirectoryIterator::SKIP_DOTS),
        RecursiveIteratorIterator::SELF_FIRST
    );
    foreach ($iterator as $file) {
        if ($file->isFile() && basename($file->getPathname()) === $filename) {
            $target = $file->getPathname();
            if (unlink($target)) {
                $found = true;
                break;
            }
        }
    }
}

if ($found) {
    echo json_encode(['success' => true]);
} else {
    http_response_code(404);
    echo json_encode(['error' => 'File not found']);
}
