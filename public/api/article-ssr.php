<?php
declare(strict_types=1);

/**
 * EIRVAN Dynamic Article SSR Fallback (IONOS Apache + PHP)
 *
 * Serves HTTP 200 + complete SEO <head> metadata + semantic article HTML + hydrated catalog JSON
 * for newly published Firestore articles that were added after the most recent static build.
 * Returns HTTP 301 for moved previousSlugs, and genuine HTTP 404 (404.html) for non-existent/unreleased slugs.
 */

require_once __DIR__ . '/lib/categories-firestore.php';

const SITE_URL = 'https://eirvan.com';
const SITE_NAME = 'EIRVAN';
const DEFAULT_HERO_IMAGE = SITE_URL . '/images/editorial/about-library-1200.webp';
const DEFAULT_SOCIAL_IMAGE = SITE_URL . '/images/editorial/about-library-1200.jpg';
const DEFAULT_BRAND_LOGO = SITE_URL . '/images/brand/eirvan-logo-360.png';

function e(string $val): string
{
    return htmlspecialchars($val, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function send404AndExit(): void
{
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, follow');

    $notFoundFile = __DIR__ . '/../404.html';
    if (is_file($notFoundFile)) {
        readfile($notFoundFile);
        exit;
    }

    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page Not Found (404) | EIRVAN</title><meta name="robots" content="noindex, follow"></head><body><h1>404 — Page Not Found</h1><p><a href="/">Return to EIRVAN Homepage</a></p></body></html>';
    exit;
}

function extractRequestedSlug(): string
{
    $raw = isset($_GET['slug']) ? (string)$_GET['slug'] : '';
    if ($raw === '' && isset($_SERVER['REQUEST_URI'])) {
        $path = (string)parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH);
        if (preg_match('#^/articles/([^/]+)/?$#i', $path, $m)) {
            $raw = $m[1];
        }
    }
    $raw = trim(urldecode($raw), "/ \t\n\r\0\x0B");
    if ($raw === '' || strlen($raw) > 240 || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/i', $raw)) {
        return '';
    }
    return $raw;
}

function loadFirebasePublicConfig(): ?array
{
    $candidates = [
        __DIR__ . '/firebase-public-config.json',
        __DIR__ . '/../../firebase-applet-config.json',
    ];
    foreach ($candidates as $file) {
        if (is_file($file)) {
            $raw = @file_get_contents($file);
            if ($raw !== false) {
                $decoded = json_decode($raw, true);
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
    }
    return null;
}

function httpPostJson(string $url, array $payload, int $timeoutSec = 4): array
{
    $jsonBody = json_encode($payload, JSON_UNESCAPED_SLASHES);
    if ($jsonBody === false) {
        return ['status' => 0, 'body' => ''];
    }

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $jsonBody,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => $timeoutSec,
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return [
            'status' => $code,
            'body' => is_string($resp) ? $resp : '',
        ];
    }

    $ctx = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/json\r\nContent-Length: " . strlen($jsonBody) . "\r\n",
            'content' => $jsonBody,
            'timeout' => $timeoutSec,
            'ignore_errors' => true,
        ],
    ]);
    $resp = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (isset($http_response_header) && is_array($http_response_header)) {
        foreach ($http_response_header as $hdr) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $hdr, $m)) {
                $status = (int)$m[1];
                break;
            }
        }
    }
    return [
        'status' => $status,
        'body' => is_string($resp) ? $resp : '',
    ];
}

function decodeFirestoreValue($val)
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
    if (array_key_exists('nullValue', $val)) {
        return null;
    }
    if (array_key_exists('arrayValue', $val)) {
        $values = isset($val['arrayValue']['values']) && is_array($val['arrayValue']['values'])
            ? $val['arrayValue']['values']
            : [];
        $out = [];
        foreach ($values as $item) {
            $out[] = decodeFirestoreValue($item);
        }
        return $out;
    }
    if (array_key_exists('mapValue', $val)) {
        $fields = isset($val['mapValue']['fields']) && is_array($val['mapValue']['fields'])
            ? $val['mapValue']['fields']
            : [];
        $out = [];
        foreach ($fields as $k => $v) {
            $out[(string)$k] = decodeFirestoreValue($v);
        }
        return $out;
    }
    return null;
}

function decodeFirestoreDocument(array $doc): ?array
{
    $fields = isset($doc['fields']) && is_array($doc['fields']) ? $doc['fields'] : [];
    $out = [];
    foreach ($fields as $k => $v) {
        $out[(string)$k] = decodeFirestoreValue($v);
    }
    if (empty($out['id']) && !empty($doc['name']) && is_string($doc['name'])) {
        $parts = explode('/', $doc['name']);
        $out['id'] = end($parts);
    }
    // Strip private editorial notes strictly
    unset($out['editorialNotes']);

    if (empty($out['id']) || empty($out['slug']) || empty($out['title']) || empty($out['contentHtml'])) {
        return null;
    }
    return $out;
}

function runFirestoreArticleQuery(array $cfg, array $structuredQuery): array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $res = httpPostJson($url, ['structuredQuery' => $structuredQuery], 4);
    if ($res['status'] < 200 || $res['status'] >= 300 || $res['body'] === '') {
        return ['ok' => false, 'status' => $res['status'], 'articles' => []];
    }

    $rows = json_decode($res['body'], true);
    if (!is_array($rows)) {
        return ['ok' => false, 'status' => $res['status'], 'articles' => []];
    }

    $articles = [];
    foreach ($rows as $row) {
        if (isset($row['document']) && is_array($row['document'])) {
            $decoded = decodeFirestoreDocument($row['document']);
            if ($decoded !== null) {
                $articles[] = $decoded;
            }
        }
    }
    return ['ok' => true, 'status' => $res['status'], 'articles' => $articles];
}

function isPublicPublished(array $art): bool
{
    if (($art['status'] ?? '') !== 'published') {
        return false;
    }
    if (!empty($art['scheduledAt']) && is_string($art['scheduledAt'])) {
        $ts = strtotime($art['scheduledAt']);
        if ($ts !== false && $ts > time()) {
            return false;
        }
    }
    return true;
}

function normalizeInteractiveTools($rawTools): array
{
    if (!is_array($rawTools) || empty($rawTools)) {
        return [];
    }
    $validPositions = ['top', 'after-intro', 'middle', 'after-heading', 'before-sources', 'bottom'];
    $normalized = [];
    $seen = [];
    $limit = min(count($rawTools), 10);

    for ($i = 0; $i < $limit; $i++) {
        $item = $rawTools[$i] ?? null;
        if (!is_array($item)) {
            continue;
        }
        $rawId = isset($item['id']) && is_string($item['id']) ? trim($item['id']) : '';
        $id = preg_replace('/[^a-zA-Z0-9_-]/', '-', $rawId);
        if (!is_string($id) || $id === '') {
            $id = 'tool-' . ($i + 1);
        }
        $id = substr($id, 0, 128);
        if (isset($seen[$id])) {
            $id = substr($id, 0, 118) . '-' . ($i + 1);
        }
        $seen[$id] = true;

        $title = isset($item['title']) && is_string($item['title']) ? substr(trim($item['title']), 0, 200) : '';
        if ($title === '') {
            continue;
        }
        $description = isset($item['description']) && is_string($item['description'])
            ? substr(trim($item['description']), 0, 1000)
            : '';
        $instructions = isset($item['instructions']) && is_string($item['instructions']) && trim($item['instructions']) !== ''
            ? substr(trim($item['instructions']), 0, 3000)
            : null;
        $html = isset($item['html']) && is_string($item['html']) ? substr($item['html'], 0, 40000) : '';
        $css = isset($item['css']) && is_string($item['css']) ? substr($item['css'], 0, 30000) : '';
        $js = isset($item['js']) && is_string($item['js']) ? substr($item['js'], 0, 40000) : '';

        $rawPos = isset($item['position']) && is_string($item['position']) ? trim($item['position']) : 'after-intro';
        $position = in_array($rawPos, $validPositions, true) ? $rawPos : 'after-intro';
        $headingId = $position === 'after-heading' && isset($item['headingId']) && is_string($item['headingId']) && trim($item['headingId']) !== ''
            ? substr(trim($item['headingId']), 0, 200)
            : null;
        $isEnabled = array_key_exists('isEnabled', $item) ? (bool)$item['isEnabled'] : true;
        $createdAt = isset($item['createdAt']) && is_string($item['createdAt']) && trim($item['createdAt']) !== ''
            ? substr(trim($item['createdAt']), 0, 64)
            : gmdate('c');
        $updatedAt = isset($item['updatedAt']) && is_string($item['updatedAt']) && trim($item['updatedAt']) !== ''
            ? substr(trim($item['updatedAt']), 0, 64)
            : $createdAt;

        $entry = [
            'id' => $id,
            'title' => $title,
            'description' => $description,
            'html' => $html,
            'css' => $css,
            'js' => $js,
            'position' => $position,
            'isEnabled' => $isEnabled,
            'createdAt' => $createdAt,
            'updatedAt' => $updatedAt,
        ];
        if ($instructions !== null) {
            $entry['instructions'] = $instructions;
        }
        if ($headingId !== null) {
            $entry['headingId'] = $headingId;
        }
        $normalized[] = $entry;
    }

    return $normalized;
}

function normalizeCategoryInfo(string $rawCategory, array $hubs): array
{
    return eirvanResolveCategoryForArticle($hubs, $rawCategory);
}

function isDeadLegacyFlatUploadPath(string $url): bool
{
    return (bool)preg_match('#^(?:https?://(?:www\.)?eirvan\.com)?/uploads/media/[^/]+$#i', trim($url));
}

function toAbsoluteImageUrl(string $url): string
{
    return eirvanNormalizePublicArticleImageUrl($url, DEFAULT_HERO_IMAGE);
}

function toAbsoluteSiteUrl(string $urlOrPath): string
{
    $trimmed = trim($urlOrPath);
    if ($trimmed === '') {
        return SITE_URL;
    }
    if (strpos($trimmed, 'http://') === 0 || strpos($trimmed, 'https://') === 0) {
        return $trimmed;
    }
    return SITE_URL . (strpos($trimmed, '/') === 0 ? $trimmed : '/' . $trimmed);
}

function sanitizeArticleHtml(string $html): string
{
    $clean = preg_replace('#<(/?)h1(?=\s|>|/)#i', '<$1h2', $html);
    $clean = preg_replace('#<script\b[^>]*>[\s\S]*?</script>#i', '', (string)$clean);
    $clean = preg_replace('#<style\b[^>]*>[\s\S]*?</style>#i', '', (string)$clean);
    $clean = preg_replace('#<(?:svg|math)\b[^>]*>[\s\S]*?</(?:svg|math)>#i', '', (string)$clean);
    $clean = preg_replace('#</?(?:iframe|frame|object|embed|base|form|input|button|textarea|select|meta|link|svg|math)\b[^>]*>#i', '', (string)$clean);
    $clean = preg_replace('/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', (string)$clean);
    $clean = preg_replace('/\s+style\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+)/i', '', (string)$clean);
    $clean = preg_replace('/(href|src|xlink:href)\s*=\s*(["\']?)\s*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:[^"\'\s>]*/i', '$1="#"', (string)$clean);
    $clean = wrapEditorialTablesPhp((string)$clean);
    return (string)$clean;
}

function wrapEditorialTablesPhp(string $html): string
{
    if (stripos($html, '<table') === false) {
        return $html;
    }
    // Avoid double-wrapping tables already inside .editorial-table-wrap
    $parts = preg_split(
        '#(<div\b[^>]*class\s*=\s*["\'][^"\']*\beditorial-table-wrap\b[^"\']*["\'][^>]*>[\s\S]*?</div>)#i',
        $html,
        -1,
        PREG_SPLIT_DELIM_CAPTURE
    );
    if (!is_array($parts)) {
        return $html;
    }
    foreach ($parts as $idx => $part) {
        if ($idx % 2 === 1) {
            continue;
        }
        $parts[$idx] = (string)preg_replace(
            '#<table\b[\s\S]*?</table>#i',
            '<div class="editorial-table-wrap" role="region" aria-label="Scrollable data table" tabindex="0">$0</div>',
            $part
        );
    }
    return implode('', $parts);
}

function findPublishedArticleBySlug(array $cfg, string $slug): ?array
{
    // 1. Direct published slug lookup
    $direct = runFirestoreArticleQuery($cfg, [
        'from' => [['collectionId' => 'articles']],
        'where' => [
            'compositeFilter' => [
                'op' => 'AND',
                'filters' => [
                    ['fieldFilter' => ['field' => ['fieldPath' => 'status'], 'op' => 'EQUAL', 'value' => ['stringValue' => 'published']]],
                    ['fieldFilter' => ['field' => ['fieldPath' => 'slug'], 'op' => 'EQUAL', 'value' => ['stringValue' => $slug]]],
                ],
            ],
        ],
        'limit' => 5,
    ]);

    if ($direct['ok']) {
        foreach ($direct['articles'] as $art) {
            if (isPublicPublished($art) && strcasecmp((string)$art['slug'], $slug) === 0) {
                return ['article' => $art, 'matchedPrevious' => false];
            }
        }
    }

    // 2. Check previousSlugs for 301 canonical redirect
    $prev = runFirestoreArticleQuery($cfg, [
        'from' => [['collectionId' => 'articles']],
        'where' => [
            'compositeFilter' => [
                'op' => 'AND',
                'filters' => [
                    ['fieldFilter' => ['field' => ['fieldPath' => 'status'], 'op' => 'EQUAL', 'value' => ['stringValue' => 'published']]],
                    ['fieldFilter' => ['field' => ['fieldPath' => 'previousSlugs'], 'op' => 'ARRAY_CONTAINS', 'value' => ['stringValue' => $slug]]],
                ],
            ],
        ],
        'limit' => 5,
    ]);

    if ($prev['ok']) {
        foreach ($prev['articles'] as $art) {
            if (isPublicPublished($art)) {
                return ['article' => $art, 'matchedPrevious' => true];
            }
        }
    }

    // 3. Fallback scan on status == 'published' (in case of mixed-case slug or missing composite index)
    if (!$direct['ok'] || !$prev['ok']) {
        $all = runFirestoreArticleQuery($cfg, [
            'from' => [['collectionId' => 'articles']],
            'where' => [
                'fieldFilter' => [
                    'field' => ['fieldPath' => 'status'],
                    'op' => 'EQUAL',
                    'value' => ['stringValue' => 'published'],
                ],
            ],
            'limit' => 300,
        ]);
        if (!$all['ok']) {
            return ['error' => true];
        }
        foreach ($all['articles'] as $art) {
            if (!isPublicPublished($art)) {
                continue;
            }
            if (strcasecmp((string)$art['slug'], $slug) === 0) {
                return ['article' => $art, 'matchedPrevious' => false];
            }
            if (!empty($art['previousSlugs']) && is_array($art['previousSlugs'])) {
                foreach ($art['previousSlugs'] as $ps) {
                    if (is_string($ps) && strcasecmp($ps, $slug) === 0) {
                        return ['article' => $art, 'matchedPrevious' => true];
                    }
                }
            }
        }
    }

    return null;
}

// --- Execution ---

$slug = extractRequestedSlug();
if ($slug === '') {
    send404AndExit();
}

$cfg = loadFirebasePublicConfig();
if ($cfg === null) {
    send404AndExit();
}

$lookup = findPublishedArticleBySlug($cfg, $slug);
if ($lookup === null) {
    send404AndExit();
}

if (!empty($lookup['error'])) {
    // Transient upstream outage: return 503 with Retry-After rather than serving homepage 200 (avoids soft-404 / canonical mismatch)
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    header('Retry-After: 120');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Temporarily Unavailable | EIRVAN</title><meta name="robots" content="noindex, nofollow"></head><body><h1>Dispatch Temporarily Unavailable</h1><p>Please retry shortly.</p></body></html>';
    exit;
}

$article = $lookup['article'];
$canonicalSlug = (string)$article['slug'];

if (!empty($lookup['matchedPrevious']) || $canonicalSlug !== $slug) {
    header('Location: ' . SITE_URL . '/articles/' . rawurlencode($canonicalSlug), true, 301);
    exit;
}

$templatePath = __DIR__ . '/../index.html';
if (!is_file($templatePath)) {
    send404AndExit();
}
$html = file_get_contents($templatePath);
if ($html === false) {
    send404AndExit();
}

$hubs = eirvanFetchFirestoreCategories($cfg);
$catInfo = normalizeCategoryInfo((string)($article['category'] ?? ''), $hubs);
$canonicalUrl = (!empty($article['canonicalUrl']) && strpos((string)$article['canonicalUrl'], '/articles/') !== false)
    ? toAbsoluteSiteUrl((string)$article['canonicalUrl'])
    : SITE_URL . '/articles/' . $canonicalSlug;

$titleText = trim((string)($article['metaTitle'] ?? '')) !== ''
    ? (string)$article['metaTitle']
    : (string)$article['title'];
$fullTitle = $titleText . ' | ' . SITE_NAME;
$description = trim((string)($article['metaDescription'] ?? '')) !== ''
    ? (string)$article['metaDescription']
    : (string)($article['summary'] ?? '');

$robotsDirective = (string)($article['robotsDirective'] ?? 'index, follow');
$isNoIndex = (bool)preg_match('/\b(?:noindex|none)\b/i', $robotsDirective);
$robotsContent = $isNoIndex
    ? 'noindex, follow'
    : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

$rawHeroImage = (string)($article['featuredImage'] ?? '');
$heroImage = toAbsoluteImageUrl($rawHeroImage);
$ogImage = !empty($article['socialImage']) && !isDeadLegacyFlatUploadPath((string)$article['socialImage'])
    ? toAbsoluteImageUrl((string)$article['socialImage'])
    : $heroImage;

$authorName = (string)($article['author']['name'] ?? 'EIRVAN Editorial Desk');
$authorRole = (string)($article['author']['role'] ?? 'Editorial Staff');
$authorSlug = !empty($article['author']['slug'])
    ? (string)$article['author']['slug']
    : trim((string)preg_replace('/[^a-z0-9]+/i', '-', strtolower($authorName)), '-');

$publishedAt = (string)($article['publishedAt'] ?? gmdate('c'));
$updatedAt = (string)($article['updatedAt'] ?? $publishedAt);
$readTime = max(1, (int)($article['readTimeMinutes'] ?? 5));
$summaryText = (string)($article['summary'] ?? $description);
$imageAlt = eirvanNormalizePublicArticleAlt((string)($article['imageAlt'] ?? ''), $rawHeroImage, (string)$article['title']);
$cleanBodyHtml = sanitizeArticleHtml((string)($article['contentHtml'] ?? ''));
$wordCount = count(preg_split('/\s+/u', trim(strip_tags($cleanBodyHtml)), -1, PREG_SPLIT_NO_EMPTY) ?: []);

$schemaType = !empty($article['articleType'])
    ? (string)$article['articleType']
    : ($catInfo['slug'] === 'news' ? 'NewsArticle' : ($catInfo['slug'] === 'education' ? 'BlogPosting' : 'Article'));

$isCollectiveAuthor = ($authorSlug === 'editorial-desk' || strcasecmp(trim($authorName), 'EIRVAN Editorial Desk') === 0);
$authorSchema = $isCollectiveAuthor
    ? [
        '@type' => 'Organization',
        'name' => $authorName,
        'url' => SITE_URL . '/author/' . $authorSlug,
    ]
    : [
        '@type' => 'Person',
        'name' => $authorName,
        'jobTitle' => $authorRole,
        'url' => SITE_URL . '/author/' . $authorSlug,
    ];

$articleSchema = [
    '@context' => 'https://schema.org',
    '@type' => $schemaType,
    'mainEntityOfPage' => [
        '@type' => 'WebPage',
        '@id' => $canonicalUrl,
    ],
    'headline' => (string)$article['title'],
    'description' => $description,
    'image' => [$ogImage],
    'datePublished' => $publishedAt,
    'dateModified' => $updatedAt,
    'articleSection' => $catInfo['name'],
    'wordCount' => $wordCount,
    'inLanguage' => 'en-US',
    'author' => $authorSchema,
    'publisher' => [
        '@type' => 'Organization',
        'name' => SITE_NAME,
        'url' => SITE_URL,
        'logo' => [
            '@type' => 'ImageObject',
            'url' => DEFAULT_BRAND_LOGO,
        ],
    ],
    'keywords' => !empty($article['tags']) && is_array($article['tags'])
        ? implode(', ', array_map('strval', $article['tags']))
        : '',
];

if (!empty($article['sources']) && is_array($article['sources'])) {
    $citations = [];
    foreach ($article['sources'] as $src) {
        if (!empty($src['url'])) {
            $citations[] = (string)$src['url'];
        }
    }
    if (!empty($citations)) {
        $articleSchema['citation'] = $citations;
    }
}

$breadcrumbSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'BreadcrumbList',
    'itemListElement' => [
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => SITE_URL],
        ['@type' => 'ListItem', 'position' => 2, 'name' => $catInfo['name'], 'item' => SITE_URL . '/category/' . $catInfo['slug']],
        ['@type' => 'ListItem', 'position' => 3, 'name' => (string)$article['title'], 'item' => $canonicalUrl],
    ],
];

$schemasJsonFlags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_PRETTY_PRINT;
$jsonLdScripts = "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
    . json_encode($articleSchema, $schemasJsonFlags)
    . "\n  </script>\n  <script type=\"application/ld+json\">\n"
    . json_encode($breadcrumbSchema, $schemasJsonFlags)
    . "\n  </script>";

$lcpPreloadTags = '';
$heroParts = parse_url($heroImage);
if (!empty($heroParts['scheme']) && !empty($heroParts['host'])) {
    $heroOrigin = $heroParts['scheme'] . '://' . $heroParts['host'];
    if ($heroOrigin !== SITE_URL) {
        $lcpPreloadTags .= '    <link rel="preconnect" href="' . e($heroOrigin) . '" crossorigin data-seo-hero="true" />' . "\n";
    }
}
$lcpPreloadTags .= '    <link rel="preload" as="image" href="' . e($heroImage) . '" fetchpriority="high" referrerpolicy="no-referrer" data-seo-hero="true" />';

$seoHeadBlock = "  <title>" . e($fullTitle) . "</title>\n"
    . "  <meta name=\"description\" content=\"" . e($description) . "\" />\n"
    . "  <meta name=\"robots\" content=\"" . e($robotsContent) . "\" />\n"
    . "  <link rel=\"canonical\" href=\"" . e($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:type\" content=\"article\" />\n"
    . "  <meta property=\"og:site_name\" content=\"" . SITE_NAME . "\" />\n"
    . "  <meta property=\"og:title\" content=\"" . e($fullTitle) . "\" />\n"
    . "  <meta property=\"og:description\" content=\"" . e($description) . "\" />\n"
    . "  <meta property=\"og:url\" content=\"" . e($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:image\" content=\"" . e($ogImage) . "\" />\n"
    . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
    . "  <meta name=\"twitter:title\" content=\"" . e($fullTitle) . "\" />\n"
    . "  <meta name=\"twitter:description\" content=\"" . e($description) . "\" />\n"
    . "  <meta name=\"twitter:image\" content=\"" . e($ogImage) . "\" />\n"
    . $jsonLdScripts;

// Strip existing head tags replaced per-article
$html = preg_replace('#<title>[\s\S]*?</title>#i', '', $html);
$html = preg_replace('#<meta\s+name="description"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<meta\s+name="robots"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<link\s+rel="canonical"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<link\s+rel="(?:prev|next)"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<meta\s+property="og:[^"]*"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<meta\s+name="twitter:[^"]*"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<script[^>]*type="application/ld\+json"[^>]*>[\s\S]*?</script>#i', '', (string)$html);
$html = preg_replace('#<link[^>]*data-seo-hero="true"[^>]*>\s*#i', '', (string)$html);

if ($lcpPreloadTags !== '' && preg_match('#<meta\s+name="viewport"[^>]*>#i', (string)$html)) {
    $html = preg_replace_callback(
        '#(<meta\s+name="viewport"[^>]*>)#i',
        static fn($m) => $m[1] . "\n" . $lcpPreloadTags,
        (string)$html,
        1
    );
}

$html = preg_replace_callback(
    '#</head>#i',
    static fn() => $seoHeadBlock . "\n</head>",
    (string)$html,
    1
);

// Build semantic article SSR body
$pubDateTs = strtotime($publishedAt) ?: time();
$pubDateFormatted = gmdate('M j, Y', $pubDateTs);

$sourcesSection = '';
if (!empty($article['sources']) && is_array($article['sources'])) {
    $srcItems = [];
    foreach ($article['sources'] as $src) {
        if (empty($src['title']) || empty($src['url'])) {
            continue;
        }
        $pub = !empty($src['publisher']) ? ' — ' . e((string)$src['publisher']) : '';
        $dateSuffix = '';
        if (!empty($src['publishedDate'])) {
            $dateSuffix = ' (Published ' . e((string)$src['publishedDate']) . ')';
        } elseif (!empty($src['year'])) {
            $dateSuffix = ' (' . e((string)$src['year']) . ')';
        }
        $srcItems[] = '<li><a href="' . e((string)$src['url']) . '" target="_blank" rel="noopener noreferrer" class="text-blue-900 underline">' . e((string)$src['title']) . '</a>' . $pub . $dateSuffix . '</li>';
    }
    if (!empty($srcItems)) {
        $sourcesSection = '<section aria-label="Primary Sources" class="mt-10 border-t border-stone-200 pt-6 space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Primary Sources &amp; Citations</h2><ol class="list-decimal pl-5 space-y-2 text-sm text-stone-700">' . implode("\n", $srcItems) . '</ol></section>';
    }
}

$faqSection = '';
if (!empty($article['faqs']) && is_array($article['faqs'])) {
    $faqItems = [];
    foreach ($article['faqs'] as $f) {
        if (empty($f['question']) || empty($f['answer'])) {
            continue;
        }
        $faqItems[] = '<details open class="border border-stone-200 bg-white rounded-xl p-4"><summary class="font-serif font-semibold text-stone-900">' . e((string)$f['question']) . '</summary><p class="mt-2 text-sm text-stone-600">' . e((string)$f['answer']) . '</p></details>';
    }
    if (!empty($faqItems)) {
        $faqSection = '<section aria-label="Frequently Asked Questions" class="mt-10 border-t border-stone-200 pt-6 space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Frequently Asked Questions</h2>' . implode("\n", $faqItems) . '</section>';
    }
}

$normalizedTools = normalizeInteractiveTools($article['tools'] ?? []);
$toolsSection = '';
$enabledToolCards = [];
foreach ($normalizedTools as $t) {
    if (!empty($t['isEnabled'])) {
        $descHtml = $t['description'] !== '' ? '<p class="text-sm text-stone-600 mt-1">' . e((string)$t['description']) . '</p>' : '';
        $enabledToolCards[] = '<aside aria-label="' . e((string)$t['title']) . '" class="rounded-xl border border-stone-200 bg-white p-5 shadow-sm"><div class="text-[11px] font-bold uppercase tracking-widest text-emerald-800 mb-1">Interactive Tool</div><h3 class="font-serif text-lg font-bold text-stone-900">' . e((string)$t['title']) . '</h3>' . $descHtml . '</aside>';
    }
}
if (!empty($enabledToolCards)) {
    $toolsSection = '<section aria-label="Interactive Tools" class="mt-8 space-y-4">' . implode("\n", $enabledToolCards) . '</section>';
}

$navCatHtml = '';
foreach ($hubs as $navHub) {
    $navCatHtml .= '<a href="/category/' . e((string)$navHub['slug']) . '" class="text-stone-600 hover:text-stone-900">' . e((string)($navHub['shortLabel'] ?? $navHub['name'])) . '</a>';
}

$articleBodyHtml = '<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">'
    . '<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">'
    . '<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">'
    . '<a href="/" class="flex items-center gap-2.5 font-serif font-bold text-stone-900 text-xl tracking-tight"><img src="/images/brand/eirvan-icon-192.webp" alt="" width="32" height="32" class="w-8 h-8 rounded-lg object-cover" /><span>EIRVAN</span></a>'
    . '<nav aria-label="Primary Editorial Navigation" class="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium">'
    . $navCatHtml
    . '<a href="/tools" class="text-stone-600 hover:text-stone-900">Tools</a>'
    . '<a href="/store" class="text-stone-600 hover:text-stone-900">Store</a>'
    . '<a href="/about" class="text-stone-600 hover:text-stone-900">About</a>'
    . '</nav>'
    . '</div></header>'
    . '<main class="flex-1"><article class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">'
    . '<nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500 flex items-center gap-2">'
    . '<a href="/" class="hover:text-blue-900">Home</a><span>/</span>'
    . '<a href="/category/' . e($catInfo['slug']) . '" class="hover:text-blue-900">' . e($catInfo['name']) . '</a>'
    . '</nav>'
    . '<header class="space-y-4">'
    . '<div class="flex items-center gap-3 text-xs font-mono text-stone-500">'
    . '<span class="text-blue-900 font-semibold uppercase">' . e($catInfo['name']) . '</span>'
    . '<span>·</span><time datetime="' . e($publishedAt) . '">' . e($pubDateFormatted) . '</time>'
    . '<span>·</span><span>' . $readTime . ' min read</span>'
    . '</div>'
    . '<h1 class="text-3xl sm:text-5xl font-serif font-bold text-stone-900 leading-tight">' . e((string)$article['title']) . '</h1>'
    . '<p class="text-base sm:text-lg text-stone-600 leading-relaxed">' . e($summaryText) . '</p>'
    . '<div class="text-xs text-stone-600 pt-2">By <a href="/author/' . e($authorSlug) . '" class="font-semibold text-stone-900 hover:underline">' . e($authorName) . '</a> — ' . e($authorRole) . '</div>'
    . '</header>'
    . '<figure class="rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 aspect-16/9">'
    . '<img src="' . e($heroImage) . '" alt="' . e($imageAlt) . '" width="1200" height="675" loading="eager" decoding="sync" fetchpriority="high" referrerpolicy="no-referrer" class="w-full h-full object-cover" />'
    . '</figure>'
    . '<div class="prose-editorial max-w-none text-stone-800 space-y-4">' . $cleanBodyHtml . '</div>'
    . $toolsSection
    . $sourcesSection
    . $faqSection
    . '</article></main>'
    . '<footer class="mt-16 border-t border-stone-200 bg-white text-stone-600 py-8 text-center text-xs">'
    . '&copy; ' . gmdate('Y') . ' EIRVAN (eirvan.com). <a href="/editorial-policy" class="underline">Editorial Policy</a> · <a href="/sitemap.xml" class="underline">Sitemap</a>'
    . '</footer>'
    . '</div>';

// Replace #root WITHOUT data-react-ssr="true" so main.tsx uses createRoot cleanly
$ssrWrapper = '<!-- __EIRVAN_SSR_ROOT_START__ --><div id="root">' . $articleBodyHtml . '</div><!-- __EIRVAN_SSR_ROOT_END__ -->';
if (strpos((string)$html, '<!-- __EIRVAN_SSR_ROOT_START__ -->') !== false && strpos((string)$html, '<!-- __EIRVAN_SSR_ROOT_END__ -->') !== false) {
    $html = preg_replace_callback(
        '#<!-- __EIRVAN_SSR_ROOT_START__ -->[\s\S]*?<!-- __EIRVAN_SSR_ROOT_END__ -->#',
        static fn() => $ssrWrapper,
        (string)$html,
        1
    );
} else {
    $html = preg_replace_callback(
        '#<div id="root"[^>]*>[\s\S]*?</div>#i',
        static fn() => $ssrWrapper,
        (string)$html,
        1
    );
}

// Inject this fetched article into __EIRVAN_PUBLIC_CATALOG__ so React mounts with it synchronously on frame 0
$normalizedArticleForCatalog = $article;
$normalizedArticleForCatalog['featuredImage'] = $heroImage;
$normalizedArticleForCatalog['socialImage'] = $ogImage;
$normalizedArticleForCatalog['imageAlt'] = $imageAlt;
$normalizedArticleForCatalog['canonicalUrl'] = $canonicalUrl;
$normalizedArticleForCatalog['category'] = $catInfo['name'];
$enabledToolsForCatalog = array_values(array_filter(
    $normalizedTools,
    static fn(array $t): bool => !empty($t['isEnabled'])
));
if (!empty($enabledToolsForCatalog)) {
    $normalizedArticleForCatalog['tools'] = $enabledToolsForCatalog;
} else {
    unset($normalizedArticleForCatalog['tools']);
}

if (preg_match('#<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>([\s\S]*?)</script>#i', (string)$html, $catMatch)) {
    $existingCatalog = json_decode($catMatch[1], true);
    $mergedCatalog = [$normalizedArticleForCatalog];
    if (is_array($existingCatalog)) {
        foreach ($existingCatalog as $existingItem) {
            if (!is_array($existingItem)) {
                continue;
            }
            if (($existingItem['id'] ?? '') !== ($article['id'] ?? '') && strcasecmp((string)($existingItem['slug'] ?? ''), $canonicalSlug) !== 0) {
                $mergedCatalog[] = $existingItem;
            }
        }
    }
    $newCatalogJson = json_encode($mergedCatalog, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
    if ($newCatalogJson !== false) {
        $html = preg_replace_callback(
            '#<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>[\s\S]*?</script>#i',
            static fn() => '<script id="__EIRVAN_PUBLIC_CATALOG__" type="application/json">' . $newCatalogJson . '</script>',
            (string)$html,
            1
        );
    }
} else {
    $newCatalogJson = json_encode([$normalizedArticleForCatalog], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
    if ($newCatalogJson !== false) {
        $html = preg_replace_callback(
            '#</body>#i',
            static fn() => '  <script id="__EIRVAN_PUBLIC_CATALOG__" type="application/json">' . $newCatalogJson . "</script>\n  </body>",
            (string)$html,
            1
        );
    }
}

$categoriesJson = json_encode($hubs, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
if ($categoriesJson !== false) {
    if (preg_match('#<script[^>]*id="__EIRVAN_PUBLIC_CATEGORIES__"[^>]*>[\s\S]*?</script>#i', (string)$html)) {
        $html = preg_replace_callback(
            '#<script[^>]*id="__EIRVAN_PUBLIC_CATEGORIES__"[^>]*>[\s\S]*?</script>#i',
            static fn() => '<script id="__EIRVAN_PUBLIC_CATEGORIES__" type="application/json">' . $categoriesJson . '</script>',
            (string)$html,
            1
        );
    } else {
        $html = preg_replace_callback(
            '#</body>#i',
            static fn() => '  <script id="__EIRVAN_PUBLIC_CATEGORIES__" type="application/json">' . $categoriesJson . "</script>\n  </body>",
            (string)$html,
            1
        );
    }
}

http_response_code(200);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: public, max-age=60, must-revalidate');
if ($isNoIndex) {
    header('X-Robots-Tag: noindex, follow');
}
echo $html;
