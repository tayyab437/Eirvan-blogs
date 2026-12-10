import type { DigitalProduct, DigitalProductCurrency, DigitalProductType } from '../types/products';

export const DIGITAL_PRODUCT_CATEGORIES: string[] = [
  'Technology',
  'Business',
  'Education',
  'Lifestyle',
  'News',
  'Templates & Toolkits',
  'Research Dossiers',
];

export const DIGITAL_PRODUCT_TYPES: DigitalProductType[] = [
  'ebook',
  'pdf-guide',
  'template',
  'worksheet',
  'checklist',
  'spreadsheet',
  'resource-pack',
  'other',
];

/**
 * Legacy static array intentionally emptied so /store strictly displays live Firestore-backed
 * published digital products rather than hardcoded mock prototypes.
 */
export const PRODUCTS: DigitalProduct[] = [];

export function formatProductPrice(
  amount: number,
  currency: DigitalProductCurrency = 'USD'
): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Free';
  }
  if (currency === 'PKR') {
    return `PKR ${Math.round(amount).toLocaleString('en-US')}`;
  }
  return `$${amount % 1 === 0 ? amount.toFixed(0) : amount.toFixed(2)}`;
}

export function getEffectiveProductPrice(product: Pick<DigitalProduct, 'accessType' | 'price' | 'salePrice'>): number {
  if (product.accessType === 'free') return 0;
  if (
    typeof product.salePrice === 'number' &&
    Number.isFinite(product.salePrice) &&
    product.salePrice >= 0 &&
    product.salePrice < product.price
  ) {
    return product.salePrice;
  }
  return typeof product.price === 'number' && Number.isFinite(product.price) && product.price > 0
    ? product.price
    : 0;
}

export function normalizeDigitalProductRecord(raw: Partial<DigitalProduct> & { id: string }): DigitalProduct {
  const nowIso = new Date().toISOString();
  const safeFiles = Array.isArray(raw.files)
    ? raw.files
        .filter((f): f is NonNullable<DigitalProduct['files']>[number] => Boolean(f && f.id && f.fileName))
        .map(f => ({
          id: String(f.id),
          fileName: String(f.fileName),
          label: String(f.label || f.fileName),
          format: f.format || 'pdf',
          mimeType: String(f.mimeType || 'application/pdf'),
          sizeBytes: typeof f.sizeBytes === 'number' && Number.isFinite(f.sizeBytes) ? Math.max(1, Math.floor(f.sizeBytes)) : 1,
          isSample: Boolean(f.isSample),
          isPrimary: Boolean(f.isPrimary),
          uploadedAt: String(f.uploadedAt || nowIso),
        }))
    : [];

  const price =
    typeof raw.price === 'number' && Number.isFinite(raw.price) && raw.price >= 0
      ? raw.price
      : 0;
  const salePrice =
    typeof raw.salePrice === 'number' && Number.isFinite(raw.salePrice) && raw.salePrice >= 0 && raw.salePrice <= price
      ? raw.salePrice
      : null;

  return {
    id: String(raw.id),
    slug: String(raw.slug || raw.id),
    title: String(raw.title || 'Untitled Digital Product'),
    shortDescription: String(raw.shortDescription || ''),
    ...(typeof raw.fullDescription === 'string' && raw.fullDescription.trim()
      ? { fullDescription: raw.fullDescription }
      : {}),
    category: String(raw.category || 'Technology'),
    productType: raw.productType || 'pdf-guide',
    ...(typeof raw.coverImage === 'string' && raw.coverImage.trim()
      ? { coverImage: raw.coverImage.trim() }
      : {}),
    ...(Array.isArray(raw.previewImages) && raw.previewImages.length > 0
      ? { previewImages: raw.previewImages.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 6) }
      : {}),
    ...(Array.isArray(raw.highlights) && raw.highlights.length > 0
      ? { highlights: raw.highlights.filter((h): h is string => typeof h === 'string' && h.trim().length > 0).slice(0, 12) }
      : {}),
    accessType: raw.accessType === 'free' ? 'free' : 'paid',
    price,
    ...(salePrice !== null ? { salePrice } : {}),
    currency: raw.currency === 'PKR' ? 'PKR' : 'USD',
    files: safeFiles,
    status: raw.status === 'published' ? 'published' : 'draft',
    isFeatured: Boolean(raw.isFeatured),
    ...(typeof raw.publishedAt === 'string' && raw.publishedAt.trim()
      ? { publishedAt: raw.publishedAt }
      : {}),
    createdAt: String(raw.createdAt || nowIso),
    updatedAt: String(raw.updatedAt || nowIso),
    downloadCount:
      typeof raw.downloadCount === 'number' && Number.isFinite(raw.downloadCount) && raw.downloadCount >= 0
        ? Math.floor(raw.downloadCount)
        : 0,
    ...(typeof raw.metaTitle === 'string' && raw.metaTitle.trim()
      ? { metaTitle: raw.metaTitle.trim() }
      : {}),
    ...(typeof raw.metaDescription === 'string' && raw.metaDescription.trim()
      ? { metaDescription: raw.metaDescription.trim() }
      : {}),
    canonicalUrl: String(raw.canonicalUrl || `https://eirvan.com/store/${raw.slug || raw.id}`),
  };
}
