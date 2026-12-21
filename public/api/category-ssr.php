<?php
declare(strict_types=1);

/**
 * EIRVAN Dynamic Category Hub SSR Endpoint (IONOS Apache + PHP)
 *
 * Serves HTTP 200 + complete SEO metadata + CollectionPage/BreadcrumbList JSON-LD + semantic HTML
 * + hydrated catalog & categories JSON for newly created or updated Firestore categories and pagination.
 * Returns genuine HTTP 404 (404.html, noindex) for unknown category slugs or out-of-range pagination.
 */

require_once __DIR__ . '/lib/categories-firestore.php';

const CAT_SITE_URL = 'https://eirvan.com';
const CAT_SITE_NAME = 'EIRVAN';
const CAT_DEFAULT_SOCIAL_IMAGE = CAT_SITE_URL . '/images/editorial/about-library-1200.jpg';
const CAT_PAGE_SIZE = 6;

function eCat(string $val): string
{
    return htmlspecialchars($val, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function sendCategory404AndExit(): void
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

    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Page Not Found (404) | EIRVAN</title><meta name="robots" content="noindex, follow"></head><body><h1>404 — Category Not Found</h1><p><a href="/">Return to EIRVAN Homepage</a></p></body></html>';
    exit;
}

function sendCategory503AndExit(): void
{
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    header('Retry-After: 120');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Temporarily Unavailable | EIRVAN</title><meta name="robots" content="noindex, nofollow"></head><body><h1>Editorial Desk Temporarily Unavailable</h1><p>Please retry shortly.</p></body></html>';
    exit;
}

function extractRequestedCategoryAndPage(): array
{
    $slug = isset($_GET['slug']) ? (string)$_GET['slug'] : '';
    $pageRaw = isset($_GET['page']) ? trim((string)$_GET['page']) : '';

    if ($slug === '' && isset($_SERVER['REQUEST_URI'])) {
        $path = (string)parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH);
        if (preg_match('#^/category/([^/]+)/page/([^/]+)/?$#i', $path, $m)) {
            $slug = $m[1];
            if ($pageRaw === '') {
                $pageRaw = $m[2];
            }
        } elseif (preg_match('#^/category/([^/]+)/?$#i', $path, $m)) {
            $slug = $m[1];
        }
    }

    $slug = trim(urldecode($slug), "/ \t\n\r\0\x0B");
    if ($slug === '' || strlen($slug) > 120 || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/i', $slug)) {
        return ['valid' => false, 'slug' => '', 'page' => 1];
    }

    $page = 1;
    if ($pageRaw !== '') {
        if (!preg_match('/^[1-9][0-9]{0,4}$/', $pageRaw)) {
            return ['valid' => false, 'slug' => $slug, 'page' => 0];
        }
        $page = (int)$pageRaw;
    }

    return ['valid' => true, 'slug' => $slug, 'page' => $page];
}

function fetchLivePublishedArticlesForCategory(array $cfg): ?array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $payload = json_encode([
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

    if ($payload === false) {
        return null;
    }

    $resp = eirvanHttpRequest('POST', $url, ['Content-Type: application/json'], $payload, 4);
    if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
        return null;
    }

    $rows = json_decode($resp['body'], true);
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
            $art[(string)$k] = eirvanDecodeCategoryFsVal($v);
        }
        if (empty($art['id']) && !empty($row['document']['name']) && is_string($row['document']['name'])) {
            $parts = explode('/', $row['document']['name']);
            $art['id'] = (string)end($parts);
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

function buildCategorySummaryItem(array $art, array $hubs): array
{
    $catInfo = eirvanResolveCategoryForArticle($hubs, (string)($art['category'] ?? 'Technology'));
    $slug = (string)$art['slug'];
    $rawFeatured = (string)($art['featuredImage'] ?? '');
    $normFeatured = eirvanNormalizePublicArticleImageUrl($rawFeatured, CAT_DEFAULT_SOCIAL_IMAGE);
    $rawSocial = (string)($art['socialImage'] ?? $rawFeatured);
    $normSocial = eirvanNormalizePublicArticleImageUrl($rawSocial, $normFeatured);
    $normAlt = eirvanNormalizePublicArticleAlt((string)($art['imageAlt'] ?? ''), $rawFeatured, (string)$art['title']);

    $item = [
        'id' => (string)$art['id'],
        'slug' => $slug,
        'previousSlugs' => is_array($art['previousSlugs'] ?? null) ? $art['previousSlugs'] : [],
        'title' => (string)$art['title'],
        'summary' => (string)($art['summary'] ?? ''),
        'contentHtml' => '',
        'category' => $catInfo['name'],
        'tags' => is_array($art['tags'] ?? null) ? $art['tags'] : [],
        'featuredImage' => $normFeatured,
        'socialImage' => $normSocial,
        'imageAlt' => $normAlt,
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
            : CAT_SITE_URL . '/articles/' . $slug,
        'relatedArticleIds' => is_array($art['relatedArticleIds'] ?? null) ? $art['relatedArticleIds'] : [],
        'robotsDirective' => (string)($art['robotsDirective'] ?? 'index, follow'),
        'metaTitle' => (string)($art['metaTitle'] ?? $art['title']),
        'metaDescription' => (string)($art['metaDescription'] ?? $art['summary'] ?? ''),
        'headings' => [],
        'targetKeywords' => is_array($art['targetKeywords'] ?? null) ? $art['targetKeywords'] : [],
        'faqs' => is_array($art['faqs'] ?? null) ? array_slice($art['faqs'], 0, 2) : [],
    ];
    if (!empty($art['scheduledAt'])) {
        $item['scheduledAt'] = (string)$art['scheduledAt'];
    }
    return $item;
}

// --- Execution ---

$parsedReq = extractRequestedCategoryAndPage();
if (empty($parsedReq['valid'])) {
    sendCategory404AndExit();
}
$requestedSlug = (string)$parsedReq['slug'];
$page = (int)$parsedReq['page'];

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    sendCategory503AndExit();
}

$hubs = eirvanFetchFirestoreCategories($cfg);
$match = eirvanFindCategoryHubBySlug($hubs, $requestedSlug);
if ($match === null) {
    sendCategory404AndExit();
}

$hub = $match['hub'];
$canonicalSlug = (string)$hub['slug'];
if (!empty($match['isLegacyAlias'])) {
    $target = CAT_SITE_URL . '/category/' . rawurlencode($canonicalSlug) . ($page > 1 ? '/page/' . $page : '');
    header('Location: ' . $target, true, 301);
    exit;
}

$liveArticles = fetchLivePublishedArticlesForCategory($cfg);
if ($liveArticles === null) {
    $staticCandidate = $page === 1
        ? __DIR__ . '/../category/' . $canonicalSlug . '/index.html'
        : __DIR__ . '/../category/' . $canonicalSlug . '/page/' . $page . '/index.html';
    if (is_file($staticCandidate)) {
        http_response_code(200);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: public, max-age=60, must-revalidate');
        readfile($staticCandidate);
        exit;
    }
    sendCategory503AndExit();
}

$indexableCatalog = [];
$categoryArticles = [];
foreach ($liveArticles as $art) {
    $directives = strtolower((string)($art['robotsDirective'] ?? 'index, follow'));
    if (preg_match('/\b(?:noindex|none)\b/', $directives)) {
        continue;
    }
    $summary = buildCategorySummaryItem($art, $hubs);
    $indexableCatalog[] = $summary;
    $resolvedCat = eirvanResolveCategoryForArticle($hubs, (string)($art['category'] ?? ''));
    if (strcasecmp($resolvedCat['slug'], $canonicalSlug) === 0) {
        $categoryArticles[] = $summary;
    }
}

$totalCategoryCount = count($categoryArticles);
$totalPages = $totalCategoryCount > 0 ? (int)ceil($totalCategoryCount / CAT_PAGE_SIZE) : 1;

if ($page > 1 && ($totalCategoryCount === 0 || $page > $totalPages)) {
    sendCategory404AndExit();
}

$templatePath = __DIR__ . '/../index.html';
if (!is_file($templatePath)) {
    sendCategory503AndExit();
}
$html = @file_get_contents($templatePath);
if ($html === false) {
    sendCategory503AndExit();
}

$baseUrl = CAT_SITE_URL . '/category/' . $canonicalSlug;
$canonicalUrl = $page > 1 ? ($baseUrl . '/page/' . $page) : $baseUrl;
$metaTitle = (string)($hub['metaTitle'] ?? ($hub['name'] . ': ' . ($hub['headline'] ?? 'Articles')));
$fullTitle = ($page > 1 ? ($metaTitle . ' (Page ' . $page . ')') : $metaTitle) . ' | ' . CAT_SITE_NAME;
$description = (string)($hub['metaDescription'] ?? $hub['description'] ?? '');
$isEmptyCategory = $totalCategoryCount === 0;
$robotsContent = $isEmptyCategory
    ? 'noindex, follow'
    : 'index, follow, max-snippet:-1, max-image-preview:large';

$prevUrl = (!$isEmptyCategory && $page > 1)
    ? ($page === 2 ? $baseUrl : ($baseUrl . '/page/' . ($page - 1)))
    : '';
$nextUrl = (!$isEmptyCategory && $page < $totalPages)
    ? ($baseUrl . '/page/' . ($page + 1))
    : '';

$collectionSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'CollectionPage',
    'name' => $hub['name'] . ' — ' . CAT_SITE_NAME,
    'description' => $description,
    'url' => $canonicalUrl,
    'isPartOf' => ['@id' => CAT_SITE_URL . '/#website'],
];

$breadcrumbSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'BreadcrumbList',
    'itemListElement' => [
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => CAT_SITE_URL],
        ['@type' => 'ListItem', 'position' => 2, 'name' => (string)$hub['name'], 'item' => $canonicalUrl],
    ],
];

$jsonFlags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_PRETTY_PRINT;
$jsonLdScripts = "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
    . json_encode($collectionSchema, $jsonFlags)
    . "\n  </script>\n  <script type=\"application/ld+json\">\n"
    . json_encode($breadcrumbSchema, $jsonFlags)
    . "\n  </script>";

$seoHeadBlock = "  <title>" . eCat($fullTitle) . "</title>\n"
    . "  <meta name=\"description\" content=\"" . eCat($description) . "\" />\n"
    . "  <meta name=\"robots\" content=\"" . eCat($robotsContent) . "\" />\n"
    . "  <link rel=\"canonical\" href=\"" . eCat($canonicalUrl) . "\" />\n"
    . ($prevUrl !== '' ? "  <link rel=\"prev\" href=\"" . eCat($prevUrl) . "\" />\n" : '')
    . ($nextUrl !== '' ? "  <link rel=\"next\" href=\"" . eCat($nextUrl) . "\" />\n" : '')
    . "  <meta property=\"og:type\" content=\"website\" />\n"
    . "  <meta property=\"og:site_name\" content=\"" . CAT_SITE_NAME . "\" />\n"
    . "  <meta property=\"og:title\" content=\"" . eCat($fullTitle) . "\" />\n"
    . "  <meta property=\"og:description\" content=\"" . eCat($description) . "\" />\n"
    . "  <meta property=\"og:url\" content=\"" . eCat($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:image\" content=\"" . eCat(CAT_DEFAULT_SOCIAL_IMAGE) . "\" />\n"
    . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
    . "  <meta name=\"twitter:title\" content=\"" . eCat($fullTitle) . "\" />\n"
    . "  <meta name=\"twitter:description\" content=\"" . eCat($description) . "\" />\n"
    . "  <meta name=\"twitter:image\" content=\"" . eCat(CAT_DEFAULT_SOCIAL_IMAGE) . "\" />\n"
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

$navLinksHtml = '';
foreach ($hubs as $navHub) {
    $isCurrent = strcasecmp((string)$navHub['slug'], $canonicalSlug) === 0;
    $cls = $isCurrent ? 'text-blue-900 font-semibold border-b-2 border-blue-900 py-2' : 'text-stone-600 hover:text-stone-900 py-2';
    $navLinksHtml .= '<a href="/category/' . eCat((string)$navHub['slug']) . '" class="' . $cls . '">' . eCat((string)($navHub['shortLabel'] ?? $navHub['name'])) . '</a>';
}

$paged = array_slice($categoryArticles, ($page - 1) * CAT_PAGE_SIZE, CAT_PAGE_SIZE);
if (!empty($paged)) {
    $cards = [];
    foreach ($paged as $art) {
        $artHref = '/articles/' . rawurlencode((string)$art['slug']);
        $imgSrc = trim((string)($art['featuredImage'] ?? ''));
        $imgHtml = $imgSrc !== ''
            ? '<a href="' . eCat($artHref) . '"><img src="' . eCat($imgSrc) . '" alt="' . eCat((string)($art['imageAlt'] ?? $art['title'])) . '" class="w-full aspect-video object-cover" loading="lazy" /></a>'
            : '';
        $cards[] = '<article class="bg-white border border-stone-200 rounded-2xl overflow-hidden flex flex-col">'
            . $imgHtml
            . '<div class="p-5 space-y-2">'
            . '<h2 class="font-serif text-xl font-bold text-stone-900"><a href="' . eCat($artHref) . '" class="hover:underline">' . eCat((string)$art['title']) . '</a></h2>'
            . '<p class="text-sm text-stone-600">' . eCat((string)($art['summary'] ?? '')) . '</p>'
            . '</div>'
            . '</article>';
    }
    $cardsHtml = '<section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">' . implode("\n", $cards) . '</section>';
} else {
    $cardsHtml = '<div class="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-3 text-sm text-stone-700">'
        . '<h2 class="text-lg font-serif font-semibold text-stone-900">No published ' . eCat((string)$hub['name']) . ' dispatches released yet</h2>'
        . '<p class="text-xs text-stone-600 max-w-xl mx-auto">Articles assigned to this desk publish only after primary-source verification and authorized editorial approval. This empty archive is marked <code>noindex, follow</code>.</p>'
        . '<div class="flex flex-wrap justify-center gap-4 text-xs font-semibold pt-1">'
        . '<a href="/" class="text-blue-900 underline">Return Home</a>'
        . '<a href="/editorial-policy" class="text-blue-900 underline">Editorial Policy</a>'
        . '</div></div>';
}

$paginationHtml = '';
if ($totalPages > 1) {
    $pLinks = [];
    if ($page > 1) {
        $prevHref = $page === 2 ? '/category/' . rawurlencode($canonicalSlug) : '/category/' . rawurlencode($canonicalSlug) . '/page/' . ($page - 1);
        $pLinks[] = '<a href="' . eCat($prevHref) . '" class="text-blue-900 hover:underline">Previous Page</a>';
    }
    for ($p = 1; $p <= $totalPages; $p++) {
        $pHref = $p === 1 ? '/category/' . rawurlencode($canonicalSlug) : '/category/' . rawurlencode($canonicalSlug) . '/page/' . $p;
        $pLinks[] = '<a href="' . eCat($pHref) . '" class="' . ($p === $page ? 'font-bold text-stone-900 underline' : 'text-stone-600 hover:underline') . '">' . $p . '</a>';
    }
    if ($page < $totalPages) {
        $nextHref = '/category/' . rawurlencode($canonicalSlug) . '/page/' . ($page + 1);
        $pLinks[] = '<a href="' . eCat($nextHref) . '" class="text-blue-900 hover:underline">Next Page</a>';
    }
    $paginationHtml = '<nav aria-label="Category pagination" class="flex items-center gap-4 text-xs font-semibold pt-4">' . implode(' ', $pLinks) . '</nav>';
}

$catBodyHtml = '<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">'
    . '<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">'
    . '<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">'
    . '<a href="/" class="flex items-center gap-2.5 font-serif font-bold text-stone-900 text-xl tracking-tight"><img src="/images/brand/eirvan-icon-192.webp" alt="" width="32" height="32" class="w-8 h-8 rounded-lg object-cover" /><span>EIRVAN</span></a>'
    . '<nav aria-label="Primary Editorial Navigation" class="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium">'
    . $navLinksHtml
    . '<a href="/tools" class="text-stone-600 hover:text-stone-900 py-2">Tools</a>'
    . '<a href="/store" class="text-stone-600 hover:text-stone-900 py-2">Store</a>'
    . '<a href="/about" class="text-stone-600 hover:text-stone-900 py-2">About</a>'
    . '</nav>'
    . '</div></header>'
    . '<main class="flex-1 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">'
    . '<nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500"><a href="/" class="hover:text-blue-900">Home</a> / <span class="text-stone-900">' . eCat((string)$hub['name']) . '</span></nav>'
    . '<header class="border-b border-stone-200 pb-6 space-y-3">'
    . '<p class="text-xs font-mono uppercase tracking-widest text-stone-500">' . eCat((string)($hub['kicker'] ?? '')) . '</p>'
    . '<h1 class="text-3xl sm:text-4xl font-serif font-bold text-stone-900">' . eCat((string)$hub['name']) . ': ' . eCat((string)($hub['headline'] ?? '')) . '</h1>'
    . '<p class="text-base text-stone-600 max-w-3xl">' . eCat((string)($hub['description'] ?? '')) . '</p>'
    . '</header>'
    . $cardsHtml
    . $paginationHtml
    . '</main>'
    . '<footer class="mt-16 border-t border-stone-200 bg-white text-stone-600 py-8 text-center text-xs">'
    . '&copy; ' . gmdate('Y') . ' EIRVAN (eirvan.com). <a href="/editorial-policy" class="underline">Editorial Policy</a> · <a href="/sitemap.xml" class="underline">Sitemap</a>'
    . '</footer>'
    . '</div>';

$ssrWrapper = '<!-- __EIRVAN_SSR_ROOT_START__ --><div id="root">' . $catBodyHtml . '</div><!-- __EIRVAN_SSR_ROOT_END__ -->';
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

$catalogJson = json_encode($indexableCatalog, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
if ($catalogJson !== false) {
    if (preg_match('#<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>[\s\S]*?</script>#i', (string)$html)) {
        $html = preg_replace_callback(
            '#<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>[\s\S]*?</script>#i',
            static fn() => '<script id="__EIRVAN_PUBLIC_CATALOG__" type="application/json">' . $catalogJson . '</script>',
            (string)$html,
            1
        );
    } else {
        $html = preg_replace_callback(
            '#</body>#i',
            static fn() => '  <script id="__EIRVAN_PUBLIC_CATALOG__" type="application/json">' . $catalogJson . "</script>\n  </body>",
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
if ($isEmptyCategory) {
    header('X-Robots-Tag: noindex, follow');
}
echo $html;
