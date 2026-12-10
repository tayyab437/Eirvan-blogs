import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  Plus,
  Search,
  Edit3,
  Trash2,
  Eye,
  Star,
  Upload,
  Download,
  FileText,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Globe,
  Lock,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  ExternalLink,
  CreditCard,
  Loader2,
  ShoppingBag,
} from 'lucide-react';
import type {
  DigitalProduct,
  DigitalProductAccessType,
  DigitalProductCurrency,
  DigitalProductFile,
  DigitalProductOrder,
  DigitalProductOrderStatus,
  DigitalProductPrivateFile,
  DigitalProductStatus,
  DigitalProductType,
} from '../../types/products';
import { DIGITAL_PRODUCT_TYPE_LABELS } from '../../types/products';
import type { CategoryHubConfig, MediaAsset } from '../../types/blog';
import {
  DIGITAL_PRODUCT_CATEGORIES,
  DIGITAL_PRODUCT_TYPES,
  formatProductPrice,
  getEffectiveProductPrice,
  normalizeDigitalProductRecord,
} from '../../data/products';
import { FirebaseSyncService } from '../../services/firebase-sync';
import { FirebaseAdminService } from '../../services/firebase-admin';
import {
  PAKISTAN_PAYMENT_GATEWAYS,
  activePaymentGatewayAdapter,
  triggerProtectedProductDownload,
} from '../../services/payment-gateway';
import {
  formatFileBytes,
  getDigitalProductAcceptAttribute,
  sanitizeDigitalProductSlug,
  validateDigitalProductOrderForApproval,
} from '../../utils/digitalProductSecurity';

interface DigitalProductsManagerProps {
  currentAdminEmail?: string;
  categories?: CategoryHubConfig[];
  mediaAssets?: MediaAsset[];
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify?: (msg: string) => void;
}

const ITEMS_PER_PAGE = 8;

function generateNewProductId(): string {
  return `dp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalValue(val: string): string | undefined {
  if (!val.trim()) return undefined;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export const DigitalProductsManager: React.FC<DigitalProductsManagerProps> = ({
  currentAdminEmail,
  categories = [],
  mediaAssets = [],
  onMediaUploaded,
  onNotify,
}) => {
  const [products, setProducts] = useState<DigitalProduct[]>([]);
  const [orders, setOrders] = useState<DigitalProductOrder[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeSubView, setActiveSubView] = useState<'catalog' | 'orders'>('catalog');
  const [showGatewayGuide, setShowGatewayGuide] = useState(false);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DigitalProductStatus>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'downloads' | 'title' | 'price'>('newest');
  const [currentPage, setCurrentPage] = useState(1);

  // Editor State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [formState, setFormState] = useState<DigitalProduct>(() =>
    normalizeDigitalProductRecord({
      id: generateNewProductId(),
      slug: '',
      title: '',
      shortDescription: '',
      category: DIGITAL_PRODUCT_CATEGORIES[0],
      productType: 'pdf-guide',
      accessType: 'free',
      price: 0,
      currency: 'USD',
      files: [],
      status: 'draft',
      isFeatured: false,
    })
  );
  const [privateFiles, setPrivateFiles] = useState<DigitalProductPrivateFile[]>([]);
  const [adminNotes, setAdminNotes] = useState('');
  const [highlightInput, setHighlightInput] = useState('');
  const [previewUrlInput, setPreviewUrlInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingFileLabel, setUploadingFileLabel] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);

  // Delete / Preview / Row Action State
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [previewProduct, setPreviewProduct] = useState<DigitalProduct | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [pendingApprovalOrder, setPendingApprovalOrder] = useState<DigitalProductOrder | null>(null);
  const [approvalReferenceInput, setApprovalReferenceInput] = useState('');
  const [approvalNoteInput, setApprovalNoteInput] = useState('');
  const [approvalAckChecked, setApprovalAckChecked] = useState(false);

  const primaryFileInputRef = useRef<HTMLInputElement | null>(null);
  const extraFileInputRef = useRef<HTMLInputElement | null>(null);
  const sampleFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdRef = useRef<string | null>(null);
  const coverImageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    let unsubProducts: (() => void) | null = null;
    let unsubOrders: (() => void) | null = null;

    setIsLoading(true);
    FirebaseSyncService.subscribeDigitalProducts(
      list => {
        if (!active) return;
        setProducts(list);
        setSyncError(null);
        setIsLoading(false);
      },
      errMsg => {
        if (!active) return;
        setSyncError(errMsg);
        setIsLoading(false);
      }
    )
      .then(fn => {
        if (active) unsubProducts = fn;
        else fn();
      })
      .catch(err => {
        if (active) {
          setSyncError(err instanceof Error ? err.message : 'Unable to subscribe to digital products.');
          setIsLoading(false);
        }
      });

    FirebaseSyncService.subscribeAllOrders(list => {
      if (active) setOrders(list);
    })
      .then(fn => {
        if (active) unsubOrders = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unsubProducts) unsubProducts();
      if (unsubOrders) unsubOrders();
    };
  }, []);

  const categoryOptions = useMemo(() => {
    const merged = new Set<string>(DIGITAL_PRODUCT_CATEGORIES);
    categories.forEach(c => {
      if (c?.name) merged.add(c.name);
    });
    products.forEach(p => {
      if (p.category) merged.add(p.category);
    });
    return Array.from(merged);
  }, [categories, products]);

  // KPI Metrics (strictly real values, zero fabricated revenue)
  const metrics = useMemo(() => {
    const total = products.length;
    const published = products.filter(p => p.status === 'published').length;
    const drafts = total - published;
    const freeCount = products.filter(p => p.accessType === 'free').length;
    const paidCount = total - freeCount;
    const totalDownloads = products.reduce((sum, p) => sum + (p.downloadCount || 0), 0);
    const paidOrders = orders.filter(o => o.status === 'paid').length;
    return { total, published, drafts, freeCount, paidCount, totalDownloads, paidOrders };
  }, [products, orders]);

  // Filter, Search & Sort
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter(p => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.slug} ${p.shortDescription} ${p.category} ${p.productType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'downloads') return (b.downloadCount || 0) - (a.downloadCount || 0);
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'price') return getEffectiveProductPrice(b) - getEffectiveProductPrice(a);
      return Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
    });
    return list;
  }, [products, searchQuery, categoryFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedProducts = filteredProducts.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, statusFilter, sortBy]);

  const startCreateProduct = () => {
    const freshId = generateNewProductId();
    setEditingProductId(null);
    setSlugManuallyEdited(false);
    setFormState(
      normalizeDigitalProductRecord({
        id: freshId,
        slug: '',
        title: '',
        shortDescription: '',
        fullDescription: '',
        category: categoryOptions[0] || 'Technology',
        productType: 'pdf-guide',
        coverImage: '',
        previewImages: [],
        highlights: [],
        accessType: 'free',
        price: 0,
        salePrice: null,
        currency: 'USD',
        files: [],
        status: 'draft',
        isFeatured: false,
      })
    );
    setPrivateFiles([]);
    setAdminNotes('');
    setHighlightInput('');
    setPreviewUrlInput('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const startEditProduct = async (product: DigitalProduct) => {
    setEditingProductId(product.id);
    setSlugManuallyEdited(true);
    setFormState(normalizeDigitalProductRecord(product));
    setPrivateFiles([]);
    setAdminNotes('');
    setHighlightInput('');
    setPreviewUrlInput('');
    setFormError(null);
    setIsFormOpen(true);

    const priv = await FirebaseAdminService.fetchDigitalProductPrivate(product.id);
    if (priv) {
      setPrivateFiles(Array.isArray(priv.files) ? priv.files : []);
      setAdminNotes(priv.adminNotes || '');
    }
  };

  const handleTitleChange = (val: string) => {
    setFormState(prev => ({
      ...prev,
      title: val,
      slug: !slugManuallyEdited ? sanitizeDigitalProductSlug(val) : prev.slug,
    }));
  };

  const handleSlugChange = (val: string) => {
    setSlugManuallyEdited(true);
    setFormState(prev => ({
      ...prev,
      slug: sanitizeDigitalProductSlug(val),
    }));
  };

  const handleUploadProductFile = async (
    file: File,
    opts: { isPrimary: boolean; isSample: boolean; replaceFileId?: string }
  ) => {
    if (formState.files.length >= 10 && !opts.replaceFileId) {
      setFormError('Maximum 10 downloadable files per product.');
      return;
    }

    setFormError(null);
    setUploadingFileLabel(file.name);
    try {
      const result = await FirebaseAdminService.uploadDigitalProductFile({
        productId: formState.id,
        file,
        label: file.name,
        isPrimary: opts.isPrimary,
        isSample: opts.isSample,
        replaceFileId: opts.replaceFileId,
      });

      setFormState(prev => {
        const nextFiles = opts.replaceFileId
          ? prev.files.map(f => (f.id === opts.replaceFileId ? result.file : f))
          : [...prev.files, result.file];

        // Ensure at least one non-sample file is primary if available
        const hasPrimary = nextFiles.some(f => f.isPrimary && !f.isSample);
        const normalizedFiles = hasPrimary
          ? nextFiles
          : nextFiles.map((f, idx) =>
              !f.isSample && idx === nextFiles.findIndex(item => !item.isSample)
                ? { ...f, isPrimary: true }
                : f
            );
        return { ...prev, files: normalizedFiles };
      });

      setPrivateFiles(prev => {
        const nextPriv = opts.replaceFileId
          ? prev.map(pf => (pf.id === opts.replaceFileId ? result.privateFile : pf))
          : [...prev, result.privateFile];
        return nextPriv;
      });

      onNotify?.(`Uploaded protected file "${result.file.fileName}". Remember to click Save Product.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload digital product file.');
    } finally {
      setUploadingFileLabel(null);
    }
  };

  const handleRemoveProductFile = async (fileId: string) => {
    setFormError(null);
    try {
      await FirebaseAdminService.deleteDigitalProductFile(formState.id, fileId, false);
      setFormState(prev => ({
        ...prev,
        files: prev.files.filter(f => f.id !== fileId),
      }));
      setPrivateFiles(prev => prev.filter(pf => pf.id !== fileId));
      onNotify?.('Removed file from protected storage.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to remove file.');
    }
  };

  const handleTogglePrimaryFile = (fileId: string) => {
    setFormState(prev => ({
      ...prev,
      files: prev.files.map(f => ({
        ...f,
        isPrimary: f.id === fileId,
        isSample: f.id === fileId ? false : f.isSample,
      })),
    }));
    setPrivateFiles(prev =>
      prev.map(pf => ({
        ...pf,
        isPrimary: pf.id === fileId,
        isSample: pf.id === fileId ? false : pf.isSample,
      }))
    );
  };

  const handleToggleSampleFile = (fileId: string) => {
    setFormState(prev => ({
      ...prev,
      files: prev.files.map(f =>
        f.id === fileId ? { ...f, isSample: !f.isSample, isPrimary: !f.isSample ? false : f.isPrimary } : f
      ),
    }));
    setPrivateFiles(prev =>
      prev.map(pf =>
        pf.id === fileId ? { ...pf, isSample: !pf.isSample, isPrimary: !pf.isSample ? false : pf.isPrimary } : pf
      )
    );
  };

  const handleUpdateFileLabel = (fileId: string, label: string) => {
    setFormState(prev => ({
      ...prev,
      files: prev.files.map(f => (f.id === fileId ? { ...f, label } : f)),
    }));
  };

  const handleUploadCoverImage = async (file: File) => {
    setIsUploadingCover(true);
    setFormError(null);
    try {
      const asset = await FirebaseAdminService.uploadMediaFile(file, {
        alt: formState.title || file.name,
      });
      setFormState(prev => ({ ...prev, coverImage: asset.url }));
      onMediaUploaded?.(asset);
      onNotify?.('Cover image uploaded.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Cover image upload failed.');
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleAddHighlight = () => {
    const clean = highlightInput.trim();
    if (!clean) return;
    if ((formState.highlights || []).length >= 12) {
      setFormError('Maximum 12 product highlights allowed.');
      return;
    }
    setFormState(prev => ({
      ...prev,
      highlights: [...(prev.highlights || []), clean.slice(0, 180)],
    }));
    setHighlightInput('');
  };

  const handleAddPreviewUrl = () => {
    const clean = previewUrlInput.trim();
    if (!clean) return;
    if ((formState.previewImages || []).length >= 6) {
      setFormError('Maximum 6 preview images allowed.');
      return;
    }
    setFormState(prev => ({
      ...prev,
      previewImages: [...(prev.previewImages || []), clean],
    }));
    setPreviewUrlInput('');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const title = formState.title.trim();
    const cleanSlug = sanitizeDigitalProductSlug(formState.slug || title);
    const shortDesc = formState.shortDescription.trim();

    if (!title) {
      setFormError('Product title is required.');
      return;
    }
    if (!cleanSlug) {
      setFormError('A valid URL slug is required (letters, numbers, hyphens).');
      return;
    }
    const duplicateSlug = products.find(p => p.slug === cleanSlug && p.id !== formState.id);
    if (duplicateSlug) {
      setFormError(`Slug "/store/${cleanSlug}" is already assigned to "${duplicateSlug.title}".`);
      return;
    }
    if (!shortDesc) {
      setFormError('Short description is required.');
      return;
    }
    if (formState.accessType === 'paid') {
      if (!Number.isFinite(formState.price) || formState.price <= 0) {
        setFormError('Paid products must have a regular price greater than 0.');
        return;
      }
      if (
        typeof formState.salePrice === 'number' &&
        (formState.salePrice <= 0 || formState.salePrice >= formState.price)
      ) {
        setFormError('Sale price must be greater than 0 and strictly lower than the regular price.');
        return;
      }
    }
    if (formState.status === 'published' && formState.files.length === 0) {
      setFormError('Upload at least one protected downloadable file before publishing.');
      return;
    }

    setIsSaving(true);
    try {
      const payload: DigitalProduct = {
        ...formState,
        title,
        slug: cleanSlug,
        shortDescription: shortDesc,
        price: formState.accessType === 'free' ? 0 : Number(formState.price),
        salePrice:
          formState.accessType === 'paid' && typeof formState.salePrice === 'number' && formState.salePrice > 0
            ? Number(formState.salePrice)
            : null,
        canonicalUrl: `https://eirvan.com/store/${cleanSlug}`,
        publishedAt:
          formState.status === 'published'
            ? formState.publishedAt || new Date().toISOString()
            : formState.publishedAt,
      };

      await FirebaseAdminService.saveDigitalProduct(payload, privateFiles, adminNotes);
      onNotify?.(
        editingProductId
          ? `Updated digital product "${title}".`
          : `Created digital product "${title}".`
      );
      setIsFormOpen(false);
      setEditingProductId(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save digital product.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublish = async (product: DigitalProduct) => {
    const nextStatus: DigitalProductStatus = product.status === 'published' ? 'draft' : 'published';
    if (nextStatus === 'published' && product.files.length === 0) {
      setSyncError(`Cannot publish "${product.title}" without at least one downloadable file.`);
      return;
    }
    setBusyProductId(product.id);
    setSyncError(null);
    try {
      await FirebaseAdminService.saveDigitalProduct({
        ...product,
        status: nextStatus,
        publishedAt: nextStatus === 'published' ? product.publishedAt || new Date().toISOString() : product.publishedAt,
      });
      onNotify?.(
        nextStatus === 'published'
          ? `Published "${product.title}" to /store/${product.slug}.`
          : `Unpublished "${product.title}" back to draft.`
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to change publication status.');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleToggleFeatured = async (product: DigitalProduct) => {
    setBusyProductId(product.id);
    try {
      await FirebaseAdminService.saveDigitalProduct({
        ...product,
        isFeatured: !product.isFeatured,
      });
      onNotify?.(
        !product.isFeatured
          ? `Marked "${product.title}" as Featured.`
          : `Removed featured status from "${product.title}".`
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to update featured flag.');
    } finally {
      setBusyProductId(null);
    }
  };

  const handleConfirmDelete = async (product: DigitalProduct) => {
    setDeletingId(product.id);
    try {
      await FirebaseAdminService.deleteDigitalProduct(product.id);
      setConfirmDeleteId(null);
      onNotify?.(`Deleted "${product.title}" and cleaned up protected files.`);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to delete product.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleUpdateOrderStatus = async (
    order: DigitalProductOrder,
    nextStatus: DigitalProductOrderStatus
  ) => {
    if (nextStatus === order.status) return;
    if (nextStatus === 'paid') {
      setSyncError(null);
      setApprovalReferenceInput(order.gatewayReference || '');
      setApprovalNoteInput('');
      setApprovalAckChecked(false);
      setPendingApprovalOrder(order);
      return;
    }

    setUpdatingOrderId(order.id);
    setSyncError(null);
    try {
      await FirebaseAdminService.updateDigitalProductOrderStatus({
        orderId: order.id,
        status: nextStatus,
        gatewayProvider: order.gatewayProvider || 'manual-admin-review',
        gatewayReference: order.gatewayReference,
      });
      onNotify?.(`Updated order ${order.id} to ${nextStatus}.`);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const pendingApprovalCatalogProduct = useMemo(() => {
    if (!pendingApprovalOrder) return undefined;
    return products.find(p => p.id === pendingApprovalOrder.productId);
  }, [pendingApprovalOrder, products]);

  const pendingApprovalValidation = useMemo(() => {
    if (!pendingApprovalOrder) return null;
    return validateDigitalProductOrderForApproval(pendingApprovalOrder, pendingApprovalCatalogProduct);
  }, [pendingApprovalOrder, pendingApprovalCatalogProduct]);

  const handleConfirmManualOrderApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingApprovalOrder) return;
    if (!pendingApprovalValidation?.valid) {
      setSyncError(pendingApprovalValidation?.reason || 'Order validation failed.');
      return;
    }
    if (!approvalAckChecked) {
      return;
    }

    setUpdatingOrderId(pendingApprovalOrder.id);
    setSyncError(null);
    try {
      await FirebaseAdminService.updateDigitalProductOrderStatus({
        orderId: pendingApprovalOrder.id,
        status: 'paid',
        gatewayProvider: 'manual-admin-approval',
        gatewayReference: approvalReferenceInput.trim() || undefined,
        manualApprovalConfirmed: true,
        approvalNote: approvalNoteInput.trim() || undefined,
      });
      onNotify?.(
        `Manually approved order ${pendingApprovalOrder.id} as paid (${pendingApprovalOrder.customerEmail}).`
      );
      setPendingApprovalOrder(null);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to complete manual order approval.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action & View Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-blue-900 font-bold">
            <Package className="w-4 h-4" />
            <span>Phase 1 Monetization · Protected IONOS Delivery</span>
          </div>
          <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
            Digital Products &amp; Storefront Catalog
          </h2>
          <p className="text-xs text-stone-600 mt-1">
            Upload ebooks, PDF guides, templates, worksheets, checklists, spreadsheets, and resource packs to protected server storage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveSubView('catalog')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                activeSubView === 'catalog'
                  ? 'bg-white text-stone-900 font-semibold shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubView('orders')}
              className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                activeSubView === 'orders'
                  ? 'bg-white text-stone-900 font-semibold shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Orders ({orders.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowGatewayGuide(prev => !prev)}
            className="px-3.5 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <CreditCard className="w-3.5 h-3.5 text-blue-900" />
            <span>Pakistan Payment Gateways</span>
          </button>

          <button
            type="button"
            onClick={startCreateProduct}
            className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Digital Product</span>
          </button>
        </div>
      </div>

      {/* KPI Cards (Honest Live Metrics Only) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-xl border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Total Products
          </span>
          <span className="text-2xl font-serif font-bold text-stone-900 mt-1 block tabular-nums">
            {metrics.total}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Published / Drafts
          </span>
          <span className="text-2xl font-serif font-bold text-stone-900 mt-1 block tabular-nums">
            {metrics.published} <span className="text-sm font-normal text-stone-500">/ {metrics.drafts}</span>
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Free / Paid
          </span>
          <span className="text-2xl font-serif font-bold text-stone-900 mt-1 block tabular-nums">
            {metrics.freeCount} <span className="text-sm font-normal text-stone-500">/ {metrics.paidCount}</span>
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Verified Downloads
          </span>
          <span className="text-2xl font-serif font-bold text-stone-900 mt-1 block tabular-nums">
            {metrics.totalDownloads.toLocaleString()}
          </span>
        </div>
        <div className="bg-white p-4 rounded-xl border border-stone-200 col-span-2 lg:col-span-1">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Paid Orders Logged
          </span>
          <span className="text-2xl font-serif font-bold text-stone-900 mt-1 block tabular-nums">
            {metrics.paidOrders}
          </span>
        </div>
      </div>

      {/* Collapsible Pakistan Gateway Readiness Drawer */}
      {showGatewayGuide && (
        <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-stone-100 pb-4">
            <div>
              <h3 className="text-base font-serif font-bold text-stone-900">
                Payment Gateway Integration Status &amp; Pakistan Compatibility
              </h3>
              <p className="text-xs text-stone-600 mt-1">
                Active Adapter: <strong className="text-stone-900">{activePaymentGatewayAdapter.displayName}</strong> —{' '}
                {activePaymentGatewayAdapter.getConfigurationSummary()}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGatewayGuide(false)}
              className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
              aria-label="Close gateway comparison"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-200 text-[11px] font-mono uppercase text-stone-500">
                  <th className="py-2.5 pr-4">Gateway</th>
                  <th className="py-2.5 pr-4">Category</th>
                  <th className="py-2.5 pr-4">Pakistan Onboarding</th>
                  <th className="py-2.5 pr-4">Currencies</th>
                  <th className="py-2.5 pr-4">Estimated Fees</th>
                  <th className="py-2.5 pr-4">IONOS PHP Fit</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {PAKISTAN_PAYMENT_GATEWAYS.map(gw => (
                  <tr key={gw.id} className="align-top">
                    <td className="py-3 pr-4 font-semibold text-stone-900 whitespace-nowrap">{gw.name}</td>
                    <td className="py-3 pr-4 text-stone-600 whitespace-nowrap">{gw.category}</td>
                    <td className="py-3 pr-4 text-stone-600 min-w-[200px]">{gw.pakistanOnboarding}</td>
                    <td className="py-3 pr-4 font-mono text-stone-700">{gw.currencies.join(', ')}</td>
                    <td className="py-3 pr-4 text-stone-600 min-w-[160px]">{gw.estimatedFees}</td>
                    <td className="py-3 pr-4 text-stone-600 min-w-[180px]">{gw.ionosPhpFit}</td>
                    <td className="py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${
                          gw.status === 'recommended'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : gw.status === 'viable'
                              ? 'bg-blue-50 text-blue-900 border-blue-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {gw.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {syncError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}

      {/* CREATE / EDIT PRODUCT FORM */}
      {isFormOpen && (
        <form
          onSubmit={handleSaveProduct}
          className="bg-white border border-stone-200 rounded-2xl p-6 space-y-8 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-blue-900 font-bold block">
                {editingProductId ? `Editing Product (${formState.id})` : `New Digital Product (${formState.id})`}
              </span>
              <h3 className="text-lg font-serif font-bold text-stone-900">
                {formState.title || 'Untitled Digital Product'}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewProduct(normalizeDigitalProductRecord(formState))}
                className="px-3.5 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-blue-900" />
                <span>Preview Storefront Card</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingProductId(null);
                  setFormError(null);
                }}
                className="px-3.5 py-2 rounded-lg border border-stone-200 text-stone-600 hover:text-stone-900 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || Boolean(uploadingFileLabel)}
                className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>{isSaving ? 'Saving...' : 'Save Digital Product'}</span>
              </button>
            </div>
          </div>

          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Section 1: Basic Information */}
          <div className="space-y-4">
            <h4 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold border-b border-stone-100 pb-2">
              1. Basic Information &amp; Visual Assets
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  Product Title *
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={formState.title}
                  onChange={e => handleTitleChange(e.target.value)}
                  placeholder="e.g., 2026 Pakistan Tech Career & Freelance Tax Checklist"
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  URL Slug * <span className="text-stone-500 font-normal">(/store/{formState.slug || 'slug'})</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={formState.slug}
                  onChange={e => handleSlugChange(e.target.value)}
                  placeholder="pakistan-tech-tax-checklist"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  Category *
                </label>
                <select
                  value={formState.category}
                  onChange={e => setFormState(prev => ({ ...prev, category: e.target.value }))}
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                >
                  {categoryOptions.map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  Product Format / Type *
                </label>
                <select
                  value={formState.productType}
                  onChange={e =>
                    setFormState(prev => ({ ...prev, productType: e.target.value as DigitalProductType }))
                  }
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                >
                  {DIGITAL_PRODUCT_TYPES.map(type => (
                    <option key={type} value={type}>
                      {DIGITAL_PRODUCT_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">
                Short Description * <span className="text-stone-500 font-normal">({formState.shortDescription.length}/500)</span>
              </label>
              <textarea
                rows={2}
                required
                maxLength={500}
                value={formState.shortDescription}
                onChange={e => setFormState(prev => ({ ...prev, shortDescription: e.target.value }))}
                placeholder="Concise summary displayed on /store cards and meta descriptions..."
                className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">
                Full Product Description &amp; Contents Breakdown
              </label>
              <textarea
                rows={5}
                maxLength={25000}
                value={formState.fullDescription || ''}
                onChange={e => setFormState(prev => ({ ...prev, fullDescription: e.target.value }))}
                placeholder="Explain what buyers or readers receive, methodology, compatibility (Excel/Word/PDF), and intended audience..."
                className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            {/* Cover Image + Upload + Media Library Picker */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-stone-800">
                  Cover Image URL (Public Preview Asset)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formState.coverImage || ''}
                    onChange={e => setFormState(prev => ({ ...prev, coverImage: e.target.value }))}
                    placeholder="/uploads/media/... or https://eirvan.com/images/..."
                    className="flex-1 px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                  />
                  <input
                    ref={coverImageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadCoverImage(file);
                      e.currentTarget.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={isUploadingCover}
                    onClick={() => coverImageInputRef.current?.click()}
                    className="px-3 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {isUploadingCover ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>Upload</span>
                  </button>
                  {mediaAssets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowMediaPicker(prev => !prev)}
                      className="px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Library</span>
                    </button>
                  )}
                </div>

                {showMediaPicker && mediaAssets.length > 0 && (
                  <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl grid grid-cols-4 gap-2 max-h-44 overflow-y-auto">
                    {mediaAssets
                      .filter(m => m.mediaType === 'image')
                      .slice(0, 16)
                      .map(m => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setFormState(prev => ({ ...prev, coverImage: m.url }));
                            setShowMediaPicker(false);
                          }}
                          className="aspect-video rounded overflow-hidden border border-stone-200 hover:border-blue-900 cursor-pointer"
                          title={m.name}
                        >
                          <img src={m.url} alt={m.alt || m.name} className="w-full h-full object-cover" />
                        </button>
                      ))}
                  </div>
                )}

                {formState.coverImage && (
                  <div className="w-40 aspect-16/10 rounded-lg overflow-hidden border border-stone-200 bg-stone-100">
                    <img
                      src={formState.coverImage}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Optional Preview Images & Key Highlights */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1">
                    Key Deliverables / Highlights ({(formState.highlights || []).length}/12)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={highlightInput}
                      onChange={e => setHighlightInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddHighlight();
                        }
                      }}
                      placeholder="e.g., Editable Excel model with live formulas"
                      className="flex-1 px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleAddHighlight}
                      className="px-3 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                  {(formState.highlights || []).length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {(formState.highlights || []).map((item, idx) => (
                        <li
                          key={`${item}-${idx}`}
                          className="flex items-center justify-between gap-2 text-xs bg-stone-50 px-2.5 py-1.5 rounded border border-stone-200"
                        >
                          <span className="truncate text-stone-800">{item}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setFormState(prev => ({
                                ...prev,
                                highlights: (prev.highlights || []).filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-stone-400 hover:text-rose-700 cursor-pointer"
                            aria-label="Remove highlight"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1">
                    Optional Preview Image URLs ({(formState.previewImages || []).length}/6)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={previewUrlInput}
                      onChange={e => setPreviewUrlInput(e.target.value)}
                      placeholder="https://eirvan.com/uploads/media/sample-page.webp"
                      className="flex-1 px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleAddPreviewUrl}
                      className="px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold cursor-pointer"
                    >
                      Add URL
                    </button>
                  </div>
                  {(formState.previewImages || []).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(formState.previewImages || []).map((url, idx) => (
                        <div
                          key={`${url}-${idx}`}
                          className="flex items-center gap-1.5 text-[11px] font-mono bg-stone-50 border border-stone-200 px-2 py-1 rounded"
                        >
                          <span className="truncate max-w-[160px]">{url}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setFormState(prev => ({
                                ...prev,
                                previewImages: (prev.previewImages || []).filter((_, i) => i !== idx),
                              }))
                            }
                            className="text-stone-400 hover:text-rose-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Pricing & Access */}
          <div className="space-y-4">
            <h4 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold border-b border-stone-100 pb-2">
              2. Pricing &amp; Access Control
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() =>
                  setFormState(prev => ({
                    ...prev,
                    accessType: 'free',
                    price: 0,
                    salePrice: null,
                  }))
                }
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  formState.accessType === 'free'
                    ? 'border-blue-900 bg-blue-50/60'
                    : 'border-stone-200 bg-white hover:bg-stone-50'
                }`}
              >
                <div className="text-sm font-bold text-stone-900">Free Resource (Immediate Public Download)</div>
                <p className="text-xs text-stone-600 mt-1">
                  Anyone visiting /store/{formState.slug || 'slug'} can download the deliverable directly via protected endpoint.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setFormState(prev => ({
                    ...prev,
                    accessType: 'paid',
                    price: prev.price > 0 ? prev.price : 19,
                  }))
                }
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  formState.accessType === 'paid'
                    ? 'border-blue-900 bg-blue-50/60'
                    : 'border-stone-200 bg-white hover:bg-stone-50'
                }`}
              >
                <div className="text-sm font-bold text-stone-900">Paid Digital Product (Order-Verified Download)</div>
                <p className="text-xs text-stone-600 mt-1">
                  Primary files stay locked until buyer has a verified paid order. Free Sample files remain downloadable for preview.
                </p>
              </button>
            </div>

            {formState.accessType === 'paid' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-stone-50 border border-stone-200">
                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1">Currency</label>
                  <select
                    value={formState.currency}
                    onChange={e =>
                      setFormState(prev => ({
                        ...prev,
                        currency: e.target.value as DigitalProductCurrency,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-stone-200 rounded-lg"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="PKR">PKR (Pakistani Rupee)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1">Regular Price *</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    required
                    value={formState.price || ''}
                    onChange={e =>
                      setFormState(prev => ({
                        ...prev,
                        price: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-stone-200 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-800 mb-1">
                    Optional Sale Price
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formState.salePrice ?? ''}
                    onChange={e => {
                      const raw = e.target.value.trim();
                      setFormState(prev => ({
                        ...prev,
                        salePrice: raw === '' ? null : Math.max(0, Number(raw) || 0),
                      }));
                    }}
                    placeholder="Leave empty for no discount"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-stone-200 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Protected Downloadable Files */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 pb-2">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold">
                  3. Protected Downloadable Files ({formState.files.length}/10)
                </h4>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Stored in protected server storage (/protected-products/). Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX (max 50 MB).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={primaryFileInputRef}
                  type="file"
                  accept={getDigitalProductAcceptAttribute()}
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadProductFile(f, { isPrimary: true, isSample: false });
                    e.currentTarget.value = '';
                  }}
                />
                <input
                  ref={extraFileInputRef}
                  type="file"
                  accept={getDigitalProductAcceptAttribute()}
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadProductFile(f, { isPrimary: false, isSample: false });
                    e.currentTarget.value = '';
                  }}
                />
                <input
                  ref={sampleFileInputRef}
                  type="file"
                  accept={getDigitalProductAcceptAttribute()}
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadProductFile(f, { isPrimary: false, isSample: true });
                    e.currentTarget.value = '';
                  }}
                />
                <input
                  ref={replaceFileInputRef}
                  type="file"
                  accept={getDigitalProductAcceptAttribute()}
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    const targetId = replaceTargetIdRef.current;
                    if (f && targetId) {
                      const existing = formState.files.find(item => item.id === targetId);
                      void handleUploadProductFile(f, {
                        isPrimary: Boolean(existing?.isPrimary),
                        isSample: Boolean(existing?.isSample),
                        replaceFileId: targetId,
                      });
                    }
                    replaceTargetIdRef.current = null;
                    e.currentTarget.value = '';
                  }}
                />

                <button
                  type="button"
                  disabled={Boolean(uploadingFileLabel)}
                  onClick={() => primaryFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Primary File</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(uploadingFileLabel)}
                  onClick={() => extraFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Additional File</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(uploadingFileLabel)}
                  onClick={() => sampleFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Upload Free Sample</span>
                </button>
              </div>
            </div>

            {uploadingFileLabel && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Validating signature and encrypting/storing "{uploadingFileLabel}"...</span>
              </div>
            )}

            {formState.files.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-stone-300 bg-stone-50 text-center text-xs text-stone-500">
                No protected files uploaded yet. Upload your main PDF/DOCX/XLSX/ZIP deliverable above.
              </div>
            ) : (
              <div className="space-y-2.5">
                {formState.files.map(file => {
                  const privMatch = privateFiles.find(pf => pf.id === file.id);
                  return (
                    <div
                      key={file.id}
                      className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText className="w-4 h-4 text-blue-900 shrink-0" />
                          <input
                            type="text"
                            value={file.label}
                            onChange={e => handleUpdateFileLabel(file.id, e.target.value)}
                            aria-label={`Display label for ${file.fileName}`}
                            className="px-2 py-1 text-xs font-semibold text-stone-900 bg-white border border-stone-200 rounded min-w-[200px]"
                          />
                          <span className="text-[11px] font-mono uppercase text-stone-600">
                            .{file.format} · {formatFileBytes(file.sizeBytes)}
                          </span>
                          {file.isPrimary && (
                            <span className="text-[11px] font-mono font-semibold text-emerald-800">
                              [Primary]
                            </span>
                          )}
                          {file.isSample && (
                            <span className="text-[11px] font-mono font-semibold text-blue-900">
                              [Free Sample]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-stone-500 truncate flex flex-wrap items-center gap-2">
                          <span>Stored filename: {file.fileName}</span>
                          {privMatch?.sha256 && (
                            <span title={`SHA-256: ${privMatch.sha256}`}>
                              · SHA-256: {privMatch.sha256.slice(0, 12)}…
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => handleTogglePrimaryFile(file.id)}
                          className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            file.isPrimary
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-semibold'
                              : 'bg-white border-stone-200 text-stone-600'
                          }`}
                        >
                          Primary
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSampleFile(file.id)}
                          className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            file.isSample
                              ? 'bg-blue-50 border-blue-200 text-blue-900 font-semibold'
                              : 'bg-white border-stone-200 text-stone-600'
                          }`}
                        >
                          Sample
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void triggerProtectedProductDownload({
                              productId: formState.id,
                              fileId: file.id,
                              fileName: file.fileName,
                              isSample: file.isSample,
                            }).catch(err =>
                              setFormError(err instanceof Error ? err.message : 'Test download failed.')
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Test</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            replaceTargetIdRef.current = file.id;
                            replaceFileInputRef.current?.click();
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Replace</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveProductFile(file.id)}
                          className="p-1.5 rounded-lg text-stone-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Delete file from protected directory"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 4: Publishing, SEO & Private Admin Notes */}
          <div className="space-y-4">
            <h4 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold border-b border-stone-100 pb-2">
              4. Publishing, Search Metadata &amp; Internal Notes
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  Publication Status
                </label>
                <select
                  value={formState.status}
                  onChange={e =>
                    setFormState(prev => ({
                      ...prev,
                      status: e.target.value as DigitalProductStatus,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <option value="draft">Draft (Hidden from Public)</option>
                  <option value="published">Published (Live on /store)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  Publish Date &amp; Time
                </label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(formState.publishedAt)}
                  onChange={e =>
                    setFormState(prev => ({
                      ...prev,
                      publishedAt: fromDatetimeLocalValue(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isFeatured}
                    onChange={e =>
                      setFormState(prev => ({ ...prev, isFeatured: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-stone-300 text-blue-900"
                  />
                  <span>Feature on Storefront Top Banner</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  SEO Meta Title (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={formState.metaTitle || ''}
                  onChange={e => setFormState(prev => ({ ...prev, metaTitle: e.target.value }))}
                  placeholder={formState.title || 'Defaults to Product Title | EIRVAN Store'}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-800 mb-1">
                  Canonical URL
                </label>
                <input
                  type="text"
                  readOnly
                  value={`https://eirvan.com/store/${formState.slug || 'slug'}`}
                  className="w-full px-3 py-2 text-xs font-mono bg-stone-100 text-stone-600 border border-stone-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">
                SEO Meta Description (optional)
              </label>
              <textarea
                rows={2}
                maxLength={320}
                value={formState.metaDescription || ''}
                onChange={e =>
                  setFormState(prev => ({ ...prev, metaDescription: e.target.value }))
                }
                placeholder={formState.shortDescription || 'Defaults to Short Description...'}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>

            {/* SERP Snippet Preview */}
            <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
              <span className="text-[10px] font-mono uppercase text-stone-500 block">
                Google SERP Preview
              </span>
              <div className="text-xs text-emerald-800 font-mono">
                https://eirvan.com/store/{formState.slug || 'product-slug'}
              </div>
              <div className="text-base font-medium text-blue-900">
                {(formState.metaTitle || formState.title || 'Digital Product Title')} | EIRVAN Store
              </div>
              <p className="text-xs text-stone-600 line-clamp-2">
                {formState.metaDescription ||
                  formState.shortDescription ||
                  'Add a concise summary describing this downloadable guide, template, or resource pack.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-800 mb-1">
                Private Admin Notes <span className="text-stone-500 font-normal">(Stored only in admin-protected Firestore record)</span>
              </label>
              <textarea
                rows={2}
                maxLength={2000}
                value={adminNotes}
                onChange={e => setAdminNotes(e.target.value)}
                placeholder="Internal licensing reminders, source version notes, or payout notes..."
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
          </div>
        </form>
      )}

      {/* SUBVIEW: PRODUCT CATALOG LIST */}
      {activeSubView === 'catalog' && (
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
          {/* Toolbar */}
          <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 bg-stone-50">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search products by title, slug, type..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="px-3 py-2 bg-white border border-stone-200 rounded-lg"
              >
                <option value="all">All Categories</option>
                {categoryOptions.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by publication status"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as 'all' | DigitalProductStatus)}
                className="px-3 py-2 bg-white border border-stone-200 rounded-lg"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Drafts</option>
              </select>

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={e => setSortBy(e.target.value as 'newest' | 'downloads' | 'title' | 'price')}
                className="px-3 py-2 bg-white border border-stone-200 rounded-lg"
              >
                <option value="newest">Sort: Recently Updated</option>
                <option value="downloads">Sort: Most Downloaded</option>
                <option value="price">Sort: Highest Price</option>
                <option value="title">Sort: Title A–Z</option>
              </select>
            </div>
          </div>

          {isLoading ? (
            <div className="p-12 text-center text-xs font-mono text-stone-500">
              Loading digital products catalog...
            </div>
          ) : paginatedProducts.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Package className="w-8 h-8 text-stone-300 mx-auto" />
              <h3 className="text-base font-serif font-bold text-stone-900">
                {products.length === 0 ? 'No Digital Products Uploaded Yet' : 'No Matching Products Found'}
              </h3>
              <p className="text-xs text-stone-600 max-w-md mx-auto">
                {products.length === 0
                  ? 'Create your first downloadable guide, workbook, template, or resource pack using protected server delivery.'
                  : 'Adjust your search or category/status filters to locate products.'}
              </p>
              {products.length === 0 && (
                <button
                  type="button"
                  onClick={startCreateProduct}
                  className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer"
                >
                  Create First Product
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {paginatedProducts.map(product => {
                const effectivePrice = getEffectiveProductPrice(product);
                const primaryFile =
                  product.files.find(f => f.isPrimary && !f.isSample) || product.files[0];

                return (
                  <div
                    key={product.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-stone-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-4 min-w-0 flex-1">
                      <div className="w-20 h-14 rounded-lg border border-stone-200 bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center">
                        {product.coverImage ? (
                          <img
                            src={product.coverImage}
                            alt={product.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileText className="w-5 h-5 text-stone-400" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold uppercase border ${
                              product.status === 'published'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-stone-100 text-stone-600 border-stone-200'
                            }`}
                          >
                            {product.status}
                          </span>
                          <span className="text-blue-900 font-semibold uppercase">
                            {DIGITAL_PRODUCT_TYPE_LABELS[product.productType] || product.productType}
                          </span>
                          <span className="text-stone-300">·</span>
                          <span className="text-stone-600">{product.category}</span>
                          {product.isFeatured && (
                            <>
                              <span className="text-stone-300">·</span>
                              <span className="text-amber-700 font-semibold">Featured</span>
                            </>
                          )}
                        </div>

                        <h3 className="font-serif font-bold text-base text-stone-900 truncate">
                          {product.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 font-mono">
                          <span>/store/{product.slug}</span>
                          <span>·</span>
                          <span>
                            {product.files.length} file{product.files.length === 1 ? '' : 's'}
                            {primaryFile ? ` (${primaryFile.format.toUpperCase()}, ${formatFileBytes(primaryFile.sizeBytes)})` : ''}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">{product.downloadCount} downloads</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0">
                      <div className="text-left lg:text-right mr-2">
                        <div className="font-serif font-bold text-sm text-stone-900">
                          {product.accessType === 'free'
                            ? 'Free'
                            : formatProductPrice(effectivePrice, product.currency)}
                        </div>
                        {product.accessType === 'paid' &&
                          typeof product.salePrice === 'number' &&
                          product.salePrice < product.price && (
                            <div className="text-[11px] font-mono text-stone-400 line-through">
                              {formatProductPrice(product.price, product.currency)}
                            </div>
                          )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyProductId === product.id}
                          onClick={() => void handleToggleFeatured(product)}
                          title={product.isFeatured ? 'Remove featured flag' : 'Mark as featured'}
                          className={`p-2 rounded-lg border cursor-pointer ${
                            product.isFeatured
                              ? 'bg-amber-50 border-amber-200 text-amber-700'
                              : 'bg-white border-stone-200 text-stone-400 hover:text-stone-700'
                          }`}
                        >
                          <Star className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={busyProductId === product.id}
                          onClick={() => void handleTogglePublish(product)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                            product.status === 'published'
                              ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                              : 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                          }`}
                        >
                          {product.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPreviewProduct(product)}
                          title="Preview product"
                          className="p-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => void startEditProduct(product)}
                          title="Edit product"
                          className="p-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        {confirmDeleteId === product.id ? (
                          <div className="flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                            <button
                              type="button"
                              disabled={deletingId === product.id}
                              onClick={() => void handleConfirmDelete(product)}
                              className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                            >
                              {deletingId === product.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <span className="text-stone-300">|</span>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[11px] text-stone-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(product.id)}
                            title="Delete product"
                            className="p-2 rounded-lg border border-stone-200 bg-white hover:bg-rose-50 text-stone-500 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="p-4 border-t border-stone-200 flex items-center justify-between text-xs bg-stone-50">
              <span className="text-stone-600 font-mono">
                Page {safePage} of {totalPages} ({filteredProducts.length} items)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-stone-200 bg-white disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW: CUSTOMER ORDERS LEDGER */}
      {activeSubView === 'orders' && (
        <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50">
            <div>
              <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-blue-900" />
                <span>Customer Digital Product Orders</span>
              </h3>
              <p className="text-xs text-stone-600 mt-0.5">
                Orders unlock protected downloads only when status is verified as &quot;paid&quot;.
              </p>
            </div>
            <span className="text-xs font-mono text-stone-500">
              Admin: {currentAdminEmail || 'Verified Admin'}
            </span>
          </div>

          {orders.length === 0 ? (
            <div className="p-12 text-center text-xs text-stone-500">
              No customer orders have been created yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-[11px] font-mono uppercase text-stone-500 bg-stone-50">
                    <th className="py-3 px-4">Order ID</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Gateway</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Admin Update</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {orders.map(order => (
                    <tr key={order.id}>
                      <td className="py-3 px-4 font-mono text-stone-800">{order.id}</td>
                      <td className="py-3 px-4 font-semibold text-stone-900">{order.productTitle}</td>
                      <td className="py-3 px-4 text-stone-600">{order.customerEmail}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-stone-900">
                        {formatProductPrice(order.amount, order.currency)}
                      </td>
                      <td className="py-3 px-4 font-mono text-stone-600">
                        <div>{order.gatewayProvider}</div>
                        {order.gatewayReference && (
                          <div className="text-[10px] text-stone-500 mt-0.5">
                            Ref: {order.gatewayReference}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${
                            order.status === 'paid'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : order.status === 'pending'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-stone-100 text-stone-600 border-stone-200'
                          }`}
                        >
                          {order.status}
                        </span>
                        {order.manualApproval && (
                          <div className="text-[10px] text-stone-500 mt-1">
                            Manual approval{order.approvedByEmail ? ` · ${order.approvedByEmail}` : ''}
                            {order.approvedAt ? ` · ${new Date(order.approvedAt).toLocaleDateString()}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Update order status for ${order.id}`}
                          disabled={updatingOrderId === order.id}
                          value={order.status}
                          onChange={e =>
                            void handleUpdateOrderStatus(order, e.target.value as DigitalProductOrderStatus)
                          }
                          className="px-2 py-1 text-xs bg-white border border-stone-200 rounded"
                        >
                          <option value="pending">pending</option>
                          <option value="paid">paid</option>
                          <option value="failed">failed</option>
                          <option value="cancelled">cancelled</option>
                          <option value="refunded">refunded</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MANUAL ORDER APPROVAL CONFIRMATION MODAL */}
      {pendingApprovalOrder && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Manual Order Approval"
        >
          <form
            onSubmit={handleConfirmManualOrderApproval}
            className="bg-white border border-stone-200 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-stone-50">
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-900 font-bold">
                <ShieldCheck className="w-4 h-4 text-amber-700" />
                <span>Manual Order Approval Safeguard</span>
              </div>
              <button
                type="button"
                disabled={updatingOrderId === pendingApprovalOrder.id}
                onClick={() => setPendingApprovalOrder(null)}
                className="p-1 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
                aria-label="Cancel manual approval"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold block">
                    Administrative Manual Approval — NOT Verified Gateway Settlement
                  </span>
                  <span>
                    Marking this order &quot;paid&quot; unlocks protected downloads immediately without an
                    automated payment gateway webhook. Your admin identity and timestamp will be logged on
                    this order.
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2">
                <div className="flex justify-between gap-3">
                  <span className="text-stone-500">Product</span>
                  <span className="font-semibold text-stone-900 text-right">
                    {pendingApprovalOrder.productTitle}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-stone-500">Customer</span>
                  <span className="font-medium text-stone-800 text-right">
                    {pendingApprovalOrder.customerEmail}
                    {pendingApprovalOrder.customerName ? ` (${pendingApprovalOrder.customerName})` : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-stone-500">Order ID</span>
                  <span className="font-mono text-stone-800 text-right">{pendingApprovalOrder.id}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-stone-500">Order Amount</span>
                  <span className="font-mono font-bold text-stone-900 text-right">
                    {formatProductPrice(pendingApprovalOrder.amount, pendingApprovalOrder.currency)} (
                    {pendingApprovalOrder.currency})
                  </span>
                </div>
              </div>

              {pendingApprovalValidation && !pendingApprovalValidation.valid ? (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 font-medium">
                  Approval Blocked: {pendingApprovalValidation.reason}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    Verified against catalog price (
                    {formatProductPrice(
                      pendingApprovalValidation?.expectedAmount || 0,
                      pendingApprovalOrder.currency
                    )}
                    ).
                  </span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Transfer / Verification Reference (optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={approvalReferenceInput}
                  onChange={e => setApprovalReferenceInput(e.target.value)}
                  placeholder="e.g., Raast TID / Bank Slip # / Invoice Ref"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Admin Approval Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={approvalNoteInput}
                  onChange={e => setApprovalNoteInput(e.target.value)}
                  placeholder="Optional audit note recorded on order"
                  className="w-full px-3 py-2 rounded-lg border border-stone-200 text-xs"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-stone-200 bg-stone-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approvalAckChecked}
                  onChange={e => setApprovalAckChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-stone-700 leading-relaxed">
                  I confirm that payment has been independently verified off-platform and understand this is a
                  manual administrative approval, not a verified gateway webhook settlement.
                </span>
              </label>
            </div>

            <div className="px-6 py-4 bg-stone-50 border-t border-stone-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={updatingOrderId === pendingApprovalOrder.id}
                onClick={() => setPendingApprovalOrder(null)}
                className="px-4 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !pendingApprovalValidation?.valid ||
                  !approvalAckChecked ||
                  updatingOrderId === pendingApprovalOrder.id
                }
                className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {updatingOrderId === pendingApprovalOrder.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>Approve Order as Paid</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INLINE PRODUCT PREVIEW MODAL (BEFORE OR AFTER PUBLISHING) */}
      {previewProduct && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Digital Product Storefront Preview"
        >
          <div className="bg-[#FAF9F6] border border-stone-200 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b border-stone-200 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono text-stone-600">
                <Globe className="w-4 h-4 text-blue-900" />
                <span>Preview: https://eirvan.com/store/{previewProduct.slug || 'slug'}</span>
                <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 uppercase font-semibold">
                  {previewProduct.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 font-medium">
                  <span className="text-blue-900 font-semibold uppercase tracking-wider">
                    {DIGITAL_PRODUCT_TYPE_LABELS[previewProduct.productType]}
                  </span>
                  <span className="text-stone-300">·</span>
                  <span>{previewProduct.category}</span>
                  <span className="text-stone-300">·</span>
                  <span className="font-mono">
                    {previewProduct.accessType === 'free'
                      ? 'Free Download'
                      : formatProductPrice(getEffectiveProductPrice(previewProduct), previewProduct.currency)}
                  </span>
                </div>

                <h3 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
                  {previewProduct.title || 'Untitled Digital Product'}
                </h3>

                <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                  {previewProduct.shortDescription}
                </p>

                {previewProduct.coverImage && (
                  <div className="aspect-16/9 rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
                    <img
                      src={previewProduct.coverImage}
                      alt={previewProduct.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                {previewProduct.fullDescription && (
                  <div className="text-sm text-stone-700 whitespace-pre-line leading-relaxed pt-2 border-t border-stone-100">
                    {previewProduct.fullDescription}
                  </div>
                )}

                {(previewProduct.highlights || []).length > 0 && (
                  <div className="pt-3 border-t border-stone-100 space-y-2">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold">
                      Included Highlights
                    </h4>
                    <ul className="space-y-1.5 text-sm text-stone-700">
                      {(previewProduct.highlights || []).map((h, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-3 border-t border-stone-100 space-y-2">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold">
                    Deliverable Files ({previewProduct.files.length})
                  </h4>
                  {previewProduct.files.length === 0 ? (
                    <p className="text-xs text-stone-500">No files attached yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {previewProduct.files.map(f => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <Lock className="w-3.5 h-3.5 text-stone-500" />
                            <span className="font-semibold text-stone-900">{f.label}</span>
                            {f.isSample && (
                              <span className="text-[11px] font-mono text-blue-900">[Sample]</span>
                            )}
                          </div>
                          <span className="font-mono text-stone-500">
                            {f.format.toUpperCase()} · {formatFileBytes(f.sizeBytes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {previewProduct.status === 'published' && (
                  <div className="pt-2 flex justify-end">
                    <a
                      href={`/store/${previewProduct.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1"
                    >
                      <span>Open Live /store/{previewProduct.slug}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
