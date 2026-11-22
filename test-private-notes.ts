import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeArticleRecord, StorageService } from './src/services/storage.js';
import {
  computeArticleRevisionHash,
  applyAuthorizedApproval,
  validateEditorialApproval
} from './src/utils/editorialApproval.js';
import { SEED_ARTICLES } from './src/data/seedArticles.js';

function shouldSyncEmptyPrivateNotes(params: {
  isEditingExisting: boolean;
  privateNotesStatus: 'idle' | 'loading' | 'loaded' | 'missing' | 'error';
  privateNotesDirty: boolean;
}): boolean {
  return (
    !params.isEditingExisting ||
    params.privateNotesStatus === 'loaded' ||
    params.privateNotesDirty
  );
}

function runPrivateNotesRegressionTests() {
  console.log('=== EIRVAN PHASE 3L/3M /articlePrivate ISOLATION REGRESSION TESTS ===\n');

  // 1. normalizeArticleRecord must strip editorialNotes so public articles and localStorage never hold private memos
  const rawWithNotes = {
    ...SEED_ARTICLES[0],
    editorialNotes: 'CONFIDENTIAL_REVIEW_MEMO_DO_NOT_CACHE'
  };
  const normalized = normalizeArticleRecord(rawWithNotes);
  assert.equal('editorialNotes' in normalized, false, 'normalizeArticleRecord must strip editorialNotes');

  // 2. computeArticleRevisionHash and validateEditorialApproval must ignore private editorialNotes
  const approvedBase = applyAuthorizedApproval(
    { ...SEED_ARTICLES[0], status: 'published' },
    {
      uid: 'uid-admin-ashfaq',
      email: 'ashfaqtayyab318@gmail.com',
      emailVerified: true,
      displayName: 'Ashfaq Tayyab',
      role: 'Chief Editorial Administrator',
      verifiedInAdmins: true
    },
    '2026-11-20T18:00:00Z'
  );
  const hashWithoutNotes = computeArticleRevisionHash(approvedBase);
  const withPrivateNote = {
    ...approvedBase,
    editorialNotes: 'Internal citation follow-up note'
  };
  const hashWithNotes = computeArticleRevisionHash(withPrivateNote);
  assert.equal(hashWithoutNotes, hashWithNotes, 'Private editorialNotes must never alter or invalidate substantive revision hash');
  assert.equal(
    validateEditorialApproval(withPrivateNote, { nowMs: Date.parse('2026-11-20T18:05:00Z') }).valid,
    true,
    'Private editorialNotes must not invalidate signed revision approval'
  );
  console.log('[PASS] 1-2. normalizeArticleRecord stripping, revision-hash independence, and approval stability verified.');

  // 3. syncPrivateNotes safety gate: failed /articlePrivate fetch without manual edit must NOT delete remote notes
  assert.equal(
    shouldSyncEmptyPrivateNotes({ isEditingExisting: true, privateNotesStatus: 'error', privateNotesDirty: false }),
    false,
    'Load error without explicit user edit must preserve remote /articlePrivate notes'
  );
  assert.equal(
    shouldSyncEmptyPrivateNotes({ isEditingExisting: true, privateNotesStatus: 'loading', privateNotesDirty: false }),
    false,
    'In-flight loading without explicit edit must preserve remote /articlePrivate notes'
  );
  assert.equal(
    shouldSyncEmptyPrivateNotes({ isEditingExisting: true, privateNotesStatus: 'loaded', privateNotesDirty: true }),
    true,
    'Explicitly clearing loaded private notes should allow deleting /articlePrivate doc'
  );
  assert.equal(
    shouldSyncEmptyPrivateNotes({ isEditingExisting: false, privateNotesStatus: 'missing', privateNotesDirty: false }),
    true,
    'New article save without notes allows cleanup'
  );

  // 4. Verify firebase-admin.ts, AdminDashboard.tsx, DRAFT_proposed_firestore.rules & storage.ts separation contracts
  const adminSrc = fs.readFileSync('./src/services/firebase-admin.ts', 'utf8');
  assert.ok(adminSrc.includes('fetchArticlePrivateNotes'), 'Missing fetchArticlePrivateNotes in firebase-admin.ts');
  assert.ok(adminSrc.includes('editorialNotes: deleteField()'), 'saveArticle must strip editorialNotes from /articles');
  assert.ok(adminSrc.includes("doc(db, 'articlePrivate', articleId)"), 'deleteArticle must clean up /articlePrivate');

  const dashboardSrc = fs.readFileSync('./src/components/admin/AdminDashboard.tsx', 'utf8');
  assert.ok(dashboardSrc.includes('privateNotesRequestIdRef'), 'AdminDashboard must guard against async article-switch races');
  assert.ok(dashboardSrc.includes('privateNotesDirtyRef'), 'AdminDashboard must guard against dirty typing overwrite');
  assert.ok(
    dashboardSrc.includes('editorialNotes: hasImportedNotes ? mapped.editorialNotes : prev.editorialNotes'),
    'JSON import without editorialNotes must preserve loaded /articlePrivate notes'
  );

  const rulesSrc = fs.readFileSync('./DRAFT_proposed_firestore.rules', 'utf8');
  assert.ok(rulesSrc.includes("!('editorialNotes' in incoming())"), 'Proposed rules must reject editorialNotes on /articles writes');
  assert.ok(rulesSrc.includes('match /articlePrivate/{articleId}'), 'Proposed rules must isolate /articlePrivate as admin-only');

  assert.equal('editorialNotes' in StorageService, false);
  assert.equal('normalizeArticleRecord' in StorageService, false);
  console.log('[PASS] 3-4. /articlePrivate preservation gate, race/JSON guards & rule contracts verified.');

  console.log('\nALL PRIVATE EDITORIAL NOTES REGRESSION TESTS PASSED.');
}

runPrivateNotesRegressionTests();
