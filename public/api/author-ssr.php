<?php
declare(strict_types=1);

/**
 * EIRVAN Dynamic Author Profile SSR Endpoint (IONOS Apache + PHP)
 *
 * Serves HTTP 200 + complete SEO metadata + ProfilePage/BreadcrumbList JSON-LD +
 * styled semantic HTML + hydrated catalog/authors JSON for newly created or updated
 * Firestore authors even when static dist/author/<slug>/index.html was not prebuilt.
 * Returns genuine HTTP 404 (404.html, noindex) for unknown or invalid author slugs.
 */

require_once __DIR__ . '/lib/categories-firestore.php';

const AUTH_SITE_URL = 'https://eirvan.com';
const AUTH_SITE_NAME = 'EIRVAN';
const AUTH_DEFAULT_SOCIAL_IMAGE = AUTH_SITE_URL . '/images/editorial/about-library-1200.jpg';

function eAuth(string $val): string
{
    return htmlspecialchars(eirvanNormalizeUtf8($val), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function sendAuthor404AndExit(): void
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

    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Author Not Found (404) | EIRVAN</title><meta name="robots" content="noindex, follow"></head><body><h1>404 — Author Not Found</h1><p><a href="/">Return to EIRVAN Homepage</a></p></body></html>';
    exit;
}

function sendAuthor503AndExit(): void
{
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    header('Retry-After: 120');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Temporarily Unavailable | EIRVAN</title><meta name="robots" content="noindex, nofollow"></head><body><h1>Author Profile Temporarily Unavailable</h1><p>Please retry shortly.</p></body></html>';
    exit;
}

function extractRequestedAuthorSlug(): string
{
    $slug = isset($_GET['slug']) ? (string)$_GET['slug'] : '';
    if ($slug === '' && isset($_SERVER['REQUEST_URI'])) {
        $path = (string)parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH);
        if (preg_match('#^/author/([^/]+)/?$#i', $path, $m)) {
            $slug = $m[1];
        }
    }
    $slug = trim(urldecode($slug), "/ \t\n\r\0\x0B");
    if ($slug === '' || strlen($slug) > 120 || !preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/i', $slug)) {
        return '';
    }
    return strtolower($slug);
}

function fetchLivePublishedArticlesForAuthor(array $cfg): ?array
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

function buildAuthorSummaryItem(array $art, array $hubs): array
{
    $catInfo = eirvanResolveCategoryForArticle($hubs, (string)($art['category'] ?? 'Technology'));
    $slug = (string)$art['slug'];
    $rawFeatured = (string)($art['featuredImage'] ?? '');
    $normFeatured = eirvanNormalizePublicArticleImageUrl($rawFeatured, AUTH_DEFAULT_SOCIAL_IMAGE);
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
        'sources' => is_array($art['sources'] ?? null) ? $art['sources'] : [],
        'isFeatured' => (bool)($art['isFeatured'] ?? false),
        'isTrending' => (bool)($art['isTrending'] ?? false),
        'status' => 'published',
        'canonicalUrl' => (!empty($art['canonicalUrl']) && strpos((string)$art['canonicalUrl'], '/articles/') !== false)
            ? (string)$art['canonicalUrl']
            : AUTH_SITE_URL . '/articles/' . $slug,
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

function articleBelongsToAuthor(array $art, array $author): bool
{
    $artAuthorSlug = trim((string)($art['author']['slug'] ?? ''));
    if ($artAuthorSlug !== '' && strcasecmp($artAuthorSlug, (string)$author['slug']) === 0) {
        return true;
    }
    $normAuthor = trim((string)preg_replace('/^(?:dr|mr|ms|mrs)\.?\s*/i', '', strtolower((string)$author['name'])));
    $normArt = trim((string)preg_replace('/^(?:dr|mr|ms|mrs)\.?\s*/i', '', strtolower((string)($art['author']['name'] ?? ''))));
    if ($normAuthor === '' || $normArt === '') {
        return false;
    }
    return strpos($normArt, $normAuthor) !== false || strpos($normAuthor, $normArt) !== false;
}

// --- Execution ---

$requestedSlug = extractRequestedAuthorSlug();
if ($requestedSlug === '') {
    sendAuthor404AndExit();
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    sendAuthor503AndExit();
}

$authors = eirvanFetchFirestoreAuthors($cfg);
$author = eirvanFindAuthorBySlug($authors, $requestedSlug);
if ($author === null) {
    sendAuthor404AndExit();
}

$hubs = eirvanFetchFirestoreCategories($cfg);
$liveArticles = fetchLivePublishedArticlesForAuthor($cfg);
if ($liveArticles === null) {
    $staticCandidate = __DIR__ . '/../author/' . (string)$author['slug'] . '/index.html';
    if (is_file($staticCandidate)) {
        http_response_code(200);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: public, max-age=60, must-revalidate');
        readfile($staticCandidate);
        exit;
    }
    sendAuthor503AndExit();
}

$indexableCatalog = [];
$authoredArticles = [];
foreach ($liveArticles as $art) {
    $summary = buildAuthorSummaryItem($art, $hubs);
    $indexableCatalog[] = $summary;
    if (articleBelongsToAuthor($summary, $author)) {
        $authoredArticles[] = $summary;
    }
}

$templatePath = __DIR__ . '/../index.html';
if (!is_file($templatePath)) {
    sendAuthor503AndExit();
}
$html = @file_get_contents($templatePath);
if ($html === false) {
    sendAuthor503AndExit();
}

$authorSlug = (string)$author['slug'];
$authorName = (string)$author['name'];
$authorRole = (string)($author['role'] ?? 'Editorial Contributor');
$canonicalUrl = AUTH_SITE_URL . '/author/' . $authorSlug;
$fullTitle = $authorName . ', ' . $authorRole . ' | ' . AUTH_SITE_NAME;
$description = trim((string)($author['shortBio'] ?? $author['bio'] ?? '')) !== ''
    ? (string)($author['shortBio'] ?? $author['bio'])
    : ($authorName . ' covers practical reporting and research guides for EIRVAN.');
$hasAuthored = count($authoredArticles) > 0;
$robotsContent = $hasAuthored
    ? 'index, follow, max-snippet:-1, max-image-preview:large'
    : 'noindex, follow';
$avatarUrl = eirvanNormalizePublicArticleImageUrl((string)($author['avatar'] ?? '/images/brand/eirvan-icon-192.webp'), AUTH_DEFAULT_SOCIAL_IMAGE);

$isCollective = ($authorSlug === 'editorial-desk' || strcasecmp(trim($authorName), 'EIRVAN Editorial Desk') === 0);
$sameAs = [];
if (!empty($author['socialLinks']) && is_array($author['socialLinks'])) {
    foreach ($author['socialLinks'] as $sl) {
        if (is_string($sl) && trim($sl) !== '') {
            $sameAs[] = trim($sl);
        }
    }
}
$mainEntity = $isCollective
    ? [
        '@type' => 'Organization',
        'name' => $authorName,
        'description' => (string)($author['bio'] ?? $description),
        'url' => $canonicalUrl,
        'sameAs' => $sameAs,
    ]
    : [
        '@type' => 'Person',
        'name' => $authorName,
        'jobTitle' => $authorRole,
        'description' => (string)($author['bio'] ?? $description),
        'image' => $avatarUrl,
        'url' => $canonicalUrl,
        'worksFor' => ['@id' => AUTH_SITE_URL . '/#organization'],
        'sameAs' => $sameAs,
    ];

$profileSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'ProfilePage',
    'mainEntity' => $mainEntity,
];
$breadcrumbSchema = [
    '@context' => 'https://schema.org',
    '@type' => 'BreadcrumbList',
    'itemListElement' => [
        ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => AUTH_SITE_URL],
        ['@type' => 'ListItem', 'position' => 2, 'name' => 'About', 'item' => AUTH_SITE_URL . '/about'],
        ['@type' => 'ListItem', 'position' => 3, 'name' => $authorName, 'item' => $canonicalUrl],
    ],
];

$jsonFlags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_PRETTY_PRINT;
$jsonLdScripts = "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
    . json_encode([$profileSchema, $breadcrumbSchema], $jsonFlags)
    . "\n  </script>";

$seoHeadBlock = "  <title>" . eAuth($fullTitle) . "</title>\n"
    . "  <meta name=\"description\" content=\"" . eAuth($description) . "\" />\n"
    . "  <meta name=\"robots\" content=\"" . eAuth($robotsContent) . "\" />\n"
    . "  <link rel=\"canonical\" href=\"" . eAuth($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:type\" content=\"profile\" />\n"
    . "  <meta property=\"og:site_name\" content=\"" . AUTH_SITE_NAME . "\" />\n"
    . "  <meta property=\"og:title\" content=\"" . eAuth($fullTitle) . "\" />\n"
    . "  <meta property=\"og:description\" content=\"" . eAuth($description) . "\" />\n"
    . "  <meta property=\"og:url\" content=\"" . eAuth($canonicalUrl) . "\" />\n"
    . "  <meta property=\"og:image\" content=\"" . eAuth($avatarUrl) . "\" />\n"
    . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
    . "  <meta name=\"twitter:title\" content=\"" . eAuth($fullTitle) . "\" />\n"
    . "  <meta name=\"twitter:description\" content=\"" . eAuth($description) . "\" />\n"
    . "  <meta name=\"twitter:image\" content=\"" . eAuth($avatarUrl) . "\" />\n"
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
    $navLinksHtml .= '<a href="/category/' . eAuth((string)$navHub['slug']) . '" class="text-stone-600 hover:text-stone-900 py-2">' . eAuth((string)($navHub['shortLabel'] ?? $navHub['name'])) . '</a>';
}

$totalReadTime = 0;
$citedSourceCount = 0;
foreach ($authoredArticles as $aItem) {
    $totalReadTime += max(1, (int)($aItem['readTimeMinutes'] ?? 5));
    $citedSourceCount += is_array($aItem['sources'] ?? null) ? count($aItem['sources']) : 0;
}

if ($hasAuthored) {
    $cards = [];
    foreach ($authoredArticles as $art) {
        $artHref = '/articles/' . rawurlencode((string)$art['slug']);
        $imgSrc = trim((string)($art['featuredImage'] ?? ''));
        $imgHtml = $imgSrc !== ''
            ? '<a href="' . eAuth($artHref) . '"><img src="' . eAuth($imgSrc) . '" alt="' . eAuth((string)($art['imageAlt'] ?? $art['title'])) . '" class="w-full aspect-16/9 object-cover" loading="lazy" /></a>'
            : '';
        $cards[] = '<article class="bg-white border border-stone-200 rounded-2xl overflow-hidden flex flex-col">'
            . $imgHtml
            . '<div class="p-5 space-y-2">'
            . '<div class="text-[11px] font-mono uppercase tracking-wider text-blue-900">' . eAuth((string)($art['category'] ?? '')) . '</div>'
            . '<h3 class="font-serif text-xl font-bold text-stone-900"><a href="' . eAuth($artHref) . '" class="hover:underline">' . eAuth((string)$art['title']) . '</a></h3>'
            . '<p class="text-sm text-stone-600">' . eAuth((string)($art['summary'] ?? '')) . '</p>'
            . '</div></article>';
    }
    $articlesGridHtml = '<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">' . implode("\n", $cards) . '</div>';
} else {
    $articlesGridHtml = '<div class="p-10 text-center bg-white rounded-2xl border border-stone-200 space-y-2">'
        . '<h3 class="text-base font-serif font-bold text-stone-900">No published articles currently carry this individual byline</h3>'
        . '<p class="text-xs text-stone-600 max-w-md mx-auto">Current published guides and tools are maintained collectively by the <a href="/author/editorial-desk" class="text-blue-900 font-semibold hover:underline">EIRVAN Editorial Desk</a>.</p>'
        . '</div>';
}

$expertiseHtml = '';
foreach (($author['expertise'] ?? []) as $i => $exp) {
    $sep = $i > 0 ? '<span aria-hidden="true" class="text-stone-300">·</span>' : '';
    $expertiseHtml .= $sep . '<span class="font-medium text-stone-800">' . eAuth((string)$exp) . '</span>';
}

$authorBodyHtml = '<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">'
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
    . '<main class="flex-1 pb-20">'
    . '<div class="bg-white border-b border-stone-200"><div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between text-xs">'
    . '<nav aria-label="Breadcrumb" class="flex items-center gap-2 text-stone-500"><a href="/" class="hover:text-blue-900">Home</a><span>/</span><a href="/about" class="hover:text-blue-900">Masthead</a><span>/</span><span class="text-stone-900 font-semibold">' . eAuth($authorName) . '</span></nav>'
    . '</div></div>'
    . '<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12">'
    . '<section class="bg-white rounded-2xl border border-stone-200 p-6 sm:p-10">'
    . '<div class="flex flex-col lg:flex-row items-start lg:items-center gap-8">'
    . '<div class="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden border border-stone-200 shrink-0 bg-stone-100">'
    . '<img src="' . eAuth($avatarUrl) . '" alt="' . eAuth($authorName) . '" width="400" height="400" class="w-full h-full object-cover" />'
    . '</div>'
    . '<div class="flex-1 space-y-3 min-w-0">'
    . '<div class="flex flex-wrap items-center gap-2 text-xs font-mono text-stone-500 uppercase tracking-wider"><span>' . eAuth((string)($author['department'] ?? 'Editorial Desk')) . '</span><span>·</span><span>EIRVAN Masthead</span></div>'
    . '<div><h1 class="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">' . eAuth($authorName) . '</h1><p class="text-sm sm:text-base font-medium text-stone-600 mt-1">' . eAuth($authorRole) . '</p></div>'
    . '<p class="text-sm text-stone-700 leading-relaxed max-w-3xl">' . eAuth((string)($author['bio'] ?? $description)) . '</p>'
    . '<div class="pt-2 flex flex-wrap items-center gap-2 text-xs text-stone-600"><span class="font-mono uppercase text-stone-500">Focus:</span>' . $expertiseHtml . '</div>'
    . '</div></div>'
    . '<div class="mt-8 pt-6 border-t border-stone-100 grid grid-cols-2 sm:grid-cols-4 gap-4">'
    . '<div class="p-4 rounded-xl bg-[#FAF9F6] border border-stone-200"><span class="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">Published Briefings</span><span class="text-2xl font-serif font-bold text-stone-900 tabular-nums mt-1 block">' . count($authoredArticles) . '</span></div>'
    . '<div class="p-4 rounded-xl bg-[#FAF9F6] border border-stone-200"><span class="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">Primary Citations</span><span class="text-2xl font-serif font-bold text-stone-900 tabular-nums mt-1 block">' . $citedSourceCount . '</span></div>'
    . '<div class="p-4 rounded-xl bg-[#FAF9F6] border border-stone-200"><span class="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">Combined Depth</span><span class="text-2xl font-serif font-bold text-stone-900 tabular-nums mt-1 block">' . $totalReadTime . ' min</span></div>'
    . '<div class="p-4 rounded-xl bg-[#FAF9F6] border border-stone-200"><span class="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">Editorial Desk</span><span class="text-lg font-serif font-bold text-blue-900 mt-1 block truncate">' . eAuth((string)($author['department'] ?? 'All Five Desks')) . '</span></div>'
    . '</div></section>'
    . '<div class="mt-12 mb-6"><h2 class="text-2xl font-serif font-bold text-stone-900">Articles by ' . eAuth($authorName) . '</h2></div>'
    . $articlesGridHtml
    . '</div></main>'
    . '<footer class="mt-16 border-t border-stone-200 bg-white text-stone-600 py-8 text-center text-xs">'
    . '&copy; ' . gmdate('Y') . ' EIRVAN (eirvan.com). <a href="/editorial-policy" class="underline">Editorial Policy</a> · <a href="/sitemap.xml" class="underline">Sitemap</a>'
    . '</footer>'
    . '</div>';

$ssrWrapper = '<!-- __EIRVAN_SSR_ROOT_START__ --><div id="root">' . $authorBodyHtml . '</div><!-- __EIRVAN_SSR_ROOT_END__ -->';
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

$authorsJson = json_encode($authors, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
if ($authorsJson !== false) {
    if (preg_match('#<script[^>]*id="__EIRVAN_PUBLIC_AUTHORS__"[^>]*>[\s\S]*?</script>#i', (string)$html)) {
        $html = preg_replace_callback(
            '#<script[^>]*id="__EIRVAN_PUBLIC_AUTHORS__"[^>]*>[\s\S]*?</script>#i',
            static fn() => '<script id="__EIRVAN_PUBLIC_AUTHORS__" type="application/json">' . $authorsJson . '</script>',
            (string)$html,
            1
        );
    } else {
        $html = preg_replace_callback(
            '#</body>#i',
            static fn() => '  <script id="__EIRVAN_PUBLIC_AUTHORS__" type="application/json">' . $authorsJson . "</script>\n  </body>",
            (string)$html,
            1
        );
    }
}

http_response_code(200);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: public, max-age=60, must-revalidate');
if (!$hasAuthored) {
    header('X-Robots-Tag: noindex, follow');
}
echo $html;
