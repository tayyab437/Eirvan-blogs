export type SponsorshipCampaignStatus = 'draft' | 'active' | 'paused' | 'archived';

export type SponsorshipCardStyle =
  | 'promotional-card'
  | 'native-briefing'
  | 'product-spotlight'
  | 'store-banner';

export type SponsoredProductStatus = 'draft' | 'published' | 'paused';

export type SponsorshipPlacementStatus = 'draft' | 'active' | 'paused';

export type SponsorshipPlacementSlot =
  | 'homepage-featured'
  | 'homepage-section'
  | 'article-top'
  | 'article-after-intro'
  | 'article-middle'
  | 'article-after-heading'
  | 'article-before-sources'
  | 'article-bottom'
  | 'store-featured'
  | 'store-category'
  | 'sponsored-hub';

export type SponsorshipDealType =
  | 'sponsored-article'
  | 'product-placement'
  | 'site-sponsorship'
  | 'package'
  | 'custom';

export type SponsorshipPaymentStatus =
  | 'not-invoiced'
  | 'invoiced'
  | 'partially-paid'
  | 'paid'
  | 'cancelled';

export type SponsorshipInquiryStatus = 'new' | 'reviewing' | 'qualified' | 'archived';

export type SponsorshipEventType =
  | 'impression'
  | 'click'
  | 'article_view'
  | 'product_click';

export type SponsorshipEventSource =
  | 'homepage'
  | 'article'
  | 'store'
  | 'advertise'
  | 'redirect';

/**
 * Strictly Admin-only record storing brand contact details & private memos.
 * Never queried or exposed on public storefront, articles, or REST endpoints.
 */
export interface Advertiser {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  websiteUrl: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  internalNotes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Public-safe campaign configuration when status === 'active' and within schedule.
 * Private campaign memos belong in `sponsorshipCampaignPrivate` or `sponsorshipDeals`.
 */
export interface SponsorshipCampaign {
  id: string;
  title: string;
  advertiserId: string;
  advertiserName: string;
  brandLogoUrl?: string;
  brandWebsiteUrl?: string;
  objective: string;
  targetUrl: string;
  disclosureLabel?: string;
  cardStyleOverride?: SponsorshipCardStyle;
  status: SponsorshipCampaignStatus;
  startDate: string;
  endDate?: string;
  associatedArticleIds: string[];
  associatedProductIds: string[];
  placementSlots: SponsorshipPlacementSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface SponsorshipCampaignPrivateNote {
  campaignId: string;
  internalNotes: string;
  updatedAt: string;
}

export interface SponsoredProduct {
  id: string;
  campaignId: string;
  advertiserId: string;
  advertiserName: string;
  brandLogoUrl?: string;
  title: string;
  slug: string;
  shortDescription: string;
  imageUrl?: string;
  targetUrl: string;
  ctaText: string;
  disclosureLabel?: string;
  category?: string;
  linkedAffiliateProductId?: string;
  placementSlots: SponsorshipPlacementSlot[];
  status: SponsoredProductStatus;
  isFeatured: boolean;
  displayOrder: number;
  startDate: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SponsoredPlacement {
  id: string;
  title: string;
  campaignId: string;
  advertiserId: string;
  advertiserName: string;
  brandLogoUrl?: string;
  sponsoredProductId?: string;
  slot: SponsorshipPlacementSlot;
  headingId?: string;
  headline: string;
  summary: string;
  ctaText: string;
  targetUrl: string;
  imageUrl?: string;
  cardStyleOverride?: SponsorshipCardStyle;
  disclosureLabelOverride?: string;
  targetArticleIds?: string[];
  targetCategory?: string;
  priority: number;
  displayOrder: number;
  startDate: string;
  endDate?: string;
  status: SponsorshipPlacementStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ArticleSponsorshipConfig {
  enabled: boolean;
  campaignId: string;
  advertiserId: string;
  advertiserName: string;
  brandLogoUrl?: string;
  brandWebsiteUrl?: string;
  disclosureLabel: string;
  campaignName?: string;
  startDate?: string;
  endDate?: string;
  updatedAt: string;
}

export interface SponsorshipGlobalSettings {
  id: 'global';
  defaultDisclosureText: string;
  defaultSponsoredLabel: string;
  defaultCardStyle: SponsorshipCardStyle;
  defaultArticleBadge: string;
  defaultStorePromoHeadline: string;
  enableSponsoredArticles: boolean;
  enableSponsoredProducts: boolean;
  enableHomepagePlacements: boolean;
  enableArticlePlacements: boolean;
  enableStorePlacements: boolean;
  hideExpiredAutomatically: boolean;
  mobileDisplayMode: 'stack' | 'compact';
  updatedAt: string;
}

/**
 * Strictly Admin-only commercial deal ledger.
 * Recordkeeping only — zero payment gateway integration and zero public access.
 */
export interface SponsorshipDeal {
  id: string;
  advertiserId: string;
  advertiserName: string;
  campaignId?: string;
  campaignTitle?: string;
  dealType: SponsorshipDealType;
  agreedAmount: number;
  currency: 'USD' | 'EUR' | 'GBP' | 'PKR';
  startDate: string;
  endDate?: string;
  paymentStatus: SponsorshipPaymentStatus;
  internalNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SponsorshipInquiry {
  id: string;
  companyName: string;
  contactName: string;
  contactEmail: string;
  websiteUrl?: string;
  campaignType: string;
  budgetRange?: string;
  goals: string;
  message: string;
  status: SponsorshipInquiryStatus;
  internalNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SponsorshipEvent {
  id: string;
  eventType: SponsorshipEventType;
  campaignId: string;
  advertiserId?: string;
  placementId?: string;
  placementSlot?: SponsorshipPlacementSlot;
  articleId?: string;
  sponsoredProductId?: string;
  source: SponsorshipEventSource;
  createdAt: string;
}

export interface SponsorshipAnalyticsSummary {
  totalImpressions: number;
  totalClicks: number;
  measuredCtrPct: number | null;
  sponsoredArticleViews: number;
  sponsoredProductClicks: number;
  byCampaign: Array<{
    campaignId: string;
    title: string;
    advertiserName: string;
    impressions: number;
    clicks: number;
    ctrPct: number | null;
    articleViews: number;
  }>;
  byPlacement: Array<{
    placementId: string;
    title: string;
    slot: string;
    impressions: number;
    clicks: number;
    ctrPct: number | null;
  }>;
  byAdvertiser: Array<{
    advertiserId: string;
    advertiserName: string;
    impressions: number;
    clicks: number;
    campaignCount: number;
  }>;
  dailyTrend: Array<{
    date: string;
    impressions: number;
    clicks: number;
  }>;
  recentEvents: SponsorshipEvent[];
}

export interface PublicSponsorshipBundle {
  campaigns: SponsorshipCampaign[];
  sponsoredProducts: SponsoredProduct[];
  placements: SponsoredPlacement[];
  settings: SponsorshipGlobalSettings;
}
