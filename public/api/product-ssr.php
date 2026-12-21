<?php
declare(strict_types=1);

/**
 * EIRVAN Digital Store & Product Detail SSR Endpoint (IONOS Apache + PHP)
 *
 * Uses ../index.html template (preserving <style id="eirvan-inline-css">, module scripts,
 * shared header navigation, and footer) to serve styled HTTP 200 HTML + SEO + JSON-LD +
 * hydrated JSON state for /store, published /store/:slug, and /store/affiliate/:slug.
 * Draft/missing slugs strictly return genuine HTTP 404 (404.html, noindex).
 */

require_once __DIR__ . '/lib/categories-firestore.php';
require_once __DIR__ . '/lib/product-security.php';

const STORE_SITE_URL = 'https://eirvan.com';
const STORE_SITE_NAME = 'EIRVAN';
const STORE_DEFAULT_IMAGE = STORE_SITE_URL . '/images/editorial/about-library-1200.jpg';

function ssrEscape(string $val): string
{
    return htmlspecialchars(eirvanNormalizeUtf8($val), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function sendStore404AndExit(): void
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

    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Product Not Found (404) | EIRVAN</title><meta name="robots" content="noindex, follow"></head><body><h1>404 — Product Not Found</h1><p><a href="/store">Browse EIRVAN Digital Store</a></p></body></html>';
    exit;
}

function sendStore503AndExit(): void
{
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    header('Retry-After: 120');
    header('Cache-Control: no-store, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Temporarily Unavailable | EIRVAN</title><meta name="robots" content="noindex, nofollow"></head><body><h1>Digital Store Temporarily Unavailable</h1><p>Please retry shortly.</p></body></html>';
    exit;
}

function fetchAllPublishedProducts(array $cfg): array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $payload = json_encode([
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
    if ($payload === false) {
        return [];
    }

    $resp = eirvanHttpRequest('POST', $url, ['Content-Type: application/json'], $payload, 5);
    if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
        return [];
    }

    $rows = json_decode($resp['body'], true);
    if (!is_array($rows)) {
        return [];
    }

    $now = time();
    $list = [];
    foreach ($rows as $row) {
        if (empty($row['document']['fields']) || !is_array($row['document']['fields'])) {
            continue;
        }
        $prod = eirvanDecodeFsDocument($row['document']);
        if (($prod['status'] ?? '') !== 'published' || empty($prod['slug']) || empty($prod['title'])) {
            continue;
        }
        if (!empty($prod['publishedAt']) && is_string($prod['publishedAt'])) {
            $pubTs = strtotime($prod['publishedAt']);
            if ($pubTs !== false && $pubTs > $now + 60) {
                continue;
            }
        }
        if (isset($prod['files']) && is_array($prod['files'])) {
            $cleanFiles = [];
            foreach ($prod['files'] as $f) {
                if (!is_array($f)) {
                    continue;
                }
                unset($f['storageKey'], $f['diskPath'], $f['sha256']);
                $cleanFiles[] = $f;
            }
            $prod['files'] = $cleanFiles;
        }
        $list[] = $prod;
    }

    usort($list, static function (array $a, array $b): int {
        $fa = !empty($a['isFeatured']) ? 1 : 0;
        $fb = !empty($b['isFeatured']) ? 1 : 0;
        if ($fa !== $fb) {
            return $fb <=> $fa;
        }
        $ta = strtotime((string)($a['publishedAt'] ?? $a['updatedAt'] ?? '')) ?: 0;
        $tb = strtotime((string)($b['publishedAt'] ?? $b['updatedAt'] ?? '')) ?: 0;
        return $tb <=> $ta;
    });

    return $list;
}

function fetchPublishedAffiliateProductBySlug(array $cfg, string $slug): ?array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $payload = json_encode([
        'structuredQuery' => [
            'from' => [['collectionId' => 'affiliateProducts']],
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
        ],
    ]);
    if ($payload === false) {
        return null;
    }

    $resp = eirvanHttpRequest('POST', $url, ['Content-Type: application/json'], $payload, 5);
    if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
        return null;
    }

    $rows = json_decode($resp['body'], true);
    if (!is_array($rows)) {
        return null;
    }

    foreach ($rows as $row) {
        if (empty($row['document']['fields']) || !is_array($row['document']['fields'])) {
            continue;
        }
        $aff = eirvanDecodeFsDocument($row['document']);
        if (($aff['status'] ?? '') === 'published' && !empty($aff['slug']) && !empty($aff['title'])) {
            return $aff;
        }
    }
    return null;
}

function fetchPublishedStoreAffiliateProducts(array $cfg): array
{
    $url = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $payload = json_encode([
        'structuredQuery' => [
            'from' => [['collectionId' => 'affiliateProducts']],
            'where' => [
                'compositeFilter' => [
                    'op' => 'AND',
                    'filters' => [
                        ['fieldFilter' => ['field' => ['fieldPath' => 'status'], 'op' => 'EQUAL', 'value' => ['stringValue' => 'published']]],
                        ['fieldFilter' => ['field' => ['fieldPath' => 'showInStore'], 'op' => 'EQUAL', 'value' => ['booleanValue' => true]]],
                    ],
                ],
            ],
            'limit' => 50,
        ],
    ]);
    if ($payload === false) {
        return [];
    }
    $resp = eirvanHttpRequest('POST', $url, ['Content-Type: application/json'], $payload, 5);
    if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
        return [];
    }
    $rows = json_decode($resp['body'], true);
    if (!is_array($rows)) {
        return [];
    }
    $list = [];
    foreach ($rows as $row) {
        if (empty($row['document']['fields']) || !is_array($row['document']['fields'])) {
            continue;
        }
        $aff = eirvanDecodeFsDocument($row['document']);
        if (($aff['status'] ?? '') === 'published' && !empty($aff['slug']) && !empty($aff['title'])) {
            $list[] = $aff;
        }
    }
    return $list;
}

function absStoreImage(string $url): string
{
    return eirvanNormalizePublicArticleImageUrl($url, STORE_DEFAULT_IMAGE);
}

function formatStorePriceLabel(array $product): string
{
    $accessType = strtolower((string)($product['accessType'] ?? 'paid'));
    $price = isset($product['salePrice']) && is_numeric($product['salePrice'])
        ? (float)$product['salePrice']
        : (float)($product['price'] ?? 0);
    if ($accessType === 'free' || $price <= 0) {
        return 'Free Download';
    }
    $currency = strtoupper((string)($product['currency'] ?? 'USD'));
    $symbol = $currency === 'EUR' ? '€' : ($currency === 'GBP' ? '£' : '$');
    return $symbol . number_format($price, 2);
}

function buildStoreShellHtml(array $hubs, string $mainContentHtml): string
{
    $navCatHtml = '';
    foreach ($hubs as $navHub) {
        $navCatHtml .= '<a href="/category/' . ssrEscape((string)$navHub['slug']) . '" class="text-stone-600 hover:text-stone-900 py-2">' . ssrEscape((string)($navHub['shortLabel'] ?? $navHub['name'])) . '</a>';
    }

    return '<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">'
        . '<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">'
        . '<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">'
        . '<a href="/" class="flex items-center gap-2.5 font-serif font-bold text-stone-900 text-xl tracking-tight"><img src="/images/brand/eirvan-icon-192.webp" alt="" width="32" height="32" class="w-8 h-8 rounded-lg object-cover" /><span>EIRVAN</span></a>'
        . '<nav aria-label="Primary Editorial Navigation" class="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium">'
        . $navCatHtml
        . '<a href="/tools" class="text-stone-600 hover:text-stone-900 py-2">Tools</a>'
        . '<a href="/store" class="text-blue-900 font-semibold border-b-2 border-blue-900 py-2">Store</a>'
        . '<a href="/about" class="text-stone-600 hover:text-stone-900 py-2">About</a>'
        . '</nav>'
        . '</div></header>'
        . '<main class="flex-1">' . $mainContentHtml . '</main>'
        . '<footer class="mt-16 border-t border-stone-200 bg-white text-stone-600 py-8 text-center text-xs">'
        . '&copy; ' . gmdate('Y') . ' EIRVAN (eirvan.com). <a href="/editorial-policy" class="underline">Editorial Policy</a> · <a href="/terms" class="underline">Terms</a> · <a href="/privacy" class="underline">Privacy</a> · <a href="/sitemap.xml" class="underline">Sitemap</a>'
        . '</footer>'
        . '</div>';
}

function renderStoreTemplate(
    string $templateHtml,
    string $seoHeadBlock,
    string $shellBodyHtml,
    array $products,
    array $hubs
): string {
    $html = preg_replace('#<title>[\s\S]*?</title>#i', '', $templateHtml);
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

    $ssrWrapper = '<!-- __EIRVAN_SSR_ROOT_START__ --><div id="root">' . $shellBodyHtml . '</div><!-- __EIRVAN_SSR_ROOT_END__ -->';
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

    $productsJson = json_encode($products, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG);
    if ($productsJson !== false) {
        if (preg_match('#<script[^>]*id="__EIRVAN_PUBLIC_PRODUCTS__"[^>]*>[\s\S]*?</script>#i', (string)$html)) {
            $html = preg_replace_callback(
                '#<script[^>]*id="__EIRVAN_PUBLIC_PRODUCTS__"[^>]*>[\s\S]*?</script>#i',
                static fn() => '<script id="__EIRVAN_PUBLIC_PRODUCTS__" type="application/json">' . $productsJson . '</script>',
                (string)$html,
                1
            );
        } else {
            $html = preg_replace_callback(
                '#</body>#i',
                static fn() => '  <script id="__EIRVAN_PUBLIC_PRODUCTS__" type="application/json">' . $productsJson . "</script>\n  </body>",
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

    return (string)$html;
}

// --- Execution ---

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    sendStore503AndExit();
}

$templatePath = __DIR__ . '/../index.html';
if (!is_file($templatePath)) {
    sendStore503AndExit();
}
$templateHtml = @file_get_contents($templatePath);
if ($templateHtml === false) {
    sendStore503AndExit();
}

$requestedType = strtolower(trim((string)($_GET['type'] ?? '')));
$requestedSlug = '';
if (isset($_GET['slug'])) {
    $requestedSlug = eirvanSanitizeSlug((string)$_GET['slug']);
    if ($requestedSlug === '' && trim((string)$_GET['slug']) !== '') {
        sendStore404AndExit();
    }
} elseif (isset($_SERVER['REQUEST_URI'])) {
    $uriPath = (string)parse_url((string)$_SERVER['REQUEST_URI'], PHP_URL_PATH);
    if (preg_match('#^/store/affiliate/([^/]+)/?$#i', $uriPath, $m)) {
        $requestedType = 'affiliate';
        $requestedSlug = eirvanSanitizeSlug(rawurldecode($m[1]));
        if ($requestedSlug === '') {
            sendStore404AndExit();
        }
    } elseif (preg_match('#^/store/([^/]+)/?$#i', $uriPath, $m)) {
        $requestedSlug = eirvanSanitizeSlug(rawurldecode($m[1]));
        if ($requestedSlug === '') {
            sendStore404AndExit();
        }
    }
}

$hubs = eirvanFetchFirestoreCategories($cfg);
$jsonFlags = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_PRETTY_PRINT;

if ($requestedType === 'affiliate' && $requestedSlug !== '') {
    $aff = fetchPublishedAffiliateProductBySlug($cfg, $requestedSlug);
    if ($aff === null) {
        sendStore404AndExit();
    }
    $affCanonical = STORE_SITE_URL . '/store/affiliate/' . (string)$aff['slug'];
    $affTitle = (string)$aff['title'] . ' | ' . STORE_SITE_NAME . ' Store';
    $affDesc = trim((string)($aff['shortDescription'] ?? '')) !== ''
        ? (string)$aff['shortDescription']
        : 'Explore specifications and verified merchant offers for ' . (string)$aff['title'] . '.';
    $affImage = absStoreImage((string)($aff['mainImageUrl'] ?? ''));
    $affRobots = !empty($aff['showInStore']) ? 'index, follow, max-snippet:-1, max-image-preview:large' : 'noindex, follow';
    $affSchema = [
        '@context' => 'https://schema.org',
        '@type' => 'BreadcrumbList',
        'itemListElement' => [
            ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => STORE_SITE_URL],
            ['@type' => 'ListItem', 'position' => 2, 'name' => 'Store', 'item' => STORE_SITE_URL . '/store'],
            ['@type' => 'ListItem', 'position' => 3, 'name' => (string)$aff['title'], 'item' => $affCanonical],
        ],
    ];
    $seoHeadBlock = "  <title>" . ssrEscape($affTitle) . "</title>\n"
        . "  <meta name=\"description\" content=\"" . ssrEscape($affDesc) . "\" />\n"
        . "  <meta name=\"robots\" content=\"" . ssrEscape($affRobots) . "\" />\n"
        . "  <link rel=\"canonical\" href=\"" . ssrEscape($affCanonical) . "\" />\n"
        . "  <meta property=\"og:type\" content=\"product\" />\n"
        . "  <meta property=\"og:site_name\" content=\"" . STORE_SITE_NAME . "\" />\n"
        . "  <meta property=\"og:title\" content=\"" . ssrEscape($affTitle) . "\" />\n"
        . "  <meta property=\"og:description\" content=\"" . ssrEscape($affDesc) . "\" />\n"
        . "  <meta property=\"og:url\" content=\"" . ssrEscape($affCanonical) . "\" />\n"
        . "  <meta property=\"og:image\" content=\"" . ssrEscape($affImage) . "\" />\n"
        . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
        . "  <meta name=\"twitter:title\" content=\"" . ssrEscape($affTitle) . "\" />\n"
        . "  <meta name=\"twitter:description\" content=\"" . ssrEscape($affDesc) . "\" />\n"
        . "  <meta name=\"twitter:image\" content=\"" . ssrEscape($affImage) . "\" />\n"
        . "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
        . (json_encode([$affSchema], $jsonFlags) ?: '[]')
        . "\n  </script>";

    $affImgBlock = !empty($aff['mainImageUrl'])
        ? '<div class="rounded-2xl overflow-hidden border border-stone-200 bg-white max-w-2xl"><img src="' . ssrEscape($affImage) . '" alt="' . ssrEscape((string)$aff['title']) . '" class="w-full aspect-16/9 object-cover" /></div>'
        : '';

    $affBody = '<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">'
        . '<nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500 flex items-center gap-2">'
        . '<a href="/" class="hover:text-blue-900">Home</a><span>/</span>'
        . '<a href="/store" class="hover:text-blue-900">Digital Store</a><span>/</span>'
        . '<span class="text-stone-900">' . ssrEscape((string)$aff['title']) . '</span>'
        . '</nav>'
        . '<article class="bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 space-y-5">'
        . '<div class="text-xs font-mono uppercase tracking-wider text-blue-900">Partner Recommendation</div>'
        . '<h1 class="font-serif text-3xl sm:text-4xl font-bold text-stone-900">' . ssrEscape((string)$aff['title']) . '</h1>'
        . '<p class="text-base text-stone-600 leading-relaxed">' . ssrEscape($affDesc) . '</p>'
        . $affImgBlock
        . '</article>'
        . '</div>';

    $outHtml = renderStoreTemplate($templateHtml, $seoHeadBlock, buildStoreShellHtml($hubs, $affBody), [], $hubs);
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=180, must-revalidate');
    if (empty($aff['showInStore'])) {
        header('X-Robots-Tag: noindex, follow');
    }
    echo $outHtml;
    exit;
}

$products = fetchAllPublishedProducts($cfg);

if ($requestedSlug !== '') {
    $target = null;
    foreach ($products as $p) {
        if (strtolower((string)$p['slug']) === $requestedSlug) {
            $target = $p;
            break;
        }
    }
    if ($target === null) {
        sendStore404AndExit();
    }

    $title = trim((string)($target['metaTitle'] ?? '')) !== ''
        ? (string)$target['metaTitle']
        : (string)$target['title'];
    $fullTitle = $title . ' | ' . STORE_SITE_NAME;
    $desc = trim((string)($target['metaDescription'] ?? '')) !== ''
        ? (string)$target['metaDescription']
        : (string)($target['shortDescription'] ?? '');
    $canonical = STORE_SITE_URL . '/store/' . (string)$target['slug'];
    $image = absStoreImage((string)($target['coverImage'] ?? ''));

    $effectivePrice = ($target['accessType'] ?? 'paid') === 'free'
        ? 0.0
        : (isset($target['salePrice']) && is_numeric($target['salePrice']) ? (float)$target['salePrice'] : (float)($target['price'] ?? 0));
    $isFreeProduct = (($target['accessType'] ?? 'paid') === 'free') || $effectivePrice <= 0;
    $currency = (string)($target['currency'] ?? 'USD');

    $productSchema = [
        '@context' => 'https://schema.org',
        '@type' => 'Product',
        'name' => (string)$target['title'],
        'description' => $desc,
        'image' => [$image],
        'category' => (string)($target['category'] ?? 'Digital Product'),
        'url' => $canonical,
        'brand' => ['@type' => 'Brand', 'name' => STORE_SITE_NAME],
        'offers' => [
            '@type' => 'Offer',
            'url' => $canonical,
            'priceCurrency' => $currency,
            'price' => number_format($effectivePrice, 2, '.', ''),
            'availability' => 'https://schema.org/InStock',
        ],
    ];
    if ($isFreeProduct) {
        $productSchema['isAccessibleForFree'] = true;
    }

    $schemas = [
        $productSchema,
        [
            '@context' => 'https://schema.org',
            '@type' => 'BreadcrumbList',
            'itemListElement' => [
                ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => STORE_SITE_URL],
                ['@type' => 'ListItem', 'position' => 2, 'name' => 'Digital Store', 'item' => STORE_SITE_URL . '/store'],
                ['@type' => 'ListItem', 'position' => 3, 'name' => (string)$target['title'], 'item' => $canonical],
            ],
        ],
    ];
    $seoHeadBlock = "  <title>" . ssrEscape($fullTitle) . "</title>\n"
        . "  <meta name=\"description\" content=\"" . ssrEscape($desc) . "\" />\n"
        . "  <meta name=\"robots\" content=\"index, follow, max-snippet:-1, max-image-preview:large\" />\n"
        . "  <link rel=\"canonical\" href=\"" . ssrEscape($canonical) . "\" />\n"
        . "  <meta property=\"og:type\" content=\"product\" />\n"
        . "  <meta property=\"og:site_name\" content=\"" . STORE_SITE_NAME . "\" />\n"
        . "  <meta property=\"og:title\" content=\"" . ssrEscape($fullTitle) . "\" />\n"
        . "  <meta property=\"og:description\" content=\"" . ssrEscape($desc) . "\" />\n"
        . "  <meta property=\"og:url\" content=\"" . ssrEscape($canonical) . "\" />\n"
        . "  <meta property=\"og:image\" content=\"" . ssrEscape($image) . "\" />\n"
        . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
        . "  <meta name=\"twitter:title\" content=\"" . ssrEscape($fullTitle) . "\" />\n"
        . "  <meta name=\"twitter:description\" content=\"" . ssrEscape($desc) . "\" />\n"
        . "  <meta name=\"twitter:image\" content=\"" . ssrEscape($image) . "\" />\n"
        . "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
        . (json_encode($schemas, $jsonFlags) ?: '[]')
        . "\n  </script>";

    $priceLabel = formatStorePriceLabel($target);
    $coverBlock = !empty($target['coverImage'])
        ? '<img src="' . ssrEscape($image) . '" alt="' . ssrEscape((string)$target['title']) . '" class="w-full max-w-2xl rounded-xl border border-stone-200 aspect-16/9 object-cover" />'
        : '';
    $fullDescBlock = !empty($target['fullDescription'])
        ? '<div class="prose-editorial max-w-none text-stone-700 leading-relaxed pt-4 border-t border-stone-100">' . nl2br(ssrEscape((string)$target['fullDescription'])) . '</div>'
        : '';

    $detailBody = '<div class="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">'
        . '<nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500 flex items-center gap-2">'
        . '<a href="/" class="hover:text-blue-900">Home</a><span>/</span>'
        . '<a href="/store" class="hover:text-blue-900">Digital Store</a><span>/</span>'
        . '<span class="text-stone-900">' . ssrEscape((string)$target['title']) . '</span>'
        . '</nav>'
        . '<article class="bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 space-y-5">'
        . '<div class="flex flex-wrap items-center justify-between gap-3">'
        . '<p class="text-xs font-mono uppercase tracking-wider text-blue-900">' . ssrEscape((string)($target['category'] ?? 'Editorial')) . ' · ' . ssrEscape((string)($target['productType'] ?? 'digital')) . '</p>'
        . '<span class="px-3 py-1 rounded-full text-xs font-semibold bg-stone-900 text-white">' . ssrEscape($priceLabel) . '</span>'
        . '</div>'
        . '<h1 class="font-serif text-3xl sm:text-4xl font-bold text-stone-900">' . ssrEscape((string)$target['title']) . '</h1>'
        . '<p class="text-base text-stone-600 leading-relaxed">' . ssrEscape((string)($target['shortDescription'] ?? '')) . '</p>'
        . $coverBlock
        . $fullDescBlock
        . '</article>'
        . '</div>';

    $outHtml = renderStoreTemplate($templateHtml, $seoHeadBlock, buildStoreShellHtml($hubs, $detailBody), $products, $hubs);
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=180, must-revalidate');
    echo $outHtml;
    exit;
}

// /store Catalog SSR
$storeAffiliates = fetchPublishedStoreAffiliateProducts($cfg);
$storeItemCount = count($products) + count($storeAffiliates);
$storeRobots = $storeItemCount > 0 ? 'index, follow, max-snippet:-1, max-image-preview:large' : 'noindex, follow';
$storeCanonical = STORE_SITE_URL . '/store';
$storeTitle = 'Digital Products & Resource Store | ' . STORE_SITE_NAME;
$storeDesc = 'Browse downloadable ebooks, PDF guides, spreadsheets, templates, worksheets, checklists, and research resource packs published by EIRVAN.';
$storeSchemas = [
    [
        '@context' => 'https://schema.org',
        '@type' => 'CollectionPage',
        'name' => 'EIRVAN Digital Store',
        'description' => $storeDesc,
        'url' => $storeCanonical,
        'isPartOf' => ['@id' => STORE_SITE_URL . '/#website'],
    ],
    [
        '@context' => 'https://schema.org',
        '@type' => 'BreadcrumbList',
        'itemListElement' => [
            ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => STORE_SITE_URL],
            ['@type' => 'ListItem', 'position' => 2, 'name' => 'Digital Store', 'item' => $storeCanonical],
        ],
    ],
];

$seoHeadBlock = "  <title>" . ssrEscape($storeTitle) . "</title>\n"
    . "  <meta name=\"description\" content=\"" . ssrEscape($storeDesc) . "\" />\n"
    . "  <meta name=\"robots\" content=\"" . ssrEscape($storeRobots) . "\" />\n"
    . "  <link rel=\"canonical\" href=\"" . ssrEscape($storeCanonical) . "\" />\n"
    . "  <meta property=\"og:type\" content=\"website\" />\n"
    . "  <meta property=\"og:site_name\" content=\"" . STORE_SITE_NAME . "\" />\n"
    . "  <meta property=\"og:title\" content=\"" . ssrEscape($storeTitle) . "\" />\n"
    . "  <meta property=\"og:description\" content=\"" . ssrEscape($storeDesc) . "\" />\n"
    . "  <meta property=\"og:url\" content=\"" . ssrEscape($storeCanonical) . "\" />\n"
    . "  <meta property=\"og:image\" content=\"" . ssrEscape(STORE_DEFAULT_IMAGE) . "\" />\n"
    . "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n"
    . "  <meta name=\"twitter:title\" content=\"" . ssrEscape($storeTitle) . "\" />\n"
    . "  <meta name=\"twitter:description\" content=\"" . ssrEscape($storeDesc) . "\" />\n"
    . "  <meta name=\"twitter:image\" content=\"" . ssrEscape(STORE_DEFAULT_IMAGE) . "\" />\n"
    . "  <script id=\"dynamic-article-schema\" type=\"application/ld+json\">\n"
    . (json_encode($storeSchemas, $jsonFlags) ?: '[]')
    . "\n  </script>";

$catalogHtml = '';
if (empty($products) && empty($storeAffiliates)) {
    $catalogHtml = '<div class="rounded-2xl border border-stone-200 bg-white p-12 text-center space-y-4">'
        . '<h2 class="font-serif text-xl font-bold text-stone-900">Digital Store Catalog Is Preparing First Releases</h2>'
        . '<p class="text-sm text-stone-600 max-w-md mx-auto">New downloadable guides, templates, and research resource packs will appear here as they are published by our editorial team.</p>'
        . '<div class="flex flex-wrap justify-center gap-4 text-xs font-semibold pt-2">'
        . '<a href="/" class="text-blue-900 underline">Browse Editorial Archive</a>'
        . '<a href="/tools" class="text-blue-900 underline">Explore Interactive Tools</a>'
        . '</div></div>';
} else {
    $cards = [];
    foreach ($products as $p) {
        $pHref = '/store/' . rawurlencode((string)$p['slug']);
        $pPrice = formatStorePriceLabel($p);
        $pImg = !empty($p['coverImage'])
            ? '<a href="' . ssrEscape($pHref) . '"><img src="' . ssrEscape(absStoreImage((string)$p['coverImage'])) . '" alt="' . ssrEscape((string)$p['title']) . '" class="w-full aspect-16/9 object-cover" loading="lazy" /></a>'
            : '';
        $cards[] = '<article class="rounded-2xl border border-stone-200 bg-white overflow-hidden flex flex-col">'
            . $pImg
            . '<div class="p-5 flex-1 flex flex-col justify-between space-y-3">'
            . '<div class="space-y-2">'
            . '<div class="text-[11px] font-mono uppercase tracking-wider text-stone-500">' . ssrEscape((string)($p['category'] ?? 'Digital Resource')) . '</div>'
            . '<h2 class="font-serif text-lg font-bold text-stone-900"><a href="' . ssrEscape($pHref) . '" class="hover:text-blue-900">' . ssrEscape((string)$p['title']) . '</a></h2>'
            . '<p class="text-sm text-stone-600">' . ssrEscape((string)($p['shortDescription'] ?? '')) . '</p>'
            . '</div>'
            . '<div class="pt-3 border-t border-stone-100 flex items-center justify-between text-xs font-semibold">'
            . '<span class="text-stone-900">' . ssrEscape($pPrice) . '</span>'
            . '<a href="' . ssrEscape($pHref) . '" class="text-blue-900 hover:underline">View Resource &rarr;</a>'
            . '</div></div></article>';
    }
    foreach ($storeAffiliates as $affItem) {
        $aHref = '/store/affiliate/' . rawurlencode((string)$affItem['slug']);
        $cards[] = '<article class="rounded-2xl border border-stone-200 bg-white overflow-hidden flex flex-col p-5 space-y-2">'
            . '<div class="text-[11px] font-mono uppercase tracking-wider text-blue-900">Partner Recommendation</div>'
            . '<h2 class="font-serif text-lg font-bold text-stone-900"><a href="' . ssrEscape($aHref) . '" class="hover:text-blue-900">' . ssrEscape((string)$affItem['title']) . '</a></h2>'
            . '<p class="text-sm text-stone-600">' . ssrEscape((string)($affItem['shortDescription'] ?? '')) . '</p>'
            . '</article>';
    }
    $catalogHtml = '<section aria-label="Digital Store Catalog" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">' . implode("\n", $cards) . '</section>';
}

$storeMainHtml = '<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">'
    . '<header class="border-b border-stone-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">'
    . '<div class="space-y-3 max-w-3xl">'
    . '<div class="text-xs font-mono uppercase tracking-widest text-stone-500">Ebooks · Templates · Spreadsheets · Toolkits</div>'
    . '<h1 class="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">EIRVAN Digital Store &amp; Resources</h1>'
    . '<p class="text-sm sm:text-base text-stone-600 leading-relaxed">Field manuals, structured worksheets, calculators, and reference packs built by the EIRVAN editorial team.</p>'
    . '</div>'
    . '<div class="flex flex-wrap items-center gap-3 text-xs font-medium text-stone-600">'
    . '<span class="px-3 py-1.5 rounded-full bg-white border border-stone-200">' . count($products) . ' Published Resource' . (count($products) === 1 ? '' : 's') . '</span>'
    . '</div></header>'
    . $catalogHtml
    . '<section class="rounded-2xl border border-stone-200 bg-white p-6 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs text-stone-600">'
    . '<div><div class="font-semibold text-stone-900 mb-1">Server-Verified Delivery</div><p>Paid digital files remain protected in restricted server storage until order confirmation is verified.</p></div>'
    . '<div><div class="font-semibold text-stone-900 mb-1">Instant Direct Downloads</div><p>Free editorial checklists and starter templates download directly with explicit file sizes and formats.</p></div>'
    . '<div><div class="font-semibold text-stone-900 mb-1">Editorial Standards</div><p>Every publication is authored cleanly in-house without hidden tracking or third-party ad injectors.</p></div>'
    . '</section>'
    . '</div>';

$outHtml = renderStoreTemplate($templateHtml, $seoHeadBlock, buildStoreShellHtml($hubs, $storeMainHtml), $products, $hubs);
http_response_code(200);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: public, max-age=180, must-revalidate');
if ($storeItemCount === 0) {
    header('X-Robots-Tag: noindex, follow');
}
echo $outHtml;
