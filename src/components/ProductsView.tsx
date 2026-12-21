import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Filter,
  Loader2,
  Lock,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import type { DigitalProduct, DigitalProductType } from '../types/products';
import { DIGITAL_PRODUCT_TYPE_LABELS } from '../types/products';
import {
  DIGITAL_PRODUCT_TYPES,
  formatProductPrice,
  getEffectiveProductPrice,
} from '../data/products';
import { triggerProtectedProductDownload } from '../services/payment-gateway';
import { formatFileBytes } from '../utils/digitalProductSecurity';
import { Link } from '../utils/router';

export interface ProductsViewProps {
  products: DigitalProduct[];
  isLoading?: boolean;
  onSelectProduct: (product: DigitalProduct) => void;
  onInitiateCheckout: (product: DigitalProduct) => void;
  onDownloadRecorded?: (productId: string) => void;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  isLoading = false,
  onSelectProduct,
  onInitiateCheckout,
  onDownloadRecorded,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<'all' | DigitalProductType>('all');
  const [accessFilter, setAccessFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [sortBy, setSortBy] = useState<'featured' | 'downloads' | 'price-asc'>('featured');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [products]);

  const availableTypes = useMemo(() => {
    const present = new Set(products.map(p => p.productType));
    return DIGITAL_PRODUCT_TYPES.filter(t => present.has(t));
  }, [products]);

  const featuredProduct = useMemo(() => {
    return products.find(p => p.isFeatured) || null;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter(p => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (selectedType !== 'all' && p.productType !== selectedType) return false;
      if (accessFilter !== 'all' && p.accessType !== accessFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.shortDescription} ${p.category} ${DIGITAL_PRODUCT_TYPE_LABELS[p.productType] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'downloads') return (b.downloadCount || 0) - (a.downloadCount || 0);
      if (sortBy === 'price-asc') return getEffectiveProductPrice(a) - getEffectiveProductPrice(b);
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt);
    });
    return list;
  }, [products, searchQuery, selectedCategory, selectedType, accessFilter, sortBy]);

  const handleInstantFreeDownload = async (product: DigitalProduct) => {
    const primary = product.files.find(f => f.isPrimary && !f.isSample) || product.files[0];
    if (!primary) {
      onSelectProduct(product);
      return;
    }
    setDownloadingId(product.id);
    setDownloadFeedback(null);
    try {
      const res = await triggerProtectedProductDownload({
        productId: product.id,
        slug: product.slug,
        fileId: primary.id,
        fileName: primary.fileName,
      });
      onDownloadRecorded?.(product.id);
      setDownloadFeedback({ type: 'ok', msg: `Download started: ${res.fileName}` });
    } catch (err) {
      setDownloadFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to start download.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-12">
      {/* Masthead Header */}
      <header className="border-b border-stone-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-3 max-w-3xl">
          <div className="text-xs font-mono uppercase tracking-widest text-stone-500">
            Digital Store · Eirvan Publications &amp; Resources
          </div>
          <h1 className="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">
            Ebooks, Field Guides, Templates &amp; Research Packs
          </h1>
          <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
            Download practical guides, spreadsheets, checklists, and toolkits authored alongside EIRVAN&apos;s reporting desks and served securely after verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            href="/checkout/confirmation"
            className="px-4 py-2.5 rounded-lg border border-stone-200 bg-white hover:border-blue-900 text-stone-800 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-blue-900" />
            <span>My Orders &amp; Downloads</span>
          </Link>
        </div>
      </header>

      {downloadFeedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            downloadFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{downloadFeedback.msg}</span>
          <button
            type="button"
            onClick={() => setDownloadFeedback(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Featured Digital Product Banner */}
      {featuredProduct && (
        <section
          aria-label="Featured Digital Product"
          className="rounded-2xl border border-stone-200 bg-white overflow-hidden"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {featuredProduct.coverImage ? (
              <Link
                href={`/store/${featuredProduct.slug}`}
                className="lg:col-span-5 relative aspect-16/10 lg:aspect-auto lg:min-h-[320px] bg-stone-100 overflow-hidden block"
              >
                <img
                  src={featuredProduct.coverImage}
                  alt={featuredProduct.title}
                  className="w-full h-full object-cover"
                  loading="eager"
                />
              </Link>
            ) : (
              <div className="lg:col-span-5 bg-stone-900 text-white p-8 flex flex-col justify-between min-h-[260px]">
                <div className="text-xs font-mono uppercase tracking-widest text-stone-300">
                  Featured Edition · {DIGITAL_PRODUCT_TYPE_LABELS[featuredProduct.productType]}
                </div>
                <div className="font-serif font-bold text-2xl leading-snug">
                  {featuredProduct.title}
                </div>
                <div className="text-xs font-mono text-stone-300">
                  {featuredProduct.files.map(f => f.format.toUpperCase()).join(' · ') || 'Digital Download'}
                </div>
              </div>
            )}

            <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-500">
                  <span className="text-blue-900 font-semibold uppercase tracking-wider">
                    Featured · {DIGITAL_PRODUCT_TYPE_LABELS[featuredProduct.productType]}
                  </span>
                  <span aria-hidden="true" className="text-stone-300">·</span>
                  <span>{featuredProduct.category}</span>
                  {featuredProduct.files.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-stone-300">·</span>
                      <span className="font-mono">
                        {featuredProduct.files.map(f => f.format.toUpperCase()).slice(0, 3).join(', ')}
                      </span>
                    </>
                  )}
                </div>

                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 leading-tight">
                  <Link href={`/store/${featuredProduct.slug}`} className="hover:text-blue-900 transition-colors">
                    {featuredProduct.title}
                  </Link>
                </h2>

                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  {featuredProduct.shortDescription}
                </p>

                {(featuredProduct.highlights || []).length > 0 && (
                  <ul className="space-y-1.5 pt-2">
                    {(featuredProduct.highlights || []).slice(0, 3).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-stone-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="pt-5 border-t border-stone-100 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl font-serif font-bold text-stone-900">
                    {featuredProduct.accessType === 'free'
                      ? 'Free Download'
                      : formatProductPrice(getEffectiveProductPrice(featuredProduct), featuredProduct.currency)}
                  </span>
                  {featuredProduct.accessType === 'paid' &&
                    typeof featuredProduct.salePrice === 'number' &&
                    featuredProduct.salePrice < featuredProduct.price && (
                      <span className="text-sm font-mono text-stone-400 line-through">
                        {formatProductPrice(featuredProduct.price, featuredProduct.currency)}
                      </span>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/store/${featuredProduct.slug}`}
                    className="px-4 py-2.5 rounded-lg border border-stone-200 hover:border-blue-900 text-stone-800 text-xs font-semibold transition-colors"
                  >
                    Inspect Details
                  </Link>
                  {featuredProduct.accessType === 'free' ? (
                    <button
                      type="button"
                      disabled={downloadingId === featuredProduct.id}
                      onClick={() => void handleInstantFreeDownload(featuredProduct)}
                      className="px-5 py-2.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      {downloadingId === featuredProduct.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>Download Free</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onInitiateCheckout(featuredProduct)}
                      className="px-5 py-2.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <span>Acquire Edition</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <section aria-label="Filter digital products" className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search guides, templates, datasets..."
              aria-label="Search digital products"
              className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by category"
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
            >
              <option value="all">All Categories</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by resource format type"
              value={selectedType}
              onChange={e => setSelectedType(e.target.value as 'all' | DigitalProductType)}
              className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
            >
              <option value="all">All Types</option>
              {availableTypes.map(type => (
                <option key={type} value={type}>
                  {DIGITAL_PRODUCT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <select
              aria-label="Sort digital products"
              value={sortBy}
              onChange={e => setSortBy(e.target.value as 'featured' | 'downloads' | 'price-asc')}
              className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
            >
              <option value="featured">Featured &amp; Latest</option>
              <option value="downloads">Most Downloaded</option>
              <option value="price-asc">Price: Low to High</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 text-xs">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-stone-400" />
            {(['all', 'free', 'paid'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setAccessFilter(mode)}
                className={`px-3 py-1.5 rounded-lg border font-medium transition-colors cursor-pointer ${
                  accessFilter === mode
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-blue-900'
                }`}
              >
                {mode === 'all' ? 'All Resources' : mode === 'free' ? 'Free Downloads' : 'Paid Editions'}
              </button>
            ))}
          </div>

          <span className="font-mono text-stone-500 tabular-nums">
            Showing {filteredProducts.length} resource{filteredProducts.length === 1 ? '' : 's'}
          </span>
        </div>
      </section>

      {/* Catalog Grid or Honest Empty State */}
      {isLoading && products.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center text-xs font-mono text-stone-500">
          Loading published digital products...
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 sm:p-14 text-center space-y-3 max-w-2xl mx-auto">
          <Package className="w-9 h-9 text-stone-300 mx-auto" />
          <h2 className="text-xl font-serif font-bold text-stone-900">
            {products.length === 0
              ? 'Digital Store Catalog Is Preparing First Releases'
              : 'No Digital Products Match Your Filter'}
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            {products.length === 0
              ? 'Published ebooks, PDF field guides, templates, and research packs released in Publisher Studio will appear here automatically.'
              : 'Try clearing your search term or switching category and price filters.'}
          </p>
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setSelectedType('all');
                setAccessFilter('all');
              }}
              className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map(product => {
            const effectivePrice = getEffectiveProductPrice(product);
            const primaryFile =
              product.files.find(f => f.isPrimary && !f.isSample) || product.files[0];

            return (
              <article
                key={product.id}
                className="group bg-white border border-stone-200 hover:border-stone-400 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors"
              >
                <div>
                  {product.coverImage && (
                    <Link
                      href={`/store/${product.slug}`}
                      className="block aspect-16/10 bg-stone-100 overflow-hidden border-b border-stone-100"
                    >
                      <img
                        src={product.coverImage}
                        alt={product.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        loading="lazy"
                      />
                    </Link>
                  )}

                  <div className="p-6 space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 font-medium">
                      <span className="font-semibold text-blue-900 uppercase tracking-wider">
                        {DIGITAL_PRODUCT_TYPE_LABELS[product.productType] || product.productType}
                      </span>
                      <span aria-hidden="true" className="text-stone-300">·</span>
                      <span>{product.category}</span>
                      {primaryFile && (
                        <>
                          <span aria-hidden="true" className="text-stone-300">·</span>
                          <span className="font-mono uppercase">{primaryFile.format}</span>
                        </>
                      )}
                    </div>

                    <h2 className="text-xl font-serif font-bold text-stone-900 group-hover:text-blue-900 transition-colors leading-snug line-clamp-2">
                      <Link href={`/store/${product.slug}`} className="hover:underline">
                        {product.title}
                      </Link>
                    </h2>

                    <p className="text-sm text-stone-600 leading-relaxed line-clamp-3">
                      {product.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-4 border-t border-stone-100 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-lg font-serif font-bold text-stone-900">
                        {product.accessType === 'free'
                          ? 'Free'
                          : formatProductPrice(effectivePrice, product.currency)}
                      </span>
                      {product.accessType === 'paid' &&
                        typeof product.salePrice === 'number' &&
                        product.salePrice < product.price && (
                          <span className="text-xs font-mono text-stone-400 line-through">
                            {formatProductPrice(product.price, product.currency)}
                          </span>
                        )}
                    </div>
                    <div className="text-[11px] font-mono text-stone-500 mt-0.5 tabular-nums">
                      {primaryFile ? formatFileBytes(primaryFile.sizeBytes) : 'Digital File'}
                      {' · '}
                      {product.downloadCount} download{product.downloadCount === 1 ? '' : 's'}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/store/${product.slug}`}
                      className="px-3 py-2 rounded-lg border border-stone-200 hover:border-blue-900 text-stone-700 text-xs font-semibold transition-colors"
                    >
                      Details
                    </Link>
                    {product.accessType === 'free' ? (
                      <button
                        type="button"
                        disabled={downloadingId === product.id}
                        onClick={() => void handleInstantFreeDownload(product)}
                        className="px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {downloadingId === product.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>Download</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onInitiateCheckout(product)}
                        className="px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>Buy</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Editorial Standards & Delivery Guarantee Strip */}
      <section
        aria-label="Store Delivery Standards"
        className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-6"
      >
        <div className="flex items-start gap-3.5">
          <FileText className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-serif font-bold text-stone-900 text-sm">Clean Editorial Deliverables</h3>
            <p className="text-xs text-stone-600 mt-1 leading-relaxed">
              Verified PDF, Word, Excel, CSV, PowerPoint, and ZIP resource packages inspected before release.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3.5">
          <Lock className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-serif font-bold text-stone-900 text-sm">Protected File Serving</h3>
            <p className="text-xs text-stone-600 mt-1 leading-relaxed">
              Downloadable assets are stored outside public browseable directories and delivered through authorized checks.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3.5">
          <ShieldCheck className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-serif font-bold text-stone-900 text-sm">Transparent Order History</h3>
            <p className="text-xs text-stone-600 mt-1 leading-relaxed">
              Signed-in buyers retain permanent access to completed purchases and verified file updates.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
