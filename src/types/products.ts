export type DigitalProductFormat =
  | 'pdf'
  | 'doc'
  | 'docx'
  | 'xls'
  | 'xlsx'
  | 'csv'
  | 'zip'
  | 'ppt'
  | 'pptx';

export type DigitalProductType =
  | 'ebook'
  | 'pdf-guide'
  | 'template'
  | 'worksheet'
  | 'checklist'
  | 'spreadsheet'
  | 'resource-pack'
  | 'other';

export type DigitalProductAccessType = 'free' | 'paid';
export type DigitalProductStatus = 'draft' | 'published';
export type DigitalProductCurrency = 'USD' | 'PKR';

export const DIGITAL_PRODUCT_TYPE_LABELS: Record<DigitalProductType, string> = {
  ebook: 'Ebook',
  'pdf-guide': 'PDF Guide',
  template: 'Template',
  worksheet: 'Worksheet',
  checklist: 'Checklist',
  spreadsheet: 'Spreadsheet',
  'resource-pack': 'Resource Pack',
  other: 'Digital Resource',
};

export interface DigitalProductFile {
  id: string;
  fileName: string;
  label: string;
  format: DigitalProductFormat;
  mimeType: string;
  sizeBytes: number;
  isSample: boolean;
  isPrimary: boolean;
  uploadedAt: string;
}

export interface DigitalProductPrivateFile {
  id: string;
  fileName: string;
  storageKey: string;
  sha256: string;
  mimeType: string;
  sizeBytes: number;
  isSample: boolean;
  isPrimary: boolean;
  uploadedAt: string;
}

export interface DigitalProductPrivateRecord {
  productId: string;
  files: DigitalProductPrivateFile[];
  adminNotes?: string;
  updatedAt: string;
}

export interface DigitalProduct {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  fullDescription?: string;
  category: string;
  productType: DigitalProductType;
  coverImage?: string;
  previewImages?: string[];
  highlights?: string[];
  accessType: DigitalProductAccessType;
  price: number;
  salePrice?: number | null;
  currency: DigitalProductCurrency;
  files: DigitalProductFile[];
  status: DigitalProductStatus;
  isFeatured: boolean;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
  downloadCount: number;
  metaTitle?: string;
  metaDescription?: string;
  canonicalUrl?: string;
}

export type DigitalProductOrderStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'refunded';

export interface DigitalProductOrder {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  customerUid: string;
  customerEmail: string;
  customerName?: string;
  amount: number;
  currency: DigitalProductCurrency;
  status: DigitalProductOrderStatus;
  gatewayProvider: string;
  gatewayReference?: string;
  approvedByUid?: string;
  approvedByEmail?: string;
  approvedAt?: string;
  manualApproval?: boolean;
  approvalNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DigitalProductDownloadLog {
  id: string;
  productId: string;
  fileId: string;
  orderId?: string;
  customerUid?: string;
  isSample: boolean;
  accessMode: 'free' | 'sample' | 'paid-order' | 'admin';
  downloadedAt: string;
}

export type CheckoutStep = 'cart' | 'details' | 'payment' | 'confirmation';

export interface PakistanPaymentGatewayInfo {
  id: 'safepay' | 'payfast' | 'jazzcash' | 'polar' | 'paddle' | 'lemonsqueezy';
  name: string;
  category: 'Local Pakistan (PKR)' | 'Global MoR (USD / Int\'l)' | 'Deprecated / Closed';
  pakistanOnboarding: string;
  settlementPath: string;
  currencies: DigitalProductCurrency[];
  estimatedFees: string;
  ionosPhpFit: string;
  status: 'recommended' | 'viable' | 'deprecated';
  notes: string;
}

export interface CheckoutSessionResult {
  supported: boolean;
  providerId: string;
  providerName: string;
  checkoutUrl?: string;
  orderId?: string;
  unavailableReason?: string;
}

export interface PaymentGatewayAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly supportedCurrencies: DigitalProductCurrency[];
  isConfigured(): boolean;
  getConfigurationSummary(): string;
  createCheckoutSession(input: {
    orderId: string;
    product: DigitalProduct;
    customerUid: string;
    customerEmail: string;
    customerName?: string;
    returnUrl: string;
  }): Promise<CheckoutSessionResult>;
}
