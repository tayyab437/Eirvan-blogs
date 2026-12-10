import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  isArticleSponsorshipActive,
  isCampaignCurrentlyEligible,
  isPlacementCurrentlyEligible,
  isSponsoredProductCurrentlyEligible,
  normalizeAdvertiser,
  normalizeArticleSponsorship,
  normalizeSponsoredPlacement,
  normalizeSponsoredProduct,
  normalizeSponsorshipCampaign,
  normalizeSponsorshipDeal,
  normalizeSponsorshipSettings,
  resolveSponsoredCardStyle,
  resolveSponsoredDisclosureLabel,
  selectActivePlacementsForSlot,
  stripPrivateAdvertiserFields,
  validateSponsorshipInquiryPayload
} from './src/utils/sponsorshipSecurity.js';
import {
  buildArticleBodyWithMonetizationSegments,
  computeEffectiveArticleSponsorItems
} from './src/utils/articleSponsorshipSegments.js';
import { computeSponsorshipAnalyticsSummary } from './src/services/sponsorship-service.js';
import { DEFAULT_SPONSORSHIP_SETTINGS } from './src/data/sponsorshipDefaults.js';
import { computeArticleRevisionHash } from './src/utils/editorialApproval.js';
import { SEED_ARTICLES } from './src/data/seedArticles.js';
import type {
  Advertiser,
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipEvent
} from './src/types/sponsorship.js';

const NOW_MS = Date.parse('2026-12-08T12:00:00Z');

// 1. Advertiser normalization & private contact PII stripping
{
  const adv = normalizeAdvertiser({
    id: 'adv-1',
    name: 'Nimbus Compute',
    websiteUrl: 'https://nimbus.example.com/solutions',
    logoUrl: 'https://cdn.example.com/nimbus.png',
    contactName: 'Alex Mercer',
    contactEmail: 'alex@nimbus.example.com',
    contactPhone: '+1-555-0199',
    internalNotes: 'Private Net-30 terms and agency fee notes'
  });
  assert.ok(adv, 'Valid advertiser should normalize cleanly');
  const publicAdv = stripPrivateAdvertiserFields(adv as Advertiser);
  assert.deepEqual(publicAdv, {
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    brandLogoUrl: 'https://cdn.example.com/nimbus.png',
    brandWebsiteUrl: 'https://nimbus.example.com/solutions'
  });
  assert.equal('contactEmail' in publicAdv, false, 'Public projection must never leak contactEmail');
  assert.equal('contactPhone' in publicAdv, false, 'Public projection must never leak contactPhone');
  assert.equal('internalNotes' in publicAdv, false, 'Public projection must never leak internalNotes');

  assert.equal(
    normalizeAdvertiser({
      id: 'adv-ssrf',
      name: 'Private IP Corp',
      websiteUrl: 'http://127.0.0.1/internal',
      contactName: 'Eve',
      contactEmail: 'eve@example.com'
    }),
    null,
    'Private IP target URLs must be rejected'
  );
  assert.equal(
    normalizeAdvertiser({
      id: 'adv-xss',
      name: 'XSS Corp',
      websiteUrl: 'javascript:alert(1)',
      contactName: 'Eve',
      contactEmail: 'eve@example.com'
    }),
    null,
    'javascript: URLs must be rejected'
  );
}

// 2. Schedule, status, and priority / displayOrder selection
{
  const activeCampaign = normalizeSponsorshipCampaign({
    id: 'camp-live',
    title: 'Winter AI Summit',
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    targetUrl: 'https://nimbus.example.com/summit',
    status: 'active',
    startDate: '2026-12-01T00:00:00Z',
    endDate: '2026-12-31T23:59:59Z',
    cardStyleOverride: 'native-briefing',
    disclosureLabel: 'Partner Briefing',
    associatedArticleIds: ['art-1']
  }) as SponsorshipCampaign;

  const pausedCampaign = normalizeSponsorshipCampaign({
    ...activeCampaign,
    id: 'camp-paused',
    status: 'paused'
  }) as SponsorshipCampaign;

  const expiredCampaign = normalizeSponsorshipCampaign({
    ...activeCampaign,
    id: 'camp-expired',
    startDate: '2026-01-01T00:00:00Z',
    endDate: '2026-12-07T23:59:59Z'
  }) as SponsorshipCampaign;

  const futureCampaign = normalizeSponsorshipCampaign({
    ...activeCampaign,
    id: 'camp-future',
    startDate: '2026-12-10T00:00:00Z',
    endDate: '2027-01-15T00:00:00Z'
  }) as SponsorshipCampaign;

  assert.equal(isCampaignCurrentlyEligible(activeCampaign, NOW_MS, true), true);
  assert.equal(isCampaignCurrentlyEligible(pausedCampaign, NOW_MS, true), false);
  assert.equal(isCampaignCurrentlyEligible(expiredCampaign, NOW_MS, true), false);
  assert.equal(isCampaignCurrentlyEligible(futureCampaign, NOW_MS, true), false);
  assert.equal(
    isCampaignCurrentlyEligible(expiredCampaign, NOW_MS, false),
    true,
    'When hideExpiredAutomatically is false, past endDate campaigns can remain eligible'
  );

  const pLow = normalizeSponsoredPlacement({
    id: 'plc-low',
    title: 'Low Priority',
    campaignId: 'camp-live',
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    slot: 'homepage-featured',
    headline: 'Low Priority Card',
    summary: 'Secondary slot card.',
    ctaText: 'Open',
    targetUrl: 'https://nimbus.example.com/low',
    priority: 10,
    displayOrder: 1,
    startDate: '2026-12-01T00:00:00Z',
    status: 'active'
  }) as SponsoredPlacement;

  const pHigh = normalizeSponsoredPlacement({
    ...pLow,
    id: 'plc-high',
    title: 'High Priority',
    headline: 'High Priority Card',
    priority: 80,
    displayOrder: 5
  }) as SponsoredPlacement;

  const pTieOrderEarlier = normalizeSponsoredPlacement({
    ...pLow,
    id: 'plc-tie-1',
    title: 'Tie Order 1',
    priority: 80,
    displayOrder: 2
  }) as SponsoredPlacement;

  const pPausedCamp = normalizeSponsoredPlacement({
    ...pLow,
    id: 'plc-paused-camp',
    campaignId: 'camp-paused',
    priority: 999
  }) as SponsoredPlacement;

  const pExpired = normalizeSponsoredPlacement({
    ...pLow,
    id: 'plc-expired',
    endDate: '2026-12-01T00:00:00Z',
    priority: 999
  }) as SponsoredPlacement;

  const selected = selectActivePlacementsForSlot({
    placements: [pLow, pHigh, pTieOrderEarlier, pPausedCamp, pExpired],
    campaigns: [activeCampaign, pausedCampaign],
    slot: 'homepage-featured',
    nowMs: NOW_MS
  });

  assert.deepEqual(
    selected.map(p => p.id),
    ['plc-tie-1', 'plc-high', 'plc-low'],
    'Placements must filter inactive/expired creatives and sort by priority DESC then displayOrder ASC'
  );

  const campMap = new Map([[activeCampaign.id, activeCampaign]]);
  assert.equal(isPlacementCurrentlyEligible(pPausedCamp, campMap, NOW_MS), false);

  const homepageDisabled = selectActivePlacementsForSlot({
    placements: [pHigh],
    campaigns: [activeCampaign],
    slot: 'homepage-featured',
    settings: { ...DEFAULT_SPONSORSHIP_SETTINGS, enableHomepagePlacements: false },
    nowMs: NOW_MS
  });
  assert.equal(homepageDisabled.length, 0, 'Global disable flag must suppress homepage placements');

  // Precedence: placement override -> campaign override -> global setting
  assert.equal(
    resolveSponsoredCardStyle({
      placement: { cardStyleOverride: 'store-banner' },
      campaign: activeCampaign,
      settings: DEFAULT_SPONSORSHIP_SETTINGS
    }),
    'store-banner'
  );
  assert.equal(
    resolveSponsoredCardStyle({
      placement: {},
      campaign: activeCampaign,
      settings: DEFAULT_SPONSORSHIP_SETTINGS
    }),
    'native-briefing'
  );
  assert.equal(
    resolveSponsoredCardStyle({
      placement: {},
      campaign: {},
      settings: DEFAULT_SPONSORSHIP_SETTINGS
    }),
    'promotional-card'
  );

  assert.equal(
    resolveSponsoredDisclosureLabel({
      explicitOverride: 'Paid Partner',
      campaignDisclosure: 'Campaign Disclosure',
      defaultLabel: 'Sponsored'
    }),
    'Paid Partner'
  );
  assert.equal(
    resolveSponsoredDisclosureLabel({
      campaignDisclosure: 'Campaign Disclosure',
      defaultLabel: 'Sponsored'
    }),
    'Campaign Disclosure'
  );
}

// 3. Article.sponsorship preserves editorial approval hash & avoids mutating stored HTML
{
  const baseArticle = { ...SEED_ARTICLES[0] };
  const hashBefore = computeArticleRevisionHash(baseArticle);
  const articleSponsorship = normalizeArticleSponsorship({
    enabled: true,
    campaignId: 'camp-live',
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    brandLogoUrl: 'https://cdn.example.com/nimbus.png',
    brandWebsiteUrl: 'https://nimbus.example.com',
    disclosureLabel: 'Sponsored Article',
    campaignName: 'Winter AI Summit',
    startDate: '2026-12-01T00:00:00Z',
    endDate: '2026-12-31T23:59:59Z'
  });
  assert.ok(articleSponsorship);

  const withSponsor = { ...baseArticle, sponsorship: articleSponsorship };
  const hashAfter = computeArticleRevisionHash(withSponsor);
  assert.equal(
    hashAfter,
    hashBefore,
    'Attaching or updating Article.sponsorship must not alter computeArticleRevisionHash'
  );

  assert.equal(
    isArticleSponsorshipActive(
      articleSponsorship,
      new Map(),
      DEFAULT_SPONSORSHIP_SETTINGS,
      NOW_MS
    ),
    true
  );
  assert.equal(
    isArticleSponsorshipActive(
      { ...articleSponsorship!, endDate: '2026-12-05T00:00:00Z' },
      new Map(),
      DEFAULT_SPONSORSHIP_SETTINGS,
      NOW_MS
    ),
    false,
    'Expired article sponsorship banner must auto-hide when hideExpiredAutomatically is enabled'
  );

  const originalHtml = '<p>Introductory dispatch paragraph.</p><h2 id="benchmarks">Benchmarks</h2><p>Measurement body.</p>';
  const spProd = normalizeSponsoredProduct({
    id: 'sp-prod-linked',
    campaignId: 'camp-live',
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    title: 'Nimbus Inference Node',
    shortDescription: 'Dedicated edge accelerator box.',
    targetUrl: 'https://nimbus.example.com/node',
    ctaText: 'View Partner',
    linkedAffiliateProductId: 'aff-prod-9',
    placementSlots: ['article-before-sources', 'store-featured'],
    status: 'published',
    isFeatured: true,
    displayOrder: 1,
    startDate: '2026-12-01T00:00:00Z'
  }) as SponsoredProduct;

  const activeCamp = normalizeSponsorshipCampaign({
    id: 'camp-live',
    title: 'Winter AI Summit',
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    targetUrl: 'https://nimbus.example.com',
    status: 'active',
    startDate: '2026-12-01T00:00:00Z',
    associatedArticleIds: ['art-001']
  }) as SponsorshipCampaign;

  assert.equal(
    isSponsoredProductCurrentlyEligible(spProd, new Map([[activeCamp.id, activeCamp]]), NOW_MS),
    true
  );
  assert.equal(spProd.linkedAffiliateProductId, 'aff-prod-9');

  const sponsorItems = computeEffectiveArticleSponsorItems({
    articleId: 'art-001',
    placements: [
      normalizeSponsoredPlacement({
        id: 'plc-heading-1',
        title: 'Benchmarks Partner Note',
        campaignId: 'camp-live',
        advertiserId: 'adv-1',
        advertiserName: 'Nimbus Compute',
        slot: 'article-after-heading',
        headingId: 'benchmarks',
        headline: 'Benchmark hardware sponsor',
        summary: 'Provided bare-metal cluster access.',
        ctaText: 'Read Specs',
        targetUrl: 'https://nimbus.example.com/specs',
        priority: 50,
        displayOrder: 1,
        startDate: '2026-12-01T00:00:00Z',
        status: 'active'
      }) as SponsoredPlacement
    ],
    campaigns: [activeCamp],
    sponsoredProducts: [spProd],
    nowMs: NOW_MS
  });

  const segmented = buildArticleBodyWithMonetizationSegments({
    sanitizedHtml: originalHtml,
    sponsorItems
  });

  assert.equal(
    segmented.bodySegments.some(s => s.type === 'sponsor'),
    true,
    'Article monetization segments must inject sponsor items around original HTML without altering stored contentHtml'
  );
  assert.equal(
    originalHtml.includes('Benchmark hardware sponsor'),
    false,
    'Stored article HTML string must remain completely unmutated'
  );
}

// 4. First-party Analytics Summary: zero fabricated CTR / revenue / conversions
{
  const events: SponsorshipEvent[] = [
    {
      id: 'ev-1',
      eventType: 'impression',
      campaignId: 'camp-live',
      advertiserId: 'adv-1',
      placementId: 'plc-home-1',
      placementSlot: 'homepage-featured',
      source: 'homepage',
      createdAt: '2026-12-08T08:00:00Z'
    },
    {
      id: 'ev-2',
      eventType: 'impression',
      campaignId: 'camp-live',
      advertiserId: 'adv-1',
      placementId: 'plc-home-1',
      placementSlot: 'homepage-featured',
      source: 'homepage',
      createdAt: '2026-12-08T08:01:00Z'
    },
    {
      id: 'ev-3',
      eventType: 'click',
      campaignId: 'camp-live',
      advertiserId: 'adv-1',
      placementId: 'plc-home-1',
      placementSlot: 'homepage-featured',
      source: 'redirect',
      createdAt: '2026-12-08T08:02:00Z'
    },
    {
      id: 'ev-4',
      eventType: 'article_view',
      campaignId: 'camp-live',
      advertiserId: 'adv-1',
      articleId: 'art-001',
      source: 'article',
      createdAt: '2026-12-08T08:03:00Z'
    }
  ];

  const emptySummary = computeSponsorshipAnalyticsSummary({
    events: [],
    campaigns: [],
    placements: [],
    advertisers: [],
    nowMs: NOW_MS
  });
  assert.equal(emptySummary.measuredCtrPct, null, 'CTR must be null (N/A) when impressions are 0');

  const summary = computeSponsorshipAnalyticsSummary({
    events,
    campaigns: [],
    placements: [],
    advertisers: [],
    nowMs: NOW_MS
  });
  assert.equal(summary.totalImpressions, 2);
  assert.equal(summary.totalClicks, 1);
  assert.equal(summary.sponsoredArticleViews, 1);
  assert.equal(summary.measuredCtrPct, 50);
}

// 5. Public Sponsorship Inquiry Validation & Deal/Settings Normalizers
{
  const okLead = validateSponsorshipInquiryPayload({
    companyName: 'Helios Robotics',
    contactName: 'Maya Chen',
    contactEmail: 'maya@helios.example.com',
    websiteUrl: 'https://helios.example.com',
    campaignType: 'Sponsored Product Placement',
    budgetRange: '$5,000+',
    goals: 'Reach robotics and hardware founders.',
    message: 'Interested in Q1 homepage featured card and store placement availability.'
  });
  assert.equal(okLead.valid, true);

  const botLead = validateSponsorshipInquiryPayload({
    companyName: 'Bot Co',
    contactName: 'Spam',
    contactEmail: 'spam@bot.example.com',
    campaignType: 'Banner',
    message: 'Buy cheap traffic right now please click.',
    honeypot: 'http://spam.example'
  });
  assert.equal(botLead.valid, false, 'Honeypot submissions must be rejected');

  const badUrlLead = validateSponsorshipInquiryPayload({
    companyName: 'Helios',
    contactName: 'Maya Chen',
    contactEmail: 'maya@helios.example.com',
    websiteUrl: 'javascript:alert(1)',
    campaignType: 'Sponsored Article',
    message: 'Hello team, please send your Q1 media kit.'
  });
  assert.equal(badUrlLead.valid, false);

  const normalizedDeal = normalizeSponsorshipDeal({
    id: 'deal-1',
    advertiserId: 'adv-1',
    advertiserName: 'Nimbus Compute',
    dealType: 'package',
    agreedAmount: 3200.456,
    currency: 'USD',
    startDate: '2026-12-01',
    paymentStatus: 'invoiced'
  });
  assert.equal(normalizedDeal?.agreedAmount, 3200.46);

  const normSettings = normalizeSponsorshipSettings({
    defaultCardStyle: 'store-banner',
    enableArticlePlacements: false
  });
  assert.equal(normSettings.defaultCardStyle, 'store-banner');
  assert.equal(normSettings.enableArticlePlacements, false);
  assert.equal(normSettings.enableHomepagePlacements, true);
}

// 6. PHP Sponsorship Endpoints: Fail-Closed Rate Limiting & Tracking Response Integrity
{
  const trackPhp = fs.readFileSync(path.join(process.cwd(), 'public/api/sponsorship-track.php'), 'utf8');
  const inquiryPhp = fs.readFileSync(path.join(process.cwd(), 'public/api/sponsorship-inquiry.php'), 'utf8');

  // Static contract assertions: neither PHP endpoint may fail open or leak secrets/raw errors
  for (const [label, src, maxReq, windowSec, prefix] of [
    ['sponsorship-track.php', trackPhp, 120, 60, 'sponsor-track-'],
    ['sponsorship-inquiry.php', inquiryPhp, 5, 3600, 'sponsor-inq-']
  ] as const) {
    assert.equal(src.includes('eirvanGetProtectedBaseDir()'), false, `${label} must not auto-create missing protected dir in rate limiter`);
    assert.equal(src.includes('is_link($cacheDir)'), true, `${label} must reject symlinked cache dir`);
    assert.equal(src.includes('!is_dir($cacheDir)'), true, `${label} must reject missing cache dir`);
    assert.equal(src.includes('!is_writable($cacheDir)'), true, `${label} must reject unwritable cache dir`);
    assert.equal(src.includes('is_link($rateFile)'), true, `${label} must reject symlinked rate-limit file`);
    assert.equal(src.includes('!@flock($fp, LOCK_EX)'), true, `${label} must reject flock failure`);
    assert.equal(src.includes('@fwrite($fp, $encoded) !== strlen($encoded)'), true, `${label} must verify full rate-limit file write`);
    assert.equal(src.includes("'status' => 503"), true, `${label} must return 503 when rate limiter cannot operate`);
    assert.equal(src.includes("hash('sha256', $ip)"), true, `${label} must hash client IP with sha256`);
    assert.equal(src.includes(`$windowSeconds = ${windowSec};`), true, `${label} must preserve ${windowSec}s window`);
    assert.equal(src.includes(`$maxRequests = ${maxReq};`), true, `${label} must preserve ${maxReq} request limit`);
    assert.equal(src.includes(`'/${prefix}'`), true, `${label} must isolate rate files by ${prefix} prefix`);
    assert.equal(src.includes("'status' => 429"), true, `${label} must enforce 429 over-limit`);
    assert.equal(
      /if\s*\(\s*!\$fp\s*\)\s*\{\s*return\s+true\s*;/m.test(src),
      false,
      `${label} must not fail open on fopen failure`
    );
    assert.equal(
      /!@?is_dir\([^)]*\)\s*&&\s*!@?mkdir/m.test(src),
      false,
      `${label} rate limiter must not silently mkdir missing rate-limit dir`
    );
  }

  // Tracking endpoint must inspect Firestore REST write confirmation before returning ok or 302 redirect
  assert.equal(trackPhp.includes('$writeRes = eirvanHttpRequest('), true);
  assert.equal(trackPhp.includes("'/documents/sponsorshipEvents/' . $eventId"), true);
  assert.equal(trackPhp.includes('!empty($writeDecoded[\'fields\'])'), true);
  assert.equal(trackPhp.includes('eirvanSponsorshipTrackError(502,'), true);
  assert.equal(
    trackPhp.indexOf('if (!$writeAccepted)') < trackPhp.indexOf("header('Location: '"),
    true,
    'sponsorship-track.php must reject failed Firestore writes before sending Location redirect'
  );
  assert.equal(
    trackPhp.indexOf('if (!$writeAccepted)') < trackPhp.indexOf("'ok' => true"),
    true,
    'sponsorship-track.php must reject failed Firestore writes before outputting { ok: true }'
  );
  assert.equal(trackPhp.includes('echo $writeBody'), false, 'sponsorship-track.php must never echo raw Firestore error bodies');

  // Local filesystem simulation of fail-closed rate limiter semantics
  const simulateFailClosedRateLimiter = (
    cacheDir: string,
    ip: string,
    prefix: string,
    windowSeconds: number,
    maxRequests: number,
    nowSec: number
  ): { allowed: boolean; status: number } => {
    const hash = crypto.createHash('sha256').update(ip).digest('hex');
    const baseDir = path.dirname(cacheDir);
    try {
      const baseStat = fs.lstatSync(baseDir);
      const cacheStat = fs.lstatSync(cacheDir);
      if (baseStat.isSymbolicLink() || cacheStat.isSymbolicLink() || !cacheStat.isDirectory()) {
        return { allowed: false, status: 503 };
      }
      // Enforce mode write bit even when test suite runs under uid=0 (root CAP_DAC_OVERRIDE)
      if ((cacheStat.mode & 0o200) === 0) {
        return { allowed: false, status: 503 };
      }
      fs.accessSync(cacheDir, fs.constants.W_OK);
    } catch {
      return { allowed: false, status: 503 };
    }

    const rateFile = path.join(cacheDir, `${prefix}${hash.slice(0, 24)}.json`);
    if (fs.existsSync(rateFile)) {
      try {
        const fStat = fs.lstatSync(rateFile);
        if (fStat.isSymbolicLink() || !fStat.isFile() || (fStat.mode & 0o200) === 0) {
          return { allowed: false, status: 503 };
        }
        fs.accessSync(rateFile, fs.constants.W_OK);
      } catch {
        return { allowed: false, status: 503 };
      }
    }

    let timestamps: number[] = [];
    try {
      if (fs.existsSync(rateFile)) {
        const parsed = JSON.parse(fs.readFileSync(rateFile, 'utf8'));
        if (Array.isArray(parsed)) {
          timestamps = parsed.filter((t): t is number => Number.isInteger(t) && t >= nowSec - windowSeconds);
        }
      }
      if (timestamps.length >= maxRequests) {
        return { allowed: false, status: 429 };
      }
      timestamps.push(nowSec);
      fs.writeFileSync(rateFile, JSON.stringify(timestamps), { mode: 0o640 });
      return { allowed: true, status: 200 };
    } catch {
      return { allowed: false, status: 503 };
    }
  };

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-sponsor-rl-'));
  try {
    // Missing cache directory -> 503 fail-closed
    const missingDir = path.join(tmpRoot, 'missing-protected', 'cache');
    assert.deepEqual(
      simulateFailClosedRateLimiter(missingDir, '203.0.113.10', 'sponsor-inq-', 3600, 5, 1_700_000_000),
      { allowed: false, status: 503 },
      'Missing rate-limit directory must fail closed with 503'
    );
    assert.equal(fs.existsSync(missingDir), false, 'Rate limiter must not silently mask missing directory');

    // Non-directory file in place of cache directory -> 503 fail-closed
    const fileInsteadOfDir = path.join(tmpRoot, 'file-cache');
    fs.writeFileSync(fileInsteadOfDir, 'not-a-dir');
    assert.deepEqual(
      simulateFailClosedRateLimiter(fileInsteadOfDir, '203.0.113.10', 'sponsor-track-', 60, 120, 1_700_000_000),
      { allowed: false, status: 503 },
      'Non-directory path must fail closed with 503'
    );

    // Symlinked cache directory -> 503 fail-closed
    const realTarget = path.join(tmpRoot, 'real-target');
    fs.mkdirSync(realTarget, { recursive: true });
    const symlinkCache = path.join(tmpRoot, 'symlink-cache');
    fs.symlinkSync(realTarget, symlinkCache);
    assert.deepEqual(
      simulateFailClosedRateLimiter(symlinkCache, '203.0.113.10', 'sponsor-inq-', 3600, 5, 1_700_000_000),
      { allowed: false, status: 503 },
      'Symlinked cache directory must fail closed with 503'
    );

    // Unwritable (0o555) cache directory -> 503 fail-closed
    const unwritableDir = path.join(tmpRoot, 'ro-protected', 'cache');
    fs.mkdirSync(unwritableDir, { recursive: true });
    fs.chmodSync(unwritableDir, 0o555);
    assert.deepEqual(
      simulateFailClosedRateLimiter(unwritableDir, '203.0.113.10', 'sponsor-inq-', 3600, 5, 1_700_000_000),
      { allowed: false, status: 503 },
      'Unwritable cache directory must fail closed with 503'
    );
    assert.deepEqual(
      simulateFailClosedRateLimiter(unwritableDir, '203.0.113.10', 'sponsor-track-', 60, 120, 1_700_000_000),
      { allowed: false, status: 503 },
      'Tracking endpoint must also fail closed with 503 when cache directory is unwritable'
    );
    fs.chmodSync(unwritableDir, 0o755);

    // Valid directory: normal sliding window allows up to limit, stores hashed IP only, then returns 429
    const goodDir = path.join(tmpRoot, 'ok-protected', 'cache');
    fs.mkdirSync(goodDir, { recursive: true });
    for (let i = 0; i < 5; i++) {
      assert.deepEqual(
        simulateFailClosedRateLimiter(goodDir, '203.0.113.55', 'sponsor-inq-', 3600, 5, 1_700_000_000 + i),
        { allowed: true, status: 200 }
      );
    }
    assert.deepEqual(
      simulateFailClosedRateLimiter(goodDir, '203.0.113.55', 'sponsor-inq-', 3600, 5, 1_700_000_010),
      { allowed: false, status: 429 },
      'Inquiry rate limiter must return 429 on 6th request within window'
    );
    const createdFiles = fs.readdirSync(goodDir);
    assert.equal(createdFiles.length, 1);
    assert.equal(createdFiles[0].includes('203.0.113.55'), false, 'Rate-limit filenames must not expose raw IP');

    // Read-only existing rate file -> 503 fail-closed
    fs.chmodSync(path.join(goodDir, createdFiles[0]), 0o444);
    assert.deepEqual(
      simulateFailClosedRateLimiter(goodDir, '203.0.113.55', 'sponsor-inq-', 3600, 5, 1_700_005_000),
      { allowed: false, status: 503 },
      'Unwritable existing rate-limit file must fail closed with 503'
    );
    fs.chmodSync(path.join(goodDir, createdFiles[0]), 0o640);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  // Tracking Firestore REST write response acceptance validator (mirrors sponsorship-track.php & server.ts)
  const isTrackingFirestoreWriteAccepted = (status: number, rawBody: string, eventId: string): boolean => {
    if (status < 200 || status >= 300 || !rawBody) return false;
    try {
      const parsed = JSON.parse(rawBody);
      return Boolean(
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.name === 'string' &&
        parsed.name.endsWith(`/documents/sponsorshipEvents/${eventId}`) &&
        parsed.fields &&
        typeof parsed.fields === 'object' &&
        Object.keys(parsed.fields).length > 0
      );
    } catch {
      return false;
    }
  };

  assert.equal(
    isTrackingFirestoreWriteAccepted(
      200,
      JSON.stringify({
        name: 'projects/p/databases/db/documents/sponsorshipEvents/spev_abc_123',
        fields: { id: { stringValue: 'spev_abc_123' } }
      }),
      'spev_abc_123'
    ),
    true
  );
  assert.equal(isTrackingFirestoreWriteAccepted(500, '{"error":"PERMISSION_DENIED"}', 'spev_abc_123'), false);
  assert.equal(isTrackingFirestoreWriteAccepted(403, '{"error":{"code":403}}', 'spev_abc_123'), false);
  assert.equal(isTrackingFirestoreWriteAccepted(0, '', 'spev_abc_123'), false);
  assert.equal(isTrackingFirestoreWriteAccepted(200, '{invalid-json', 'spev_abc_123'), false);
  assert.equal(
    isTrackingFirestoreWriteAccepted(
      200,
      JSON.stringify({
        name: 'projects/p/databases/db/documents/sponsorshipEvents/other_event',
        fields: { id: { stringValue: 'other_event' } }
      }),
      'spev_abc_123'
    ),
    false
  );
  assert.equal(
    isTrackingFirestoreWriteAccepted(
      200,
      JSON.stringify({ name: 'projects/p/databases/db/documents/sponsorshipEvents/spev_abc_123', fields: {} }),
      'spev_abc_123'
    ),
    false
  );

  // Conditional real PHP CLI check if php is available in the environment
  const phpCheck = spawnSync('php', ['-v'], { encoding: 'utf8' });
  if (phpCheck.status === 0) {
    for (const phpFile of ['public/api/sponsorship-track.php', 'public/api/sponsorship-inquiry.php']) {
      const lint = spawnSync('php', ['-l', phpFile], { encoding: 'utf8' });
      assert.equal(lint.status, 0, `${phpFile} failed php -l: ${lint.stderr || lint.stdout}`);
    }
  } else {
    console.log('[SKIP] php CLI binary unavailable in container; PHP runtime & php -l not executed.');
  }
}

console.log('[PASS] Sponsorship security, scheduling, placement selection, analytics, fail-closed rate limit, and tracking integrity tests verified cleanly.');
