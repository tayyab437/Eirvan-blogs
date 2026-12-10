import type {
  Advertiser,
  ArticleSponsorshipConfig,
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipCardStyle,
  SponsorshipDeal,
  SponsorshipGlobalSettings,
  SponsorshipInquiry,
  SponsorshipPlacementSlot
} from '../types/sponsorship';
import { DEFAULT_SPONSORSHIP_SETTINGS } from '../data/sponsorshipDefaults';
import { validateAffiliateUrl } from './affiliateSecurity';

const SAFE_ID_RX = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_SLUG_RX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_EMAIL_RX = /^[^\s@<>()[\]\\,;:\s]+@[^\s@<>()[\]\\,;:\s]+\.[^\s@<>()[\]\\,;:\s]{2,}$/;

export const VALID_PLACEMENT_SLOTS = new Set<SponsorshipPlacementSlot>([
  'homepage-featured',
  'homepage-section',
  'article-top',
  'article-after-intro',
  'article-middle',
  'article-after-heading',
  'article-before-sources',
  'article-bottom',
  'store-featured',
  'store-category',
  'sponsored-hub'
]);

export const VALID_CARD_STYLES = new Set<SponsorshipCardStyle>([
  'promotional-card',
  'native-briefing',
  'product-spotlight',
  'store-banner'
]);

export function sanitizeSponsorshipId(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return SAFE_ID_RX.test(s) ? s : '';
}

export function sanitizeSponsorshipSlug(raw: unknown): string {
  const s = typeof raw === 'string'
    ? raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-{2,}/g, '-')
        .replace(/^-|-$/g, '')
    : '';
  if (!s || s.length > 140) return '';
  return SAFE_SLUG_RX.test(s) ? s : '';
}

export function validateSponsorshipUrl(
  rawUrl: string
): { valid: boolean; normalizedUrl: string; reason?: string } {
  return validateAffiliateUrl(rawUrl);
}

export function sanitizeSponsorshipAssetUrl(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s || s.length > 1200) return '';
  if (s.startsWith('/') && !s.startsWith('//') && !/[\r\n\t\0]/.test(s)) {
    return s;
  }
  const check = validateAffiliateUrl(s);
  return check.valid ? check.normalizedUrl : '';
}

export function parseSponsorshipTimestampMs(iso?: string | null): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  // Support YYYY-MM-DD end-of-day inclusive check when time omitted on endDate? Handled separately if needed.
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? null : ms;
}

export function isWithinScheduleWindow(
  startDate?: string | null,
  endDate?: string | null,
  nowMs: number = Date.now(),
  hideExpiredAutomatically: boolean = true
): boolean {
  const startMs = parseSponsorshipTimestampMs(startDate);
  if (startMs !== null && startMs > nowMs) {
    return false;
  }
  if (hideExpiredAutomatically) {
    const endMs = parseSponsorshipTimestampMs(endDate);
    if (endMs !== null && endMs < nowMs) {
      return false;
    }
  }
  return true;
}

export function isCampaignCurrentlyEligible(
  campaign: Pick<SponsorshipCampaign, 'status' | 'startDate' | 'endDate'> | null | undefined,
  nowMs: number = Date.now(),
  hideExpiredAutomatically: boolean = true
): boolean {
  if (!campaign) return false;
  if (campaign.status !== 'active') return false;
  return isWithinScheduleWindow(campaign.startDate, campaign.endDate, nowMs, hideExpiredAutomatically);
}

export function isSponsoredProductCurrentlyEligible(
  product: Pick<SponsoredProduct, 'status' | 'startDate' | 'endDate' | 'campaignId'> | null | undefined,
  campaignsById: Map<string, SponsorshipCampaign>,
  nowMs: number = Date.now(),
  settings: SponsorshipGlobalSettings = DEFAULT_SPONSORSHIP_SETTINGS
): boolean {
  if (!settings.enableSponsoredProducts) return false;
  if (!product || product.status !== 'published') return false;
  if (
    !isWithinScheduleWindow(
      product.startDate,
      product.endDate,
      nowMs,
      settings.hideExpiredAutomatically
    )
  ) {
    return false;
  }
  if (product.campaignId) {
    const camp = campaignsById.get(product.campaignId);
    if (camp && !isCampaignCurrentlyEligible(camp, nowMs, settings.hideExpiredAutomatically)) {
      return false;
    }
  }
  return true;
}

export function isPlacementCurrentlyEligible(
  placement: SponsoredPlacement | null | undefined,
  campaignsById: Map<string, SponsorshipCampaign>,
  nowMs: number = Date.now(),
  settings: SponsorshipGlobalSettings = DEFAULT_SPONSORSHIP_SETTINGS
): boolean {
  if (!placement || placement.status !== 'active') return false;
  if (
    !isWithinScheduleWindow(
      placement.startDate,
      placement.endDate,
      nowMs,
      settings.hideExpiredAutomatically
    )
  ) {
    return false;
  }
  const campaign = campaignsById.get(placement.campaignId);
  if (!isCampaignCurrentlyEligible(campaign, nowMs, settings.hideExpiredAutomatically)) {
    return false;
  }
  return true;
}

export function selectActivePlacementsForSlot(options: {
  placements: SponsoredPlacement[];
  campaigns: SponsorshipCampaign[];
  slot: SponsorshipPlacementSlot;
  articleId?: string;
  category?: string;
  settings?: SponsorshipGlobalSettings;
  nowMs?: number;
}): SponsoredPlacement[] {
  const settings = options.settings || DEFAULT_SPONSORSHIP_SETTINGS;
  const nowMs = options.nowMs ?? Date.now();

  if (
    (options.slot.startsWith('homepage-') && !settings.enableHomepagePlacements) ||
    (options.slot.startsWith('article-') && !settings.enableArticlePlacements) ||
    (options.slot.startsWith('store-') && !settings.enableStorePlacements)
  ) {
    return [];
  }

  const campaignMap = new Map<string, SponsorshipCampaign>();
  options.campaigns.forEach(c => campaignMap.set(c.id, c));

  return options.placements
    .filter(p => {
      if (p.slot !== options.slot) return false;
      if (!isPlacementCurrentlyEligible(p, campaignMap, nowMs, settings)) return false;
      if (
        options.articleId &&
        Array.isArray(p.targetArticleIds) &&
        p.targetArticleIds.length > 0 &&
        !p.targetArticleIds.includes(options.articleId)
      ) {
        return false;
      }
      if (
        options.category &&
        p.targetCategory &&
        p.targetCategory.trim().toLowerCase() !== options.category.trim().toLowerCase()
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
      return Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '');
    });
}

export function resolveSponsoredCardStyle(options: {
  placement?: Pick<SponsoredPlacement, 'cardStyleOverride'> | null;
  campaign?: Pick<SponsorshipCampaign, 'cardStyleOverride'> | null;
  settings?: Pick<SponsorshipGlobalSettings, 'defaultCardStyle'> | null;
}): SponsorshipCardStyle {
  if (
    options.placement?.cardStyleOverride &&
    VALID_CARD_STYLES.has(options.placement.cardStyleOverride)
  ) {
    return options.placement.cardStyleOverride;
  }
  if (
    options.campaign?.cardStyleOverride &&
    VALID_CARD_STYLES.has(options.campaign.cardStyleOverride)
  ) {
    return options.campaign.cardStyleOverride;
  }
  if (
    options.settings?.defaultCardStyle &&
    VALID_CARD_STYLES.has(options.settings.defaultCardStyle)
  ) {
    return options.settings.defaultCardStyle;
  }
  return DEFAULT_SPONSORSHIP_SETTINGS.defaultCardStyle;
}

export function resolveSponsoredDisclosureLabel(options: {
  explicitOverride?: string;
  campaignDisclosure?: string;
  defaultLabel?: string;
}): string {
  const explicit = (options.explicitOverride || '').trim();
  if (explicit) return explicit.slice(0, 60);
  const camp = (options.campaignDisclosure || '').trim();
  if (camp) return camp.slice(0, 60);
  return (options.defaultLabel || DEFAULT_SPONSORSHIP_SETTINGS.defaultSponsoredLabel).slice(0, 60);
}

export function isArticleSponsorshipActive(
  sponsorship: ArticleSponsorshipConfig | null | undefined,
  campaignsById?: Map<string, SponsorshipCampaign>,
  settings: SponsorshipGlobalSettings = DEFAULT_SPONSORSHIP_SETTINGS,
  nowMs: number = Date.now()
): boolean {
  if (!settings.enableSponsoredArticles) return false;
  if (!sponsorship || !sponsorship.enabled || !sponsorship.advertiserName?.trim()) return false;
  if (
    !isWithinScheduleWindow(
      sponsorship.startDate,
      sponsorship.endDate,
      nowMs,
      settings.hideExpiredAutomatically
    )
  ) {
    return false;
  }
  if (campaignsById && sponsorship.campaignId && campaignsById.size > 0) {
    const camp = campaignsById.get(sponsorship.campaignId);
    if (camp && !isCampaignCurrentlyEligible(camp, nowMs, settings.hideExpiredAutomatically)) {
      return false;
    }
  }
  return true;
}

export function stripPrivateAdvertiserFields(adv: Advertiser): {
  advertiserId: string;
  advertiserName: string;
  brandLogoUrl?: string;
  brandWebsiteUrl: string;
} {
  return {
    advertiserId: adv.id,
    advertiserName: adv.name,
    ...(adv.logoUrl ? { brandLogoUrl: adv.logoUrl } : {}),
    brandWebsiteUrl: adv.websiteUrl
  };
}

export function normalizeAdvertiser(raw: any): Advertiser | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSponsorshipId(raw.id);
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 140) : '';
  const slug = sanitizeSponsorshipSlug(raw.slug || name);
  if (!id || !name || !slug) return null;

  const websiteCheck = validateSponsorshipUrl(String(raw.websiteUrl || ''));
  const websiteUrl = websiteCheck.valid ? websiteCheck.normalizedUrl : '';
  if (!websiteUrl) return null;

  const contactName = typeof raw.contactName === 'string' ? raw.contactName.trim().slice(0, 120) : '';
  const contactEmail = typeof raw.contactEmail === 'string' ? raw.contactEmail.trim().toLowerCase().slice(0, 254) : '';
  if (!contactName || !SAFE_EMAIL_RX.test(contactEmail)) return null;

  const logoUrl = sanitizeSponsorshipAssetUrl(raw.logoUrl);
  const contactPhone = typeof raw.contactPhone === 'string' ? raw.contactPhone.trim().slice(0, 60) : '';
  const internalNotes = typeof raw.internalNotes === 'string' ? raw.internalNotes.trim().slice(0, 3000) : '';

  return {
    id,
    name,
    slug,
    ...(logoUrl ? { logoUrl } : {}),
    websiteUrl,
    contactName,
    contactEmail,
    ...(contactPhone ? { contactPhone } : {}),
    ...(internalNotes ? { internalNotes } : {}),
    isActive: raw.isActive !== false,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export function normalizeSponsorshipCampaign(raw: any): SponsorshipCampaign | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSponsorshipId(raw.id);
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 180) : '';
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === 'string' ? raw.advertiserName.trim().slice(0, 140) : '';
  const urlCheck = validateSponsorshipUrl(String(raw.targetUrl || ''));
  if (!id || !title || !advertiserId || !advertiserName || !urlCheck.valid) return null;

  const status = ['draft', 'active', 'paused', 'archived'].includes(raw.status)
    ? raw.status
    : 'draft';

  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const brandWebsiteCheck = raw.brandWebsiteUrl
    ? validateSponsorshipUrl(String(raw.brandWebsiteUrl))
    : null;
  const cardStyleOverride = VALID_CARD_STYLES.has(raw.cardStyleOverride)
    ? raw.cardStyleOverride
    : undefined;
  const disclosureLabel =
    typeof raw.disclosureLabel === 'string' && raw.disclosureLabel.trim()
      ? raw.disclosureLabel.trim().slice(0, 60)
      : undefined;

  const placementSlots: SponsorshipPlacementSlot[] = Array.isArray(raw.placementSlots)
    ? Array.from(
        new Set<SponsorshipPlacementSlot>(
          raw.placementSlots.filter((s: unknown): s is SponsorshipPlacementSlot =>
            VALID_PLACEMENT_SLOTS.has(s as SponsorshipPlacementSlot)
          )
        )
      ).slice(0, 11)
    : [];

  return {
    id,
    title,
    advertiserId,
    advertiserName,
    ...(brandLogoUrl ? { brandLogoUrl } : {}),
    ...(brandWebsiteCheck?.valid ? { brandWebsiteUrl: brandWebsiteCheck.normalizedUrl } : {}),
    objective: typeof raw.objective === 'string' ? raw.objective.trim().slice(0, 600) : '',
    targetUrl: urlCheck.normalizedUrl,
    ...(disclosureLabel ? { disclosureLabel } : {}),
    ...(cardStyleOverride ? { cardStyleOverride } : {}),
    status,
    startDate: typeof raw.startDate === 'string' && raw.startDate.trim() ? raw.startDate.trim() : new Date().toISOString(),
    ...(typeof raw.endDate === 'string' && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {}),
    associatedArticleIds: Array.isArray(raw.associatedArticleIds)
      ? raw.associatedArticleIds.map(sanitizeSponsorshipId).filter(Boolean).slice(0, 40)
      : [],
    associatedProductIds: Array.isArray(raw.associatedProductIds)
      ? raw.associatedProductIds.map(sanitizeSponsorshipId).filter(Boolean).slice(0, 40)
      : [],
    placementSlots,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export function normalizeSponsoredProduct(raw: any): SponsoredProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSponsorshipId(raw.id);
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === 'string' ? raw.advertiserName.trim().slice(0, 140) : '';
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 200) : '';
  const slug = sanitizeSponsorshipSlug(raw.slug || title);
  const urlCheck = validateSponsorshipUrl(String(raw.targetUrl || ''));
  if (!id || !campaignId || !advertiserId || !advertiserName || !title || !slug || !urlCheck.valid) {
    return null;
  }

  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const imageUrl = sanitizeSponsorshipAssetUrl(raw.imageUrl);
  const linkedAffiliateProductId = sanitizeSponsorshipId(raw.linkedAffiliateProductId);
  const placementSlots: SponsorshipPlacementSlot[] = Array.isArray(raw.placementSlots)
    ? Array.from(
        new Set<SponsorshipPlacementSlot>(
          raw.placementSlots.filter((s: unknown): s is SponsorshipPlacementSlot =>
            VALID_PLACEMENT_SLOTS.has(s as SponsorshipPlacementSlot)
          )
        )
      ).slice(0, 11)
    : [];

  return {
    id,
    campaignId,
    advertiserId,
    advertiserName,
    ...(brandLogoUrl ? { brandLogoUrl } : {}),
    title,
    slug,
    shortDescription: typeof raw.shortDescription === 'string' ? raw.shortDescription.trim().slice(0, 500) : '',
    ...(imageUrl ? { imageUrl } : {}),
    targetUrl: urlCheck.normalizedUrl,
    ctaText:
      typeof raw.ctaText === 'string' && raw.ctaText.trim()
        ? raw.ctaText.trim().slice(0, 50)
        : 'Explore Partner',
    ...(typeof raw.disclosureLabel === 'string' && raw.disclosureLabel.trim()
      ? { disclosureLabel: raw.disclosureLabel.trim().slice(0, 60) }
      : {}),
    ...(typeof raw.category === 'string' && raw.category.trim()
      ? { category: raw.category.trim().slice(0, 80) }
      : {}),
    ...(linkedAffiliateProductId ? { linkedAffiliateProductId } : {}),
    placementSlots,
    status: ['draft', 'published', 'paused'].includes(raw.status) ? raw.status : 'draft',
    isFeatured: Boolean(raw.isFeatured),
    displayOrder:
      typeof raw.displayOrder === 'number' && Number.isFinite(raw.displayOrder)
        ? Math.max(0, Math.min(9999, Math.floor(raw.displayOrder)))
        : 0,
    startDate: typeof raw.startDate === 'string' && raw.startDate.trim() ? raw.startDate.trim() : new Date().toISOString(),
    ...(typeof raw.endDate === 'string' && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {}),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export function normalizeSponsoredPlacement(raw: any): SponsoredPlacement | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSponsorshipId(raw.id);
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === 'string' ? raw.advertiserName.trim().slice(0, 140) : '';
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 160) : '';
  const headline = typeof raw.headline === 'string' ? raw.headline.trim().slice(0, 200) : '';
  const slot = VALID_PLACEMENT_SLOTS.has(raw.slot) ? raw.slot : null;
  const urlCheck = validateSponsorshipUrl(String(raw.targetUrl || ''));

  if (!id || !campaignId || !advertiserId || !advertiserName || !title || !headline || !slot || !urlCheck.valid) {
    return null;
  }

  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const imageUrl = sanitizeSponsorshipAssetUrl(raw.imageUrl);
  const sponsoredProductId = sanitizeSponsorshipId(raw.sponsoredProductId);
  const cardStyleOverride = VALID_CARD_STYLES.has(raw.cardStyleOverride)
    ? raw.cardStyleOverride
    : undefined;

  return {
    id,
    title,
    campaignId,
    advertiserId,
    advertiserName,
    ...(brandLogoUrl ? { brandLogoUrl } : {}),
    ...(sponsoredProductId ? { sponsoredProductId } : {}),
    slot,
    ...(typeof raw.headingId === 'string' && raw.headingId.trim()
      ? { headingId: raw.headingId.trim().slice(0, 120) }
      : {}),
    headline,
    summary: typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 500) : '',
    ctaText:
      typeof raw.ctaText === 'string' && raw.ctaText.trim()
        ? raw.ctaText.trim().slice(0, 50)
        : 'Learn More',
    targetUrl: urlCheck.normalizedUrl,
    ...(imageUrl ? { imageUrl } : {}),
    ...(cardStyleOverride ? { cardStyleOverride } : {}),
    ...(typeof raw.disclosureLabelOverride === 'string' && raw.disclosureLabelOverride.trim()
      ? { disclosureLabelOverride: raw.disclosureLabelOverride.trim().slice(0, 60) }
      : {}),
    ...(Array.isArray(raw.targetArticleIds) && raw.targetArticleIds.length > 0
      ? { targetArticleIds: raw.targetArticleIds.map(sanitizeSponsorshipId).filter(Boolean).slice(0, 40) }
      : {}),
    ...(typeof raw.targetCategory === 'string' && raw.targetCategory.trim()
      ? { targetCategory: raw.targetCategory.trim().slice(0, 80) }
      : {}),
    priority:
      typeof raw.priority === 'number' && Number.isFinite(raw.priority)
        ? Math.max(0, Math.min(999, Math.floor(raw.priority)))
        : 10,
    displayOrder:
      typeof raw.displayOrder === 'number' && Number.isFinite(raw.displayOrder)
        ? Math.max(0, Math.min(9999, Math.floor(raw.displayOrder)))
        : 0,
    startDate: typeof raw.startDate === 'string' && raw.startDate.trim() ? raw.startDate.trim() : new Date().toISOString(),
    ...(typeof raw.endDate === 'string' && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {}),
    status: ['draft', 'active', 'paused'].includes(raw.status) ? raw.status : 'draft',
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export function normalizeArticleSponsorship(raw: any): ArticleSponsorshipConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === 'string' ? raw.advertiserName.trim().slice(0, 140) : '';
  if (!campaignId || !advertiserId || !advertiserName) return undefined;

  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const brandWebsiteCheck = raw.brandWebsiteUrl
    ? validateSponsorshipUrl(String(raw.brandWebsiteUrl))
    : null;

  return {
    enabled: raw.enabled !== false,
    campaignId,
    advertiserId,
    advertiserName,
    ...(brandLogoUrl ? { brandLogoUrl } : {}),
    ...(brandWebsiteCheck?.valid ? { brandWebsiteUrl: brandWebsiteCheck.normalizedUrl } : {}),
    disclosureLabel:
      typeof raw.disclosureLabel === 'string' && raw.disclosureLabel.trim()
        ? raw.disclosureLabel.trim().slice(0, 60)
        : 'Sponsored Article',
    ...(typeof raw.campaignName === 'string' && raw.campaignName.trim()
      ? { campaignName: raw.campaignName.trim().slice(0, 160) }
      : {}),
    ...(typeof raw.startDate === 'string' && raw.startDate.trim() ? { startDate: raw.startDate.trim() } : {}),
    ...(typeof raw.endDate === 'string' && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {}),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export function normalizeSponsorshipSettings(raw: any): SponsorshipGlobalSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SPONSORSHIP_SETTINGS };
  return {
    id: 'global',
    defaultDisclosureText:
      typeof raw.defaultDisclosureText === 'string' && raw.defaultDisclosureText.trim()
        ? raw.defaultDisclosureText.trim().slice(0, 1000)
        : DEFAULT_SPONSORSHIP_SETTINGS.defaultDisclosureText,
    defaultSponsoredLabel:
      typeof raw.defaultSponsoredLabel === 'string' && raw.defaultSponsoredLabel.trim()
        ? raw.defaultSponsoredLabel.trim().slice(0, 60)
        : DEFAULT_SPONSORSHIP_SETTINGS.defaultSponsoredLabel,
    defaultCardStyle: VALID_CARD_STYLES.has(raw.defaultCardStyle)
      ? raw.defaultCardStyle
      : DEFAULT_SPONSORSHIP_SETTINGS.defaultCardStyle,
    defaultArticleBadge:
      typeof raw.defaultArticleBadge === 'string' && raw.defaultArticleBadge.trim()
        ? raw.defaultArticleBadge.trim().slice(0, 60)
        : DEFAULT_SPONSORSHIP_SETTINGS.defaultArticleBadge,
    defaultStorePromoHeadline:
      typeof raw.defaultStorePromoHeadline === 'string' && raw.defaultStorePromoHeadline.trim()
        ? raw.defaultStorePromoHeadline.trim().slice(0, 120)
        : DEFAULT_SPONSORSHIP_SETTINGS.defaultStorePromoHeadline,
    enableSponsoredArticles: raw.enableSponsoredArticles !== false,
    enableSponsoredProducts: raw.enableSponsoredProducts !== false,
    enableHomepagePlacements: raw.enableHomepagePlacements !== false,
    enableArticlePlacements: raw.enableArticlePlacements !== false,
    enableStorePlacements: raw.enableStorePlacements !== false,
    hideExpiredAutomatically: raw.hideExpiredAutomatically !== false,
    mobileDisplayMode: raw.mobileDisplayMode === 'compact' ? 'compact' : 'stack',
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt.trim()
        : DEFAULT_SPONSORSHIP_SETTINGS.updatedAt
  };
}

export function normalizeSponsorshipDeal(raw: any): SponsorshipDeal | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSponsorshipId(raw.id);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === 'string' ? raw.advertiserName.trim().slice(0, 140) : '';
  const amount = typeof raw.agreedAmount === 'number' ? raw.agreedAmount : Number(raw.agreedAmount);
  if (!id || !advertiserId || !advertiserName || !Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    return null;
  }

  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const currency = ['USD', 'EUR', 'GBP', 'PKR'].includes(raw.currency) ? raw.currency : 'USD';
  const dealType = ['sponsored-article', 'product-placement', 'site-sponsorship', 'package', 'custom'].includes(raw.dealType)
    ? raw.dealType
    : 'custom';
  const paymentStatus = ['not-invoiced', 'invoiced', 'partially-paid', 'paid', 'cancelled'].includes(raw.paymentStatus)
    ? raw.paymentStatus
    : 'not-invoiced';

  return {
    id,
    advertiserId,
    advertiserName,
    ...(campaignId ? { campaignId } : {}),
    ...(typeof raw.campaignTitle === 'string' && raw.campaignTitle.trim()
      ? { campaignTitle: raw.campaignTitle.trim().slice(0, 180) }
      : {}),
    dealType,
    agreedAmount: Math.round(amount * 100) / 100,
    currency,
    startDate: typeof raw.startDate === 'string' && raw.startDate.trim() ? raw.startDate.trim() : new Date().toISOString().slice(0, 10),
    ...(typeof raw.endDate === 'string' && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {}),
    paymentStatus,
    ...(typeof raw.internalNotes === 'string' && raw.internalNotes.trim()
      ? { internalNotes: raw.internalNotes.trim().slice(0, 3000) }
      : {}),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}

export function validateSponsorshipInquiryPayload(raw: any): {
  valid: boolean;
  reason?: string;
  sanitized?: Omit<SponsorshipInquiry, 'id' | 'status' | 'internalNotes' | 'createdAt' | 'updatedAt'>;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, reason: 'Invalid inquiry request body.' };
  }
  // Honeypot trap
  if (typeof raw.honeypot === 'string' && raw.honeypot.trim().length > 0) {
    return { valid: false, reason: 'Automated submission rejected.' };
  }

  const companyName = typeof raw.companyName === 'string' ? raw.companyName.trim() : '';
  const contactName = typeof raw.contactName === 'string' ? raw.contactName.trim() : '';
  const contactEmail = typeof raw.contactEmail === 'string' ? raw.contactEmail.trim().toLowerCase() : '';
  const campaignType = typeof raw.campaignType === 'string' ? raw.campaignType.trim() : '';
  const budgetRange = typeof raw.budgetRange === 'string' ? raw.budgetRange.trim() : '';
  const goals = typeof raw.goals === 'string' ? raw.goals.trim() : '';
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  const rawWebsite = typeof raw.websiteUrl === 'string' ? raw.websiteUrl.trim() : '';

  if (companyName.length < 2 || companyName.length > 140) {
    return { valid: false, reason: 'Company or brand name must be between 2 and 140 characters.' };
  }
  if (contactName.length < 2 || contactName.length > 120) {
    return { valid: false, reason: 'Contact person name must be between 2 and 120 characters.' };
  }
  if (!SAFE_EMAIL_RX.test(contactEmail) || contactEmail.length > 254) {
    return { valid: false, reason: 'Please enter a valid contact email address.' };
  }
  let websiteUrl: string | undefined;
  if (rawWebsite) {
    const check = validateSponsorshipUrl(rawWebsite);
    if (!check.valid) {
      return { valid: false, reason: check.reason || 'Website URL must use https:// or http://.' };
    }
    websiteUrl = check.normalizedUrl;
  }
  if (campaignType.length < 2 || campaignType.length > 120) {
    return { valid: false, reason: 'Please select a desired campaign type.' };
  }
  if (goals.length > 500) {
    return { valid: false, reason: 'Goals field cannot exceed 500 characters.' };
  }
  if (message.length < 10 || message.length > 3000) {
    return { valid: false, reason: 'Inquiry message must be between 10 and 3000 characters.' };
  }

  return {
    valid: true,
    sanitized: {
      companyName,
      contactName,
      contactEmail,
      ...(websiteUrl ? { websiteUrl } : {}),
      campaignType,
      ...(budgetRange ? { budgetRange: budgetRange.slice(0, 80) } : {}),
      goals,
      message
    }
  };
}

export function normalizeSponsorshipInquiry(raw: any): SponsorshipInquiry | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSponsorshipId(raw.id);
  const companyName = typeof raw.companyName === 'string' ? raw.companyName.trim().slice(0, 140) : '';
  const contactName = typeof raw.contactName === 'string' ? raw.contactName.trim().slice(0, 120) : '';
  const contactEmail = typeof raw.contactEmail === 'string' ? raw.contactEmail.trim().toLowerCase().slice(0, 254) : '';
  const campaignType = typeof raw.campaignType === 'string' ? raw.campaignType.trim().slice(0, 120) : '';
  const message = typeof raw.message === 'string' ? raw.message.trim().slice(0, 3000) : '';
  if (!id || !companyName || !contactName || !SAFE_EMAIL_RX.test(contactEmail) || !campaignType || !message) {
    return null;
  }
  const status = ['new', 'reviewing', 'qualified', 'archived'].includes(raw.status) ? raw.status : 'new';
  return {
    id,
    companyName,
    contactName,
    contactEmail,
    ...(typeof raw.websiteUrl === 'string' && raw.websiteUrl.trim() ? { websiteUrl: raw.websiteUrl.trim().slice(0, 500) } : {}),
    campaignType,
    ...(typeof raw.budgetRange === 'string' && raw.budgetRange.trim() ? { budgetRange: raw.budgetRange.trim().slice(0, 80) } : {}),
    goals: typeof raw.goals === 'string' ? raw.goals.trim().slice(0, 500) : '',
    message,
    status,
    ...(typeof raw.internalNotes === 'string' && raw.internalNotes.trim() ? { internalNotes: raw.internalNotes.trim().slice(0, 3000) } : {}),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString()
  };
}
