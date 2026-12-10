import type {
  AffiliateGlobalSettings,
  AffiliatePlatform,
  AffiliateTemplateId
} from '../types/affiliate';

export const AFFILIATE_TEMPLATE_OPTIONS: Array<{
  id: AffiliateTemplateId;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'comparison-offers',
    label: 'Template 1: Marketplace Comparison Offers',
    shortLabel: 'Comparison Offers',
    description:
      'Product summary alongside a structured list of verified merchant offer rows, pricing, notes, and direct platform buttons.'
  },
  {
    id: 'horizontal-card',
    label: 'Template 2: Editorial Horizontal Product Card',
    shortLabel: 'Horizontal Card',
    description:
      'Clean editorial horizontal layout with product photography on the left and concise copy, key specs, and offers on the right.'
  },
  {
    id: 'product-grid',
    label: 'Template 3: Product Card Grid',
    shortLabel: 'Product Grid',
    description:
      'Responsive multi-column showcase ideal for roundups, category collections, and multi-product recommendations.'
  },
  {
    id: 'featured-spotlight',
    label: "Template 4: Featured Recommendation / Editor's Choice",
    shortLabel: 'Featured Spotlight',
    description:
      'High-conviction editorial callout highlighting standout benefits, primary specifications, rating, and verified buying options.'
  },
  {
    id: 'comparison-table',
    label: 'Template 5: Marketplace Comparison Table',
    shortLabel: 'Comparison Table',
    description:
      'Structured desktop comparison table with responsive mobile offer cards for transparent cross-merchant evaluation.'
  }
];

export const VALID_AFFILIATE_TEMPLATES: readonly AffiliateTemplateId[] = [
  'comparison-offers',
  'horizontal-card',
  'product-grid',
  'featured-spotlight',
  'comparison-table'
] as const;

export const DEFAULT_AFFILIATE_DISCLOSURE =
  'Affiliate Disclosure: Some product links in this guide are affiliate links. If you purchase through them, EIRVAN may earn a small commission at no additional cost to you.';

export const DEFAULT_AFFILIATE_SETTINGS: AffiliateGlobalSettings = {
  id: 'global',
  defaultBlogTemplate: 'comparison-offers',
  defaultStoreTemplate: 'product-grid',
  productsPerRow: 3,
  defaultButtonText: 'Buy Now',
  showPrices: true,
  showOriginalPrices: true,
  showMarketplaceNames: true,
  showMarketplaceLogos: true,
  defaultRecommendationLabel: 'Recommended Gear',
  affiliateDisclosureText: DEFAULT_AFFILIATE_DISCLOSURE,
  spacingPreset: 'comfortable',
  mobileDisplayMode: 'stack',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

export const DEFAULT_AFFILIATE_PLATFORMS: AffiliatePlatform[] = [
  {
    id: 'amazon',
    name: 'Amazon',
    slug: 'amazon',
    domainPatterns: ['amazon.com', 'amzn.to', 'amazon.co.uk', 'amazon.ca', 'amazon.de', 'amazon.in', 'a.co'],
    defaultButtonLabel: 'Buy Now',
    accentColor: '#92400e',
    iconUrl: '',
    isActive: true,
    displayOrder: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'daraz',
    name: 'Daraz',
    slug: 'daraz',
    domainPatterns: ['daraz.pk', 'daraz.com.bd', 'daraz.lk', 'daraz.com.np', 'click.daraz'],
    defaultButtonLabel: 'Shop on Daraz',
    accentColor: '#c2410c',
    iconUrl: '',
    isActive: true,
    displayOrder: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'ebay',
    name: 'eBay',
    slug: 'ebay',
    domainPatterns: ['ebay.com', 'ebay.co.uk', 'ebay.ca', 'ebay.de', 'ebay.us', 'rover.ebay.com'],
    defaultButtonLabel: 'View on eBay',
    accentColor: '#1e3a8a',
    iconUrl: '',
    isActive: true,
    displayOrder: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'etsy',
    name: 'Etsy',
    slug: 'etsy',
    domainPatterns: ['etsy.com', 'tidd.ly'],
    defaultButtonLabel: 'View on Etsy',
    accentColor: '#9a3412',
    iconUrl: '',
    isActive: true,
    displayOrder: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'aliexpress',
    name: 'AliExpress',
    slug: 'aliexpress',
    domainPatterns: ['aliexpress.com', 's.click.aliexpress.com', 'aliexpress.us'],
    defaultButtonLabel: 'Buy on AliExpress',
    accentColor: '#991b1b',
    iconUrl: '',
    isActive: true,
    displayOrder: 5,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'walmart',
    name: 'Walmart',
    slug: 'walmart',
    domainPatterns: ['walmart.com', 'walmart.ca'],
    defaultButtonLabel: 'Buy at Walmart',
    accentColor: '#1d4ed8',
    iconUrl: '',
    isActive: true,
    displayOrder: 6,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    id: 'other',
    name: 'Official Store',
    slug: 'other',
    domainPatterns: [],
    defaultButtonLabel: 'Check Offer',
    accentColor: '#1c1917',
    iconUrl: '',
    isActive: true,
    displayOrder: 7,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];
