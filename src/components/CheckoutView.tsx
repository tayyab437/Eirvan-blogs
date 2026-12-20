import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Download,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
} from 'lucide-react';
import type { CheckoutStep, DigitalProduct, DigitalProductOrder } from '../types/products';
import { DIGITAL_PRODUCT_TYPE_LABELS } from '../types/products';
import { formatProductPrice, getEffectiveProductPrice } from '../data/products';
import {
  PAKISTAN_PAYMENT_GATEWAYS,
  activePaymentGatewayAdapter,
  triggerProtectedProductDownload,
} from '../services/payment-gateway';
import { FirebaseAdminService } from '../services/firebase-admin';
import { Link, navigate } from '../utils/router';

interface CheckoutViewProps {
  initialStep: CheckoutStep;
  products: DigitalProduct[];
  selectedProductSlug?: string;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  initialStep,
  products,
  selectedProductSlug,
}) => {
  const [selectedSlug, setSelectedSlug] = useState<string>(
    selectedProductSlug || products[0]?.slug || ''
  );

  useEffect(() => {
    if (selectedProductSlug) {
      setSelectedSlug(selectedProductSlug);
    } else if (!selectedSlug && products[0]?.slug) {
      setSelectedSlug(products[0].slug);
    }
  }, [selectedProductSlug, products, selectedSlug]);

  const selectedProduct = useMemo(() => {
    return (
      products.find(p => p.slug === selectedSlug || p.id === selectedSlug) || products[0] || null
    );
  }, [products, selectedSlug]);

  const [buyerUser, setBuyerUser] = useState<{
    uid: string;
    email: string;
    displayName: string;
    emailVerified: boolean;
  } | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [customerOrders, setCustomerOrders] = useState<DigitalProductOrder[]>([]);
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<DigitalProductOrder | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Subscribe to Firebase buyer session & customer orders
  useEffect(() => {
    let active = true;
    let unsubAuth: (() => void) | null = null;
    let unsubOrders: (() => void) | null = null;

    Promise.all([
      import('../services/firebase-config'),
      import('firebase/auth'),
      import('../services/firebase-sync'),
    ])
      .then(async ([{ getReaderFirebaseAuth }, { onAuthStateChanged }, { FirebaseSyncService }]) => {
        if (!active) return;
        const { auth } = await getReaderFirebaseAuth();
        if (!active) return;
        unsubAuth = onAuthStateChanged(auth, user => {
          if (unsubOrders) {
            unsubOrders();
            unsubOrders = null;
          }
          if (!active) return;
          setIsAuthReady(true);
          if (!user || !user.email) {
            setBuyerUser(null);
            setCustomerOrders([]);
            return;
          }
          setBuyerUser({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || user.email.split('@')[0] || 'Reader',
            emailVerified: Boolean(user.emailVerified),
          });
          void FirebaseSyncService.subscribeCustomerOrders(user.uid, list => {
            if (active) setCustomerOrders(list);
          }).then(fn => {
            if (active) unsubOrders = fn;
            else fn();
          });
        });
      })
      .catch(() => {
        if (active) setIsAuthReady(true);
      });

    return () => {
      active = false;
      if (unsubAuth) unsubAuth();
      if (unsubOrders) unsubOrders();
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setStatusError(null);
    try {
      const [{ getReaderFirebaseAuth }, { signInWithPopup }] = await Promise.all([
        import('../services/firebase-config'),
        import('firebase/auth'),
      ]);
      const { auth, googleProvider } = await getReaderFirebaseAuth();
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to sign in with Google right now.'
      );
    }
  };

  const handleSignOut = async () => {
    try {
      const [{ getReaderFirebaseAuth }, { signOut }] = await Promise.all([
        import('../services/firebase-config'),
        import('firebase/auth'),
      ]);
      const { auth } = await getReaderFirebaseAuth();
      await signOut(auth);
    } catch {}
  };

  const handleCreatePendingOrder = async () => {
    if (!selectedProduct) return;
    setStatusError(null);
    setStatusSuccess(null);

    if (!buyerUser || !buyerUser.emailVerified) {
      setStatusError('Please sign in with a verified Google account first so your order links safely.');
      return;
    }

    setIsCreatingOrder(true);
    try {
      const order = await FirebaseAdminService.createPendingDigitalProductOrder({
        product: selectedProduct,
        gatewayProvider: activePaymentGatewayAdapter.id,
        customerName: buyerUser.displayName,
      });

      const session = await activePaymentGatewayAdapter.createCheckoutSession({
        orderId: order.id,
        product: selectedProduct,
        customerUid: buyerUser.uid,
        customerEmail: buyerUser.email,
        customerName: buyerUser.displayName,
        returnUrl: `${window.location.origin}/checkout/confirmation?product=${selectedProduct.slug}`,
      });

      setCreatedOrder(order);

      if (session.supported && session.checkoutUrl) {
        window.location.assign(session.checkoutUrl);
        return;
      }

      setStatusSuccess(
        session.unavailableReason ||
          `Pending order reference ${order.id} created. Payment gateway processing is currently pending activation.`
      );
      navigate(`/checkout/confirmation?product=${selectedProduct.slug}`, { replace: true });
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to register checkout order.');
    } finally {
      setIsCreatingOrder(false);
    }
  };

  const handleDownloadPaidOrder = async (order: DigitalProductOrder) => {
    const product = products.find(p => p.id === order.productId);
    const primary =
      product?.files.find(f => f.isPrimary && !f.isSample) || product?.files[0];
    setDownloadingKey(order.id);
    setStatusError(null);
    try {
      const res = await triggerProtectedProductDownload({
        productId: order.productId,
        slug: order.productSlug,
        fileId: primary?.id,
        fileName: primary?.fileName,
        orderId: order.id,
      });
      setStatusSuccess(`Download started: ${res.fileName}`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Download verification failed.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleFreeProductDownload = async (product: DigitalProduct) => {
    const primary = product.files.find(f => f.isPrimary && !f.isSample) || product.files[0];
    if (!primary) return;
    setDownloadingKey(product.id);
    setStatusError(null);
    try {
      const res = await triggerProtectedProductDownload({
        productId: product.id,
        slug: product.slug,
        fileId: primary.id,
        fileName: primary.fileName,
      });
      setStatusSuccess(`Download started: ${res.fileName}`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Free download failed.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const existingPaidOrder = selectedProduct
    ? customerOrders.find(o => o.productId === selectedProduct.id && o.status === 'paid') || null
    : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <header className="border-b border-stone-200 pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-widest text-stone-500">
            EIRVAN Digital Store · Checkout &amp; Order Portal
          </div>
          <h1 className="text-3xl font-serif font-bold text-stone-900 mt-1">
            {initialStep === 'confirmation' ? 'Orders & Verified Downloads' : 'Digital Edition Checkout'}
          </h1>
        </div>
        <Link
          href="/store"
          className="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Store</span>
        </Link>
      </header>

      {statusError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {statusSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusSuccess}</span>
        </div>
      )}

      {/* Buyer Identity Bar */}
      <section
        aria-label="Customer Account Verification"
        className="bg-white border border-stone-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500 font-semibold flex items-center gap-1.5">
            <UserCheck className="w-4 h-4 text-blue-900" />
            <span>Customer Account &amp; Order Ownership</span>
          </div>
          {!isAuthReady ? (
            <p className="text-xs text-stone-500">Checking account session...</p>
          ) : buyerUser ? (
            <p className="text-sm text-stone-800">
              Signed in as <strong>{buyerUser.displayName}</strong> ({buyerUser.email})
            </p>
          ) : (
            <p className="text-xs text-stone-600">
              Sign in with Google to link your digital product order and unlock paid deliverables cleanly.
            </p>
          )}
        </div>

        {buyerUser ? (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="px-3.5 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            className="px-4 py-2.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Continue with Google</span>
          </button>
        )}
      </section>

      {/* Product Checkout Box */}
      {selectedProduct && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-2 border-b border-stone-100 pb-4">
              <div className="text-[11px] font-mono uppercase text-blue-900 font-semibold">
                {DIGITAL_PRODUCT_TYPE_LABELS[selectedProduct.productType]} · {selectedProduct.category}
              </div>
              <h2 className="text-2xl font-serif font-bold text-stone-900">
                {selectedProduct.title}
              </h2>
              <p className="text-xs sm:text-sm text-stone-600">{selectedProduct.shortDescription}</p>
            </div>

            {products.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Switch Selected Digital Product
                </label>
                <select
                  value={selectedProduct.slug}
                  onChange={e => {
                    setSelectedSlug(e.target.value);
                    navigate(`/checkout/payment?product=${e.target.value}`, { replace: true });
                  }}
                  className="w-full px-3.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                >
                  {products.map(p => (
                    <option key={p.id} value={p.slug}>
                      {p.title} — {p.accessType === 'free' ? 'Free' : formatProductPrice(getEffectiveProductPrice(p), p.currency)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedProduct.accessType === 'free' ? (
              <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                <div className="text-sm font-serif font-bold text-stone-900">
                  Open Access Free Resource
                </div>
                <p className="text-xs text-stone-700">
                  No checkout payment is required for this resource. Download the protected package directly below.
                </p>
                <button
                  type="button"
                  disabled={downloadingKey === selectedProduct.id}
                  onClick={() => void handleFreeProductDownload(selectedProduct)}
                  className="px-5 py-2.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  {downloadingKey === selectedProduct.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>Download Free Deliverable</span>
                </button>
              </div>
            ) : existingPaidOrder ? (
              <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                <div className="text-sm font-serif font-bold text-stone-900">
                  Verified Purchase Confirmed ({existingPaidOrder.id})
                </div>
                <p className="text-xs text-stone-700">
                  Your account owns this digital edition. You can download your protected files anytime.
                </p>
                <button
                  type="button"
                  disabled={downloadingKey === existingPaidOrder.id}
                  onClick={() => void handleDownloadPaidOrder(existingPaidOrder)}
                  className="px-5 py-2.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Purchased Files</span>
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Honest Gateway Pending Architecture Card (Never simulates fake card fields or fake payment) */}
                <div className="p-5 rounded-xl bg-[#FAF9F6] border border-stone-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase font-bold text-blue-900">
                    <CreditCard className="w-4 h-4" />
                    <span>{activePaymentGatewayAdapter.displayName}</span>
                  </div>
                  <p className="text-xs text-stone-700 leading-relaxed">
                    {activePaymentGatewayAdapter.getConfigurationSummary()}
                  </p>
                  <div className="text-[11px] text-stone-600 space-y-1 pt-2 border-t border-stone-200">
                    <div className="font-semibold text-stone-800">Supported Gateway Adapters Prepared:</div>
                    <div>
                      {PAKISTAN_PAYMENT_GATEWAYS.filter(g => g.status !== 'deprecated')
                        .map(g => `${g.name} (${g.currencies.join('/')})`)
                        .join(' · ')}
                    </div>
                  </div>
                </div>

                {createdOrder && (
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1 font-mono">
                    <div className="text-stone-900 font-bold">Order Registered: {createdOrder.id}</div>
                    <div className="text-stone-600">
                      Status: <span className="uppercase font-semibold">{createdOrder.status}</span> ·{' '}
                      Amount: {formatProductPrice(createdOrder.amount, createdOrder.currency)}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Link
                    href={`/store/${selectedProduct.slug}`}
                    className="text-xs font-semibold text-stone-600 hover:text-stone-900 inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Product Details</span>
                  </Link>

                  <button
                    type="button"
                    disabled={isCreatingOrder || !buyerUser}
                    onClick={() => void handleCreatePendingOrder()}
                    className="px-5 py-3 rounded-xl bg-stone-900 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    {isCreatingOrder ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                    <span>
                      {buyerUser
                        ? 'Register Order Reference (Gateway Pending)'
                        : 'Sign In Above to Continue'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Order Summary Sidebar */}
          <aside className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-serif font-bold text-stone-900 border-b border-stone-100 pb-3">
              Order Summary
            </h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-2 text-stone-700">
                <span>Item</span>
                <span className="font-semibold text-stone-900 text-right">{selectedProduct.title}</span>
              </div>
              <div className="flex justify-between gap-2 text-stone-700">
                <span>Files Attached</span>
                <span className="font-mono">{selectedProduct.files.length}</span>
              </div>
              <div className="flex justify-between items-baseline pt-3 border-t border-stone-200 text-base font-serif font-bold text-stone-900">
                <span>Total</span>
                <span className="font-mono text-blue-900">
                  {selectedProduct.accessType === 'free'
                    ? 'Free'
                    : formatProductPrice(getEffectiveProductPrice(selectedProduct), selectedProduct.currency)}
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-600 flex items-start gap-2">
              <Lock className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
              <span>
                No card numbers or CVC codes are stored on EIRVAN servers. Paid checkout redirects through verified merchant processors once enabled.
              </span>
            </div>
          </aside>
        </div>
      )}

      {/* Customer Purchase History & Order Status Table */}
      <section
        aria-label="Purchase History"
        className="bg-white border border-stone-200 rounded-2xl overflow-hidden"
      >
        <div className="p-5 border-b border-stone-200 flex items-center justify-between bg-stone-50">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-blue-900" />
            <h2 className="font-serif font-bold text-base text-stone-900">
              Your Purchase History ({customerOrders.length})
            </h2>
          </div>
          <span className="text-[11px] font-mono text-stone-500">
            Real-time verified Firestore order ledger
          </span>
        </div>

        {!buyerUser ? (
          <div className="p-8 text-center text-xs text-stone-600">
            Sign in with Google above to view your past orders and download verified digital purchases.
          </div>
        ) : customerOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            No orders found for {buyerUser.email}.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {customerOrders.map(order => (
              <div
                key={order.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="font-serif font-bold text-sm text-stone-900">
                    {order.productTitle}
                  </div>
                  <div className="font-mono text-[11px] text-stone-500">
                    Order {order.id} · {formatProductPrice(order.amount, order.currency)} ·{' '}
                    <span className="uppercase font-semibold">{order.status}</span> ·{' '}
                    {order.createdAt ? order.createdAt.split('T')[0] : ''}
                  </div>
                </div>

                {order.status === 'paid' ? (
                  <button
                    type="button"
                    disabled={downloadingKey === order.id}
                    onClick={() => void handleDownloadPaidOrder(order)}
                    className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {downloadingKey === order.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>Download Deliverable</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-stone-500">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Awaiting verified gateway settlement</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
