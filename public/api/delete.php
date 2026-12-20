<?php
declare(strict_types=1);

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/media-security.php';

eirvanSendMediaSecurityHeaders('DELETE, OPTIONS', 'Authorization, Content-Type');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'DELETE') {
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

// Media deletion is strictly reserved for verified full administrators (super_admin, admin).
// admin_editor, editor, and reader accounts are always denied.
eirvanRequireVerifiedAdmin($cfg);

$rawTarget = '';
if (isset($_GET['filename']) && is_string($_GET['filename'])) {
    $rawTarget = $_GET['filename'];
} else {
    $uri = (string)($_SERVER['REQUEST_URI'] ?? '');
    $pathOnly = (string)(parse_url($uri, PHP_URL_PATH) ?: '');
    $marker = '/delete.php/';
    $pos = strpos($pathOnly, $marker);
    if ($pos !== false) {
        $rawTarget = rawurldecode(substr($pathOnly, $pos + strlen($marker)));
    }
}

if ($rawTarget === '') {
    $rawBody = @file_get_contents('php://input');
    if (is_string($rawBody) && trim($rawBody) !== '') {
        $decodedBody = json_decode($rawBody, true);
        if (is_array($decodedBody) && isset($decodedBody['filename']) && is_string($decodedBody['filename'])) {
            $rawTarget = $decodedBody['filename'];
        }
    }
}

$validated = eirvanValidateDeleteMediaTarget($rawTarget);
if (empty($validated['ok'])) {
    http_response_code((int)($validated['status'] ?? 400));
    echo json_encode(['error' => (string)($validated['reason'] ?? 'Invalid media filename.')]);
    exit;
}

$rawPublicDir = dirname(__DIR__);
$realPublicDir = realpath($rawPublicDir);
$rawUploadsDir = $rawPublicDir . DIRECTORY_SEPARATOR . 'uploads';
$rawMediaDir = $rawUploadsDir . DIRECTORY_SEPARATOR . 'media';

clearstatcache(true, $rawUploadsDir);
clearstatcache(true, $rawMediaDir);

if (is_link($rawUploadsDir) || is_link($rawMediaDir)) {
    http_response_code(500);
    echo json_encode(['error' => 'Invalid symlinked media storage directory configuration.']);
    exit;
}

if (!is_dir($rawMediaDir)) {
    http_response_code(404);
    echo json_encode(['error' => 'File not found']);
    exit;
}

$realUploadsDir = realpath($rawUploadsDir);
$baseDir = realpath($rawMediaDir);
if (
    $realPublicDir === false ||
    $realUploadsDir === false ||
    $baseDir === false ||
    !is_dir($baseDir) ||
    is_link($baseDir) ||
    !eirvanMediaIsPathStrictlyInsideBase($realUploadsDir, $realPublicDir) ||
    !eirvanMediaIsPathStrictlyInsideBase($baseDir, $realUploadsDir)
) {
    http_response_code(500);
    echo json_encode(['error' => 'Media storage directory is unavailable.']);
    exit;
}

$found = false;

if ($validated['mode'] === 'relpath') {
    $parts = explode('/', (string)$validated['target']);
    $yearDir = $baseDir . DIRECTORY_SEPARATOR . $parts[0];
    $monthDir = $yearDir . DIRECTORY_SEPARATOR . $parts[1];
    $candidate = $monthDir . DIRECTORY_SEPARATOR . $parts[2];

    clearstatcache(true, $yearDir);
    clearstatcache(true, $monthDir);
    clearstatcache(true, $candidate);

    if (
        is_link($yearDir) ||
        is_link($monthDir) ||
        is_link($candidate) ||
        eirvanMediaPathHasSymlinkSegment($candidate, $baseDir)
    ) {
        http_response_code(400);
        echo json_encode(['error' => 'Refusing to follow or delete symlinked media path.']);
        exit;
    }

    if (file_exists($candidate) && !is_file($candidate)) {
        http_response_code(400);
        echo json_encode(['error' => 'Refusing to delete non-file media target.']);
        exit;
    }

    if (is_file($candidate)) {
        $realTarget = realpath($candidate);
        if ($realTarget === false || !eirvanMediaIsPathStrictlyInsideBase($realTarget, $baseDir)) {
            http_response_code(400);
            echo json_encode(['error' => 'Resolved media path escaped storage containment boundary.']);
            exit;
        }
        if (@unlink($realTarget)) {
            $found = true;
        } else {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to delete media file from server storage.']);
            exit;
        }
    }
} else {
    $targetFileName = (string)$validated['fileName'];
    $directCandidate = $baseDir . DIRECTORY_SEPARATOR . $targetFileName;
    clearstatcache(true, $directCandidate);
    if (is_link($directCandidate)) {
        http_response_code(400);
        echo json_encode(['error' => 'Refusing to follow or delete symlinked media target.']);
        exit;
    }
    if (file_exists($directCandidate) && !is_file($directCandidate)) {
        http_response_code(400);
        echo json_encode(['error' => 'Refusing to delete non-file media target.']);
        exit;
    }

    $dirIterator = new RecursiveDirectoryIterator($baseDir, FilesystemIterator::SKIP_DOTS);
    $filterIterator = new RecursiveCallbackFilterIterator(
        $dirIterator,
        static function (SplFileInfo $current) use ($targetFileName, $baseDir): bool {
            $entryPath = $current->getPathname();
            $entryName = $current->getFilename();
            if (str_starts_with($entryName, '.')) {
                return false;
            }
            if ($entryName === $targetFileName) {
                return true;
            }
            clearstatcache(true, $entryPath);
            if ($current->isLink() || is_link($entryPath) || eirvanMediaPathHasSymlinkSegment($entryPath, $baseDir)) {
                return false;
            }
            return true;
        }
    );
    $iterator = new RecursiveIteratorIterator(
        $filterIterator,
        RecursiveIteratorIterator::SELF_FIRST
    );
    foreach ($iterator as $entry) {
        $entryPath = $entry->getPathname();
        $entryName = $entry->getFilename();
        if (str_starts_with($entryName, '.')) {
            continue;
        }
        if ($entryName !== $targetFileName) {
            continue;
        }
        clearstatcache(true, $entryPath);
        if ($entry->isLink() || is_link($entryPath) || eirvanMediaPathHasSymlinkSegment($entryPath, $baseDir)) {
            http_response_code(400);
            echo json_encode(['error' => 'Refusing to follow or delete symlinked media target.']);
            exit;
        }
        if (!$entry->isFile()) {
            http_response_code(400);
            echo json_encode(['error' => 'Refusing to delete non-file media target.']);
            exit;
        }
        $realTarget = realpath($entryPath);
        if ($realTarget === false || !eirvanMediaIsPathStrictlyInsideBase($realTarget, $baseDir)) {
            http_response_code(400);
            echo json_encode(['error' => 'Resolved media path escaped storage containment boundary.']);
            exit;
        }
        if (@unlink($realTarget)) {
            $found = true;
            break;
        }
        http_response_code(500);
        echo json_encode(['error' => 'Failed to delete media file from server storage.']);
        exit;
    }
}

if ($found) {
    echo json_encode(['success' => true]);
} else {
    http_response_code(404);
    echo json_encode(['error' => 'File not found']);
}
