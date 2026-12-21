import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ArticleCard } from './components/ArticleCard';
import { getLoadedArticleView, loadArticleView } from './utils/articleViewLoader';
import { getLoadedToolsPage, loadToolsPage } from './utils/toolsPageLoader';
import { getLoadedProductsView, loadProductsView } from './utils/productsViewLoader';
import { getLoadedProductDetailView, loadProductDetailView } from './utils/productDetailViewLoader';
import { OfflineIndicator } from './components/OfflineIndicator';
import { isAdminStudioShortcut } from './utils/adminShortcut';
import {
  StorageService,
  normalizeArticleRecord,
  hasReactSsrRoot,
  getEmbeddedPublicCatalog,
  getEmbeddedPublicCategories,
  getEmbeddedPublicAuthors,
  getEmbeddedPublicProducts,
  getDefaultPublicAdSlots
} from './services/storage';
import {
  Article,
  PublicAdSlot,
  AdMetrics,
  AdMetricsLoadStatus,
  AdSlotConfig,
  VisitorAnalytics,
  MediaAsset,
  CategoryHubConfig
} from './types/blog';
import {
  isPublicPublishedArticle,
  isPublicPublishedDigitalProduct,
  updateRouteSEO
} from './utils/seo';
import { startPerfSpan } from './utils/perfMonitor';
import { initOptionalAnalytics, trackRoutePageView } from './utils/analytics';
import {
  CATEGORY_HUBS,
  findCategoryHubBySlugInList,
  findCategoryHubForArticle,
  setActiveCategoryHubs
} from './data/categories';
import type { DigitalProduct } from './types/products';
import type { PublicAffiliateCatalogBundle } from './types/affiliate';
import type { PublicSponsorshipBundle } from './types/sponsorship';
import type {
  AdConsentPreferences,
  AdDeviceCategory,
  PublicAdvertisingBundle
} from './types/advertising';
import { getDeviceCategoryFromWidth } from './utils/publicDevice';
import {
  DEFAULT_AD_CONSENT_PREFERENCES,
  readAdConsentPreferences,
  subscribeAdConsentPreferences
} from './utils/adConsent';
import {
  useRouter,
  navigate,
  Link,
  getArticlePath,
  getCategoryPath,
  RouteState
} from './utils/router';
import {
  createVisitTracker,
  createArticleViewSyncCoordinator,
  upsertAdminCommittedArticle,
  removeAdminDeletedArticle,
  buildArticlesSnapshotSignature
} from './utils/visitTracker';
import type { AdminUser } from './services/auth-service';
import type { ReaderSessionState } from './services/reader-auth-service';
import { hasReaderSessionHint } from './utils/communitySecurity';
import type { ReaderBookmark, ReaderReadingList } from './types/community';
import { LanguageProvider } from './i18n/LanguageContext';
import type { AuthorProfile } from './types/author';
import { getAuthorBySlug, getAuthorByName, AUTHORS, DEFAULT_AUTHORS } from './data/authors';
import { Bookmark, ArrowLeft, ArrowRight, ShieldCheck, BookOpen } from 'lucide-react';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<any>
): React.LazyExoticComponent<T> {
  const resolveDefault = (module: any) => ({
    default:
      module.default ||
      module.AdminDashboard ||
      module.AdminLoginModal ||
      module.SearchModal ||
      module.SERPPreviewModal ||
      module
  });

  return lazy(async () => {
    const delays = [400, 1000];
    let lastError: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        const module = await factory();
        return resolveDefault(module);
      } catch (err) {
        lastError = err;
        if (attempt < delays.length) {
          console.warn(`Dynamic module fetch attempt ${attempt + 1} failed, retrying...`, err);
          await new Promise(r => setTimeout(r, delays[attempt]));
        }
      }
    }
    throw lastError;
  });
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallbackTitle?: string },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallbackTitle?: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('View boundary caught loading/render error:', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-md mx-auto my-12 p-8 bg-white rounded-2xl border border-stone-200 text-center space-y-4">
          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center mx-auto font-bold text-base">
            !
          </div>
          <h3 className="font-serif font-bold text-stone-900 text-lg">
            {this.props.fallbackTitle || 'Unable to Load View'}
          </h3>
          <p className="text-xs text-stone-600">
            A temporary loading delay occurred while initializing this view.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false })}
              className="px-4 py-2.5 bg-stone-900 hover:bg-blue-900 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Retry Loading
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const SERPPreviewModal = lazyWithRetry(() => import('./components/SERPPreviewModal'));
const SearchModal = lazyWithRetry(() => import('./components/SearchModal'));
const AdminDashboard = lazyWithRetry(() => import('./components/admin/AdminDashboard'));
const AdminLoginModal = lazyWithRetry(() => import('./components/admin/AdminLoginModal'));
const SubscribeModal = lazyWithRetry(() =>
  import('./components/SubscribeModal').then(m => ({ default: m.SubscribeModal }))
);
const CategoryHubPage = lazyWithRetry(() =>
  import('./components/CategoryHubPage').then(m => ({ default: m.CategoryHubPage }))
);
const NotFoundPage = lazyWithRetry(() =>
  import('./components/NotFoundPage').then(m => ({ default: m.NotFoundPage }))
);
const AboutPage = lazyWithRetry(() =>
  import('./components/AboutPage').then(m => ({ default: m.AboutPage }))
);
const EditorialPolicyPage = lazyWithRetry(() =>
  import('./components/EditorialPolicyPage').then(m => ({ default: m.EditorialPolicyPage }))
);
const CorrectionsPolicyPage = lazyWithRetry(() =>
  import('./components/CorrectionsPolicyPage').then(m => ({ default: m.CorrectionsPolicyPage }))
);
const ContactPage = lazyWithRetry(() =>
  import('./components/ContactPage').then(m => ({ default: m.ContactPage }))
);
const TermsPage = lazyWithRetry(() =>
  import('./components/TermsPage').then(m => ({ default: m.TermsPage }))
);
const PrivacyPage = lazyWithRetry(() =>
  import('./components/PrivacyPage').then(m => ({ default: m.PrivacyPage }))
);
const AffiliateStoreSection = lazyWithRetry(() =>
  import('./components/affiliate/AffiliateStoreSection').then(m => ({
    default: m.AffiliateStoreSection
  }))
);
const AffiliateProductDetailView = lazyWithRetry(() =>
  import('./components/affiliate/AffiliateProductDetailView').then(m => ({
    default: m.AffiliateProductDetailView
  }))
);
const CheckoutView = lazyWithRetry(() =>
  import('./components/CheckoutView').then(m => ({ default: m.CheckoutView }))
);
const AuthorProfilePage = lazyWithRetry(() =>
  import('./components/AuthorProfilePage').then(m => ({ default: m.AuthorProfilePage }))
);
const AdvertisePage = lazyWithRetry(() =>
  import('./components/sponsorship/AdvertisePage').then(m => ({ default: m.AdvertisePage }))
);
const SponsoredStoreSection = lazyWithRetry(() =>
  import('./components/sponsorship/SponsoredStoreSection').then(m => ({
    default: m.SponsoredStoreSection
  }))
);
const SponsoredPlacementCard = lazyWithRetry(() =>
  import('./components/sponsorship/SponsoredPlacementCard').then(m => ({
    default: m.SponsoredPlacementCard
  }))
);
const SearchPage = lazyWithRetry(() =>
  import('./components/SearchPage').then(m => ({ default: m.SearchPage }))
);
const ReaderAccountPage = lazyWithRetry(() =>
  import('./components/community/ReaderAccountPage').then(m => ({ default: m.ReaderAccountPage }))
);
const AdBanner = lazyWithRetry(() =>
  import('./components/AdBanner').then(m => ({ default: m.AdBanner }))
);
const FAQSection = lazyWithRetry(() =>
  import('./components/FAQSection').then(m => ({ default: m.FAQSection }))
);
const AdNetworkLoader = lazyWithRetry(() =>
  import('./components/advertising/AdNetworkLoader').then(m => ({ default: m.AdNetworkLoader }))
);
const AdPlacement = lazyWithRetry(() =>
  import('./components/advertising/AdPlacement').then(m => ({ default: m.AdPlacement }))
);
const AdConsentBanner = lazyWithRetry(() =>
  import('./components/advertising/AdConsentBanner').then(m => ({ default: m.AdConsentBanner }))
);
const AdConsentPreferencesModal = lazyWithRetry(() =>
  import('./components/advertising/AdConsentBanner').then(m => ({
    default: m.AdConsentPreferencesModal
  }))
);

const HOME_PAGE_SIZE = 6;
const appVisitTracker = createVisitTracker();
const appArticleViewSync = createArticleViewSyncCoordinator();

export interface AppProps {
  ssrRoute?: RouteState;
  ssrArticles?: Article[];
  ssrCategories?: CategoryHubConfig[];
  ssrAuthors?: AuthorProfile[];
  ssrProducts?: DigitalProduct[];
}

export default function App(props: AppProps) {
  const { ssrRoute, ssrArticles, ssrCategories, ssrAuthors, ssrProducts } = props;
  const { route } = useRouter(ssrRoute);

  const useSsrInitialCatalog = Boolean(ssrArticles) || hasReactSsrRoot();

  const [categories, setCategories] = useState<CategoryHubConfig[]>(() =>
    ssrCategories && ssrCategories.length > 0
      ? setActiveCategoryHubs(ssrCategories)
      : useSsrInitialCatalog
        ? getEmbeddedPublicCategories()
        : StorageService.getCategories()
  );
  const [categoriesSeededInFirestore, setCategoriesSeededInFirestore] = useState<boolean>(false);
  const [categoriesSettled, setCategoriesSettled] = useState<boolean>(
    () =>
      Boolean(ssrCategories && ssrCategories.length > 0) ||
      (useSsrInitialCatalog &&
        typeof document !== 'undefined' &&
        Boolean(document.getElementById('__EIRVAN_PUBLIC_CATEGORIES__')))
  );
  const [articles, setArticles] = useState<Article[]>(() =>
    ssrArticles
      ? ssrArticles.map(normalizeArticleRecord)
      : useSsrInitialCatalog
        ? getEmbeddedPublicCatalog()
        : StorageService.getArticles()
  );
  const [adSlots, setAdSlots] = useState<PublicAdSlot[]>(() =>
    ssrArticles || useSsrInitialCatalog ? getDefaultPublicAdSlots() : StorageService.getAdSlots()
  );
  const [adMetrics, setAdMetrics] = useState<Record<string, AdMetrics>>({});
  const [adMetricsLoadStatus, setAdMetricsLoadStatus] = useState<AdMetricsLoadStatus>('loading');
  const [analytics, setAnalytics] = useState<VisitorAnalytics>(() => StorageService.getAnalytics());
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>(() => StorageService.getMedia());
  const [authors, setAuthors] = useState<AuthorProfile[]>(() =>
    ssrAuthors && ssrAuthors.length > 0
      ? ssrAuthors
      : useSsrInitialCatalog
        ? getEmbeddedPublicAuthors()
        : StorageService.getAuthors()
  );
  const [authorsSeededInFirestore, setAuthorsSeededInFirestore] = useState<boolean>(false);

  const [serpPreviewArticle, setSerpPreviewArticle] = useState<Article | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isSubscribeOpen, setIsSubscribeOpen] = useState<boolean>(false);

  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [shouldLoadAuth, setShouldLoadAuth] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.location.pathname.startsWith('/admin') ||
        Boolean(localStorage.getItem('cp_admin_auth'))
      );
    } catch {
      return false;
    }
  });
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => shouldLoadAuth);
  const [readerSession, setReaderSession] = useState<ReaderSessionState | null>(null);
  const [readerAuthLoading, setReaderAuthLoading] = useState<boolean>(false);
  const [readerBookmarks, setReaderBookmarks] = useState<ReaderBookmark[]>([]);
  const [readerLists, setReaderLists] = useState<ReaderReadingList[]>([]);
  const recordedReaderHistoryRef = useRef<string | null>(null);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);
  const [initialArticlesSettled, setInitialArticlesSettled] = useState<boolean>(false);
  const [initialArticlesFetchSucceeded, setInitialArticlesFetchSucceeded] = useState<boolean>(false);
  const [checkedDynamicSlug, setCheckedDynamicSlug] = useState<string | null>(null);
  const [activeAdminTab, setActiveAdminTab] = useState<string>('articles');
  const adminArticlesSigRef = useRef<string>('');
  const hasHydratedForRouteSsrRef = useRef<boolean>(useSsrInitialCatalog);
  const initialHeadAllowedIndexRef = useRef<boolean>(
    typeof document !== 'undefined' &&
      !/\b(?:noindex|none)\b/i.test(
        document.querySelector('meta[name="robots"]')?.getAttribute('content') || ''
      ) &&
      /\bindex\b/i.test(
        document.querySelector('meta[name="robots"]')?.getAttribute('content') || ''
      )
  );

  const cloudBookmarkIds = useMemo(
    () => new Set(readerBookmarks.map(b => b.articleId)),
    [readerBookmarks]
  );

  // Strictly enforce published status & schedule release timestamp on all public views
  const publishedArticles = useMemo(() => {
    return articles
      .filter(a => isPublicPublishedArticle(a))
      .map(a =>
        readerSession && cloudBookmarkIds.has(a.id) && !a.isBookmarked
          ? { ...a, isBookmarked: true }
          : a
      )
      .sort(
        (a, b) =>
          new Date(b.publishedAt || b.updatedAt).getTime() -
          new Date(a.publishedAt || a.updatedAt).getTime()
      );
  }, [articles, readerSession, cloudBookmarkIds]);

  const categoryArticleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const hub of categories) {
      counts[hub.slug] = 0;
    }
    for (const art of publishedArticles) {
      const matched = findCategoryHubForArticle(art.category, categories);
      if (matched) {
        counts[matched.slug] = (counts[matched.slug] || 0) + 1;
      }
    }
    return counts;
  }, [categories, publishedArticles]);

  const publishedToolsCount = useMemo(() => {
    let count = 0;
    for (const art of publishedArticles) {
      if (!Array.isArray(art.tools) || art.tools.length === 0) continue;
      for (const tool of art.tools) {
        if (tool && tool.title && tool.isEnabled !== false) count += 1;
      }
    }
    return count;
  }, [publishedArticles]);

  // Match active article strictly among published articles (including previousSlugs for seamless SPA resolution)
  const activeArticle = useMemo(() => {
    if (route.routeType !== 'article' || !route.param) return null;
    return (
      publishedArticles.find(
        a =>
          a.slug === route.param ||
          a.id === route.param ||
          (a.previousSlugs || []).includes(route.param as string)
      ) || null
    );
  }, [route.routeType, route.param, publishedArticles]);

  // Canonicalize legacy /article/:slug or moved previousSlug URLs cleanly
  useEffect(() => {
    if (route.routeType === 'article' && activeArticle) {
      const targetPath = getArticlePath(activeArticle.slug);
      if (route.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    }
  }, [route.routeType, route.pathname, activeArticle?.slug]);

  const activeCategoryHub = useMemo(() => {
    if (route.routeType !== 'category' || !route.param) return null;
    return findCategoryHubBySlugInList(route.param, categories) || null;
  }, [route.routeType, route.param, categories]);

  const initialEmbeddedProducts = useMemo(
    () => (useSsrInitialCatalog ? getEmbeddedPublicProducts() : []),
    [useSsrInitialCatalog]
  );
  const [loadedProducts, setLoadedProducts] = useState<DigitalProduct[]>(() =>
    ssrProducts ? ssrProducts : initialEmbeddedProducts
  );
  const [productsSettled, setProductsSettled] = useState<boolean>(
    () => Boolean(ssrProducts) || (useSsrInitialCatalog && initialEmbeddedProducts.length > 0)
  );
  const [productsFetchAttempted, setProductsFetchAttempted] = useState<boolean>(false);
  const [checkedProductSlug, setCheckedProductSlug] = useState<string | null>(null);
  const [affiliateData, setAffiliateData] = useState<PublicAffiliateCatalogBundle | null>(null);
  const [affiliateSettled, setAffiliateSettled] = useState<boolean>(false);
  const [affiliateFetchAttempted, setAffiliateFetchAttempted] = useState<boolean>(false);
  const [sponsorshipData, setSponsorshipData] = useState<PublicSponsorshipBundle | null>(null);
  const [sponsorshipHelpers, setSponsorshipHelpers] = useState<
    typeof import('./utils/sponsorshipSecurity') | null
  >(null);
  const [sponsorshipFetchAttempted, setSponsorshipFetchAttempted] = useState<boolean>(false);
  const [advertisingData, setAdvertisingData] = useState<PublicAdvertisingBundle | null>(null);
  const [advertisingHelpers, setAdvertisingHelpers] = useState<
    typeof import('./utils/advertisingSecurity') | null
  >(null);
  const [advertisingFetchAttempted, setAdvertisingFetchAttempted] = useState<boolean>(false);
  const [adConsent, setAdConsent] = useState<AdConsentPreferences>(DEFAULT_AD_CONSENT_PREFERENCES);
  const [deviceCategory, setDeviceCategory] = useState<AdDeviceCategory>('desktop');
  const [isAdChoicesOpen, setIsAdChoicesOpen] = useState<boolean>(false);
  const trackedAdPageviewRef = useRef<string | null>(null);
  const [storeSectionFilter, setStoreSectionFilter] = useState<'all' | 'digital' | 'affiliate' | 'sponsored'>('all');
  const [articleViewReady, setArticleViewReady] = useState<boolean>(() => Boolean(getLoadedArticleView()));
  const [toolsPageReady, setToolsPageReady] = useState<boolean>(() => Boolean(getLoadedToolsPage()));
  const [productsViewReady, setProductsViewReady] = useState<boolean>(() => Boolean(getLoadedProductsView()));
  const [productDetailViewReady, setProductDetailViewReady] = useState<boolean>(() =>
    Boolean(getLoadedProductDetailView())
  );

  const publishedStoreItemCount = useMemo(() => {
    const digitalCount = loadedProducts.filter(p => isPublicPublishedDigitalProduct(p)).length;
    const affiliateStoreCount = affiliateData
      ? affiliateData.products.filter(p => p.status === 'published' && p.showInStore).length
      : 0;
    return digitalCount + affiliateStoreCount;
  }, [loadedProducts, affiliateData]);

  useEffect(() => {
    if (route.routeType === 'article' && !getLoadedArticleView()) {
      loadArticleView().then(() => setArticleViewReady(true)).catch(() => {});
    }
    if (route.routeType === 'tools' && !getLoadedToolsPage()) {
      loadToolsPage().then(() => setToolsPageReady(true)).catch(() => {});
    }
    if (route.routeType === 'products' && !getLoadedProductsView()) {
      loadProductsView().then(() => setProductsViewReady(true)).catch(() => {});
    }
    if (route.routeType === 'product' && !getLoadedProductDetailView()) {
      loadProductDetailView().then(() => setProductDetailViewReady(true)).catch(() => {});
    }
  }, [route.routeType, articleViewReady, toolsPageReady, productsViewReady, productDetailViewReady]);

  // Canonicalize legacy /products and /product/:slug URLs cleanly to /store
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const locPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (locPath === '/products') {
      window.history.replaceState(null, '', `/store${window.location.search}`);
    } else if (locPath.startsWith('/product/')) {
      const slugPart = locPath.slice('/product/'.length);
      if (slugPart) {
        window.history.replaceState(null, '', `/store/${slugPart}${window.location.search}`);
      }
    }
  }, [route.pathname]);

  // Fetch published digital products via REST when visiting Store, Product Detail, or Checkout
  useEffect(() => {
    const needsProducts =
      route.routeType === 'products' ||
      route.routeType === 'product' ||
      route.routeType.startsWith('checkout');
    if (!needsProducts) return;

    let isActive = true;

    if (!productsFetchAttempted) {
      setProductsFetchAttempted(true);
      import('./services/firestore-rest')
        .then(({ fetchPublishedDigitalProductsRest, isAutomatedCrawler }) => {
          if (Boolean(ssrProducts) || (hasReactSsrRoot() && isAutomatedCrawler())) {
            return null;
          }
          return fetchPublishedDigitalProductsRest();
        })
        .then(fetched => {
          if (!isActive || !fetched) return;
          setLoadedProducts(prev => {
            const byId = new Map<string, DigitalProduct>();
            fetched.forEach(p => byId.set(p.id, p));
            prev.forEach(p => {
              if (!byId.has(p.id)) byId.set(p.id, p);
            });
            return Array.from(byId.values());
          });
        })
        .catch(() => {})
        .finally(() => {
          if (isActive) setProductsSettled(true);
        });
    }

    if (route.routeType === 'product' && route.param && checkedProductSlug !== route.param) {
      const targetSlug = route.param;
      const alreadyFound = loadedProducts.some(
        p => p.slug === targetSlug || p.id === targetSlug
      );
      if (!alreadyFound) {
        import('./services/firestore-rest')
          .then(({ fetchDigitalProductBySlugRest }) => fetchDigitalProductBySlugRest(targetSlug))
          .then(found => {
            if (!isActive || !found) return;
            setLoadedProducts(prev => {
              const exists = prev.some(p => p.id === found.id || p.slug === found.slug);
              return exists
                ? prev.map(p => (p.id === found.id || p.slug === found.slug ? found : p))
                : [found, ...prev];
            });
          })
          .catch(() => {})
          .finally(() => {
            if (isActive) {
              setCheckedProductSlug(targetSlug);
              setProductsSettled(true);
            }
          });
      }
    }

    return () => {
      isActive = false;
    };
  }, [route.routeType, route.param, productsFetchAttempted, checkedProductSlug, loadedProducts, ssrProducts]);

  // Fetch published affiliate catalog via REST on Store, Affiliate Product Detail, Article, or Reader Account views
  useEffect(() => {
    const needsAffiliates =
      route.routeType === 'products' ||
      route.routeType === 'affiliate-product' ||
      route.routeType === 'article' ||
      route.routeType === 'account';
    if (!needsAffiliates) return;

    let isActive = true;
    if (!affiliateFetchAttempted) {
      setAffiliateFetchAttempted(true);
      import('./services/firestore-rest')
        .then(({ fetchPublicAffiliateCatalogRest }) => fetchPublicAffiliateCatalogRest())
        .then(bundle => {
          if (!isActive || !bundle) return;
          setAffiliateData(bundle);
        })
        .catch(() => {})
        .finally(() => {
          if (isActive) setAffiliateSettled(true);
        });
    } else if (route.routeType === 'affiliate-product' && route.param && !affiliateData) {
      import('./services/firestore-rest')
        .then(({ fetchPublicAffiliateCatalogRest }) => fetchPublicAffiliateCatalogRest())
        .then(bundle => {
          if (!isActive || !bundle) return;
          setAffiliateData(bundle);
        })
        .catch(() => {})
        .finally(() => {
          if (isActive) setAffiliateSettled(true);
        });
    }
    return () => {
      isActive = false;
    };
  }, [route.routeType, route.param, affiliateFetchAttempted, affiliateData]);

  // Fetch public active Sponsorships & Paid Promotions bundle (zero private advertiser contacts/deals)
  useEffect(() => {
    const needsSponsorships =
      route.routeType === 'home' ||
      route.routeType === 'article' ||
      route.routeType === 'products' ||
      route.routeType === 'advertise' ||
      route.routeType === 'account';
    if (!needsSponsorships || sponsorshipFetchAttempted) return;

    let isActive = true;
    setSponsorshipFetchAttempted(true);
    Promise.all([
      import('./services/firestore-rest'),
      import('./utils/sponsorshipSecurity')
    ])
      .then(([{ fetchPublicSponsorshipBundleRest, isAutomatedCrawler }, helpers]) => {
        if (!isActive) return null;
        if (hasHydratedForRouteSsrRef.current && isAutomatedCrawler()) return null;
        setSponsorshipHelpers(helpers);
        return fetchPublicSponsorshipBundleRest();
      })
      .then(bundle => {
        if (!isActive || !bundle) return;
        setSponsorshipData(bundle);
      })
      .catch(() => {});

    return () => {
      isActive = false;
    };
  }, [route.routeType, sponsorshipFetchAttempted]);

  // Sync ad consent preferences & responsive device category strictly post-mount (hydration-safe)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setAdConsent(readAdConsentPreferences());
    const unsub = subscribeAdConsentPreferences(next => setAdConsent(next));

    const updateDevice = () => setDeviceCategory(getDeviceCategoryFromWidth(window.innerWidth));
    updateDevice();
    window.addEventListener('resize', updateDevice);
    return () => {
      unsub();
      window.removeEventListener('resize', updateDevice);
    };
  }, []);

  // Fetch public-safe Display Advertising bundle once on non-blocked public routes
  useEffect(() => {
    if (advertisingFetchAttempted) return;
    if (
      route.routeType === 'admin' ||
      route.routeType === 'product' ||
      route.routeType.startsWith('checkout')
    ) {
      return;
    }

    let isActive = true;
    setAdvertisingFetchAttempted(true);

    const loadAdvertising = () => {
      if (!isActive) return;
      Promise.all([
        import('./services/firestore-rest'),
        import('./utils/advertisingSecurity')
      ])
        .then(([{ fetchPublicDisplayAdvertisingBundleRest, isAutomatedCrawler }, helpers]) => {
          if (!isActive) return null;
          if (hasHydratedForRouteSsrRef.current && isAutomatedCrawler()) return null;
          setAdvertisingHelpers(helpers);
          return fetchPublicDisplayAdvertisingBundleRest();
        })
        .then(bundle => {
          if (!isActive || !bundle) return;
          setAdvertisingData(bundle);
        })
        .catch(() => {});
    };

    let cancelDefer: (() => void) | null = null;
    if (hasHydratedForRouteSsrRef.current) {
      const t = window.setTimeout(loadAdvertising, 1200);
      cancelDefer = () => window.clearTimeout(t);
    } else {
      loadAdvertising();
    }

    return () => {
      isActive = false;
      cancelDefer?.();
    };
  }, [route.routeType, advertisingFetchAttempted]);

  const activeProduct = useMemo(() => {
    if (route.routeType !== 'product' || !route.param) return null;
    return (
      loadedProducts.find(
        p =>
          isPublicPublishedDigitalProduct(p) &&
          (p.slug === route.param || p.id === route.param)
      ) || null
    );
  }, [route.routeType, route.param, loadedProducts]);

  const activeAffiliateProduct = useMemo(() => {
    if (route.routeType !== 'affiliate-product' || !route.param || !affiliateData) return null;
    return (
      affiliateData.products.find(
        p => p.status === 'published' && (p.slug === route.param || p.id === route.param)
      ) || null
    );
  }, [route.routeType, route.param, affiliateData]);

  const activeAuthor = useMemo(() => {
    if (route.routeType !== 'author' || !route.param) return null;
    const clean = route.param.toLowerCase().replace(/^\/author\//, '').replace(/\/$/, '').trim();
    return (
      authors.find(a => a.slug === clean || clean.includes(a.slug)) ||
      getAuthorBySlug(route.param) ||
      authors[0] ||
      AUTHORS[0] ||
      DEFAULT_AUTHORS[0]
    );
  }, [route.routeType, route.param, authors]);

  const isBookmarksView = route.routeType === 'bookmarks';
  const isAdminView = route.routeType === 'admin' && adminUser !== null;
  const isProductsCatalogView = route.routeType === 'products';
  const isProductDetailView = route.routeType === 'product' && activeProduct !== null;
  const isAffiliateDetailView =
    route.routeType === 'affiliate-product' && activeAffiliateProduct !== null;
  const isCheckoutView = route.routeType.startsWith('checkout');

  // Optional GA4 initialization (only activates if VITE_GA_MEASUREMENT_ID env var is configured)
  useEffect(() => {
    initOptionalAnalytics();
  }, []);

  // Merge browser-local bookmarks & preferences only AFTER React SSR hydration commits
  useEffect(() => {
    if (ssrArticles || !hasReactSsrRoot()) return;
    const localArticles = StorageService.getArticles();
    const bookmarkedIds = new Set(localArticles.filter(a => a.isBookmarked).map(a => a.id));
    if (bookmarkedIds.size > 0) {
      setArticles(prev => {
        const changed = prev.some(a => bookmarkedIds.has(a.id) && !a.isBookmarked);
        return changed
          ? prev.map(a => (bookmarkedIds.has(a.id) ? { ...a, isBookmarked: true } : a))
          : prev;
      });
    }
    try {
      if (localStorage.getItem('cp_ad_slots_v1')) {
        setAdSlots(StorageService.getAdSlots());
      }
    } catch {}
  }, []);

  const isAppMountedRef = useRef(true);
  useEffect(() => {
    isAppMountedRef.current = true;
    return () => {
      isAppMountedRef.current = false;
    };
  }, []);

  const syncAuthoritativeArticleViews = async (articleId: string) => {
    try {
      const { fetchArticleByIdRest, isAutomatedCrawler } = await import('./services/firestore-rest');
      if (isAutomatedCrawler()) return;
      const authoritative = await fetchArticleByIdRest(articleId);
      if (!isAppMountedRef.current || !authoritative) return;
      setArticles(prev => {
        const next = appArticleViewSync.applyAuthoritativeArticleViews(
          prev,
          articleId,
          authoritative.views
        );
        if (next !== prev) {
          StorageService.saveArticles(next);
        }
        return next;
      });
    } catch {
      // Non-blocking: local/optimistic count remains intact if server read fails
    }
  };

  // Immediate Firestore REST catalog sync for visitors (zero 4s timer / idle delay; crawlers settle immediately on SSR)
  useEffect(() => {
    let isMounted = true;
    appArticleViewSync.beginInitialFetch();

    const hasEmbeddedCategories =
      typeof document !== 'undefined' && Boolean(document.getElementById('__EIRVAN_PUBLIC_CATEGORIES__'));
    const hasEmbeddedAuthors =
      typeof document !== 'undefined' && Boolean(document.getElementById('__EIRVAN_PUBLIC_AUTHORS__'));

    const runSync = async () => {
      try {
        const {
          fetchPublishedArticlesRest,
          fetchCategoriesRest,
          fetchAuthorsRest
        } = await import('./services/firestore-rest');
        const [freshArticles, freshCategories, freshAuthors] = await Promise.all([
          fetchPublishedArticlesRest(),
          // Skip unauthenticated public taxonomy REST reads when SSR already embedded them (prevents 403 noise)
          hasEmbeddedCategories && useSsrInitialCatalog ? Promise.resolve(null) : fetchCategoriesRest(),
          hasEmbeddedAuthors && useSsrInitialCatalog ? Promise.resolve(null) : fetchAuthorsRest()
        ]);

        if (!isMounted) return;

        if (freshCategories && freshCategories.length > 0) {
          const savedCats = StorageService.saveCategories(freshCategories);
          setCategories(savedCats);
          setCategoriesSeededInFirestore(true);
        }

        if (freshAuthors && freshAuthors.length > 0) {
          const savedAuthors = StorageService.saveAuthors(freshAuthors);
          setAuthors(savedAuthors);
          setAuthorsSeededInFirestore(true);
        }

        if (freshArticles !== null) {
          setInitialArticlesFetchSucceeded(true);
        }

        if (freshArticles && freshArticles.length > 0) {
          const immediateRefreshIds = appArticleViewSync.completeInitialFetch(freshArticles);
          setArticles(prev => {
            const { merged } = appArticleViewSync.reconcileInitialArticles(prev, freshArticles);
            StorageService.saveArticles(merged);
            const articleSig = (a: (typeof prev)[number]) => {
              const toolsSig = (a.tools || [])
                .map(t => `${t.id}@${t.updatedAt}:${t.isEnabled ? 1 : 0}`)
                .join(',');
              const affSig = (a.affiliateSections || [])
                .map(s => `${s.id}@${s.updatedAt}:${s.isEnabled ? 1 : 0}:${s.productIds.join('+')}`)
                .join(',');
              return `${a.id}:${a.slug}:${a.updatedAt}:${a.title}:${a.contentHtml ? 1 : 0}:${toolsSig}:${affSig}`;
            };
            const prevSig = prev.map(articleSig).join('|');
            const nextSig = merged.map(articleSig).join('|');
            return prevSig === nextSig ? prev : merged;
          });
          immediateRefreshIds.forEach(articleId => {
            void syncAuthoritativeArticleViews(articleId);
          });
        }
      } catch {
        // Resilient offline/static fallback already hydrated from local catalog
      } finally {
        if (isMounted) {
          setCategoriesSettled(true);
          setInitialArticlesSettled(true);
        }
      }
    };

    const hasHydratedForRoute =
      publishedArticles.length > 0 &&
      (route.routeType !== 'article' || activeArticle !== null);

    if (hasHydratedForRoute && typeof window !== 'undefined') {
      // Static SSR embedded catalog is ready immediately; visitors still sync Firestore REST without artificial timer delay
      setInitialArticlesSettled(true);
      setCategoriesSettled(true);
      import('./services/firestore-rest')
        .then(({ isAutomatedCrawler }) => {
          if (!isMounted || isAutomatedCrawler()) return;
          void runSync();
        })
        .catch(() => {
          if (isMounted) void runSync();
        });
    } else {
      void runSync();
    }

    return () => {
      isMounted = false;
    };
  }, []);

  // Targeted fast lookup for newly published articles or summary-only catalog entries during SPA navigation
  useEffect(() => {
    if (route.routeType !== 'article' || !route.param) return;
    if (activeArticle && activeArticle.contentHtml && activeArticle.contentHtml.trim().length > 0) return;
    const targetSlug = route.param;
    const targetRevisionKey = `${targetSlug}@${activeArticle?.updatedAt || ''}`;
    if (checkedDynamicSlug === targetRevisionKey) return;

    let isActive = true;
    import('./services/firestore-rest')
      .then(({ fetchArticleBySlugRest }) => fetchArticleBySlugRest(targetSlug))
      .then(fetched => {
        if (!isActive) return;
        if (fetched && isPublicPublishedArticle(fetched)) {
          setArticles(prev => {
            const exists = prev.some(a => a.id === fetched.id || a.slug === fetched.slug);
            const next = exists
              ? prev.map(a => (a.id === fetched.id || a.slug === fetched.slug ? { ...a, ...fetched } : a))
              : [fetched, ...prev];
            StorageService.saveArticles(next);
            return next;
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isActive) {
          setCheckedDynamicSlug(targetRevisionKey);
          setInitialArticlesSettled(true);
        }
      });

    return () => {
      isActive = false;
    };
  }, [route.routeType, route.param, activeArticle, checkedDynamicSlug]);

  // Refresh published articles immediately if a visitor navigates to /tools before background sync completes
  useEffect(() => {
    if (route.routeType !== 'tools' || initialArticlesFetchSucceeded) return;
    let isActive = true;
    import('./services/firestore-rest')
      .then(({ fetchPublishedArticlesRest, isAutomatedCrawler }) => {
        if (hasHydratedForRouteSsrRef.current && isAutomatedCrawler()) return null;
        return fetchPublishedArticlesRest();
      })
      .then(freshArticles => {
        if (!isActive || !freshArticles) return;
        setInitialArticlesFetchSucceeded(true);
        if (freshArticles.length > 0) {
          appArticleViewSync.completeInitialFetch(freshArticles);
          setArticles(prev => {
            const { merged } = appArticleViewSync.reconcileInitialArticles(prev, freshArticles);
            StorageService.saveArticles(merged);
            return merged;
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (isActive) setInitialArticlesSettled(true);
      });
    return () => {
      isActive = false;
    };
  }, [route.routeType, initialArticlesFetchSucceeded]);

  // Activate Firebase Authentication subscriber strictly for admin route, login modal, or returning admin session
  useEffect(() => {
    if (route.routeType === 'admin' || isLoginModalOpen) {
      setShouldLoadAuth(true);
    }
  }, [route.routeType, isLoginModalOpen]);

  useEffect(() => {
    if (!shouldLoadAuth) {
      setIsAuthLoading(false);
      return;
    }

    let isActive = true;
    let unsubscribe: (() => void) | null = null;
    setIsAuthLoading(true);
    const doneAuth = startPerfSpan('auth.admin.init');

    import('./services/auth-service')
      .then(({ subscribeAdminAuth }) => {
        if (!isActive) return;
        unsubscribe = subscribeAdminAuth((user, loading) => {
          if (!isActive) return;
          if (!loading) doneAuth({ ok: Boolean(user) });
          setAdminUser(user);
          setIsAuthLoading(loading);
        });
      })
      .catch(() => {
        doneAuth({ ok: false });
        if (isActive) setIsAuthLoading(false);
      });

    return () => {
      isActive = false;
      if (unsubscribe) unsubscribe();
    };
  }, [shouldLoadAuth]);

  // Lazy Reader Auth subscriber: ONLY on /account or returning signed-in reader sessions (never on anonymous public article visits)
  const needsReaderAuth =
    typeof window !== 'undefined' &&
    (route.routeType === 'account' || hasReaderSessionHint());

  useEffect(() => {
    if (!needsReaderAuth) return;
    let isActive = true;
    let unsub: (() => void) | null = null;
    setReaderAuthLoading(true);
    const doneReaderAuth = startPerfSpan('auth.reader.init');

    import('./services/reader-auth-service')
      .then(({ subscribeReaderAuth }) => {
        if (!isActive) return;
        unsub = subscribeReaderAuth((session, loading) => {
          if (!isActive) return;
          if (!loading) doneReaderAuth({ ok: Boolean(session) });
          setReaderSession(session);
          setReaderAuthLoading(loading);
        });
      })
      .catch(() => {
        doneReaderAuth({ ok: false });
        if (isActive) setReaderAuthLoading(false);
      });

    return () => {
      isActive = false;
      if (unsub) unsub();
    };
  }, [needsReaderAuth]);

  // Clear auth-scoped 403 negative caches immediately when reader or admin auth state transitions
  const prevAuthScopeRef = useRef<boolean>(false);
  useEffect(() => {
    const isAuthenticated = Boolean(readerSession?.user?.uid || adminUser?.uid);
    if (isAuthenticated === prevAuthScopeRef.current) return;
    prevAuthScopeRef.current = isAuthenticated;
    void import('./services/firestore-rest')
      .then(m => m.setFirestoreRestAuthScope(isAuthenticated))
      .catch(() => {});
    void import('./services/comments-service')
      .then(m => m.setCommunitySettingsAuthScope(isAuthenticated))
      .catch(() => {});
  }, [readerSession?.user?.uid, adminUser?.uid]);

  // Load signed-in reader cloud bookmarks & custom reading lists
  useEffect(() => {
    if (!readerSession) {
      setReaderBookmarks([]);
      setReaderLists([]);
      return;
    }
    let active = true;
    import('./services/reader-library-service')
      .then(({ fetchReaderBookmarks, fetchReaderLists }) =>
        Promise.all([
          fetchReaderBookmarks(readerSession.user.uid),
          fetchReaderLists(readerSession.user.uid)
        ])
      )
      .then(([bks, lsts]) => {
        if (!active) return;
        setReaderBookmarks(bks);
        setReaderLists(lsts);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [readerSession?.user.uid]);

  // Record private reader reading history on published article visits (strictly independent of articles.views)
  useEffect(() => {
    if (!readerSession || route.routeType !== 'article' || !activeArticle) return;
    const visitKey = `${readerSession.user.uid}:${activeArticle.id}:${route.visitSeq ?? 1}`;
    if (recordedReaderHistoryRef.current === visitKey) return;
    recordedReaderHistoryRef.current = visitKey;

    import('./services/reader-library-service')
      .then(({ recordReaderHistoryVisit }) =>
        recordReaderHistoryVisit(readerSession.user.uid, activeArticle)
      )
      .catch(() => {});
  }, [readerSession?.user.uid, route.routeType, activeArticle?.id, route.visitSeq]);

  // Core real-time synchronization strictly inside Admin Studio (articles, categories, authors)
  useEffect(() => {
    if (!isAdminView) {
      adminArticlesSigRef.current = '';
      return;
    }

    const unsubs: (() => void)[] = [];
    let isActive = true;

    import('./services/firebase-sync').then(async ({ FirebaseSyncService }) => {
      if (!isActive) return;

      const [unsubArt, unsubCategories, unsubAuthors] = await Promise.all([
        FirebaseSyncService.subscribeArticles(freshArticles => {
          const nextSig = buildArticlesSnapshotSignature(freshArticles);
          if (adminArticlesSigRef.current !== nextSig) {
            adminArticlesSigRef.current = nextSig;
            StorageService.saveArticles(freshArticles);
          }
          setArticles(prev =>
            buildArticlesSnapshotSignature(prev) === nextSig ? prev : freshArticles
          );
        }),
        FirebaseSyncService.subscribeCategories((freshCategories, meta) => {
          const saved = StorageService.saveCategories(freshCategories);
          setCategories(saved);
          setCategoriesSeededInFirestore(meta.fromFirestore);
        }),
        FirebaseSyncService.subscribeAuthors((freshAuthors, meta) => {
          const saved = StorageService.saveAuthors(freshAuthors);
          setAuthors(saved);
          setAuthorsSeededInFirestore(meta.fromFirestore);
        })
      ]);

      if (!isActive) {
        unsubArt();
        unsubCategories();
        unsubAuthors();
        return;
      }

      unsubs.push(unsubArt, unsubCategories, unsubAuthors);
    });

    return () => {
      isActive = false;
      unsubs.forEach(unsub => unsub());
    };
  }, [
    isAdminView,
    adminUser?.uid,
    adminUser?.accessStatus,
    adminUser?.emailVerified
  ]);

  // Tab-scoped Admin Studio listeners: attach analytics, legacy ads, and media listeners only for active tabs
  useEffect(() => {
    if (!isAdminView) return;

    const needsAnalytics = activeAdminTab === 'analytics';
    const needsAds = activeAdminTab === 'ads';
    const needsMedia = activeAdminTab === 'media' || activeAdminTab === 'editor';
    if (!needsAnalytics && !needsAds && !needsMedia) return;

    const unsubs: (() => void)[] = [];
    let isActive = true;

    Promise.all([
      import('./services/firebase-sync'),
      import('./services/auth-service')
    ]).then(async ([{ FirebaseSyncService }, { canAccessAnalytics, canAccessMonetization, canManageMedia }]) => {
      if (!isActive) return;

      const allowAnalytics = canAccessAnalytics(adminUser);
      const allowMonetization = canAccessMonetization(adminUser);
      const allowMediaList = canManageMedia(adminUser);
      const noop = () => {};

      const [unsubAna, unsubAds, unsubAdMetrics, unsubMedia] = await Promise.all([
        needsAnalytics && allowAnalytics
          ? FirebaseSyncService.subscribeAnalytics(freshAnalytics => {
              setAnalytics(freshAnalytics);
              StorageService.saveAnalytics(freshAnalytics);
            })
          : Promise.resolve(noop),
        needsAds && allowMonetization
          ? FirebaseSyncService.subscribeAdSlots(freshAdSlots => {
              setAdSlots(freshAdSlots);
              StorageService.saveAdSlots(freshAdSlots);
            })
          : Promise.resolve(noop),
        needsAds && allowMonetization
          ? FirebaseSyncService.subscribeAdMetrics(
              freshMetrics => {
                setAdMetrics(freshMetrics);
                StorageService.saveAdMetricsFromFirestore(freshMetrics);
              },
              status => {
                setAdMetricsLoadStatus(status);
              }
            )
          : Promise.resolve(noop),
        needsMedia && allowMediaList
          ? FirebaseSyncService.subscribeMedia(freshMedia => {
              setMediaAssets(freshMedia);
              StorageService.saveMedia(freshMedia);
            })
          : Promise.resolve(noop)
      ]);

      if (!isActive) {
        unsubAna();
        unsubAds();
        unsubAdMetrics();
        unsubMedia();
        return;
      }

      unsubs.push(unsubAna, unsubAds, unsubAdMetrics, unsubMedia);
    });

    return () => {
      isActive = false;
      unsubs.forEach(unsub => unsub());
    };
  }, [
    isAdminView,
    activeAdminTab,
    adminUser?.uid,
    adminUser?.canonicalRole,
    adminUser?.canManageMedia,
    adminUser?.accessStatus,
    adminUser?.emailVerified
  ]);

  const handleAdminArticleCommitted = useCallback((savedArticle: Article) => {
    const { editorialNotes: _omitted, ...publicSafe } = savedArticle;
    setArticles(prev => upsertAdminCommittedArticle(prev, publicSafe));
  }, []);

  const handleAdminArticleDeleted = useCallback((articleId: string) => {
    setArticles(prev => removeAdminDeletedArticle(prev, articleId));
  }, []);

  const refreshData = () => {
    if (!adminUser) {
      setArticles(StorageService.getArticles());
    }
    setAdSlots(StorageService.getAdSlots());
    setAnalytics(StorageService.getAnalytics());
    setMediaAssets(StorageService.getMedia());
    setCategories(StorageService.getCategories());
    setAuthors(StorageService.getAuthors());
  };

  // Combine PublicAdSlot + protected AdMetrics ONLY for authenticated Admin Studio view
  const adminAdSlots: AdSlotConfig[] = adminUser
    ? StorageService.getCombinedAdminAdSlots(adMetrics, adMetricsLoadStatus)
    : [];

  const totalHomePages = Math.max(1, Math.ceil(publishedArticles.length / HOME_PAGE_SIZE));
  const activeCategoryArticles = useMemo(() => {
    if (!activeCategoryHub) return [];
    return publishedArticles.filter(
      a => findCategoryHubForArticle(a.category, categories)?.slug === activeCategoryHub.slug
    );
  }, [activeCategoryHub, categories, publishedArticles]);
  const totalCategoryPages = Math.max(1, Math.ceil(activeCategoryArticles.length / HOME_PAGE_SIZE));

  const isAwaitingColdArticleResolution =
    route.routeType === 'article' &&
    !activeArticle &&
    (!initialArticlesSettled || (Boolean(route.param) && checkedDynamicSlug !== `${route.param}@`));
  const isAwaitingColdCategoryResolution =
    route.routeType === 'category' && !activeCategoryHub && !categoriesSettled;
  const isAwaitingColdCatalogResolution =
    !initialArticlesSettled &&
    publishedArticles.length === 0 &&
    (route.routeType === 'home' ||
      route.routeType === 'category' ||
      route.routeType === 'author' ||
      route.routeType === 'tools' ||
      route.routeType === 'article');

  // Unmatched article, unknown category, or out-of-range pagination resolves safely to 404 metadata after catalog check settles
  const effectiveRoute = useMemo(() => {
    if (route.routeType === 'article' && !activeArticle) {
      return isAwaitingColdArticleResolution
        ? route
        : { ...route, routeType: 'not-found' as const };
    }
    if (route.routeType === 'category' && !activeCategoryHub) {
      return isAwaitingColdCategoryResolution
        ? route
        : { ...route, routeType: 'not-found' as const };
    }
    if (route.routeType === 'category' && activeCategoryHub && initialArticlesSettled) {
      const catPage = route.page || 1;
      const outOfRange =
        catPage < 1 ||
        (activeCategoryArticles.length === 0 && catPage > 1) ||
        (activeCategoryArticles.length > 0 && catPage > totalCategoryPages);
      if (outOfRange) {
        return { ...route, routeType: 'not-found' as const };
      }
    }
    if (route.routeType === 'home' && initialArticlesSettled && publishedArticles.length > 0) {
      const homePage = route.page || 1;
      if (homePage < 1 || homePage > totalHomePages) {
        return { ...route, routeType: 'not-found' as const };
      }
    }
    if (route.routeType === 'product' && !activeProduct) {
      return !productsSettled
        ? route
        : { ...route, routeType: 'not-found' as const };
    }
    if (route.routeType === 'affiliate-product' && !activeAffiliateProduct) {
      return !affiliateSettled
        ? route
        : { ...route, routeType: 'not-found' as const };
    }
    return route;
  }, [
    route,
    activeArticle,
    activeCategoryHub,
    activeCategoryArticles.length,
    totalCategoryPages,
    publishedArticles.length,
    totalHomePages,
    activeProduct,
    activeAffiliateProduct,
    isAwaitingColdArticleResolution,
    isAwaitingColdCategoryResolution,
    initialArticlesSettled,
    productsSettled,
    affiliateSettled
  ]);

  const activeAuthorArticleCount = useMemo(() => {
    if (!activeAuthor) return 0;
    return publishedArticles.filter(
      a => a.author?.slug === activeAuthor.slug || getAuthorByName(a.author?.name || '').slug === activeAuthor.slug
    ).length;
  }, [activeAuthor, publishedArticles]);

  // Unified route <head> SEO update (never downgrade static indexability while awaiting or on failed cold Firestore fetch)
  useEffect(() => {
    if (isAwaitingColdArticleResolution || isAwaitingColdCategoryResolution || isAwaitingColdCatalogResolution) return;
    if (route.routeType === 'product' && !activeProduct && !productsSettled) return;
    if (route.routeType === 'affiliate-product' && !activeAffiliateProduct && !affiliateSettled) return;
    if (
      effectiveRoute.routeType === 'products' &&
      initialHeadAllowedIndexRef.current &&
      (!productsSettled || !affiliateSettled) &&
      publishedStoreItemCount === 0
    ) {
      return;
    }
    if (
      initialHeadAllowedIndexRef.current &&
      !initialArticlesFetchSucceeded &&
      effectiveRoute.routeType === 'not-found' &&
      (route.routeType === 'article' || route.routeType === 'category' || route.routeType === 'author' || route.routeType === 'tools' || route.routeType === 'home')
    ) {
      return;
    }
    const preserveHomeIndex =
      effectiveRoute.routeType === 'home' &&
      publishedArticles.length === 0 &&
      !initialArticlesFetchSucceeded &&
      initialHeadAllowedIndexRef.current;

    updateRouteSEO(effectiveRoute, {
      article: activeArticle,
      author: activeAuthor,
      product: activeProduct,
      affiliateProduct: activeAffiliateProduct,
      categories,
      totalPages:
        effectiveRoute.routeType === 'category' ? totalCategoryPages : totalHomePages,
      homeArticleCount: preserveHomeIndex ? 1 : publishedArticles.length,
      categoryArticleCount: activeCategoryArticles.length,
      authorArticleCount: activeAuthorArticleCount,
      toolCount: publishedToolsCount,
      storeItemCount: publishedStoreItemCount,
      productCount: loadedProducts.filter(p => isPublicPublishedDigitalProduct(p)).length
    });
  }, [
    effectiveRoute,
    route.routeType,
    activeArticle,
    activeAuthor,
    activeProduct,
    activeAffiliateProduct,
    categories,
    productsSettled,
    affiliateSettled,
    totalHomePages,
    totalCategoryPages,
    publishedArticles.length,
    activeCategoryArticles.length,
    activeAuthorArticleCount,
    publishedToolsCount,
    publishedStoreItemCount,
    loadedProducts,
    isAwaitingColdArticleResolution,
    isAwaitingColdCategoryResolution,
    isAwaitingColdCatalogResolution,
    initialArticlesFetchSucceeded
  ]);

  // Deterministic single-count visit tracking (isolated from SEO/bookmark/re-render updates)
  useEffect(() => {
    const decision = appVisitTracker.shouldRecord({
      visitSeq: route.visitSeq ?? 1,
      routeType: effectiveRoute.routeType,
      pathname: effectiveRoute.pathname,
      articleId: activeArticle?.id,
      awaitingArticleResolution: isAwaitingColdArticleResolution
    });

    if (!decision.record) return;

    const visitedArticleId = activeArticle?.id;
    if (visitedArticleId) {
      appArticleViewSync.beginIncrement(visitedArticleId);
      setArticles(prev =>
        prev.map(a =>
          a.id === visitedArticleId ? { ...a, views: (a.views || 0) + 1 } : a
        )
      );
    }

    const recordPromise = StorageService.recordPageView(visitedArticleId, {
      deferRemote: (route.visitSeq ?? 1) === 1 && !isAwaitingColdArticleResolution
    });
    setAnalytics(StorageService.getAnalytics());
    trackRoutePageView(effectiveRoute.pathname);

    if (visitedArticleId && recordPromise && typeof recordPromise.finally === 'function') {
      recordPromise.finally(() => {
        const { shouldRefreshAuthoritative } = appArticleViewSync.finishIncrement(visitedArticleId);
        if (shouldRefreshAuthoritative && isAppMountedRef.current) {
          void syncAuthoritativeArticleViews(visitedArticleId);
        }
      });
    }
  }, [
    route.visitSeq,
    effectiveRoute.routeType,
    effectiveRoute.pathname,
    activeArticle?.id,
    isAwaitingColdArticleResolution
  ]);

  const handleSelectArticle = (art: Article) => {
    navigate(getArticlePath(art.slug));
  };

  const handleSelectProduct = (prod: DigitalProduct) => {
    navigate(`/store/${prod.slug}`);
  };

  const handleInitiateCheckout = (prod: DigitalProduct) => {
    navigate(`/checkout?product=${prod.slug}`);
  };

  const handleSelectCategory = (cat: string) => {
    navigate(getCategoryPath(cat));
  };

  const handleReaderBookmarksChange = (nextBookmarks: ReaderBookmark[]) => {
    const nextIds = new Set(nextBookmarks.map(b => b.articleId));
    const removedIds = new Set(
      readerBookmarks.filter(b => !nextIds.has(b.articleId)).map(b => b.articleId)
    );
    if (removedIds.size > 0) {
      const localStored = StorageService.getArticles();
      let changedLocal = false;
      for (const localArt of localStored) {
        if (removedIds.has(localArt.id) && localArt.isBookmarked) {
          StorageService.toggleBookmark(localArt.id);
          changedLocal = true;
        }
      }
      if (changedLocal) {
        refreshData();
      } else {
        setArticles(prev =>
          prev.map(a => (removedIds.has(a.id) && a.isBookmarked ? { ...a, isBookmarked: false } : a))
        );
      }
    }
    setReaderBookmarks(nextBookmarks);
  };

  const handleToggleBookmark = (articleId: string) => {
    const targetArticle = publishedArticles.find(a => a.id === articleId);
    const alreadySavedCloud = Boolean(readerSession && readerBookmarks.some(b => b.articleId === articleId));
    const alreadySavedLocal = Boolean(
      StorageService.getArticles().find(a => a.id === articleId)?.isBookmarked
    );
    const shouldSave = !(alreadySavedCloud || alreadySavedLocal);

    if (alreadySavedLocal !== shouldSave) {
      StorageService.toggleBookmark(articleId);
      refreshData();
    }

    if (readerSession) {
      import('./services/reader-library-service')
        .then(async ({ removeReaderBookmark, saveReaderBookmark }) => {
          if (!shouldSave) {
            await removeReaderBookmark(readerSession.user.uid, articleId);
            setReaderBookmarks(prev => prev.filter(b => b.articleId !== articleId));
          } else if (targetArticle) {
            const saved = await saveReaderBookmark(readerSession.user.uid, targetArticle);
            setReaderBookmarks(prev => [saved, ...prev.filter(b => b.articleId !== articleId)]);
          }
        })
        .catch(() => {});
    }
  };

  const handleOpenAdminPortal = () => {
    if (adminUser) {
      navigate('/admin');
    } else {
      setShouldLoadAuth(true);
      setIsLoginModalOpen(true);
    }
  };

  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if (!isAdminStudioShortcut(event)) return;
      event.preventDefault();
      if (adminUser) {
        navigate('/admin');
      } else {
        setShouldLoadAuth(true);
        setIsLoginModalOpen(true);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [adminUser]);

  const handleAdminLogout = async () => {
    const { logoutAdmin } = await import('./services/auth-service');
    await logoutAdmin();
    setAdminUser(null);
    navigate('/');
  };

  const bookmarkedArticles = useMemo(
    () =>
      publishedArticles.filter(
        a => a.isBookmarked || Boolean(readerSession && cloudBookmarkIds.has(a.id))
      ),
    [publishedArticles, readerSession, cloudBookmarkIds]
  );

  // Home page 10-section curation
  const currentHomePage = Math.min(Math.max(1, route.page || 1), totalHomePages);
  const leadArticle = useMemo(
    () => publishedArticles.find(a => a.isFeatured) || publishedArticles[0],
    [publishedArticles]
  );
  const editorsPicks = useMemo(
    () => publishedArticles.filter(a => a.id !== leadArticle?.id).slice(0, 3),
    [publishedArticles, leadArticle]
  );
  const trendingArticles = useMemo(() => {
    const flagged = publishedArticles.filter(a => a.isTrending && a.id !== leadArticle?.id);
    if (flagged.length >= 3) return flagged.slice(0, 3);
    return publishedArticles.filter(a => a.id !== leadArticle?.id).slice(0, 3);
  }, [publishedArticles, leadArticle]);

  const archiveArticles = useMemo(() => {
    const start = (currentHomePage - 1) * HOME_PAGE_SIZE;
    return publishedArticles.slice(start, start + HOME_PAGE_SIZE);
  }, [publishedArticles, currentHomePage]);

  const topLeaderboardAd = adSlots.find(s => s.type === 'leaderboard' && s.isEnabled);
  const nativeMidAd = adSlots.find(s => s.type === 'native-card' && s.isEnabled);

  const homepageFeaturedSponsors = useMemo(() => {
    if (!sponsorshipData || !sponsorshipHelpers) return [];
    return sponsorshipHelpers.selectActivePlacementsForSlot({
      placements: sponsorshipData.placements,
      campaigns: sponsorshipData.campaigns,
      slot: 'homepage-featured',
      settings: sponsorshipData.settings
    });
  }, [sponsorshipData, sponsorshipHelpers]);

  const homepageMidSponsors = useMemo(() => {
    if (!sponsorshipData || !sponsorshipHelpers) return [];
    return sponsorshipHelpers.selectActivePlacementsForSlot({
      placements: sponsorshipData.placements,
      campaigns: sponsorshipData.campaigns,
      slot: 'homepage-section',
      settings: sponsorshipData.settings
    });
  }, [sponsorshipData, sponsorshipHelpers]);

  const hasStoreSponsorships = useMemo(() => {
    if (!sponsorshipData || !sponsorshipHelpers || !sponsorshipData.settings.enableStorePlacements) return false;
    const featured = sponsorshipHelpers.selectActivePlacementsForSlot({
      placements: sponsorshipData.placements,
      campaigns: sponsorshipData.campaigns,
      slot: 'store-featured',
      settings: sponsorshipData.settings
    });
    const cat = sponsorshipHelpers.selectActivePlacementsForSlot({
      placements: sponsorshipData.placements,
      campaigns: sponsorshipData.campaigns,
      slot: 'store-category',
      settings: sponsorshipData.settings
    });
    return featured.length > 0 || cat.length > 0 || sponsorshipData.sponsoredProducts.some(
      sp => sp.placementSlots.includes('store-featured') || sp.placementSlots.includes('store-category')
    );
  }, [sponsorshipData, sponsorshipHelpers]);

  const checkoutStep: 'cart' | 'details' | 'payment' | 'confirmation' =
    route.routeType === 'checkout-details'
      ? 'details'
      : route.routeType === 'checkout-payment'
        ? 'payment'
        : route.routeType === 'checkout-confirmation'
          ? 'confirmation'
          : 'cart';

  const activeCategoryName = activeCategoryHub ? activeCategoryHub.name : 'all';

  const activeDisplayNetwork = useMemo(() => {
    if (!advertisingData) return null;
    return (
      advertisingData.networks.find(
        n => n.id === advertisingData.settings.activeNetworkId
      ) || null
    );
  }, [advertisingData]);

  const headerDisplayAd = useMemo(() => {
    if (!advertisingData || !advertisingHelpers) return null;
    return advertisingHelpers.resolveEligiblePlacementsForSurface({
      placements: advertisingData.placements,
      networks: advertisingData.networks,
      settings: advertisingData.settings,
      consent: adConsent,
      placementTypes: ['header'],
      routeType: effectiveRoute.routeType,
      pathname: effectiveRoute.pathname,
      deviceCategory,
      category: activeCategoryHub?.name || activeArticle?.category,
      article: activeArticle,
      categoryArticlesCount:
        effectiveRoute.routeType === 'category' ? activeCategoryArticles.length : undefined,
      isLoginModalOpen,
      hasFormOverlayOpen: isSubscribeOpen
    });
  }, [
    advertisingData,
    advertisingHelpers,
    adConsent,
    effectiveRoute.routeType,
    effectiveRoute.pathname,
    deviceCategory,
    activeCategoryHub?.name,
    activeArticle,
    activeCategoryArticles.length,
    isLoginModalOpen,
    isSubscribeOpen
  ]);

  const homepageDisplayAd = useMemo(() => {
    if (!advertisingData || !advertisingHelpers || effectiveRoute.routeType !== 'home') return null;
    return advertisingHelpers.resolveEligiblePlacementsForSurface({
      placements: advertisingData.placements,
      networks: advertisingData.networks,
      settings: advertisingData.settings,
      consent: adConsent,
      placementTypes: ['homepage'],
      routeType: 'home',
      pathname: effectiveRoute.pathname,
      deviceCategory,
      isLoginModalOpen,
      hasFormOverlayOpen: isSubscribeOpen
    });
  }, [advertisingData, advertisingHelpers, adConsent, effectiveRoute.routeType, effectiveRoute.pathname, deviceCategory, isLoginModalOpen, isSubscribeOpen]);

  const storeDisplayAd = useMemo(() => {
    if (!advertisingData || !advertisingHelpers || !isProductsCatalogView) return null;
    return advertisingHelpers.resolveEligiblePlacementsForSurface({
      placements: advertisingData.placements,
      networks: advertisingData.networks,
      settings: advertisingData.settings,
      consent: adConsent,
      placementTypes: ['store'],
      routeType: 'products',
      pathname: effectiveRoute.pathname,
      deviceCategory,
      isLoginModalOpen,
      hasFormOverlayOpen: isSubscribeOpen
    });
  }, [advertisingData, advertisingHelpers, adConsent, isProductsCatalogView, effectiveRoute.pathname, deviceCategory, isLoginModalOpen, isSubscribeOpen]);

  const footerDisplayAd = useMemo(() => {
    if (!advertisingData || !advertisingHelpers) return null;
    return advertisingHelpers.resolveEligiblePlacementsForSurface({
      placements: advertisingData.placements,
      networks: advertisingData.networks,
      settings: advertisingData.settings,
      consent: adConsent,
      placementTypes: ['footer'],
      routeType: effectiveRoute.routeType,
      pathname: effectiveRoute.pathname,
      deviceCategory,
      category: activeCategoryHub?.name || activeArticle?.category,
      article: activeArticle,
      categoryArticlesCount:
        effectiveRoute.routeType === 'category' ? activeCategoryArticles.length : undefined,
      isLoginModalOpen,
      hasFormOverlayOpen: isSubscribeOpen
    });
  }, [
    advertisingData,
    advertisingHelpers,
    adConsent,
    effectiveRoute.routeType,
    effectiveRoute.pathname,
    deviceCategory,
    activeCategoryHub?.name,
    activeArticle,
    activeCategoryArticles.length,
    isLoginModalOpen,
    isSubscribeOpen
  ]);

  useEffect(() => {
    if (!advertisingData || !advertisingHelpers || !activeDisplayNetwork) return;
    if (isAwaitingColdArticleResolution) return;
    const eligible = advertisingHelpers.shouldLoadAdNetworkScript({
      settings: advertisingData.settings,
      network: activeDisplayNetwork,
      consent: adConsent,
      routeType: effectiveRoute.routeType,
      pathname: effectiveRoute.pathname,
      isLoginModalOpen,
      hasFormOverlayOpen: isSubscribeOpen,
      article: activeArticle,
      categoryArticlesCount:
        effectiveRoute.routeType === 'category' ? activeCategoryArticles.length : undefined
    });
    if (!eligible) return;

    const visitKey = `${route.visitSeq ?? 1}:${effectiveRoute.routeType}:${effectiveRoute.pathname}:${activeArticle?.id || ''}`;
    if (trackedAdPageviewRef.current === visitKey) return;
    trackedAdPageviewRef.current = visitKey;

    import('./services/firestore-rest')
      .then(({ trackAdvertisingEventRest }) =>
        trackAdvertisingEventRest({
          eventType: 'eligible_pageview',
          placementId: 'page',
          placementType: 'page',
          networkId: activeDisplayNetwork.id,
          deviceCategory,
          routeType: effectiveRoute.routeType,
          ...(activeArticle?.id ? { articleId: activeArticle.id } : {})
        })
      )
      .catch(() => {});
  }, [
    advertisingData,
    advertisingHelpers,
    activeDisplayNetwork,
    adConsent,
    effectiveRoute.routeType,
    effectiveRoute.pathname,
    route.visitSeq,
    isLoginModalOpen,
    isSubscribeOpen,
    activeArticle,
    activeCategoryArticles.length,
    deviceCategory,
    isAwaitingColdArticleResolution
  ]);

  return (
    <LanguageProvider>
      {advertisingData && (
        <Suspense fallback={null}>
          <AdNetworkLoader
            settings={advertisingData.settings}
            network={activeDisplayNetwork}
            consent={adConsent}
            routeType={effectiveRoute.routeType}
            pathname={effectiveRoute.pathname}
            isLoginModalOpen={isLoginModalOpen}
            hasFormOverlayOpen={isSubscribeOpen}
            article={activeArticle}
            categoryArticlesCount={
              effectiveRoute.routeType === 'category' ? activeCategoryArticles.length : undefined
            }
          />
        </Suspense>
      )}
      <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
        <OfflineIndicator />

        <Navbar
          currentCategory={activeCategoryName}
          onSelectCategory={handleSelectCategory}
          onOpenAdmin={handleOpenAdminPortal}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenSubscribe={() => setIsSubscribeOpen(true)}
          isAdminView={isAdminView}
          onGoHome={() => navigate('/')}
          bookmarkCount={bookmarkedArticles.length}
          onToggleBookmarksView={() => navigate(isBookmarksView ? '/' : '/bookmarks')}
          isBookmarksView={isBookmarksView}
          isAccountView={route.routeType === 'account'}
          readerDisplayName={readerSession?.profile.displayName}
          onOpenAccount={() => navigate('/account')}
          isProductsView={isProductsCatalogView || isProductDetailView || isAffiliateDetailView}
          onOpenStore={() => navigate('/store')}
          isToolsView={route.routeType === 'tools'}
          onOpenTools={() => navigate('/tools')}
          isAboutView={route.routeType === 'about'}
          onOpenAbout={() => navigate('/about')}
          categories={categories}
          categoryArticleCounts={categoryArticleCounts}
        />

        <main className="flex-1">
          {headerDisplayAd &&
            headerDisplayAd.mode !== 'blocked' &&
            headerDisplayAd.placements.slice(0, 1).map(plc => (
              <div key={`header-ad-${plc.id}`} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
                <Suspense
                  fallback={
                    <div
                      aria-hidden="true"
                      style={{ minHeight: `${Math.max(50, Math.min(600, Math.round(plc.minHeightPx || 100))) + 44}px` }}
                      className="w-full"
                    />
                  }
                >
                  <AdPlacement
                    placement={plc}
                    network={headerDisplayAd.network}
                    mode={headerDisplayAd.mode}
                    deviceCategory={deviceCategory}
                    routeType={effectiveRoute.routeType}
                    articleId={activeArticle?.id}
                    disclosureText={advertisingData?.settings.disclosureText}
                    nonPersonalized={headerDisplayAd.nonPersonalized}
                    className="my-0!"
                  />
                </Suspense>
              </div>
            ))}
          {route.routeType === 'admin' ? (
            isAuthLoading ? (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-2xl border border-stone-200 text-center space-y-4">
                <div className="w-8 h-8 rounded-full border-2 border-blue-900 border-t-transparent animate-spin mx-auto" />
                <p className="text-xs text-stone-500 font-mono">
                  Verifying administrator authorization...
                </p>
              </div>
            ) : adminUser ? (
              <ErrorBoundary fallbackTitle="Publisher Studio CMS">
                <Suspense
                  fallback={
                    <div className="p-12 text-center text-stone-500 font-mono text-xs">
                      Loading Publisher Studio...
                    </div>
                  }
                >
                  <AdminDashboard
                    articles={articles}
                    adSlots={adminAdSlots}
                    adMetricsStatus={adMetricsLoadStatus}
                    analytics={analytics}
                    mediaAssets={mediaAssets}
                    onMediaChange={(nextMedia: MediaAsset[]) => {
                      setMediaAssets(nextMedia);
                      StorageService.saveMedia(nextMedia);
                    }}
                    categories={categories}
                    categoriesSeededInFirestore={categoriesSeededInFirestore}
                    onCategoriesChange={(nextCategories: CategoryHubConfig[]) => {
                      const saved = StorageService.saveCategories(nextCategories);
                      setCategories(saved);
                    }}
                    authors={authors}
                    authorsSeededInFirestore={authorsSeededInFirestore}
                    onAuthorsChange={(nextAuthors: AuthorProfile[]) => {
                      const saved = StorageService.saveAuthors(nextAuthors);
                      setAuthors(saved);
                    }}
                    onRefreshData={refreshData}
                    hasLiveAdminSync={Boolean(adminUser?.uid && isAdminView)}
                    onArticleCommitted={handleAdminArticleCommitted}
                    onArticleDeleted={handleAdminArticleDeleted}
                    onActiveTabChange={setActiveAdminTab}
                    onPreviewSERP={(art: Article) => setSerpPreviewArticle(art)}
                    onExitAdmin={() => navigate('/')}
                    adminEmail={adminUser?.email}
                    adminUser={adminUser}
                    onLogout={handleAdminLogout}
                  />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <div className="max-w-md mx-auto my-16 p-8 bg-white rounded-2xl border border-stone-200 text-center space-y-4 shadow-sm">
                <h2 className="text-xl font-serif font-bold text-stone-900">
                  Administrator Access Required
                </h2>
                <p className="text-xs text-stone-600">
                  Sign in with an authorized administrator account to access the EIRVAN Publisher Studio.
                </p>
                <button
                  onClick={() => setIsLoginModalOpen(true)}
                  className="w-full py-3 bg-stone-900 hover:bg-blue-900 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  Sign In to Studio
                </button>
              </div>
            )
          ) : isAwaitingColdArticleResolution || isAwaitingColdCategoryResolution ? (
            <div className="max-w-3xl mx-auto my-20 p-10 text-center space-y-3">
              <div className="w-8 h-8 rounded-full border-2 border-blue-900 border-t-transparent animate-spin mx-auto" />
              <p className="text-xs font-mono text-stone-500">
                {isAwaitingColdCategoryResolution ? 'Loading editorial desk...' : 'Loading dispatch...'}
              </p>
            </div>
          ) : effectiveRoute.routeType === 'not-found' ? (
            <Suspense fallback={null}>
              <NotFoundPage onOpenSearch={() => setIsSearchOpen(true)} />
            </Suspense>
          ) : activeArticle ? (
            (() => {
              const LoadedArticleView = getLoadedArticleView();
              if (!LoadedArticleView) {
                return (
                  <div className="max-w-4xl mx-auto my-20 p-10 text-center space-y-3">
                    <div className="w-8 h-8 rounded-full border-2 border-blue-900 border-t-transparent animate-spin mx-auto" />
                    <p className="text-xs font-mono text-stone-500">Loading dispatch...</p>
                  </div>
                );
              }
              return (
                <LoadedArticleView
                  article={activeArticle}
                  allArticles={publishedArticles}
                  adSlots={adSlots}
                  affiliateData={affiliateData}
                  sponsorshipData={sponsorshipData}
                  advertisingBundle={advertisingData}
                  adConsent={adConsent}
                  deviceCategory={deviceCategory}
                  readerSession={readerSession}
                  readerBookmarks={readerBookmarks}
                  readerLists={readerLists}
                  onReaderListsChange={setReaderLists}
                  onReaderSessionRefresh={setReaderSession}
                  onNavigate={url => navigate(url)}
                  onBack={() => navigate('/')}
                  onSelectArticle={handleSelectArticle}
                  onSelectAffiliateProduct={slug => navigate(`/store/affiliate/${slug}`)}
                  onToggleBookmark={handleToggleBookmark}
                />
              );
            })()
          ) : activeCategoryHub ? (
            <Suspense fallback={<div className="max-w-7xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading desk...</div>}>
              <CategoryHubPage
                hub={activeCategoryHub}
                articles={activeCategoryArticles}
                currentPage={route.page || 1}
                pageSize={HOME_PAGE_SIZE}
                advertisingBundle={advertisingData}
                adConsent={adConsent}
                deviceCategory={deviceCategory}
                onSelectArticle={handleSelectArticle}
                onToggleBookmark={handleToggleBookmark}
              />
            </Suspense>
          ) : route.routeType === 'search' ? (
            <Suspense fallback={<div className="max-w-6xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading search archive...</div>}>
              <SearchPage
                articles={publishedArticles}
                initialQuery={route.queryParams.q || ''}
                advertisingBundle={advertisingData}
                adConsent={adConsent}
                deviceCategory={deviceCategory}
                onSelectArticle={handleSelectArticle}
                onToggleBookmark={handleToggleBookmark}
              />
            </Suspense>
          ) : route.routeType === 'tools' ? (
            (() => {
              const LoadedToolsPage = getLoadedToolsPage();
              if (!LoadedToolsPage) {
                return (
                  <div className="max-w-6xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-600">
                    Loading interactive tools...
                  </div>
                );
              }
              return (
                <LoadedToolsPage
                  articles={publishedArticles}
                  categories={categories}
                  isLoadingCatalog={isAwaitingColdCatalogResolution}
                  onSelectArticle={handleSelectArticle}
                  onHydrateArticle={(hydrated: Article) => {
                    setArticles(prev => {
                      const exists = prev.some(a => a.id === hydrated.id || a.slug === hydrated.slug);
                      const next = exists
                        ? prev.map(a => (a.id === hydrated.id || a.slug === hydrated.slug ? { ...a, ...hydrated } : a))
                        : [hydrated, ...prev];
                      StorageService.saveArticles(next);
                      return next;
                    });
                  }}
                  onBackToHome={() => navigate('/')}
                />
              );
            })()
          ) : route.routeType === 'about' ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading...</div>}>
              <AboutPage
                onBackToHome={() => navigate('/')}
                onSelectCategory={handleSelectCategory}
                authors={authors}
              />
            </Suspense>
          ) : route.routeType === 'editorial-policy' ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading...</div>}>
              <EditorialPolicyPage onBackToHome={() => navigate('/')} />
            </Suspense>
          ) : route.routeType === 'corrections-policy' ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading...</div>}>
              <CorrectionsPolicyPage onBackToHome={() => navigate('/')} />
            </Suspense>
          ) : route.routeType === 'contact' ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading...</div>}>
              <ContactPage onBackToHome={() => navigate('/')} />
            </Suspense>
          ) : route.routeType === 'terms' ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading...</div>}>
              <TermsPage onBackToHome={() => navigate('/')} />
            </Suspense>
          ) : route.routeType === 'privacy' ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading...</div>}>
              <PrivacyPage onBackToHome={() => navigate('/')} />
            </Suspense>
          ) : route.routeType === 'advertise' ? (
            <Suspense fallback={<div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading sponsorships...</div>}>
              <AdvertisePage
                onBackToHome={() => navigate('/')}
                sponsorshipBundle={sponsorshipData}
              />
            </Suspense>
          ) : isProductsCatalogView ? (
            (() => {
              const LoadedProductsView = getLoadedProductsView();
              const hasAffiliateStoreItems = Boolean(
                affiliateData && affiliateData.products.some(p => p.status === 'published' && p.showInStore)
              );
              return (
                <>
                  {(hasAffiliateStoreItems || hasStoreSponsorships) && (
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
                        Store Sections
                      </span>
                      <div className="inline-flex flex-wrap rounded-lg border border-stone-200 bg-white p-1 gap-1">
                        {(
                          [
                            { id: 'all', label: 'All Store' },
                            { id: 'digital', label: 'EIRVAN Digital Downloads' },
                            ...(hasAffiliateStoreItems
                              ? [{ id: 'affiliate' as const, label: 'Partner Gear & Recommendations' }]
                              : []),
                            ...(hasStoreSponsorships
                              ? [{ id: 'sponsored' as const, label: 'Sponsored Partners' }]
                              : [])
                          ] as Array<{ id: 'all' | 'digital' | 'affiliate' | 'sponsored'; label: string }>
                        ).map(tab => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStoreSectionFilter(tab.id)}
                            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                              storeSectionFilter === tab.id
                                ? 'bg-stone-900 text-white'
                                : 'text-stone-600 hover:text-stone-900'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {sponsorshipData && (storeSectionFilter === 'all' || storeSectionFilter === 'sponsored') && (
                    <Suspense fallback={null}>
                      <SponsoredStoreSection bundle={sponsorshipData} variant="featured" />
                    </Suspense>
                  )}

                  {(storeSectionFilter === 'all' || storeSectionFilter === 'digital') && (
                    LoadedProductsView ? (
                      <LoadedProductsView
                        products={loadedProducts.filter(p => isPublicPublishedDigitalProduct(p))}
                        isLoading={!productsSettled && loadedProducts.length === 0}
                        onSelectProduct={handleSelectProduct}
                        onInitiateCheckout={handleInitiateCheckout}
                        onDownloadRecorded={(prodId: string) => {
                          setLoadedProducts(prev =>
                            prev.map(p => (p.id === prodId ? { ...p, downloadCount: (p.downloadCount || 0) + 1 } : p))
                          );
                        }}
                      />
                    ) : (
                      <div className="max-w-6xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">
                        Loading store...
                      </div>
                    )
                  )}

                  {sponsorshipData && (storeSectionFilter === 'all' || storeSectionFilter === 'sponsored') && (
                    <Suspense fallback={null}>
                      <SponsoredStoreSection bundle={sponsorshipData} variant="catalog" />
                    </Suspense>
                  )}

                  {(storeSectionFilter === 'all' || storeSectionFilter === 'affiliate') && affiliateData && (
                    <Suspense fallback={null}>
                      <AffiliateStoreSection
                        products={affiliateData.products}
                        offers={affiliateData.offers}
                        platforms={affiliateData.platforms}
                        settings={affiliateData.settings}
                        onSelectAffiliateProduct={(slug: string) => navigate(`/store/affiliate/${slug}`)}
                      />
                    </Suspense>
                  )}

                  {storeDisplayAd &&
                    storeDisplayAd.mode !== 'blocked' &&
                    storeDisplayAd.placements.slice(0, 1).map(plc => (
                      <div key={`store-ad-${plc.id}`} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
                        <Suspense
                          fallback={
                            <div
                              aria-hidden="true"
                              style={{ minHeight: `${Math.max(50, Math.min(600, Math.round(plc.minHeightPx || 100))) + 44}px` }}
                              className="w-full my-6"
                            />
                          }
                        >
                          <AdPlacement
                            placement={plc}
                            network={storeDisplayAd.network}
                            mode={storeDisplayAd.mode}
                            deviceCategory={deviceCategory}
                            routeType="products"
                            disclosureText={advertisingData?.settings.disclosureText}
                            nonPersonalized={storeDisplayAd.nonPersonalized}
                          />
                        </Suspense>
                      </div>
                    ))}
                </>
              );
            })()
          ) : route.routeType === 'affiliate-product' && !activeAffiliateProduct && !affiliateSettled ? (
            <div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">
              Loading recommended product...
            </div>
          ) : isAffiliateDetailView && activeAffiliateProduct && affiliateData ? (
            <Suspense fallback={<div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading product...</div>}>
              <AffiliateProductDetailView
                product={activeAffiliateProduct}
                allProducts={affiliateData.products}
                offers={affiliateData.offers}
                platforms={affiliateData.platforms}
                settings={affiliateData.settings}
                onBack={() => navigate('/store')}
                onSelectAffiliateProduct={(slug: string) => navigate(`/store/affiliate/${slug}`)}
              />
            </Suspense>
          ) : route.routeType === 'product' && !activeProduct && !productsSettled ? (
            <div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">
              Loading digital product...
            </div>
          ) : isProductDetailView && activeProduct ? (
            (() => {
              const LoadedProductDetailView = getLoadedProductDetailView();
              if (!LoadedProductDetailView) {
                return (
                  <div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">
                    Loading digital product...
                  </div>
                );
              }
              return (
                <LoadedProductDetailView
                  product={activeProduct}
                  relatedProducts={loadedProducts
                    .filter(p => p.id !== activeProduct.id && isPublicPublishedDigitalProduct(p))
                    .slice(0, 3)}
                  onInitiateCheckout={handleInitiateCheckout}
                  onBack={() => navigate('/store')}
                  onDownloadRecorded={(prodId: string) => {
                    setLoadedProducts(prev =>
                      prev.map(p => (p.id === prodId ? { ...p, downloadCount: (p.downloadCount || 0) + 1 } : p))
                    );
                  }}
                />
              );
            })()
          ) : isCheckoutView ? (
            <Suspense fallback={<div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading checkout...</div>}>
              <CheckoutView
                initialStep={checkoutStep}
                products={loadedProducts.filter(p => isPublicPublishedDigitalProduct(p))}
                selectedProductSlug={route.queryParams.product}
              />
            </Suspense>
          ) : route.routeType === 'author' && activeAuthor ? (
            <Suspense fallback={<div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading author profile...</div>}>
              <AuthorProfilePage
                author={activeAuthor}
                articles={publishedArticles}
                onSelectArticle={handleSelectArticle}
                onToggleBookmark={handleToggleBookmark}
                onGoHome={() => navigate('/')}
              />
            </Suspense>
          ) : route.routeType === 'account' ? (
            <ErrorBoundary fallbackTitle="Reader Account">
              <Suspense fallback={<div className="max-w-5xl mx-auto px-4 py-16 text-center text-xs font-mono text-stone-500">Loading reader account...</div>}>
                <ReaderAccountPage
                  route={route}
                  articles={publishedArticles}
                  affiliateData={affiliateData}
                  sponsorshipData={sponsorshipData}
                  readerSession={readerSession}
                  authLoading={readerAuthLoading}
                  bookmarks={readerBookmarks}
                  lists={readerLists}
                  onBookmarksChange={handleReaderBookmarksChange}
                  onListsChange={setReaderLists}
                  onSessionRefresh={setReaderSession}
                  onNavigate={(url: string) => navigate(url)}
                />
              </Suspense>
            </ErrorBoundary>
          ) : isBookmarksView ? (
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
              <header className="border-b border-stone-200 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <span className="text-xs font-mono uppercase tracking-widest text-stone-500 block mb-2">
                    Local Browser Reading List
                  </span>
                  <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900">
                    Saved Articles ({bookmarkedArticles.length})
                  </h1>
                </div>
                <Link
                  href="/"
                  className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Back to Dispatch</span>
                </Link>
              </header>

              {bookmarkedArticles.length === 0 ? (
                <div className="p-12 text-center bg-white rounded-2xl border border-stone-200 max-w-xl mx-auto space-y-4">
                  <Bookmark className="w-8 h-8 text-stone-300 mx-auto" aria-hidden="true" />
                  <h2 className="text-lg font-serif font-bold text-stone-900">
                    No Saved Articles Yet
                  </h2>
                  <p className="text-sm text-stone-600">
                    Use the Save button on any article to store a reading shortcut in your browser.
                  </p>
                  <Link
                    href="/"
                    className="inline-block px-5 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-900 transition-colors"
                  >
                    Browse Published Articles
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {bookmarkedArticles.map((art, idx) => (
                    <ArticleCard
                      key={art.id}
                      article={art}
                      variant="secondary"
                      priority={idx === 0}
                      onSelect={handleSelectArticle}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            /* 10-SECTION EDITORIAL HOMEPAGE (/ or /page/:n) */
            <div>
              {topLeaderboardAd && (
                <div className="pt-3">
                  <Suspense fallback={null}>
                    <AdBanner slot={topLeaderboardAd} onRefreshData={refreshData} />
                  </Suspense>
                </div>
              )}

              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-16">
                {/* SECTION 1: MASTHEAD INTRO & 5-DESK INDEX */}
                <header className="border-b border-stone-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                  <div className="space-y-3 max-w-2xl">
                    <div className="text-xs font-mono uppercase tracking-widest text-stone-500">
                      Explore · Learn · Stay Informed
                    </div>
                    <h1 className="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">
                      {currentHomePage > 1
                        ? `EIRVAN Archive — Page ${currentHomePage}`
                        : 'Practical Guides, Interactive Tools & Analytical Explainers'}
                    </h1>
                    <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                      Evidence-based guides, useful calculators, and clear explainers across Technology, Business, Education, Lifestyle, and News.
                    </p>
                  </div>

                  <nav
                    aria-label="Primary Editorial Categories"
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Link
                      href="/"
                      className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors min-h-[44px] flex items-center ${
                        currentHomePage === 1
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-blue-900'
                      }`}
                    >
                      {publishedArticles.length > 0 ? `All (${publishedArticles.length})` : 'All Desks'}
                    </Link>
                    {categories
                      .filter(hub => publishedArticles.length === 0 || (categoryArticleCounts[hub.slug] ?? 0) > 0)
                      .map(hub => {
                        const count = categoryArticleCounts[hub.slug] ?? 0;
                        return (
                          <Link
                            key={hub.slug}
                            href={`/category/${hub.slug}`}
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-stone-700 border border-stone-200 hover:border-blue-900 hover:text-blue-900 transition-colors min-h-[44px] flex items-center"
                          >
                            {publishedArticles.length > 0 ? `${hub.name} (${count})` : hub.name}
                          </Link>
                        );
                      })}
                  </nav>
                </header>

                {/* FEATURED HOMEPAGE SPONSOR SPOTLIGHT (Page 1) */}
                {currentHomePage === 1 && sponsorshipData && homepageFeaturedSponsors.length > 0 && (
                  <Suspense fallback={null}>
                    <section aria-label="Featured Sponsor Placements" className="space-y-4">
                      {homepageFeaturedSponsors.slice(0, 1).map(plc => (
                        <SponsoredPlacementCard
                          key={plc.id}
                          placement={plc}
                          product={
                            plc.sponsoredProductId
                              ? sponsorshipData.sponsoredProducts.find(sp => sp.id === plc.sponsoredProductId)
                              : undefined
                          }
                          campaign={sponsorshipData.campaigns.find(c => c.id === plc.campaignId)}
                          settings={sponsorshipData.settings}
                          source="homepage"
                          className="my-0!"
                        />
                      ))}
                    </section>
                  </Suspense>
                )}

                {/* SECTION 2: LEAD FEATURED STORY (Page 1) */}
                {currentHomePage === 1 && leadArticle && (
                  <section aria-label="Featured Story">
                    <ArticleCard
                      article={leadArticle}
                      variant="lead"
                      priority
                      onSelect={handleSelectArticle}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  </section>
                )}

                {/* SECTION 3: EDITOR'S PICKS (Page 1) */}
                {currentHomePage === 1 && editorsPicks.length > 0 && (
                  <section aria-label="Editor's Picks" className="space-y-6">
                    <div className="flex items-end justify-between border-b border-stone-200 pb-3">
                      <div>
                        <span className="text-xs font-mono uppercase tracking-widest text-stone-500 block">
                          Editor&apos;s Selection
                        </span>
                        <h2 className="text-2xl font-serif font-bold text-stone-900 mt-1">
                          Essential Research Briefings
                        </h2>
                      </div>
                      <Link
                        href="/editorial-policy"
                        className="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap"
                      >
                        Our Review Standards →
                      </Link>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {editorsPicks.map(art => (
                        <ArticleCard
                          key={art.id}
                          article={art}
                          variant="secondary"
                          onSelect={handleSelectArticle}
                          onToggleBookmark={handleToggleBookmark}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* SECTION 4: CATEGORY SPOTLIGHT GRIDS ACROSS POPULATED DESKS (Page 1) */}
                {currentHomePage === 1 && (
                  <section aria-label="Coverage by Editorial Desk" className="space-y-8">
                    <div className="border-b border-stone-200 pb-3">
                      <span className="text-xs font-mono uppercase tracking-widest text-stone-500 block">
                        Editorial Desks
                      </span>
                      <h2 className="text-2xl font-serif font-bold text-stone-900 mt-1">
                        Explore by Subject Area
                      </h2>
                    </div>

                    {(() => {
                      const activeDesks = categories.filter(
                        hub => publishedArticles.length === 0 || (categoryArticleCounts[hub.slug] ?? 0) > 0
                      );
                      const developingDesks = publishedArticles.length > 0
                        ? categories.filter(hub => (categoryArticleCounts[hub.slug] ?? 0) === 0)
                        : [];

                      return (
                        <div className="space-y-8">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                            {activeDesks.map(hub => {
                              const catArts = publishedArticles
                                .filter(a => findCategoryHubForArticle(a.category, categories)?.slug === hub.slug)
                                .slice(0, 2);
                              return (
                                <div
                                  key={hub.slug}
                                  className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5 flex flex-col justify-between"
                                >
                                  <div className="space-y-4">
                                    <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                                      <div>
                                        <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
                                          {hub.kicker}
                                        </span>
                                        <h3 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
                                          {hub.name}
                                        </h3>
                                      </div>
                                      <Link
                                        href={`/category/${hub.slug}`}
                                        className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap min-h-[44px] -my-2"
                                      >
                                        <span>View All</span>
                                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                      </Link>
                                    </div>

                                    <p className="text-xs text-stone-600 leading-relaxed">
                                      {hub.description}
                                    </p>

                                    {catArts.length > 0 ? (
                                      <div className="divide-y divide-stone-100">
                                        {catArts.map(art => (
                                          <ArticleCard
                                            key={art.id}
                                            article={art}
                                            variant="compact"
                                            onSelect={handleSelectArticle}
                                            onToggleBookmark={handleToggleBookmark}
                                          />
                                        ))}
                                      </div>
                                    ) : (
                                      <p className="text-[11px] font-mono text-stone-500 pt-2 border-t border-stone-100">
                                        No published articles in this desk yet.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {developingDesks.length > 0 && (
                            <div className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="space-y-1">
                                <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
                                  Additional Publication Desks
                                </span>
                                <p className="text-xs text-stone-600">
                                  Additional coverage in{' '}
                                  {developingDesks.map(d => d.name).join(' and ')}{' '}
                                  will appear here as articles complete editorial review.
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {developingDesks.map(hub => (
                                  <Link
                                    key={hub.slug}
                                    href={`/category/${hub.slug}`}
                                    className="px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:border-blue-900 hover:text-blue-900 transition-colors"
                                  >
                                    {hub.name} Desk
                                  </Link>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </section>
                )}

                {/* SECTION 5: MID-PAGE NATIVE SPONSOR SLOT */}
                {sponsorshipData && homepageMidSponsors.length > 0 ? (
                  <Suspense fallback={null}>
                    <div className="space-y-4">
                      {homepageMidSponsors.slice(0, 2).map(plc => (
                        <SponsoredPlacementCard
                          key={plc.id}
                          placement={plc}
                          product={
                            plc.sponsoredProductId
                              ? sponsorshipData.sponsoredProducts.find(sp => sp.id === plc.sponsoredProductId)
                              : undefined
                          }
                          campaign={sponsorshipData.campaigns.find(c => c.id === plc.campaignId)}
                          settings={sponsorshipData.settings}
                          source="homepage"
                          className="my-0!"
                        />
                      ))}
                    </div>
                  </Suspense>
                ) : nativeMidAd ? (
                  <div className="py-2">
                    <Suspense fallback={null}>
                      <AdBanner slot={nativeMidAd} onRefreshData={refreshData} />
                    </Suspense>
                  </div>
                ) : null}

                {homepageDisplayAd &&
                  homepageDisplayAd.mode !== 'blocked' &&
                  homepageDisplayAd.placements.slice(0, 1).map(plc => (
                    <Suspense
                      key={`home-ad-${plc.id}`}
                      fallback={
                        <div
                          aria-hidden="true"
                          style={{ minHeight: `${Math.max(50, Math.min(600, Math.round(plc.minHeightPx || 100))) + 44}px` }}
                          className="w-full"
                        />
                      }
                    >
                      <AdPlacement
                        placement={plc}
                        network={homepageDisplayAd.network}
                        mode={homepageDisplayAd.mode}
                        deviceCategory={deviceCategory}
                        routeType="home"
                        disclosureText={advertisingData?.settings.disclosureText}
                        nonPersonalized={homepageDisplayAd.nonPersonalized}
                        className="my-0!"
                      />
                    </Suspense>
                  ))}

                {/* SECTION 6: TRENDING & RECENT ARCHIVE WITH CRAWLABLE PAGINATION */}
                <section aria-label="Published Briefings Archive" className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200 pb-3">
                    <div>
                      <span className="text-xs font-mono uppercase tracking-widest text-stone-500 block">
                        Publication Ledger · Page {currentHomePage} of {totalHomePages}
                      </span>
                      <h2 className="text-2xl font-serif font-bold text-stone-900 mt-1">
                        {currentHomePage > 1
                          ? `Published Archive (Page ${currentHomePage})`
                          : 'Latest Published Dispatches & Field Guides'}
                      </h2>
                    </div>
                    <span className="text-xs font-mono text-stone-500 tabular-nums">
                      {publishedArticles.length} Published Articles
                    </span>
                  </div>

                  {archiveArticles.length > 0 ? (
                    <div className="bg-white border border-stone-200 rounded-2xl divide-y divide-stone-100 px-4 sm:px-6">
                      {archiveArticles.map(art => (
                        <ArticleCard
                          key={art.id}
                          article={art}
                          variant="compact"
                          onSelect={handleSelectArticle}
                          onToggleBookmark={handleToggleBookmark}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-white border border-amber-300 rounded-2xl p-6 sm:p-8 space-y-4">
                      <div className="text-xs font-mono uppercase tracking-wider text-amber-900 font-semibold">
                        Editorial Governance Gate Active
                      </div>
                      <h3 className="text-lg font-serif font-bold text-stone-900">
                        No Publicly Approved Dispatches Currently Released
                      </h3>
                      <p className="text-sm text-stone-600 max-w-3xl leading-relaxed">
                        Unapproved or in-review candidate drafts are strictly withheld from public output, sitemaps, and syndication feeds until an authorized named editor completes primary-source verification.
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold pt-1">
                        <Link href="/editorial-policy" className="text-blue-900 hover:underline">
                          Editorial Policy →
                        </Link>
                        <Link href="/about" className="text-blue-900 hover:underline">
                          About &amp; Masthead →
                        </Link>
                        <Link href="/store" className="text-blue-900 hover:underline">
                          Digital Store →
                        </Link>
                        <Link href="/contact" className="text-blue-900 hover:underline">
                          Editorial Desk Contact →
                        </Link>
                      </div>
                    </div>
                  )}

                  {totalHomePages > 1 && (
                    <nav
                      aria-label="Archive pagination"
                      className="pt-2 flex flex-wrap items-center justify-between gap-4 text-xs font-medium"
                    >
                      <div>
                        {currentHomePage > 1 ? (
                          <Link
                            href={getCategoryPath('all', currentHomePage - 1)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-stone-200 rounded-lg text-stone-800 hover:border-blue-900"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Previous Page</span>
                          </Link>
                        ) : (
                          <span className="text-stone-600">Page 1 of {totalHomePages}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {Array.from({ length: totalHomePages }, (_, i) => i + 1).map(p => (
                          <Link
                            key={p}
                            href={getCategoryPath('all', p)}
                            aria-current={p === currentHomePage ? 'page' : undefined}
                            className={`px-3.5 py-2 rounded-lg tabular-nums ${
                              p === currentHomePage
                                ? 'bg-stone-900 text-white font-semibold'
                                : 'bg-white border border-stone-200 text-stone-700 hover:border-blue-900'
                            }`}
                          >
                            {p}
                          </Link>
                        ))}
                      </div>

                      <div>
                        {currentHomePage < totalHomePages && (
                          <Link
                            href={getCategoryPath('all', currentHomePage + 1)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-stone-200 rounded-lg text-stone-800 hover:border-blue-900"
                          >
                            <span>Next Page</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </nav>
                  )}
                </section>

                {/* SECTION 7: TOPIC CLUSTERS & RESEARCH COLLECTIONS */}
                <section
                  aria-label="Topic Collections"
                  className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-100 pb-4">
                    <div>
                      <span className="text-xs font-mono uppercase tracking-widest text-stone-500 block">
                        Topical Clusters
                      </span>
                      <h2 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 mt-1">
                        Browse Core Coverage Clusters
                      </h2>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categories.map(hub => (
                      <Link
                        key={hub.slug}
                        href={`/category/${hub.slug}`}
                        className="p-4 rounded-xl bg-stone-50 border border-stone-200 hover:border-blue-900 transition-colors space-y-1.5 group"
                      >
                        <div className="text-xs font-mono uppercase text-stone-500">
                          {hub.name}
                        </div>
                        <div className="font-serif font-bold text-stone-900 group-hover:text-blue-900 transition-colors">
                          {hub.pillarTopic}
                        </div>
                        <div className="text-xs text-stone-600">
                          {hub.clusters.join(' · ')}
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>

                {/* SECTION 8: FAQ KNOWLEDGE HUB */}
                <Suspense fallback={null}>
                  <FAQSection articles={publishedArticles} onSelectArticle={handleSelectArticle} categories={categories} />
                </Suspense>

                {/* SECTION 9: READER DISPATCH INVITATION */}
                <section
                  aria-label="Weekly Dispatch and RSS Access"
                  className="bg-stone-900 text-stone-100 rounded-2xl p-8 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
                >
                  <div className="space-y-2 max-w-2xl">
                    <span className="text-xs font-mono uppercase tracking-widest text-stone-300 block">
                      Direct Publication Access
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white">
                      Follow EIRVAN Without Paywalls or Algorithms
                    </h2>
                    <p className="text-sm text-stone-300 leading-relaxed">
                      Every published dispatch is syndicated via open RSS 2.0 XML and cross-checked by named masthead editors.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsSubscribeOpen(true)}
                      className="px-5 py-3 bg-white text-stone-900 hover:bg-stone-100 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      Dispatch Updates
                    </button>
                    <a
                      href="/rss.xml"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 py-3 border border-stone-600 hover:border-white text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      Open RSS 2.0 Feed
                    </a>
                  </div>
                </section>

                {/* SECTION 10: EDITORIAL TRUST & VERIFICATION STRIP */}
                <section
                  aria-label="Editorial Trust Standards"
                  className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
                >
                  <div className="flex items-start gap-4 max-w-2xl">
                    <ShieldCheck className="w-6 h-6 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <h2 className="font-serif font-bold text-lg text-stone-900">
                        Transparent Sourcing, Human Review &amp; Public Errata
                      </h2>
                      <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                        Read how EIRVAN separates primary reporting from opinion, discloses any AI drafting assistance, and logs timestamped factual corrections.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs font-semibold">
                    <Link
                      href="/about"
                      className="px-4 py-2.5 rounded-lg border border-stone-200 text-stone-800 hover:border-blue-900 transition-colors"
                    >
                      Masthead &amp; About
                    </Link>
                    <Link
                      href="/editorial-policy"
                      className="px-4 py-2.5 rounded-lg border border-stone-200 text-stone-800 hover:border-blue-900 transition-colors"
                    >
                      Editorial Policy
                    </Link>
                    <Link
                      href="/corrections-policy"
                      className="px-4 py-2.5 rounded-lg border border-stone-200 text-stone-800 hover:border-blue-900 transition-colors"
                    >
                      Corrections Policy
                    </Link>
                  </div>
                </section>

                {/* Trending Quick Links Fallback for Readers */}
                {trendingArticles.length > 0 && currentHomePage === 1 && (
                  <aside aria-label="Popular Briefings" className="text-xs text-stone-500 flex flex-wrap items-center gap-x-4 gap-y-2 pt-2">
                    <span className="font-mono uppercase tracking-wider font-semibold text-stone-700 inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Direct Briefings:</span>
                    </span>
                    {trendingArticles.map(art => (
                      <Link
                        key={art.id}
                        href={getArticlePath(art.slug)}
                        className="text-stone-600 hover:text-blue-900 underline underline-offset-4 inline-flex items-center min-h-[44px] -my-2"
                      >
                        {art.title}
                      </Link>
                    ))}
                  </aside>
                )}
              </div>
            </div>
          )}
          {footerDisplayAd &&
            footerDisplayAd.mode !== 'blocked' &&
            footerDisplayAd.placements.slice(0, 1).map(plc => (
              <div key={`footer-ad-${plc.id}`} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
                <Suspense
                  fallback={
                    <div
                      aria-hidden="true"
                      style={{ minHeight: `${Math.max(50, Math.min(600, Math.round(plc.minHeightPx || 100))) + 44}px` }}
                      className="w-full"
                    />
                  }
                >
                  <AdPlacement
                    placement={plc}
                    network={footerDisplayAd.network}
                    mode={footerDisplayAd.mode}
                    deviceCategory={deviceCategory}
                    routeType={effectiveRoute.routeType}
                    articleId={activeArticle?.id}
                    disclosureText={advertisingData?.settings.disclosureText}
                    nonPersonalized={footerDisplayAd.nonPersonalized}
                    className="my-0!"
                  />
                </Suspense>
              </div>
            ))}
        </main>

        {route.routeType !== 'admin' && (
          <Footer
            onSelectCategory={handleSelectCategory}
            onOpenAdmin={handleOpenAdminPortal}
            onOpenAbout={() => navigate('/about')}
            onOpenTerms={() => navigate('/terms')}
            onOpenPrivacy={() => navigate('/privacy')}
            onOpenAdChoices={() => setIsAdChoicesOpen(true)}
            categories={categories}
          />
        )}

        {advertisingData && (
          <Suspense fallback={null}>
            <AdConsentBanner
              settings={advertisingData.settings}
              consent={adConsent}
              routeType={effectiveRoute.routeType}
              isLoginModalOpen={isLoginModalOpen}
              hasFormOverlayOpen={isSubscribeOpen}
              onConsentChange={setAdConsent}
            />
          </Suspense>
        )}

        {isAdChoicesOpen && (
          <Suspense fallback={null}>
            <AdConsentPreferencesModal
              isOpen={isAdChoicesOpen}
              onClose={() => setIsAdChoicesOpen(false)}
              onConsentChange={setAdConsent}
            />
          </Suspense>
        )}

        <ErrorBoundary fallbackTitle="Dialog Unavailable">
          <Suspense fallback={null}>
            {serpPreviewArticle && (
              <SERPPreviewModal
                article={serpPreviewArticle}
                allArticles={articles}
                onClose={() => setSerpPreviewArticle(null)}
              />
            )}
            {isSearchOpen && (
              <SearchModal
                articles={publishedArticles}
                isOpen={isSearchOpen}
                onClose={() => setIsSearchOpen(false)}
                onSelectArticle={handleSelectArticle}
                advertisingBundle={advertisingData}
                adConsent={adConsent}
                deviceCategory={deviceCategory}
              />
            )}
            {isSubscribeOpen && (
              <SubscribeModal
                isOpen={isSubscribeOpen}
                onClose={() => setIsSubscribeOpen(false)}
                categories={categories}
                readerUid={readerSession?.user.uid}
              />
            )}
            {isLoginModalOpen && (
              <AdminLoginModal
                isOpen={isLoginModalOpen}
                onClose={() => setIsLoginModalOpen(false)}
                onLoginSuccess={() => {
                  setIsLoginModalOpen(false);
                  navigate('/admin');
                }}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      </div>
    </LanguageProvider>
  );
}
