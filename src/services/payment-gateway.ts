import { getFirebaseAuth, getReaderFirebaseAuth } from './firebase-config';
import type {
  CheckoutSessionResult,
  DigitalProduct,
  DigitalProductCurrency,
  PakistanPaymentGatewayInfo,
  PaymentGatewayAdapter,
} from '../types/products';

/**
 * Verified Pakistan & International Payment Gateway Architecture Reference
 * Used in Admin Studio & Checkout Gateway Readiness panels.
 */
export const PAKISTAN_PAYMENT_GATEWAYS: ReadonlyArray<PakistanPaymentGatewayInfo> = [
  {
    id: 'safepay',
    name: 'Safepay',
    category: 'Local Pakistan (PKR)',
    pakistanOnboarding: 'PK business/sole-prop + CNIC + NTN/SECP + local PKR bank IBAN',
    settlementPath: 'Direct T+1 / T+2 settlement to Pakistani IBAN',
    currencies: ['PKR', 'USD'],
    estimatedFees: '~2.9% + PKR 30 (domestic/intl cards)',
    ionosPhpFit: 'Clean REST checkout sessions + HMAC webhook verification in PHP 8',
    status: 'recommended',
    notes: 'Best direct Pakistani PKR gateway for Visa/Mastercard/PayPak cards and local wallets with clean REST APIs.',
  },
  {
    id: 'payfast',
    name: 'PayFast Pakistan (Pay2M)',
    category: 'Local Pakistan (PKR)',
    pakistanOnboarding: 'SBP-licensed PSO/PSP onboarding with CNIC/NTN & bank account',
    settlementPath: 'Local PKR bank settlement across banks, Raast, Easypaisa & JazzCash',
    currencies: ['PKR'],
    estimatedFees: 'Raast ~0.95%–1.5% · Wallets ~1.5%–2.2% · Cards ~2.5%–3.0%',
    ionosPhpFit: 'Tokenized REST session + server-to-server ITN webhook in PHP',
    status: 'recommended',
    notes: 'Strong multi-rail PKR checkout supporting Raast bank transfers, mobile wallets, and local/international cards.',
  },
  {
    id: 'jazzcash',
    name: 'JazzCash Business',
    category: 'Local Pakistan (PKR)',
    pakistanOnboarding: 'Pakistani merchant KYC + JazzCash corporate/merchant wallet',
    settlementPath: 'JazzCash business wallet -> local bank IBAN',
    currencies: ['PKR'],
    estimatedFees: '~1.5%–2.5% wallet · ~2.8%+ cards',
    ionosPhpFit: 'Signed HMAC hash HTTP POST redirect + callback IPN in PHP',
    status: 'viable',
    notes: 'Useful wallet add-on for domestic mobile buyers, best paired alongside Safepay or PayFast for cards.',
  },
  {
    id: 'polar',
    name: 'Polar (polar.sh)',
    category: 'Global MoR (USD / Int\'l)',
    pakistanOnboarding: 'Pakistan supported for payouts via Stripe Connect Express + CNIC/passport',
    settlementPath: 'Merchant of Record global VAT/sales-tax handling; payouts to PKR bank',
    currencies: ['USD'],
    estimatedFees: '4%–5% + $0.50 + ~1.5% international payout conversion',
    ionosPhpFit: 'Checkout link REST API + standard webhook signature check in PHP',
    status: 'recommended',
    notes: 'Clean developer-focused Merchant of Record option for global USD digital product buyers when selling outside Pakistan.',
  },
  {
    id: 'paddle',
    name: 'Paddle Billing',
    category: 'Global MoR (USD / Int\'l)',
    pakistanOnboarding: 'Supported for Pakistan digital sellers (domain & policy review required)',
    settlementPath: 'Wire transfer or Payoneer ($100 minimum payout threshold)',
    currencies: ['USD'],
    estimatedFees: '5% + $0.50 per transaction (MoR)',
    ionosPhpFit: 'Paddle.js overlay + webhook verification endpoint in PHP',
    status: 'viable',
    notes: 'Handles global VAT/GST automatically for SaaS/digital toolkits; stricter editorial/storefront review.',
  },
  {
    id: 'lemonsqueezy',
    name: 'Lemon Squeezy',
    category: 'Deprecated / Closed',
    pakistanOnboarding: 'New store sign-ups discontinued; existing stores closing March 31, 2027',
    settlementPath: 'Deprecated (Stripe acquiring migration)',
    currencies: ['USD'],
    estimatedFees: 'Deprecated',
    ionosPhpFit: 'Do not integrate for new builds',
    status: 'deprecated',
    notes: 'Excluded from new integrations because new store onboarding has been discontinued.',
  },
];

/**
 * Runtime gateway adapter when live merchant keys/webhooks are not yet provisioned.
 * Intentionally refuses to collect raw card fields or simulate fake paid checkouts.
 */
class PendingPaymentGatewayAdapter implements PaymentGatewayAdapter {
  readonly id = 'gateway-pending';
  readonly displayName = 'Gateway Integration Pending (Safepay / PayFast / Polar)';
  readonly supportedCurrencies: DigitalProductCurrency[] = ['USD', 'PKR'];

  isConfigured(): boolean {
    return false;
  }

  getConfigurationSummary(): string {
    return 'No live payment gateway merchant credentials are configured on this server yet. Paid checkout will activate once Safepay, PayFast, or Polar credentials and verified server webhooks are connected.';
  }

  async createCheckoutSession(input: {
    orderId: string;
    product: DigitalProduct;
    customerUid: string;
    customerEmail: string;
    customerName?: string;
    returnUrl: string;
  }): Promise<CheckoutSessionResult> {
    return {
      supported: false,
      providerId: this.id,
      providerName: this.displayName,
      orderId: input.orderId,
      unavailableReason:
        'Live payment processing is not activated yet. Your pending order reference has been logged cleanly, and paid downloads remain locked until a verified gateway settles payment.',
    };
  }
}

export const activePaymentGatewayAdapter: PaymentGatewayAdapter = new PendingPaymentGatewayAdapter();

/**
 * Triggers a protected digital product download through the PHP endpoint on IONOS
 * (`/api/product-download.php`) or the local Express dev endpoint (`/api/products/download`),
 * passing Firebase ID token via Authorization header (never in query parameters).
 */
export async function triggerProtectedProductDownload(params: {
  productId: string;
  slug?: string;
  fileId?: string;
  fileName?: string;
  isSample?: boolean;
  orderId?: string;
}): Promise<{ downloaded: boolean; fileName: string }> {
  const search = new URLSearchParams();
  if (params.productId) search.set('productId', params.productId);
  if (params.slug) search.set('slug', params.slug);
  if (params.fileId) search.set('fileId', params.fileId);
  if (params.isSample) search.set('sample', '1');
  if (params.orderId) search.set('orderId', params.orderId);

  const headers: Record<string, string> = {};
  try {
    const [{ auth: readerAuth }, { auth: defaultAuth }] = await Promise.all([
      getReaderFirebaseAuth(),
      getFirebaseAuth()
    ]);
    const user = readerAuth?.currentUser || defaultAuth?.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Public/unauthenticated visitor downloading a free or sample file
  }

  const queryStr = search.toString();
  let response = await fetch(`/api/product-download.php?${queryStr}`, {
    method: 'GET',
    headers,
  }).catch(() => null);

  if (!response || response.status === 404 || response.status === 405) {
    // Fallback strictly for local Node dev preview when PHP engine is absent
    const devFallback = await fetch(`/api/products/download?${queryStr}`, {
      method: 'GET',
      headers,
    }).catch(() => null);
    if (devFallback && devFallback.status !== 404) {
      response = devFallback;
    } else if (!response && devFallback) {
      response = devFallback;
    }
  }

  if (!response) {
    throw new Error('Download service could not be reached. Please verify your connection and try again.');
  }

  if (!response.ok) {
    let errMsg = `Download blocked (HTTP ${response.status}).`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson?.error) errMsg = errJson.error;
    } catch {
      // Non-JSON error response
    }
    throw new Error(errMsg);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const finalName = (match?.[1] || params.fileName || 'eirvan-download').trim();

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = finalName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }

  return { downloaded: true, fileName: finalName };
}
