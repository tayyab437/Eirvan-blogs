<?php
declare(strict_types=1);

/**
 * EIRVAN Dynamic Category Hub & Taxonomy Helpers (PHP 8.x)
 *
 * Fetches dynamic category documents from Firestore /categories with legacy alias resolution
 * and deterministic fallback to baseline defaults only when Firestore is unavailable or empty.
 */

require_once __DIR__ . '/firebase-auth.php';

function eirvanDefaultCategoryHubs(): array
{
    return [
        [
            'id' => 'cat-tech',
            'slug' => 'technology',
            'name' => 'Technology',
            'shortLabel' => 'Technology',
            'order' => 0,
            'kicker' => 'Web Infrastructure · Software · Computing',
            'headline' => 'Practical Software, Hosting & Systems Guides',
            'description' => 'Evidence-based comparisons, web hosting evaluations, cloud infrastructure explainers, and practical software selection frameworks.',
            'metaTitle' => 'Technology Guides: Hosting, Cloud Infrastructure & Software',
            'metaDescription' => 'Practical technology guides on choosing web hosting, evaluating cloud and server architecture, security trade-offs, and software infrastructure.',
            'pillarTopic' => 'Practical Web Infrastructure & Computing Systems',
            'clusters' => ['Web Hosting & Cloud', 'Performance & Security', 'Applied AI & Software'],
            'faqs' => [
                [
                    'question' => 'What does the EIRVAN Technology desk publish?',
                    'answer' => 'We publish practical buying frameworks, infrastructure comparisons, performance evaluations, and technical explainers focused on reliability, cost, and real-world trade-offs.',
                ],
                [
                    'question' => 'How are software and hosting claims verified?',
                    'answer' => 'Guides cross-reference published provider documentation, SLA terms, independent performance standards, and transparent cost modeling.',
                ],
            ],
        ],
        [
            'id' => 'cat-business',
            'slug' => 'business',
            'name' => 'Business',
            'shortLabel' => 'Business',
            'order' => 1,
            'kicker' => 'Operations · Digital Strategy · Economics',
            'headline' => 'Practical Operations, Strategy & Market Explainers',
            'description' => 'Analytical explainers and decision guides covering digital business operations, SaaS unit economics, online payments, and financial literacy.',
            'metaTitle' => 'Business Guides, Strategy Frameworks & Market Explainers',
            'metaDescription' => 'Practical guides and analytical explainers on digital business models, pricing strategy, operations, and financial infrastructure.',
            'pillarTopic' => 'Business Operations & Digital Economics',
            'clusters' => ['Digital Strategy', 'Operations & Pricing', 'Market Infrastructure'],
            'faqs' => [
                [
                    'question' => 'Does EIRVAN Business publish individualized investment advice?',
                    'answer' => 'No. Business and economics guides are informational and analytical only and do not constitute licensed financial or legal advice.',
                ],
                [
                    'question' => 'What topics are prioritized in Business coverage?',
                    'answer' => 'Decision frameworks, total cost of ownership analyses, merchant infrastructure, and evidence-backed operational explainers.',
                ],
            ],
        ],
        [
            'id' => 'cat-lifestyle',
            'slug' => 'lifestyle',
            'name' => 'Lifestyle',
            'shortLabel' => 'Lifestyle',
            'order' => 2,
            'kicker' => 'Wellbeing · Daily Habits · Evidence',
            'headline' => 'Mindfulness, Daily Habits & Evidence-Based Wellbeing',
            'description' => 'Practical, research-informed explainers on mindfulness, spirituality, sleep habits, mental wellbeing, and intentional daily routines grounded in cited studies.',
            'metaTitle' => 'Lifestyle Guides: Mindfulness, Wellbeing & Daily Habits',
            'metaDescription' => 'Evidence-informed lifestyle guides examining mindfulness practices, mental wellbeing research, sustainable habits, and practical daily routines.',
            'pillarTopic' => 'Evidence-Informed Wellbeing & Intentional Living',
            'clusters' => ['Mindfulness & Reflection', 'Wellbeing Research', 'Daily Routines'],
            'faqs' => [
                [
                    'question' => 'How does EIRVAN approach health and wellbeing topics?',
                    'answer' => 'We summarize peer-reviewed public health, psychology, and clinical findings clearly, note limitations, and direct readers to qualified professionals for medical questions.',
                ],
                [
                    'question' => 'Are Lifestyle articles medical advice?',
                    'answer' => 'No. Educational wellbeing guides summarize general evidence and never substitute for professional medical or psychological care.',
                ],
            ],
        ],
        [
            'id' => 'cat-education',
            'slug' => 'education',
            'name' => 'Education',
            'shortLabel' => 'Education',
            'order' => 3,
            'kicker' => 'Exams · Accreditation · Study Tools',
            'headline' => 'Exam Scoring Tools, Study Guides & Online Learning',
            'description' => 'Practical guides, official score calculators, accreditation checklists, and funding pathways for IELTS test-takers and online learners.',
            'metaTitle' => 'Education Guides, IELTS Calculators & Accredited Online Learning',
            'metaDescription' => 'Practical education guides and interactive tools covering IELTS band score calculation, UK online course accreditation, funding options, and study planning.',
            'pillarTopic' => 'Exam Tools, Accredited Learning & Study Systems',
            'clusters' => ['IELTS Scoring & Prep', 'UK Online Courses', 'Study Planning'],
            'faqs' => [
                [
                    'question' => 'What tools and guides are in EIRVAN Education?',
                    'answer' => 'Official-style score estimation tools, country requirement breakdowns, course accreditation checklists, and structured study guides.',
                ],
                [
                    'question' => 'How are exam requirements and course rules checked?',
                    'answer' => 'Education dispatches reference official testing body rubrics, government accreditation registries, and published institutional admissions pages.',
                ],
            ],
        ],
        [
            'id' => 'cat-news',
            'slug' => 'news',
            'name' => 'News',
            'shortLabel' => 'News',
            'order' => 4,
            'kicker' => 'Policy · Platforms · Industry Updates',
            'headline' => 'Technology, Education & Standards Updates',
            'description' => 'Timely analytical briefings on technology platform changes, testing and accreditation policy updates, regulatory developments, and digital standards.',
            'metaTitle' => 'News Briefings: Technology, Education Policy & Digital Standards',
            'metaDescription' => 'Clear analytical reporting on technology platform shifts, education standards, regulatory developments, and primary institutional announcements.',
            'pillarTopic' => 'Platform Policy, Standards & Regulatory Updates',
            'clusters' => ['Tech & Platform Shifts', 'Education & Policy', 'Industry Standards'],
            'faqs' => [
                [
                    'question' => 'How is News structured on EIRVAN?',
                    'answer' => 'News briefings focus on verifiable institutional announcements, policy shifts, and primary documents rather than speculative rumor.',
                ],
                [
                    'question' => 'How are factual updates or corrections handled?',
                    'answer' => 'Updates are dated transparently inside the article and governed by our published Corrections Policy.',
                ],
            ],
        ],
    ];
}

function eirvanLegacyCategoryAliases(): array
{
    return [
        'technology & ai' => 'Technology',
        'technology-ai' => 'Technology',
        'technology' => 'Technology',
        'tech' => 'Technology',
        'global markets & finance' => 'Business',
        'global-markets-finance' => 'Business',
        'business' => 'Business',
        'finance' => 'Business',
        'markets' => 'Business',
        'biotech & longevity' => 'Lifestyle',
        'biotech-longevity' => 'Lifestyle',
        'lifestyle' => 'Lifestyle',
        'health' => 'Lifestyle',
        'productivity & mindset' => 'Education',
        'productivity-mindset' => 'Education',
        'future of work' => 'Education',
        'future-of-work' => 'Education',
        'education' => 'Education',
        'news' => 'News',
    ];
}

function eirvanSlugifyCategory(string $input): string
{
    $slug = strtolower(trim($input));
    $slug = (string)preg_replace('/[^a-z0-9]+/', '-', $slug);
    $slug = trim($slug, '-');
    return substr($slug, 0, 100);
}

function eirvanDecodeCategoryFsVal($val)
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
            $out[] = eirvanDecodeCategoryFsVal($item);
        }
        return $out;
    }
    if (array_key_exists('mapValue', $val)) {
        $out = [];
        foreach (($val['mapValue']['fields'] ?? []) as $k => $v) {
            $out[(string)$k] = eirvanDecodeCategoryFsVal($v);
        }
        return $out;
    }
    return null;
}

function eirvanSanitizeCategoryHub(array $raw, int $fallbackOrder = 0): ?array
{
    $name = isset($raw['name']) && is_string($raw['name']) ? substr(trim($raw['name']), 0, 100) : '';
    $slugSource = isset($raw['slug']) && is_string($raw['slug']) && trim($raw['slug']) !== '' ? $raw['slug'] : $name;
    $slug = eirvanSlugifyCategory($slugSource);
    if ($name === '' || $slug === '') {
        return null;
    }

    $rawId = isset($raw['id']) && is_string($raw['id']) ? trim((string)preg_replace('/[^a-zA-Z0-9_-]/', '-', $raw['id'])) : '';
    $id = substr($rawId !== '' ? $rawId : 'cat-' . $slug, 0, 128);
    $shortLabel = substr(
        isset($raw['shortLabel']) && is_string($raw['shortLabel']) && trim($raw['shortLabel']) !== ''
            ? trim($raw['shortLabel'])
            : $name,
        0,
        60
    );
    $headline = substr(
        isset($raw['headline']) && is_string($raw['headline']) && trim($raw['headline']) !== ''
            ? trim($raw['headline'])
            : ($name . ' Briefings & Research'),
        0,
        300
    );
    $kicker = substr(
        isset($raw['kicker']) && is_string($raw['kicker']) && trim($raw['kicker']) !== ''
            ? trim($raw['kicker'])
            : ($name . ' Desk'),
        0,
        200
    );
    $description = substr(
        isset($raw['description']) && is_string($raw['description']) && trim($raw['description']) !== ''
            ? trim($raw['description'])
            : ('Editorial dispatches and primary-sourced analysis in ' . $name . '.'),
        0,
        1000
    );
    $metaTitle = substr(
        isset($raw['metaTitle']) && is_string($raw['metaTitle']) && trim($raw['metaTitle']) !== ''
            ? trim($raw['metaTitle'])
            : ($name . ': ' . $headline),
        0,
        300
    );
    $metaDescription = substr(
        isset($raw['metaDescription']) && is_string($raw['metaDescription']) && trim($raw['metaDescription']) !== ''
            ? trim($raw['metaDescription'])
            : $description,
        0,
        1000
    );
    $pillarTopic = substr(
        isset($raw['pillarTopic']) && is_string($raw['pillarTopic']) && trim($raw['pillarTopic']) !== ''
            ? trim($raw['pillarTopic'])
            : $name,
        0,
        200
    );

    $clusters = [];
    $seenCl = [];
    if (!empty($raw['clusters']) && is_array($raw['clusters'])) {
        foreach ($raw['clusters'] as $cl) {
            if (!is_string($cl)) {
                continue;
            }
            $cleanCl = substr(trim($cl), 0, 100);
            if ($cleanCl !== '' && !isset($seenCl[strtolower($cleanCl)])) {
                $seenCl[strtolower($cleanCl)] = true;
                $clusters[] = $cleanCl;
            }
            if (count($clusters) >= 30) {
                break;
            }
        }
    }
    if (empty($clusters)) {
        $clusters = ['General Coverage'];
    }

    $faqs = [];
    if (!empty($raw['faqs']) && is_array($raw['faqs'])) {
        foreach ($raw['faqs'] as $f) {
            if (!is_array($f) || empty($f['question']) || empty($f['answer'])) {
                continue;
            }
            $q = substr(trim((string)$f['question']), 0, 300);
            $a = substr(trim((string)$f['answer']), 0, 1500);
            if ($q !== '' && $a !== '') {
                $faqs[] = ['question' => $q, 'answer' => $a];
            }
            if (count($faqs) >= 20) {
                break;
            }
        }
    }

    $orderNum = isset($raw['order']) && is_numeric($raw['order']) && (int)$raw['order'] >= 0 && (int)$raw['order'] <= 1000
        ? (int)$raw['order']
        : $fallbackOrder;

    $out = [
        'id' => $id,
        'slug' => $slug,
        'name' => $name,
        'shortLabel' => $shortLabel,
        'kicker' => $kicker,
        'headline' => $headline,
        'description' => $description,
        'metaTitle' => $metaTitle,
        'metaDescription' => $metaDescription,
        'pillarTopic' => $pillarTopic,
        'clusters' => $clusters,
        'faqs' => $faqs,
        'order' => $orderNum,
    ];
    if (!empty($raw['updatedAt']) && is_string($raw['updatedAt'])) {
        $out['updatedAt'] = substr(trim($raw['updatedAt']), 0, 64);
    }
    return $out;
}

function eirvanFetchFirestoreCategories(array $cfg): array
{
    $baseListUrl = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/categories?key=%s&pageSize=100',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );

    $docs = [];
    $pageToken = '';
    $listFailed = false;
    do {
        $url = $pageToken !== '' ? ($baseListUrl . '&pageToken=' . rawurlencode($pageToken)) : $baseListUrl;
        $resp = eirvanHttpRequest('GET', $url, ['Accept: application/json'], null, 4);
        if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
            $listFailed = true;
            break;
        }
        $decoded = json_decode($resp['body'], true);
        if (!is_array($decoded)) {
            $listFailed = true;
            break;
        }
        if (!empty($decoded['documents']) && is_array($decoded['documents'])) {
            foreach ($decoded['documents'] as $d) {
                if (is_array($d)) {
                    $docs[] = $d;
                }
            }
        }
        $pageToken = isset($decoded['nextPageToken']) && is_string($decoded['nextPageToken'])
            ? $decoded['nextPageToken']
            : '';
    } while ($pageToken !== '');

    if ($listFailed && empty($docs)) {
        $runQueryUrl = sprintf(
            'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents:runQuery?key=%s',
            rawurlencode($cfg['projectId']),
            rawurlencode($cfg['firestoreDatabaseId']),
            rawurlencode($cfg['apiKey'])
        );
        $payload = json_encode([
            'structuredQuery' => [
                'from' => [['collectionId' => 'categories']],
                'limit' => 200,
            ],
        ], JSON_UNESCAPED_SLASHES);
        if ($payload !== false) {
            $rq = eirvanHttpRequest('POST', $runQueryUrl, ['Content-Type: application/json'], $payload, 4);
            if ($rq['status'] >= 200 && $rq['status'] < 300 && $rq['body'] !== '') {
                $rows = json_decode($rq['body'], true);
                if (is_array($rows)) {
                    foreach ($rows as $row) {
                        if (!empty($row['document']) && is_array($row['document'])) {
                            $docs[] = $row['document'];
                        }
                    }
                }
            }
        }
    }

    $hubs = [];
    $seenIds = [];
    $seenSlugs = [];
    foreach ($docs as $idx => $doc) {
        if (empty($doc['fields']) || !is_array($doc['fields'])) {
            continue;
        }
        $raw = [];
        foreach ($doc['fields'] as $k => $v) {
            $raw[(string)$k] = eirvanDecodeCategoryFsVal($v);
        }
        if (empty($raw['id']) && !empty($doc['name']) && is_string($doc['name'])) {
            $parts = explode('/', $doc['name']);
            $raw['id'] = (string)end($parts);
        }
        $clean = eirvanSanitizeCategoryHub($raw, (int)$idx);
        if ($clean !== null && !isset($seenIds[$clean['id']]) && !isset($seenSlugs[$clean['slug']])) {
            $seenIds[$clean['id']] = true;
            $seenSlugs[$clean['slug']] = true;
            $hubs[] = $clean;
        }
    }

    if (empty($hubs)) {
        return eirvanDefaultCategoryHubs();
    }

    usort($hubs, static function (array $a, array $b): int {
        $oa = (int)($a['order'] ?? 999);
        $ob = (int)($b['order'] ?? 999);
        if ($oa !== $ob) {
            return $oa <=> $ob;
        }
        return strcmp((string)$a['name'], (string)$b['name']);
    });

    return $hubs;
}

function eirvanFindCategoryHubBySlug(array $hubs, string $slug): ?array
{
    $clean = strtolower(trim($slug));
    if ($clean === '') {
        return null;
    }

    foreach ($hubs as $hub) {
        if (strcasecmp((string)$hub['slug'], $clean) === 0 || strcasecmp((string)$hub['name'], $clean) === 0) {
            return [
                'hub' => $hub,
                'isLegacyAlias' => strcasecmp((string)$hub['slug'], $clean) !== 0,
                'canonicalSlug' => (string)$hub['slug'],
            ];
        }
    }

    $aliases = eirvanLegacyCategoryAliases();
    if (isset($aliases[$clean])) {
        $mappedName = $aliases[$clean];
        foreach ($hubs as $hub) {
            if (strcasecmp((string)$hub['name'], $mappedName) === 0) {
                return [
                    'hub' => $hub,
                    'isLegacyAlias' => strcasecmp((string)$hub['slug'], $clean) !== 0,
                    'canonicalSlug' => (string)$hub['slug'],
                ];
            }
        }
    }

    return null;
}

function eirvanResolveCategoryForArticle(array $hubs, string $rawCategory): array
{
    $trimmed = trim($rawCategory);
    $key = strtolower($trimmed);
    $slugified = eirvanSlugifyCategory($trimmed);

    foreach ($hubs as $hub) {
        if (
            strcasecmp((string)$hub['name'], $trimmed) === 0 ||
            strcasecmp((string)$hub['slug'], $key) === 0 ||
            ($slugified !== '' && strcasecmp((string)$hub['slug'], $slugified) === 0) ||
            strcasecmp((string)($hub['shortLabel'] ?? ''), $trimmed) === 0
        ) {
            return ['name' => (string)$hub['name'], 'slug' => (string)$hub['slug']];
        }
    }

    $aliases = eirvanLegacyCategoryAliases();
    $mappedName = $aliases[$key] ?? ($slugified !== '' ? ($aliases[$slugified] ?? null) : null);
    if ($mappedName !== null) {
        foreach ($hubs as $hub) {
            if (strcasecmp((string)$hub['name'], $mappedName) === 0) {
                return ['name' => (string)$hub['name'], 'slug' => (string)$hub['slug']];
            }
        }
        return ['name' => $mappedName, 'slug' => eirvanSlugifyCategory($mappedName)];
    }

    if ($trimmed !== '' && $slugified !== '') {
        return ['name' => $trimmed, 'slug' => $slugified];
    }

    $fallback = $hubs[0] ?? ['name' => 'Technology', 'slug' => 'technology'];
    return ['name' => (string)$fallback['name'], 'slug' => (string)$fallback['slug']];
}

function eirvanNormalizeUtf8(string $input): string
{
    if ($input === '') {
        return '';
    }
    if (strncmp($input, "\xEF\xBB\xBF", 3) === 0) {
        $input = substr($input, 3);
    }
    $clean = (string)preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $input);
    if (preg_match('//u', $clean) !== 1) {
        if (function_exists('mb_convert_encoding')) {
            $clean = (string)mb_convert_encoding($clean, 'UTF-8', 'Windows-1252');
        }
    } elseif (function_exists('mb_convert_encoding')) {
        // Lossless repair for double-encoded UTF-8 mojibake (e.g. "â€”" -> "—") without altering genuine UTF-8
        foreach (['Windows-1252', 'ISO-8859-1'] as $legacyEncoding) {
            $candidate = @mb_convert_encoding($clean, $legacyEncoding, 'UTF-8');
            if (
                is_string($candidate) &&
                $candidate !== '' &&
                strlen($candidate) < strlen($clean) &&
                preg_match('//u', $candidate) === 1 &&
                preg_match('/[\xC2-\xF4][\x80-\xBF]{1,3}/', $candidate) === 1 &&
                @mb_convert_encoding($candidate, 'UTF-8', $legacyEncoding) === $clean
            ) {
                $clean = $candidate;
                break;
            }
        }
    }
    return (string)preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $clean);
}

function eirvanRemediatedExternalImageMap(): array
{
    return [
        'ANd9GcQGYt0nlzWwf5CijP5hjPkjwiPEvpyqcZ4_bsyxnJPy0A' => [
            'url' => 'https://eirvan.com/images/articles/spirituality-mindfulness-1200.webp',
            'alt' => 'Morning sunlight filtering through tall evergreen trees along a quiet misty forest trail representing reflection and mindfulness',
        ],
    ];
}

function eirvanNormalizePublicArticleImageUrl(string $rawUrl, string $fallbackUrl = 'https://eirvan.com/images/editorial/about-library-1200.jpg'): string
{
    $trimmed = trim($rawUrl);
    if ($trimmed === '' || preg_match('#^(?:https?://(?:www\.)?eirvan\.com)?/uploads/media/[^/]+$#i', $trimmed)) {
        return $fallbackUrl;
    }
    if (strpos($trimmed, '/src/assets/images/') === 0) {
        if (strpos($trimmed, 'about_editorial_masthead') !== false) {
            return 'https://eirvan.com/images/editorial/about-masthead-800.webp';
        }
        return $fallbackUrl;
    }
    if (preg_match('#^https?://encrypted-tbn\d*\.gstatic\.com/images\?(?:[^#]*&)?q=tbn:([^&#]+)#i', $trimmed, $m)) {
        $map = eirvanRemediatedExternalImageMap();
        if (isset($map[$m[1]]['url'])) {
            return $map[$m[1]]['url'];
        }
    }
    if (strpos($trimmed, 'http://') === 0 || strpos($trimmed, 'https://') === 0) {
        return $trimmed;
    }
    if (strpos($trimmed, '//') === 0) {
        return 'https:' . $trimmed;
    }
    return 'https://eirvan.com' . (strpos($trimmed, '/') === 0 ? $trimmed : '/' . $trimmed);
}

function eirvanNormalizePublicArticleAlt(string $rawAlt, string $rawFeaturedImage, string $articleTitle): string
{
    $cleanAlt = trim($rawAlt);
    $cleanTitle = trim($articleTitle);
    $trimmedUrl = trim($rawFeaturedImage);
    if (preg_match('#^https?://encrypted-tbn\d*\.gstatic\.com/images\?(?:[^#]*&)?q=tbn:([^&#]+)#i', $trimmedUrl, $m)) {
        $map = eirvanRemediatedExternalImageMap();
        if (isset($map[$m[1]]['alt'])) {
            if ($cleanAlt === '' || ($cleanTitle !== '' && strcasecmp($cleanAlt, $cleanTitle) === 0)) {
                return $map[$m[1]]['alt'];
            }
        }
    }
    return $cleanAlt !== '' ? $cleanAlt : $cleanTitle;
}

function eirvanDeriveAuthorSlug(array $art): string
{
    $rawSlug = trim((string)($art['author']['slug'] ?? ''));
    if ($rawSlug !== '') {
        $clean = trim((string)preg_replace('/[^a-z0-9-]+/i', '-', strtolower($rawSlug)), '-');
        if ($clean !== '') {
            return $clean;
        }
    }
    $rawName = trim((string)($art['author']['name'] ?? 'EIRVAN Editorial Desk'));
    $stripped = preg_replace('/^(?:dr|mr|ms|mrs)\.?\s+/i', '', $rawName) ?? $rawName;
    if (stripos($stripped, 'eirvan editorial desk') !== false || stripos($stripped, 'editorial desk') !== false) {
        return 'editorial-desk';
    }
    $slug = trim((string)preg_replace('/[^a-z0-9]+/i', '-', strtolower($stripped)), '-');
    return $slug !== '' ? $slug : 'editorial-desk';
}

function eirvanDefaultAuthors(): array
{
    return [
        [
            'id' => 'auth-001',
            'slug' => 'evelyn-vance',
            'name' => 'Evelyn Vance',
            'role' => 'Technology & Infrastructure Contributor',
            'department' => 'Technology Desk',
            'institution' => 'EIRVAN Technology Desk',
            'avatar' => '/images/authors/evelyn-vance-400.webp',
            'bio' => 'Evelyn Vance contributes practical analysis on hosting architecture, cloud reliability, developer workflows, and computing hardware for the EIRVAN Technology desk.',
            'shortBio' => 'Covers hosting infrastructure, software systems, and computing architecture.',
            'location' => 'London',
            'expertise' => ['Web Infrastructure', 'Cloud Systems', 'Software Architecture', 'Hardware'],
            'education' => 'EIRVAN Technology Desk',
            'socialLinks' => ['website' => 'https://eirvan.com/author/evelyn-vance'],
            'verified' => true,
            'order' => 0,
        ],
        [
            'id' => 'auth-002',
            'slug' => 'marcus-sterling',
            'name' => 'Marcus Sterling',
            'role' => 'Business & Operations Contributor',
            'department' => 'Business Desk',
            'institution' => 'EIRVAN Business Desk',
            'avatar' => '/images/authors/marcus-sterling-400.webp',
            'bio' => 'Marcus Sterling covers business strategy, digital commerce operations, pricing models, and market structure explainers for EIRVAN Business.',
            'shortBio' => 'Covers digital business strategy, operations, and market infrastructure.',
            'location' => 'London',
            'expertise' => ['Business Operations', 'Digital Strategy', 'Pricing Models', 'Market Analysis'],
            'education' => 'EIRVAN Business Desk',
            'socialLinks' => ['website' => 'https://eirvan.com/author/marcus-sterling'],
            'verified' => true,
            'order' => 1,
        ],
        [
            'id' => 'auth-003',
            'slug' => 'clara-thorne',
            'name' => 'Clara Thorne',
            'role' => 'Education & Learning Systems Contributor',
            'department' => 'Education Desk',
            'institution' => 'EIRVAN Education Desk',
            'avatar' => '/images/authors/clara-thorne-400.webp',
            'bio' => 'Clara Thorne writes study planning guides, assessment explainers, and accredited online learning resources for the EIRVAN Education desk.',
            'shortBio' => 'Covers exam frameworks, accredited online learning, and structured study guides.',
            'location' => 'Cambridge',
            'expertise' => ['Study Frameworks', 'Language Testing', 'Accredited Learning', 'Focus Systems'],
            'education' => 'EIRVAN Education Desk',
            'socialLinks' => ['website' => 'https://eirvan.com/author/clara-thorne'],
            'verified' => true,
            'order' => 2,
        ],
        [
            'id' => 'auth-004',
            'slug' => 'aris-thorne',
            'name' => 'Aris Thorne',
            'role' => 'Lifestyle & Wellbeing Contributor',
            'department' => 'Lifestyle Desk',
            'institution' => 'EIRVAN Lifestyle Desk',
            'avatar' => '/images/authors/aris-thorne-400.webp',
            'bio' => 'Aris Thorne covers evidence-informed habits, mindfulness practices, sleep routines, and mental wellbeing explainers for EIRVAN Lifestyle.',
            'shortBio' => 'Covers mindfulness research, daily habits, and evidence-informed wellbeing.',
            'location' => 'Boston',
            'expertise' => ['Mindfulness Practices', 'Wellbeing Evidence', 'Sleep & Recovery', 'Daily Routines'],
            'education' => 'EIRVAN Lifestyle Desk',
            'socialLinks' => ['website' => 'https://eirvan.com/author/aris-thorne'],
            'verified' => true,
            'order' => 3,
        ],
        [
            'id' => 'auth-005',
            'slug' => 'elena-rostova',
            'name' => 'Elena Rostova',
            'role' => 'Policy & Systems Contributor',
            'department' => 'News & Education Desk',
            'institution' => 'EIRVAN Policy & Standards Desk',
            'avatar' => '/images/authors/elena-rostova-400.webp',
            'bio' => 'Elena Rostova contributes briefings on digital policy, online education standards, and workplace systems across the EIRVAN News and Education desks.',
            'shortBio' => 'Covers platform policy, education standards, and operational systems.',
            'location' => 'Geneva',
            'expertise' => ['Digital Policy', 'Education Standards', 'Work Systems', 'Briefings'],
            'education' => 'EIRVAN Editorial Masthead',
            'socialLinks' => ['website' => 'https://eirvan.com/author/elena-rostova'],
            'verified' => true,
            'order' => 4,
        ],
        [
            'id' => 'auth-006',
            'slug' => 'editorial-desk',
            'name' => 'EIRVAN Editorial Desk',
            'role' => 'Staff Reporting & Editorial Standards Collective',
            'department' => 'All Five Desks',
            'institution' => 'EIRVAN Publication',
            'avatar' => '/images/brand/eirvan-icon-192.webp',
            'bio' => 'The EIRVAN Editorial Desk produces, updates, and fact-checks our core practical guides, interactive calculators, and analytical explainers under published editorial and corrections standards.',
            'shortBio' => 'Collective editorial team producing and reviewing EIRVAN guides, tools, and explainers.',
            'location' => 'International',
            'expertise' => ['Editorial Verification', 'Practical Guides', 'Analytical Explainers', 'Interactive Tools'],
            'education' => 'EIRVAN Editorial Charter & Review Standards',
            'socialLinks' => [
                'twitter' => 'https://x.com/eirvan',
                'linkedin' => 'https://linkedin.com/company/eirvan',
                'website' => 'https://eirvan.com/about',
            ],
            'verified' => true,
            'order' => 5,
        ],
    ];
}

function eirvanFetchFirestoreAuthors(array $cfg): array
{
    $baseListUrl = sprintf(
        'https://firestore.googleapis.com/v1/projects/%s/databases/%s/documents/authors?key=%s&pageSize=100',
        rawurlencode($cfg['projectId']),
        rawurlencode($cfg['firestoreDatabaseId']),
        rawurlencode($cfg['apiKey'])
    );
    $resp = eirvanHttpRequest('GET', $baseListUrl, ['Accept: application/json'], null, 4);
    if ($resp['status'] < 200 || $resp['status'] >= 300 || $resp['body'] === '') {
        return eirvanDefaultAuthors();
    }
    $decoded = json_decode($resp['body'], true);
    if (!is_array($decoded) || empty($decoded['documents']) || !is_array($decoded['documents'])) {
        return eirvanDefaultAuthors();
    }

    $authors = [];
    $seenSlugs = [];
    foreach ($decoded['documents'] as $idx => $doc) {
        if (empty($doc['fields']) || !is_array($doc['fields'])) {
            continue;
        }
        $raw = [];
        foreach ($doc['fields'] as $k => $v) {
            $raw[(string)$k] = eirvanDecodeCategoryFsVal($v);
        }
        $name = isset($raw['name']) && is_string($raw['name']) ? substr(trim($raw['name']), 0, 120) : '';
        $slugSource = isset($raw['slug']) && is_string($raw['slug']) && trim($raw['slug']) !== '' ? $raw['slug'] : $name;
        $slug = eirvanSlugifyCategory($slugSource);
        if ($name === '' || $slug === '' || isset($seenSlugs[$slug])) {
            continue;
        }
        $seenSlugs[$slug] = true;
        $rawId = isset($raw['id']) && is_string($raw['id']) ? trim((string)preg_replace('/[^a-zA-Z0-9_-]/', '-', $raw['id'])) : '';
        if ($rawId === '' && !empty($doc['name']) && is_string($doc['name'])) {
            $parts = explode('/', $doc['name']);
            $rawId = (string)end($parts);
        }
        $authors[] = [
            'id' => substr($rawId !== '' ? $rawId : 'auth-' . $slug, 0, 128),
            'slug' => $slug,
            'name' => $name,
            'role' => substr(trim((string)($raw['role'] ?? 'Contributing Analyst')), 0, 160),
            'department' => substr(trim((string)($raw['department'] ?? 'Editorial Desk')), 0, 120),
            'institution' => !empty($raw['institution']) ? substr(trim((string)$raw['institution']), 0, 160) : null,
            'avatar' => substr(trim((string)($raw['avatar'] ?? '/images/brand/eirvan-icon-192.webp')), 0, 1000),
            'bio' => substr(trim((string)($raw['bio'] ?? $raw['shortBio'] ?? ($name . ' contributes primary-sourced reporting to EIRVAN.'))), 0, 3000),
            'shortBio' => substr(trim((string)($raw['shortBio'] ?? $raw['bio'] ?? ($name . ' contributes primary-sourced reporting to EIRVAN.'))), 0, 500),
            'location' => substr(trim((string)($raw['location'] ?? 'Remote')), 0, 160),
            'expertise' => is_array($raw['expertise'] ?? null) && !empty($raw['expertise']) ? array_values($raw['expertise']) : ['Primary-Source Reporting'],
            'education' => substr(trim((string)($raw['education'] ?? 'EIRVAN Editorial Masthead')), 0, 300),
            'socialLinks' => is_array($raw['socialLinks'] ?? null) ? $raw['socialLinks'] : [],
            'verified' => array_key_exists('verified', $raw) ? (bool)$raw['verified'] : true,
            'order' => isset($raw['order']) && is_numeric($raw['order']) ? (int)$raw['order'] : (int)$idx,
        ];
    }

    if (empty($authors)) {
        return eirvanDefaultAuthors();
    }

    usort($authors, static function (array $a, array $b): int {
        $oa = (int)($a['order'] ?? 999);
        $ob = (int)($b['order'] ?? 999);
        if ($oa !== $ob) {
            return $oa <=> $ob;
        }
        return strcmp((string)$a['name'], (string)$b['name']);
    });

    return $authors;
}

function eirvanFindAuthorBySlug(array $authors, string $slug): ?array
{
    $clean = strtolower(trim($slug, "/ \t\n\r\0\x0B"));
    if ($clean === '') {
        return null;
    }
    foreach ($authors as $author) {
        if (strcasecmp((string)$author['slug'], $clean) === 0) {
            return $author;
        }
    }
    return null;
}

