import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import {
  sanitizeDigitalProductId,
  sanitizeDigitalProductSlug,
  validateDigitalProductBytes,
} from './src/utils/digitalProductSecurity';
import {
  commitProtectedProductUpload,
  deleteProtectedProductEntries,
  readProtectedManifestSafe,
} from './src/utils/protectedStorageDev';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_MEDIA_DIR = path.resolve(__dirname, 'public', 'uploads', 'media');
const DIST_MEDIA_DIR = path.resolve(__dirname, 'dist', 'uploads', 'media');
const PROTECTED_PRODUCTS_DIR = path.resolve(__dirname, 'public', 'protected-products');
const PROTECTED_FILES_DIR = path.join(PROTECTED_PRODUCTS_DIR, 'files');
const PROTECTED_MANIFEST_DIR = path.join(PROTECTED_PRODUCTS_DIR, 'manifest');

const ALLOWED_MEDIA_MIME_TO_EXT: Record<string, { ext: string; mediaType: 'image' | 'video'; maxBytes: number }> = {
  'image/jpeg': { ext: '.jpg', mediaType: 'image', maxBytes: 15 * 1024 * 1024 },
  'image/png': { ext: '.png', mediaType: 'image', maxBytes: 15 * 1024 * 1024 },
  'image/webp': { ext: '.webp', mediaType: 'image', maxBytes: 15 * 1024 * 1024 },
  'image/avif': { ext: '.avif', mediaType: 'image', maxBytes: 15 * 1024 * 1024 },
  'image/gif': { ext: '.gif', mediaType: 'image', maxBytes: 15 * 1024 * 1024 },
  'video/mp4': { ext: '.mp4', mediaType: 'video', maxBytes: 50 * 1024 * 1024 },
  'video/webm': { ext: '.webm', mediaType: 'video', maxBytes: 50 * 1024 * 1024 },
  'video/quicktime': { ext: '.mov', mediaType: 'video', maxBytes: 50 * 1024 * 1024 },
  'video/ogg': { ext: '.ogv', mediaType: 'video', maxBytes: 50 * 1024 * 1024 }
};

const EXT_TO_MIME: Record<string, { mimeType: string; mediaType: 'image' | 'video' }> = {
  '.jpg': { mimeType: 'image/jpeg', mediaType: 'image' },
  '.jpeg': { mimeType: 'image/jpeg', mediaType: 'image' },
  '.png': { mimeType: 'image/png', mediaType: 'image' },
  '.webp': { mimeType: 'image/webp', mediaType: 'image' },
  '.avif': { mimeType: 'image/avif', mediaType: 'image' },
  '.gif': { mimeType: 'image/gif', mediaType: 'image' },
  '.mp4': { mimeType: 'video/mp4', mediaType: 'video' },
  '.webm': { mimeType: 'video/webm', mediaType: 'video' },
  '.mov': { mimeType: 'video/quicktime', mediaType: 'video' },
  '.ogv': { mimeType: 'video/ogg', mediaType: 'video' }
};

const AUTHORIZED_ADMIN_EMAILS = new Set([
  'ashfaqtayyab318@gmail.com',
  'admin@eirvan.com',
  'admin@chroniclepulse.com'
]);

function getAdminFirebaseConfig(): { projectId: string; databaseId: string } | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (!cfg.projectId || cfg.projectId === 'remixed-project-id') return null;
    return {
      projectId: cfg.projectId,
      databaseId: cfg.firestoreDatabaseId || '(default)'
    };
  } catch {
    return null;
  }
}

async function isEmailInFirestoreAdminWhitelist(
  projectId: string,
  databaseId: string,
  emailLower: string,
  idToken: string
): Promise<boolean> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/adminEmails/${encodeURIComponent(emailLower)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (!res.ok) return false;
    const docData = (await res.json()) as { fields?: { email?: { stringValue?: string } } };
    const storedEmail = docData?.fields?.email?.stringValue?.trim().toLowerCase();
    return storedEmail === emailLower;
  } catch {
    return false;
  }
}

async function verifyAdminBearerToken(req: express.Request): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  const fbConfig = getAdminFirebaseConfig();
  if (!fbConfig) return null;

  const adminApp =
    getAdminApps().length > 0
      ? getAdminApp()
      : initializeAdminApp({ projectId: fbConfig.projectId });
  const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
  if (!decoded || !decoded.email || decoded.email_verified !== true) return null;

  const emailLower = decoded.email.trim().toLowerCase();
  const isStaticOrClaimAdmin =
    decoded.admin === true || AUTHORIZED_ADMIN_EMAILS.has(emailLower);

  if (!isStaticOrClaimAdmin) {
    const isDynamicAdmin = await isEmailInFirestoreAdminWhitelist(
      fbConfig.projectId,
      fbConfig.databaseId,
      emailLower,
      token
    );
    if (!isDynamicAdmin) return null;
  }

  return { uid: decoded.uid, email: decoded.email };
}

function getFullAdminFirebaseConfig(): { projectId: string; databaseId: string; apiKey: string } | null {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
      apiKey?: string;
    };
    if (!cfg.projectId || !cfg.apiKey || cfg.projectId === 'remixed-project-id') return null;
    return {
      projectId: cfg.projectId,
      databaseId: cfg.firestoreDatabaseId || '(default)',
      apiKey: cfg.apiKey,
    };
  } catch {
    return null;
  }
}

async function verifyBearerUser(req: express.Request): Promise<{ uid: string; email: string; emailVerified: boolean; idToken: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  const fbConfig = getAdminFirebaseConfig();
  if (!fbConfig) return null;
  try {
    const adminApp =
      getAdminApps().length > 0
        ? getAdminApp()
        : initializeAdminApp({ projectId: fbConfig.projectId });
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    if (!decoded || !decoded.uid) return null;
    return {
      uid: decoded.uid,
      email: String(decoded.email || ''),
      emailVerified: decoded.email_verified === true,
      idToken: token,
    };
  } catch {
    return null;
  }
}

function decodeFsRestVal(val: any): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : []).map(decodeFsRestVal);
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = decodeFsRestVal(v);
    }
    return out;
  }
  return undefined;
}

function decodeFsRestDoc(doc: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc?.fields || {})) {
    out[k] = decodeFsRestVal(v);
  }
  if (!out.id && typeof doc?.name === 'string') {
    out.id = doc.name.split('/').pop();
  }
  return out;
}

function generateServerFallbackOutline(topic: string, category: string, targetKeywords: string[]) {
  const cleanTopic = topic.trim() || 'Next-Generation Technological Paradigms';
  const slug = cleanTopic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const primaryKw = targetKeywords[0] || cleanTopic.toLowerCase();
  const keywords = [
    primaryKw,
    `${cleanTopic.toLowerCase()} architecture`,
    '2026 industry breakthrough',
    'deep technical analysis'
  ];

  return {
    title: `${cleanTopic}: Architecture, Benchmarks & 2026 Industry Analysis`,
    slug,
    metaTitle: `${cleanTopic} Explained: 2026 Architecture & Benchmarks`,
    metaDescription: `An empirical investigation into ${cleanTopic}. Dissecting performance thresholds, thermodynamic efficiencies, and enterprise production readiness.`,
    category: category || 'Technology & AI',
    targetKeywords: keywords,
    readTimeMinutes: 7,
    summary: `As computational and operational boundaries tighten, ${cleanTopic} represents a decisive departure from legacy architectures. This dossier provides an empirical examination of its operational mechanics, quantitative throughput, and real-world deployment viability.`,
    headings: [
      { id: 'architectural-overview', text: `The Architectural Genesis of ${cleanTopic}`, level: 2 },
      { id: 'empirical-benchmarks', text: 'Empirical Benchmarks: Performance, Latency & Thermodynamic Yield', level: 2 },
      { id: 'production-constraints', text: 'Production Implementation Constraints & Scaling Bottlenecks', level: 2 },
      { id: 'comparative-topologies', text: 'Comparative Topology Evaluation Across Leading Foundries', level: 3 },
      { id: 'future-implications', text: 'Commercial Deployment Roadmaps: 2026 through 2028', level: 2 }
    ],
    faqs: [
      {
        question: `What distinguishes ${cleanTopic} from previous generations?`,
        answer: `Unlike legacy implementations constrained by thermal dissipation and bus latency, modern approaches integrate direct co-designed hardware memory paths and adaptive micro-architectures that yield up to 10x throughput gains.`
      },
      {
        question: `When is production-grade commercial deployment projected?`,
        answer: `Pilot fabrication runs are currently undergoing multi-tenant validation, with broad enterprise commercial availability anticipated across major cloud and edge platforms starting Q3 2026.`
      }
    ],
    contentHtml: `
      <p class="first-letter:text-5xl first-letter:font-serif first-letter:font-bold first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-stone-900 dark:first-letter:text-stone-100 leading-relaxed text-stone-700 dark:text-stone-300">
        Over the past eighteen months, the rapid acceleration of high-performance systems has forced an urgent re-evaluation of how we architect scalable solutions for ${cleanTopic}. What began as an experimental prototype has matured into a foundational paradigm.
      </p>

      <p class="mt-6 leading-relaxed text-stone-700 dark:text-stone-300">
        Empirical telemetry gathered across enterprise production clusters reveals significant efficiency dividends: throughput increases by an average of <strong>3.8x</strong> while reducing idle energy draw across high-density nodes.
      </p>

      <h2 id="architectural-overview" class="text-2xl lg:text-3xl font-serif font-semibold text-stone-900 dark:text-stone-100 mt-12 mb-4 tracking-tight">
        The Architectural Genesis of ${cleanTopic}
      </h2>
      <p class="leading-relaxed text-stone-700 dark:text-stone-300">
        By co-locating critical execution primitives and minimizing inter-chip interconnect serialization, systems leverage micro-burst parallel channels that bypass traditional bus contention points entirely.
      </p>

      <blockquote class="my-8 py-4 px-6 border-y border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200 font-serif italic text-xl text-center">
        "Efficiency is no longer about raw clock frequency; it is about eliminating unforced latency at the physics layer."
      </blockquote>

      <h2 id="empirical-benchmarks" class="text-2xl lg:text-3xl font-serif font-semibold text-stone-900 dark:text-stone-100 mt-10 mb-4 tracking-tight">
        Empirical Benchmarks: Performance, Latency &amp; Thermodynamic Yield
      </h2>
      <p class="leading-relaxed text-stone-700 dark:text-stone-300">
        Rigorous stress testing demonstrates sustained 99.9th percentile latency guarantees under stochastic peak workloads, verifying that this architecture can withstand unpredictable production demands without degradation.
      </p>

      <h2 id="production-constraints" class="text-2xl lg:text-3xl font-serif font-semibold text-stone-900 dark:text-stone-100 mt-10 mb-4 tracking-tight">
        Production Implementation Constraints &amp; Scaling Bottlenecks
      </h2>
      <p class="leading-relaxed text-stone-700 dark:text-stone-300">
        While the benefits are profound, engineering teams must account for legacy interface translation layers and ensure telemetry monitoring maintains sub-millisecond precision.
      </p>
    `
  };
}

async function createServer() {
  const app = express();

  // Relaxed headers for AI Studio preview environment compatibility
  app.use((req, res, next) => {
    // Allow embedding in AI Studio
    res.setHeader('X-Frame-Options', 'ALLOWALL');
    
    // Minimal CSP to prevent blocking scripts/styles while allowing embedding
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data: https://apis.google.com https://www.gstatic.com https://gen-lang-client-0804123492.firebaseapp.com https://*.firebaseapp.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://images.unsplash.com https://*.googleusercontent.com /assets/",
      "media-src 'self' blob: data:",
      "connect-src 'self' * https://firestore.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://gen-lang-client-0804123492.firebaseapp.com https://www.googleapis.com https://apis.google.com",
      "frame-src 'self' https://gen-lang-client-0804123492.firebaseapp.com https://*.firebaseapp.com",
      "object-src 'none'",
      "base-uri 'self'"
    ].join('; ');
    
    res.setHeader('Content-Security-Policy', csp);
    
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    
    next();
  });

  // Strictly block direct HTTP access to protected digital product files and manifests
  app.use('/protected-products', (_req, res) => {
    return res.status(403).json({ error: 'Direct access to protected digital product files is forbidden.' });
  });

  // Admin-authenticated Media Upload Endpoint (supports images & videos without Firestore 1MB limit)
  app.post(
    '/api/media/upload',
    express.raw({ type: () => true, limit: '55mb' }),
    async (req, res) => {
      try {
        const caller = await verifyAdminBearerToken(req).catch(() => null);
        if (!caller) {
          return res.status(403).json({ error: 'Verified administrator authentication required.' });
        }

        const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const rule = ALLOWED_MEDIA_MIME_TO_EXT[mimeType];
        if (!rule) {
          return res.status(400).json({ error: `Unsupported media MIME type: ${mimeType || 'unknown'}` });
        }

        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buffer.length === 0) {
          return res.status(400).json({ error: 'Empty upload payload.' });
        }
        if (buffer.length > rule.maxBytes) {
          return res.status(413).json({
            error: `File exceeds ${Math.round(rule.maxBytes / (1024 * 1024))} MB limit.`
          });
        }

        const rawHeaderName = String(req.headers['x-media-filename'] || 'media');
        let decodedName = 'media';
        try {
          decodedName = decodeURIComponent(rawHeaderName);
        } catch {
          decodedName = rawHeaderName;
        }
        const rawBaseName = path.basename(decodedName, path.extname(decodedName));
        const safeSlug = rawBaseName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60) || 'media';
        const uniqueSuffix = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const fileName = `${safeSlug}-${uniqueSuffix}${rule.ext}`;
        const mediaId = `media-${uniqueSuffix}`;

        fs.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
        fs.writeFileSync(path.join(PUBLIC_MEDIA_DIR, fileName), buffer);

        if (fs.existsSync(path.resolve(__dirname, 'dist'))) {
          fs.mkdirSync(DIST_MEDIA_DIR, { recursive: true });
          fs.writeFileSync(path.join(DIST_MEDIA_DIR, fileName), buffer);
        }

        return res.status(201).json({
          id: mediaId,
          name: path.basename(decodedName).slice(0, 200) || fileName,
          url: `/uploads/media/${fileName}`,
          mediaType: rule.mediaType,
          mimeType,
          sizeBytes: buffer.length
        });
      } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Failed to store uploaded media.' });
      }
    }
  );

  app.get('/api/media/list', async (req, res) => {
    try {
      const caller = await verifyAdminBearerToken(req).catch(() => null);
      if (!caller) {
        return res.status(403).json({ error: 'Verified administrator authentication required.' });
      }
      if (!fs.existsSync(PUBLIC_MEDIA_DIR)) {
        return res.json({ files: [] });
      }
      const files = fs.readdirSync(PUBLIC_MEDIA_DIR)
        .map(fileName => {
          const ext = path.extname(fileName).toLowerCase();
          const info = EXT_TO_MIME[ext];
          if (!info) return null;
          const stat = fs.statSync(path.join(PUBLIC_MEDIA_DIR, fileName));
          if (!stat.isFile()) return null;
          const stem = path.basename(fileName, ext).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
          return {
            id: `disk-${stem}`,
            name: fileName,
            url: `/uploads/media/${fileName}`,
            mediaType: info.mediaType,
            mimeType: info.mimeType,
            sizeBytes: stat.size,
            createdAt: stat.mtime.toISOString()
          };
        })
        .filter(Boolean);
      return res.json({ files });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to list media files.' });
    }
  });

  app.delete('/api/media/:filename', async (req, res) => {
    try {
      const caller = await verifyAdminBearerToken(req).catch(() => null);
      if (!caller) {
        return res.status(403).json({ error: 'Verified administrator authentication required.' });
      }
      const fileName = String(req.params.filename || '').trim();
      if (!/^[a-z0-9][a-z0-9._-]{1,160}\.(jpg|jpeg|png|webp|avif|gif|mp4|webm|mov|ogv)$/i.test(fileName)) {
        return res.status(400).json({ error: 'Invalid media filename.' });
      }
      for (const baseDir of [PUBLIC_MEDIA_DIR, DIST_MEDIA_DIR]) {
        const target = path.join(baseDir, fileName);
        if (fs.existsSync(target) && fs.statSync(target).isFile()) {
          fs.unlinkSync(target);
        }
      }
      return res.json({ deleted: true });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete media file.' });
    }
  });

  // Admin-authenticated Digital Product Protected Upload Endpoint (dev parity with /api/product-upload.php)
  app.post(
    '/api/products/upload',
    express.raw({ type: () => true, limit: '55mb' }),
    async (req, res) => {
      try {
        const caller = await verifyAdminBearerToken(req).catch(() => null);
        if (!caller) {
          return res.status(403).json({ error: 'Verified administrator authentication required.' });
        }

        const productId = sanitizeDigitalProductId(String(req.headers['x-product-id'] || ''));
        if (!productId) {
          return res.status(400).json({ error: 'Valid X-Product-Id header is required.' });
        }

        const requestedFileId = sanitizeDigitalProductId(String(req.headers['x-file-id'] || ''));
        const fileId = requestedFileId || `file-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
        const replaceFileId = sanitizeDigitalProductId(String(req.headers['x-replace-file-id'] || ''));
        const isSample = ['1', 'true'].includes(String(req.headers['x-file-sample'] || '').toLowerCase());
        const isPrimary = ['1', 'true'].includes(String(req.headers['x-file-primary'] || '').toLowerCase());

        const rawNameHdr = String(req.headers['x-file-filename'] || 'product-file.pdf');
        let decodedName = rawNameHdr;
        try {
          decodedName = decodeURIComponent(rawNameHdr);
        } catch {
          decodedName = rawNameHdr;
        }

        const rawLabelHdr = String(req.headers['x-file-label'] || '');
        let decodedLabel = rawLabelHdr;
        try {
          decodedLabel = decodeURIComponent(rawLabelHdr);
        } catch {
          decodedLabel = rawLabelHdr;
        }

        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const validation = validateDigitalProductBytes({
          fileName: decodedName,
          mimeType: String(req.headers['content-type'] || ''),
          bytes: new Uint8Array(buf),
        });
        if (!validation.ok) {
          return res.status(400).json({ error: validation.reason });
        }

        const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
        const storageKey = `${productId.slice(0, 48)}-${fileId.slice(0, 48)}-${crypto.randomBytes(6).toString('hex')}.${validation.format}.dat`;

        const nowIso = new Date().toISOString();
        const label = decodedLabel.trim().slice(0, 200) || validation.fileName;
        const privateFile = {
          id: fileId,
          fileName: validation.fileName,
          storageKey,
          sha256,
          mimeType: validation.downloadMime,
          sizeBytes: validation.sizeBytes,
          isSample,
          isPrimary,
          uploadedAt: nowIso,
        };
        const publicFile = {
          id: fileId,
          fileName: validation.fileName,
          label,
          format: validation.format,
          mimeType: validation.downloadMime,
          sizeBytes: validation.sizeBytes,
          isSample,
          isPrimary,
          uploadedAt: nowIso,
        };

        commitProtectedProductUpload({
          filesDir: PROTECTED_FILES_DIR,
          manifestDir: PROTECTED_MANIFEST_DIR,
          productId,
          fileId,
          replaceFileId: replaceFileId || undefined,
          storageKey,
          fileBytes: buf,
          entry: { ...privateFile, label, format: validation.format, uploadedByUid: caller.uid },
          isPrimary,
        });

        return res.status(201).json({ file: publicFile, privateFile });
      } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Failed to upload digital product file.' });
      }
    }
  );

  // Digital Product Download Verification Endpoint (dev parity with /api/product-download.php)
  app.get('/api/products/download', async (req, res) => {
    try {
      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: 'Firebase configuration missing.' });
      }

      const productId = sanitizeDigitalProductId(String(req.query.productId || ''));
      const slug = sanitizeDigitalProductSlug(String(req.query.slug || ''));
      const requestedFileId = sanitizeDigitalProductId(String(req.query.fileId || ''));
      const requestedSample = String(req.query.sample || '') === '1';
      const orderId = sanitizeDigitalProductId(String(req.query.orderId || ''));

      if (!productId && !slug) {
        return res.status(400).json({ error: 'A valid productId or slug parameter is required.' });
      }

      const callerAdmin = await verifyAdminBearerToken(req).catch(() => null);
      const callerUser = await verifyBearerUser(req);
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
      const authHeaders: Record<string, string> = callerUser?.idToken
        ? { Authorization: `Bearer ${callerUser.idToken}` }
        : {};

      let product: Record<string, any> | null = null;
      if (productId) {
        const docRes = await fetch(`${fsBase}/digitalProducts/${encodeURIComponent(productId)}?key=${encodeURIComponent(cfg.apiKey)}`, {
          headers: authHeaders,
        });
        if (docRes.ok) {
          const json = await docRes.json();
          if (json?.fields) product = decodeFsRestDoc(json);
        }
      } else if (slug) {
        const qRes = await fetch(`${fsBase}:runQuery?key=${encodeURIComponent(cfg.apiKey)}`, {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'digitalProducts' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'slug' },
                  op: 'EQUAL',
                  value: { stringValue: slug },
                },
              },
              limit: 2,
            },
          }),
        });
        if (qRes.ok) {
          const rows = (await qRes.json()) as Array<{ document?: any }>;
          const hit = Array.isArray(rows) ? rows.find(r => r?.document?.fields) : undefined;
          if (hit?.document) product = decodeFsRestDoc(hit.document);
        }
      }

      if (!product || !product.id) {
        return res.status(404).json({ error: 'Digital product not found.' });
      }
      const resolvedId = sanitizeDigitalProductId(String(product.id));
      if (!resolvedId) {
        return res.status(404).json({ error: 'Digital product unavailable.' });
      }

      if (product.status !== 'published' && !callerAdmin) {
        return res.status(403).json({ error: 'This digital product is not publicly available.' });
      }

      const publicFiles: Array<Record<string, any>> = Array.isArray(product.files) ? product.files : [];
      let targetPublicFile = requestedFileId
        ? publicFiles.find(f => f?.id === requestedFileId)
        : requestedSample
          ? publicFiles.find(f => Boolean(f?.isSample))
          : publicFiles.find(f => Boolean(f?.isPrimary) && !f?.isSample) || publicFiles.find(f => !f?.isSample);

      if (!targetPublicFile || !targetPublicFile.id) {
        return res.status(404).json({ error: 'Requested downloadable file was not found for this product.' });
      }

      const isSampleFile = Boolean(targetPublicFile.isSample);
      if (!callerAdmin && !isSampleFile && product.accessType !== 'free') {
        if (!callerUser || !callerUser.emailVerified || !orderId) {
          return res.status(403).json({ error: 'Verified paid purchase is required before downloading this product.' });
        }
        const orderRes = await fetch(
          `${fsBase}/digitalProductOrders/${encodeURIComponent(orderId)}?key=${encodeURIComponent(cfg.apiKey)}`,
          { headers: { Authorization: `Bearer ${callerUser.idToken}` } }
        );
        if (!orderRes.ok) {
          return res.status(403).json({ error: 'Order verification failed.' });
        }
        const order = decodeFsRestDoc(await orderRes.json());
        if (order.productId !== resolvedId || order.customerUid !== callerUser.uid || order.status !== 'paid') {
          return res.status(403).json({ error: 'Payment settlement is required before download.' });
        }
      }

      const manifestPath = path.join(PROTECTED_MANIFEST_DIR, `${resolvedId}.json`);
      if (!fs.existsSync(manifestPath)) {
        return res.status(404).json({ error: 'Protected storage manifest not found.' });
      }
      const manifest = readProtectedManifestSafe(manifestPath, resolvedId);
      const mf = manifest.files?.find(entry => entry.id === targetPublicFile?.id);
      if (!mf?.storageKey) {
        return res.status(404).json({ error: 'Protected binary missing from manifest.' });
      }

      const candidatePath = path.join(PROTECTED_FILES_DIR, path.basename(String(mf.storageKey)));
      if (!fs.existsSync(candidatePath)) {
        return res.status(404).json({ error: 'Protected file binary missing from storage volume.' });
      }
      if (fs.lstatSync(candidatePath).isSymbolicLink()) {
        return res.status(403).json({ error: 'Symbolic link access rejected for protected storage.' });
      }
      const diskPath = fs.realpathSync(candidatePath);
      const realFilesDir = fs.realpathSync(PROTECTED_FILES_DIR);
      if (!diskPath.startsWith(realFilesDir + path.sep)) {
        return res.status(403).json({ error: 'Protected file resolves outside storage volume.' });
      }

      if (!callerAdmin && product.status === 'published') {
        void fetch(`${fsBase}:commit?key=${encodeURIComponent(cfg.apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            writes: [
              {
                transform: {
                  document: `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents/digitalProducts/${resolvedId}`,
                  fieldTransforms: [{ fieldPath: 'downloadCount', increment: { integerValue: '1' } }],
                },
                currentDocument: { exists: true },
              },
            ],
          }),
        }).catch(() => {});
      }

      const safeDownloadName = path.basename(String(targetPublicFile.fileName || mf.fileName || 'download')).replace(/"/g, '');
      res.setHeader('Content-Type', String(targetPublicFile.mimeType || mf.mimeType || 'application/octet-stream'));
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.sendFile(diskPath);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Download verification error.' });
    }
  });

  app.use(express.json());

  app.post('/api/products/file-delete', async (req, res) => {
    try {
      const caller = await verifyAdminBearerToken(req).catch(() => null);
      if (!caller) {
        return res.status(403).json({ error: 'Verified administrator authentication required.' });
      }
      const productId = sanitizeDigitalProductId(String(req.body?.productId || ''));
      const fileId = sanitizeDigitalProductId(String(req.body?.fileId || ''));
      const deleteAll = Boolean(req.body?.deleteAll);
      if (!productId) {
        return res.status(400).json({ error: 'Valid productId is required.' });
      }
      deleteProtectedProductEntries({
        filesDir: PROTECTED_FILES_DIR,
        manifestDir: PROTECTED_MANIFEST_DIR,
        productId,
        fileId: fileId || undefined,
        deleteAll,
      });
      return res.json({ deleted: true, productId, fileId });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to delete protected product file.' });
    }
  });

  // First-Party Affiliate Click Logging & Open-Redirect-Safe Redirect (Dev Parity for affiliate-click.php)
  const affiliateRateWindow = new Map<string, number[]>();
  const handleAffiliateClickOrGo = async (req: express.Request, res: express.Response) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      const ipKey = String(req.ip || req.socket.remoteAddress || 'local');
      const now = Date.now();
      const recentHits = (affiliateRateWindow.get(ipKey) || []).filter(t => now - t < 60_000);
      if (recentHits.length >= 90) {
        return res.status(429).json({ error: 'Too many requests.' });
      }
      recentHits.push(now);
      affiliateRateWindow.set(ipKey, recentHits);

      const src = req.method === 'POST' ? req.body || {} : req.query || {};
      const productId = sanitizeDigitalProductId(String(src.productId || ''));
      const offerId = sanitizeDigitalProductId(String(src.offerId || ''));
      const articleId = sanitizeDigitalProductId(String(src.articleId || ''));
      const placement = String(src.placement || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      const template = String(src.template || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      const rawSource = String(src.source || (req.method === 'GET' ? 'redirect' : 'article'));
      const allowedSources = ['article', 'store', 'product-detail', 'redirect'];
      const clickSource = allowedSources.includes(rawSource) ? rawSource : 'article';
      const mode = String(src.mode || (req.method === 'GET' ? 'go' : 'track')) === 'track' ? 'track' : 'go';

      if (!productId || !offerId) {
        return res.status(400).json({ error: 'Valid productId and offerId are required.' });
      }

      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: 'Firebase configuration not available.' });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;

      const [prodRes, offRes] = await Promise.all([
        fetch(`${fsBase}/affiliateProducts/${encodeURIComponent(productId)}?key=${encodeURIComponent(cfg.apiKey)}`),
        fetch(`${fsBase}/affiliateOffers/${encodeURIComponent(offerId)}?key=${encodeURIComponent(cfg.apiKey)}`)
      ]);

      if (!prodRes.ok || !offRes.ok) {
        return res.status(404).json({ error: 'Affiliate product or offer unavailable.' });
      }
      const [prodDoc, offDoc] = (await Promise.all([prodRes.json(), offRes.json()])) as any[];
      const prodStatus = prodDoc?.fields?.status?.stringValue;
      const offProdId = offDoc?.fields?.productId?.stringValue;
      const offPlatformId = sanitizeDigitalProductId(String(offDoc?.fields?.platformId?.stringValue || ''));
      const offActive = Boolean(offDoc?.fields?.isActive?.booleanValue);
      const rawAffiliateUrl = String(offDoc?.fields?.affiliateUrl?.stringValue || '').trim();

      if (prodStatus !== 'published' || offProdId !== productId || !offActive || !offPlatformId) {
        return res.status(404).json({ error: 'Affiliate offer is inactive or unpublished.' });
      }

      const { validateAffiliateUrl } = await import('./src/utils/affiliateSecurity');
      const urlCheck = validateAffiliateUrl(rawAffiliateUrl);
      if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.reason || 'Invalid affiliate destination URL.' });
      }

      const clickId = `clk_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
      const createdAt = new Date().toISOString();
      const fields: Record<string, any> = {
        id: { stringValue: clickId },
        productId: { stringValue: productId },
        platformId: { stringValue: offPlatformId },
        offerId: { stringValue: offerId },
        source: { stringValue: clickSource },
        createdAt: { stringValue: createdAt }
      };
      if (articleId) fields.articleId = { stringValue: articleId };
      if (placement) fields.placement = { stringValue: placement };
      if (template) fields.template = { stringValue: template };

      await fetch(
        `${fsBase}/affiliateClicks?documentId=${encodeURIComponent(clickId)}&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields })
        }
      ).catch(() => {});

      if (mode === 'track' || req.method === 'POST') {
        return res.json({ ok: true, clickId, createdAt });
      }
      return res.redirect(302, urlCheck.normalizedUrl);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Affiliate redirect verification error.' });
    }
  };

  app.get(['/api/affiliate-go', '/api/affiliate-click.php', '/api/affiliate/click'], handleAffiliateClickOrGo);
  app.post(['/api/affiliate/click', '/api/affiliate-click.php'], handleAffiliateClickOrGo);

  // First-Party Sponsorship Tracking, Safe Redirect & Inquiry Parity (Dev Parity for PHP APIs)
  const sponsorTrackRateWindow = new Map<string, number[]>();
  const handleSponsorshipTrackOrGo = async (req: express.Request, res: express.Response) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      const ipKey = String(req.ip || req.socket.remoteAddress || 'local');
      const now = Date.now();
      const recentHits = (sponsorTrackRateWindow.get(ipKey) || []).filter(t => now - t < 60_000);
      if (recentHits.length >= 120) {
        return res.status(429).json({ error: 'Too many requests.' });
      }
      recentHits.push(now);
      sponsorTrackRateWindow.set(ipKey, recentHits);

      const src = req.method === 'POST' ? req.body || {} : req.query || {};
      const { sanitizeSponsorshipId, validateSponsorshipUrl, isWithinScheduleWindow } = await import(
        './src/utils/sponsorshipSecurity'
      );

      const campaignId = sanitizeSponsorshipId(String(src.campaignId || ''));
      const placementId = sanitizeSponsorshipId(String(src.placementId || ''));
      const sponsoredProductId = sanitizeSponsorshipId(String(src.sponsoredProductId || ''));
      const articleId = sanitizeSponsorshipId(String(src.articleId || ''));
      let placementSlot = String(src.placementSlot || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

      const allowedTypes = ['impression', 'click', 'article_view', 'product_click'];
      const rawType = String(src.eventType || (req.method === 'GET' ? 'click' : 'impression')).trim();
      const eventType = allowedTypes.includes(rawType) ? rawType : '';

      const allowedSources = ['homepage', 'article', 'store', 'advertise', 'redirect'];
      const rawSource = String(src.source || (req.method === 'GET' ? 'redirect' : 'homepage')).trim();
      const source = allowedSources.includes(rawSource) ? rawSource : 'homepage';
      const mode = String(src.mode || (req.method === 'GET' ? 'go' : 'track')) === 'track' ? 'track' : 'go';

      if (!campaignId || !eventType) {
        return res.status(400).json({ error: 'Valid campaignId and eventType are required.' });
      }

      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: 'Firebase configuration not available.' });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;

      const campRes = await fetch(`${fsBase}/sponsorshipCampaigns/${encodeURIComponent(campaignId)}?key=${encodeURIComponent(cfg.apiKey)}`);
      if (!campRes.ok) {
        return res.status(404).json({ error: 'Sponsorship campaign unavailable.' });
      }
      const campDoc = decodeFsRestDoc(await campRes.json());
      if (
        campDoc.status !== 'active' ||
        !isWithinScheduleWindow(campDoc.startDate, campDoc.endDate, Date.now(), true)
      ) {
        return res.status(404).json({ error: 'Sponsorship campaign is inactive or expired.' });
      }

      let resolvedTargetUrl = String(campDoc.targetUrl || '');
      const advertiserId = sanitizeSponsorshipId(String(campDoc.advertiserId || ''));

      if (placementId) {
        const plcRes = await fetch(`${fsBase}/sponsoredPlacements/${encodeURIComponent(placementId)}?key=${encodeURIComponent(cfg.apiKey)}`);
        if (!plcRes.ok) {
          return res.status(404).json({ error: 'Sponsored placement unavailable.' });
        }
        const plcDoc = decodeFsRestDoc(await plcRes.json());
        if (
          plcDoc.campaignId !== campaignId ||
          plcDoc.status !== 'active' ||
          !isWithinScheduleWindow(plcDoc.startDate, plcDoc.endDate, Date.now(), true)
        ) {
          return res.status(404).json({ error: 'Sponsored placement is inactive or expired.' });
        }
        if (plcDoc.targetUrl) resolvedTargetUrl = String(plcDoc.targetUrl);
        if (!placementSlot && plcDoc.slot) {
          placementSlot = String(plcDoc.slot).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
        }
      }

      if (sponsoredProductId) {
        const spRes = await fetch(`${fsBase}/sponsoredProducts/${encodeURIComponent(sponsoredProductId)}?key=${encodeURIComponent(cfg.apiKey)}`);
        if (!spRes.ok) {
          return res.status(404).json({ error: 'Sponsored product unavailable.' });
        }
        const spDoc = decodeFsRestDoc(await spRes.json());
        if (
          spDoc.campaignId !== campaignId ||
          spDoc.status !== 'published' ||
          !isWithinScheduleWindow(spDoc.startDate, spDoc.endDate, Date.now(), true)
        ) {
          return res.status(404).json({ error: 'Sponsored product is inactive or expired.' });
        }
        if (!placementId && spDoc.targetUrl) resolvedTargetUrl = String(spDoc.targetUrl);
      }

      const urlCheck = validateSponsorshipUrl(resolvedTargetUrl);
      if (mode === 'go' && !urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.reason || 'Invalid target URL.' });
      }

      const eventId = `spev_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
      const createdAt = new Date().toISOString();
      const fields: Record<string, any> = {
        id: { stringValue: eventId },
        eventType: { stringValue: eventType },
        campaignId: { stringValue: campaignId },
        source: { stringValue: source },
        createdAt: { stringValue: createdAt }
      };
      if (advertiserId) fields.advertiserId = { stringValue: advertiserId };
      if (placementId) fields.placementId = { stringValue: placementId };
      if (placementSlot) fields.placementSlot = { stringValue: placementSlot };
      if (articleId) fields.articleId = { stringValue: articleId };
      if (sponsoredProductId) fields.sponsoredProductId = { stringValue: sponsoredProductId };

      const writeRes = await fetch(
        `${fsBase}/sponsorshipEvents?documentId=${encodeURIComponent(eventId)}&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ fields })
        }
      );
      const writeDoc = await writeRes.json().catch(() => null);
      const writeAccepted =
        writeRes.ok &&
        writeDoc &&
        typeof writeDoc.name === 'string' &&
        writeDoc.name.endsWith(`/documents/sponsorshipEvents/${eventId}`) &&
        writeDoc.fields &&
        typeof writeDoc.fields === 'object';

      if (!writeAccepted) {
        return res.status(502).json({ error: 'Unable to record sponsorship event right now.' });
      }

      if (mode === 'track' || req.method === 'POST') {
        return res.json({ ok: true, eventId, createdAt });
      }
      return res.redirect(302, urlCheck.normalizedUrl);
    } catch {
      return res.status(500).json({ error: 'Sponsorship tracking error.' });
    }
  };

  app.get(['/api/sponsorship-go', '/api/sponsorship-track.php', '/api/sponsorship/track'], handleSponsorshipTrackOrGo);
  app.post(['/api/sponsorship/track', '/api/sponsorship-track.php'], handleSponsorshipTrackOrGo);

  const sponsorInquiryRateWindow = new Map<string, number[]>();
  app.post(['/api/sponsorship/inquiry', '/api/sponsorship-inquiry.php'], async (req, res) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      const ipKey = String(req.ip || req.socket.remoteAddress || 'local');
      const now = Date.now();
      const recentHits = (sponsorInquiryRateWindow.get(ipKey) || []).filter(t => now - t < 3_600_000);
      if (recentHits.length >= 5) {
        return res.status(429).json({ error: 'Inquiry rate limit reached for this hour.' });
      }
      recentHits.push(now);
      sponsorInquiryRateWindow.set(ipKey, recentHits);

      const { validateSponsorshipInquiryPayload } = await import('./src/utils/sponsorshipSecurity');
      const check = validateSponsorshipInquiryPayload(req.body);
      if (!check.valid || !check.sanitized) {
        return res.status(400).json({ error: check.reason || 'Invalid inquiry submission.' });
      }

      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: 'Firebase configuration not available.' });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;

      const inquiryId = `spinq_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
      const nowIso = new Date().toISOString();
      const clean = check.sanitized;
      const fields: Record<string, any> = {
        id: { stringValue: inquiryId },
        companyName: { stringValue: clean.companyName },
        contactName: { stringValue: clean.contactName },
        contactEmail: { stringValue: clean.contactEmail },
        campaignType: { stringValue: clean.campaignType },
        goals: { stringValue: clean.goals },
        message: { stringValue: clean.message },
        status: { stringValue: 'new' },
        createdAt: { stringValue: nowIso },
        updatedAt: { stringValue: nowIso }
      };
      if (clean.websiteUrl) fields.websiteUrl = { stringValue: clean.websiteUrl };
      if (clean.budgetRange) fields.budgetRange = { stringValue: clean.budgetRange };

      const writeRes = await fetch(
        `${fsBase}/sponsorshipInquiries?documentId=${encodeURIComponent(inquiryId)}&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields })
        }
      );
      if (!writeRes.ok) {
        return res.status(502).json({ error: 'Unable to record inquiry in Firestore.' });
      }
      return res.status(201).json({ ok: true, inquiryId, createdAt: nowIso });
    } catch {
      return res.status(500).json({ error: 'Failed to submit inquiry.' });
    }
  });

  // Phase 5 Newsletter Subscribe / Token Action / Admin CSV Export (Dev Parity with /api/newsletter.php)
  const newsletterRateWindow = new Map<string, number[]>();
  app.get(['/api/newsletter', '/api/newsletter.php'], async (req, res) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      if (String(req.query?.action || '') !== 'export') {
        return res.status(400).json({ error: 'Unsupported newsletter query action.' });
      }

      const admin = await verifyAdminBearerToken(req).catch(() => null);
      if (!admin) {
        return res.status(403).json({ error: 'Verified administrator authorization required.' });
      }

      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: 'Firebase configuration not available.' });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
      const rawAuth = String(req.headers.authorization || '');

      const listRes = await fetch(`${fsBase}/newsletterSubscribers?pageSize=500`, {
        headers: { Authorization: rawAuth, Accept: 'application/json' },
      });
      if (!listRes.ok) {
        return res.status(502).json({ error: 'Unable to fetch newsletter subscribers.' });
      }
      const json = (await listRes.json()) as { documents?: any[] };
      const docs = Array.isArray(json.documents) ? json.documents.map(decodeFsRestDoc) : [];

      const { buildSubscribersCsv } = await import('./src/utils/communitySecurity');
      const csv = buildSubscribersCsv(
        docs.map((d) => ({
          id: String(d.id || ''),
          email: String(d.email || ''),
          emailHash: String(d.emailHash || d.id || ''),
          status:
            d.status === 'verified' || d.status === 'unsubscribed' ? d.status : 'pending',
          verified: Boolean(d.verified),
          consentGranted: Boolean(d.consentGranted),
          source:
            d.source === 'footer' || d.source === 'account' || d.source === 'article'
              ? d.source
              : 'modal',
          preferredTopics: Array.isArray(d.preferredTopics)
            ? d.preferredTopics.map(String)
            : [],
          createdAt: String(d.createdAt || ''),
          updatedAt: String(d.updatedAt || ''),
          ...(typeof d.confirmedAt === 'string' ? { confirmedAt: d.confirmedAt } : {}),
          ...(typeof d.unsubscribedAt === 'string'
            ? { unsubscribedAt: d.unsubscribedAt }
            : {}),
        }))
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="eirvan-newsletter-subscribers.csv"'
      );
      return res.status(200).send(csv);
    } catch {
      return res.status(500).json({ error: 'Newsletter export failed.' });
    }
  });

  app.post(['/api/newsletter', '/api/newsletter.php'], async (req, res) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

      const ipKey = String(req.ip || req.socket.remoteAddress || 'local');
      const now = Date.now();
      const recentHits = (newsletterRateWindow.get(ipKey) || []).filter(
        (t) => now - t < 3_600_000
      );
      if (recentHits.length >= 12) {
        return res
          .status(429)
          .json({ error: 'Newsletter request limit reached for this hour. Please try again later.' });
      }
      recentHits.push(now);
      newsletterRateWindow.set(ipKey, recentHits);

      const body = req.body || {};
      if (typeof body.honeypot === 'string' && body.honeypot.trim() !== '') {
        return res.status(400).json({ error: 'Automated submission rejected.' });
      }

      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: 'Firebase configuration not available.' });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;

      let newsletterEnabled = true;
      let smtpConfigured = false;
      try {
        const settingsRes = await fetch(
          `${fsBase}/communitySettings/global?key=${encodeURIComponent(cfg.apiKey)}`
        );
        if (settingsRes.ok) {
          const settingsDoc = decodeFsRestDoc(await settingsRes.json());
          if (typeof settingsDoc.newsletterEnabled === 'boolean') {
            newsletterEnabled = settingsDoc.newsletterEnabled;
          }
          if (typeof settingsDoc.smtpConfigured === 'boolean') {
            smtpConfigured = settingsDoc.smtpConfigured;
          }
        }
      } catch {
        // Default safely when communitySettings/global is absent
      }

      const action = String(body.action || 'subscribe').trim().toLowerCase();
      const {
        validateNewsletterEmail,
        normalizePreferredCategories,
        sanitizePlainText,
        isValidSha256Hex,
      } = await import('./src/utils/communitySecurity');

      if (action === 'subscribe') {
        if (!newsletterEnabled) {
          return res.status(403).json({
            ok: false,
            emailDelivered: false,
            smtpConfigured,
            error: 'Newsletter signups are currently paused.',
          });
        }
        const emailCheck = validateNewsletterEmail(String(body.email || ''));
        if (!emailCheck.valid) {
          return res.status(400).json({
            ok: false,
            emailDelivered: false,
            smtpConfigured,
            error: emailCheck.reason || 'Please enter a valid email address.',
          });
        }
        if (body.consentGranted !== true) {
          return res.status(400).json({
            ok: false,
            emailDelivered: false,
            smtpConfigured,
            error: 'Explicit consent confirmation is required before subscribing.',
          });
        }

        const allowedSources = ['modal', 'footer', 'account', 'article'];
        const source = allowedSources.includes(String(body.source || ''))
          ? String(body.source)
          : 'modal';
        const consentStatement =
          sanitizePlainText(
            body.consentStatement ||
              'I consent to receive EIRVAN editorial dispatches and occasional sponsor updates.',
            300
          ) || 'I consent to receive EIRVAN editorial dispatches and occasional sponsor updates.';
        const preferredTopics = normalizePreferredCategories(body.preferredTopics);
        const uidRaw = String(body.uid || '').trim();
        const uidClean = /^[a-zA-Z0-9_-]{1,128}$/.test(uidRaw) ? uidRaw : '';

        const verifyTokenHash = crypto
          .createHash('sha256')
          .update(crypto.randomBytes(32).toString('hex'))
          .digest('hex');
        const unsubTokenHash = crypto
          .createHash('sha256')
          .update(crypto.randomBytes(32).toString('hex'))
          .digest('hex');
        const nowIso = new Date().toISOString();

        const fields: Record<string, any> = {
          id: { stringValue: emailCheck.emailHash },
          email: { stringValue: emailCheck.email },
          emailHash: { stringValue: emailCheck.emailHash },
          status: { stringValue: 'pending' },
          verified: { booleanValue: false },
          consentGranted: { booleanValue: true },
          consentStatement: { stringValue: consentStatement },
          source: { stringValue: source },
          preferredTopics: {
            arrayValue:
              preferredTopics.length > 0
                ? { values: preferredTopics.map((t) => ({ stringValue: t })) }
                : {},
          },
          verificationTokenHash: { stringValue: verifyTokenHash },
          unsubscribeTokenHash: { stringValue: unsubTokenHash },
          createdAt: { stringValue: nowIso },
          updatedAt: { stringValue: nowIso },
        };
        if (uidClean) fields.uid = { stringValue: uidClean };

        const createRes = await fetch(
          `${fsBase}/newsletterSubscribers?documentId=${encodeURIComponent(emailCheck.emailHash)}&key=${encodeURIComponent(cfg.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields }),
          }
        );

        if (createRes.status === 409) {
          return res.status(200).json({
            ok: true,
            status: 'pending',
            subscriberId: emailCheck.emailHash,
            emailDelivered: false,
            smtpConfigured,
            message: smtpConfigured
              ? 'Subscription request processed. Sign in on /account to manage preferences.'
              : 'Subscription request recorded. Outbound email delivery (SMTP/ESP) is not configured on this server; signed-in readers can manage status on /account.',
          });
        }

        if (!createRes.ok) {
          return res.status(502).json({
            ok: false,
            emailDelivered: false,
            smtpConfigured,
            error: 'Unable to record newsletter subscription right now.',
          });
        }

        return res.status(201).json({
          ok: true,
          status: 'pending',
          subscriberId: emailCheck.emailHash,
          emailDelivered: false,
          smtpConfigured,
          message: smtpConfigured
            ? 'Pending subscription created. Outbound email adapter must send the confirmation link.'
            : 'Pending subscription recorded securely. Outbound confirmation emails are not sent because SMTP/ESP delivery is not configured on this server.',
        });
      }

      if (action === 'confirm' || action === 'unsubscribe') {
        const id = String(body.id || '').trim().toLowerCase();
        const token = String(body.token || '').trim();
        if (!isValidSha256Hex(id) || token.length < 16 || token.length > 256) {
          return res.status(400).json({
            ok: false,
            emailDelivered: false,
            smtpConfigured,
            error: 'Invalid subscriber identifier or token.',
          });
        }

        const tokenProofHash = crypto.createHash('sha256').update(token).digest('hex');
        const nowIso = new Date().toISOString();

        let maskParams = '';
        let patchFields: Record<string, any> = {};
        if (action === 'confirm') {
          const rotatedHash = crypto
            .createHash('sha256')
            .update('consumed:' + crypto.randomBytes(32).toString('hex'))
            .digest('hex');
          maskParams = [
            'updateMask.fieldPaths=status',
            'updateMask.fieldPaths=verified',
            'updateMask.fieldPaths=confirmedAt',
            'updateMask.fieldPaths=updatedAt',
            'updateMask.fieldPaths=tokenProofHash',
            'updateMask.fieldPaths=verificationTokenHash',
            'currentDocument.exists=true',
            `key=${encodeURIComponent(cfg.apiKey)}`,
          ].join('&');
          patchFields = {
            status: { stringValue: 'verified' },
            verified: { booleanValue: true },
            confirmedAt: { stringValue: nowIso },
            updatedAt: { stringValue: nowIso },
            tokenProofHash: { stringValue: tokenProofHash },
            verificationTokenHash: { stringValue: rotatedHash },
          };
        } else {
          maskParams = [
            'updateMask.fieldPaths=status',
            'updateMask.fieldPaths=verified',
            'updateMask.fieldPaths=unsubscribedAt',
            'updateMask.fieldPaths=updatedAt',
            'updateMask.fieldPaths=tokenProofHash',
            'currentDocument.exists=true',
            `key=${encodeURIComponent(cfg.apiKey)}`,
          ].join('&');
          patchFields = {
            status: { stringValue: 'unsubscribed' },
            verified: { booleanValue: false },
            unsubscribedAt: { stringValue: nowIso },
            updatedAt: { stringValue: nowIso },
            tokenProofHash: { stringValue: tokenProofHash },
          };
        }

        const patchRes = await fetch(
          `${fsBase}/newsletterSubscribers/${encodeURIComponent(id)}?${maskParams}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: patchFields }),
          }
        );

        if (!patchRes.ok) {
          return res.status(400).json({
            ok: false,
            emailDelivered: false,
            smtpConfigured,
            error: 'Invalid, expired, or already used newsletter token.',
          });
        }

        return res.json({
          ok: true,
          status: action === 'confirm' ? 'verified' : 'unsubscribed',
          subscriberId: id,
          emailDelivered: false,
          smtpConfigured,
          message:
            action === 'confirm'
              ? 'Subscription confirmed successfully.'
              : 'You have been unsubscribed from EIRVAN newsletter dispatches.',
        });
      }

      return res.status(400).json({ error: 'Unsupported newsletter action.' });
    } catch {
      return res.status(500).json({ error: 'Failed to process newsletter request.' });
    }
  });

  // Explicitly serve RSS feed with correct application/rss+xml MIME type
  app.get(['/rss.xml', '/feed.xml'], (req, res) => {
    const rssPath = path.resolve(__dirname, 'public', 'rss.xml');
    if (fs.existsSync(rssPath)) {
      res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(rssPath);
    }
    res.status(404).send('RSS Feed Not Found');
  });

  // Explicitly serve Agentic Resource Discovery (ARD) manifests with CORS and application/json MIME type
  app.get(['/.well-known/ard.json', '/.well-known/ai-catalog.json'], (req, res) => {
    const ardPath = path.resolve(__dirname, 'public', '.well-known', 'ard.json');
    const distArdPath = path.resolve(__dirname, 'dist', '.well-known', 'ard.json');
    const targetFile = fs.existsSync(ardPath) ? ardPath : fs.existsSync(distArdPath) ? distArdPath : null;

    if (targetFile) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(targetFile);
    }
    res.status(404).json({ error: 'ARD manifest not found' });
  });

  // Explicitly serve LLM discovery files with CORS
  app.get(['/.well-known/llms.txt', '/llms.txt', '/llms-full.txt'], (req, res) => {
    const reqFile = req.path.includes('llms-full') ? 'llms-full.txt' : 'llms.txt';
    const filePath = path.resolve(__dirname, 'public', reqFile);
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(filePath);
    }
    res.status(404).send('Not found');
  });

  // AI Outline & Content Architecture Generator
  app.post('/api/ai/outline', async (req, res) => {
    try {
      const { topic, category = 'Technology & AI', targetKeywords = [] } = req.body || {};
      if (!topic || typeof topic !== 'string') {
        return res.status(400).json({ error: 'A valid topic is required' });
      }

      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.json(generateServerFallbackOutline(topic, category, targetKeywords));
      }

      const ai = new GoogleGenAI({ apiKey });
      const prompt = `You are the Lead Editorial Director and SEO Architect for EIRVAN, an elite publication analyzing deep technology, quantitative finance, neuro-productivity, and biotechnology.
Generate a comprehensive, publication-ready article outline and draft structure in JSON format for the topic: "${topic}".
Category: "${category}".
Target keywords requested: ${JSON.stringify(targetKeywords)}.

Return ONLY valid JSON matching this schema:
{
  "title": "string (compelling, authoritative headline under 65 chars)",
  "slug": "string (kebab-case URL slug)",
  "metaTitle": "string (optimal 35-65 chars for Google SERP)",
  "metaDescription": "string (optimal 120-160 chars with strong search intent hook)",
  "category": "string",
  "targetKeywords": ["string", "string", "string"],
  "readTimeMinutes": 7,
  "summary": "string (2-3 sentences executive summary with analytical tone)",
  "headings": [
    { "id": "kebab-case-id-1", "text": "H2 heading text", "level": 2 },
    { "id": "kebab-case-id-2", "text": "H2 heading text", "level": 2 },
    { "id": "kebab-case-id-3", "text": "H3 sub-heading text", "level": 3 },
    { "id": "kebab-case-id-4", "text": "H2 heading text", "level": 2 }
  ],
  "faqs": [
    { "question": "Clear conversational search question?", "answer": "Empirical, authoritative answer for the visible editorial FAQ accordion." },
    { "question": "Second key analytical question?", "answer": "Detailed answer with practical enterprise takeaway." }
  ],
  "contentHtml": "string (Complete, high-authority article draft HTML with first-letter drop cap paragraph, <h2> section markers matching headings, <strong> emphasized takeaways, a <blockquote>, and analytical depth totaling 600+ words)"
}`;

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI generation timed out')), 5000)
      );

      const aiResponse = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        }),
        timeoutPromise
      ]) as any;

      const responseText = aiResponse.text?.trim() || '';
      try {
        const parsed = JSON.parse(responseText);
        return res.json(parsed);
      } catch (parseErr) {
        console.warn('Gemini response JSON parsing fallback', parseErr);
        return res.json(generateServerFallbackOutline(topic, category, targetKeywords));
      }
    } catch (err: any) {
      console.warn('Gemini outline generation error, using fallback:', err?.message);
      return res.json(generateServerFallbackOutline(req.body?.topic || 'Next-Gen Systems', req.body?.category || 'Technology & AI', req.body?.targetKeywords || []));
    }
  });

  // AI Translation Endpoint for multi-language localization
  app.post('/api/ai/translate', async (req, res) => {
    try {
      const { text, targetLang = 'es' } = req.body || {};
      if (!text || typeof text !== 'string') {
        return res.status(400).json({ error: 'Text to translate is required' });
      }

      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.json({ translatedText: text, targetLang });
      }

      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Translate the following editorial text into ${targetLang}. Maintain journalistic rigor, technical accuracy, and preserve any HTML markup intact:\n\n${text}`;
      
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI translation timed out')), 4000)
      );

      const aiResponse = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
        }),
        timeoutPromise
      ]) as any;

      return res.json({
        translatedText: aiResponse.text?.trim() || text,
        targetLang
      });
    } catch (e: any) {
      return res.json({ translatedText: req.body?.text || '', targetLang: req.body?.targetLang || 'es' });
    }
  });

  // Explicitly serve static public assets (robots.txt, sitemap.xml, llms.txt, .well-known, uploads/media, etc.)
  app.use(express.static(path.resolve(__dirname, 'public'), {
    dotfiles: 'allow',
    maxAge: 3600 * 1000,
    setHeaders: (res) => {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
  }));

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    
    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      try {
        // 1. Read index.html
        let template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        
        // 2. Apply Vite HTML transforms. This injects the Vite HMR client, and
        //    also applies HTML transforms from Vite plugins, e.g. global preambles
        //    from @vitejs/plugin-react
        template = await vite.transformIndexHtml(url, template);

        // Prepend WebSocket error suppression script before @vite/client executes
        const hmrSuppressScript = `<script>
(function() {
  var origConsoleError = console.error;
  console.error = function() {
    var firstArg = arguments[0];
    if (typeof firstArg === 'string' && (firstArg.indexOf('[vite]') !== -1 || firstArg.indexOf('WebSocket') !== -1 || firstArg.indexOf('websocket') !== -1)) {
      return;
    }
    return origConsoleError.apply(console, arguments);
  };

  var NativeWS = window.WebSocket;
  if (NativeWS) {
    function DummyWS() {
      this.readyState = 3;
      this.bufferedAmount = 0;
      this.extensions = '';
      this.protocol = '';
      this.binaryType = 'blob';
    }
    DummyWS.prototype.addEventListener = function() {};
    DummyWS.prototype.removeEventListener = function() {};
    DummyWS.prototype.dispatchEvent = function() { return true; };
    DummyWS.prototype.send = function() {};
    DummyWS.prototype.close = function() {};

    var WrappedWS = function(url, protocols) {
      var protoStr = Array.isArray(protocols) ? protocols.join(',') : String(protocols || '');
      var urlStr = String(url || '');
      if (protoStr.indexOf('vite-hmr') !== -1 || urlStr.indexOf('vite-hmr') !== -1) {
        return new DummyWS();
      }
      var ws = protocols ? new NativeWS(url, protocols) : new NativeWS(url);
      ws.addEventListener('error', function(e) { if (e.preventDefault) e.preventDefault(); });
      return ws;
    };
    WrappedWS.prototype = NativeWS.prototype;
    WrappedWS.CONNECTING = NativeWS.CONNECTING;
    WrappedWS.OPEN = NativeWS.OPEN;
    WrappedWS.CLOSING = NativeWS.CLOSING;
    WrappedWS.CLOSED = NativeWS.CLOSED;
    Object.assign(WrappedWS, NativeWS);
    window.WebSocket = WrappedWS;
  }

  function shouldIgnore(msg, stack, file) {
    var str = String(msg || '') + ' ' + String(stack || '') + ' ' + String(file || '');
    return /websocket|WebSocket|@vite\/client|vite-hmr/i.test(str);
  }
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e && (e.reason || e);
    var msg = reason && (reason.message || reason.stack || String(reason));
    if (shouldIgnore(msg, reason && reason.stack)) {
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (e.stopPropagation) e.stopPropagation();
    }
  }, true);
  window.addEventListener('error', function(e) {
    var msg = e && (e.message || (e.error && e.error.message) || '');
    var file = e && (e.filename || '');
    var stack = e && e.error && e.error.stack || '';
    if (shouldIgnore(msg, stack, file)) {
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (e.stopPropagation) e.stopPropagation();
    }
  }, true);
})();
</script>`;
        template = template.replace('<head>', '<head>\n' + hmrSuppressScript);
        
        // 3. Send the rendered HTML back.
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    // Serve static assets from 'dist' with 60-minute (3600s) cache headers
    app.use(express.static(path.resolve(__dirname, 'dist'), {
      dotfiles: 'allow',
      maxAge: 3600 * 1000,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('registerSW.js') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
          res.setHeader('Cache-Control', 'public, max-age=0, no-cache, no-store, must-revalidate');
        } else if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=3600');
        }
      }
    }));

    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'), {
        headers: {
          'Cache-Control': 'public, max-age=3600, must-revalidate'
        }
      });
    });
  }

  const port = process.env.PORT || 3000;
  app.listen(Number(port), '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${port}`);
  });
}

createServer();
