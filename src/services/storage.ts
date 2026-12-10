import { Article, PublicAdSlot, AdMetrics, AdMetricsLoadStatus, AdSlotConfig, VisitorAnalytics, MediaAsset, CategoryHubConfig } from '../types/blog';
import { AuthorProfile } from '../types/author';
import { PUBLIC_SEED_ARTICLES, DEFAULT_AD_SLOTS } from '../data/publicCatalog';
import { DEFAULT_CATEGORY_HUBS, normalizeCategoryName, sanitizeCategoryHub, setActiveCategoryHubs } from '../data/categories';
import { DEFAULT_AUTHORS, sanitizeAuthorProfile, setActiveAuthors } from '../data/authors';
import { getOptimizedImageUrl, isDeadLegacyFlatUploadPath, isPublicPublishedArticle } from '../utils/seo';
import { getArticlePath } from '../utils/router';
import { normalizeArticleTools } from '../utils/interactiveTools';
import { normalizeArticleAffiliateSections } from '../utils/affiliateSecurity';
import { normalizeArticleSponsorship } from '../utils/sponsorshipSecurity';
import { normalizeArticleAdvertising } from '../utils/advertisingSecurity';

const ARTICLES_KEY = 'cp_articles_v1';
const AD_SLOTS_KEY = 'cp_ad_slots_v1';
const AD_METRICS_KEY = 'cp_ad_metrics_v1';
const ANALYTICS_KEY = 'cp_analytics_v1';
const MEDIA_KEY = 'cp_media_v1';
const CATEGORIES_KEY = 'cp_categories_v1';
const AUTHORS_KEY = 'cp_authors_v1';

export function toPublicAdSlot(raw: any): PublicAdSlot {
  return {
    id: String(raw.id || ''),
    name: String(raw.name || ''),
    type: raw.type || 'native-card',
    dimensions: String(raw.dimensions || ''),
    sponsorName: String(raw.sponsorName || ''),
    headline: String(raw.headline || ''),
    tagline: String(raw.tagline || ''),
    ctaText: String(raw.ctaText || ''),
    ctaUrl: String(raw.ctaUrl || ''),
    badgeLabel: String(raw.badgeLabel || ''),
    ...(raw.imageUrl ? { imageUrl: String(raw.imageUrl) } : {}),
    isEnabled: Boolean(raw.isEnabled)
  };
}

/**
 * Clean session analytics starting from real zeros.
 * Avoids presenting synthetic traffic spikes or fabricated Search Console queries as production data.
 */
const INITIAL_ANALYTICS: VisitorAnalytics = {
  totalPageviews: 0,
  uniqueSessions: 0,
  avgDwellSeconds: 0,
  totalDwellSeconds: 0,
  scrollMilestones: {
    milestone25: 0,
    milestone50: 0,
    milestone75: 0,
    milestone100: 0
  },
  scrollCounts: {
    milestone25: 0,
    milestone50: 0,
    milestone75: 0,
    milestone100: 0
  },
  topQueries: [],
  dailyViews: [
    { date: 'Mon', views: 0, adRevenue: 0 },
    { date: 'Tue', views: 0, adRevenue: 0 },
    { date: 'Wed', views: 0, adRevenue: 0 },
    { date: 'Thu', views: 0, adRevenue: 0 },
    { date: 'Fri', views: 0, adRevenue: 0 },
    { date: 'Sat', views: 0, adRevenue: 0 },
    { date: 'Sun', views: 0, adRevenue: 0 }
  ],
  adImpressions: 0,
  adClicks: 0,
  estimatedEarnings: 0
};

/**
 * Normalizes an article from local cache or Firestore so legacy categories,
 * old /article/ URLs, and /src/assets/images paths upgrade cleanly without trusting
 * missing or outdated human-review booleans.
 */
export function normalizeArticleRecord(raw: Article): Article {
  const {
    editorialNotes: _strippedEditorialNotes,
    tools: rawTools,
    affiliateSections: rawAffiliateSections,
    sponsorship: rawSponsorship,
    advertising: rawAdvertising,
    ...publicRaw
  } = raw;
  const category = normalizeCategoryName(publicRaw.category);
  const normalizedCanonical =
    publicRaw.canonicalUrl && publicRaw.canonicalUrl.includes('/articles/')
      ? publicRaw.canonicalUrl
      : `https://eirvan.com${getArticlePath(publicRaw.slug)}`;

  const featuredImage = getOptimizedImageUrl(publicRaw.featuredImage, 1200);
  const socialImage =
    publicRaw.socialImage && !isDeadLegacyFlatUploadPath(publicRaw.socialImage)
      ? publicRaw.socialImage
      : featuredImage;
  const sources = Array.isArray(publicRaw.sources) ? publicRaw.sources : [];
  const normalizedTools = normalizeArticleTools(rawTools);
  const normalizedAffiliateSections = normalizeArticleAffiliateSections(rawAffiliateSections);
  const normalizedSponsorship = normalizeArticleSponsorship(rawSponsorship);
  const normalizedAdvertising = normalizeArticleAdvertising(rawAdvertising);

  const views =
    typeof publicRaw.views === 'number' && Number.isFinite(publicRaw.views) && publicRaw.views >= 0
      ? Math.floor(publicRaw.views)
      : 0;

  return {
    ...publicRaw,
    category,
    canonicalUrl: normalizedCanonical,
    featuredImage,
    socialImage,
    sources,
    views,
    previousSlugs: publicRaw.previousSlugs || [],
    relatedArticleIds: publicRaw.relatedArticleIds || [],
    robotsDirective: publicRaw.robotsDirective || 'index, follow',
    ...(normalizedTools.length > 0 ? { tools: normalizedTools } : {}),
    ...(normalizedAffiliateSections.length > 0 ? { affiliateSections: normalizedAffiliateSections } : {}),
    ...(normalizedSponsorship ? { sponsorship: normalizedSponsorship } : {}),
    ...(normalizedAdvertising ? { advertising: normalizedAdvertising } : {})
  };
}

export function hasReactSsrRoot(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.getElementById('root')?.hasAttribute('data-react-ssr'));
}

export function getDefaultPublicAdSlots(): PublicAdSlot[] {
  return DEFAULT_AD_SLOTS.map(toPublicAdSlot);
}

export function getEmbeddedPublicCategories(): CategoryHubConfig[] {
  try {
    if (typeof document === 'undefined') return DEFAULT_CATEGORY_HUBS;
    const el = document.getElementById('__EIRVAN_PUBLIC_CATEGORIES__');
    if (!el || !el.textContent) return DEFAULT_CATEGORY_HUBS;
    const parsed = JSON.parse(el.textContent);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_CATEGORY_HUBS;
    const valid = parsed
      .map((item, idx) => sanitizeCategoryHub(item as Partial<CategoryHubConfig>, idx))
      .filter((item): item is CategoryHubConfig => Boolean(item));
    return valid.length > 0 ? setActiveCategoryHubs(valid) : DEFAULT_CATEGORY_HUBS;
  } catch {
    return DEFAULT_CATEGORY_HUBS;
  }
}

export function getEmbeddedPublicCatalog(): Article[] {
  try {
    if (typeof document === 'undefined') return PUBLIC_SEED_ARTICLES;
    const el = document.getElementById('__EIRVAN_PUBLIC_CATALOG__');
    if (!el || !el.textContent) return PUBLIC_SEED_ARTICLES;
    const parsed = JSON.parse(el.textContent);
    if (!Array.isArray(parsed) || parsed.length === 0) return PUBLIC_SEED_ARTICLES;

    const valid: Article[] = [];
    for (const item of parsed) {
      if (item && item.id) {
        const normalized = normalizeArticleRecord(item as Article);
        if (normalized.status === 'published' && isPublicPublishedArticle(normalized)) {
          valid.push(normalized);
        }
      }
    }
    return valid.length > 0
      ? valid.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      : PUBLIC_SEED_ARTICLES;
  } catch {
    return PUBLIC_SEED_ARTICLES;
  }
}

export function getEmbeddedPublicAuthors(): AuthorProfile[] {
  try {
    if (typeof document === 'undefined') return DEFAULT_AUTHORS;
    const el = document.getElementById('__EIRVAN_PUBLIC_AUTHORS__');
    if (!el || !el.textContent) return DEFAULT_AUTHORS;
    const parsed = JSON.parse(el.textContent);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_AUTHORS;
    const valid = parsed
      .map((item, idx) => sanitizeAuthorProfile(item as Partial<AuthorProfile>, idx))
      .filter((item): item is AuthorProfile => Boolean(item));
    return valid.length > 0 ? setActiveAuthors(valid) : DEFAULT_AUTHORS;
  } catch {
    return DEFAULT_AUTHORS;
  }
}

export function getEmbeddedPublicProducts(): import('../types/products').DigitalProduct[] {
  try {
    if (typeof document === 'undefined') return [];
    const el = document.getElementById('__EIRVAN_PUBLIC_PRODUCTS__');
    if (!el || !el.textContent) return [];
    const parsed = JSON.parse(el.textContent);
    if (!Array.isArray(parsed)) return [];
    const list: import('../types/products').DigitalProduct[] = [];
    for (const item of parsed) {
      if (item && typeof item.id === 'string' && item.status === 'published') {
        const cleanFiles = Array.isArray(item.files)
          ? item.files.map((f: any) => ({
              id: String(f.id || ''),
              fileName: String(f.fileName || ''),
              label: String(f.label || f.fileName || ''),
              format: f.format || 'pdf',
              mimeType: String(f.mimeType || 'application/pdf'),
              sizeBytes: Number(f.sizeBytes || 1),
              isSample: Boolean(f.isSample),
              isPrimary: Boolean(f.isPrimary),
              uploadedAt: String(f.uploadedAt || ''),
            }))
          : [];
        list.push({
          ...item,
          files: cleanFiles,
          downloadCount: typeof item.downloadCount === 'number' ? item.downloadCount : 0,
        });
      }
    }
    return list;
  } catch {
    return [];
  }
}

export const StorageService = {
  getCategories(): CategoryHubConfig[] {
    try {
      const raw = localStorage.getItem(CATEGORIES_KEY);
      if (!raw) {
        return getEmbeddedPublicCategories();
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return getEmbeddedPublicCategories();
      }
      const valid = parsed
        .map((item, idx) => sanitizeCategoryHub(item as Partial<CategoryHubConfig>, idx))
        .filter((item): item is CategoryHubConfig => Boolean(item));
      return valid.length > 0 ? setActiveCategoryHubs(valid) : getEmbeddedPublicCategories();
    } catch {
      return getEmbeddedPublicCategories();
    }
  },

  saveCategories(categories: CategoryHubConfig[]): CategoryHubConfig[] {
    const updated = setActiveCategoryHubs(categories);
    try {
      localStorage.setItem(CATEGORIES_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to save categories to localStorage', e);
    }
    return updated;
  },

  getAuthors(): AuthorProfile[] {
    try {
      const raw = localStorage.getItem(AUTHORS_KEY);
      if (!raw) {
        return getEmbeddedPublicAuthors();
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return getEmbeddedPublicAuthors();
      }
      const valid = parsed
        .map((item, idx) => sanitizeAuthorProfile(item as Partial<AuthorProfile>, idx))
        .filter((item): item is AuthorProfile => Boolean(item));
      return valid.length > 0 ? setActiveAuthors(valid) : getEmbeddedPublicAuthors();
    } catch {
      return getEmbeddedPublicAuthors();
    }
  },

  saveAuthors(authors: AuthorProfile[]): AuthorProfile[] {
    const updated = setActiveAuthors(authors);
    try {
      localStorage.setItem(AUTHORS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to save authors to localStorage', e);
    }
    return updated;
  },

  getArticles(): Article[] {
    this.getCategories();
    this.getAuthors();
    const embedded = getEmbeddedPublicCatalog();
    try {
      const raw = localStorage.getItem(ARTICLES_KEY);
      if (!raw) {
        return embedded;
      }
      const stored: Article[] = JSON.parse(raw);
      if (!Array.isArray(stored) || stored.length === 0) {
        return embedded;
      }

      const map = new Map<string, Article>();
      embedded.forEach(a => {
        if (a && a.id) map.set(a.id, a);
      });
      stored.forEach(a => {
        if (a && a.id) {
          const normalized = normalizeArticleRecord(a);
          // Drop unapproved cached articles from public local cache unless genuinely published
          if (normalized.status === 'published' && isPublicPublishedArticle(normalized)) {
            const existing = map.get(a.id);
            if (!existing) {
              map.set(a.id, normalized);
            } else {
              const existingTs = Date.parse(existing.updatedAt || existing.publishedAt || '') || 0;
              const storedTs = Date.parse(normalized.updatedAt || normalized.publishedAt || '') || 0;
              const winner = storedTs > existingTs ? normalized : existing;
              const other = storedTs > existingTs ? existing : normalized;
              const mergedContent =
                winner.contentHtml && winner.contentHtml.trim().length > 0
                  ? winner.contentHtml
                  : other.contentHtml;
              const useOtherDetails =
                (!winner.contentHtml || winner.contentHtml.trim().length === 0) &&
                Boolean(other.contentHtml && other.contentHtml.trim().length > 0);
              map.set(a.id, {
                ...winner,
                contentHtml: mergedContent,
                headings: useOtherDetails && other.headings ? other.headings : winner.headings,
                faqs: useOtherDetails && other.faqs ? other.faqs : winner.faqs,
                sources: useOtherDetails && other.sources?.length ? other.sources : winner.sources,
                changelog: useOtherDetails && other.changelog ? other.changelog : winner.changelog,
                views: Math.max(existing.views || 0, normalized.views || 0)
              });
            }
          }
        }
      });

      const result = Array.from(map.values()).sort(
        (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
      );
      return result.length > 0 ? result : embedded;
    } catch {
      return embedded;
    }
  },

  getArticlesSync(): Article[] {
    return this.getArticles();
  },

  saveArticles(articles: Article[]): void {
    try {
      localStorage.setItem(ARTICLES_KEY, JSON.stringify(articles));
    } catch (e) {
      console.warn('Failed to save articles to localStorage', e);
    }
  },

  getArticleBySlug(slug: string): Article | undefined {
    const clean = (slug || '').trim().toLowerCase();
    return this.getArticles().find(
      a => a.slug.toLowerCase() === clean || (a.previousSlugs || []).some(p => p.toLowerCase() === clean)
    );
  },

  saveArticle(article: Article): void {
    const normalized = normalizeArticleRecord(article);
    const list = this.getArticles();
    const index = list.findIndex(a => a.id === normalized.id);
    if (index >= 0) {
      const preservedViews = Math.max(list[index].views || 0, normalized.views || 0);
      list[index] = {
        ...normalized,
        views: preservedViews,
        updatedAt: new Date().toISOString()
      };
    } else {
      list.unshift({
        ...normalized,
        publishedAt: normalized.publishedAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
    this.saveArticles(list);
  },

  deleteArticle(id: string): void {
    const list = this.getArticles().filter(a => a.id !== id);
    this.saveArticles(list);
  },

  getAdSlots(): PublicAdSlot[] {
    try {
      const raw = localStorage.getItem(AD_SLOTS_KEY);
      if (!raw) {
        const cleanDefaults = DEFAULT_AD_SLOTS.map(toPublicAdSlot);
        localStorage.setItem(AD_SLOTS_KEY, JSON.stringify(cleanDefaults));
        return cleanDefaults;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return DEFAULT_AD_SLOTS.map(toPublicAdSlot);
      }
      // Always strip any legacy impressions/clicks fields from public cache and upgrade legacy sidebar demo placeholder
      let migrated = false;
      const normalized = parsed.map((rawSlot: any) => {
        const clean = toPublicAdSlot(rawSlot);
        if (
          clean.id === 'ad-sidebar-rectangle' &&
          clean.sponsorName === 'BioSynthetica Research' &&
          clean.ctaUrl === 'https://example.com/biosynthetica'
        ) {
          const updatedDefault = DEFAULT_AD_SLOTS.find(s => s.id === 'ad-sidebar-rectangle');
          if (updatedDefault) {
            migrated = true;
            return toPublicAdSlot(updatedDefault);
          }
        }
        return clean;
      });
      if (migrated) {
        localStorage.setItem(AD_SLOTS_KEY, JSON.stringify(normalized));
      }
      return normalized;
    } catch {
      return DEFAULT_AD_SLOTS.map(toPublicAdSlot);
    }
  },

  getAdSlotsSync(): PublicAdSlot[] {
    return this.getAdSlots();
  },

  saveAdSlots(slots: PublicAdSlot[]): void {
    try {
      const cleanSlots = slots.map(toPublicAdSlot);
      localStorage.setItem(AD_SLOTS_KEY, JSON.stringify(cleanSlots));
    } catch (e) {
      console.warn('Failed to save ad slots', e);
    }
  },

  getAdMetrics(): Record<string, AdMetrics> {
    try {
      const raw = localStorage.getItem(AD_METRICS_KEY);
      if (!raw) {
        return {};
      }
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : {};
    } catch {
      return {};
    }
  },

  saveAdMetricsFromFirestore(firestoreMetrics: Record<string, AdMetrics>): void {
    try {
      const current = this.getAdMetrics();
      const merged: Record<string, AdMetrics> = { ...current };
      for (const [slotId, metric] of Object.entries(firestoreMetrics)) {
        const hasImpressions = typeof metric.impressions === 'number';
        const hasClicks = typeof metric.clicks === 'number';
        const hasRevenue = typeof metric.revenue === 'number';
        merged[slotId] = {
          id: slotId,
          impressions: hasImpressions ? metric.impressions : null,
          clicks: hasClicks ? metric.clicks : null,
          impressionsStatus: hasImpressions ? 'actual' : 'missing',
          clicksStatus: hasClicks ? 'actual' : 'missing',
          revenue: hasRevenue ? metric.revenue : null,
          revenueStatus: hasRevenue ? 'actual' : 'missing',
          ...(!hasRevenue && typeof metric.estimatedRevenue === 'number'
            ? {
                estimatedRevenue: metric.estimatedRevenue,
                revenueEstimateStatus: 'estimated' as const,
                ...(metric.revenueEstimateFormula ? { revenueEstimateFormula: metric.revenueEstimateFormula } : {})
              }
            : {}),
          ...(metric.lastUpdated ? { lastUpdated: metric.lastUpdated } : {})
        };
      }
      localStorage.setItem(AD_METRICS_KEY, JSON.stringify(merged));
    } catch (e) {
      console.warn('Failed to cache Firestore ad metrics', e);
    }
  },

  getCombinedAdminAdSlots(
    firestoreMetrics?: Record<string, AdMetrics>,
    metricsLoadStatus: AdMetricsLoadStatus = 'ready'
  ): AdSlotConfig[] {
    const publicSlots = this.getAdSlots();
    return publicSlots.map(slot => {
      if (metricsLoadStatus === 'permission-denied' || metricsLoadStatus === 'unavailable' || metricsLoadStatus === 'loading') {
        return {
          ...slot,
          impressions: null,
          clicks: null,
          revenue: null,
          metricsStatus: metricsLoadStatus
        };
      }

      const metric = firestoreMetrics?.[slot.id];
      if (!metric) {
        return {
          ...slot,
          impressions: null,
          clicks: null,
          revenue: null,
          metricsStatus: 'missing'
        };
      }

      const hasImpressions = typeof metric.impressions === 'number';
      const hasClicks = typeof metric.clicks === 'number';
      const hasRevenue = typeof metric.revenue === 'number';

      return {
        ...slot,
        impressions: hasImpressions ? metric.impressions : null,
        clicks: hasClicks ? metric.clicks : null,
        impressionsStatus: hasImpressions ? 'actual' : 'missing',
        clicksStatus: hasClicks ? 'actual' : 'missing',
        revenue: hasRevenue ? metric.revenue : null,
        revenueStatus: hasRevenue ? 'actual' : 'missing',
        ...(!hasRevenue && typeof metric.estimatedRevenue === 'number'
          ? {
              estimatedRevenue: metric.estimatedRevenue,
              revenueEstimateStatus: 'estimated' as const,
              ...(metric.revenueEstimateFormula ? { revenueEstimateFormula: metric.revenueEstimateFormula } : {})
            }
          : {}),
        ...(metric.lastUpdated ? { lastUpdated: metric.lastUpdated } : {}),
        metricsStatus: 'available'
      };
    });
  },

  turnOffAllAds(): PublicAdSlot[] {
    const slots = this.getAdSlots();
    const updated = slots.map(s => ({ ...s, isEnabled: false }));
    this.saveAdSlots(updated);
    return updated;
  },

  turnOnAllAds(): PublicAdSlot[] {
    const slots = this.getAdSlots();
    const updated = slots.map(s => ({ ...s, isEnabled: true }));
    this.saveAdSlots(updated);
    return updated;
  },

  recordAdImpression(_slotId: string): void {
    const analytics = this.getAnalytics();
    analytics.adImpressions = (analytics.adImpressions || 0) + 1;
    analytics.estimatedEarnings = (analytics.estimatedEarnings || 0) + 0.0034;
    this.saveAnalytics(analytics);
  },

  recordAdClick(_slotId: string): void {
    const analytics = this.getAnalytics();
    analytics.adClicks = (analytics.adClicks || 0) + 1;
    analytics.estimatedEarnings = (analytics.estimatedEarnings || 0) + 0.45;
    this.saveAnalytics(analytics);
  },

  getAnalytics(): VisitorAnalytics {
    try {
      const raw = localStorage.getItem(ANALYTICS_KEY);
      if (!raw) {
        localStorage.setItem(ANALYTICS_KEY, JSON.stringify(INITIAL_ANALYTICS));
        return INITIAL_ANALYTICS;
      }
      const parsed = JSON.parse(raw);
      // Clear pre-upgrade legacy hardcoded seed baseline (48370 synthetic pageviews)
      if (parsed && parsed.totalPageviews >= 48370 && !parsed.sessionStartedAt) {
        localStorage.setItem(ANALYTICS_KEY, JSON.stringify(INITIAL_ANALYTICS));
        return INITIAL_ANALYTICS;
      }
      return parsed;
    } catch {
      return INITIAL_ANALYTICS;
    }
  },

  saveAnalytics(analytics: VisitorAnalytics): void {
    try {
      localStorage.setItem(ANALYTICS_KEY, JSON.stringify(analytics));
    } catch (e) {
      console.warn('Failed to save analytics', e);
    }
  },

  recordPageView(articleId?: string, options?: { deferRemote?: boolean }): Promise<void> {
    const analytics = this.getAnalytics();
    analytics.totalPageviews = (analytics.totalPageviews || 0) + 1;

    try {
      if (!sessionStorage.getItem('cp_session_active')) {
        sessionStorage.setItem('cp_session_active', '1');
        analytics.uniqueSessions = (analytics.uniqueSessions || 0) + 1;
      }
    } catch {}

    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const todayStr = days[new Date().getDay()];
    if (!analytics.dailyViews) analytics.dailyViews = [];
    const todayIndex = analytics.dailyViews.findIndex(d => d.date === todayStr);
    if (todayIndex >= 0) {
      analytics.dailyViews[todayIndex].views += 1;
    } else {
      analytics.dailyViews.push({ date: todayStr, views: 1, adRevenue: 0 });
    }

    this.saveAnalytics(analytics);

    if (articleId) {
      const articles = this.getArticles();
      const art = articles.find(a => a.id === articleId || a.slug === articleId);
      if (art) {
        art.views = (art.views || 0) + 1;
        this.saveArticles(articles);
      }
    }

    const dispatchRemote = () =>
      import('./firestore-rest')
        .then(({ incrementArticleViewRest, isAutomatedCrawler }) =>
          isAutomatedCrawler() ? Promise.resolve() : incrementArticleViewRest(articleId)
        )
        .catch(() => {});

    if (options?.deferRemote && typeof window !== 'undefined') {
      return new Promise<void>(resolve => {
        const run = () => {
          void dispatchRemote().finally(resolve);
        };
        const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
        if (typeof ric === 'function') {
          ric(run, { timeout: 1200 });
        } else {
          window.setTimeout(run, 1000);
        }
      });
    }

    return dispatchRemote();
  },

  recordDwellTime(seconds: number): void {
    if (seconds <= 0) return;
    const analytics = this.getAnalytics();
    const currentTotalDwell = (analytics.totalDwellSeconds || (analytics.avgDwellSeconds * analytics.totalPageviews)) + seconds;
    analytics.totalDwellSeconds = currentTotalDwell;
    analytics.avgDwellSeconds = Math.round(currentTotalDwell / Math.max(1, analytics.totalPageviews));
    this.saveAnalytics(analytics);
  },

  recordScrollMilestone(milestone: 25 | 50 | 75 | 100): void {
    const analytics = this.getAnalytics();
    if (!analytics.scrollCounts) {
      analytics.scrollCounts = {
        milestone25: 0,
        milestone50: 0,
        milestone75: 0,
        milestone100: 0
      };
    }

    const key = `milestone${milestone}` as keyof typeof analytics.scrollCounts;
    analytics.scrollCounts[key] = (analytics.scrollCounts[key] || 0) + 1;

    const total = Math.max(1, analytics.totalPageviews);
    analytics.scrollMilestones = {
      milestone25: Math.min(100, Math.round((analytics.scrollCounts.milestone25 / total) * 100)),
      milestone50: Math.min(100, Math.round((analytics.scrollCounts.milestone50 / total) * 100)),
      milestone75: Math.min(100, Math.round((analytics.scrollCounts.milestone75 / total) * 100)),
      milestone100: Math.min(100, Math.round((analytics.scrollCounts.milestone100 / total) * 100))
    };

    this.saveAnalytics(analytics);
  },

  recordSearchQuery(query: string): void {
    const normalized = query.toLowerCase().trim();
    if (!normalized || normalized.length < 2) return;
    const analytics = this.getAnalytics();
    if (!analytics.topQueries) analytics.topQueries = [];

    const existing = analytics.topQueries.find(q => q.query.toLowerCase() === normalized);
    if (existing) {
      existing.impressions += 1;
      existing.clicks += 1;
      existing.ctr = Math.min(100, Math.round((existing.clicks / Math.max(1, existing.impressions)) * 100 * 10) / 10);
    } else {
      analytics.topQueries.unshift({
        query: normalized,
        impressions: 1,
        clicks: 1,
        ctr: 100.0
      });
      if (analytics.topQueries.length > 10) {
        analytics.topQueries = analytics.topQueries.slice(0, 10);
      }
    }

    this.saveAnalytics(analytics);
  },

  resetTelemetryToZero(): VisitorAnalytics {
    try {
      sessionStorage.removeItem('cp_session_active');
    } catch {}

    const fresh: VisitorAnalytics = { ...INITIAL_ANALYTICS };
    this.saveAnalytics(fresh);

    return fresh;
  },

  toggleBookmark(articleId: string): boolean {
    const articles = this.getArticles();
    const art = articles.find(a => a.id === articleId);
    let newState = false;
    if (art) {
      art.isBookmarked = !art.isBookmarked;
      newState = art.isBookmarked;
      this.saveArticles(articles);
    }
    return newState;
  },

  recordReaction(articleId: string, type: 'helpful' | 'fire' | 'insightful'): { helpful: number; fire: number; insightful: number } {
    const articles = this.getArticles();
    const art = articles.find(a => a.id === articleId);
    if (!art) return { helpful: 0, fire: 0, insightful: 0 };
    if (!art.reactions) {
      art.reactions = { helpful: 0, fire: 0, insightful: 0 };
    }
    art.reactions[type] = (art.reactions[type] || 0) + 1;
    this.saveArticles(articles);
    return art.reactions;
  },

  addSubscriber(email: string): boolean {
    try {
      const raw = localStorage.getItem('cp_subscribers_v1');
      const subscribers: string[] = raw ? JSON.parse(raw) : [];
      const normalized = email.toLowerCase().trim();
      if (!subscribers.includes(normalized)) {
        subscribers.push(normalized);
        localStorage.setItem('cp_subscribers_v1', JSON.stringify(subscribers));
      }
      return true;
    } catch {
      return false;
    }
  },

  getSubscribers(): string[] {
    try {
      const raw = localStorage.getItem('cp_subscribers_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },

  getMedia(): MediaAsset[] {
    try {
      const raw = localStorage.getItem(MEDIA_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveMedia(items: MediaAsset[]): void {
    try {
      localStorage.setItem(MEDIA_KEY, JSON.stringify(items));
    } catch (e) {
      console.warn('Failed to save media library cache', e);
    }
  },

  resetToDefault(): void {
    localStorage.setItem(ARTICLES_KEY, JSON.stringify(PUBLIC_SEED_ARTICLES));
    localStorage.setItem(AD_SLOTS_KEY, JSON.stringify(DEFAULT_AD_SLOTS.map(toPublicAdSlot)));
    localStorage.setItem(ANALYTICS_KEY, JSON.stringify(INITIAL_ANALYTICS));
  }
};
