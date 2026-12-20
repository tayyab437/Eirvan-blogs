import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  AUTHORIZED_ADMIN_EMAILS,
  AdminUser,
  SUPER_ADMIN_EMAILS,
  canAccessAnalytics,
  canAccessMonetization,
  canAccessTechnicalSeo,
  canDeleteArticle,
  canDeleteCategoriesAndAuthors,
  canDeleteMedia,
  canDeletePublishedArticles,
  canManageAdmins,
  canManageMedia,
  canModerateCommunity,
  canPublishArticles,
  canUploadMedia,
  isValidAdminEmailFormat,
  normalizeAdminEmail,
  normalizeCanonicalAdminRole
} from './src/services/auth-service.js';
import { registerMediaRoutes, resolveStaffAccessFromFirestore } from './server.js';
import { READER_FIREBASE_APP_NAME } from './src/services/firebase-config.js';
import {
  applyAuthorizedApproval,
  getDynamicAuthorizedReviewersMeta,
  isAuthorizedReviewerEmail,
  removeDynamicAuthorizedReviewerMeta,
  setDynamicAuthorizedReviewersMeta,
  upsertDynamicAuthorizedReviewerMeta,
  validateEditorialApproval
} from './src/utils/editorialApproval.js';
import {
  CATEGORY_HUBS,
  DEFAULT_CATEGORY_HUBS,
  findCategoryHubBySlugInList,
  findCategoryHubForArticle,
  normalizeCategoryName,
  setActiveCategoryHubs
} from './src/data/categories.js';
import { buildRouteHeadMetadata, isPublicPublishedArticle } from './src/utils/seo.js';
import { generateSitemapXml } from './src/utils/sitemap.js';
import { SEED_ARTICLES } from './src/data/seedArticles.js';
import { generateStaticSeoSite } from './scripts/build-static-seo.js';
import { CategoryHubConfig } from './src/types/blog.js';

const ROOT_DIR = process.cwd();

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

async function runStage1P0Verification() {
  console.log('=== EIRVAN STAGE 1 P0 VERIFICATION SUITE ===\n');

  // ---------------------------------------------------------------------------
  // P0-A: Admin Authorization, Role Hierarchy, UID Binding, Isolation & Server Auth
  // ---------------------------------------------------------------------------
  assert.ok(SUPER_ADMIN_EMAILS.includes('ashfaqtayyab318@gmail.com'));
  assert.ok(AUTHORIZED_ADMIN_EMAILS.includes('admin@eirvan.com'));
  assert.equal(normalizeAdminEmail('  Admin@Eirvan.com '), 'admin@eirvan.com');
  assert.equal(isValidAdminEmailFormat('valid.editor@eirvan.com'), true);
  assert.equal(isValidAdminEmailFormat('bad..email@eirvan.com'), false);
  assert.equal(normalizeCanonicalAdminRole('editor', 'editor@eirvan.com'), 'editor');
  assert.equal(normalizeCanonicalAdminRole('admin_editor', 'desk-lead@eirvan.com'), 'admin_editor');
  assert.equal(normalizeCanonicalAdminRole('admin', 'admin@eirvan.com'), 'admin');
  assert.equal(normalizeCanonicalAdminRole('editor', 'ashfaqtayyab318@gmail.com'), 'super_admin');
  assert.equal(normalizeCanonicalAdminRole('admin_editor', 'ashfaqtayyab318@gmail.com'), 'super_admin');

  const superAdminUser: AdminUser = {
    uid: 'uid-super-1',
    email: 'ashfaqtayyab318@gmail.com',
    emailVerified: true,
    role: 'Super Administrator',
    canonicalRole: 'super_admin',
    canPublish: true,
    canManageMedia: true,
    accessStatus: 'active',
    uidBound: true,
    isSuperAdmin: true,
    verifiedInAdmins: true,
    displayName: 'Ashfaq Tayyab'
  };
  const regularAdminUser: AdminUser = {
    uid: 'uid-admin-1',
    email: 'admin@eirvan.com',
    emailVerified: true,
    role: 'Authorized Administrator',
    canonicalRole: 'admin',
    canPublish: true,
    canManageMedia: true,
    accessStatus: 'active',
    uidBound: true,
    isSuperAdmin: false,
    verifiedInAdmins: true,
    displayName: 'Staff Admin'
  };
  const adminEditorUser: AdminUser = {
    uid: 'uid-admin-editor-1',
    email: 'desk-lead@eirvan.com',
    emailVerified: true,
    role: 'Admin Editor',
    canonicalRole: 'admin_editor',
    canPublish: true,
    canManageMedia: true,
    accessStatus: 'active',
    uidBound: true,
    isSuperAdmin: false,
    verifiedInAdmins: true,
    displayName: 'Desk Lead'
  };
  const editorWithPublish: AdminUser = {
    uid: 'uid-editor-pub',
    email: 'senior-editor@eirvan.com',
    emailVerified: true,
    role: 'Editorial Reviewer',
    canonicalRole: 'editor',
    canPublish: true,
    canManageMedia: false,
    accessStatus: 'active',
    uidBound: true,
    isSuperAdmin: false,
    verifiedInAdmins: true,
    displayName: 'Senior Editor'
  };
  const editorDraftOnly: AdminUser = {
    ...editorWithPublish,
    uid: 'uid-editor-draft',
    email: 'junior-editor@eirvan.com',
    canPublish: false,
    canManageMedia: false
  };
  const editorMediaOnly: AdminUser = {
    ...editorDraftOnly,
    uid: 'uid-editor-media',
    email: 'media-editor@eirvan.com',
    canPublish: false,
    canManageMedia: true
  };
  const editorUploadOnly: AdminUser = {
    ...editorDraftOnly,
    uid: 'uid-editor-upload',
    email: 'upload-editor@eirvan.com',
    canPublish: false,
    canManageMedia: false,
    canUploadMedia: true
  };
  const revokedAdminUser: AdminUser = {
    ...regularAdminUser,
    accessStatus: 'revoked'
  };
  const revokedAdminEditorUser: AdminUser = {
    ...adminEditorUser,
    accessStatus: 'revoked'
  };
  const unverifiedAdminUser: AdminUser = {
    ...superAdminUser,
    emailVerified: false
  };
  const unverifiedAdminEditorUser: AdminUser = {
    ...adminEditorUser,
    emailVerified: false
  };

  assert.equal(canManageAdmins(superAdminUser), true);
  assert.equal(canManageAdmins(regularAdminUser), false);
  assert.equal(canManageAdmins(adminEditorUser), false);
  assert.equal(canManageAdmins(editorWithPublish), false);
  assert.equal(canAccessMonetization(superAdminUser), true);
  assert.equal(canAccessMonetization(regularAdminUser), true);
  assert.equal(canAccessMonetization(adminEditorUser), false);
  assert.equal(canAccessMonetization(editorWithPublish), false);
  assert.equal(canModerateCommunity(adminEditorUser), false);
  assert.equal(canModerateCommunity(editorWithPublish), false);
  assert.equal(canAccessAnalytics(adminEditorUser), false);
  assert.equal(canAccessAnalytics(editorWithPublish), false);
  assert.equal(canAccessTechnicalSeo(adminEditorUser), false);
  assert.equal(canAccessTechnicalSeo(editorWithPublish), false);
  assert.equal(canPublishArticles(superAdminUser), true);
  assert.equal(canPublishArticles(regularAdminUser), true);
  assert.equal(canPublishArticles(adminEditorUser), true);
  assert.equal(canPublishArticles(editorWithPublish), true);
  assert.equal(canPublishArticles(editorDraftOnly), false);
  assert.equal(canPublishArticles(revokedAdminUser), false);
  assert.equal(canPublishArticles(revokedAdminEditorUser), false);
  assert.equal(canPublishArticles(unverifiedAdminUser), false);
  assert.equal(canPublishArticles(unverifiedAdminEditorUser), false);
  assert.equal(canAccessMonetization(revokedAdminUser), false);
  assert.equal(canAccessMonetization(revokedAdminEditorUser), false);

  // Published article deletion & category/author deletion boundaries
  assert.equal(canDeletePublishedArticles(superAdminUser), true);
  assert.equal(canDeletePublishedArticles(regularAdminUser), true);
  assert.equal(canDeletePublishedArticles(adminEditorUser), false);
  assert.equal(canDeletePublishedArticles(editorWithPublish), false);
  assert.equal(canDeleteArticle(superAdminUser, 'published'), true);
  assert.equal(canDeleteArticle(regularAdminUser, 'published'), true);
  assert.equal(canDeleteArticle(adminEditorUser, 'published'), false);
  assert.equal(canDeleteArticle(adminEditorUser, 'approved'), false);
  assert.equal(canDeleteArticle(adminEditorUser, 'scheduled'), false);
  assert.equal(canDeleteArticle(adminEditorUser, 'draft'), true);
  assert.equal(canDeleteArticle(adminEditorUser, 'in_review'), true);
  assert.equal(canDeleteArticle(adminEditorUser, 'archived'), true);
  assert.equal(canDeleteArticle(revokedAdminEditorUser, 'draft'), false);
  assert.equal(canDeleteCategoriesAndAuthors(superAdminUser), true);
  assert.equal(canDeleteCategoriesAndAuthors(regularAdminUser), true);
  assert.equal(canDeleteCategoriesAndAuthors(adminEditorUser), false);
  assert.equal(canDeleteCategoriesAndAuthors(editorWithPublish), false);
  assert.equal(canDeleteCategoriesAndAuthors(revokedAdminUser), false);

  // Media listing/uploading and deletion boundaries: canPublish NEVER grants media access to editors
  assert.equal(canManageMedia(superAdminUser), true);
  assert.equal(canManageMedia(regularAdminUser), true);
  assert.equal(canManageMedia(adminEditorUser), true);
  assert.equal(canManageMedia(editorWithPublish), false);
  assert.equal(canManageMedia(editorDraftOnly), false);
  assert.equal(canManageMedia(editorMediaOnly), true);
  assert.equal(canManageMedia(editorUploadOnly), false);
  assert.equal(canUploadMedia(editorUploadOnly), true);
  assert.equal(canUploadMedia(editorWithPublish), false);
  assert.equal(canManageMedia(revokedAdminEditorUser), false);
  assert.equal(canUploadMedia(revokedAdminEditorUser), false);
  assert.equal(canDeleteMedia(superAdminUser), true);
  assert.equal(canDeleteMedia(regularAdminUser), true);
  assert.equal(canDeleteMedia(adminEditorUser), false);
  assert.equal(canDeleteMedia(editorWithPublish), false);
  assert.equal(canDeleteMedia(editorMediaOnly), false);
  assert.equal(canDeleteMedia(editorDraftOnly), false);
  assert.equal(canDeleteMedia(revokedAdminEditorUser), false);
  assert.equal(canDeleteMedia(unverifiedAdminEditorUser), false);
  assert.equal(canDeleteMedia(revokedAdminUser), false);
  assert.equal(canDeleteMedia(null), false);

  // Revocation metadata overrides dynamic & static editorial approval immediately
  try {
    setDynamicAuthorizedReviewersMeta([
      {
        email: 'editor-active@eirvan.com',
        uid: 'uid-ed-active',
        role: 'editor',
        canPublish: true,
        status: 'active'
      },
      {
        email: 'admin@eirvan.com',
        uid: 'uid-revoked-admin',
        role: 'admin',
        canPublish: true,
        status: 'revoked'
      }
    ]);

    const approvedByActiveEditor = applyAuthorizedApproval(
      {
        ...SEED_ARTICLES[0],
        status: 'published' as const
      },
      {
        uid: 'uid-ed-active',
        email: 'editor-active@eirvan.com',
        emailVerified: true,
        displayName: 'Active Reviewer',
        role: 'Editorial Reviewer',
        verifiedInAdmins: true
      },
      '2026-11-15T10:00:00Z'
    );
    assert.equal(
      validateEditorialApproval(approvedByActiveEditor, { nowMs: Date.parse('2026-11-15T10:05:00Z') }).valid,
      true
    );

    assert.throws(
      () =>
        applyAuthorizedApproval(
          { ...SEED_ARTICLES[0], status: 'published' as const },
          {
            uid: 'uid-revoked-admin',
            email: 'admin@eirvan.com',
            emailVerified: true,
            displayName: 'Revoked Admin'
          }
        ),
      /Editorial Approval Denied/
    );

    const forgedPostRevoke = {
      ...approvedByActiveEditor,
      approval: {
        ...approvedByActiveEditor.approval!,
        reviewerEmail: 'admin@eirvan.com',
        reviewerUid: 'uid-revoked-admin',
        reviewerName: 'Revoked Admin'
      },
      reviewer: {
        ...approvedByActiveEditor.reviewer!,
        email: 'admin@eirvan.com',
        uid: 'uid-revoked-admin',
        name: 'Revoked Admin'
      }
    };
    const revokedValidation = validateEditorialApproval(forgedPostRevoke, {
      nowMs: Date.parse('2026-11-15T10:05:00Z')
    });
    assert.equal(revokedValidation.valid, false);
    assert.ok(revokedValidation.missingFields.includes('revokedReviewer'));

    // Upserting revocation/restoration for one reviewer must NOT wipe other active dynamic reviewers
    upsertDynamicAuthorizedReviewerMeta({
      email: 'second-active@eirvan.com',
      uid: 'uid-ed-second',
      role: 'editor',
      canPublish: true,
      status: 'active'
    });
    upsertDynamicAuthorizedReviewerMeta({
      email: 'editor-active@eirvan.com',
      uid: 'uid-ed-active',
      role: 'editor',
      canPublish: true,
      status: 'revoked'
    });
    assert.equal(isAuthorizedReviewerEmail('editor-active@eirvan.com'), false);
    assert.equal(isAuthorizedReviewerEmail('second-active@eirvan.com'), true);
    assert.equal(getDynamicAuthorizedReviewersMeta().length >= 2, true);

    upsertDynamicAuthorizedReviewerMeta({
      email: 'editor-active@eirvan.com',
      uid: 'uid-ed-active',
      role: 'editor',
      canPublish: true,
      status: 'active'
    });
    assert.equal(isAuthorizedReviewerEmail('editor-active@eirvan.com'), true);

    removeDynamicAuthorizedReviewerMeta('second-active@eirvan.com', 'uid-ed-second');
    assert.equal(isAuthorizedReviewerEmail('second-active@eirvan.com'), false);
  } finally {
    setDynamicAuthorizedReviewersMeta([]);
  }

  // Secondary Firebase instance isolation verification
  assert.equal(READER_FIREBASE_APP_NAME, 'eirvan-reader');
  const readerAuthSrc = readWorkspaceFile('src/services/reader-auth-service.ts');
  const readerLibSrc = readWorkspaceFile('src/services/reader-library-service.ts');
  const commentsSrc = readWorkspaceFile('src/services/comments-service.ts');
  const checkoutSrc = readWorkspaceFile('src/components/CheckoutView.tsx');
  assert.ok(readerAuthSrc.includes('getReaderFirebaseAuth') && readerAuthSrc.includes('getReaderFirebaseDB'));
  assert.ok(readerLibSrc.includes('getReaderFirebaseDB'));
  assert.ok(commentsSrc.includes('getReaderFirebaseDB'));
  assert.ok(checkoutSrc.includes('getReaderFirebaseAuth'));

  // Firestore rules, auth-service, server.ts & PHP security header invariants
  const rulesSrc = readWorkspaceFile('firestore.rules');
  assert.ok(rulesSrc.includes('function isStaffExplicitlyRevoked(uid, emailLower)'));
  assert.ok(rulesSrc.includes('function hasStaffUidMismatch(uid, emailLower)'));
  assert.ok(rulesSrc.includes('function isSuperAdmin()'));
  assert.ok(rulesSrc.includes('function canStaffPublish()'));
  assert.ok(rulesSrc.includes('match /adminUsers/{uid}'));
  assert.ok(rulesSrc.includes('match /adminEmails/{adminEmail}'));
  assert.ok(rulesSrc.includes("(!('uid' in existing()) || existing().uid == '' || existing().uid == request.auth.uid)"));
  assert.ok(
    rulesSrc.includes("!(oldData.status in ['approved', 'scheduled', 'published'])") &&
      rulesSrc.includes('canStaffPublish()'),
    'firestore.rules must block canPublish:false editors from updating or unpublishing approved/scheduled/published articles'
  );

  const authServiceSrc = readWorkspaceFile('src/services/auth-service.ts');
  assert.ok(authServiceSrc.includes("denialReason: 'revoked'"));
  assert.ok(authServiceSrc.includes("denialReason: 'uid_mismatch'"));
  assert.ok(authServiceSrc.includes("denialReason: 'unverified_email'"));
  assert.ok(
    /if\s*\(\s*!superAdmin\s*\)\s*\{\s*return\s*\{\s*admin:\s*null,\s*denialReason:\s*'unauthorized'\s*\}/.test(
      authServiceSrc
    ),
    'auth-service.ts must fail closed for non-super-admins when Firestore lookup errors'
  );

  const adminDashboardSrc = readWorkspaceFile('src/components/admin/AdminDashboard.tsx');
  assert.ok(
    adminDashboardSrc.includes('authorizedEmails: activeAuthorizedReviewerEmails'),
    'AdminDashboard handleSaveArticle must filter authorizedEmails via activeAuthorizedReviewerEmails'
  );
  assert.ok(
    adminDashboardSrc.includes('!canPublishArticles(adminUser)'),
    'AdminDashboard persistUpdatedToolsForArticle must enforce canPublishArticles'
  );

  const serverSrc = readWorkspaceFile('server.ts');
  assert.ok(serverSrc.includes('X-Robots-Tag') && serverSrc.includes('noindex, nofollow'));
  assert.ok(serverSrc.includes('Cache-Control') && serverSrc.includes('no-store'));
  assert.ok(serverSrc.includes('resolveStaffAccessFromFirestore'));
  assert.ok(serverSrc.includes('adminUsers') && serverSrc.includes('adminEmails'));
  assert.ok(
    serverSrc.includes('userRes.status !== 200 && userRes.status !== 404') &&
      serverSrc.includes('emailRes.status !== 200 && emailRes.status !== 404'),
    'server.ts must fail closed on non-200/non-404 Firestore staff lookups'
  );

  const phpAuthSrc = readWorkspaceFile('public/api/lib/firebase-auth.php');
  assert.ok(phpAuthSrc.includes('eirvanResolveStaffAccess'));
  assert.ok(phpAuthSrc.includes('eirvanRequireVerifiedAdmin'));
  assert.ok(phpAuthSrc.includes('adminUsers'));
  assert.ok(phpAuthSrc.includes('adminEmails'));
  assert.ok(phpAuthSrc.includes('revoked'));
  assert.ok(
    phpAuthSrc.includes("\$userRes['status'] !== 200 && \$userRes['status'] !== 404") &&
      phpAuthSrc.includes("\$emailRes['status'] !== 200 && \$emailRes['status'] !== 404"),
    'firebase-auth.php must fail closed on non-200/non-404 Firestore staff lookups'
  );

  const phpMediaSecSrc = readWorkspaceFile('public/api/lib/media-security.php');
  assert.ok(
    phpMediaSecSrc.includes('no-store') && phpMediaSecSrc.includes('X-Robots-Tag'),
    'public/api/lib/media-security.php must enforce no-store and X-Robots-Tag headers'
  );

  for (const phpAdminEndpoint of [
    'public/api/upload.php',
    'public/api/list.php',
    'public/api/delete.php',
    'public/api/product-upload.php',
    'public/api/product-file-delete.php',
    'public/api/product-download.php'
  ]) {
    const src = readWorkspaceFile(phpAdminEndpoint);
    const hasHeaders =
      (src.includes('no-store') && src.includes('X-Robots-Tag')) ||
      (src.includes('media-security.php') && src.includes('eirvanSendMediaSecurityHeaders('));
    assert.ok(
      hasHeaders,
      `${phpAdminEndpoint} must enforce no-store and X-Robots-Tag headers`
    );
    assert.ok(
      src.includes('firebase-auth.php'),
      `${phpAdminEndpoint} must verify admin/user auth through firebase-auth.php`
    );
  }

  // admin_editor checks across UI, services, Node server, PHP, rules, blueprint, and firebase.json
  assert.ok(adminDashboardSrc.includes('canDeleteArticle(adminUser, art.status)'));
  assert.ok(adminDashboardSrc.includes('canDeleteCategoriesAndAuthors(adminUser)'));
  assert.ok(adminDashboardSrc.includes('canDeleteMedia(adminUser)') && adminDashboardSrc.includes('hasMediaDeletePermission'));
  assert.ok(adminDashboardSrc.includes('value="admin_editor"'));
  const fbAdminSrc = readWorkspaceFile('src/services/firebase-admin.ts');
  assert.ok(fbAdminSrc.includes('canDeletePublishedArticles(currentAdminUser)'));
  assert.ok(fbAdminSrc.includes('canDeleteCategoriesAndAuthors(currentAdminUser)'));
  assert.ok(fbAdminSrc.includes('canDeleteMedia(currentAdminUser)'));
  assert.ok(phpAuthSrc.includes("'admin_editor'") && phpAuthSrc.includes("'canManageMedia'"));
  assert.ok(
    readWorkspaceFile('public/api/upload.php').includes('eirvanRequireMediaUploadAccess($cfg)') &&
      readWorkspaceFile('public/api/lib/media-security.php').includes("'admin_editor'")
  );
  assert.ok(readWorkspaceFile('public/api/list.php').includes('eirvanRequireMediaListAccess($cfg)'));
  assert.ok(readWorkspaceFile('public/api/delete.php').includes('eirvanRequireVerifiedAdmin($cfg)'));
  assert.ok(readWorkspaceFile('public/api/newsletter.php').includes('eirvanRequireVerifiedAdmin($cfg)'));
  assert.ok(rulesSrc.includes("'admin_editor'") && rulesSrc.includes('allow delete: if isActiveFullAdmin() && isValidId(categoryId)'));
  assert.ok(rulesSrc.includes('allow delete: if isActiveFullAdmin() && isValidId(authorId)'));
  assert.ok(rulesSrc.includes('allow delete: if isActiveFullAdmin() && isValidId(mediaId)'));

  const firebaseJson = JSON.parse(readWorkspaceFile('firebase.json'));
  assert.equal(
    firebaseJson.firestore?.database,
    'ai-studio-chroniclepulsehi-83a4c935-1a54-4a94-a27b-02d2985db02d',
    'firebase.json must explicitly bind Firestore CLI deployments to the named production database'
  );
  assert.equal(firebaseJson.firestore?.rules, 'firestore.rules');
  assert.equal(firebaseJson.firestore?.indexes, undefined);

  const blueprintJson = JSON.parse(readWorkspaceFile('firebase-blueprint.json'));
  assert.ok(blueprintJson.entities?.AdminEmailAccess?.properties?.role?.enum?.includes('admin_editor'));
  assert.ok(blueprintJson.entities?.AdminUserAccess?.properties?.role?.enum?.includes('admin_editor'));
  assert.ok(blueprintJson.entities?.EditorialReviewer?.properties?.role?.enum?.includes('admin_editor'));

  const htaccessSrc = readWorkspaceFile('public/.htaccess');
  assert.ok(
    htaccessSrc.includes('<Files "firebase-public-config.json">') && htaccessSrc.includes('Require all denied'),
    'public/.htaccess must block direct HTTP access to /api/firebase-public-config.json'
  );
  assert.ok(
    serverSrc.includes("app.use('/api/firebase-public-config.json'"),
    'server.ts must mirror Apache 403 blocking for /api/firebase-public-config.json'
  );
  assert.equal(
    /fetch\([^)]*firebase-public-config\.json/.test(readWorkspaceFile('src/App.tsx')),
    false,
    'Frontend must never fetch /api/firebase-public-config.json over HTTP'
  );

  // Runtime test of server.ts resolveStaffAccessFromFirestore across admin_editor, full admin, editor, revocation, mismatch & network failure
  const originalFetch = globalThis.fetch;
  try {
    const mockFirestoreStaff = (
      userDoc: { status: number; fields?: Record<string, any> },
      emailDoc: { status: number; fields?: Record<string, any> }
    ) => {
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes('/adminUsers/')) {
          return new Response(userDoc.fields ? JSON.stringify({ fields: userDoc.fields }) : '{}', {
            status: userDoc.status,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        if (url.includes('/adminEmails/')) {
          return new Response(emailDoc.fields ? JSON.stringify({ fields: emailDoc.fields }) : '{}', {
            status: emailDoc.status,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return new Response('{}', { status: 404 });
      }) as typeof fetch;
    };

    // 1. Active admin_editor via adminUsers
    mockFirestoreStaff(
      {
        status: 200,
        fields: {
          email: { stringValue: 'ae@eirvan.com' },
          role: { stringValue: 'admin_editor' },
          status: { stringValue: 'active' },
          canPublish: { booleanValue: false }
        }
      },
      { status: 404 }
    );
    const aeFromUsers = await resolveStaffAccessFromFirestore('p', 'd', 'uid_ae', 'ae@eirvan.com', false, 'tok');
    assert.deepEqual(aeFromUsers, { canonicalRole: 'admin_editor', canPublish: true, canManageMedia: true, canUploadMedia: true });

    // 2. Invited admin_editor via adminEmails
    mockFirestoreStaff(
      { status: 404 },
      {
        status: 200,
        fields: {
          email: { stringValue: 'ae-inv@eirvan.com' },
          role: { stringValue: 'admin_editor' },
          status: { stringValue: 'invited' }
        }
      }
    );
    const aeFromEmails = await resolveStaffAccessFromFirestore('p', 'd', 'uid_ae2', 'ae-inv@eirvan.com', false, 'tok');
    assert.deepEqual(aeFromEmails, { canonicalRole: 'admin_editor', canPublish: true, canManageMedia: true, canUploadMedia: true });

    // 2b. Editor with canPublish: true does NOT get canManageMedia or canUploadMedia unless explicitly granted
    mockFirestoreStaff(
      {
        status: 200,
        fields: {
          email: { stringValue: 'ed-pub@eirvan.com' },
          role: { stringValue: 'editor' },
          status: { stringValue: 'active' },
          canPublish: { booleanValue: true }
        }
      },
      { status: 404 }
    );
    assert.deepEqual(
      await resolveStaffAccessFromFirestore('p', 'd', 'uid_ed_pub', 'ed-pub@eirvan.com', false, 'tok'),
      { canonicalRole: 'editor', canPublish: true, canManageMedia: false, canUploadMedia: false }
    );

    mockFirestoreStaff(
      {
        status: 200,
        fields: {
          email: { stringValue: 'ed-media@eirvan.com' },
          role: { stringValue: 'editor' },
          status: { stringValue: 'active' },
          canPublish: { booleanValue: false },
          canManageMedia: { booleanValue: true }
        }
      },
      { status: 404 }
    );
    assert.deepEqual(
      await resolveStaffAccessFromFirestore('p', 'd', 'uid_ed_media', 'ed-media@eirvan.com', false, 'tok'),
      { canonicalRole: 'editor', canPublish: false, canManageMedia: true, canUploadMedia: true }
    );

    mockFirestoreStaff(
      {
        status: 200,
        fields: {
          email: { stringValue: 'ed-upload@eirvan.com' },
          role: { stringValue: 'editor' },
          status: { stringValue: 'active' },
          canPublish: { booleanValue: false },
          canManageMedia: { booleanValue: false },
          canUploadMedia: { booleanValue: true }
        }
      },
      { status: 404 }
    );
    assert.deepEqual(
      await resolveStaffAccessFromFirestore('p', 'd', 'uid_ed_upload', 'ed-upload@eirvan.com', false, 'tok'),
      { canonicalRole: 'editor', canPublish: false, canManageMedia: false, canUploadMedia: true }
    );

    // 2c. Unexpected status (suspended) fails closed even if static admin email or custom claim exists
    mockFirestoreStaff(
      {
        status: 200,
        fields: {
          email: { stringValue: 'admin@eirvan.com' },
          role: { stringValue: 'admin' },
          status: { stringValue: 'suspended' }
        }
      },
      { status: 404 }
    );
    assert.equal(await resolveStaffAccessFromFirestore('p', 'd', 'uid_susp', 'admin@eirvan.com', true, 'tok'), null);

    // 3. Revoked admin_editor denied immediately
    mockFirestoreStaff(
      {
        status: 200,
        fields: {
          email: { stringValue: 'ae@eirvan.com' },
          role: { stringValue: 'admin_editor' },
          status: { stringValue: 'revoked' }
        }
      },
      { status: 404 }
    );
    assert.equal(await resolveStaffAccessFromFirestore('p', 'd', 'uid_ae', 'ae@eirvan.com', false, 'tok'), null);

    // 4. UID mismatch fails closed
    mockFirestoreStaff(
      { status: 404 },
      {
        status: 200,
        fields: {
          email: { stringValue: 'ae@eirvan.com' },
          uid: { stringValue: 'real_uid' },
          role: { stringValue: 'admin_editor' },
          status: { stringValue: 'active' }
        }
      }
    );
    assert.equal(await resolveStaffAccessFromFirestore('p', 'd', 'hijack_uid', 'ae@eirvan.com', false, 'tok'), null);

    // 5. Upstream 500 error fails closed
    mockFirestoreStaff({ status: 500 }, { status: 404 });
    assert.equal(await resolveStaffAccessFromFirestore('p', 'd', 'uid_ae', 'ae@eirvan.com', false, 'tok'), null);

    // 6. Runtime Express HTTP /api/media/* tests (upload, list/select, delete denial & full-admin deletion)
    const tmpMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-media-rbac-'));
    const publishedHeroFilename = 'published-hero-1765000000-abc123.webp';
    fs.writeFileSync(path.join(tmpMediaDir, publishedHeroFilename), Buffer.from('WEBPVP8X-PUBLISHED-HERO'));

    const tokenClaims: Record<
      string,
      { uid: string; email: string; email_verified: boolean; admin?: boolean }
    > = {
      'tok-super': { uid: 'uid-super', email: 'ashfaqtayyab318@gmail.com', email_verified: true },
      'tok-admin': { uid: 'uid-admin', email: 'staff-admin@eirvan.com', email_verified: true },
      'tok-admin-editor': { uid: 'uid-ae', email: 'desk-lead@eirvan.com', email_verified: true },
      'tok-editor': { uid: 'uid-ed', email: 'editor@eirvan.com', email_verified: true },
      'tok-revoked-ae': { uid: 'uid-ae-rev', email: 'revoked-ae@eirvan.com', email_verified: true },
      'tok-unverified-ae': { uid: 'uid-ae-unv', email: 'desk-lead@eirvan.com', email_verified: false },
      'tok-reader': { uid: 'uid-reader', email: 'reader@example.com', email_verified: true }
    };

    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/adminUsers/uid-admin')) {
        return new Response(
          JSON.stringify({
            fields: {
              email: { stringValue: 'staff-admin@eirvan.com' },
              role: { stringValue: 'admin' },
              status: { stringValue: 'active' }
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/adminUsers/uid-ae')) {
        return new Response(
          JSON.stringify({
            fields: {
              email: { stringValue: 'desk-lead@eirvan.com' },
              role: { stringValue: 'admin_editor' },
              status: { stringValue: 'active' }
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/adminUsers/uid-ed')) {
        return new Response(
          JSON.stringify({
            fields: {
              email: { stringValue: 'editor@eirvan.com' },
              role: { stringValue: 'editor' },
              status: { stringValue: 'active' },
              canPublish: { booleanValue: true },
              canManageMedia: { booleanValue: false }
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/adminUsers/uid-ae-rev')) {
        return new Response(
          JSON.stringify({
            fields: {
              email: { stringValue: 'revoked-ae@eirvan.com' },
              role: { stringValue: 'admin_editor' },
              status: { stringValue: 'revoked' }
            }
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const mediaApp = express();
    registerMediaRoutes(mediaApp, {
      publicMediaDir: tmpMediaDir,
      distMediaDir: tmpMediaDir,
      getConfig: () => ({
        projectId: 'gen-lang-client-0804123492',
        databaseId: 'ai-studio-chroniclepulsehi-83a4c935-1a54-4a94-a27b-02d2985db02d'
      }),
      verifyIdToken: async (tok: string) => tokenClaims[tok] || null
    });

    const server = http.createServer(mediaApp);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // (1) admin_editor CAN upload valid WebP media
      const validWebpPayload = Buffer.concat([
        Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8X-CHART-TEST', 'latin1')
      ]);
      const uploadRes = await originalFetch(`${baseUrl}/api/media/upload`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-admin-editor',
          'Content-Type': 'image/webp',
          'X-Media-Filename': 'editorial-chart.webp'
        },
        body: validWebpPayload
      });
      assert.equal(uploadRes.status, 201);
      const uploadedJson = (await uploadRes.json()) as { url: string; mediaType: string };
      assert.ok(uploadedJson.url.startsWith('/uploads/media/'));
      const uploadedFilename = uploadedJson.url.slice('/uploads/media/'.length);
      assert.ok(fs.existsSync(path.join(tmpMediaDir, uploadedFilename)));

      // (2) admin_editor CAN list media and select it in a published article
      const listRes = await originalFetch(`${baseUrl}/api/media/list`, {
        headers: { Authorization: 'Bearer tok-admin-editor' }
      });
      assert.equal(listRes.status, 200);
      const listJson = (await listRes.json()) as { files: Array<{ name: string; url: string }> };
      assert.ok(listJson.files.some(f => f.name === uploadedFilename));
      assert.ok(listJson.files.some(f => f.name === publishedHeroFilename));

      const selectedArticle = applyAuthorizedApproval(
        {
          ...SEED_ARTICLES[0],
          id: 'art-ae-select-media',
          slug: 'ae-select-media',
          featuredImage: uploadedJson.url,
          socialImage: `/uploads/media/${publishedHeroFilename}`,
          status: 'published' as const
        },
        {
          uid: 'uid-ae',
          email: 'desk-lead@eirvan.com',
          emailVerified: true,
          displayName: 'Desk Lead',
          role: 'Admin Editor',
          verifiedInAdmins: true
        },
        '2026-12-16T05:00:00Z'
      );
      setDynamicAuthorizedReviewersMeta([
        {
          email: 'desk-lead@eirvan.com',
          uid: 'uid-ae',
          role: 'admin_editor',
          canPublish: true,
          status: 'active'
        }
      ]);
      assert.equal(
        validateEditorialApproval(selectedArticle, { nowMs: Date.parse('2026-12-16T05:05:00Z') }).valid,
        true
      );
      setDynamicAuthorizedReviewersMeta([]);

      // (3) admin_editor CANNOT delete editorial media
      const aeDelOwnRes = await originalFetch(
        `${baseUrl}/api/media/${encodeURIComponent(uploadedFilename)}`,
        { method: 'DELETE', headers: { Authorization: 'Bearer tok-admin-editor' } }
      );
      assert.equal(aeDelOwnRes.status, 403);
      assert.equal(fs.existsSync(path.join(tmpMediaDir, uploadedFilename)), true);

      // (4) admin_editor CANNOT delete media referenced by a published article
      const publishedRefArticle = { ...selectedArticle, featuredImage: `/uploads/media/${publishedHeroFilename}` };
      assert.ok(publishedRefArticle.status === 'published' && publishedRefArticle.featuredImage.includes(publishedHeroFilename));
      const aeDelPubRes = await originalFetch(
        `${baseUrl}/api/media/${encodeURIComponent(publishedHeroFilename)}`,
        { method: 'DELETE', headers: { Authorization: 'Bearer tok-admin-editor' } }
      );
      assert.equal(aeDelPubRes.status, 403);
      assert.equal(fs.existsSync(path.join(tmpMediaDir, publishedHeroFilename)), true);

      // Standard editor without explicit media authorization cannot list, upload, or delete media
      const edListRes = await originalFetch(`${baseUrl}/api/media/list`, {
        headers: { Authorization: 'Bearer tok-editor' }
      });
      assert.equal(edListRes.status, 403);

      const edUpRes = await originalFetch(`${baseUrl}/api/media/upload`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-editor',
          'Content-Type': 'image/webp',
          'X-Media-Filename': 'editor-blocked.webp'
        },
        body: validWebpPayload
      });
      assert.equal(edUpRes.status, 403);

      const edDelRes = await originalFetch(
        `${baseUrl}/api/media/${encodeURIComponent(uploadedFilename)}`,
        { method: 'DELETE', headers: { Authorization: 'Bearer tok-editor' } }
      );
      assert.equal(edDelRes.status, 403);
      assert.equal(fs.existsSync(path.join(tmpMediaDir, uploadedFilename)), true);

      // (5) Existing full-admin & super_admin media deletion remains functional
      const adminDelRes = await originalFetch(
        `${baseUrl}/api/media/${encodeURIComponent(uploadedFilename)}`,
        { method: 'DELETE', headers: { Authorization: 'Bearer tok-admin' } }
      );
      assert.equal(adminDelRes.status, 200);
      assert.equal(fs.existsSync(path.join(tmpMediaDir, uploadedFilename)), false);

      const superDelRes = await originalFetch(
        `${baseUrl}/api/media/${encodeURIComponent(publishedHeroFilename)}`,
        { method: 'DELETE', headers: { Authorization: 'Bearer tok-super' } }
      );
      assert.equal(superDelRes.status, 200);
      assert.equal(fs.existsSync(path.join(tmpMediaDir, publishedHeroFilename)), false);

      // (6) Unauthorized, invalid-token, unverified, and revoked requests fail closed across upload/list/delete
      for (const badAuth of ['', 'Bearer invalid-token', 'Bearer tok-unverified-ae', 'Bearer tok-revoked-ae', 'Bearer tok-reader']) {
        const hdrs: Record<string, string> = badAuth ? { Authorization: badAuth } : {};
        const upFail = await originalFetch(`${baseUrl}/api/media/upload`, {
          method: 'POST',
          headers: { ...hdrs, 'Content-Type': 'image/webp', 'X-Media-Filename': 'fail.webp' },
          body: Buffer.from('X')
        });
        assert.equal(upFail.status, 403);

        const listFail = await originalFetch(`${baseUrl}/api/media/list`, { headers: hdrs });
        assert.equal(listFail.status, 403);

        const delFail = await originalFetch(`${baseUrl}/api/media/nonexistent-safe.webp`, {
          method: 'DELETE',
          headers: hdrs
        });
        assert.equal(delFail.status, 403);
      }
    } finally {
      server.close();
      fs.rmSync(tmpMediaDir, { recursive: true, force: true });
    }
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('[PASS] P0-A: Admin roles (incl. admin_editor media boundary), UID binding, revocation lockout, reader session isolation, rules & PHP/Node auth verified.');

  // ---------------------------------------------------------------------------
  // P0-B: Homepage Immediate Firestore REST Synchronization (Zero 4s Delay)
  // ---------------------------------------------------------------------------
  const appSrc = readWorkspaceFile('src/App.tsx');
  assert.equal(/setTimeout\s*\(\s*runSync\s*,\s*4000\s*\)/.test(appSrc), false, 'App.tsx must remove 4000ms setTimeout deferral');
  assert.equal(/requestIdleCallback/.test(appSrc), false, 'App.tsx must not defer homepage article sync behind requestIdleCallback');
  assert.ok(appSrc.includes('fetchPublishedArticlesRest()'), 'App.tsx must run live fetchPublishedArticlesRest()');
  assert.ok(appSrc.includes('fetchCategoriesRest()'), 'App.tsx must sync dynamic categories on startup');
  assert.ok(appSrc.includes('isAutomatedCrawler()'), 'App.tsx keeps SSR stability for crawlers while syncing immediately for visitors');
  assert.ok(appSrc.includes('prevSig === nextSig ? prev : merged'), 'App.tsx retains anti-flicker article signature reconciliation');
  assert.ok(
    appSrc.includes('allowAnalytics') &&
      appSrc.includes('canAccessAnalytics(adminUser)') &&
      appSrc.includes('allowMonetization') &&
      appSrc.includes('canAccessMonetization(adminUser)'),
    'App.tsx must gate restricted Admin Studio Firestore listeners behind role capabilities'
  );

  // Verify draft and future-scheduled exclusion invariant stays intact
  const draftArt = { ...SEED_ARTICLES[0], status: 'draft' as const };
  const futureArt = {
    ...SEED_ARTICLES[0],
    status: 'published' as const,
    scheduledAt: '2099-06-01T00:00:00.000Z'
  };
  assert.equal(isPublicPublishedArticle(draftArt), false);
  assert.equal(isPublicPublishedArticle(futureArt, Date.parse('2026-12-01T00:00:00Z')), false);
  console.log('[PASS] P0-B: Homepage 4000ms timer removed, anti-flicker signature & draft/future exclusions verified.');

  // ---------------------------------------------------------------------------
  // P0-C: Dynamic Category SSR, SEO Metadata, .htaccess, Sitemap & Build
  // ---------------------------------------------------------------------------
  assert.equal(normalizeCategoryName('Quantum Policy'), 'Quantum Policy', 'normalizeCategoryName must preserve custom categories');
  assert.equal(normalizeCategoryName('Technology & AI'), 'Technology');
  assert.equal(findCategoryHubBySlugInList('does-not-exist', DEFAULT_CATEGORY_HUBS), undefined);
  assert.equal(findCategoryHubForArticle('Quantum Policy', DEFAULT_CATEGORY_HUBS), undefined);

  const customDesk: CategoryHubConfig = {
    id: 'cat-quantum-policy',
    slug: 'quantum-policy',
    name: 'Quantum Policy',
    shortLabel: 'Quantum Policy',
    order: 5,
    kicker: 'Standards · Cryptography · Governance',
    headline: 'Post-Quantum Transition & Policy Guides',
    description: 'Technical and regulatory explainers covering post-quantum migration.',
    metaTitle: 'Quantum Policy Guides | EIRVAN',
    metaDescription: 'Standards, migration timelines, and technical explainers.',
    pillarTopic: 'Post-Quantum Governance',
    clusters: ['Migration Standards', 'Cryptography'],
    faqs: []
  };
  const extendedHubs = [...DEFAULT_CATEGORY_HUBS, customDesk];
  assert.equal(findCategoryHubBySlugInList('quantum-policy', extendedHubs)?.name, 'Quantum Policy');
  assert.equal(findCategoryHubForArticle('Quantum Policy', extendedHubs)?.slug, 'quantum-policy');

  // Unknown category & out-of-range page must resolve to 404 metadata, never Technology
  const unknownHead = buildRouteHeadMetadata(
    { path: '/category/nonexistent-desk', pathname: '/category/nonexistent-desk', search: '', queryParams: {}, routeType: 'category', param: 'nonexistent-desk', page: 1 },
    { categories: extendedHubs, categoryArticleCount: 0 }
  );
  assert.equal(unknownHead.robots, 'noindex, nofollow');
  assert.equal(unknownHead.canonicalUrl, 'https://eirvan.com/404.html');
  assert.equal(unknownHead.title, 'Page Not Found (404) | EIRVAN');

  const outOfRangeHead = buildRouteHeadMetadata(
    { path: '/category/quantum-policy/page/3', pathname: '/category/quantum-policy/page/3', search: '', queryParams: {}, routeType: 'category', param: 'quantum-policy', page: 3 },
    { categories: extendedHubs, categoryArticleCount: 2, totalPages: 1 }
  );
  assert.equal(outOfRangeHead.robots, 'noindex, nofollow');
  assert.equal(outOfRangeHead.canonicalUrl, 'https://eirvan.com/404.html');

  const validEmptyHead = buildRouteHeadMetadata(
    { path: '/category/quantum-policy', pathname: '/category/quantum-policy', search: '', queryParams: {}, routeType: 'category', param: 'quantum-policy', page: 1 },
    { categories: extendedHubs, categoryArticleCount: 0, totalPages: 1 }
  );
  assert.equal(validEmptyHead.robots, 'noindex, follow');
  assert.equal(validEmptyHead.canonicalUrl, 'https://eirvan.com/category/quantum-policy');

  // Dynamic category in isolated static SEO build + sitemap
  const distIndex = readWorkspaceFile('dist/index.html');
  const tmpDynamicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-stage1-cat-'));
  try {
    const customArticle = applyAuthorizedApproval(
      {
        ...SEED_ARTICLES[0],
        id: 'art-quantum-1',
        slug: 'nist-pqc-migration-guide',
        title: 'NIST Post-Quantum Migration Guide',
        category: 'Quantum Policy',
        canonicalUrl: 'https://eirvan.com/articles/nist-pqc-migration-guide',
        status: 'published' as const
      },
      {
        uid: 'uid-admin-ashfaq',
        email: 'ashfaqtayyab318@gmail.com',
        emailVerified: true,
        displayName: 'Ashfaq Tayyab',
        role: 'Super Administrator',
        verifiedInAdmins: true
      },
      '2026-11-15T12:00:00Z'
    );

    await generateStaticSeoSite({
      outDir: tmpDynamicDir,
      templateHtml: distIndex,
      articles: [customArticle],
      categories: extendedHubs,
      syncPublicDir: false,
      sourceLabel: 'stage1-dynamic-category-fixture'
    });

    const builtCatPath = path.join(tmpDynamicDir, 'category', 'quantum-policy', 'index.html');
    assert.ok(fs.existsSync(builtCatPath), 'Isolated build must emit /category/quantum-policy/index.html');
    const builtCatHtml = fs.readFileSync(builtCatPath, 'utf8');
    assert.ok(builtCatHtml.includes('<link rel="canonical" href="https://eirvan.com/category/quantum-policy"'));
    assert.ok(builtCatHtml.includes('<meta name="robots" content="index, follow'));
    assert.ok(builtCatHtml.includes('NIST Post-Quantum Migration Guide'));

    const builtSitemap = fs.readFileSync(path.join(tmpDynamicDir, 'sitemap.xml'), 'utf8');
    assert.ok(builtSitemap.includes('https://eirvan.com/category/quantum-policy</loc>'));
    assert.ok(builtSitemap.includes('https://eirvan.com/articles/nist-pqc-migration-guide</loc>'));
  } finally {
    setActiveCategoryHubs(DEFAULT_CATEGORY_HUBS);
    fs.rmSync(tmpDynamicDir, { recursive: true, force: true });
  }

  // PHP SSR endpoints & .htaccess integration checks
  const catLibPhp = readWorkspaceFile('public/api/lib/categories-firestore.php');
  const catSsrPhp = readWorkspaceFile('public/api/category-ssr.php');
  const feedPhp = readWorkspaceFile('public/api/feed-dynamic.php');
  const artSsrPhp = readWorkspaceFile('public/api/article-ssr.php');
  const toolsSsrPhp = readWorkspaceFile('public/api/tools-ssr.php');

  assert.ok(catLibPhp.includes('eirvanFetchFirestoreCategories'));
  assert.ok(catLibPhp.includes('eirvanFindCategoryHubBySlug'));
  assert.ok(catSsrPhp.includes('http_response_code(404)') && catSsrPhp.includes('X-Robots-Tag: noindex, follow'));
  assert.ok(catSsrPhp.includes('__EIRVAN_PUBLIC_CATEGORIES__'));
  assert.ok(feedPhp.includes('categories-firestore.php'));
  assert.ok(artSsrPhp.includes('categories-firestore.php') && artSsrPhp.includes('__EIRVAN_PUBLIC_CATEGORIES__'));
  assert.ok(toolsSsrPhp.includes('categories-firestore.php') && toolsSsrPhp.includes('__EIRVAN_PUBLIC_CATEGORIES__'));

  const emptyCustomSitemap = generateSitemapXml([], { categories: extendedHubs });
  assert.equal(emptyCustomSitemap.includes('/category/quantum-policy'), false, 'Empty category must stay out of sitemap');

  console.log('[PASS] P0-C: Dynamic category resolution, 404 boundaries, isolated static build, sitemap, and PHP SSR checks verified.\n');
  console.log('ALL STAGE 1 P0 VERIFICATION CHECKS PASSED.');
}

runStage1P0Verification().catch(err => {
  console.error('[STAGE 1 P0 TEST FAILURE]', err);
  process.exit(1);
});
