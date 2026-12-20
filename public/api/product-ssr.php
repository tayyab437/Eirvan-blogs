<?php
declare(strict_types=1);

/**
 * EIRVAN Digital Store & Product Detail SSR Endpoint (IONOS Apache + PHP)
 *
 * Serves HTTP 200 + complete SEO metadata + JSON-LD + hydrated JSON state
 * for /store and published /store/:slug pages directly from Firestore REST.
 * Draft/missing slugs strictly return HTTP 404 (404.html, noindex).
 */

require_once __DIR__ . '/lib/firebase-auth.php';
require_once __DIR__ . '/lib/product-security.php';

const STORE_SITE_URL = 'https://eirvan.com';
const STORE_SITE_NAME = 'EIRVAN';
const STORE_DEFAULT_IMAGE = STORE_SITE_URL . '/images/editorial/about-library-1200.jpg';

function ssrEscape(string $val): string
{
    return htmlspecialchars($val, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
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
        // Strip any unexpected storage keys defensively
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

function extractBuiltBundleTags(): string
{
    foreach ([__DIR__ . '/../store/index.html', __DIR__ . '/../index.html'] as $htmlFile) {
        if (is_file($htmlFile)) {
            $raw = (string)@file_get_contents($htmlFile);
            if ($raw !== '' && preg_match_all('/<(?:script[^>]+src="\/assets\/[^"]+"[^>]*><\/script>|link[^>]+href="\/assets\/[^"]+"[^>]*>)/i', $raw, $m)) {
                return implode("\n  ", $m[0]);
            }
        }
    }
    return '';
}

function absStoreImage(string $url): string
{
    $t = trim($url);
    if ($t === '') {
        return STORE_DEFAULT_IMAGE;
    }
    if (strpos($t, 'http://') === 0 || strpos($t, 'https://') === 0) {
        return $t;
    }
    return STORE_SITE_URL . (strpos($t, '/') === 0 ? $t : '/' . $t);
}

$cfg = eirvanLoadFirebasePublicConfig();
if ($cfg === null) {
    sendStore404AndExit();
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

function countPublishedStoreAffiliateProducts(array $cfg): int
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
        return 0;
    }
    $resp = eirvanHttpRequest('POST', $url, ['Content-Type: application/json'], $payload, 5);
    if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
        return 0;
    }
    $rows = json_decode($resp['body'], true);
    if (!is_array($rows)) {
        return 0;
    }
    $count = 0;
    foreach ($rows as $row) {
        if (!empty($row['document']['fields'])) {
            $count++;
        }
    }
    return $count;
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

$bundleTags = extractBuiltBundleTags();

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
    $affSchemas = [
        [
            '@context' => 'https://schema.org',
            '@type' => 'BreadcrumbList',
            'itemListElement' => [
                ['@type' => 'ListItem', 'position' => 1, 'name' => 'Home', 'item' => STORE_SITE_URL],
                ['@type' => 'ListItem', 'position' => 2, 'name' => 'Store', 'item' => STORE_SITE_URL . '/store'],
                ['@type' => 'ListItem', 'position' => 3, 'name' => (string)$aff['title'], 'item' => $affCanonical],
            ],
        ],
    ];
    $affSchemaJson = json_encode($affSchemas, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?: '[]';

    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=180, must-revalidate');
    if (empty($aff['showInStore'])) {
        header('X-Robots-Tag: noindex, follow');
    }
    ?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= ssrEscape($affTitle) ?></title>
  <meta name="description" content="<?= ssrEscape($affDesc) ?>" />
  <meta name="robots" content="<?= ssrEscape($affRobots) ?>" />
  <link rel="canonical" href="<?= ssrEscape($affCanonical) ?>" />
  <meta property="og:type" content="product" />
  <meta property="og:title" content="<?= ssrEscape($affTitle) ?>" />
  <meta property="og:description" content="<?= ssrEscape($affDesc) ?>" />
  <meta property="og:url" content="<?= ssrEscape($affCanonical) ?>" />
  <meta property="og:image" content="<?= ssrEscape($affImage) ?>" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="<?= ssrEscape($affTitle) ?>" />
  <meta name="twitter:description" content="<?= ssrEscape($affDesc) ?>" />
  <meta name="twitter:image" content="<?= ssrEscape($affImage) ?>" />
  <script id="dynamic-article-schema" type="application/ld+json"><?= $affSchemaJson ?></script>
  <?= $bundleTags ?>
</head>
<body class="bg-[#FAF9F6] text-stone-900">
  <div id="root">
    <main class="max-w-5xl mx-auto px-4 py-12">
      <nav aria-label="Breadcrumb" class="text-xs text-stone-500 mb-4">
        <a href="/">Home</a> / <a href="/store">Digital Store</a> / <span><?= ssrEscape((string)$aff['title']) ?></span>
      </nav>
      <article class="space-y-4">
        <h1 class="font-serif text-3xl sm:text-4xl font-bold text-stone-900"><?= ssrEscape((string)$aff['title']) ?></h1>
        <p class="text-base text-stone-700"><?= ssrEscape($affDesc) ?></p>
      </article>
    </main>
  </div>
</body>
</html>
    <?php
    exit;
}

$products = fetchAllPublishedProducts($cfg);
$hydratedJson = json_encode($products, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?: '[]';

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
    $schemaJson = json_encode($schemas, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?: '[]';

    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: public, max-age=180, must-revalidate');
    ?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= ssrEscape($fullTitle) ?></title>
  <meta name="description" content="<?= ssrEscape($desc) ?>" />
  <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />
  <link rel="canonical" href="<?= ssrEscape($canonical) ?>" />
  <meta property="og:type" content="product" />
  <meta property="og:title" content="<?= ssrEscape($fullTitle) ?>" />
  <meta property="og:description" content="<?= ssrEscape($desc) ?>" />
  <meta property="og:url" content="<?= ssrEscape($canonical) ?>" />
  <meta property="og:image" content="<?= ssrEscape($image) ?>" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="<?= ssrEscape($fullTitle) ?>" />
  <meta name="twitter:description" content="<?= ssrEscape($desc) ?>" />
  <meta name="twitter:image" content="<?= ssrEscape($image) ?>" />
  <script id="dynamic-article-schema" type="application/ld+json"><?= $schemaJson ?></script>
  <script id="__EIRVAN_PUBLIC_PRODUCTS__" type="application/json"><?= $hydratedJson ?></script>
  <?= $bundleTags ?>
</head>
<body class="bg-[#FAF9F6] text-stone-900">
  <div id="root">
    <main class="max-w-5xl mx-auto px-4 py-12">
      <nav aria-label="Breadcrumb" class="text-xs text-stone-500 mb-4">
        <a href="/">Home</a> / <a href="/store">Digital Store</a> / <span><?= ssrEscape((string)$target['title']) ?></span>
      </nav>
      <article class="space-y-4">
        <p class="text-xs font-mono uppercase tracking-wider text-blue-900"><?= ssrEscape((string)($target['category'] ?? '')) ?> · <?= ssrEscape((string)($target['productType'] ?? 'digital')) ?></p>
        <h1 class="font-serif text-3xl sm:text-4xl font-bold text-stone-900"><?= ssrEscape((string)$target['title']) ?></h1>
        <p class="text-base text-stone-700"><?= ssrEscape((string)($target['shortDescription'] ?? '')) ?></p>
        <?php if (!empty($target['coverImage'])): ?>
          <img src="<?= ssrEscape($image) ?>" alt="<?= ssrEscape((string)$target['title']) ?>" class="w-full max-w-2xl rounded-xl border border-stone-200" />
        <?php endif; ?>
        <?php if (!empty($target['fullDescription'])): ?>
          <div class="prose prose-stone max-w-none mt-6"><?= nl2br(ssrEscape((string)$target['fullDescription'])) ?></div>
        <?php endif; ?>
      </article>
    </main>
  </div>
</body>
</html>
    <?php
    exit;
}

// /store Catalog SSR
$storeAffiliateCount = countPublishedStoreAffiliateProducts($cfg);
$storeItemCount = count($products) + $storeAffiliateCount;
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
$storeSchemaJson = json_encode($storeSchemas, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?: '[]';

http_response_code(200);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: public, max-age=180, must-revalidate');
if ($storeItemCount === 0) {
    header('X-Robots-Tag: noindex, follow');
}
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= ssrEscape($storeTitle) ?></title>
  <meta name="description" content="<?= ssrEscape($storeDesc) ?>" />
  <meta name="robots" content="<?= ssrEscape($storeRobots) ?>" />
  <link rel="canonical" href="<?= ssrEscape($storeCanonical) ?>" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="<?= ssrEscape($storeTitle) ?>" />
  <meta property="og:description" content="<?= ssrEscape($storeDesc) ?>" />
  <meta property="og:url" content="<?= ssrEscape($storeCanonical) ?>" />
  <meta property="og:image" content="<?= ssrEscape(STORE_DEFAULT_IMAGE) ?>" />
  <script id="dynamic-article-schema" type="application/ld+json"><?= $storeSchemaJson ?></script>
  <script id="__EIRVAN_PUBLIC_PRODUCTS__" type="application/json"><?= $hydratedJson ?></script>
  <?= $bundleTags ?>
</head>
<body class="bg-[#FAF9F6] text-stone-900">
  <div id="root">
    <main class="max-w-7xl mx-auto px-4 py-12">
      <h1 class="font-serif text-3xl sm:text-4xl font-bold text-stone-900 mb-3">EIRVAN Digital Store</h1>
      <p class="text-stone-600 mb-8"><?= ssrEscape($storeDesc) ?></p>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <?php foreach ($products as $p): ?>
          <article class="border border-stone-200 rounded-xl bg-white p-5 space-y-2">
            <h2 class="font-serif text-lg font-bold"><a href="/store/<?= ssrEscape((string)$p['slug']) ?>"><?= ssrEscape((string)$p['title']) ?></a></h2>
            <p class="text-sm text-stone-600"><?= ssrEscape((string)($p['shortDescription'] ?? '')) ?></p>
          </article>
        <?php endforeach; ?>
      </div>
    </main>
  </div>
</body>
</html>
