import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Lock,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type { DigitalProduct, DigitalProductFile, DigitalProductOrder } from '../types/products';
import { DIGITAL_PRODUCT_TYPE_LABELS } from '../types/products';
import { formatProductPrice, getEffectiveProductPrice } from '../data/products';
import { formatFileBytes } from '../utils/digitalProductSecurity';
import { triggerProtectedProductDownload } from '../services/payment-gateway';
import { Link } from '../utils/router';

export interface ProductDetailViewProps {
  product: DigitalProduct;
  relatedProducts?: DigitalProduct[];
  onInitiateCheckout: (product: DigitalProduct) => void;
  onBack: () => void;
  onDownloadRecorded?: (productId: string) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  product,
  relatedProducts = [],
  onInitiateCheckout,
  onDownloadRecorded,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [paidOrderForProduct, setPaidOrderForProduct] = useState<DigitalProductOrder | null>(null);

  useEffect(() => {
    if (product.accessType !== 'paid') {
      setPaidOrderForProduct(null);
      return;
    }

    let isActive = true;
    let unsubOrders: (() => void) | null = null;
    let unsubAuth: (() => void) | null = null;

    Promise.all([
      import('../services/firebase-config'),
      import('firebase/auth'),
      import('../services/firebase-sync'),
    ])
      .then(async ([{ getReaderFirebaseAuth }, { onAuthStateChanged }, { FirebaseSyncService }]) => {
        if (!isActive) return;
        const { auth } = await getReaderFirebaseAuth();
        if (!isActive) return;
        unsubAuth = onAuthStateChanged(auth, user => {
          if (unsubOrders) {
            unsubOrders();
            unsubOrders = null;
          }
          if (!user || !user.emailVerified) {
            setPaidOrderForProduct(null);
            return;
          }
          void FirebaseSyncService.subscribeCustomerOrders(user.uid, orders => {
            if (!isActive) return;
            const match =
              orders.find(o => o.productId === product.id && o.status === 'paid') || null;
            setPaidOrderForProduct(match);
          }).then(fn => {
            if (isActive) unsubOrders = fn;
            else fn();
          });
        });
      })
      .catch(() => {});

    return () => {
      isActive = false;
      if (unsubAuth) unsubAuth();
      if (unsubOrders) unsubOrders();
    };
  }, [product.id, product.accessType]);

  const effectivePrice = getEffectiveProductPrice(product);
  const primaryFile =
    product.files.find(f => f.isPrimary && !f.isSample) ||
    product.files.find(f => !f.isSample) ||
    product.files[0];
  const sampleFiles = product.files.filter(f => f.isSample);
  const canDownloadPaidDeliverables = product.accessType === 'free' || Boolean(paidOrderForProduct);

  const handleShare = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadFile = async (file: DigitalProductFile) => {
    setDownloadingFileId(file.id);
    setStatusMessage(null);
    try {
      const res = await triggerProtectedProductDownload({
        productId: product.id,
        slug: product.slug,
        fileId: file.id,
        fileName: file.fileName,
        isSample: file.isSample,
        orderId: !file.isSample && paidOrderForProduct ? paidOrderForProduct.id : undefined,
      });
      onDownloadRecorded?.(product.id);
      setStatusMessage({ type: 'ok', text: `Download started: ${res.fileName}` });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to download this file right now.',
      });
    } finally {
      setDownloadingFileId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono text-stone-500">
          <Link href="/" className="hover:text-blue-900 transition-colors">
            Home
          </Link>
          <span>/</span>
          <Link href="/store" className="hover:text-blue-900 transition-colors">
            Digital Store
          </Link>
          <span>/</span>
          <span className="text-stone-900 font-semibold truncate max-w-xs sm:max-w-md">
            {product.title}
          </span>
        </div>

        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-xs text-stone-700 hover:border-blue-900 transition-colors cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5 text-blue-900" />
          <span>{copied ? 'Link Copied' : 'Share Link'}</span>
        </button>
      </nav>

      {statusMessage && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left Column: Product Editorial Presentation */}
        <div className="lg:col-span-7 space-y-8">
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 font-medium">
              <span className="font-semibold text-blue-900 uppercase tracking-wider">
                {DIGITAL_PRODUCT_TYPE_LABELS[product.productType] || product.productType}
              </span>
              <span aria-hidden="true" className="text-stone-300">·</span>
              <span>{product.category}</span>
              <span aria-hidden="true" className="text-stone-300">·</span>
              <span className="font-mono tabular-nums">
                {product.downloadCount} verified download{product.downloadCount === 1 ? '' : 's'}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight leading-tight">
              {product.title}
            </h1>

            <p className="text-base text-stone-600 leading-relaxed">
              {product.shortDescription}
            </p>
          </header>

          {product.coverImage && (
            <div className="rounded-2xl overflow-hidden border border-stone-200 bg-stone-100 aspect-16/10">
              <img
                src={product.coverImage}
                alt={product.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {(product.previewImages || []).length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(product.previewImages || []).map((imgUrl, idx) => (
                <div
                  key={`${imgUrl}-${idx}`}
                  className="aspect-16/10 rounded-xl overflow-hidden border border-stone-200 bg-stone-100"
                >
                  <img
                    src={imgUrl}
                    alt={`${product.title} preview ${idx + 1}`}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              ))}
            </div>
          )}

          <section className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
            {product.fullDescription && (
              <div className="space-y-3">
                <h2 className="text-xl font-serif font-bold text-stone-900">
                  Overview &amp; Specifications
                </h2>
                <div className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
                  {product.fullDescription}
                </div>
              </div>
            )}

            {(product.highlights || []).length > 0 && (
              <div className="pt-4 border-t border-stone-100 space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold">
                  What Is Included
                </h3>
                <ul className="space-y-2.5">
                  {(product.highlights || []).map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-stone-800">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Attached Protected Files Table */}
            <div className="pt-4 border-t border-stone-100 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold">
                Deliverable Files ({product.files.length})
              </h3>
              {product.files.length === 0 ? (
                <p className="text-xs text-stone-500">
                  File package metadata is currently being finalized.
                </p>
              ) : (
                <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden">
                  {product.files.map(file => {
                    const allowedNow = file.isSample || canDownloadPaidDeliverables;
                    return (
                      <div
                        key={file.id}
                        className="p-3.5 bg-stone-50/50 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-blue-900 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-900 truncate">
                              {file.label}
                            </div>
                            <div className="font-mono text-[11px] text-stone-500">
                              {file.format.toUpperCase()} · {formatFileBytes(file.sizeBytes)}
                              {file.isSample ? ' · Free Sample' : file.isPrimary ? ' · Primary Package' : ''}
                            </div>
                          </div>
                        </div>

                        {allowedNow ? (
                          <button
                            type="button"
                            disabled={downloadingFileId === file.id}
                            onClick={() => void handleDownloadFile(file)}
                            className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {downloadingFileId === file.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            <span>{file.isSample ? 'Sample' : 'Download'}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-stone-500">
                            <Lock className="w-3 h-3" />
                            <span>Included with purchase</span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Action Card */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          <div className="bg-white rounded-2xl p-6 sm:p-8 border border-stone-200 space-y-6">
            <div className="border-b border-stone-100 pb-4 flex items-baseline justify-between gap-4">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
                  {product.accessType === 'free' ? 'Open Access Resource' : 'Digital Edition License'}
                </span>
                <div className="flex items-baseline gap-2.5 mt-1">
                  <span className="text-3xl font-serif font-bold text-stone-900">
                    {product.accessType === 'free'
                      ? 'Free'
                      : formatProductPrice(effectivePrice, product.currency)}
                  </span>
                  {product.accessType === 'paid' &&
                    typeof product.salePrice === 'number' &&
                    product.salePrice < product.price && (
                      <span className="text-sm font-mono text-stone-400 line-through">
                        {formatProductPrice(product.price, product.currency)}
                      </span>
                    )}
                </div>
              </div>

              <span className="text-xs font-mono text-emerald-800 font-semibold">
                {canDownloadPaidDeliverables ? 'Unlocked' : 'Protected Delivery'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs text-stone-600">
              <div className="flex items-center justify-between py-1 border-b border-stone-100">
                <span className="font-mono text-stone-500">Format</span>
                <span className="font-semibold text-stone-900">
                  {product.files.map(f => f.format.toUpperCase()).filter((v, i, a) => a.indexOf(v) === i).join(', ') || 'Digital'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-stone-100">
                <span className="font-mono text-stone-500">Category</span>
                <span className="font-semibold text-stone-900">{product.category}</span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-stone-100">
                <span className="font-mono text-stone-500">Delivery</span>
                <span className="font-semibold text-stone-900">Direct Verified Download</span>
              </div>
            </div>

            <div className="space-y-3">
              {canDownloadPaidDeliverables && primaryFile ? (
                <button
                  type="button"
                  disabled={downloadingFileId === primaryFile.id}
                  onClick={() => void handleDownloadFile(primaryFile)}
                  className="w-full py-3.5 px-5 rounded-xl bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {downloadingFileId === primaryFile.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {paidOrderForProduct
                      ? `Download Verified Purchase (${primaryFile.format.toUpperCase()})`
                      : `Download Free (${primaryFile.format.toUpperCase()})`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onInitiateCheckout(product)}
                  className="w-full py-3.5 px-5 rounded-xl bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>Acquire Digital Product</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {!canDownloadPaidDeliverables && sampleFiles.length > 0 && (
                <button
                  type="button"
                  disabled={downloadingFileId === sampleFiles[0].id}
                  onClick={() => void handleDownloadFile(sampleFiles[0])}
                  className="w-full py-3 px-4 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-900 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-blue-900" />
                  <span>Download Free Sample ({sampleFiles[0].format.toUpperCase()})</span>
                </button>
              )}
            </div>

            <div className="pt-2 space-y-2 text-[11px] font-mono text-stone-500">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                <span>Protected server delivery · No unverified file mirrors</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-stone-600 shrink-0" />
                <span>Order-verified access linked to your buyer account</span>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-stone-200 text-center">
            <Link
              href="/store"
              className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to EIRVAN Digital Store</span>
            </Link>
          </div>
        </aside>
      </div>

      {/* Related Digital Products */}
      {relatedProducts.length > 0 && (
        <section aria-label="Related Digital Products" className="pt-8 border-t border-stone-200 space-y-5">
          <h2 className="text-2xl font-serif font-bold text-stone-900">
            More from EIRVAN Digital Store
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {relatedProducts.slice(0, 3).map(rel => (
              <Link
                key={rel.id}
                href={`/store/${rel.slug}`}
                className="bg-white border border-stone-200 hover:border-blue-900 rounded-2xl p-5 space-y-2 transition-colors block"
              >
                <div className="text-[11px] font-mono uppercase text-blue-900 font-semibold">
                  {DIGITAL_PRODUCT_TYPE_LABELS[rel.productType]} · {rel.category}
                </div>
                <div className="font-serif font-bold text-base text-stone-900 line-clamp-2">
                  {rel.title}
                </div>
                <p className="text-xs text-stone-600 line-clamp-2">{rel.shortDescription}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
