import type { Article, ArticleInteractiveTool } from '../types/blog';
import type {
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct,
  ArticleAffiliateSection
} from '../types/affiliate';
import { splitHtmlIntoTopLevelBlocks } from './interactiveTools';
import {
  normalizeAffiliateProduct,
  resolveAffiliateOffersForProduct
} from './affiliateSecurity';

export type EnrichedArticleSegment =
  | { type: 'html'; key: string; html: string }
  | { type: 'tool'; key: string; tool: ArticleInteractiveTool }
  | { type: 'affiliate'; key: string; section: ArticleAffiliateSection };

export function computeEffectiveArticleAffiliateSections(options: {
  article: Pick<Article, 'id' | 'affiliateSections'>;
  affiliateProducts?: AffiliateProduct[];
  offers?: AffiliateOffer[];
  platforms?: AffiliatePlatform[];
  settings?: AffiliateGlobalSettings;
  includeDraftsForPreview?: boolean;
}): ArticleAffiliateSection[] {
  const explicit = (options.article.affiliateSections || []).filter(
    s => s && (options.includeDraftsForPreview || s.isEnabled !== false) && s.productIds.length > 0
  );

  const coveredProductIds = new Set<string>();
  explicit.forEach(sec => sec.productIds.forEach(pid => coveredProductIds.add(pid)));

  const assignedExtras = (options.affiliateProducts || []).filter(p => {
    if (!p || !Array.isArray(p.assignedArticleIds)) return false;
    if (!options.includeDraftsForPreview && p.status !== 'published') return false;
    if (!p.assignedArticleIds.includes(options.article.id)) return false;
    return !coveredProductIds.has(p.id);
  });

  // Only include sections that have at least one renderable product with an active offer when catalog data is provided
  const hasCatalog = Boolean(options.affiliateProducts && options.affiliateProducts.length > 0);
  const filteredExplicit = hasCatalog
    ? explicit.filter(sec =>
        sec.productIds.some(pid => {
          const prod = options.affiliateProducts?.find(p => p.id === pid);
          if (!prod) return false;
          if (!options.includeDraftsForPreview && prod.status !== 'published') return false;
          if (!options.offers || !options.platforms || !options.settings) return true;
          return (
            resolveAffiliateOffersForProduct({
              productId: prod.id,
              offers: options.offers,
              platforms: options.platforms,
              settings: options.settings
            }).length > 0
          );
        })
      )
    : [];

  const result = [...filteredExplicit];

  if (assignedExtras.length > 0) {
    const validExtras =
      options.offers && options.platforms && options.settings
        ? assignedExtras.filter(
            p =>
              resolveAffiliateOffersForProduct({
                productId: p.id,
                offers: options.offers!,
                platforms: options.platforms!,
                settings: options.settings!
              }).length > 0
          )
        : assignedExtras;

    if (validExtras.length > 0) {
      result.push({
        id: `auto-assigned-${options.article.id}`,
        title: options.settings?.defaultRecommendationLabel || 'Recommended Gear',
        productIds: validExtras.map(p => normalizeAffiliateProduct(p)?.id || p.id),
        placement: 'before-sources',
        isEnabled: true,
        createdAt: validExtras[0].createdAt,
        updatedAt: validExtras[0].updatedAt
      });
    }
  }

  return result;
}

export function buildArticleBodyWithAffiliateSegments(
  sanitizedHtml: string,
  tools: ArticleInteractiveTool[] | undefined,
  affiliateSections: ArticleAffiliateSection[] | undefined
): {
  bodySegments: EnrichedArticleSegment[];
  afterSourcesTools: ArticleInteractiveTool[];
  afterSourcesAffiliateSections: ArticleAffiliateSection[];
  hasRenderableAffiliateSections: boolean;
} {
  const enabledTools = (tools || []).filter(t => t && t.isEnabled !== false);
  const enabledAffiliates = (affiliateSections || []).filter(
    s => s && s.isEnabled !== false && s.productIds.length > 0
  );

  const afterSourcesTools = enabledTools.filter(t => t.position === 'bottom');
  const afterSourcesAffiliateSections = enabledAffiliates.filter(s => s.placement === 'bottom');
  const inBodyTools = enabledTools.filter(t => t.position !== 'bottom');
  const inBodyAffiliates = enabledAffiliates.filter(s => s.placement !== 'bottom');

  const hasRenderableAffiliateSections = enabledAffiliates.length > 0;

  if (inBodyTools.length === 0 && inBodyAffiliates.length === 0) {
    return {
      bodySegments: sanitizedHtml.trim()
        ? [{ type: 'html', key: 'body-all', html: sanitizedHtml }]
        : [],
      afterSourcesTools,
      afterSourcesAffiliateSections,
      hasRenderableAffiliateSections
    };
  }

  const blocks = splitHtmlIntoTopLevelBlocks(sanitizedHtml);

  const firstParaIdx = blocks.findIndex(b => /^<p[\s>]/i.test(b));
  const afterIntroIdx = firstParaIdx >= 0 ? firstParaIdx : 0;
  const middleIdx = Math.max(0, Math.floor((blocks.length - 1) / 2));

  type AttachedItem =
    | { kind: 'tool'; tool: ArticleInteractiveTool }
    | { kind: 'affiliate'; section: ArticleAffiliateSection };

  const afterBlock = new Map<number, AttachedItem[]>();
  const pushAfterBlock = (idx: number, item: AttachedItem) => {
    const safeIdx = Math.max(0, Math.min(blocks.length - 1, idx));
    const list = afterBlock.get(safeIdx) || [];
    list.push(item);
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
  }

  const segments: EnrichedArticleSegment[] = [];

  inBodyTools
    .filter(t => t.position === 'top')
    .forEach(t => segments.push({ type: 'tool', key: `tool-top-${t.id}`, tool: t }));
  inBodyAffiliates
    .filter(s => s.placement === 'top')
    .forEach(s => segments.push({ type: 'affiliate', key: `aff-top-${s.id}`, section: s }));

  let htmlBuffer: string[] = [];
  const flushHtml = (suffix: string | number) => {
    if (htmlBuffer.length === 0) return;
    segments.push({
      type: 'html',
      key: `html-${suffix}`,
      html: htmlBuffer.join('\n')
    });
    htmlBuffer = [];
  };

  blocks.forEach((blk, idx) => {
    htmlBuffer.push(blk);
    const attached = afterBlock.get(idx);
    if (attached && attached.length > 0) {
      flushHtml(idx);
      attached.forEach(entry => {
        if (entry.kind === 'tool') {
          segments.push({
            type: 'tool',
            key: `tool-blk-${idx}-${entry.tool.id}`,
            tool: entry.tool
          });
        } else {
          segments.push({
            type: 'affiliate',
            key: `aff-blk-${idx}-${entry.section.id}`,
            section: entry.section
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
  }

  inBodyTools
    .filter(t => t.position === 'before-sources')
    .forEach(t => segments.push({ type: 'tool', key: `tool-end-${t.id}`, tool: t }));
  inBodyAffiliates
    .filter(s => s.placement === 'before-sources')
    .forEach(s => segments.push({ type: 'affiliate', key: `aff-end-${s.id}`, section: s }));

  return {
    bodySegments: segments,
    afterSourcesTools,
    afterSourcesAffiliateSections,
    hasRenderableAffiliateSections
  };
}
