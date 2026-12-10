import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_DIGITAL_PRODUCT_FILE_BYTES,
  sanitizeDigitalProductId,
  sanitizeDigitalProductSlug,
  sanitizeStorageBasename,
  validateDigitalProductBytes,
  validateDigitalProductOrderForApproval
} from './src/utils/digitalProductSecurity.js';
import {
  commitProtectedProductUpload,
  deleteProtectedProductEntries,
  readProtectedManifestSafe,
  safeUnlinkProtectedFile
} from './src/utils/protectedStorageDev.js';
import {
  PAKISTAN_PAYMENT_GATEWAYS,
  activePaymentGatewayAdapter
} from './src/services/payment-gateway.js';
import { normalizeDigitalProductRecord } from './src/data/products.js';

async function runSecurityTests() {
  console.log('=== EIRVAN DIGITAL PRODUCTS PHASE 1 SECURITY & GATEWAY SUITE ===\n');

  // 1. Valid Magic-Byte File Signatures
  const pdfOk = validateDigitalProductBytes({
    fileName: 'Architecture-Playbook.pdf',
    mimeType: 'application/pdf',
    bytes: new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj')
  });
  assert.equal(pdfOk.ok, true, 'Valid PDF magic header must be accepted');

  const pkBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  for (const [ext, mime] of [
    ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    ['zip', 'application/zip']
  ] as const) {
    const res = validateDigitalProductBytes({
      fileName: `sample.${ext}`,
      mimeType: mime,
      bytes: pkBytes
    });
    assert.equal(res.ok, true, `Valid PK container .${ext} must be accepted`);
  }

  const oleBytes = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]);
  for (const [ext, mime] of [
    ['doc', 'application/msword'],
    ['xls', 'application/vnd.ms-excel'],
    ['ppt', 'application/vnd.ms-powerpoint']
  ] as const) {
    const res = validateDigitalProductBytes({
      fileName: `legacy.${ext}`,
      mimeType: mime,
      bytes: oleBytes
    });
    assert.equal(res.ok, true, `Valid OLE container .${ext} must be accepted`);
  }

  const csvOk = validateDigitalProductBytes({
    fileName: 'benchmarks-2026.csv',
    mimeType: 'text/csv',
    bytes: new TextEncoder().encode('metric,value\nlatency_ms,42\n')
  });
  assert.equal(csvOk.ok, true, 'Clean CSV must be accepted');
  console.log('[PASS] 1. Valid signatures verified for PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX.');

  // 2. Spoofed / Malicious / Oversized Rejections
  const doubleExt = validateDigitalProductBytes({
    fileName: 'malware.php.pdf',
    mimeType: 'application/pdf',
    bytes: new TextEncoder().encode('%PDF-1.7\n')
  });
  assert.equal(doubleExt.ok, false, 'Double-extension .php.pdf must be rejected');

  const exeFile = validateDigitalProductBytes({
    fileName: 'installer.exe',
    mimeType: 'application/x-msdownload',
    bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00])
  });
  assert.equal(exeFile.ok, false, '.exe executable must be rejected');

  const htmlFile = validateDigitalProductBytes({
    fileName: 'phish.html',
    mimeType: 'text/html',
    bytes: new TextEncoder().encode('<html><script>alert(1)</script></html>')
  });
  assert.equal(htmlFile.ok, false, '.html must be rejected');

  const svgFile = validateDigitalProductBytes({
    fileName: 'xss.svg',
    mimeType: 'image/svg+xml',
    bytes: new TextEncoder().encode('<svg onload="alert(1)"/>')
  });
  assert.equal(svgFile.ok, false, '.svg active markup must be rejected');

  const mimeMismatch = validateDigitalProductBytes({
    fileName: 'report.pdf',
    mimeType: 'application/zip',
    bytes: new TextEncoder().encode('%PDF-1.7\n')
  });
  assert.equal(mimeMismatch.ok, false, 'MIME type mismatch must be rejected');

  const spoofedMagic = validateDigitalProductBytes({
    fileName: 'fake.pdf',
    mimeType: 'application/pdf',
    bytes: new TextEncoder().encode('<?php system($_GET["c"]); ?>')
  });
  assert.equal(spoofedMagic.ok, false, 'PHP script disguised as .pdf must fail magic-byte verification');

  const emptyFile = validateDigitalProductBytes({
    fileName: 'empty.pdf',
    mimeType: 'application/pdf',
    bytes: new Uint8Array(0)
  });
  assert.equal(emptyFile.ok, false, 'Empty 0-byte upload must be rejected');

  const oversized = validateDigitalProductBytes({
    fileName: 'huge.zip',
    mimeType: 'application/zip',
    bytes: { length: MAX_DIGITAL_PRODUCT_FILE_BYTES + 1 } as unknown as Uint8Array
  });
  assert.equal(oversized.ok, false, 'Files > 50 MB must be rejected');

  const csvNullBytes = validateDigitalProductBytes({
    fileName: 'bad.csv',
    mimeType: 'text/csv',
    bytes: new Uint8Array([0x61, 0x2c, 0x00, 0x62])
  });
  assert.equal(csvNullBytes.ok, false, 'CSV with null bytes must be rejected');

  const csvScript = validateDigitalProductBytes({
    fileName: 'xss.csv',
    mimeType: 'text/csv',
    bytes: new TextEncoder().encode('col1,col2\n1,<script>alert(1)</script>\n')
  });
  assert.equal(csvScript.ok, false, 'CSV with <script> injection must be rejected');
  console.log('[PASS] 2. Malicious uploads, double extensions, magic spoofs, XSS CSVs, and >50MB limits rejected.');

  // 3. Path Traversal & Slug Sanitization + Zero Private Storage Leak
  assert.equal(sanitizeDigitalProductId('../etc/passwd'), '');
  assert.equal(sanitizeDigitalProductId('foo/bar'), '');
  assert.equal(sanitizeDigitalProductId('prod_123-ABC'), 'prod_123-ABC');
  assert.equal(sanitizeDigitalProductSlug('  AI & Tax Playbook (2026)! '), 'ai-tax-playbook-2026');
  assert.equal(sanitizeStorageBasename('../../secret/shell.php'), 'shell.php');

  const normalized = normalizeDigitalProductRecord({
    id: 'prod-1',
    slug: 'prod-1',
    title: 'Sample Product',
    shortDescription: 'Desc',
    category: 'Technology',
    productType: 'pdf-guide',
    accessType: 'paid',
    price: 20,
    salePrice: 15,
    currency: 'USD',
    status: 'published',
    files: [
      {
        id: 'f1',
        fileName: 'doc.pdf',
        label: 'Doc',
        format: 'pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        isSample: false,
        isPrimary: true,
        uploadedAt: '2026-12-01T00:00:00Z',
        storageKey: 'SECRET_DISK_PATH_SHOULD_STRIP',
        sha256: 'SECRET_HASH'
      } as any
    ]
  });
  const serialized = JSON.stringify(normalized);
  assert.equal(serialized.includes('SECRET_DISK_PATH_SHOULD_STRIP'), false, 'Public product normalization must strip storageKey');
  assert.equal(serialized.includes('sha256'), false, 'Public product normalization must strip sha256');
  console.log('[PASS] 3. Path traversal rejection and public storageKey/diskPath stripping verified.');

  // 4. Payment Gateway Adapter Honesty & Pakistan Gateway Readiness
  assert.equal(activePaymentGatewayAdapter.isConfigured(), false, 'Pending gateway adapter must truthfully report unconfigured');
  const sessionRes = await activePaymentGatewayAdapter.createCheckoutSession({
    orderId: 'ord-test-1',
    product: normalized,
    customerUid: 'uid-buyer-1',
    customerEmail: 'buyer@example.com',
    returnUrl: 'https://eirvan.com/store/prod-1'
  });
  assert.equal(sessionRes.supported, false, 'Unconfigured gateway must not fake a successful checkout session');
  assert.ok(PAKISTAN_PAYMENT_GATEWAYS.some(g => g.id === 'safepay' && g.status === 'recommended'));
  assert.ok(PAKISTAN_PAYMENT_GATEWAYS.some(g => g.id === 'payfast' && g.status === 'recommended'));
  assert.ok(PAKISTAN_PAYMENT_GATEWAYS.some(g => g.id === 'lemonsqueezy' && g.status === 'deprecated'));
  console.log('[PASS] 4. Honest PendingPaymentGatewayAdapter and Pakistan gateway matrix verified.');

  // 5. Protected Directory & Firestore Rules Hardening Check
  const protectedHtaccess = fs.readFileSync(
    path.join(process.cwd(), 'public', 'protected-products', '.htaccess'),
    'utf8'
  );
  assert.ok(
    protectedHtaccess.includes('Require all denied') && protectedHtaccess.includes('Deny from all'),
    'public/protected-products/.htaccess must deny direct HTTP access for Apache 2.4 & 2.2'
  );

  const firestoreRules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
  for (const collection of [
    'match /digitalProducts/{productId}',
    'match /digitalProductPrivate/{productId}',
    'match /digitalProductOrders/{orderId}',
    'match /digitalProductDownloads/{downloadId}'
  ]) {
    assert.ok(firestoreRules.includes(collection), `firestore.rules missing rule block ${collection}`);
  }
  const fileRuleMatch = firestoreRules.match(/function isValidDigitalProductFile\(file\)\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(fileRuleMatch, 'firestore.rules must define isValidDigitalProductFile');
  assert.ok(
    fileRuleMatch[0].includes('file.keys().hasOnly') &&
      !fileRuleMatch[0].includes('storageKey') &&
      !fileRuleMatch[0].includes('diskPath'),
    'firestore.rules must enforce strict allowlist on public digital product files (excluding storageKey/diskPath)'
  );
  assert.ok(
    firestoreRules.includes('function isCustomerOrderMatchingPaidProduct(orderData)') &&
      firestoreRules.includes('matchesPublishedPaidProduct('),
    'firestore.rules must enforce server-side price/currency/paid product matching on customer order creation'
  );
  console.log('[PASS] 5. Protected storage .htaccess denial and Firestore rules constraints verified.');

  // 6. Atomic Upload Replacement, Manifest Failure Rollback & Symlink Refusal
  const tmpStorageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-protected-test-'));
  try {
    const filesDir = path.join(tmpStorageRoot, 'files');
    const manifestDir = path.join(tmpStorageRoot, 'manifest');
    const outsideVictimPath = path.join(tmpStorageRoot, 'outside-secret.txt');
    fs.writeFileSync(outsideVictimPath, 'DO_NOT_DELETE_VIA_SYMLINK');

    // Initial upload
    const v1Key = 'prod-atomic-f1-v1.pdf.dat';
    commitProtectedProductUpload({
      filesDir,
      manifestDir,
      productId: 'prod-atomic',
      fileId: 'f1',
      storageKey: v1Key,
      fileBytes: Buffer.from('%PDF-1.7 v1'),
      entry: {
        id: 'f1',
        fileName: 'guide-v1.pdf',
        storageKey: v1Key,
        sha256: 'a'.repeat(64),
        mimeType: 'application/pdf',
        sizeBytes: 11,
        isSample: false,
        isPrimary: true,
        uploadedAt: '2026-12-05T10:00:00Z'
      },
      isPrimary: true
    });
    assert.ok(fs.existsSync(path.join(filesDir, v1Key)), 'Initial v1 binary must exist');

    // Simulate manifest write failure during replacement -> MUST roll back v2 binary and keep v1 intact
    const v2FailKey = 'prod-atomic-f1-v2fail.pdf.dat';
    assert.throws(() => {
      commitProtectedProductUpload({
        filesDir,
        manifestDir,
        productId: 'prod-atomic',
        fileId: 'f1',
        replaceFileId: 'f1',
        storageKey: v2FailKey,
        fileBytes: Buffer.from('%PDF-1.7 v2-fail'),
        entry: {
          id: 'f1',
          fileName: 'guide-v2.pdf',
          storageKey: v2FailKey,
          sha256: 'b'.repeat(64),
          mimeType: 'application/pdf',
          sizeBytes: 16,
          isSample: false,
          isPrimary: true,
          uploadedAt: '2026-12-05T10:01:00Z'
        },
        isPrimary: true,
        manifestWriter: () => {
          throw new Error('Simulated disk full on manifest write');
        }
      });
    }, /Simulated disk full/);

    assert.equal(fs.existsSync(path.join(filesDir, v2FailKey)), false, 'Failed replacement must roll back new v2 binary');
    assert.ok(fs.existsSync(path.join(filesDir, v1Key)), 'Failed replacement must preserve prior valid v1 binary');
    const manifestAfterFail = readProtectedManifestSafe(path.join(manifestDir, 'prod-atomic.json'), 'prod-atomic');
    assert.equal(manifestAfterFail.files[0].storageKey, v1Key, 'Failed replacement must keep prior manifest intact');

    // Successful replacement -> writes v3, updates manifest, then deletes v1
    const v3OkKey = 'prod-atomic-f1-v3ok.pdf.dat';
    const replaceOk = commitProtectedProductUpload({
      filesDir,
      manifestDir,
      productId: 'prod-atomic',
      fileId: 'f1',
      replaceFileId: 'f1',
      storageKey: v3OkKey,
      fileBytes: Buffer.from('%PDF-1.7 v3-ok'),
      entry: {
        id: 'f1',
        fileName: 'guide-v3.pdf',
        storageKey: v3OkKey,
        sha256: 'c'.repeat(64),
        mimeType: 'application/pdf',
        sizeBytes: 14,
        isSample: false,
        isPrimary: true,
        uploadedAt: '2026-12-05T10:02:00Z'
      },
      isPrimary: true
    });
    assert.deepEqual(replaceOk.deletedOldKeys, [v1Key], 'Successful replacement must clean up superseded binary');
    assert.equal(fs.existsSync(path.join(filesDir, v1Key)), false, 'Superseded v1 binary must be removed after commit');
    assert.ok(fs.existsSync(path.join(filesDir, v3OkKey)), 'Committed v3 binary must exist');

    // Symlink deletion refusal
    const symlinkKey = 'prod-sym-evil.pdf.dat';
    const symlinkPath = path.join(filesDir, symlinkKey);
    fs.symlinkSync(outsideVictimPath, symlinkPath);
    assert.throws(
      () => safeUnlinkProtectedFile(symlinkPath, filesDir),
      /symbolic link/i,
      'safeUnlinkProtectedFile must explicitly refuse symbolic links'
    );
    assert.equal(fs.readFileSync(outsideVictimPath, 'utf8'), 'DO_NOT_DELETE_VIA_SYMLINK');

    // Manifest deletion flow refuses symlink target in deleteAll
    fs.writeFileSync(
      path.join(manifestDir, 'prod-sym.json'),
      JSON.stringify({
        productId: 'prod-sym',
        updatedAt: '2026-12-05T10:03:00Z',
        files: [
          {
            id: 'fsym',
            fileName: 'sym.pdf',
            storageKey: symlinkKey,
            sha256: 'd'.repeat(64),
            mimeType: 'application/pdf',
            sizeBytes: 10,
            isSample: false,
            isPrimary: true,
            uploadedAt: '2026-12-05T10:03:00Z'
          }
        ]
      })
    );
    assert.throws(
      () =>
        deleteProtectedProductEntries({
          filesDir,
          manifestDir,
          productId: 'prod-sym',
          deleteAll: true
        }),
      /symbolic link/i,
      'deleteProtectedProductEntries must refuse deleting symlinked protected file'
    );
    console.log('[PASS] 6. Atomic upload rollback, safe replacement cleanup, and symlink refusal verified.');
  } finally {
    fs.rmSync(tmpStorageRoot, { recursive: true, force: true });
  }

  // 7. Manual Order Approval Price & Currency Validation
  const validOrder = {
    id: 'ord-check-1',
    productId: 'prod-1',
    productSlug: 'prod-1',
    productTitle: 'Sample Product',
    customerUid: 'cust-1',
    customerEmail: 'buyer@example.com',
    amount: 15, // matches salePrice 15
    currency: 'USD' as const,
    status: 'pending' as const,
    gatewayProvider: 'gateway-pending',
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  };
  assert.deepEqual(
    validateDigitalProductOrderForApproval(validOrder, normalized),
    { valid: true, expectedAmount: 15 },
    'Valid order matching effective sale price must pass validation'
  );
  assert.equal(
    validateDigitalProductOrderForApproval({ ...validOrder, amount: 1 }, normalized).valid,
    false,
    'Underpaid order amount must fail approval validation'
  );
  assert.equal(
    validateDigitalProductOrderForApproval({ ...validOrder, currency: 'PKR' }, normalized).valid,
    false,
    'Currency mismatch must fail approval validation'
  );
  assert.equal(
    validateDigitalProductOrderForApproval(validOrder, { ...normalized, accessType: 'free', price: 0 }).valid,
    false,
    'Free product order must fail paid approval validation'
  );
  assert.equal(
    validateDigitalProductOrderForApproval(validOrder, null).valid,
    false,
    'Missing catalog product must fail approval validation'
  );
  console.log('[PASS] 7. Admin manual order approval validation against catalog price/currency verified.');

  // 8. PHP & Firebase Auth Source Hardening Static Verification
  const firebaseAuthPhp = fs.readFileSync(path.join(process.cwd(), 'public', 'api', 'lib', 'firebase-auth.php'), 'utf8');
  assert.equal(firebaseAuthPhp.includes("'/tmp/"), false, 'firebase-auth.php must not store cert cache in shared /tmp');
  assert.ok(firebaseAuthPhp.includes('eirvanGetSecureCertCacheDir'), 'firebase-auth.php must use protected cache dir');
  assert.ok(firebaseAuthPhp.includes('is_link('), 'firebase-auth.php must guard against symlinked cache files');

  const productSecPhp = fs.readFileSync(path.join(process.cwd(), 'public', 'api', 'lib', 'product-security.php'), 'utf8');
  assert.ok(productSecPhp.includes('eirvanWithProductLock'), 'product-security.php must enforce per-product flock locking');
  assert.ok(productSecPhp.includes('eirvanStageValidatedUploadStream'), 'product-security.php must stream uploads in chunks');
  assert.ok(productSecPhp.includes('eirvanAppendBoundedDownloadLog'), 'product-security.php must rotate bounded download logs');

  const productUploadPhp = fs.readFileSync(path.join(process.cwd(), 'public', 'api', 'product-upload.php'), 'utf8');
  assert.ok(productUploadPhp.includes('UPLOAD_ERR_INI_SIZE'), 'product-upload.php must handle PHP multipart upload error codes');
  assert.ok(productUploadPhp.includes('rename($tmpPath, $targetPath)'), 'product-upload.php must stage and rename uploaded binaries atomically');

  const productDeletePhp = fs.readFileSync(path.join(process.cwd(), 'public', 'api', 'product-file-delete.php'), 'utf8');
  assert.ok(productDeletePhp.includes('is_link('), 'product-file-delete.php must refuse symlink deletion');
  assert.ok(productDeletePhp.includes('http_response_code(500)'), 'product-file-delete.php must surface disk delete errors instead of swallowing');

  console.log('[PASS] 8. PHP hardening static checks (cert cache, flock, upload streaming, symlink guard, log rotation) verified.');
  console.log('\nALL 8 DIGITAL PRODUCTS SECURITY CHECKS PASSED (PHP runtime execution requires IONOS/PHP binary).');
}

runSecurityTests().catch(err => {
  console.error('[SECURITY TEST FAILURE]', err);
  process.exit(1);
});
