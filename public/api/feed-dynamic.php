<?php
declare(strict_types=1);

/**
 * EIRVAN Dynamic Sitemap & RSS Feed Endpoint (IONOS Apache + PHP)
 *
 * Serves live sitemap.xml and rss.xml/feed.xml reflecting newly published Firestore
 * articles immediately without requiring a static rebuild, falling back cleanly
 * to the prebuilt static XML files on disk if Firestore is unreachable.
 */

const FEED_SITE_URL = 'https://eirvan.com';
const FEED_SITE_NAME = 'EIRVAN';
const FEED_DEFAULT_IMAGE = FEED_SITE_URL . '/images/editorial/about-library-1200.jpg';

$type = strtolower((string)($_GET['type'] ?? ''));
if ($type === '' && isset($_SERVER['REQUEST_URI'])) {
    $uriPath = strtolower((string)parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH));
    if (strpos($uriPath, 'sitemap') !== false) {
        $type = 'sitemap';
    } else {
        $type = 'rss';
    }
}
$type = ($type === 'sitemap') ? 'sitemap' : 'rss';

function xmlEscape(string $str): string
{
    return htmlspecialchars($str, ENT_XML1 | ENT_COMPAT, 'UTF-8');
}

function serveStaticFallback(string $type): void
{
    $file = $type === 'sitemap' ? __DIR__ . '/../sitemap.xml' : __DIR__ . '/../rss.xml';
    if (is_file($file)) {
        http_response_code(200);
        header($type === 'sitemap' ? 'Content-Type: application/xml; charset=utf-8' : 'Content-Type: application/rss+xml; charset=utf-8');
        header('Access-Control-Allow-Origin: *');
        header('Cache-Control: public, max-age=300');
        readfile($file);
        exit;
    }
    http_response_code(404);
    exit;
}

function loadConfig(): ?array
{
    foreach ([__DIR__ . '/firebase-public-config.json', __DIR__ . '/../../firebase-applet-config.json'] as $file) {
        if (is_file($file)) {
            $decoded = json_decode((string)@file_get_contents($file), true);
            if (is_array($decoded) && !empty($decoded['projectId']) && !empty($decoded['apiKey'])) {
                return [
                    'projectId' => (string)$decoded['projectId'],
                    'apiKey' => (string)$decoded['apiKey'],
                    'firestoreDatabaseId' => !empty($decoded['firestoreDatabaseId'])
                        ? (string)$decoded['firestoreDatabaseId']
                        : '(default)',
                ];
            }
        }
    }
    return null;
}

function decodeFsVal($val)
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
            $out[] = decodeFsVal($item);
        }
        return $out;
    }
    if (array_key_exists('mapValue', $val)) {
        $out = [];
        foreach (($val['mapValue']['fields'] ?? []) as $k => $v) {
            $out[(string)$k] = decodeFsVal($v);
        }
        return $out;
    }
    return null;
}

function fetchPublishedArticles(array $cfg): ?array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $body = json_encode([
        'structuredQuery' => [
            'from' => [['collectionId' => 'articles']],
            'where' => [
                'fieldFilter' => [
                    'field' => ['fieldPath' => 'status'],
                    'op' => 'EQUAL',
                    'value' => ['stringValue' => 'published'],
                ],
            ],
            'limit' => 500,
        ],
    ]);
    if ($body === false) {
        return null;
    }

    $respBody = '';
    $status = 0;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => 4,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $r = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $respBody = is_string($r) ? $r : '';
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\nContent-Length: " . strlen($body) . "\r\n",
                'content' => $body,
                'timeout' => 4,
                'ignore_errors' => true,
            ],
        ]);
        $r = @file_get_contents($url, false, $ctx);
        $respBody = is_string($r) ? $r : '';
        if (isset($http_response_header) && is_array($http_response_header)) {
            foreach ($http_response_header as $hdr) {
                if (preg_match('#^HTTP/\S+\s+(\d{3})#', $hdr, $m)) {
                    $status = (int)$m[1];
                    break;
                }
            }
        }
    }

    if ($status < 200 || $status >= 300 || $respBody === '') {
        return null;
    }

    $rows = json_decode($respBody, true);
    if (!is_array($rows)) {
        return null;
    }

    $now = time();
    $list = [];
    foreach ($rows as $row) {
        if (empty($row['document']['fields']) || !is_array($row['document']['fields'])) {
            continue;
        }
        $art = [];
        foreach ($row['document']['fields'] as $k => $v) {
            $art[(string)$k] = decodeFsVal($v);
        }
        unset($art['editorialNotes']);
        if (($art['status'] ?? '') !== 'published' || empty($art['slug']) || empty($art['title'])) {
            continue;
        }
        if (!empty($art['scheduledAt']) && is_string($art['scheduledAt'])) {
            $schedTs = strtotime($art['scheduledAt']);
            if ($schedTs !== false && $schedTs > $now) {
                continue;
            }
        }
        $directives = strtolower((string)($art['robotsDirective'] ?? 'index, follow'));
        if (preg_match('/\b(?:noindex|none)\b/', $directives)) {
            continue;
        }
        $list[] = $art;
    }

    usort($list, static function (array $a, array $b): int {
        $ta = strtotime((string)($a['publishedAt'] ?? $a['updatedAt'] ?? '')) ?: 0;
        $tb = strtotime((string)($b['publishedAt'] ?? $b['updatedAt'] ?? '')) ?: 0;
        return $tb <=> $ta;
    });

    return $list;
}

function normCatSlug(string $raw): array
{
    $map = [
        'technology' => ['Technology', 'technology'],
        'technology & ai' => ['Technology', 'technology'],
        'business' => ['Business', 'business'],
        'global markets & finance' => ['Business', 'business'],
        'lifestyle' => ['Lifestyle', 'lifestyle'],
        'biotech & longevity' => ['Lifestyle', 'lifestyle'],
        'education' => ['Education', 'education'],
        'productivity & mindset' => ['Education', 'education'],
        'future of work' => ['Education', 'education'],
        'news' => ['News', 'news'],
    ];
    return $map[strtolower(trim($raw))] ?? ['Technology', 'technology'];
}

function absImage(string $url): string
{
    $t = trim($url);
    if ($t === '' || preg_match('#^(?:https?://(?:www\.)?eirvan\.com)?/uploads/media/[^/]+$#i', $t)) {
        return FEED_DEFAULT_IMAGE;
    }
    if (strpos($t, 'http://') === 0 || strpos($t, 'https://') === 0) {
        return $t;
    }
    return FEED_SITE_URL . (strpos($t, '/') === 0 ? $t : '/' . $t);
}

function fetchPublishedDigitalProducts(array $cfg): array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $body = json_encode([
        'structuredQuery' => [
            'from' => [['collectionId' => 'digitalProducts']],
            'where' => [
                'fieldFilter' => [
                    'field' => ['fieldPath' => 'status'],
                    'op' => 'EQUAL',
                    'value' => ['stringValue' => 'published'],
                ],
            ],
            'limit' => 200,
        ],
    ]);
    if ($body === false) {
        return [];
    }

    $respBody = '';
    $status = 0;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => 4,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $r = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $respBody = is_string($r) ? $r : '';
    }
    if ($status < 200 || $status >= 300 || $respBody === '') {
        return [];
    }
    $rows = json_decode($respBody, true);
    if (!is_array($rows)) {
        return [];
    }
    $now = time();
    $list = [];
    foreach ($rows as $row) {
        if (empty($row['document']['fields']) || !is_array($row['document']['fields'])) {
            continue;
        }
        $prod = [];
        foreach ($row['document']['fields'] as $k => $v) {
            $prod[(string)$k] = decodeFsVal($v);
        }
        if (($prod['status'] ?? '') !== 'published' || empty($prod['slug']) || empty($prod['title'])) {
            continue;
        }
        if (!empty($prod['publishedAt']) && is_string($prod['publishedAt'])) {
            $pubTs = strtotime($prod['publishedAt']);
            if ($pubTs !== false && $pubTs > $now + 60) {
                continue;
            }
        }
        $list[] = $prod;
    }
    return $list;
}

$cfg = loadConfig();
if ($cfg === null) {
    serveStaticFallback($type);
}

$articles = fetchPublishedArticles($cfg);
if ($articles === null) {
    serveStaticFallback($type);
}

if ($type === 'sitemap') {
    $today = gmdate('Y-m-d');
    $urls = [];

    if (count($articles) > 0) {
        $urls[] = ['loc' => FEED_SITE_URL . '/', 'lastmod' => $today, 'changefreq' => 'daily', 'priority' => '1.0'];
    }

    $urls[] = ['loc' => FEED_SITE_URL . '/tools', 'lastmod' => $today, 'changefreq' => 'weekly', 'priority' => '0.8'];
    $urls[] = ['loc' => FEED_SITE_URL . '/store', 'lastmod' => $today, 'changefreq' => 'weekly', 'priority' => '0.8'];

    foreach (['about', 'editorial-policy', 'corrections-policy', 'contact', 'advertise', 'privacy', 'terms'] as $sr) {
        $urls[] = ['loc' => FEED_SITE_URL . '/' . $sr, 'lastmod' => $today, 'changefreq' => 'monthly', 'priority' => '0.6'];
    }

    $catCounts = ['technology' => 0, 'business' => 0, 'lifestyle' => 0, 'education' => 0, 'news' => 0];
    $authorSet = [];
    foreach ($articles as $art) {
        [, $cSlug] = normCatSlug((string)($art['category'] ?? 'Technology'));
        $catCounts[$cSlug] = ($catCounts[$cSlug] ?? 0) + 1;
        $aSlug = (string)($art['author']['slug'] ?? '');
        if ($aSlug !== '') {
            $authorSet[$aSlug] = true;
        }
    }

    foreach ($catCounts as $cSlug => $cnt) {
        if ($cnt > 0) {
            $urls[] = ['loc' => FEED_SITE_URL . '/category/' . $cSlug, 'lastmod' => $today, 'changefreq' => 'daily', 'priority' => '0.9'];
        }
    }
    foreach (array_keys($authorSet) as $aSlug) {
        $urls[] = ['loc' => FEED_SITE_URL . '/author/' . $aSlug, 'lastmod' => $today, 'changefreq' => 'weekly', 'priority' => '0.7'];
    }

    foreach ($articles as $art) {
        $slug = (string)$art['slug'];
        $lastmodRaw = (string)($art['updatedAt'] ?? $art['publishedAt'] ?? $today);
        $lastmodTs = strtotime($lastmodRaw);
        $lastmod = $lastmodTs !== false ? gmdate('Y-m-d', $lastmodTs) : $today;
        $img = absImage((string)($art['featuredImage'] ?? $art['socialImage'] ?? ''));
        $urls[] = [
            'loc' => FEED_SITE_URL . '/articles/' . $slug,
            'lastmod' => $lastmod,
            'changefreq' => 'weekly',
            'priority' => !empty($art['isFeatured']) ? '0.95' : '0.85',
            'image' => $img,
            'imageTitle' => (string)$art['title'],
        ];
    }

    $digitalProducts = fetchPublishedDigitalProducts($cfg);
    foreach ($digitalProducts as $prod) {
        $pSlug = (string)$prod['slug'];
        $lastmodRaw = (string)($prod['updatedAt'] ?? $prod['publishedAt'] ?? $today);
        $lastmodTs = strtotime($lastmodRaw);
        $lastmod = $lastmodTs !== false ? gmdate('Y-m-d', $lastmodTs) : $today;
        $pImg = absImage((string)($prod['coverImage'] ?? ''));
        $urls[] = [
            'loc' => FEED_SITE_URL . '/store/' . $pSlug,
            'lastmod' => $lastmod,
            'changefreq' => 'weekly',
            'priority' => !empty($prod['isFeatured']) ? '0.85' : '0.75',
            'image' => $pImg,
            'imageTitle' => (string)$prod['title'],
        ];
    }

    http_response_code(200);
    header('Content-Type: application/xml; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    header('Cache-Control: public, max-age=300');

    echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
    echo "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\" xmlns:image=\"http://www.google.com/schemas/sitemap-image/1.1\">\n";
    foreach ($urls as $u) {
        echo "  <url>\n";
        echo "    <loc>" . xmlEscape($u['loc']) . "</loc>\n";
        echo "    <lastmod>" . xmlEscape($u['lastmod']) . "</lastmod>\n";
        echo "    <changefreq>" . xmlEscape($u['changefreq']) . "</changefreq>\n";
        echo "    <priority>" . xmlEscape($u['priority']) . "</priority>\n";
        if (!empty($u['image'])) {
            echo "    <image:image>\n";
            echo "      <image:loc>" . xmlEscape($u['image']) . "</image:loc>\n";
            echo "      <image:title>" . xmlEscape((string)($u['imageTitle'] ?? '')) . "</image:title>\n";
            echo "    </image:image>\n";
        }
        echo "  </url>\n";
    }
    echo "</urlset>\n";
    exit;
}

// RSS 2.0
$lastBuild = gmdate(DATE_RSS);
http_response_code(200);
header('Content-Type: application/rss+xml; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: public, max-age=300');

echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
echo "<rss version=\"2.0\" xmlns:atom=\"http://www.w3.org/2005/Atom\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\">\n";
echo "  <channel>\n";
echo "    <title>" . xmlEscape(FEED_SITE_NAME . ' — Explore, Learn & Stay Informed') . "</title>\n";
echo "    <link>" . FEED_SITE_URL . "</link>\n";
echo "    <description>" . xmlEscape('Independent editorial publication examining Technology, Business, Lifestyle, Education, and News with cited primary sources.') . "</description>\n";
echo "    <language>en-us</language>\n";
echo "    <lastBuildDate>" . xmlEscape($lastBuild) . "</lastBuildDate>\n";
echo "    <atom:link href=\"" . FEED_SITE_URL . "/rss.xml\" rel=\"self\" type=\"application/rss+xml\" />\n";

foreach (array_slice($articles, 0, 50) as $art) {
    $link = FEED_SITE_URL . '/articles/' . (string)$art['slug'];
    $pubTs = strtotime((string)($art['publishedAt'] ?? $art['updatedAt'] ?? '')) ?: time();
    [$catName] = normCatSlug((string)($art['category'] ?? 'Technology'));
    $authorName = (string)($art['author']['name'] ?? 'EIRVAN Editorial Desk');
    $desc = (string)($art['metaDescription'] ?? $art['summary'] ?? '');

    echo "    <item>\n";
    echo "      <title>" . xmlEscape((string)$art['title']) . "</title>\n";
    echo "      <link>" . xmlEscape($link) . "</link>\n";
    echo "      <guid isPermaLink=\"true\">" . xmlEscape($link) . "</guid>\n";
    echo "      <pubDate>" . xmlEscape(gmdate(DATE_RSS, $pubTs)) . "</pubDate>\n";
    echo "      <category>" . xmlEscape($catName) . "</category>\n";
    echo "      <dc:creator>" . xmlEscape($authorName) . "</dc:creator>\n";
    echo "      <description>" . xmlEscape($desc) . "</description>\n";
    echo "    </item>\n";
}

echo "  </channel>\n";
echo "</rss>\n";
