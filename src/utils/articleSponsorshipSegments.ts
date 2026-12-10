import type { ArticleInteractiveTool } from '../types/blog';
import type { ArticleAffiliateSection } from '../types/affiliate';
import type { AdPlacementConfig } from '../types/advertising';
import type {
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipGlobalSettings,
  SponsorshipPlacementSlot
} from '../types/sponsorship';
import { DEFAULT_SPONSORSHIP_SETTINGS } from '../data/sponsorshipDefaults';
import { splitHtmlIntoTopLevelBlocks } from './interactiveTools';
import {
  isSponsoredProductCurrentlyEligible,
  selectActivePlacementsForSlot
} from '../utils/sponsorshipSecurity';

export interface ArticleSponsorSlotItem {
  key: string;
  placement?: SponsoredPlacement;
  product?: SponsoredProduct;
  campaign?: SponsorshipCampaign;
  slot: SponsorshipPlacementSlot;
  headingId?: string;
}

export type ArticleRenderSegment =
  | { type: 'html'; key: string; html: string }
  | { type: 'tool'; key: string; tool: ArticleInteractiveTool }
  | { type: 'affiliate'; key: string; section: ArticleAffiliateSection }
  | { type: 'sponsor'; key: string; item: ArticleSponsorSlotItem }
  | { type: 'ad'; key: string; placement: AdPlacementConfig };

export function computeEffectiveArticleSponsorItems(options: {
  articleId: string;
  articleCategory?: string;
  placements?: SponsoredPlacement[];
  campaigns?: SponsorshipCampaign[];
  sponsoredProducts?: SponsoredProduct[];
  settings?: SponsorshipGlobalSettings;
  nowMs?: number;
}): ArticleSponsorSlotItem[] {
  const settings = options.settings || DEFAULT_SPONSORSHIP_SETTINGS;
  if (!settings.enableArticlePlacements) return [];

  const placements = options.placements || [];
  const campaigns = options.campaigns || [];
  const sponsoredProducts = options.sponsoredProducts || [];
  const campMap = new Map(campaigns.map(c => [c.id, c]));
  const nowMs = options.nowMs ?? Date.now();

  const articleSlots: SponsorshipPlacementSlot[] = [
    'article-top',
    'article-after-intro',
    'article-middle',
    'article-after-heading',
    'article-before-sources',
    'article-bottom'
  ];

  const items: ArticleSponsorSlotItem[] = [];
  const coveredProductIds = new Set<string>();

  for (const slot of articleSlots) {
    const selected = selectActivePlacementsForSlot({
      placements,
      campaigns,
      slot,
      articleId: options.articleId,
      category: options.articleCategory,
      settings,
      nowMs
    });

    selected.forEach(plc => {
      if (plc.sponsoredProductId) coveredProductIds.add(plc.sponsoredProductId);
      const linkedProduct = plc.sponsoredProductId
        ? sponsoredProducts.find(sp => sp.id === plc.sponsoredProductId)
        : undefined;
      items.push({
        key: `sp-plc-${plc.id}`,
        placement: plc,
        product: linkedProduct,
        campaign: campMap.get(plc.campaignId),
        slot,
        headingId: plc.headingId
      });
    });
  }

  for (const sp of sponsoredProducts) {
    if (coveredProductIds.has(sp.id)) continue;
    if (!isSponsoredProductCurrentlyEligible(sp, campMap, nowMs, settings)) continue;
    const camp = campMap.get(sp.campaignId);
    if (!camp || !camp.associatedArticleIds.includes(options.articleId)) continue;
    const matchedSlot = articleSlots.find(s => sp.placementSlots.includes(s));
    if (!matchedSlot) continue;

    items.push({
      key: `sp-prod-${sp.id}`,
      product: sp,
      campaign: camp,
      slot: matchedSlot
    });
  }

  return items;
}

export function buildArticleBodyWithMonetizationSegments(options: {
  sanitizedHtml: string;
  tools?: ArticleInteractiveTool[];
  affiliateSections?: ArticleAffiliateSection[];
  sponsorItems?: ArticleSponsorSlotItem[];
  displayAdPlacements?: AdPlacementConfig[];
  maxAdsPerArticle?: number;
}): {
  bodySegments: ArticleRenderSegment[];
  afterSourcesTools: ArticleInteractiveTool[];
  afterSourcesAffiliateSections: ArticleAffiliateSection[];
  afterSourcesSponsorItems: ArticleSponsorSlotItem[];
  afterSourcesDisplayAds: AdPlacementConfig[];
  hasRenderableAffiliateSections: boolean;
} {
  const enabledTools = (options.tools || []).filter(t => t && t.isEnabled !== false);
  const enabledAffiliates = (options.affiliateSections || []).filter(
    s => s && s.isEnabled !== false && s.productIds.length > 0
  );
  const sponsorItems = options.sponsorItems || [];

  const maxAds =
    typeof options.maxAdsPerArticle === 'number' && options.maxAdsPerArticle >= 0
      ? options.maxAdsPerArticle
      : 3;

  const uniqueAds: AdPlacementConfig[] = [];
  const seenAdIds = new Set<string>();
  for (const ad of options.displayAdPlacements || []) {
    if (!ad || !ad.id || seenAdIds.has(ad.id)) continue;
    if (uniqueAds.length >= maxAds) break;
    seenAdIds.add(ad.id);
    uniqueAds.push(ad);
  }

  const afterSourcesTools = enabledTools.filter(t => t.position === 'bottom');
  const afterSourcesAffiliateSections = enabledAffiliates.filter(s => s.placement === 'bottom');
  const afterSourcesSponsorItems = sponsorItems.filter(i => i.slot === 'article-bottom');
  const afterSourcesDisplayAds = uniqueAds.filter(a => a.placementType === 'article-after-content');

  const inBodyTools = enabledTools.filter(t => t.position !== 'bottom');
  const inBodyAffiliates = enabledAffiliates.filter(s => s.placement !== 'bottom');
  const inBodySponsors = sponsorItems.filter(i => i.slot !== 'article-bottom');
  const inBodyDisplayAds = uniqueAds.filter(a => a.placementType !== 'article-after-content');

  const hasRenderableAffiliateSections = enabledAffiliates.length > 0;

  if (
    inBodyTools.length === 0 &&
    inBodyAffiliates.length === 0 &&
    inBodySponsors.length === 0 &&
    inBodyDisplayAds.length === 0
  ) {
    return {
      bodySegments: options.sanitizedHtml.trim()
        ? [{ type: 'html', key: 'body-all', html: options.sanitizedHtml }]
        : [],
      afterSourcesTools,
      afterSourcesAffiliateSections,
      afterSourcesSponsorItems,
      afterSourcesDisplayAds,
      hasRenderableAffiliateSections
    };
  }

  const blocks = splitHtmlIntoTopLevelBlocks(options.sanitizedHtml);
  const firstParaIdx = blocks.findIndex(b => /^<p[\s>]/i.test(b));
  const afterIntroIdx = firstParaIdx >= 0 ? firstParaIdx : 0;
  const middleIdx = Math.max(0, Math.floor((blocks.length - 1) / 2));

  type AttachedItem =
    | { kind: 'tool'; tool: ArticleInteractiveTool }
    | { kind: 'affiliate'; section: ArticleAffiliateSection }
    | { kind: 'sponsor'; item: ArticleSponsorSlotItem }
    | { kind: 'ad'; placement: AdPlacementConfig };

  const afterBlock = new Map<number, AttachedItem[]>();
  const pushAfterBlock = (idx: number, entry: AttachedItem) => {
    const safeIdx = Math.max(0, Math.min(blocks.length - 1, idx));
    const list = afterBlock.get(safeIdx) || [];
    list.push(entry);
    afterBlock.set(safeIdx, list);
  };

  const resolveHeadingInsertIdx = (headingId?: string): number => {
    const targetId = (headingId || '').trim().toLowerCase();
    let matchedIdx = -1;
    if (targetId) {
      matchedIdx = blocks.findIndex(b => {
        const idMatch = b.match(/^<h[23][^>]*\bid=["']([^"']+)["']/i);
        return idMatch ? idMatch[1].trim().toLowerCase() === targetId : false;
      });
    }
    if (matchedIdx >= 0) {
      const nextBlock = blocks[matchedIdx + 1];
      return nextBlock && /^<p[\s>]/i.test(nextBlock) ? matchedIdx + 1 : matchedIdx;
    }
    return Math.max(0, blocks.length - 1);
  };

  if (blocks.length > 0) {
    inBodyTools.forEach(t => {
      if (t.position === 'after-intro') pushAfterBlock(afterIntroIdx, { kind: 'tool', tool: t });
      else if (t.position === 'middle') pushAfterBlock(middleIdx, { kind: 'tool', tool: t });
      else if (t.position === 'after-heading') {
        pushAfterBlock(resolveHeadingInsertIdx(t.headingId), { kind: 'tool', tool: t });
      }
    });
    inBodyAffiliates.forEach(s => {
      if (s.placement === 'after-intro') pushAfterBlock(afterIntroIdx, { kind: 'affiliate', section: s });
      else if (s.placement === 'middle') pushAfterBlock(middleIdx, { kind: 'affiliate', section: s });
      else if (s.placement === 'after-heading') {
        pushAfterBlock(resolveHeadingInsertIdx(s.headingId), { kind: 'affiliate', section: s });
      }
    });
    inBodySponsors.forEach(item => {
      if (item.slot === 'article-after-intro') pushAfterBlock(afterIntroIdx, { kind: 'sponsor', item });
      else if (item.slot === 'article-middle') pushAfterBlock(middleIdx, { kind: 'sponsor', item });
      else if (item.slot === 'article-after-heading') {
        pushAfterBlock(resolveHeadingInsertIdx(item.headingId), { kind: 'sponsor', item });
      }
    });
    inBodyDisplayAds.forEach(placement => {
      if (placement.placementType === 'article-after-intro') {
        pushAfterBlock(afterIntroIdx, { kind: 'ad', placement });
      } else if (placement.placementType === 'article-in-content') {
        pushAfterBlock(middleIdx, { kind: 'ad', placement });
      } else if (placement.placementType === 'article-after-heading') {
        pushAfterBlock(resolveHeadingInsertIdx(placement.headingId), { kind: 'ad', placement });
      }
    });
  }

  const segments: ArticleRenderSegment[] = [];

  inBodyTools
    .filter(t => t.position === 'top')
    .forEach(t => segments.push({ type: 'tool', key: `tool-top-${t.id}`, tool: t }));
  inBodyAffiliates
    .filter(s => s.placement === 'top')
    .forEach(s => segments.push({ type: 'affiliate', key: `aff-top-${s.id}`, section: s }));
  inBodySponsors
    .filter(i => i.slot === 'article-top')
    .forEach(item => segments.push({ type: 'sponsor', key: `sp-top-${item.key}`, item }));
  inBodyDisplayAds
    .filter(a => a.placementType === 'article-top')
    .forEach(placement => segments.push({ type: 'ad', key: `ad-top-${placement.id}`, placement }));

  let htmlBuffer: string[] = [];
  const flushHtml = (suffix: string | number) => {
    if (htmlBuffer.length === 0) return;
    segments.push({ type: 'html', key: `html-${suffix}`, html: htmlBuffer.join('\n') });
    htmlBuffer = [];
  };

  blocks.forEach((blk, idx) => {
    htmlBuffer.push(blk);
    const attached = afterBlock.get(idx);
    if (attached && attached.length > 0) {
      flushHtml(idx);
      attached.forEach(entry => {
        if (entry.kind === 'tool') {
          segments.push({ type: 'tool', key: `tool-blk-${idx}-${entry.tool.id}`, tool: entry.tool });
        } else if (entry.kind === 'affiliate') {
          segments.push({
            type: 'affiliate',
            key: `aff-blk-${idx}-${entry.section.id}`,
            section: entry.section
          });
        } else if (entry.kind === 'sponsor') {
          segments.push({
            type: 'sponsor',
            key: `sp-blk-${idx}-${entry.item.key}`,
            item: entry.item
          });
        } else {
          segments.push({
            type: 'ad',
            key: `ad-blk-${idx}-${entry.placement.id}`,
            placement: entry.placement
          });
        }
      });
    }
  });
  flushHtml('tail');

  if (blocks.length === 0) {
    inBodyTools
      .filter(t => t.position !== 'top' && t.position !== 'before-sources')
      .forEach(t => segments.push({ type: 'tool', key: `tool-empty-${t.id}`, tool: t }));
    inBodyAffiliates
      .filter(s => s.placement !== 'top' && s.placement !== 'before-sources')
      .forEach(s => segments.push({ type: 'affiliate', key: `aff-empty-${s.id}`, section: s }));
    inBodySponsors
      .filter(i => i.slot !== 'article-top' && i.slot !== 'article-before-sources')
      .forEach(item => segments.push({ type: 'sponsor', key: `sp-empty-${item.key}`, item }));
    inBodyDisplayAds
      .filter(
        a => a.placementType !== 'article-top' && a.placementType !== 'article-before-conclusion'
      )
      .forEach(placement => segments.push({ type: 'ad', key: `ad-empty-${placement.id}`, placement }));
  }

  inBodyTools
    .filter(t => t.position === 'before-sources')
    .forEach(t => segments.push({ type: 'tool', key: `tool-end-${t.id}`, tool: t }));
  inBodyAffiliates
    .filter(s => s.placement === 'before-sources')
    .forEach(s => segments.push({ type: 'affiliate', key: `aff-end-${s.id}`, section: s }));
  inBodySponsors
    .filter(i => i.slot === 'article-before-sources')
    .forEach(item => segments.push({ type: 'sponsor', key: `sp-end-${item.key}`, item }));
  inBodyDisplayAds
    .filter(a => a.placementType === 'article-before-conclusion')
    .forEach(placement => segments.push({ type: 'ad', key: `ad-end-${placement.id}`, placement }));

  return {
    bodySegments: segments,
    afterSourcesTools,
    afterSourcesAffiliateSections,
    afterSourcesSponsorItems,
    afterSourcesDisplayAds,
    hasRenderableAffiliateSections
  };
}

