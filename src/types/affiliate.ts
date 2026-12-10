import type { ToolPlacementPosition } from './blog';

export type AffiliateTemplateId =
  | 'comparison-offers'
  | 'horizontal-card'
  | 'product-grid'
  | 'featured-spotlight'
  | 'comparison-table';

export type AffiliateProductStatus = 'draft' | 'published';

export type AffiliateClickSource = 'article' | 'store' | 'product-detail' | 'redirect';

export type AffiliateSpacingPreset = 'compact' | 'comfortable' | 'spacious';

export type AffiliateMobileDisplayMode = 'stack' | 'compact-cards';

export interface AffiliatePlatform {
  id: string;
  name: string;
  slug: string;
  domainPatterns: string[];
  defaultButtonLabel: string;
  accentColor: string;
  iconUrl?: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateProductSpec {
  label: string;
  value: string;
}

export interface AffiliateProduct {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  fullDescription: string;
  mainImageUrl: string;
  galleryImages: string[];
  keyFeatures: string[];
  specs: AffiliateProductSpec[];
  highlights: string[];
  displayPrice?: number;
  originalPrice?: number;
  currency: string;
  rating?: number;
  categories: string[];
  featured: boolean;
  status: AffiliateProductStatus;
  showInStore: boolean;
  preferredTemplate?: AffiliateTemplateId;
  assignedArticleIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateOffer {
  id: string;
  productId: string;
  platformId: string;
  platformName?: string;
  affiliateUrl: string;
  currentPrice?: number;
  originalPrice?: number;
  currency: string;
  availabilityText?: string;
  offerNote?: string;
  customButtonLabel?: string;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateGlobalSettings {
  id: 'global';
  defaultBlogTemplate: AffiliateTemplateId;
  defaultStoreTemplate: AffiliateTemplateId;
  productsPerRow: 2 | 3 | 4;
  defaultButtonText: string;
  showPrices: boolean;
  showOriginalPrices: boolean;
  showMarketplaceNames: boolean;
  showMarketplaceLogos: boolean;
  defaultRecommendationLabel: string;
  affiliateDisclosureText: string;
  spacingPreset: AffiliateSpacingPreset;
  mobileDisplayMode: AffiliateMobileDisplayMode;
  updatedAt: string;
}

export interface ArticleAffiliateSection {
  id: string;
  title?: string;
  recommendationLabel?: string;
  productIds: string[];
  templateOverride?: AffiliateTemplateId;
  placement: ToolPlacementPosition;
  headingId?: string;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliateClickEvent {
  id: string;
  productId: string;
  platformId: string;
  offerId: string;
  articleId?: string;
  placement?: string;
  template?: AffiliateTemplateId | 'store-detail';
  source: AffiliateClickSource;
  createdAt: string;
}

export interface AffiliateResolvedOffer {
  offer: AffiliateOffer;
  platform: AffiliatePlatform | null;
  displayPlatformName: string;
  buttonLabel: string;
  accentColor: string;
  platformLogoUrl?: string;
}

export interface AffiliateProductWithOffers {
  product: AffiliateProduct;
  offers: AffiliateResolvedOffer[];
}

export interface AffiliateAnalyticsSummary {
  totalClicks: number;
  last7DaysClicks: number;
  last30DaysClicks: number;
  byProduct: Array<{ productId: string; title: string; clicks: number; sharePct: number }>;
  byPlatform: Array<{ platformId: string; name: string; accentColor: string; clicks: number; sharePct: number }>;
  byArticle: Array<{ articleId: string; title: string; slug: string; clicks: number }>;
  bySource: Array<{ source: AffiliateClickSource; clicks: number }>;
  dailyTrend: Array<{ date: string; clicks: number }>;
  recentClicks: AffiliateClickEvent[];
}

export interface PublicAffiliateCatalogBundle {
  products: AffiliateProduct[];
  offers: AffiliateOffer[];
  platforms: AffiliatePlatform[];
  settings: AffiliateGlobalSettings;
}
