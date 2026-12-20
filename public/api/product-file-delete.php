<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Access-Control-Allow-Methods: POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Authorization, Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST' && $_SERVER['REQUEST_METHOD'] !== 'DELETE') {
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

eirvanRequireVerifiedAdmin($cfg);

$rawBody = file_get_contents('php://input');
$body = json_decode(is_string($rawBody) ? $rawBody : '{}', true);
if (!is_array($body)) {
    $body = [];
}

$productId = eirvanSanitizeSafeId((string)($body['productId'] ?? $_GET['productId'] ?? ''));
$fileId = eirvanSanitizeSafeId((string)($body['fileId'] ?? $_GET['fileId'] ?? ''));
$deleteAll = !empty($body['deleteAll']);

if ($productId === '') {
    http_response_code(400);
    echo json_encode(['error' => 'Valid productId is required.']);
    exit;
}

$result = eirvanWithProductLock($productId, static function () use ($productId, $fileId, $deleteAll): array {
    $manifest = eirvanReadProductManifest($productId);
    if ($manifest === null) {
        return ['ok' => false, 'status' => 500, 'error' => 'Protected product manifest is unreadable or invalid.'];
    }

    $existingFiles = is_array($manifest['files'] ?? null) ? $manifest['files'] : [];
    $remainingFiles = [];
    $keysToDelete = [];

    foreach ($existingFiles as $entry) {
        if (!is_array($entry)) {
            continue;
        }
        $eid = (string)($entry['id'] ?? '');
        if ($deleteAll || ($fileId !== '' && $eid === $fileId)) {
            if (!empty($entry['storageKey'])) {
                $keysToDelete[] = (string)$entry['storageKey'];
            }
            continue;
        }
        $remainingFiles[] = $entry;
    }

    if (!$deleteAll) {
        $manifest['productId'] = $productId;
        $manifest['updatedAt'] = gmdate('Y-m-d\TH:i:s\Z');
        $manifest['files'] = array_values($remainingFiles);
        if (!eirvanWriteProductManifest($productId, $manifest)) {
            return ['ok' => false, 'status' => 500, 'error' => 'Failed to persist updated manifest before removing file.'];
        }
    }

    $failedKeys = [];
    foreach ($keysToDelete as $key) {
        if (!eirvanDeleteProtectedDiskFile($key)) {
            $failedKeys[] = $key;
        }
    }

    if ($deleteAll) {
        if (count($failedKeys) > 0) {
            return ['ok' => false, 'status' => 500, 'error' => 'Failed to delete one or more protected files from storage.'];
        }
        $manifestPath = eirvanGetProtectedBaseDir() . '/manifest/' . $productId . '.json';
        if (is_link($manifestPath)) {
            return ['ok' => false, 'status' => 500, 'error' => 'Refusing to delete symlinked manifest file.'];
        }
        if (file_exists($manifestPath) && !@unlink($manifestPath)) {
            return ['ok' => false, 'status' => 500, 'error' => 'Failed to remove product manifest file.'];
        }
    } elseif (count($failedKeys) > 0) {
        return ['ok' => false, 'status' => 500, 'error' => 'Manifest updated, but disk file deletion failed or was blocked (symlink/permissions).'];
    }

    return ['ok' => true];
});

if (empty($result['ok'])) {
    http_response_code((int)($result['status'] ?? 500));
    echo json_encode(['error' => (string)($result['error'] ?? 'Failed to delete protected product file.')]);
    exit;
}

echo json_encode(['deleted' => true, 'productId' => $productId, 'fileId' => $fileId]);
