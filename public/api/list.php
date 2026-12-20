<?php
declare(strict_types=1);

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/media-security.php';

eirvanSendMediaSecurityHeaders('GET, OPTIONS', 'Authorization, Content-Type');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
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

eirvanRequireMediaListAccess($cfg);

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
    echo json_encode(['files' => []], JSON_UNESCAPED_SLASHES);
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

$files = [];
$finfo = function_exists('finfo_open') ? @finfo_open(FILEINFO_MIME_TYPE) : false;

try {
    $dirIterator = new RecursiveDirectoryIterator($baseDir, FilesystemIterator::SKIP_DOTS);
    $filterIterator = new RecursiveCallbackFilterIterator(
        $dirIterator,
        static function (SplFileInfo $current) use ($baseDir): bool {
            $entryPath = $current->getPathname();
            $baseName = $current->getFilename();
            if (str_starts_with($baseName, '.')) {
                return false;
            }
            clearstatcache(true, $entryPath);
            if ($current->isLink() || is_link($entryPath) || eirvanMediaPathHasSymlinkSegment($entryPath, $baseDir)) {
                return false;
            }
            if ($current->isDir()) {
                $realSubDir = realpath($entryPath);
                if ($realSubDir === false || !eirvanMediaIsPathStrictlyInsideBase($realSubDir, $baseDir)) {
                    return false;
                }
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
        $baseName = $entry->getFilename();

        if (str_starts_with($baseName, '.')) {
            continue;
        }
        clearstatcache(true, $entryPath);
        if ($entry->isLink() || is_link($entryPath) || eirvanMediaPathHasSymlinkSegment($entryPath, $baseDir)) {
            continue;
        }
        if (!$entry->isFile()) {
            continue;
        }

        $realFile = realpath($entryPath);
        if ($realFile === false || !eirvanMediaIsPathStrictlyInsideBase($realFile, $baseDir)) {
            continue;
        }

        $relPath = str_replace(DIRECTORY_SEPARATOR, '/', substr($realFile, strlen($baseDir . DIRECTORY_SEPARATOR)));
        if ($relPath === '' || preg_match('#(?:^|/)\.#', $relPath)) {
            continue;
        }
        if (eirvanHasCompoundDangerousExtension($baseName)) {
            continue;
        }

        $ext = strtolower((string)pathinfo($baseName, PATHINFO_EXTENSION));
        if (!isset(EIRVAN_MEDIA_FORMATS[$ext])) {
            continue;
        }

        $formatRule = EIRVAN_MEDIA_FORMATS[$ext];
        $mimeType = $formatRule['canonicalMime'];
        if ($finfo !== false) {
            $detected = strtolower(trim((string)@finfo_file($finfo, $realFile)));
            if ($detected !== '' && in_array($detected, EIRVAN_BLOCKED_MEDIA_MIMES, true)) {
                continue;
            }
            if ($detected !== '' && in_array($detected, $formatRule['finfoMimes'], true)) {
                $mimeType = $formatRule['canonicalMime'];
            }
        }

        $size = (int)@filesize($realFile);
        $mtime = (int)@filemtime($realFile);

        $files[] = [
            'id' => md5($relPath),
            'name' => $baseName,
            'url' => eirvanMediaBuildPublicUrl($relPath),
            'mediaType' => $formatRule['mediaType'],
            'mimeType' => $mimeType,
            'sizeBytes' => $size,
            'createdAt' => gmdate('c', $mtime > 0 ? $mtime : time()),
            '_mtime' => $mtime,
        ];
    }
} finally {
    if ($finfo !== false) {
        @finfo_close($finfo);
    }
}

usort($files, static fn(array $a, array $b): int => ($b['_mtime'] ?? 0) <=> ($a['_mtime'] ?? 0));
$files = array_map(static function (array $item): array {
    unset($item['_mtime']);
    return $item;
}, $files);

echo json_encode(['files' => $files], JSON_UNESCAPED_SLASHES);
