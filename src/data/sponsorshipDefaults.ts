import type {
  SponsorshipCardStyle,
  SponsorshipDealType,
  SponsorshipGlobalSettings,
  SponsorshipPaymentStatus,
  SponsorshipPlacementSlot
} from '../types/sponsorship';

export const DEFAULT_SPONSORSHIP_SETTINGS: SponsorshipGlobalSettings = {
  id: 'global',
  defaultDisclosureText:
    'Sponsored content and paid brand placements on EIRVAN are clearly separated from independent editorial reporting and peer-reviewed research.',
  defaultSponsoredLabel: 'Sponsored',
  defaultCardStyle: 'promotional-card',
  defaultArticleBadge: 'Sponsored Article',
  defaultStorePromoHeadline: 'Featured Brand Partners',
  enableSponsoredArticles: true,
  enableSponsoredProducts: true,
  enableHomepagePlacements: true,
  enableArticlePlacements: true,
  enableStorePlacements: true,
  hideExpiredAutomatically: true,
  mobileDisplayMode: 'stack',
  updatedAt: '2026-11-15T00:00:00.000Z'
};

export const SPONSORSHIP_PLACEMENT_OPTIONS: Array<{
  value: SponsorshipPlacementSlot;
  label: string;
  surface: 'Homepage' | 'Blog Article' | 'Store' | 'Sponsorship Hub';
  description: string;
}> = [
  {
    value: 'homepage-featured',
    label: 'Homepage Featured Sponsor Spotlight',
    surface: 'Homepage',
    description: 'Cleanly labelled sponsor spotlight integrated beneath the editorial header.'
  },
  {
    value: 'homepage-section',
    label: 'Homepage Mid-Feed Brand Showcase',
    surface: 'Homepage',
    description: 'Non-intrusive promotional showcase between homepage editorial desks.'
  },
  {
    value: 'article-top',
    label: 'Article Top (Before Body)',
    surface: 'Blog Article',
    description: 'Placed cleanly above the article prose without mutating stored HTML.'
  },
  {
    value: 'article-after-intro',
    label: 'Article After Introduction',
    surface: 'Blog Article',
    description: 'Placed immediately after the opening paragraph.'
  },
  {
    value: 'article-middle',
    label: 'Article Mid-Body',
    surface: 'Blog Article',
    description: 'Placed dynamically near the midpoint of article sections.'
  },
  {
    value: 'article-after-heading',
    label: 'Article After Specific Heading',
    surface: 'Blog Article',
    description: 'Targets a matching section heading ID inside the article.'
  },
  {
    value: 'article-before-sources',
    label: 'Article Before Sources',
    surface: 'Blog Article',
    description: 'Placed at the conclusion of article body before primary citations.'
  },
  {
    value: 'article-bottom',
    label: 'Article Bottom (After Sources)',
    surface: 'Blog Article',
    description: 'Placed beneath cited primary sources.'
  },
  {
    value: 'store-featured',
    label: 'Store Featured Promotion',
    surface: 'Store',
    description: 'Featured sponsored partner showcase at the top of /store.'
  },
  {
    value: 'store-category',
    label: 'Store Category / Catalog Banner',
    surface: 'Store',
    description: 'Sponsored product placement inside the /store catalog.'
  },
  {
    value: 'sponsored-hub',
    label: 'Sponsored Showcase Hub',
    surface: 'Sponsorship Hub',
    description: 'Shown on the dedicated Sponsor / Advertise showcase.'
  }
];

export const SPONSORSHIP_CARD_STYLES: Array<{
  id: SponsorshipCardStyle;
  name: string;
  description: string;
}> = [
  {
    id: 'promotional-card',
    name: 'Promotional Card',
    description: 'Structured horizontal brand card with badge, visual, headline, summary, and CTA.'
  },
  {
    id: 'native-briefing',
    name: 'Editorial Briefing Callout',
    description: 'Subtle stone-and-serif sponsor callout tailored to long-form article reading.'
  },
  {
    id: 'product-spotlight',
    name: 'Product Spotlight',
    description: 'Product-focused promotional showcase with optional affiliate relationship badge.'
  },
  {
    id: 'store-banner',
    name: 'Store Partner Banner',
    description: 'Wide storefront promotion block tailored for /store and homepage sections.'
  }
];

export const SPONSORSHIP_DISCLOSURE_PRESETS = [
  'Sponsored',
  'Sponsored Article',
  'Paid Partnership',
  'Promoted Product'
] as const;

export const SPONSORSHIP_DEAL_TYPES: Array<{ value: SponsorshipDealType; label: string }> = [
  { value: 'sponsored-article', label: 'Sponsored Article' },
  { value: 'product-placement', label: 'Sponsored Product Placement' },
  { value: 'site-sponsorship', label: 'Sitewide / Section Sponsorship' },
  { value: 'package', label: 'Multi-Placement Campaign Package' },
  { value: 'custom', label: 'Custom Commercial Agreement' }
];

export const SPONSORSHIP_PAYMENT_STATUSES: Array<{
  value: SponsorshipPaymentStatus;
  label: string;
}> = [
  { value: 'not-invoiced', label: 'Not Invoiced' },
  { value: 'invoiced', label: 'Invoiced' },
  { value: 'partially-paid', label: 'Partially Paid' },
  { value: 'paid', label: 'Paid (Offline Settled)' },
  { value: 'cancelled', label: 'Cancelled' }
];

export const SPONSORSHIP_INQUIRY_CAMPAIGN_TYPES = [
  'Sponsored Article / Editorial Briefing',
  'Sponsored Product Placement',
  'Homepage & Store Brand Promotion',
  'Full Multi-Channel Campaign Package',
  'Custom Partnership'
] as const;
