import type { Article } from '../types/blog';
import type { PublicAffiliateCatalogBundle } from '../types/affiliate';
import type { PublicSponsorshipBundle } from '../types/sponsorship';
import type {
  ArticleComment,
  CommunitySettings,
  NewsletterSource,
  NewsletterSubscriber,
  ReaderReadingHistoryEntry
} from '../types/community';
import {
  DEFAULT_COMMUNITY_SETTINGS,
  DEFAULT_NEWSLETTER_CONSENT_STATEMENT,
  MAX_PREFERRED_CATEGORIES,
  MAX_READING_LIST_ARTICLES,
  READER_HISTORY_COOLDOWN_MS
} from '../data/communityDefaults';
import { CATEGORY_HUBS, getCategoryHubByName } from '../data/categories';
import { sha256Hex } from './editorialApproval';
import { isPublicPublishedArticle } from './seo';
import { DEFAULT_AFFILIATE_SETTINGS } from '../data/affiliateDefaults';
import { resolveAffiliateOffersForProduct } from './affiliateSecurity';
import {
  isPlacementCurrentlyEligible,
  isSponsoredProductCurrentlyEligible
} from './sponsorshipSecurity';

const SAFE_ID_RX = /^[a-zA-Z0-9_-]{1,128}$/;
const EMAIL_RX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const SHA256_HEX_RX = /^[a-f0-9]{64}$/;

export const VALID_NEWSLETTER_SOURCES = new Set<NewsletterSource>([
  'modal',
  'footer',
  'account',
  'article'
]);

export function sanitizeCommunityId(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return SAFE_ID_RX.test(s) ? s : '';
}

export function isValidSha256Hex(raw: unknown): boolean {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return SHA256_HEX_RX.test(s);
}

/**
 * Strips any HTML tags, script/style payloads, dangerous schemes, and control characters
 * so user-submitted comments, profiles, and list titles are strictly plain text.
 */
export function sanitizePlainText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  let clean = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/(?:javascript|vbscript|data):/gi, '')
    .replace(/[\0\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (clean.length > maxLen) {
    clean = clean.slice(0, maxLen).trim();
  }
  return clean;
}

export function containsDangerousHtmlOrScript(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return /<\s*\/?\s*[a-z!][^>]*>|(?:javascript|vbscript|data):|on(?:error|load|click|mouseover|focus)\s*=/i.test(
    raw
  );
}

export function normalizeReaderDisplayName(raw: unknown, fallbackEmail?: string | null): string {
  const cleaned = sanitizePlainText(raw, 80).replace(/\s+/g, ' ');
  if (cleaned.length >= 2) return cleaned;
  const emailLocal =
    typeof fallbackEmail === 'string' && fallbackEmail.includes('@')
      ? sanitizePlainText(fallbackEmail.split('@')[0], 40)
      : '';
  if (emailLocal.length >= 2) return emailLocal;
  return 'EIRVAN Reader';
}

export function normalizePreferredCategories(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const validSet = new Set(CATEGORY_HUBS.map(h => h.name));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const hub = getCategoryHubByName(item);
    const name = validSet.has(hub.name) ? hub.name : sanitizePlainText(item, 48);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
    if (out.length >= MAX_PREFERRED_CATEGORIES) break;
  }
  return out;
}

export function normalizeReadingListArticleIds(
  raw: unknown,
  maxItems = MAX_READING_LIST_ARTICLES
): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const clean = sanitizeCommunityId(item);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function canSubmitReplyToComment(
  parentComment: Pick<ArticleComment, 'status' | 'parentCommentId'> | null | undefined,
  allowReplies = true
): { allowed: boolean; reason?: string } {
  if (!allowReplies) {
    return { allowed: false, reason: 'Nested replies are currently disabled.' };
  }
  if (!parentComment) {
    return { allowed: false, reason: 'Parent comment was not found.' };
  }
  if (parentComment.status !== 'approved') {
    return { allowed: false, reason: 'Replies are only permitted on approved comments.' };
  }
  if (parentComment.parentCommentId) {
    return {
      allowed: false,
      reason: 'Only 1-level replies are supported; reply directly to the parent comment.'
    };
  }
  return { allowed: true };
}

export function shouldRecordReaderHistoryVisit(
  lastViewedAtIso: string | undefined | null,
  nowMs: number = Date.now(),
  cooldownMs: number = READER_HISTORY_COOLDOWN_MS
): boolean {
  if (!lastViewedAtIso || typeof lastViewedAtIso !== 'string') return true;
  const parsed = Date.parse(lastViewedAtIso);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed >= cooldownMs;
}

export function resolveSavedArticlesWithLiveCatalog<
  T extends { articleId: string }
>(
  entries: T[],
  allArticles: Article[],
  nowMs: number = Date.now()
): { validEntries: T[]; liveArticles: Article[]; staleArticleIds: string[] } {
  const publishedMap = new Map<string, Article>();
  for (const art of allArticles) {
    if (isPublicPublishedArticle(art, nowMs)) {
      publishedMap.set(art.id, art);
    }
  }

  const validEntries: T[] = [];
  const liveArticles: Article[] = [];
  const staleArticleIds: string[] = [];

  for (const entry of entries) {
    const match = publishedMap.get(entry.articleId);
    if (match) {
      validEntries.push(entry);
      liveArticles.push(match);
    } else {
      staleArticleIds.push(entry.articleId);
    }
  }

  return { validEntries, liveArticles, staleArticleIds };
}

export function resolveArticleIdsAgainstLiveCatalog(
  articleIds: string[],
  allArticles: Article[],
  nowMs: number = Date.now()
): { validIds: string[]; articles: Article[]; staleIds: string[] } {
  const publishedMap = new Map<string, Article>();
  for (const art of allArticles) {
    if (isPublicPublishedArticle(art, nowMs)) {
      publishedMap.set(art.id, art);
    }
  }
  const validIds: string[] = [];
  const articles: Article[] = [];
  const staleIds: string[] = [];
  for (const id of articleIds) {
    const art = publishedMap.get(id);
    if (art) {
      validIds.push(id);
      articles.push(art);
    } else {
      staleIds.push(id);
    }
  }
  return { validIds, articles, staleIds };
}

export function validateNewsletterEmail(rawEmail: unknown): {
  valid: boolean;
  email: string;
  emailHash: string;
  reason?: string;
} {
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  if (
    email.length < 5 ||
    email.length > 254 ||
    email.includes('..') ||
    /[\r\n\0]/.test(email) ||
    !EMAIL_RX.test(email)
  ) {
    return {
      valid: false,
      email: '',
      emailHash: '',
      reason: 'Please enter a valid email address (e.g. reader@domain.com).'
    };
  }
  return {
    valid: true,
    email,
    emailHash: sha256Hex(email)
  };
}

export function computeNewsletterSubscriberId(email: string): string {
  return sha256Hex(email.trim().toLowerCase());
}

export function validateCommentSubmission(input: {
  body: unknown;
  articleId: unknown;
  authorUid: unknown;
  authorDisplayName: unknown;
  settings?: CommunitySettings;
  parentCommentId?: unknown;
  parentComment?: ArticleComment | null;
}): {
  valid: boolean;
  cleanBody: string;
  cleanDisplayName: string;
  cleanParentId?: string;
  reason?: string;
} {
  const settings = input.settings || DEFAULT_COMMUNITY_SETTINGS;
  if (!settings.commentsEnabled) {
    return {
      valid: false,
      cleanBody: '',
      cleanDisplayName: '',
      reason: 'Article comments are currently paused by editorial settings.'
    };
  }
  const articleId = sanitizeCommunityId(input.articleId);
  const authorUid = sanitizeCommunityId(input.authorUid);
  if (!articleId || !authorUid) {
    return {
      valid: false,
      cleanBody: '',
      cleanDisplayName: '',
      reason: 'Valid article and signed-in reader identity are required.'
    };
  }

  const rawBody = typeof input.body === 'string' ? input.body : '';
  if (containsDangerousHtmlOrScript(rawBody)) {
    return {
      valid: false,
      cleanBody: '',
      cleanDisplayName: '',
      reason: 'HTML markup, scripts, and active links are not permitted inside comments.'
    };
  }
  const maxLen = Math.min(2000, Math.max(100, settings.maxCommentLength || 1500));
  const cleanBody = sanitizePlainText(rawBody, maxLen);
  if (cleanBody.length < 3) {
    return {
      valid: false,
      cleanBody: '',
      cleanDisplayName: '',
      reason: 'Comment must contain at least 3 characters of plain text.'
    };
  }
  if (rawBody.trim().length > maxLen) {
    return {
      valid: false,
      cleanBody: '',
      cleanDisplayName: '',
      reason: `Comment exceeds the maximum length of ${maxLen} characters.`
    };
  }

  let cleanParentId: string | undefined;
  if (input.parentCommentId) {
    const pid = sanitizeCommunityId(input.parentCommentId);
    if (!pid) {
      return {
        valid: false,
        cleanBody: '',
        cleanDisplayName: '',
        reason: 'Invalid parent comment identifier.'
      };
    }
    const replyCheck = canSubmitReplyToComment(input.parentComment, settings.allowReplies);
    if (!replyCheck.allowed) {
      return {
        valid: false,
        cleanBody: '',
        cleanDisplayName: '',
        reason: replyCheck.reason
      };
    }
    cleanParentId = pid;
  }

  return {
    valid: true,
    cleanBody,
    cleanDisplayName: normalizeReaderDisplayName(input.authorDisplayName),
    ...(cleanParentId ? { cleanParentId } : {})
  };
}

export function normalizeCommunitySettings(raw: unknown): CommunitySettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const maxLenRaw = Number(obj.maxCommentLength);
  return {
    id: 'global',
    commentsEnabled:
      typeof obj.commentsEnabled === 'boolean'
        ? obj.commentsEnabled
        : DEFAULT_COMMUNITY_SETTINGS.commentsEnabled,
    requireVerifiedEmailForComments:
      typeof obj.requireVerifiedEmailForComments === 'boolean'
        ? obj.requireVerifiedEmailForComments
        : DEFAULT_COMMUNITY_SETTINGS.requireVerifiedEmailForComments,
    allowReplies:
      typeof obj.allowReplies === 'boolean'
        ? obj.allowReplies
        : DEFAULT_COMMUNITY_SETTINGS.allowReplies,
    maxCommentLength:
      Number.isFinite(maxLenRaw) && maxLenRaw >= 100 && maxLenRaw <= 2000
        ? Math.round(maxLenRaw)
        : DEFAULT_COMMUNITY_SETTINGS.maxCommentLength,
    newsletterEnabled:
      typeof obj.newsletterEnabled === 'boolean'
        ? obj.newsletterEnabled
        : DEFAULT_COMMUNITY_SETTINGS.newsletterEnabled,
    smtpConfigured:
      typeof obj.smtpConfigured === 'boolean'
        ? obj.smtpConfigured
        : DEFAULT_COMMUNITY_SETTINGS.smtpConfigured,
    consentStatement:
      sanitizePlainText(obj.consentStatement, 300) || DEFAULT_NEWSLETTER_CONSENT_STATEMENT,
    updatedAt:
      sanitizePlainText(obj.updatedAt, 64) || DEFAULT_COMMUNITY_SETTINGS.updatedAt
  };
}

/**
 * Prevents CSV / Excel / Google Sheets formula injection by neutralizing leading trigger chars (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(raw: unknown): string {
  const str = raw == null ? '' : String(raw).replace(/[\0\x0B\x0C]/g, '');
  const trimmedStart = str.replace(/^[\x00-\x20]+/, '');
  const safe = /^[=+\-@\t\r]/.test(str) || /^[=+\-@]/.test(trimmedStart) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSubscribersCsv(subscribers: NewsletterSubscriber[]): string {
  const headers = [
    'id',
    'email',
    'status',
    'verified',
    'consentGranted',
    'source',
    'preferredTopics',
    'confirmedAt',
    'unsubscribedAt',
    'createdAt'
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const sub of subscribers) {
    lines.push(
      [
        sub.id,
        sub.email,
        sub.status,
        String(Boolean(sub.verified)),
        String(Boolean(sub.consentGranted)),
        sub.source,
        (sub.preferredTopics || []).join(' | '),
        sub.confirmedAt || '',
        sub.unsubscribedAt || '',
        sub.createdAt
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

export function computePersonalizedRecommendations(params: {
  articles: Article[];
  preferredCategories: string[];
  history: ReaderReadingHistoryEntry[];
  bookmarkedArticleIds: string[];
  affiliateData: PublicAffiliateCatalogBundle | null;
  sponsorshipData: PublicSponsorshipBundle | null;
  nowMs?: number;
}) {
  const nowMs = params.nowMs ?? Date.now();
  const preferredSet = new Set(params.preferredCategories.map(c => getCategoryHubByName(c).name));
  const historyCategoryWeights = new Map<string, number>();
  for (const h of params.history) {
    const cat = getCategoryHubByName(h.category).name;
    historyCategoryWeights.set(cat, (historyCategoryWeights.get(cat) || 0) + Math.max(1, h.viewCount));
  }

  const readIds = new Set(params.history.map(h => h.articleId));
  const bookmarkedSet = new Set(params.bookmarkedArticleIds);

  const published = params.articles.filter(a => isPublicPublishedArticle(a, nowMs));
  const scoredArticles = published
    .filter(a => !bookmarkedSet.has(a.id))
    .map(art => {
      const cat = getCategoryHubByName(art.category).name;
      let score = 0;
      if (preferredSet.has(cat)) score += 30;
      score += Math.min(20, (historyCategoryWeights.get(cat) || 0) * 4);
      if (!readIds.has(art.id)) score += 10;
      if (art.isFeatured) score += 4;
      if (art.isTrending) score += 3;
      return { article: art, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (
        Date.parse(b.article.publishedAt || b.article.updatedAt) -
        Date.parse(a.article.publishedAt || a.article.updatedAt)
      );
    })
    .slice(0, 4)
    .map(x => x.article);

  const activeCategoryScope = new Set<string>([
    ...preferredSet,
    ...Array.from(historyCategoryWeights.keys())
  ]);

  const affSettings = params.affiliateData?.settings || DEFAULT_AFFILIATE_SETTINGS;
  const affiliateRecommendations = (params.affiliateData?.products || [])
    .filter(p => p.status === 'published')
    .map(product => {
      const offers = resolveAffiliateOffersForProduct({
        productId: product.id,
        offers: params.affiliateData!.offers,
        platforms: params.affiliateData!.platforms,
        settings: affSettings
      });
      if (offers.length === 0) return null;
      const matchesTopic = product.categories.some(c =>
        activeCategoryScope.has(getCategoryHubByName(c).name)
      );
      const score = (matchesTopic ? 20 : 0) + (product.featured ? 10 : 0);
      return { product, offers, score };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const campMap = new Map(
    (params.sponsorshipData?.campaigns || []).map(c => [c.id, c])
  );
  const eligiblePlacements = (params.sponsorshipData?.placements || []).filter(plc =>
    isPlacementCurrentlyEligible(plc, campMap, nowMs, params.sponsorshipData?.settings)
  );
  const eligibleSponsoredProducts = (params.sponsorshipData?.sponsoredProducts || []).filter(sp =>
    isSponsoredProductCurrentlyEligible(sp, campMap, nowMs, params.sponsorshipData?.settings)
  );

  const prioritizedPlacements = [...eligiblePlacements]
    .sort((a, b) => {
      const aMatch = a.targetCategory && activeCategoryScope.has(getCategoryHubByName(a.targetCategory).name) ? 1 : 0;
      const bMatch = b.targetCategory && activeCategoryScope.has(getCategoryHubByName(b.targetCategory).name) ? 1 : 0;
      if (bMatch !== aMatch) return bMatch - aMatch;
      return b.priority - a.priority || a.displayOrder - b.displayOrder;
    })
    .slice(0, 2);

  return {
    recommendedArticles: scoredArticles,
    affiliateRecommendations,
    sponsoredPlacements: prioritizedPlacements,
    sponsoredProducts: eligibleSponsoredProducts.slice(0, 2)
  };
}

export interface CommunityEngagementAnalytics {
  commentApprovalRatePct: number;
  decidedCommentsCount: number;
  topDiscussedArticles: Array<{
    articleId: string;
    articleTitle: string;
    approvedCount: number;
    pendingCount: number;
  }>;
  newsletterBySource: Array<{
    source: NewsletterSource;
    count: number;
  }>;
  topReaderTopics: Array<{
    topic: string;
    readerCount: number;
  }>;
}

export function computeCommunityAnalytics(params: {
  comments: ArticleComment[];
  subscribers: NewsletterSubscriber[];
  preferredCategoryLists: string[][];
}): CommunityEngagementAnalytics {
  const approvedCount = params.comments.filter(c => c.status === 'approved').length;
  const rejectedCount = params.comments.filter(c => c.status === 'rejected').length;
  const decidedCommentsCount = approvedCount + rejectedCount;
  const commentApprovalRatePct =
    decidedCommentsCount > 0 ? Math.round((approvedCount / decidedCommentsCount) * 100) : 0;

  const articleBuckets = new Map<
    string,
    { articleId: string; articleTitle: string; approvedCount: number; pendingCount: number }
  >();
  for (const c of params.comments) {
    const entry = articleBuckets.get(c.articleId) || {
      articleId: c.articleId,
      articleTitle: c.articleTitle || c.articleSlug || c.articleId,
      approvedCount: 0,
      pendingCount: 0
    };
    if (c.status === 'approved') entry.approvedCount += 1;
    if (c.status === 'pending') entry.pendingCount += 1;
    articleBuckets.set(c.articleId, entry);
  }
  const topDiscussedArticles = Array.from(articleBuckets.values())
    .filter(a => a.approvedCount + a.pendingCount > 0)
    .sort((a, b) => b.approvedCount + b.pendingCount - (a.approvedCount + a.pendingCount))
    .slice(0, 5);

  const sourceCounts = new Map<NewsletterSource, number>([
    ['modal', 0],
    ['footer', 0],
    ['account', 0],
    ['article', 0]
  ]);
  for (const sub of params.subscribers) {
    if (sub.status === 'unsubscribed') continue;
    const src = VALID_NEWSLETTER_SOURCES.has(sub.source) ? sub.source : 'footer';
    sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
  }
  const newsletterBySource = Array.from(sourceCounts.entries()).map(([source, count]) => ({
    source,
    count
  }));

  const topicCounts = new Map<string, number>();
  for (const cats of params.preferredCategoryLists) {
    for (const rawTopic of cats) {
      const cleanTopic = sanitizePlainText(rawTopic, 48);
      if (!cleanTopic) continue;
      topicCounts.set(cleanTopic, (topicCounts.get(cleanTopic) || 0) + 1);
    }
  }
  const topReaderTopics = Array.from(topicCounts.entries())
    .map(([topic, readerCount]) => ({ topic, readerCount }))
    .sort((a, b) => b.readerCount - a.readerCount)
    .slice(0, 6);

  return {
    commentApprovalRatePct,
    decidedCommentsCount,
    topDiscussedArticles,
    newsletterBySource,
    topReaderTopics
  };
}

export const READER_SESSION_HINT_KEY = 'eirvan_reader_hint_v1';

export function setReaderSessionHint(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      localStorage.setItem(READER_SESSION_HINT_KEY, '1');
    } else {
      localStorage.removeItem(READER_SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function hasReaderSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(localStorage.getItem(READER_SESSION_HINT_KEY));
  } catch {
    return false;
  }
}


