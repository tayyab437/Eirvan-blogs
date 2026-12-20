<?php
declare(strict_types=1);

/**
 * EIRVAN Dynamic Interactive Tools Directory SSR Endpoint (IONOS Apache + PHP)
 *
 * Serves HTTP 200 + complete SEO <head> metadata + CollectionPage/BreadcrumbList JSON-LD +
 * semantic HTML listing all published, non-future articles containing enabled interactive tools.
 * Strictly excludes drafts, unpublished, scheduled-future, and disabled tools.
 * Falls back cleanly to prebuilt ../tools/index.html if Firestore REST is unreachable.
 */

require_once __DIR__ . '/lib/categories-firestore.php';

const TOOLS_SITE_URL = 'https://eirvan.com';
const TOOLS_SITE_NAME = 'EIRVAN';
const TOOLS_SOCIAL_IMAGE = TOOLS_SITE_URL . '/images/editorial/about-library-1200.jpg';

function eTools(string $val): string
{
    return htmlspecialchars($val, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function serveStaticToolsFallback(): void
{
    $staticToolsFile = __DIR__ . '/../tools/index.html';
    if (is_file($staticToolsFile)) {
        http_response_code(200);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: public, max-age=60, must-revalidate');
        readfile($staticToolsFile);
        exit;
    }

    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    header('Retry-After: 120');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Tools Temporarily Unavailable | EIRVAN</title><meta name="robots" content="noindex, nofollow"></head><body><h1>Interactive Tools Directory Temporarily Unavailable</h1><p>Please retry shortly or visit <a href="/">EIRVAN Homepage</a>.</p></body></html>';
    exit;
}

function loadFirebaseToolsConfig(): ?array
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

function decodeFsToolsVal($val)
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
            $out[] = decodeFsToolsVal($item);
        }
        return $out;
    }
    if (array_key_exists('mapValue', $val)) {
        $fields = isset($val['mapValue']['fields']) && is_array($val['mapValue']['fields'])
            ? $val['mapValue']['fields']
            : [];
        $out = [];
        foreach ($fields as $k => $v) {
            $out[(string)$k] = decodeFsToolsVal($v);
        }
        return $out;
    }
    return null;
}

function fetchLivePublishedArticlesForTools(array $cfg): ?array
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
    ], JSON_UNESCAPED_SLASHES);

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
            $art[(string)$k] = decodeFsToolsVal($v);
        }
        if (empty($art['id']) && !empty($row['document']['name']) && is_string($row['document']['name'])) {
            $parts = explode('/', $row['document']['name']);
            $art['id'] = end($parts);
        }
        unset($art['editorialNotes']);

        if (($art['status'] ?? '') !== 'published' || empty($art['id']) || empty($art['slug']) || empty($art['title'])) {
            continue;
        }
        if (!empty($art['scheduledAt']) && is_string($art['scheduledAt'])) {
            $schedTs = strtotime($art['scheduledAt']);
            if ($schedTs !== false && $schedTs > $now) {
                continue;
            }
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

function normalizeToolsCategory(string $rawCategory, array $hubs): array
{
    return eirvanResolveCategoryForArticle($hubs, $rawCategory);
}

function normalizeEnabledToolsOnly($rawTools): array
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
        $isEnabled = array_key_exists('isEnabled', $item) ? (bool)$item['isEnabled'] : true;
        if (!$isEnabled) {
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
        $rawPos = isset($item['position']) && is_string($item['position']) ? trim($item['position']) : 'after-intro';
        $position = in_array($rawPos, $validPositions, true) ? $rawPos : 'after-intro';
        $headingId = $position === 'after-heading' && isset($item['headingId']) && is_string($item['headingId']) && trim($item['headingId']) !== ''
            ? substr(trim($item['headingId']), 0, 200)
            : null;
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
            'html' => '',
            'css' => '',
            'js' => '',
            'position' => $position,
            'isEnabled' => true,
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

function sanitizeSummaryCatalogItem(array $art, array $hubs): array
{
    $catInfo = normalizeToolsCategory((string)($art['category'] ?? ''), $hubs);
    $enabledTools = normalizeEnabledToolsOnly($art['tools'] ?? []);
    $slug = (string)$art['slug'];

    $summary = [
        'id' => (string)$art['id'],
        'slug' => $slug,
        'previousSlugs' => is_array($art['previousSlugs'] ?? null) ? $art['previousSlugs'] : [],
        'title' => (string)$art['title'],
        'summary' => (string)($art['summary'] ?? ''),
        'contentHtml' => '',
        'category' => $catInfo['name'],
        'tags' => is_array($art['tags'] ?? null) ? $art['tags'] : [],
        'featuredImage' => (string)($art['featuredImage'] ?? ''),
        'socialImage' => (string)($art['socialImage'] ?? $art['featuredImage'] ?? ''),
        'imageAlt' => (string)($art['imageAlt'] ?? $art['title']),
        'author' => is_array($art['author'] ?? null) ? $art['author'] : ['name' => 'EIRVAN Editorial Desk', 'role' => 'Editorial Staff'],
        'reviewer' => $art['reviewer'] ?? null,
        'humanReviewed' => (bool)($art['humanReviewed'] ?? false),
        'aiAssisted' => (bool)($art['aiAssisted'] ?? false),
        'publishedAt' => (string)($art['publishedAt'] ?? gmdate('c')),
        'updatedAt' => (string)($art['updatedAt'] ?? $art['publishedAt'] ?? gmdate('c')),
        'readTimeMinutes' => max(1, (int)($art['readTimeMinutes'] ?? 5)),
        'views' => max(0, (int)($art['views'] ?? 0)),
        'isFeatured' => (bool)($art['isFeatured'] ?? false),
        'isTrending' => (bool)($art['isTrending'] ?? false),
        'status' => 'published',
        'canonicalUrl' => (!empty($art['canonicalUrl']) && strpos((string)$art['canonicalUrl'], '/articles/') !== false)
            ? (string)$art['canonicalUrl']
            : TOOLS_SITE_URL . '/articles/' . $slug,
        'relatedArticleIds' => is_array($art['relatedArticleIds'] ?? null) ? $art['relatedArticleIds'] : [],
        'robotsDirective' => (string)($art['robotsDirective'] ?? 'index, follow'),
        'metaTitle' => (string)($art['metaTitle'] ?? $art['title']),
        'metaDescription' => (string)($art['metaDescription'] ?? $art['summary'] ?? ''),
        'headings' => [],
        'targetKeywords' => is_array($art['targetKeywords'] ?? null) ? $art['targetKeywords'] : [],
        'faqs' => is_array($art['faqs'] ?? null) ? array_slice($art['faqs'], 0, 2) : [],
    ];
    if (!empty($art['scheduledAt'])) {
        $summary['scheduledAt'] = (string)$art['scheduledAt'];
    }
    if (!empty($enabledTools)) {
        $summary['tools'] = $enabledTools;
    }
    return $summary;
}

// --- Execution ---

$cfg = loadFirebaseToolsConfig();
if ($cfg === null) {
    serveStaticToolsFallback();
}

$hubs = eirvanFetchFirestoreCategories($cfg);
$liveArticles = fetchLivePublishedArticlesForTools($cfg);
if ($liveArticles === null) {
    serveStaticToolsFallback();
}

$templatePath = __DIR__ . '/../tools/index.html';
if (!is_file($templatePath)) {
    $templatePath = __DIR__ . '/../index.html';
}
if (!is_file($templatePath)) {
    serveStaticToolsFallback();
}
$html = @file_get_contents($templatePath);
if ($html === false) {
    serveStaticToolsFallback();
}

$toolEntries = [];
$articlesWithTools = 0;
$catalogForHydration = [];

foreach ($liveArticles as $art) {
    $summaryItem = sanitizeSummaryCatalogItem($art, $hubs);
    $catalogForHydration[] = $summaryItem;
    if (!empty($summaryItem['tools'])) {
        $articlesWithTools++;
        $toolCountForArticle = count($summaryItem['tools']);
        foreach ($summaryItem['tools'] as $t) {
            $toolEntries[] = [
                'tool' => $t,
                'article' => $summaryItem,
                'multiToolTotal' => $toolCountForArticle,
            ];
        }
    }
}

$canonicalUrl = TOOLS_SITE_URL . '/tools';
$fullTitle = 'Interactive Tools & Calculators | ' . TOOLS_SITE_NAME;
$description = 'Interactive calculators, estimators, and practical analytical tools embedded across published EIRVAN research articles.';
$robotsContent = count($toolEntries) > 0
    ? 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'
    : 'noindex, follow';

$collectionSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'CollectionPage',
    'name' => 'Interactive Tools & Calculators — ' . TOOLS_SITE_NAME,
    'description' => $description,
    'url' => $canonicalUrl,
    'isPartOf' => ['@id' => TOOLS_SITE_URL . '/#website'],
];

$breadcrumbSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'BreadcrumbList',
    'itemListElement' => [
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => TOOLS_SITE_URL],
        ['@type' => 'ListItem', 'position' => 2, 'name' => 'Tools', 'item' => $canonicalUrl],
    ],
];

$jsonFlags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_PRETTY_PRINT;
$jsonLdScripts = "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
    . json_encode($collectionSchema, $jsonFlags)
    . "\n  </script>\n  <script type=\"application/ld+json\">\n"
    . json_encode($breadcrumbSchema, $jsonFlags)
    . "\n  </script>";

$seoHeadBlock = "  <title>" . eTools($fullTitle) . "</title>\n"
    . "  <meta name=\"description\" content=\"" . eTools($description) . "\" />\n"
    . "  <meta name=\"robots\" content=\"" . eTools($robotsContent) . "\" />\n"
    . "  <link rel=\"canonical\" href=\"" . eTools($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:type\" content=\"website\" />\n"
    . "  <meta property=\"og:site_name\" content=\"" . TOOLS_SITE_NAME . "\" />\n"
    . "  <meta property=\"og:title\" content=\"" . eTools($fullTitle) . "\" />\n"
    . "  <meta property=\"og:description\" content=\"" . eTools($description) . "\" />\n"
    . "  <meta property=\"og:url\" content=\"" . eTools($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:image\" content=\"" . eTools(TOOLS_SOCIAL_IMAGE) . "\" />\n"
    . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
    . "  <meta name=\"twitter:title\" content=\"" . eTools($fullTitle) . "\" />\n"
    . "  <meta name=\"twitter:description\" content=\"" . eTools($description) . "\" />\n"
    . "  <meta name=\"twitter:image\" content=\"" . eTools(TOOLS_SOCIAL_IMAGE) . "\" />\n"
    . $jsonLdScripts;

$html = preg_replace('#<title>[\s\S]*?</title>#i', '', $html);
$html = preg_replace('#<meta\s+name="description"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<meta\s+name="robots"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<link\s+rel="canonical"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<link\s+rel="(?:prev|next)"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<meta\s+property="og:[^"]*"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<meta\s+name="twitter:[^"]*"[^>]*>#i', '', (string)$html);
$html = preg_replace('#<script[^>]*type="application/ld\+json"[^>]*>[\s\S]*?</script>#i', '', (string)$html);
$html = preg_replace('#<link[^>]*data-seo-hero="true"[^>]*>\s*#i', '', (string)$html);

$html = preg_replace_callback(
    '#</head>#i',
    static fn() => $seoHeadBlock . "\n</head>",
    (string)$html,
    1
);

$cardsHtml = '';
if (!empty($toolEntries)) {
    $cards = [];
    foreach ($toolEntries as $entry) {
        $tool = $entry['tool'];
        $art = $entry['article'];
        $catInfo = normalizeToolsCategory((string)$art['category'], $hubs);
        $articleUrl = '/articles/' . rawurlencode((string)$art['slug']);
        $deepToolUrl = $articleUrl . '#tool-' . rawurlencode((string)$tool['id']);
        $pubTs = strtotime((string)($art['publishedAt'] ?? $art['updatedAt'] ?? '')) ?: time();
        $pubDateFormatted = gmdate('M j, Y', $pubTs);
        $desc = trim((string)$tool['description']) !== '' ? (string)$tool['description'] : (string)$art['summary'];
        $multiLabel = $entry['multiToolTotal'] > 1
            ? '<span class="text-stone-300">·</span><span class="font-mono text-[11px] text-stone-500">' . (int)$entry['multiToolTotal'] . ' tools in article</span>'
            : '';

        $cards[] = '<article class="bg-white border border-stone-200 rounded-2xl p-6 flex flex-col justify-between gap-6">'
            . '<div class="space-y-3">'
            . '<div class="flex items-center flex-wrap gap-2 text-xs font-medium text-stone-500">'
            . '<span class="text-emerald-800 font-semibold uppercase tracking-wider">Interactive Tool</span>'
            . '<span class="text-stone-300">·</span>'
            . '<a href="/category/' . eTools($catInfo['slug']) . '" class="text-blue-900 font-semibold hover:underline">' . eTools($catInfo['name']) . '</a>'
            . $multiLabel
            . '</div>'
            . '<h2 class="text-xl sm:text-2xl font-serif font-bold text-stone-900 leading-snug">' . eTools((string)$tool['title']) . '</h2>'
            . '<p class="text-sm text-stone-600 leading-relaxed">' . eTools($desc) . '</p>'
            . '</div>'
            . '<div class="space-y-4 pt-4 border-t border-stone-100">'
            . '<div class="space-y-1">'
            . '<span class="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">Featured In Published Article · ' . eTools($pubDateFormatted) . '</span>'
            . '<a href="' . eTools($deepToolUrl) . '" class="inline-flex items-start gap-1.5 text-sm font-serif font-semibold text-stone-900 hover:text-blue-900 hover:underline leading-snug">' . eTools((string)$art['title']) . '</a>'
            . '</div>'
            . '<div class="flex flex-wrap items-center gap-3 pt-1">'
            . '<a href="' . eTools($deepToolUrl) . '" class="px-4 py-2.5 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5">Open Tool</a>'
            . '<a href="' . eTools($articleUrl) . '" class="px-4 py-2.5 bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5">Read Article</a>'
            . '</div>'
            . '</div>'
            . '</article>';
    }
    $cardsHtml = '<section aria-label="Available Interactive Tools" class="grid grid-cols-1 md:grid-cols-2 gap-6">' . implode("\n", $cards) . '</section>';
} else {
    $cardsHtml = '<div class="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-4">'
        . '<h2 class="text-xl font-serif font-bold text-stone-900">No Interactive Tools Published Yet</h2>'
        . '<p class="text-sm text-stone-600 leading-relaxed">Interactive calculators and utilities appear here automatically whenever a published article includes enabled tools.</p>'
        . '<a href="/" class="inline-block px-5 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-900">Browse Published Articles</a>'
        . '</div>';
}

$populatedCategoryNav = [];
foreach ($liveArticles as $art) {
    $cat = normalizeToolsCategory((string)($art['category'] ?? ''), $hubs);
    $populatedCategoryNav[$cat['slug']] = $cat['name'];
}
$categoryNavLinks = '';
foreach ($hubs as $navHub) {
    $cSlug = (string)$navHub['slug'];
    $cName = (string)($navHub['shortLabel'] ?? $navHub['name']);
    if (empty($populatedCategoryNav) || isset($populatedCategoryNav[$cSlug])) {
        $categoryNavLinks .= '<a href="/category/' . eTools($cSlug) . '" class="text-stone-600 hover:text-stone-900">' . eTools($cName) . '</a>';
    }
}

$toolsBodyHtml = '<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">'
    . '<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">'
    . '<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">'
    . '<a href="/" class="flex items-center gap-2.5 font-serif font-bold text-stone-900 text-xl tracking-tight"><img src="/images/brand/eirvan-icon-192.webp" alt="" width="32" height="32" class="w-8 h-8 rounded-lg object-cover" /><span>EIRVAN</span></a>'
    . '<nav aria-label="Primary Editorial Navigation" class="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium">'
    . $categoryNavLinks
    . '<a href="/tools" aria-current="page" class="text-blue-900 font-semibold border-b-2 border-blue-900 py-2">Tools</a>'
    . '<a href="/about" class="text-stone-600 hover:text-stone-900">About</a>'
    . '</nav>'
    . '</div></header>'
    . '<main class="flex-1">'
    . '<div class="border-b border-stone-200 bg-white"><div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between text-xs">'
    . '<nav aria-label="Breadcrumb" class="flex items-center gap-2 text-stone-500"><a href="/" class="hover:text-blue-900">Home</a><span>/</span><span class="font-semibold text-stone-900">Interactive Tools</span></nav>'
    . '<a href="/" class="text-stone-600 hover:text-blue-900 font-medium">Back to Home</a>'
    . '</div></div>'
    . '<div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-10">'
    . '<header class="border-b border-stone-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">'
    . '<div class="space-y-3 max-w-3xl">'
    . '<div class="text-xs font-mono uppercase tracking-widest text-emerald-800 font-semibold">EIRVAN Interactive Utilities</div>'
    . '<h1 class="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">Interactive Tools &amp; Calculators</h1>'
    . '<p class="text-sm sm:text-base text-stone-600 leading-relaxed">Practical calculators, scoring models, and interactive estimators built directly into published EIRVAN research dispatches.</p>'
    . '</div>'
    . '<div class="flex items-center gap-6 text-xs font-mono text-stone-600 shrink-0">'
    . '<div><span class="block text-xl font-serif font-bold text-stone-900">' . count($toolEntries) . '</span><span>Active Tools</span></div>'
    . '<div><span class="block text-xl font-serif font-bold text-stone-900">' . $articlesWithTools . '</span><span>Published Articles</span></div>'
    . '</div>'
    . '</header>'
    . $cardsHtml
    . '</div></main>'
    . '<footer class="mt-16 border-t border-stone-200 bg-white text-stone-600 py-8 text-center text-xs">'
    . '&copy; ' . gmdate('Y') . ' EIRVAN (eirvan.com). <a href="/tools" class="underline">Tools</a> · <a href="/editorial-policy" class="underline">Editorial Policy</a> · <a href="/sitemap.xml" class="underline">Sitemap</a>'
    . '</footer>'
    . '</div>';

// Replace #root WITHOUT data-react-ssr="true" so main.tsx mounts cleanly via createRoot
$ssrWrapper = '<!-- __EIRVAN_SSR_ROOT_START__ --><div id="root">' . $toolsBodyHtml . '</div><!-- __EIRVAN_SSR_ROOT_END__ -->';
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

$newCatalogJson = json_encode($catalogForHydration, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
if ($newCatalogJson !== false) {
    if (preg_match('#<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>[\s\S]*?</script>#i', (string)$html)) {
        $html = preg_replace_callback(
            '#<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>[\s\S]*?</script>#i',
            static fn() => '<script id="__EIRVAN_PUBLIC_CATALOG__" type="application/json">' . $newCatalogJson . '</script>',
            (string)$html,
            1
        );
    } else {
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
if (empty($toolEntries)) {
    header('X-Robots-Tag: noindex, follow');
}
echo $html;
