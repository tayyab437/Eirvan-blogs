<?php
declare(strict_types=1);

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Method not allowed']);
    exit;
}

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/product-security.php';

function sendDownloadError(int $status, string $message): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message]);
    exit;
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    sendDownloadError(500, 'Firebase configuration not available.');
}

$productId = eirvanSanitizeSafeId((string)($_GET['productId'] ?? ''));
$slug = eirvanSanitizeSlug((string)($_GET['slug'] ?? ''));
$requestedFileId = eirvanSanitizeSafeId((string)($_GET['fileId'] ?? ''));
$requestedSample = ((string)($_GET['sample'] ?? '0')) === '1';
$orderId = eirvanSanitizeSafeId((string)($_GET['orderId'] ?? ''));

if ($productId === '' && $slug === '') {
    sendDownloadError(400, 'A valid productId or slug parameter is required.');
}

$bearerToken = eirvanExtractBearerToken();
$callerClaims = $bearerToken !== '' ? eirvanVerifyFirebaseIdToken($bearerToken, $cfg['projectId']) : null;
$staffAccess = $callerClaims !== null ? eirvanResolveStaffAccess($cfg, $callerClaims) : null;
$isCallerAdmin = $staffAccess !== null && in_array($staffAccess['canonicalRole'], ['super_admin', 'admin'], true);

$product = eirvanFetchDigitalProduct($cfg, $productId, $slug, $callerClaims ? $callerClaims['idToken'] : null);
if ($product === null || empty($product['id'])) {
    sendDownloadError(404, 'Digital product not found.');
}

$resolvedProductId = eirvanSanitizeSafeId((string)$product['id']);
if ($resolvedProductId === '') {
    sendDownloadError(404, 'Digital product unavailable.');
}

$status = (string)($product['status'] ?? 'draft');
if ($status !== 'published' && !$isCallerAdmin) {
    sendDownloadError(403, 'This digital product is not publicly available.');
}

if ($status === 'published' && !$isCallerAdmin && !empty($product['publishedAt']) && is_string($product['publishedAt'])) {
    $pubTs = strtotime($product['publishedAt']);
    if ($pubTs !== false && $pubTs > time() + 60) {
        sendDownloadError(403, 'This digital product is scheduled for a future release.');
    }
}

$publicFiles = is_array($product['files'] ?? null) ? $product['files'] : [];
$targetPublicFile = null;

if ($requestedFileId !== '') {
    foreach ($publicFiles as $f) {
        if (is_array($f) && ($f['id'] ?? '') === $requestedFileId) {
            $targetPublicFile = $f;
            break;
        }
    }
} elseif ($requestedSample) {
    foreach ($publicFiles as $f) {
        if (is_array($f) && !empty($f['isSample'])) {
            $targetPublicFile = $f;
            break;
        }
    }
} else {
    foreach ($publicFiles as $f) {
        if (is_array($f) && !empty($f['isPrimary']) && empty($f['isSample'])) {
            $targetPublicFile = $f;
            break;
        }
    }
    if ($targetPublicFile === null) {
        foreach ($publicFiles as $f) {
            if (is_array($f) && empty($f['isSample'])) {
                $targetPublicFile = $f;
                break;
            }
        }
    }
}

if ($targetPublicFile === null || empty($targetPublicFile['id'])) {
    sendDownloadError(404, 'Requested downloadable file was not found for this product.');
}

$targetFileId = eirvanSanitizeSafeId((string)$targetPublicFile['id']);
$isSampleFile = !empty($targetPublicFile['isSample']);
$accessType = (string)($product['accessType'] ?? 'paid');
$accessMode = 'free';

if ($isCallerAdmin) {
    $accessMode = 'admin';
} elseif ($isSampleFile) {
    $accessMode = 'sample';
} elseif ($accessType === 'free') {
    $accessMode = 'free';
} else {
    // Paid product download strictly requires verified signed-in buyer + paid order matching buyer UID & product
    if ($callerClaims === null || empty($callerClaims['emailVerified'])) {
        sendDownloadError(403, 'Sign in and complete purchase verification to download this paid product.');
    }
    if ($orderId === '') {
        sendDownloadError(403, 'A verified paid order reference is required to download this product.');
    }
    $order = eirvanFetchDigitalProductOrder($cfg, $orderId, $callerClaims['idToken']);
    if ($order === null) {
        sendDownloadError(403, 'Order not found or inaccessible.');
    }
    if (($order['productId'] ?? '') !== $resolvedProductId || ($order['customerUid'] ?? '') !== $callerClaims['uid']) {
        sendDownloadError(403, 'Order ownership mismatch.');
    }
    if (($order['status'] ?? '') !== 'paid') {
        sendDownloadError(403, 'Order payment is not settled. Paid gateway confirmation is required.');
    }
    $accessMode = 'paid-order';
}

// Resolve storageKey strictly from protected server manifest (never from user input or public Firestore)
$manifest = eirvanReadProductManifest($resolvedProductId);
if ($manifest === null) {
    sendDownloadError(500, 'Protected storage manifest is unavailable.');
}
$manifestFile = null;
foreach (($manifest['files'] ?? []) as $mf) {
    if (is_array($mf) && ($mf['id'] ?? '') === $targetFileId) {
        $manifestFile = $mf;
        break;
    }
}

if ($manifestFile === null || empty($manifestFile['storageKey'])) {
    sendDownloadError(404, 'Protected file binary missing from server storage manifest.');
}

$storageKey = basename((string)$manifestFile['storageKey']);
$baseDir = eirvanGetProtectedBaseDir();
$rawFilesDir = $baseDir . '/files';
clearstatcache(true, $baseDir);
clearstatcache(true, $rawFilesDir);
if (is_link($baseDir) || is_link($rawFilesDir)) {
    sendDownloadError(500, 'Protected storage directory link configuration is invalid.');
}
$filesDir = realpath($rawFilesDir);
if ($filesDir === false || is_link($filesDir) || !is_dir($filesDir)) {
    sendDownloadError(500, 'Protected storage directory unavailable.');
}
$candidatePath = $filesDir . DIRECTORY_SEPARATOR . $storageKey;
clearstatcache(true, $candidatePath);
if (is_link($candidatePath)) {
    sendDownloadError(403, 'Protected file link configuration is invalid.');
}
$diskPath = realpath($candidatePath);
if ($diskPath === false || !eirvanProductIsPathStrictlyInsideBase($diskPath, $filesDir) || !is_file($diskPath) || is_link($diskPath)) {
    sendDownloadError(404, 'Protected file not found on storage volume.');
}

$downloadName = basename((string)($targetPublicFile['fileName'] ?? $manifestFile['fileName'] ?? ($targetFileId . '.bin')));
$downloadName = preg_replace('/[^a-zA-Z0-9._\- ]+/', '-', $downloadName) ?: 'download';
$mimeType = (string)($targetPublicFile['mimeType'] ?? $manifestFile['mimeType'] ?? 'application/octet-stream');
$fileSize = (int)@filesize($diskPath);

if (!$isCallerAdmin && $status === 'published') {
    eirvanIncrementProductDownloadCount($cfg, $resolvedProductId);
}

eirvanAppendBoundedDownloadLog([
    'ts' => gmdate('c'),
    'productId' => $resolvedProductId,
    'fileId' => $targetFileId,
    'accessMode' => $accessMode,
    'uid' => $callerClaims['uid'] ?? null,
]);

while (ob_get_level() > 0) {
    ob_end_clean();
}

header('Content-Description: File Transfer');
header('Content-Type: ' . $mimeType);
header('Content-Disposition: attachment; filename="' . str_replace('"', '', $downloadName) . '"');
header('Content-Transfer-Encoding: binary');
header('Content-Length: ' . (string)$fileSize);
header('X-Robots-Tag: noindex, nofollow');

readfile($diskPath);
exit;
