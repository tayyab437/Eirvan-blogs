import type {
  DigitalProduct,
  DigitalProductFormat,
  DigitalProductOrder,
} from '../types/products';
import { getEffectiveProductPrice } from '../data/products';

export const MAX_DIGITAL_PRODUCT_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export const SUPPORTED_DIGITAL_PRODUCT_FORMATS: ReadonlyArray<{
  format: DigitalProductFormat;
  label: string;
  mimeTypes: string[];
  downloadMime: string;
}> = [
  {
    format: 'pdf',
    label: 'PDF Document (.pdf)',
    mimeTypes: ['application/pdf', 'application/x-pdf'],
    downloadMime: 'application/pdf',
  },
  {
    format: 'doc',
    label: 'Word Document (.doc)',
    mimeTypes: ['application/msword', 'application/vnd.ms-office', 'application/octet-stream'],
    downloadMime: 'application/msword',
  },
  {
    format: 'docx',
    label: 'Word Document (.docx)',
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/zip',
      'application/octet-stream',
    ],
    downloadMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  {
    format: 'xls',
    label: 'Excel Workbook (.xls)',
    mimeTypes: ['application/vnd.ms-excel', 'application/vnd.ms-office', 'application/octet-stream'],
    downloadMime: 'application/vnd.ms-excel',
  },
  {
    format: 'xlsx',
    label: 'Excel Workbook (.xlsx)',
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip',
      'application/octet-stream',
    ],
    downloadMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  {
    format: 'csv',
    label: 'CSV Dataset (.csv)',
    mimeTypes: ['text/csv', 'text/plain', 'application/csv', 'text/x-csv', 'application/vnd.ms-excel'],
    downloadMime: 'text/csv; charset=utf-8',
  },
  {
    format: 'zip',
    label: 'Resource Archive (.zip)',
    mimeTypes: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
    downloadMime: 'application/zip',
  },
  {
    format: 'ppt',
    label: 'PowerPoint Deck (.ppt)',
    mimeTypes: ['application/vnd.ms-powerpoint', 'application/vnd.ms-office', 'application/octet-stream'],
    downloadMime: 'application/vnd.ms-powerpoint',
  },
  {
    format: 'pptx',
    label: 'PowerPoint Deck (.pptx)',
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
      'application/octet-stream',
    ],
    downloadMime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
];

export const BLOCKED_UPLOAD_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'image/svg+xml',
  'application/x-httpd-php',
  'text/x-php',
  'application/x-sh',
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
]);

export function getDigitalProductAcceptAttribute(): string {
  return SUPPORTED_DIGITAL_PRODUCT_FORMATS.map(f => `.${f.format}`).join(',');
}

export function sanitizeDigitalProductId(raw: string): string {
  const clean = (raw || '').trim();
  return /^[a-zA-Z0-9_-]{1,128}$/.test(clean) ? clean : '';
}

export function sanitizeDigitalProductSlug(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

export function sanitizeStorageBasename(rawName: string, fallbackExt = 'pdf'): string {
  const normalized = (rawName || '').replace(/\\/g, '/').split('/').pop() || '';
  const cleaned = normalized
    .replace(/[^a-zA-Z0-9._\- ]+/g, '-')
    .replace(/^[ .-]+|[ .-]+$/g, '')
    .slice(0, 180);
  return cleaned || `digital-product.${fallbackExt}`;
}

export function formatFileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateDigitalProductBytes(input: {
  fileName: string;
  mimeType?: string;
  bytes: Uint8Array;
}): {
  ok: true;
  format: DigitalProductFormat;
  fileName: string;
  downloadMime: string;
  sizeBytes: number;
} | {
  ok: false;
  reason: string;
} {
  const baseName = (input.fileName || '').replace(/\\/g, '/').split('/').pop() || '';
  const dotIdx = baseName.lastIndexOf('.');
  if (dotIdx <= 0) {
    return { ok: false, reason: 'File must have a supported extension (PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX).' };
  }

  const ext = baseName.slice(dotIdx + 1).toLowerCase() as DigitalProductFormat;
  const formatRule = SUPPORTED_DIGITAL_PRODUCT_FORMATS.find(f => f.format === ext);
  if (!formatRule) {
    return { ok: false, reason: `Unsupported file format ".${ext}". Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX.` };
  }

  if (/\.(php\d*|phtml|phar|html?|svg|js|mjs|exe|bat|cmd|sh|cgi|pl|py)\./i.test(baseName)) {
    return { ok: false, reason: 'Suspicious double-extension script or executable filename rejected.' };
  }

  const cleanMime = (input.mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && BLOCKED_UPLOAD_MIME_TYPES.has(cleanMime)) {
    return { ok: false, reason: `Blocked executable or active script MIME type (${cleanMime}).` };
  }

  if (cleanMime && !formatRule.mimeTypes.includes(cleanMime)) {
    return { ok: false, reason: `MIME type "${cleanMime}" does not match .${ext} file format.` };
  }

  const bytes = input.bytes;
  if (!bytes || bytes.length === 0) {
    return { ok: false, reason: 'Uploaded file is empty.' };
  }
  if (bytes.length > MAX_DIGITAL_PRODUCT_FILE_BYTES) {
    return { ok: false, reason: 'File exceeds the 50 MB upload limit.' };
  }

  // Magic-byte signature verification
  if (ext === 'pdf') {
    const head = new TextDecoder('ascii', { fatal: false }).decode(bytes.slice(0, 16)).trimStart();
    if (!head.startsWith('%PDF-')) {
      return { ok: false, reason: 'Invalid PDF header signature (%PDF- expected).' };
    }
  } else if (ext === 'zip' || ext === 'docx' || ext === 'xlsx' || ext === 'pptx') {
    const isPk =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06));
    if (!isPk) {
      return { ok: false, reason: `Invalid ${ext.toUpperCase()} archive/Office container signature.` };
    }
  } else if (ext === 'doc' || ext === 'xls' || ext === 'ppt') {
    const oleMagic = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    const matchesOle = bytes.length >= 8 && oleMagic.every((b, idx) => bytes[idx] === b);
    if (!matchesOle) {
      return { ok: false, reason: `Invalid legacy Office binary (.${ext}) signature.` };
    }
  } else if (ext === 'csv') {
    for (let i = 0; i < Math.min(bytes.length, 4096); i++) {
      if (bytes[i] === 0) {
        return { ok: false, reason: 'CSV files cannot contain binary null bytes.' };
      }
    }
    const sample = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 4096));
    if (/<\?php|<\?=|<script\b|<iframe\b|<svg\b/i.test(sample)) {
      return { ok: false, reason: 'Potentially unsafe script or markup detected inside CSV payload.' };
    }
  }

  return {
    ok: true,
    format: ext,
    fileName: sanitizeStorageBasename(baseName, ext),
    downloadMime: formatRule.downloadMime,
    sizeBytes: bytes.length,
  };
}

export function validateDigitalProductOrderForApproval(
  order: Partial<DigitalProductOrder> | null | undefined,
  product: Partial<DigitalProduct> | null | undefined
):
  | { valid: true; expectedAmount: number }
  | { valid: false; reason: string } {
  if (!order) {
    return { valid: false, reason: 'Order record is missing.' };
  }
  const safeOrderId = sanitizeDigitalProductId(String(order.id || ''));
  if (!safeOrderId) {
    return { valid: false, reason: 'Order ID is invalid.' };
  }
  const safeProductId = sanitizeDigitalProductId(String(order.productId || ''));
  if (!safeProductId) {
    return { valid: false, reason: 'Order references an invalid product ID.' };
  }
  if (!String(order.customerUid || '').trim() || !String(order.customerEmail || '').trim()) {
    return { valid: false, reason: 'Order is missing verified customer identity details.' };
  }
  if (!product || product.id !== safeProductId) {
    return { valid: false, reason: 'Referenced digital product no longer exists in the catalog.' };
  }
  if (product.accessType !== 'paid') {
    return { valid: false, reason: 'Manual paid approval is blocked because this product is marked as free.' };
  }
  if (order.currency !== product.currency) {
    return {
      valid: false,
      reason: `Order currency (${String(order.currency || 'unknown')}) does not match catalog currency (${String(product.currency || 'unknown')}).`,
    };
  }
  const expectedAmount = getEffectiveProductPrice({
    accessType: product.accessType,
    price: typeof product.price === 'number' ? product.price : 0,
    salePrice: product.salePrice,
  });
  if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
    return { valid: false, reason: 'Catalog product does not have a valid positive price.' };
  }
  if (typeof order.amount !== 'number' || !Number.isFinite(order.amount) || order.amount <= 0) {
    return { valid: false, reason: 'Order amount must be a positive number.' };
  }
  if (Math.abs(order.amount - expectedAmount) > 0.0001) {
    return {
      valid: false,
      reason: `Order amount (${order.amount} ${order.currency}) does not match current catalog price (${expectedAmount} ${product.currency}).`,
    };
  }
  return { valid: true, expectedAmount };
}

