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
