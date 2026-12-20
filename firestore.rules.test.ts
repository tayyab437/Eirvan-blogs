import crypto from 'crypto';
import fs from 'fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  RulesTestEnvironment
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, query, where, collection, setDoc, updateDoc, deleteDoc, increment, deleteField, writeBatch } from 'firebase/firestore';

const PROJECT_ID = 'eirvan-firestore-test-project';
const RULES_PATH = './firestore.rules';

const validPublicSlot = {
  id: 'ad-native',
  name: 'Native In-Article Card',
  type: 'native-card',
  dimensions: 'Fluid',
  sponsorName: 'Acme Research',
  headline: 'High-Leverage Computing',
  tagline: 'Deploy workloads at low latency.',
  ctaText: 'Explore',
  ctaUrl: 'https://example.com/acme',
  badgeLabel: 'Partner',
  imageUrl: 'https://example.com/banner.webp',
  isEnabled: true
};

const validSlotWithoutImage = {
  id: 'ad-no-image',
  name: 'Minimalist Text Card',
  type: 'rectangle',
  dimensions: '300 x 250 px',
  sponsorName: 'Acme Research',
  headline: 'Low Latency Inference',
  tagline: 'Edge silicon workloads.',
  ctaText: 'Explore',
  ctaUrl: 'https://example.com/acme',
  badgeLabel: 'Sponsored',
  isEnabled: true
};

async function testHardenedProductionFirestoreRules() {
  console.log('--- Testing Production Rules (./firestore.rules) ---');
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules }
  });

  // Seed initial data bypassing security rules
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminSeedDb = context.firestore();
    await setDoc(doc(adminSeedDb, 'articles', 'art-001'), { id: 'art-001', title: 'Published Article', status: 'published' });
    await setDoc(doc(adminSeedDb, 'articles', 'art-null-views'), { id: 'art-null-views', title: 'Null Views Published Article', status: 'published', views: null });
    await setDoc(doc(adminSeedDb, 'articles', 'art-zero-views'), { id: 'art-zero-views', title: 'Zero Views Published Article', status: 'published', views: 0 });
    await setDoc(doc(adminSeedDb, 'articles', 'art-draft'), {
      id: 'art-draft',
      title: 'Internal Draft',
      status: 'draft',
      editorialNotes: 'Confidential internal review memo'
    });
    await setDoc(doc(adminSeedDb, 'articles', 'art-in-approved-status'), {
      id: 'art-in-approved-status',
      title: 'Approved Pre-Release Story',
      status: 'approved'
    });
    await setDoc(doc(adminSeedDb, 'articles', 'art-sched'), {
      id: 'art-sched',
      title: 'Scheduled Embargo Story',
      status: 'scheduled'
    });
    await setDoc(doc(adminSeedDb, 'articles', 'art-review'), {
      id: 'art-review',
      title: 'In Review Story',
      status: 'in_review'
    });
    await setDoc(doc(adminSeedDb, 'articles', 'art-rejected'), {
      id: 'art-rejected',
      title: 'Rejected Story',
      status: 'rejected'
    });
    await setDoc(doc(adminSeedDb, 'articles', 'art-archived'), {
      id: 'art-archived',
      title: 'Archived Story',
      status: 'archived'
    });
    await setDoc(doc(adminSeedDb, 'articlePrivate', 'art-001'), {
      articleId: 'art-001',
      editorialNotes: 'Private editorial source verification memo'
    });
    await setDoc(doc(adminSeedDb, 'adSlots', 'ad-native'), validPublicSlot);
    await setDoc(doc(adminSeedDb, 'adSlots', 'ad-no-metrics-doc'), {
      ...validSlotWithoutImage,
      id: 'ad-no-metrics-doc'
    });
    await setDoc(doc(adminSeedDb, 'adSlots', 'ad-legacy-unmigrated'), {
      ...validSlotWithoutImage,
      id: 'ad-legacy-unmigrated',
      impressions: 5000,
      clicks: 210,
      ctr: 4.2
    });
    await setDoc(doc(adminSeedDb, 'adSlots', 'ad-legacy-deletable'), {
      ...validSlotWithoutImage,
      id: 'ad-legacy-deletable',
      impressions: 100,
      clicks: 5
    });
    await setDoc(doc(adminSeedDb, 'adSlots', 'ad-extra-field'), {
      ...validSlotWithoutImage,
      id: 'ad-extra-field',
      internalTracking: 'utm_hidden_campaign'
    });
    await setDoc(doc(adminSeedDb, 'adMetrics', 'ad-native'), { id: 'ad-native', impressions: 100, clicks: 5 });
    await setDoc(doc(adminSeedDb, 'adMetricsArchive', 'ad-native', 'chunks', 'c1'), {
      slotId: 'ad-native',
      chunkIndex: 0,
      chunkCount: 1,
      payloadChunk: '{}'
    });
    await setDoc(doc(adminSeedDb, 'analytics', 'live_telemetry'), { totalPageviews: 1000 });
    await setDoc(doc(adminSeedDb, 'admins', 'staff_99'), { email: 'staff@eirvan.com', role: 'admin' });
    await setDoc(doc(adminSeedDb, 'secret_collection', 'doc1'), { classification: 'restricted-test' });
  });

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  const ordinaryDb = testEnv.authenticatedContext('user_123', {
    email: 'reader@example.com',
    email_verified: true
  }).firestore();
  const ordinaryOtherDb = testEnv.authenticatedContext('user_456', {
    email: 'other-reader@example.com',
    email_verified: true
  }).firestore();
  const unverifiedCustomerDb = testEnv.authenticatedContext('user_unverified', {
    email: 'unverified@example.com',
    email_verified: false
  }).firestore();
  const adminDb = testEnv.authenticatedContext('admin_001', {
    email: 'ashfaqtayyab318@gmail.com',
    email_verified: true
  }).firestore();
  const unverifiedAdminDb = testEnv.authenticatedContext('unverified_1', {
    email: 'admin@eirvan.com',
    email_verified: false
  }).firestore();
  const docAdminDb = testEnv.authenticatedContext('staff_99', {
    email: 'staff@eirvan.com',
    email_verified: true
  }).firestore();
  const mismatchedAdminDb = testEnv.authenticatedContext('staff_99', {
    email: 'attacker@evil.com',
    email_verified: true
  }).firestore();
  const claimAdminDb = testEnv.authenticatedContext('claim_admin_1', {
    email: 'claims-editor@external-partner.org',
    email_verified: true,
    admin: true
  }).firestore();
  const unverifiedClaimAdminDb = testEnv.authenticatedContext('claim_admin_unverified', {
    email: 'claims-unverified@external-partner.org',
    email_verified: false,
    admin: true
  }).firestore();
  const superAdminUpperDb = testEnv.authenticatedContext('super_admin_upper', {
    email: 'ashfaqtayyab318@GMAIL.COM',
    email_verified: true
  }).firestore();

  // 1-5. Article read controls (published get/query allowed; direct draft/approved/scheduled/in_review/rejected/archived GET & non-published queries denied)
  await assertSucceeds(getDoc(doc(unauthDb, 'articles', 'art-001')));
  await assertFails(getDoc(doc(unauthDb, 'articles', 'art-draft')));
  await assertFails(getDoc(doc(ordinaryDb, 'articles', 'art-draft')));
  await assertFails(getDoc(doc(unauthDb, 'articles', 'art-in-approved-status')));
  await assertFails(getDoc(doc(unauthDb, 'articles', 'art-sched')));
  await assertFails(getDoc(doc(unauthDb, 'articles', 'art-review')));
  await assertFails(getDoc(doc(unauthDb, 'articles', 'art-rejected')));
  await assertFails(getDoc(doc(unauthDb, 'articles', 'art-archived')));
  await assertFails(getDocs(collection(unauthDb, 'articles')));
  await assertFails(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'draft'))));
  await assertFails(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'approved'))));
  await assertFails(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'scheduled'))));
  await assertFails(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'in_review'))));
  await assertFails(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'rejected'))));
  await assertFails(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'archived'))));
  await assertFails(getDocs(query(collection(ordinaryDb, 'articles'), where('status', '==', 'draft'))));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'articles'), where('status', '==', 'published'))));
  await assertSucceeds(getDoc(doc(adminDb, 'articles', 'art-draft')));
  await assertSucceeds(getDocs(collection(adminDb, 'articles')));

  // 6. Private editorial fields protection (/articlePrivate admin-only + block editorialNotes on published article writes)
  await assertFails(getDoc(doc(unauthDb, 'articlePrivate', 'art-001')));
  await assertFails(getDoc(doc(ordinaryDb, 'articlePrivate', 'art-001')));
  await assertFails(setDoc(doc(unauthDb, 'articlePrivate', 'art-001'), { articleId: 'art-001', editorialNotes: 'Anon overwrite' }));
  await assertFails(updateDoc(doc(unauthDb, 'articlePrivate', 'art-001'), { editorialNotes: 'Anon patch' }));
  await assertSucceeds(getDoc(doc(adminDb, 'articlePrivate', 'art-001')));
  await assertFails(setDoc(doc(adminDb, 'articles', 'art-pub-leak'), {
    id: 'art-pub-leak',
    title: 'Should Reject Editorial Notes on Published',
    status: 'published',
    editorialNotes: 'Secret note'
  }));

  // Article write & publication status transition protection (public/ordinary denied; art-001..art-009 exception removed)
  await assertFails(setDoc(doc(unauthDb, 'articles', 'art-009'), { title: 'Legacy Exception Exploit', status: 'published' }));
  await assertFails(setDoc(doc(ordinaryDb, 'articles', 'art-ordinary-create'), { title: 'Unauthorized Create', status: 'draft' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { title: 'Hacked' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-draft'), { status: 'published' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-draft'), { status: 'published' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { status: 'draft' }));
  await assertFails(deleteDoc(doc(unauthDb, 'articles', 'art-001')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'articles', 'art-001')));

  // Strict +1 public article view increment allowed ONLY on published articles; tampering, ordinary-user bypasses & non-published increments rejected
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1) }));
  await assertSucceeds(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1) }));
  const art001AfterIncrements = await getDoc(doc(unauthDb, 'articles', 'art-001'));
  if (art001AfterIncrements.data()?.views !== 2) {
    throw new Error(`Expected art-001 views to equal 2 after two +1 increments, got ${art001AfterIncrements.data()?.views}`);
  }
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-null-views'), { views: increment(1) }));
  const artNullAfterIncrement = await getDoc(doc(unauthDb, 'articles', 'art-null-views'));
  if (artNullAfterIncrement.data()?.views !== 1) {
    throw new Error(`Expected art-null-views to equal 1 after +1 from null, got ${artNullAfterIncrement.data()?.views}`);
  }
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-zero-views'), { views: increment(1) }));
  await assertSucceeds(setDoc(doc(unauthDb, 'articles', 'art-zero-views'), { views: increment(1) }, { merge: true }));
  const artZeroAfterIncrements = await getDoc(doc(unauthDb, 'articles', 'art-zero-views'));
  if (artZeroAfterIncrements.data()?.views !== 2) {
    throw new Error(`Expected art-zero-views to equal 2 after +1 updateDoc and +1 merge setDoc, got ${artZeroAfterIncrements.data()?.views}`);
  }

  // Tampering attempts by anonymous visitor
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: 0 }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: 1 }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: 2 }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: 9999 }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(2) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(-1) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: -1 }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: deleteField() }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: null }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: 2.5 }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: '3' }));
  await assertFails(setDoc(doc(unauthDb, 'articles', 'art-unauth-create-views'), { id: 'art-unauth-create-views', status: 'published', views: 1 }));
  await assertFails(setDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), title: 'Merge Hijack' }, { merge: true }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), title: 'Injected' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), slug: 'hijacked-slug' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), status: 'draft' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), contentHtml: '<p>Injected</p>' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), publishedAt: '2020-01-01T00:00:00Z' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), updatedAt: '2020-01-01T00:00:00Z' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), canonicalUrl: 'https://evil.example/hijack' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), humanReviewed: false }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), reviewedAt: '2020-01-01T00:00:00Z' }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), approval: { reviewerName: 'Spoofed' } }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-001'), { views: increment(1), author: { name: 'Spoofed' } }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-draft'), { views: increment(1) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-in-approved-status'), { views: increment(1) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-sched'), { views: increment(1) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-review'), { views: increment(1) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-rejected'), { views: increment(1) }));
  await assertFails(updateDoc(doc(unauthDb, 'articles', 'art-archived'), { views: increment(1) }));

  // Tampering attempts by ordinary authenticated user (must NOT bypass any view restrictions)
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: 0 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: 1 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: 9999 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(2) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(-1) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: deleteField() }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: null }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: 2.5 }));
  await assertFails(setDoc(doc(ordinaryDb, 'articles', 'art-ordinary-create-views'), { id: 'art-ordinary-create-views', status: 'published', views: 1 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1), title: 'Ordinary Tamper' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1), slug: 'ordinary-hijacked-slug' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1), status: 'draft' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1), contentHtml: '<p>Tampered</p>' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1), publishedAt: '2020-01-01T00:00:00Z' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-001'), { views: increment(1), author: { name: 'Ordinary Spoof' } }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-draft'), { views: increment(1) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-in-approved-status'), { views: increment(1) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-sched'), { views: increment(1) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-review'), { views: increment(1) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-rejected'), { views: increment(1) }));
  await assertFails(updateDoc(doc(ordinaryDb, 'articles', 'art-archived'), { views: increment(1) }));

  const adminApprovalProof = {
    reviewerUid: 'admin_001',
    reviewerEmail: 'ashfaqtayyab318@gmail.com',
    reviewerName: 'Ashfaq Tayyab',
    reviewedAt: '2026-11-13T12:00:00Z',
    reviewedRevisionHash: 'a'.repeat(64)
  };
  const validPublishedPayload = {
    id: 'art-admin-1',
    title: 'Admin Article',
    status: 'published',
    humanReviewed: true,
    reviewedAt: adminApprovalProof.reviewedAt,
    reviewedRevisionHash: adminApprovalProof.reviewedRevisionHash,
    approval: adminApprovalProof,
    reviewer: {
      uid: 'admin_001',
      email: 'ashfaqtayyab318@gmail.com',
      name: 'Ashfaq Tayyab'
    },
    sources: [{ title: 'Primary Citation', url: 'https://example.com/source' }]
  };

  // Publishing without approval, with forged caller identity, or with mismatched reviewer is rejected
  await assertFails(setDoc(doc(adminDb, 'articles', 'art-unapproved-pub'), { title: 'No Approval', status: 'published' }));
  await assertFails(
    setDoc(doc(adminDb, 'articles', 'art-forged-signer'), {
      ...validPublishedPayload,
      id: 'art-forged-signer',
      approval: { ...adminApprovalProof, reviewerUid: 'staff_99', reviewerEmail: 'staff@eirvan.com' }
    })
  );
  await assertFails(
    setDoc(doc(adminDb, 'articles', 'art-mismatch-reviewer'), {
      ...validPublishedPayload,
      id: 'art-mismatch-reviewer',
      reviewer: { uid: 'other_uid', email: 'other@eirvan.com', name: 'Other Reviewer' }
    })
  );

  // Verified allowlisted admin can publish with matching valid approval proof
  await assertSucceeds(setDoc(doc(adminDb, 'articles', 'art-admin-1'), validPublishedPayload));
  // Concurrent visitor increments on published admin article
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-admin-1'), { views: increment(1) }));
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-admin-1'), { views: increment(1) }));
  // Non-substantive metric update preserves existing approval cleanly
  await assertSucceeds(updateDoc(doc(adminDb, 'articles', 'art-admin-1'), { views: 42 }));
  // Concurrent visitor increment after admin metric update (views -> 43)
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-admin-1'), { views: increment(1) }));
  // Substantive edit keeping prior revision hash/timestamp is rejected
  await assertFails(updateDoc(doc(adminDb, 'articles', 'art-admin-1'), { title: 'Edited Without Reapproval' }));
  // Substantive edit via setDoc(..., { merge: true }) WITHOUT views field (matching FirebaseAdminService.saveArticle) preserves concurrent visitor views (43)
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'articles', 'art-admin-1'),
      {
        title: 'Updated Admin Article',
        reviewedAt: '2026-11-14T12:00:00Z',
        reviewedRevisionHash: 'b'.repeat(64),
        approval: {
          ...adminApprovalProof,
          reviewedAt: '2026-11-14T12:00:00Z',
          reviewedRevisionHash: 'b'.repeat(64)
        }
      },
      { merge: true }
    )
  );
  const artAdminAfterMerge = await getDoc(doc(adminDb, 'articles', 'art-admin-1'));
  if (artAdminAfterMerge.data()?.views !== 43) {
    throw new Error(`Expected admin merge save omitting views to preserve concurrent views=43, got ${artAdminAfterMerge.data()?.views}`);
  }
  // Concurrent visitor increment followed by non-substantive admin merge save (e.g., isFeatured toggle) also preserves views (44)
  await assertSucceeds(updateDoc(doc(unauthDb, 'articles', 'art-admin-1'), { views: increment(1) }));
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'articles', 'art-admin-1'),
      {
        isFeatured: true,
        updatedAt: '2026-11-15T00:00:00Z'
      },
      { merge: true }
    )
  );
  const artAdminAfterNonSubstantiveMerge = await getDoc(doc(adminDb, 'articles', 'art-admin-1'));
  if (artAdminAfterNonSubstantiveMerge.data()?.views !== 44) {
    throw new Error(`Expected non-substantive admin merge save omitting views to preserve concurrent views=44, got ${artAdminAfterNonSubstantiveMerge.data()?.views}`);
  }
  await assertSucceeds(deleteDoc(doc(adminDb, 'articles', 'art-admin-1')));

  // Case-insensitive Super Admin (ashfaqtayyab318@GMAIL.COM) full access & approval signing verification
  const superAdminUpperProof = {
    reviewerUid: 'super_admin_upper',
    reviewerEmail: 'ashfaqtayyab318@gmail.com',
    reviewerName: 'Ashfaq Tayyab',
    reviewedAt: '2026-11-16T08:00:00Z',
    reviewedRevisionHash: 'd'.repeat(64)
  };
  await assertSucceeds(getDoc(doc(superAdminUpperDb, 'articles', 'art-draft')));
  await assertSucceeds(getDoc(doc(superAdminUpperDb, 'articlePrivate', 'art-001')));
  await assertSucceeds(getDoc(doc(superAdminUpperDb, 'adMetrics', 'ad-native')));
  await assertSucceeds(getDoc(doc(superAdminUpperDb, 'analytics', 'live_telemetry')));
  await assertSucceeds(
    setDoc(doc(superAdminUpperDb, 'articles', 'art-super-upper'), {
      ...validPublishedPayload,
      id: 'art-super-upper',
      reviewedAt: superAdminUpperProof.reviewedAt,
      reviewedRevisionHash: superAdminUpperProof.reviewedRevisionHash,
      approval: superAdminUpperProof,
      reviewer: {
        uid: 'super_admin_upper',
        email: 'ashfaqtayyab318@gmail.com',
        name: 'Ashfaq Tayyab'
      }
    })
  );
  await assertSucceeds(deleteDoc(doc(superAdminUpperDb, 'articles', 'art-super-upper')));

  // Draft articles cannot carry private editorialNotes on /articles/{id}; notes belong in /articlePrivate/{id}
  await assertFails(
    setDoc(doc(docAdminDb, 'articles', 'art-staff-1'), {
      title: 'Staff Article',
      status: 'draft',
      editorialNotes: 'Should fail on /articles'
    })
  );
  await assertSucceeds(setDoc(doc(docAdminDb, 'articles', 'art-staff-1'), { title: 'Staff Article', status: 'draft' }));
  await assertSucceeds(setDoc(doc(docAdminDb, 'articlePrivate', 'art-staff-1'), { articleId: 'art-staff-1', editorialNotes: 'Internal memo' }));

  // Unverified email & mismatched UID/email spoofing rejected across reads and writes
  await assertFails(getDoc(doc(unverifiedAdminDb, 'articles', 'art-draft')));
  await assertFails(getDoc(doc(unverifiedAdminDb, 'articlePrivate', 'art-001')));
  await assertFails(getDoc(doc(unverifiedAdminDb, 'adMetrics', 'ad-native')));
  await assertFails(updateDoc(doc(unverifiedAdminDb, 'adSlots', 'ad-native'), { isEnabled: false }));
  await assertFails(
    setDoc(doc(unverifiedAdminDb, 'articles', 'art-spoof'), {
      ...validPublishedPayload,
      id: 'art-spoof',
      approval: { ...adminApprovalProof, reviewerUid: 'unverified_1', reviewerEmail: 'admin@eirvan.com' }
    })
  );
  await assertFails(
    setDoc(doc(mismatchedAdminDb, 'articles', 'art-mismatched'), {
      ...validPublishedPayload,
      id: 'art-mismatched',
      approval: { ...adminApprovalProof, reviewerUid: 'staff_99', reviewerEmail: 'attacker@evil.com' }
    })
  );

  // Custom-claim admin (admin: true, email_verified: true, non-allowlisted email, no /admins doc)
  const claimApprovalProof = {
    reviewerUid: 'claim_admin_1',
    reviewerEmail: 'claims-editor@external-partner.org',
    reviewerName: 'External Claim Editor',
    reviewedAt: '2026-11-15T09:00:00Z',
    reviewedRevisionHash: 'c'.repeat(64)
  };
  await assertSucceeds(getDoc(doc(claimAdminDb, 'articles', 'art-draft')));
  await assertSucceeds(getDoc(doc(claimAdminDb, 'articlePrivate', 'art-001')));
  await assertSucceeds(
    setDoc(doc(claimAdminDb, 'articles', 'art-claim-pub'), {
      ...validPublishedPayload,
      id: 'art-claim-pub',
      reviewedAt: claimApprovalProof.reviewedAt,
      reviewedRevisionHash: claimApprovalProof.reviewedRevisionHash,
      approval: claimApprovalProof,
      reviewer: {
        uid: 'claim_admin_1',
        email: 'claims-editor@external-partner.org',
        name: 'External Claim Editor'
      }
    })
  );
  await assertSucceeds(deleteDoc(doc(claimAdminDb, 'articles', 'art-claim-pub')));

  // Prohibited actions for custom-claim admin (cannot write /admins, cannot forge signer, cannot embed editorialNotes)
  await assertFails(setDoc(doc(claimAdminDb, 'admins', 'claim_admin_1'), { email: 'claims-editor@external-partner.org' }));
  await assertFails(
    setDoc(doc(claimAdminDb, 'articles', 'art-claim-forged'), {
      ...validPublishedPayload,
      id: 'art-claim-forged'
    })
  );
  await assertFails(
    setDoc(doc(claimAdminDb, 'articles', 'art-claim-notes'), {
      id: 'art-claim-notes',
      title: 'Claim Draft With Notes',
      status: 'draft',
      editorialNotes: 'Prohibited on /articles'
    })
  );
  // Custom-claim admin without email_verified == true is rejected
  await assertFails(getDoc(doc(unverifiedClaimAdminDb, 'articles', 'art-draft')));
  await assertFails(getDoc(doc(unverifiedClaimAdminDb, 'adMetrics', 'ad-native')));

  // 5. Public single-doc adSlots reads allowed ONLY on clean 12-field PublicAdSlot docs; unmigrated/extra-field docs, anonymous list scans & non-admin writes rejected
  const cleanPublicSlotSnap = await assertSucceeds(getDoc(doc(unauthDb, 'adSlots', 'ad-native')));
  const cleanPublicSlotData = cleanPublicSlotSnap.data() || {};
  for (const forbiddenMetricKey of ['impressions', 'clicks', 'revenue', 'ctr', 'campaignPerformance', 'internalTracking', 'lastUpdated']) {
    if (forbiddenMetricKey in cleanPublicSlotData) {
      throw new Error(`Clean /adSlots doc unexpectedly exposed private key "${forbiddenMetricKey}"`);
    }
  }
  await assertSucceeds(getDoc(doc(unauthDb, 'adSlots', 'ad-no-metrics-doc')));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'adSlots', 'ad-native')));
  await assertFails(getDoc(doc(unauthDb, 'adSlots', 'ad-legacy-unmigrated')));
  await assertFails(getDoc(doc(ordinaryDb, 'adSlots', 'ad-legacy-unmigrated')));
  await assertFails(getDoc(doc(unauthDb, 'adSlots', 'ad-extra-field')));
  await assertFails(getDoc(doc(ordinaryDb, 'adSlots', 'ad-extra-field')));
  await assertFails(getDocs(collection(unauthDb, 'adSlots')));
  await assertFails(getDocs(collection(ordinaryDb, 'adSlots')));
  await assertSucceeds(getDoc(doc(adminDb, 'adSlots', 'ad-legacy-unmigrated')));
  await assertSucceeds(getDocs(collection(adminDb, 'adSlots')));
  await assertFails(setDoc(doc(unauthDb, 'adSlots', 'ad-hack'), validPublicSlot));
  await assertFails(updateDoc(doc(unauthDb, 'adSlots', 'ad-native'), { impressions: 101 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'adSlots', 'ad-native'), { isEnabled: false }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'adSlots', 'ad-native')));

  // 6. Clean adSlot document edits succeed (merge or full overwrite) without touching /adMetrics
  await assertSucceeds(setDoc(doc(adminDb, 'adSlots', 'ad-native'), { ...validPublicSlot, isEnabled: false }));
  await assertSucceeds(updateDoc(doc(adminDb, 'adSlots', 'ad-native'), { isEnabled: true }));

  // 7. Brand-new adSlot creation with valid shape succeeds; invalid shapes rejected
  await assertSucceeds(setDoc(doc(adminDb, 'adSlots', 'ad-brand-new'), { ...validSlotWithoutImage, id: 'ad-brand-new' }));
  await assertFails(setDoc(doc(adminDb, 'adSlots', 'ad-incomplete'), { id: 'ad-incomplete', isEnabled: true }));
  await assertFails(setDoc(doc(adminDb, 'adSlots', 'ad-bad-type'), { ...validSlotWithoutImage, id: 'ad-bad-type', type: 'popup' }));

  // 8. Legacy unmigrated /adSlots docs: Admin creative updates & deletes SUCCEED without requiring prior migration,
  // preserving existing legacy metrics (impressions, clicks, ctr) verbatim, while rejecting legacy field mutation or accidental full-replacement erasure.
  await assertSucceeds(updateDoc(doc(adminDb, 'adSlots', 'ad-legacy-unmigrated'), { isEnabled: false }));
  await assertSucceeds(
    setDoc(
      doc(adminDb, 'adSlots', 'ad-legacy-unmigrated'),
      { ...validSlotWithoutImage, id: 'ad-legacy-unmigrated', isEnabled: true },
      { merge: true }
    )
  );
  const legacyAfterMerge = await assertSucceeds(getDoc(doc(adminDb, 'adSlots', 'ad-legacy-unmigrated')));
  const legacyData = legacyAfterMerge.data();
  if (legacyData?.impressions !== 5000 || legacyData?.clicks !== 210 || legacyData?.ctr !== 4.2) {
    throw new Error(
      `Expected legacy metrics (5000/210/4.2) preserved after admin creative update, got ${JSON.stringify(legacyData)}`
    );
  }
  // Confirm anonymous and ordinary visitors remain strictly blocked from reading the updated legacy doc
  await assertFails(getDoc(doc(unauthDb, 'adSlots', 'ad-legacy-unmigrated')));
  await assertFails(getDoc(doc(ordinaryDb, 'adSlots', 'ad-legacy-unmigrated')));
  // Non-merge full replacement on a doc containing legacy metrics MUST fail so legacy counters cannot be wiped accidentally
  await assertFails(
    setDoc(doc(adminDb, 'adSlots', 'ad-legacy-unmigrated'), {
      ...validSlotWithoutImage,
      id: 'ad-legacy-unmigrated',
      isEnabled: false
    })
  );
  // Deleting or updating creative config on clean doc lacking /adMetrics doc also works safely
  await assertSucceeds(
    setDoc(doc(adminDb, 'adSlots', 'ad-no-metrics-doc'), {
      ...validSlotWithoutImage,
      id: 'ad-no-metrics-doc',
      isEnabled: false
    })
  );
  // Admin delete works safely even when legacy impressions/clicks fields remain
  await assertSucceeds(deleteDoc(doc(adminDb, 'adSlots', 'ad-legacy-deletable')));

  // 9. Mutating, injecting, or deleting legacy/private/unknown fields on /adSlots is rejected even for verified Admins
  const prohibitedPayloads = [
    { impressions: 100 },
    { clicks: 10 },
    { revenue: 45.5 },
    { ctr: 2.5 },
    { campaignPerformance: { score: 90 } },
    { internalTracking: 'utm_secret' },
    { lastUpdated: '2026-11-12T00:00:00Z' },
    { unknownExtraField: 'shadow' }
  ];
  for (const extra of prohibitedPayloads) {
    await assertFails(setDoc(doc(adminDb, 'adSlots', 'ad-native'), { ...validPublicSlot, ...extra }));
    await assertFails(updateDoc(doc(adminDb, 'adSlots', 'ad-native'), extra));
    await assertFails(updateDoc(doc(adminDb, 'adSlots', 'ad-legacy-unmigrated'), extra));
  }
  await assertFails(updateDoc(doc(adminDb, 'adSlots', 'ad-legacy-unmigrated'), { impressions: deleteField() }));

  // 10. Admin-only /adMetrics, /adMetricsArchive & /analytics
  await assertFails(getDoc(doc(unauthDb, 'adMetrics', 'ad-native')));
  await assertFails(getDocs(collection(unauthDb, 'adMetrics')));
  await assertFails(getDocs(collection(ordinaryDb, 'adMetrics')));
  await assertFails(getDocs(collection(unverifiedAdminDb, 'adMetrics')));
  await assertFails(setDoc(doc(unauthDb, 'adMetrics', 'ad-native'), { impressions: 999 }));
  await assertFails(updateDoc(doc(unauthDb, 'adMetrics', 'ad-native'), { impressions: 999 }));
  await assertFails(setDoc(doc(ordinaryDb, 'adMetrics', 'ad-native'), { impressions: 999 }));
  await assertSucceeds(setDoc(doc(adminDb, 'adMetrics', 'ad-native'), { id: 'ad-native', impressions: 250, clicks: 12 }));
  await assertSucceeds(getDoc(doc(docAdminDb, 'adMetrics', 'ad-native')));
  await assertSucceeds(getDocs(collection(adminDb, 'adMetrics')));
  await assertSucceeds(getDocs(collection(docAdminDb, 'adMetrics')));
  await assertSucceeds(getDocs(collection(adminDb, 'articlePrivate')));
  await assertSucceeds(getDocs(collection(adminDb, 'analytics')));
  await assertFails(getDoc(doc(unauthDb, 'adMetricsArchive', 'ad-native', 'chunks', 'c1')));
  await assertFails(getDoc(doc(ordinaryDb, 'adMetricsArchive', 'ad-native', 'chunks', 'c1')));
  await assertFails(setDoc(doc(unauthDb, 'adMetricsArchive', 'ad-native', 'chunks', 'c1'), { chunkIndex: 0 }));
  await assertSucceeds(getDoc(doc(adminDb, 'adMetricsArchive', 'ad-native', 'chunks', 'c1')));
  await assertSucceeds(setDoc(doc(adminDb, 'adMetricsArchive', 'ad-native', 'chunks', 'c2'), { chunkIndex: 1 }));

  await assertFails(getDoc(doc(unauthDb, 'analytics', 'live_telemetry')));
  await assertFails(setDoc(doc(unauthDb, 'analytics', 'live_telemetry'), { totalPageviews: 0 }));
  await assertFails(setDoc(doc(unauthDb, 'analytics', 'live_telemetry'), { totalPageviews: increment(1), lastUpdated: '2026-11-20T00:00:00Z' }, { merge: true }));
  await assertFails(updateDoc(doc(unauthDb, 'analytics', 'live_telemetry'), { totalPageviews: 0 }));
  await assertFails(updateDoc(doc(unauthDb, 'analytics', 'live_telemetry'), { totalPageviews: increment(1) }));
  await assertFails(setDoc(doc(ordinaryDb, 'analytics', 'live_telemetry'), { totalPageviews: 0 }));
  await assertFails(setDoc(doc(ordinaryDb, 'analytics', 'live_telemetry'), { totalPageviews: increment(1), lastUpdated: '2026-11-20T00:00:00Z' }, { merge: true }));
  await assertSucceeds(getDoc(doc(adminDb, 'analytics', 'live_telemetry')));

  // 10b. Admin-only /media library metadata collection
  const validMediaDoc = {
    id: 'media-001',
    name: 'hero-diagram.webp',
    url: '/uploads/media/hero-diagram-1764400000-a1b2.webp',
    mediaType: 'image',
    mimeType: 'image/webp',
    sizeBytes: 42000,
    alt: 'Editorial diagram',
    width: 1200,
    height: 675,
    createdAt: '2026-11-29T08:00:00Z',
    uploadedByUid: 'admin_001',
    uploadedByEmail: 'ashfaqtayyab318@gmail.com'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'media', 'media-001'), validMediaDoc));
  await assertSucceeds(getDoc(doc(adminDb, 'media', 'media-001')));
  await assertSucceeds(getDocs(collection(adminDb, 'media')));
  await assertSucceeds(updateDoc(doc(adminDb, 'media', 'media-001'), { name: 'updated-diagram.webp', alt: 'Updated diagram' }));
  // Media security rejections (unauth, ordinary user, identity spoof, shadow field, immutable url change)
  await assertFails(getDoc(doc(unauthDb, 'media', 'media-001')));
  await assertFails(getDocs(collection(unauthDb, 'media')));
  await assertFails(getDocs(collection(ordinaryDb, 'media')));
  await assertFails(setDoc(doc(ordinaryDb, 'media', 'media-002'), { ...validMediaDoc, id: 'media-002', uploadedByUid: 'user_123', uploadedByEmail: 'reader@example.com' }));
  await assertFails(setDoc(doc(adminDb, 'media', 'media-forged'), { ...validMediaDoc, id: 'media-forged', uploadedByUid: 'someone_else' }));
  await assertFails(setDoc(doc(adminDb, 'media', 'media-shadow'), { ...validMediaDoc, id: 'media-shadow', isPublicAdmin: true }));
  await assertFails(updateDoc(doc(adminDb, 'media', 'media-001'), { url: '/uploads/media/hijacked.webp' }));
  await assertSucceeds(deleteDoc(doc(adminDb, 'media', 'media-001')));

  // 10c. Public-read / Admin-write /categories collection (Categories & Topic Clusters)
  const validCategoryDoc = {
    id: 'cat-science',
    slug: 'science',
    name: 'Science',
    shortLabel: 'Science',
    kicker: 'Physics · Climate · Space',
    headline: 'Frontier Physical Sciences & Instrumentation',
    description: 'Peer-reviewed coverage of climate instrumentation, space propulsion, and condensed-matter physics.',
    metaTitle: 'Science Research & Physical Sciences Analysis',
    metaDescription: 'Primary-sourced briefings covering physics, earth observation, and instrumentation.',
    pillarTopic: 'Experimental Physics & Earth Systems',
    clusters: ['Condensed Matter', 'Orbital Telemetry'],
    faqs: [{ question: 'What belongs in Science?', answer: 'Primary-sourced physical sciences.' }],
    order: 5,
    updatedAt: '2026-11-29T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'categories', 'cat-science'), validCategoryDoc));
  await assertSucceeds(getDoc(doc(unauthDb, 'categories', 'cat-science')));
  await assertSucceeds(getDocs(collection(unauthDb, 'categories')));
  await assertSucceeds(updateDoc(doc(adminDb, 'categories', 'cat-science'), { clusters: ['Condensed Matter', 'Orbital Telemetry', 'Cryogenics'], updatedAt: '2026-11-29T10:05:00Z' }));
  await assertFails(setDoc(doc(unauthDb, 'categories', 'cat-hack'), { ...validCategoryDoc, id: 'cat-hack' }));
  await assertFails(setDoc(doc(ordinaryDb, 'categories', 'cat-hack'), { ...validCategoryDoc, id: 'cat-hack' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'categories', 'cat-science'), { name: 'Hacked' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'categories', 'cat-science')));
  await assertFails(setDoc(doc(adminDb, 'categories', 'cat-empty-clusters'), { ...validCategoryDoc, id: 'cat-empty-clusters', clusters: [] }));
  await assertFails(setDoc(doc(adminDb, 'categories', 'cat-bad-slug'), { ...validCategoryDoc, id: 'cat-bad-slug', slug: 'Invalid Slug!' }));
  await assertSucceeds(deleteDoc(doc(adminDb, 'categories', 'cat-science')));

  // 10d. Public-read / Admin-write /authors collection (Editorial Masthead Authors)
  const validAuthorDoc = {
    id: 'auth-test-007',
    slug: 'nadia-khoury',
    name: 'Dr. Nadia Khoury',
    role: 'Principal Bioengineering Correspondent',
    department: 'Science Desk',
    institution: 'EIRVAN Life Sciences Desk',
    avatar: '/images/authors/evelyn-vance-400.webp',
    bio: 'Dr. Nadia Khoury investigates biomanufacturing instrumentation and clinical diagnostics.',
    shortBio: 'Covers biomanufacturing instrumentation and translational diagnostics.',
    location: 'London · Basel',
    expertise: ['Biomanufacturing', 'Clinical Diagnostics'],
    education: 'Ph.D. in Bioengineering, Imperial College London',
    socialLinks: {
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/author/nadia-khoury'
    },
    verified: true,
    order: 6,
    updatedAt: '2026-11-29T11:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'authors', 'auth-test-007'), validAuthorDoc));
  await assertSucceeds(getDoc(doc(unauthDb, 'authors', 'auth-test-007')));
  await assertSucceeds(getDocs(collection(unauthDb, 'authors')));
  await assertSucceeds(updateDoc(doc(adminDb, 'authors', 'auth-test-007'), { role: 'Senior Bioengineering Editor', updatedAt: '2026-11-29T11:05:00Z' }));
  await assertFails(setDoc(doc(unauthDb, 'authors', 'auth-hack'), { ...validAuthorDoc, id: 'auth-hack' }));
  await assertFails(setDoc(doc(ordinaryDb, 'authors', 'auth-hack'), { ...validAuthorDoc, id: 'auth-hack' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'authors', 'auth-test-007'), { name: 'Hacked Author' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'authors', 'auth-test-007')));
  await assertFails(setDoc(doc(adminDb, 'authors', 'auth-empty-exp'), { ...validAuthorDoc, id: 'auth-empty-exp', expertise: [] }));
  await assertFails(setDoc(doc(adminDb, 'authors', 'auth-bad-slug'), { ...validAuthorDoc, id: 'auth-bad-slug', slug: 'Bad Author!' }));
  await assertFails(setDoc(doc(adminDb, 'authors', 'auth-shadow-social'), { ...validAuthorDoc, id: 'auth-shadow-social', socialLinks: { secretHandle: 'hack' } }));
  await assertSucceeds(deleteDoc(doc(adminDb, 'authors', 'auth-test-007')));

  // 10e. Digital Products (/digitalProducts, /digitalProductPrivate, /digitalProductOrders, /digitalProductDownloads)
  const validDigitalProductPub = {
    id: 'prod-pub-1',
    slug: 'quantitative-valuation-kit',
    title: 'Quantitative Valuation Model & Checklist',
    shortDescription: 'Spreadsheet toolkit and reference handbook for equity modeling.',
    fullDescription: 'Complete workbook and methodology manual.',
    category: 'Business',
    productType: 'spreadsheet',
    coverImage: '/images/editorial/about-library-1200.webp',
    previewImages: ['/images/editorial/about-library-600.webp'],
    highlights: ['DCF template', 'Sensitivity tables'],
    accessType: 'paid',
    price: 29,
    salePrice: 19,
    currency: 'USD',
    files: [
      {
        id: 'file-main-1',
        fileName: 'valuation-kit.xlsx',
        label: 'Primary Spreadsheet (.xlsx)',
        format: 'xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: 245000,
        isSample: false,
        isPrimary: true,
        uploadedAt: '2026-12-01T10:00:00Z'
      }
    ],
    status: 'published',
    isFeatured: true,
    publishedAt: '2026-12-01T10:00:00Z',
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    downloadCount: 0,
    metaTitle: 'Quantitative Valuation Model & Checklist',
    metaDescription: 'Downloadable DCF spreadsheet model and workbook.',
    canonicalUrl: 'https://eirvan.com/store/quantitative-valuation-kit'
  };
  const validDigitalProductDraft = {
    ...validDigitalProductPub,
    id: 'prod-draft-1',
    slug: 'internal-draft-guide',
    status: 'draft'
  };
  const validDigitalProductPkrFull = {
    ...validDigitalProductPub,
    id: 'prod-pkr-full-1',
    slug: 'pakistan-tax-playbook',
    title: 'Pakistan Tax & Compliance Playbook',
    price: 3500,
    salePrice: null,
    currency: 'PKR'
  };
  const validDigitalProductFree = {
    ...validDigitalProductPub,
    id: 'prod-free-1',
    slug: 'free-starter-checklist',
    accessType: 'free',
    price: 0,
    salePrice: 0
  };

  // Seed a legacy/external scheduled-status digital product bypassing rules (rules allow draft|published writes)
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const seedDb = context.firestore();
    await setDoc(doc(seedDb, 'digitalProducts', 'prod-sched-1'), {
      ...validDigitalProductPub,
      id: 'prod-sched-1',
      slug: 'scheduled-release-kit',
      status: 'scheduled',
      publishedAt: '2099-01-01T00:00:00Z'
    });
  });

  // Digital products CRUD & public visibility controls
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProducts', 'prod-pub-1'), validDigitalProductPub));
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProducts', 'prod-draft-1'), validDigitalProductDraft));
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProducts', 'prod-pkr-full-1'), validDigitalProductPkrFull));
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProducts', 'prod-free-1'), validDigitalProductFree));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'digitalProducts', 'prod-pub-1'), {
      isFeatured: false,
      updatedAt: '2026-12-01T10:05:00Z'
    })
  );
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProducts', 'prod-temp-del'), { ...validDigitalProductDraft, id: 'prod-temp-del', slug: 'temp-del-guide' }));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProducts', 'prod-temp-del')));

  // Public read/list restricted to published status; draft and scheduled products denied to customers/visitors
  await assertSucceeds(getDoc(doc(unauthDb, 'digitalProducts', 'prod-pub-1')));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'digitalProducts', 'prod-pub-1')));
  await assertFails(getDoc(doc(unauthDb, 'digitalProducts', 'prod-draft-1')));
  await assertFails(getDoc(doc(ordinaryDb, 'digitalProducts', 'prod-draft-1')));
  await assertFails(getDoc(doc(unauthDb, 'digitalProducts', 'prod-sched-1')));
  await assertFails(getDoc(doc(ordinaryDb, 'digitalProducts', 'prod-sched-1')));
  await assertSucceeds(getDoc(doc(adminDb, 'digitalProducts', 'prod-draft-1')));
  await assertSucceeds(getDoc(doc(adminDb, 'digitalProducts', 'prod-sched-1')));
  await assertFails(getDocs(collection(unauthDb, 'digitalProducts')));
  await assertFails(getDocs(collection(ordinaryDb, 'digitalProducts')));
  await assertFails(getDocs(query(collection(unauthDb, 'digitalProducts'), where('status', '==', 'draft'))));
  await assertFails(getDocs(query(collection(ordinaryDb, 'digitalProducts'), where('status', '==', 'scheduled'))));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'digitalProducts'), where('status', '==', 'published'))));
  await assertSucceeds(getDocs(query(collection(ordinaryDb, 'digitalProducts'), where('status', '==', 'published'))));

  // Public +1 downloadCount increment allowed; customer/public mutations to price, status, or protected storage metadata rejected
  await assertSucceeds(updateDoc(doc(unauthDb, 'digitalProducts', 'prod-pub-1'), { downloadCount: increment(1) }));
  await assertFails(updateDoc(doc(unauthDb, 'digitalProducts', 'prod-pub-1'), { downloadCount: 999 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProducts', 'prod-pub-1'), { price: 0 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProducts', 'prod-pub-1'), { salePrice: 0 }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProducts', 'prod-draft-1'), { status: 'published' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProducts', 'prod-pub-1'), { status: 'draft' }));
  await assertFails(
    updateDoc(doc(ordinaryDb, 'digitalProducts', 'prod-pub-1'), {
      files: [{ ...validDigitalProductPub.files[0], storageKey: 'hijacked.dat' }]
    })
  );
  await assertFails(
    setDoc(doc(adminDb, 'digitalProducts', 'prod-leak-key'), {
      ...validDigitalProductPub,
      id: 'prod-leak-key',
      files: [{ ...validDigitalProductPub.files[0], storageKey: 'secret-disk-file.dat' }]
    })
  );

  // Private product metadata (/digitalProductPrivate): admin-only read & write
  const validPrivateManifest = {
    productId: 'prod-pub-1',
    files: [
      {
        id: 'file-main-1',
        fileName: 'valuation-kit.xlsx',
        storageKey: 'prod-pub-1-abc12345.xlsx.dat',
        sha256: 'a'.repeat(64),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        sizeBytes: 245000,
        isSample: false,
        isPrimary: true,
        uploadedAt: '2026-12-01T10:00:00Z'
      }
    ],
    updatedAt: '2026-12-01T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProductPrivate', 'prod-pub-1'), validPrivateManifest));
  await assertSucceeds(getDoc(doc(adminDb, 'digitalProductPrivate', 'prod-pub-1')));
  await assertSucceeds(getDocs(collection(adminDb, 'digitalProductPrivate')));
  await assertSucceeds(updateDoc(doc(adminDb, 'digitalProductPrivate', 'prod-pub-1'), { adminNotes: 'Verified SHA256 digest', updatedAt: '2026-12-01T10:06:00Z' }));
  await assertFails(getDoc(doc(unauthDb, 'digitalProductPrivate', 'prod-pub-1')));
  await assertFails(getDoc(doc(ordinaryDb, 'digitalProductPrivate', 'prod-pub-1')));
  await assertFails(getDocs(collection(unauthDb, 'digitalProductPrivate')));
  await assertFails(getDocs(collection(ordinaryDb, 'digitalProductPrivate')));
  await assertFails(setDoc(doc(unauthDb, 'digitalProductPrivate', 'prod-pub-1'), validPrivateManifest));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductPrivate', 'prod-pub-1'), validPrivateManifest));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProductPrivate', 'prod-pub-1'), { adminNotes: 'Customer tamper' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'digitalProductPrivate', 'prod-pub-1')));

  // Orders (/digitalProductOrders): sale-price & regular-price pending order creation + tamper rejections
  const pendingSaleOrder = {
    id: 'ord-user-1',
    productId: 'prod-pub-1',
    productSlug: 'quantitative-valuation-kit',
    productTitle: 'Quantitative Valuation Model & Checklist',
    customerUid: 'user_123',
    customerEmail: 'reader@example.com',
    amount: 19,
    currency: 'USD',
    status: 'pending',
    gatewayProvider: 'gateway-pending',
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z'
  };
  const pendingRegularOrder = {
    id: 'ord-user-pkr',
    productId: 'prod-pkr-full-1',
    productSlug: 'pakistan-tax-playbook',
    productTitle: 'Pakistan Tax & Compliance Playbook',
    customerUid: 'user_123',
    customerEmail: 'reader@example.com',
    amount: 3500,
    currency: 'PKR',
    status: 'pending',
    gatewayProvider: 'gateway-pending',
    createdAt: '2026-12-02T10:01:00Z',
    updatedAt: '2026-12-02T10:01:00Z'
  };
  await assertSucceeds(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-1'), pendingSaleOrder));
  await assertSucceeds(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-pkr'), pendingRegularOrder));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-1')));
  await assertSucceeds(getDocs(query(collection(ordinaryDb, 'digitalProductOrders'), where('customerUid', '==', 'user_123'))));

  // Cross-customer and unauthenticated order reads/queries denied
  await assertFails(getDoc(doc(unauthDb, 'digitalProductOrders', 'ord-user-1')));
  await assertFails(getDoc(doc(ordinaryOtherDb, 'digitalProductOrders', 'ord-user-1')));
  await assertFails(getDocs(collection(ordinaryOtherDb, 'digitalProductOrders')));
  await assertFails(getDocs(query(collection(ordinaryOtherDb, 'digitalProductOrders'), where('customerUid', '==', 'user_123'))));

  // Customer order tamper & bypass denials
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-low'), { ...pendingSaleOrder, id: 'ord-bad-low', amount: 1 }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-high'), { ...pendingSaleOrder, id: 'ord-bad-high', amount: 29 }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-zero'), { ...pendingSaleOrder, id: 'ord-bad-zero', amount: 0 }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-currency'), { ...pendingSaleOrder, id: 'ord-bad-currency', currency: 'PKR' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-free-prod'), { ...pendingSaleOrder, id: 'ord-free-prod', productId: 'prod-free-1', productSlug: 'free-starter-checklist' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-draft-prod'), { ...pendingSaleOrder, id: 'ord-draft-prod', productId: 'prod-draft-1', productSlug: 'internal-draft-guide' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-missing-prod'), { ...pendingSaleOrder, id: 'ord-missing-prod', productId: 'prod-nonexistent-999' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-ref'), { ...pendingSaleOrder, id: 'ord-bad-ref', gatewayReference: 'SPOOFED_TXN' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-gw'), { ...pendingSaleOrder, id: 'ord-bad-gw', gatewayProvider: 'manual-admin-approval' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-bad-audit'), { ...pendingSaleOrder, id: 'ord-bad-audit', approvedByUid: 'user_123' }));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-spoof-paid'), { ...pendingSaleOrder, id: 'ord-spoof-paid', status: 'paid' }));
  await assertFails(setDoc(doc(unverifiedCustomerDb, 'digitalProductOrders', 'ord-unverified'), { ...pendingSaleOrder, id: 'ord-unverified', customerUid: 'user_unverified', customerEmail: 'unverified@example.com' }));
  await assertFails(setDoc(doc(unauthDb, 'digitalProductOrders', 'ord-anon'), { ...pendingSaleOrder, id: 'ord-anon' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-1'), { status: 'paid' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-1'), { customerName: 'Changed Name' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-1')));

  // Admin immutable amount/currency & strict server-side manual approval validation
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { amount: 1, updatedAt: '2026-12-02T10:04:00Z' }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { currency: 'PKR', updatedAt: '2026-12-02T10:04:00Z' }));

  const validApprovalPayload = {
    status: 'paid',
    gatewayProvider: 'manual-admin-approval',
    gatewayReference: 'RAAST-102938',
    approvedByUid: 'admin_001',
    approvedByEmail: 'ashfaqtayyab318@gmail.com',
    approvedAt: '2026-12-02T10:05:00Z',
    manualApproval: true,
    approvalNote: 'Verified bank transfer receipt',
    updatedAt: '2026-12-02T10:05:00Z'
  };

  // Customer cannot perform manual approval even with full audit payload
  await assertFails(
    updateDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-user-1'), {
      ...validApprovalPayload,
      approvedByUid: 'user_123',
      approvedByEmail: 'reader@example.com'
    })
  );

  // Missing required manual approval audit fields rejected
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { status: 'paid', updatedAt: '2026-12-02T10:04:30Z' }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { ...validApprovalPayload, manualApproval: false }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { ...validApprovalPayload, gatewayProvider: 'stripe' }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { ...validApprovalPayload, approvedAt: '' }));

  // Spoofed approval identity rejected
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { ...validApprovalPayload, approvedByUid: 'staff_99' }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), { ...validApprovalPayload, approvedByEmail: 'staff@eirvan.com' }));

  // Seed tampered/mismatched-price, mismatched-currency, non-pending, and missing-product orders bypassing rules;
  // direct Admin SDK approval MUST be rejected by Firestore rules
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const seedDb = context.firestore();
    await setDoc(doc(seedDb, 'digitalProductOrders', 'ord-tampered-price'), {
      ...pendingSaleOrder,
      id: 'ord-tampered-price',
      amount: 1
    });
    await setDoc(doc(seedDb, 'digitalProductOrders', 'ord-tampered-currency'), {
      ...pendingSaleOrder,
      id: 'ord-tampered-currency',
      currency: 'PKR'
    });
    await setDoc(doc(seedDb, 'digitalProductOrders', 'ord-cancelled'), {
      ...pendingSaleOrder,
      id: 'ord-cancelled',
      status: 'cancelled'
    });
    await setDoc(doc(seedDb, 'digitalProductOrders', 'ord-orphan-prod'), {
      ...pendingSaleOrder,
      id: 'ord-orphan-prod',
      productId: 'prod-deleted-missing'
    });
  });

  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-tampered-price'), validApprovalPayload));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-tampered-currency'), validApprovalPayload));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-cancelled'), validApprovalPayload));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-orphan-prod'), validApprovalPayload));

  // If product price increases after pending order creation, approving stale lower-priced order via direct SDK is rejected
  await assertSucceeds(updateDoc(doc(adminDb, 'digitalProducts', 'prod-pkr-full-1'), { price: 4500, updatedAt: '2026-12-02T10:04:45Z' }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-pkr'), validApprovalPayload));
  await assertSucceeds(updateDoc(doc(adminDb, 'digitalProducts', 'prod-pkr-full-1'), { price: 3500, updatedAt: '2026-12-02T10:04:50Z' }));

  // Authorized admin manual approval succeeds when price, currency, pending state, product existence & audit identity match
  await assertSucceeds(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), validApprovalPayload));
  await assertSucceeds(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-pkr'), validApprovalPayload));
  // Non-super-admin (/admins/{uid}) can also approve a valid order without hitting expression limits
  await assertSucceeds(setDoc(doc(ordinaryDb, 'digitalProductOrders', 'ord-doc-admin-ok'), { ...pendingSaleOrder, id: 'ord-doc-admin-ok' }));
  await assertSucceeds(
    updateDoc(doc(docAdminDb, 'digitalProductOrders', 'ord-doc-admin-ok'), {
      ...validApprovalPayload,
      approvedByUid: 'staff_99',
      approvedByEmail: 'staff@eirvan.com'
    })
  );
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-doc-admin-ok')));
  // Re-approving already paid order rejected (must transition from pending)
  await assertFails(updateDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1'), validApprovalPayload));

  // Digital Product Downloads (/digitalProductDownloads): own-record read only, cross-customer/unauth denied, updates prohibited
  const validDownloadUser1 = {
    id: 'dl-user-1',
    productId: 'prod-pub-1',
    fileId: 'file-main-1',
    orderId: 'ord-user-1',
    customerUid: 'user_123',
    isSample: false,
    accessMode: 'paid-order',
    downloadedAt: '2026-12-02T10:10:00Z'
  };
  const validDownloadUserOther = {
    id: 'dl-user-other',
    productId: 'prod-pub-1',
    fileId: 'file-main-1',
    orderId: 'ord-user-other',
    customerUid: 'user_456',
    isSample: false,
    accessMode: 'paid-order',
    downloadedAt: '2026-12-02T10:11:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProductDownloads', 'dl-user-1'), validDownloadUser1));
  await assertSucceeds(setDoc(doc(adminDb, 'digitalProductDownloads', 'dl-user-other'), validDownloadUserOther));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'digitalProductDownloads', 'dl-user-1')));
  await assertSucceeds(getDocs(query(collection(ordinaryDb, 'digitalProductDownloads'), where('customerUid', '==', 'user_123'))));
  await assertFails(getDoc(doc(ordinaryOtherDb, 'digitalProductDownloads', 'dl-user-1')));
  await assertFails(getDocs(collection(ordinaryOtherDb, 'digitalProductDownloads')));
  await assertFails(getDocs(query(collection(ordinaryOtherDb, 'digitalProductDownloads'), where('customerUid', '==', 'user_123'))));
  await assertFails(getDoc(doc(unauthDb, 'digitalProductDownloads', 'dl-user-1')));
  await assertFails(getDocs(collection(unauthDb, 'digitalProductDownloads')));
  await assertFails(getDoc(doc(unverifiedCustomerDb, 'digitalProductDownloads', 'dl-user-1')));
  await assertFails(setDoc(doc(ordinaryDb, 'digitalProductDownloads', 'dl-cust-create'), { ...validDownloadUser1, id: 'dl-cust-create' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'digitalProductDownloads', 'dl-user-1'), { accessMode: 'free' }));
  await assertFails(updateDoc(doc(adminDb, 'digitalProductDownloads', 'dl-user-1'), { accessMode: 'free' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'digitalProductDownloads', 'dl-user-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductDownloads', 'dl-user-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductDownloads', 'dl-user-other')));

  // Cleanup Digital Products test fixtures
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-user-pkr')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-tampered-price')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-tampered-currency')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-cancelled')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductOrders', 'ord-orphan-prod')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProductPrivate', 'prod-pub-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProducts', 'prod-free-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProducts', 'prod-pkr-full-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProducts', 'prod-pub-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProducts', 'prod-draft-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'digitalProducts', 'prod-sched-1')));

  // 10b. Affiliate Marketing System (Phase 2): platforms, products, offers, settings, clicks & article affiliateSections
  const validPlatformActive = {
    id: 'amazon',
    name: 'Amazon',
    slug: 'amazon',
    domainPatterns: ['amazon.com', 'amzn.to'],
    defaultButtonLabel: 'Check Price on Amazon',
    accentColor: '#ff9900',
    isActive: true,
    displayOrder: 1,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  };
  const validPlatformInactive = {
    ...validPlatformActive,
    id: 'legacy-plat',
    name: 'Legacy Mall',
    slug: 'legacy-mall',
    isActive: false,
    displayOrder: 20
  };
  await assertSucceeds(setDoc(doc(adminDb, 'affiliatePlatforms', 'amazon'), validPlatformActive));
  await assertSucceeds(setDoc(doc(adminDb, 'affiliatePlatforms', 'legacy-plat'), validPlatformInactive));
  await assertSucceeds(getDoc(doc(unauthDb, 'affiliatePlatforms', 'amazon')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'affiliatePlatforms'), where('isActive', '==', true))));
  await assertFails(getDoc(doc(unauthDb, 'affiliatePlatforms', 'legacy-plat')));
  await assertFails(getDocs(collection(unauthDb, 'affiliatePlatforms')));
  await assertFails(setDoc(doc(ordinaryDb, 'affiliatePlatforms', 'rogue'), { ...validPlatformActive, id: 'rogue', slug: 'rogue' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'affiliatePlatforms', 'amazon')));
  await assertFails(setDoc(doc(adminDb, 'affiliatePlatforms', 'bad-color'), { ...validPlatformActive, id: 'bad-color', accentColor: 'red' }));

  const validAffiliateProductPub = {
    id: 'aff-prod-1',
    title: 'Keychron Q1 Pro Mechanical Keyboard',
    slug: 'keychron-q1-pro',
    shortDescription: 'Wireless aluminum mechanical keyboard for deep-work desks.',
    fullDescription: 'Full review and hardware notes for technical writers and analysts.',
    mainImageUrl: 'https://cdn.example.com/keychron.jpg',
    galleryImages: ['https://cdn.example.com/keychron-2.jpg'],
    keyFeatures: ['QMK/VIA programmable', 'CNC aluminum chassis'],
    specs: [{ label: 'Layout', value: '75%' }],
    highlights: ['Hot-swappable'],
    displayPrice: 199,
    originalPrice: 219,
    currency: 'USD',
    rating: 4.8,
    categories: ['Desk Gear'],
    featured: true,
    status: 'published',
    showInStore: true,
    preferredTemplate: 'comparison-offers',
    assignedArticleIds: ['art-001'],
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  };
  const validAffiliateProductDraft = {
    ...validAffiliateProductPub,
    id: 'aff-prod-draft',
    slug: 'unreleased-monitor',
    title: 'Unreleased Studio Monitor',
    status: 'draft'
  };

  // Admin can batch-create published product + offer atomically (uses existsAfter in rules)
  const affBatch = writeBatch(adminDb);
  affBatch.set(doc(adminDb, 'affiliateProducts', 'aff-prod-1'), validAffiliateProductPub);
  affBatch.set(doc(adminDb, 'affiliateOffers', 'aff-off-1'), {
    id: 'aff-off-1',
    productId: 'aff-prod-1',
    platformId: 'amazon',
    platformName: 'Amazon',
    affiliateUrl: 'https://www.amazon.com/dp/B0EXAMPLE?tag=eirvan-20',
    currentPrice: 199,
    originalPrice: 219,
    currency: 'USD',
    availabilityText: 'In Stock',
    customButtonLabel: 'Check Price',
    isActive: true,
    displayOrder: 1,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  });
  await assertSucceeds(affBatch.commit());

  await assertSucceeds(setDoc(doc(adminDb, 'affiliateProducts', 'aff-prod-draft'), validAffiliateProductDraft));
  await assertSucceeds(
    setDoc(doc(adminDb, 'affiliateOffers', 'aff-off-inactive'), {
      id: 'aff-off-inactive',
      productId: 'aff-prod-1',
      platformId: 'amazon',
      affiliateUrl: 'https://www.amazon.com/dp/B0INACTIVE?tag=eirvan-20',
      currency: 'USD',
      isActive: false,
      displayOrder: 2,
      createdAt: '2026-12-05T10:00:00Z',
      updatedAt: '2026-12-05T10:00:00Z'
    })
  );
  await assertSucceeds(
    setDoc(doc(adminDb, 'affiliateOffers', 'aff-off-draft-prod'), {
      id: 'aff-off-draft-prod',
      productId: 'aff-prod-draft',
      platformId: 'amazon',
      affiliateUrl: 'https://www.amazon.com/dp/B0DRAFTPROD?tag=eirvan-20',
      currency: 'USD',
      isActive: true,
      displayOrder: 1,
      createdAt: '2026-12-05T10:00:00Z',
      updatedAt: '2026-12-05T10:00:00Z'
    })
  );

  // Public & ordinary reads vs drafts/tampering
  await assertSucceeds(getDoc(doc(unauthDb, 'affiliateProducts', 'aff-prod-1')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'affiliateProducts'), where('status', '==', 'published'))));
  await assertFails(getDoc(doc(unauthDb, 'affiliateProducts', 'aff-prod-draft')));
  await assertFails(getDocs(collection(unauthDb, 'affiliateProducts')));
  await assertFails(setDoc(doc(ordinaryDb, 'affiliateProducts', 'aff-prod-hack'), { ...validAffiliateProductPub, id: 'aff-prod-hack', slug: 'hack' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'affiliateProducts', 'aff-prod-1')));

  // Offers: public gets active offer for published product only; rejects inactive offer, draft-product offer, & bad URLs
  await assertSucceeds(getDoc(doc(unauthDb, 'affiliateOffers', 'aff-off-1')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'affiliateOffers'), where('isActive', '==', true))));
  await assertFails(getDoc(doc(unauthDb, 'affiliateOffers', 'aff-off-inactive')));
  await assertFails(getDoc(doc(unauthDb, 'affiliateOffers', 'aff-off-draft-prod')));
  await assertFails(setDoc(doc(ordinaryDb, 'affiliateOffers', 'aff-off-hack'), {
    id: 'aff-off-hack',
    productId: 'aff-prod-1',
    platformId: 'amazon',
    affiliateUrl: 'https://evil.example/hijack',
    currency: 'USD',
    isActive: true,
    displayOrder: 9,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  }));
  await assertFails(setDoc(doc(adminDb, 'affiliateOffers', 'aff-off-bad-url'), {
    id: 'aff-off-bad-url',
    productId: 'aff-prod-1',
    platformId: 'amazon',
    affiliateUrl: 'javascript:alert(1)',
    currency: 'USD',
    isActive: true,
    displayOrder: 3,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  }));
  await assertFails(setDoc(doc(adminDb, 'affiliateOffers', 'aff-off-orphan'), {
    id: 'aff-off-orphan',
    productId: 'aff-prod-missing',
    platformId: 'amazon',
    affiliateUrl: 'https://www.amazon.com/dp/B0ORPHAN',
    currency: 'USD',
    isActive: true,
    displayOrder: 3,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z'
  }));

  // Global Affiliate Settings
  const validAffSettings = {
    id: 'global',
    defaultBlogTemplate: 'comparison-offers',
    defaultStoreTemplate: 'product-grid',
    productsPerRow: 3,
    defaultButtonText: 'Check Price',
    showPrices: true,
    showOriginalPrices: true,
    showMarketplaceNames: true,
    showMarketplaceLogos: true,
    defaultRecommendationLabel: 'Recommended Gear',
    affiliateDisclosureText: 'Eirvan may earn a commission from qualifying partner purchases.',
    spacingPreset: 'comfortable',
    mobileDisplayMode: 'stack',
    updatedAt: '2026-12-05T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'affiliateSettings', 'global'), validAffSettings));
  await assertSucceeds(getDoc(doc(unauthDb, 'affiliateSettings', 'global')));
  await assertFails(getDocs(collection(unauthDb, 'affiliateSettings')));
  await assertFails(setDoc(doc(ordinaryDb, 'affiliateSettings', 'global'), validAffSettings));
  await assertFails(deleteDoc(doc(adminDb, 'affiliateSettings', 'global')));
  await assertFails(setDoc(doc(adminDb, 'affiliateSettings', 'other-doc'), { ...validAffSettings, id: 'other-doc' }));

  // Affiliate Clicks: public can log valid privacy-safe clicks on published product + active offer ONLY; admin-only read; zero updates/deletes
  const validClick = {
    id: 'clk_test_1',
    productId: 'aff-prod-1',
    platformId: 'amazon',
    offerId: 'aff-off-1',
    articleId: 'art-001',
    placement: 'after-intro',
    template: 'comparison-offers',
    source: 'article',
    createdAt: '2026-12-05T10:15:00Z'
  };
  await assertSucceeds(setDoc(doc(unauthDb, 'affiliateClicks', 'clk_test_1'), validClick));
  await assertFails(getDoc(doc(unauthDb, 'affiliateClicks', 'clk_test_1')));
  await assertFails(getDoc(doc(ordinaryDb, 'affiliateClicks', 'clk_test_1')));
  await assertFails(getDocs(collection(ordinaryDb, 'affiliateClicks')));
  await assertSucceeds(getDoc(doc(adminDb, 'affiliateClicks', 'clk_test_1')));
  await assertSucceeds(getDocs(collection(adminDb, 'affiliateClicks')));
  await assertFails(updateDoc(doc(adminDb, 'affiliateClicks', 'clk_test_1'), { source: 'store' }));
  await assertFails(deleteDoc(doc(adminDb, 'affiliateClicks', 'clk_test_1')));
  // Forged click rejections: draft product, inactive offer, mismatched platformId, or PII leakage
  await assertFails(setDoc(doc(unauthDb, 'affiliateClicks', 'clk_bad_draft'), {
    ...validClick,
    id: 'clk_bad_draft',
    productId: 'aff-prod-draft',
    offerId: 'aff-off-draft-prod'
  }));
  await assertFails(setDoc(doc(unauthDb, 'affiliateClicks', 'clk_bad_inactive'), {
    ...validClick,
    id: 'clk_bad_inactive',
    offerId: 'aff-off-inactive'
  }));
  await assertFails(setDoc(doc(unauthDb, 'affiliateClicks', 'clk_bad_plat'), {
    ...validClick,
    id: 'clk_bad_plat',
    platformId: 'ebay'
  }));
  await assertFails(setDoc(doc(unauthDb, 'affiliateClicks', 'clk_bad_pii'), {
    ...validClick,
    id: 'clk_bad_pii',
    ip: '1.2.3.4',
    email: 'reader@example.com'
  }));

  // Attaching affiliateSections to an already-published & approved article preserves existing approval without invalidating signature
  await assertSucceeds(setDoc(doc(adminDb, 'articles', 'art-aff-pub-1'), validPublishedPayload));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-aff-pub-1'), {
      affiliateSections: [
        {
          id: 'affsec-1',
          title: 'Recommended Tools',
          recommendationLabel: 'Editor Pick',
          productIds: ['aff-prod-1'],
          templateOverride: 'comparison-offers',
          placement: 'after-intro',
          isEnabled: true,
          createdAt: '2026-12-05T10:20:00Z',
          updatedAt: '2026-12-05T10:20:00Z'
        }
      ],
      updatedAt: '2026-12-05T10:20:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-aff-pub-1'), {
      affiliateSections: [
        {
          id: 'affsec-bad',
          productIds: ['aff-prod-1'],
          templateOverride: 'invalid-layout',
          placement: 'after-intro',
          isEnabled: true,
          createdAt: '2026-12-05T10:20:00Z',
          updatedAt: '2026-12-05T10:20:00Z'
        }
      ]
    })
  );
  // Multi-section affiliate placement update also preserves approval and stays within rule evaluation limits
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-aff-pub-1'), {
      affiliateSections: [
        {
          id: 'affsec-1',
          title: 'Primary Pick',
          productIds: ['aff-prod-1'],
          templateOverride: 'featured-spotlight',
          placement: 'after-intro',
          isEnabled: true,
          createdAt: '2026-12-05T10:20:00Z',
          updatedAt: '2026-12-05T10:25:00Z'
        },
        {
          id: 'affsec-2',
          title: 'Comparison Table',
          productIds: ['aff-prod-1'],
          templateOverride: 'comparison-table',
          placement: 'bottom',
          isEnabled: true,
          createdAt: '2026-12-05T10:20:00Z',
          updatedAt: '2026-12-05T10:25:00Z'
        }
      ],
      updatedAt: '2026-12-05T10:25:00Z'
    })
  );

  // Cleanup Affiliate fixtures
  await assertSucceeds(deleteDoc(doc(adminDb, 'articles', 'art-aff-pub-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliateOffers', 'aff-off-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliateOffers', 'aff-off-inactive')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliateOffers', 'aff-off-draft-prod')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliateProducts', 'aff-prod-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliateProducts', 'aff-prod-draft')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliatePlatforms', 'amazon')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'affiliatePlatforms', 'legacy-plat')));

  // 10c. Sponsorships & Paid Promotions System (Phase 3)
  const validAdvertiser = {
    id: 'adv-acme',
    name: 'Acme Cloud Systems',
    slug: 'acme-cloud',
    logoUrl: 'https://cdn.example.com/acme-logo.png',
    websiteUrl: 'https://acme.example.com',
    contactName: 'Jane Sponsor',
    contactEmail: 'jane@acme.example.com',
    contactPhone: '+1-555-0100',
    internalNotes: 'Private agency billing contact notes.',
    isActive: true,
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'advertisers', 'adv-acme'), validAdvertiser));
  await assertSucceeds(getDoc(doc(adminDb, 'advertisers', 'adv-acme')));
  await assertFails(getDoc(doc(unauthDb, 'advertisers', 'adv-acme')));
  await assertFails(getDocs(collection(unauthDb, 'advertisers')));
  await assertFails(getDoc(doc(ordinaryDb, 'advertisers', 'adv-acme')));
  await assertFails(getDocs(collection(ordinaryDb, 'advertisers')));
  await assertFails(setDoc(doc(ordinaryDb, 'advertisers', 'adv-hack'), { ...validAdvertiser, id: 'adv-hack', slug: 'adv-hack' }));
  await assertFails(setDoc(doc(adminDb, 'advertisers', 'adv-bad-url'), { ...validAdvertiser, id: 'adv-bad-url', slug: 'adv-bad-url', websiteUrl: 'javascript:alert(1)' }));

  const validCampaignActive = {
    id: 'camp-active-1',
    title: 'Q4 Cloud Launch Campaign',
    advertiserId: 'adv-acme',
    advertiserName: 'Acme Cloud Systems',
    brandLogoUrl: 'https://cdn.example.com/acme-logo.png',
    brandWebsiteUrl: 'https://acme.example.com',
    objective: 'Enterprise product launch',
    targetUrl: 'https://acme.example.com/launch?utm_source=eirvan',
    disclosureLabel: 'Sponsored Partner',
    cardStyleOverride: 'promotional-card',
    status: 'active',
    startDate: '2026-01-01T00:00:00Z',
    endDate: '2027-12-31T23:59:59Z',
    associatedArticleIds: ['art-sp-pub-1'],
    associatedProductIds: ['sp-prod-1'],
    placementSlots: ['homepage-featured', 'article-after-intro', 'store-featured'],
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:00:00Z'
  };
  const validCampaignDraft = {
    ...validCampaignActive,
    id: 'camp-draft-1',
    title: 'Unreleased Draft Campaign',
    status: 'draft'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'sponsorshipCampaigns', 'camp-active-1'), validCampaignActive));
  await assertSucceeds(setDoc(doc(adminDb, 'sponsorshipCampaigns', 'camp-draft-1'), validCampaignDraft));
  await assertSucceeds(getDoc(doc(unauthDb, 'sponsorshipCampaigns', 'camp-active-1')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'sponsorshipCampaigns'), where('status', '==', 'active'))));
  await assertFails(getDoc(doc(unauthDb, 'sponsorshipCampaigns', 'camp-draft-1')));
  await assertFails(getDocs(collection(unauthDb, 'sponsorshipCampaigns')));
  await assertFails(setDoc(doc(ordinaryDb, 'sponsorshipCampaigns', 'camp-hack'), { ...validCampaignActive, id: 'camp-hack' }));
  await assertFails(setDoc(doc(adminDb, 'sponsorshipCampaigns', 'camp-bad-url'), { ...validCampaignActive, id: 'camp-bad-url', targetUrl: 'ftp://acme.example.com/bad' }));

  // Private campaign notes remain strictly admin-only
  await assertSucceeds(setDoc(doc(adminDb, 'sponsorshipCampaignPrivate', 'camp-active-1'), {
    campaignId: 'camp-active-1',
    internalNotes: 'Net 30 wire invoice approved by CFO.',
    updatedAt: '2026-12-06T10:00:00Z'
  }));
  await assertSucceeds(getDoc(doc(adminDb, 'sponsorshipCampaignPrivate', 'camp-active-1')));
  await assertFails(getDoc(doc(unauthDb, 'sponsorshipCampaignPrivate', 'camp-active-1')));
  await assertFails(getDocs(collection(ordinaryDb, 'sponsorshipCampaignPrivate')));
  await assertFails(setDoc(doc(ordinaryDb, 'sponsorshipCampaignPrivate', 'camp-active-1'), {
    campaignId: 'camp-active-1',
    internalNotes: 'Hijacked',
    updatedAt: '2026-12-06T10:00:00Z'
  }));

  // Sponsored Products: published readable publicly; draft/paused denied; writes admin-only
  const validSponsoredProductPub = {
    id: 'sp-prod-1',
    campaignId: 'camp-active-1',
    advertiserId: 'adv-acme',
    advertiserName: 'Acme Cloud Systems',
    brandLogoUrl: 'https://cdn.example.com/acme-logo.png',
    title: 'Acme GPU Cluster',
    slug: 'acme-gpu-cluster',
    shortDescription: 'Dedicated inference clusters with transparent billing.',
    imageUrl: 'https://cdn.example.com/acme-gpu.webp',
    targetUrl: 'https://acme.example.com/gpu',
    ctaText: 'Explore Partner',
    disclosureLabel: 'Sponsored Product',
    category: 'Infrastructure',
    placementSlots: ['store-featured'],
    status: 'published',
    isFeatured: true,
    displayOrder: 1,
    startDate: '2026-01-01T00:00:00Z',
    endDate: '2027-12-31T23:59:59Z',
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'sponsoredProducts', 'sp-prod-1'), validSponsoredProductPub));
  await assertSucceeds(setDoc(doc(adminDb, 'sponsoredProducts', 'sp-prod-draft'), {
    ...validSponsoredProductPub,
    id: 'sp-prod-draft',
    slug: 'sp-prod-draft',
    status: 'draft'
  }));
  await assertSucceeds(getDoc(doc(unauthDb, 'sponsoredProducts', 'sp-prod-1')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'sponsoredProducts'), where('status', '==', 'published'))));
  await assertFails(getDoc(doc(unauthDb, 'sponsoredProducts', 'sp-prod-draft')));
  await assertFails(getDocs(collection(unauthDb, 'sponsoredProducts')));
  await assertFails(setDoc(doc(ordinaryDb, 'sponsoredProducts', 'sp-prod-hack'), { ...validSponsoredProductPub, id: 'sp-prod-hack', slug: 'sp-prod-hack' }));

  // Sponsored Placements: active readable publicly; paused/draft denied
  const validSponsoredPlacement = {
    id: 'plc-home-1',
    title: 'Homepage Hero Partner Card',
    campaignId: 'camp-active-1',
    advertiserId: 'adv-acme',
    advertiserName: 'Acme Cloud Systems',
    brandLogoUrl: 'https://cdn.example.com/acme-logo.png',
    sponsoredProductId: 'sp-prod-1',
    slot: 'homepage-featured',
    headline: 'Scale AI inference with Acme Cloud',
    summary: 'Transparent bare-metal GPU nodes for research teams.',
    ctaText: 'Learn More',
    targetUrl: 'https://acme.example.com/gpu',
    cardStyleOverride: 'promotional-card',
    disclosureLabelOverride: 'Sponsored',
    priority: 90,
    displayOrder: 1,
    startDate: '2026-01-01T00:00:00Z',
    endDate: '2027-12-31T23:59:59Z',
    status: 'active',
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'sponsoredPlacements', 'plc-home-1'), validSponsoredPlacement));
  await assertSucceeds(setDoc(doc(adminDb, 'sponsoredPlacements', 'plc-paused-1'), {
    ...validSponsoredPlacement,
    id: 'plc-paused-1',
    status: 'paused'
  }));
  await assertSucceeds(getDoc(doc(unauthDb, 'sponsoredPlacements', 'plc-home-1')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'sponsoredPlacements'), where('status', '==', 'active'))));
  await assertFails(getDoc(doc(unauthDb, 'sponsoredPlacements', 'plc-paused-1')));
  await assertFails(getDocs(collection(unauthDb, 'sponsoredPlacements')));
  await assertFails(setDoc(doc(ordinaryDb, 'sponsoredPlacements', 'plc-hack'), { ...validSponsoredPlacement, id: 'plc-hack' }));

  // Global Sponsorship Settings
  const validSpSettings = {
    id: 'global',
    defaultDisclosureText: 'Sponsored & partner placements are clearly separated from independent EIRVAN journalism.',
    defaultSponsoredLabel: 'Sponsored',
    defaultCardStyle: 'promotional-card',
    defaultArticleBadge: 'Sponsored Article',
    defaultStorePromoHeadline: 'Featured Brand Partners',
    enableSponsoredArticles: true,
    enableSponsoredProducts: true,
    enableHomepagePlacements: true,
    enableArticlePlacements: true,
    enableStorePlacements: true,
    hideExpiredAutomatically: true,
    mobileDisplayMode: 'stack',
    updatedAt: '2026-12-06T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'sponsorshipSettings', 'global'), validSpSettings));
  await assertSucceeds(getDoc(doc(unauthDb, 'sponsorshipSettings', 'global')));
  await assertFails(getDocs(collection(unauthDb, 'sponsorshipSettings')));
  await assertFails(setDoc(doc(ordinaryDb, 'sponsorshipSettings', 'global'), validSpSettings));
  await assertFails(setDoc(doc(adminDb, 'sponsorshipSettings', 'other-doc'), { ...validSpSettings, id: 'other-doc' }));
  await assertFails(deleteDoc(doc(adminDb, 'sponsorshipSettings', 'global')));

  // Commercial Sponsorship Deals: strictly Admin-only (financial terms private)
  const validDeal = {
    id: 'deal-acme-q4',
    advertiserId: 'adv-acme',
    advertiserName: 'Acme Cloud Systems',
    campaignId: 'camp-active-1',
    campaignTitle: 'Q4 Cloud Launch Campaign',
    dealType: 'package',
    agreedAmount: 4500,
    currency: 'USD',
    startDate: '2026-12-01',
    endDate: '2027-01-31',
    paymentStatus: 'invoiced',
    internalNotes: '50% upfront wire, 50% on campaign close.',
    createdAt: '2026-12-06T10:00:00Z',
    updatedAt: '2026-12-06T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'sponsorshipDeals', 'deal-acme-q4'), validDeal));
  await assertSucceeds(getDoc(doc(adminDb, 'sponsorshipDeals', 'deal-acme-q4')));
  await assertFails(getDoc(doc(unauthDb, 'sponsorshipDeals', 'deal-acme-q4')));
  await assertFails(getDocs(collection(ordinaryDb, 'sponsorshipDeals')));
  await assertFails(setDoc(doc(ordinaryDb, 'sponsorshipDeals', 'deal-hack'), { ...validDeal, id: 'deal-hack' }));
  await assertFails(setDoc(doc(adminDb, 'sponsorshipDeals', 'deal-neg'), { ...validDeal, id: 'deal-neg', agreedAmount: -100 }));

  // Sponsorship Inquiries: public create (status == 'new' only, no internalNotes); admin-only read/triage
  const validInquiry = {
    id: 'inq-test-1',
    companyName: 'Nordic Telemetry Labs',
    contactName: 'Soren Lindqvist',
    contactEmail: 'soren@nordic.example.com',
    websiteUrl: 'https://nordic.example.com',
    campaignType: 'Sponsored Article & Homepage Package',
    budgetRange: '$2,500 - $5,000',
    goals: 'Launch Q1 enterprise developer brief.',
    message: 'We would like to book a January sponsored article and store partner spotlight.',
    status: 'new',
    createdAt: '2026-12-06T10:30:00Z',
    updatedAt: '2026-12-06T10:30:00Z'
  };
  await assertSucceeds(setDoc(doc(unauthDb, 'sponsorshipInquiries', 'inq-test-1'), validInquiry));
  await assertFails(getDoc(doc(unauthDb, 'sponsorshipInquiries', 'inq-test-1')));
  await assertFails(getDocs(collection(ordinaryDb, 'sponsorshipInquiries')));
  await assertFails(setDoc(doc(unauthDb, 'sponsorshipInquiries', 'inq-spoof-status'), {
    ...validInquiry,
    id: 'inq-spoof-status',
    status: 'qualified'
  }));
  await assertFails(setDoc(doc(unauthDb, 'sponsorshipInquiries', 'inq-spoof-notes'), {
    ...validInquiry,
    id: 'inq-spoof-notes',
    internalNotes: 'Injected admin memo'
  }));
  await assertSucceeds(getDoc(doc(adminDb, 'sponsorshipInquiries', 'inq-test-1')));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'sponsorshipInquiries', 'inq-test-1'), {
      status: 'qualified',
      internalNotes: 'Followed up with media kit.',
      updatedAt: '2026-12-06T11:00:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'sponsorshipInquiries', 'inq-test-1'), {
      companyName: 'Tampered Corp',
      updatedAt: '2026-12-06T11:05:00Z'
    })
  );

  // Sponsorship Events: public zero-PII event logging ONLY for active campaigns; admin-only read; immutable
  const validSponsorEvent = {
    id: 'spev_test_1',
    eventType: 'impression',
    campaignId: 'camp-active-1',
    advertiserId: 'adv-acme',
    placementId: 'plc-home-1',
    placementSlot: 'homepage-featured',
    source: 'homepage',
    createdAt: '2026-12-06T10:45:00Z'
  };
  await assertSucceeds(setDoc(doc(unauthDb, 'sponsorshipEvents', 'spev_test_1'), validSponsorEvent));
  await assertFails(getDoc(doc(unauthDb, 'sponsorshipEvents', 'spev_test_1')));
  await assertFails(getDocs(collection(ordinaryDb, 'sponsorshipEvents')));
  await assertSucceeds(getDoc(doc(adminDb, 'sponsorshipEvents', 'spev_test_1')));
  await assertFails(updateDoc(doc(adminDb, 'sponsorshipEvents', 'spev_test_1'), { source: 'store' }));
  await assertFails(deleteDoc(doc(adminDb, 'sponsorshipEvents', 'spev_test_1')));
  await assertFails(setDoc(doc(unauthDb, 'sponsorshipEvents', 'spev_bad_draft'), {
    ...validSponsorEvent,
    id: 'spev_bad_draft',
    campaignId: 'camp-draft-1'
  }));
  await assertFails(setDoc(doc(unauthDb, 'sponsorshipEvents', 'spev_bad_pii'), {
    ...validSponsorEvent,
    id: 'spev_bad_pii',
    ip: '198.51.100.2',
    email: 'visitor@example.com'
  }));

  // Attaching Article.sponsorship to an already-published & approved article preserves existing approval
  await assertSucceeds(setDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), validPublishedPayload));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      sponsorship: {
        enabled: true,
        campaignId: 'camp-active-1',
        advertiserId: 'adv-acme',
        advertiserName: 'Acme Cloud Systems',
        brandLogoUrl: 'https://cdn.example.com/acme-logo.png',
        brandWebsiteUrl: 'https://acme.example.com',
        disclosureLabel: 'Sponsored Article',
        campaignName: 'Q4 Cloud Launch Campaign',
        startDate: '2026-01-01T00:00:00Z',
        endDate: '2027-12-31T23:59:59Z',
        updatedAt: '2026-12-06T11:00:00Z'
      },
      updatedAt: '2026-12-06T11:00:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      sponsorship: {
        enabled: true,
        campaignId: 'camp-active-1',
        advertiserId: 'adv-acme',
        advertiserName: 'Acme Cloud Systems',
        brandWebsiteUrl: 'javascript:alert(1)',
        disclosureLabel: 'Sponsored Article',
        updatedAt: '2026-12-06T11:05:00Z'
      }
    })
  );
  // Combined update with tools + affiliateSections + sponsorship on an approved article succeeds cleanly
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      tools: [
        {
          id: 'tool-calc-1',
          title: 'ROI Calculator',
          description: 'Interactive benchmark calculator',
          html: '<div>Calc</div>',
          css: '.calc{}',
          js: 'console.log(1);',
          position: 'after-intro',
          isEnabled: true,
          createdAt: '2026-12-06T11:10:00Z',
          updatedAt: '2026-12-06T11:10:00Z'
        }
      ],
      affiliateSections: [
        {
          id: 'affsec-comb-1',
          productIds: ['aff-prod-1'],
          templateOverride: 'comparison-offers',
          placement: 'middle',
          isEnabled: true,
          createdAt: '2026-12-06T11:10:00Z',
          updatedAt: '2026-12-06T11:10:00Z'
        }
      ],
      sponsorship: {
        enabled: true,
        campaignId: 'camp-active-1',
        advertiserId: 'adv-acme',
        advertiserName: 'Acme Cloud Systems',
        brandWebsiteUrl: 'https://acme.example.com',
        disclosureLabel: 'Sponsored Article',
        updatedAt: '2026-12-06T11:10:00Z'
      },
      reviewedAt: '2026-12-06T11:10:00Z',
      reviewedRevisionHash: 'e'.repeat(64),
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-06T11:10:00Z',
        reviewedRevisionHash: 'e'.repeat(64)
      },
      updatedAt: '2026-12-06T11:10:00Z'
    })
  );

  // Array bounds + complete index coverage (0..4 validated; entries at index >= 5 or malformed entries rejected)
  const makeToolItem = (idx: number) => ({
    id: `tool-item-${idx}`,
    title: `Tool ${idx}`,
    description: `Benchmark tool ${idx}`,
    html: '<div>Tool</div>',
    css: '.tool{}',
    js: 'console.log(1);',
    position: 'after-intro',
    isEnabled: true,
    createdAt: '2026-12-06T11:12:00Z',
    updatedAt: '2026-12-06T11:12:00Z'
  });
  const makeAffSectionItem = (idx: number) => ({
    id: `affsec-item-${idx}`,
    productIds: ['aff-prod-1'],
    templateOverride: 'comparison-offers',
    placement: 'middle',
    isEnabled: true,
    createdAt: '2026-12-06T11:12:00Z',
    updatedAt: '2026-12-06T11:12:00Z'
  });

  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      tools: [0, 1].map(makeToolItem),
      reviewedAt: '2026-12-06T11:12:00Z',
      reviewedRevisionHash: 'f'.repeat(64),
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-06T11:12:00Z',
        reviewedRevisionHash: 'f'.repeat(64)
      },
      updatedAt: '2026-12-06T11:12:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      tools: [makeToolItem(0), { ...makeToolItem(1), position: 'invalid-slot' }],
      reviewedAt: '2026-12-06T11:13:00Z',
      reviewedRevisionHash: '1'.repeat(64),
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-06T11:13:00Z',
        reviewedRevisionHash: '1'.repeat(64)
      }
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      tools: [0, 1, 2].map(makeToolItem),
      reviewedAt: '2026-12-06T11:13:30Z',
      reviewedRevisionHash: '1'.repeat(63) + 'a',
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-06T11:13:30Z',
        reviewedRevisionHash: '1'.repeat(63) + 'a'
      }
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      tools: [0, 1, 2, 3, 4].map(makeToolItem).concat([
        { ...makeToolItem(5), id: 'bad/tool/id', position: 'invalid-slot' }
      ]),
      reviewedAt: '2026-12-06T11:14:00Z',
      reviewedRevisionHash: '2'.repeat(64),
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-06T11:14:00Z',
        reviewedRevisionHash: '2'.repeat(64)
      }
    })
  );
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      affiliateSections: [0, 1].map(makeAffSectionItem),
      updatedAt: '2026-12-06T11:15:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      affiliateSections: [makeAffSectionItem(0), { ...makeAffSectionItem(1), templateOverride: 'malformed-template' }]
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      affiliateSections: [0, 1, 2].map(makeAffSectionItem)
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      affiliateSections: [{ ...makeAffSectionItem(0), productIds: [] }]
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      affiliateSections: [0, 1, 2, 3, 4].map(makeAffSectionItem).concat([
        { ...makeAffSectionItem(5), id: 'bad/sec/id', templateOverride: 'malformed-template' }
      ])
    })
  );
  // Combined update with valid tool + affiliateSection + sponsorship + approval remains well below 1,000 expressions
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-sp-pub-1'), {
      tools: [makeToolItem(0)],
      affiliateSections: [makeAffSectionItem(0)],
      sponsorship: {
        enabled: true,
        campaignId: 'camp-active-1',
        advertiserId: 'adv-acme',
        advertiserName: 'Acme Cloud Systems',
        brandWebsiteUrl: 'https://acme.example.com',
        disclosureLabel: 'Sponsored Article',
        updatedAt: '2026-12-06T11:16:00Z'
      },
      reviewedAt: '2026-12-06T11:16:00Z',
      reviewedRevisionHash: '3'.repeat(64),
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-06T11:16:00Z',
        reviewedRevisionHash: '3'.repeat(64)
      },
      updatedAt: '2026-12-06T11:16:00Z'
    })
  );

  // Cleanup Sponsorship fixtures
  await assertSucceeds(deleteDoc(doc(adminDb, 'articles', 'art-sp-pub-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsorshipInquiries', 'inq-test-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsorshipDeals', 'deal-acme-q4')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsoredPlacements', 'plc-home-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsoredPlacements', 'plc-paused-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsoredProducts', 'sp-prod-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsoredProducts', 'sp-prod-draft')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsorshipCampaignPrivate', 'camp-active-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsorshipCampaigns', 'camp-active-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'sponsorshipCampaigns', 'camp-draft-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisers', 'adv-acme')));

  // 10b. Display Advertising System (Phase 4)
  const validActiveAdSenseNetwork = {
    id: 'adsense-primary',
    name: 'Google AdSense',
    provider: 'adsense',
    status: 'active',
    publisherId: 'ca-pub-1234567890123456',
    scriptUrl: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
    autoAdsEnabled: false,
    supportsNonPersonalizedAds: true,
    description: 'Primary AdSense adapter',
    createdAt: '2026-12-10T05:00:00Z',
    updatedAt: '2026-12-10T05:00:00Z'
  };
  const validDraftNetwork = {
    id: 'adsense-draft',
    name: 'Draft Ad Network',
    provider: 'adsense',
    status: 'draft',
    publisherId: '',
    scriptUrl: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
    autoAdsEnabled: false,
    supportsNonPersonalizedAds: true,
    createdAt: '2026-12-10T05:00:00Z',
    updatedAt: '2026-12-10T05:00:00Z'
  };

  await assertSucceeds(setDoc(doc(adminDb, 'advertisingNetworks', 'adsense-primary'), validActiveAdSenseNetwork));
  await assertSucceeds(setDoc(doc(adminDb, 'advertisingNetworks', 'adsense-draft'), validDraftNetwork));
  // Active networks readable publicly; draft networks Admin-only
  await assertSucceeds(getDoc(doc(unauthDb, 'advertisingNetworks', 'adsense-primary')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'advertisingNetworks'), where('status', '==', 'active'))));
  await assertFails(getDoc(doc(unauthDb, 'advertisingNetworks', 'adsense-draft')));
  await assertFails(getDocs(collection(unauthDb, 'advertisingNetworks')));
  // Non-admin writes denied (unauth & ordinary users: create, update, delete)
  await assertFails(setDoc(doc(unauthDb, 'advertisingNetworks', 'evil-unauth-net'), validActiveAdSenseNetwork));
  await assertFails(setDoc(doc(ordinaryDb, 'advertisingNetworks', 'evil-net'), validActiveAdSenseNetwork));
  await assertFails(updateDoc(doc(unauthDb, 'advertisingNetworks', 'adsense-primary'), { publisherId: 'ca-pub-9999999999999999' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'advertisingNetworks', 'adsense-primary'), { status: 'paused' }));
  await assertFails(deleteDoc(doc(unauthDb, 'advertisingNetworks', 'adsense-primary')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'advertisingNetworks', 'adsense-primary')));
  // Admin valid update succeeds, while private credential injection or immutable field tampering fails
  await assertSucceeds(updateDoc(doc(adminDb, 'advertisingNetworks', 'adsense-primary'), {
    description: 'Updated AdSense description',
    updatedAt: '2026-12-10T05:01:00Z'
  }));
  await assertFails(updateDoc(doc(adminDb, 'advertisingNetworks', 'adsense-primary'), {
    accountEmail: 'leak@eirvan.com',
    adsTxtEntry: 'leaked'
  }));
  // Unallowlisted / spoofed script host or missing ca-pub format on active AdSense network rejected
  await assertFails(setDoc(doc(adminDb, 'advertisingNetworks', 'bad-script-net'), {
    ...validActiveAdSenseNetwork,
    id: 'bad-script-net',
    scriptUrl: 'https://evil.example.com/ads.js'
  }));
  await assertFails(setDoc(doc(adminDb, 'advertisingNetworks', 'bad-pub-net'), {
    ...validActiveAdSenseNetwork,
    id: 'bad-pub-net',
    publisherId: 'not-a-ca-pub'
  }));
  // Compatible network with allowlisted CDN script succeeds; non-active ('configured'/'paused') stays Admin-only
  await assertSucceeds(setDoc(doc(adminDb, 'advertisingNetworks', 'carbon-compat'), {
    id: 'carbon-compat',
    name: 'Carbon Compatible',
    provider: 'compatible',
    status: 'configured',
    publisherId: 'eirvan_zone_1',
    scriptUrl: 'https://cdn.carbonads.com/carbon.js',
    autoAdsEnabled: false,
    supportsNonPersonalizedAds: true,
    createdAt: '2026-12-10T05:00:00Z',
    updatedAt: '2026-12-10T05:00:00Z'
  }));
  await assertFails(getDoc(doc(unauthDb, 'advertisingNetworks', 'carbon-compat')));
  await assertFails(getDoc(doc(ordinaryDb, 'advertisingNetworks', 'carbon-compat')));

  // Private network config strictly Admin-only (read, list, and write denied publicly; reportingApiStatus locked)
  const validPrivateNetwork = {
    networkId: 'adsense-primary',
    accountEmail: 'ops-adsense@eirvan.com',
    reportingApiStatus: 'not_connected',
    adsTxtEntry: 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
    internalNotes: 'Primary AdSense publisher account',
    updatedAt: '2026-12-10T05:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'advertisingNetworkPrivate', 'adsense-primary'), validPrivateNetwork));
  await assertFails(getDoc(doc(unauthDb, 'advertisingNetworkPrivate', 'adsense-primary')));
  await assertFails(getDoc(doc(ordinaryDb, 'advertisingNetworkPrivate', 'adsense-primary')));
  await assertFails(getDocs(collection(unauthDb, 'advertisingNetworkPrivate')));
  await assertFails(getDocs(collection(ordinaryDb, 'advertisingNetworkPrivate')));
  await assertFails(setDoc(doc(unauthDb, 'advertisingNetworkPrivate', 'rogue-priv'), validPrivateNetwork));
  await assertFails(updateDoc(doc(ordinaryDb, 'advertisingNetworkPrivate', 'adsense-primary'), { internalNotes: 'Tampered' }));
  await assertFails(deleteDoc(doc(ordinaryDb, 'advertisingNetworkPrivate', 'adsense-primary')));
  await assertFails(setDoc(doc(adminDb, 'advertisingNetworkPrivate', 'adsense-bad-api'), {
    ...validPrivateNetwork,
    networkId: 'adsense-bad-api',
    reportingApiStatus: 'connected'
  }));

  // Display Ad Placements: enabled placements public read, disabled Admin-only, strict schema
  const validEnabledPlacement = {
    id: 'plc_article_in_content_1',
    name: 'In-Article Native Unit',
    placementType: 'article-in-content',
    networkId: 'adsense-primary',
    adUnitCode: '1234567890',
    adFormat: 'fluid',
    responsiveSize: 'rectangle',
    minHeightPx: 250,
    deviceVisibility: { desktop: true, tablet: true, mobile: true },
    enabled: true,
    displayOrder: 10,
    allowedCategories: ['Nutrition'],
    excludedArticleIds: ['art-draft'],
    excludedPageTypes: ['product', 'admin'],
    maxPerPage: 1,
    createdAt: '2026-12-10T05:00:00Z',
    updatedAt: '2026-12-10T05:00:00Z'
  };
  const validDisabledPlacement = {
    ...validEnabledPlacement,
    id: 'plc_sidebar_disabled',
    name: 'Disabled Sidebar Unit',
    placementType: 'sidebar',
    adUnitCode: '',
    enabled: false
  };
  await assertSucceeds(setDoc(doc(adminDb, 'advertisingPlacements', 'plc_article_in_content_1'), validEnabledPlacement));
  await assertSucceeds(setDoc(doc(adminDb, 'advertisingPlacements', 'plc_sidebar_disabled'), validDisabledPlacement));
  await assertSucceeds(getDoc(doc(unauthDb, 'advertisingPlacements', 'plc_article_in_content_1')));
  await assertSucceeds(getDocs(query(collection(unauthDb, 'advertisingPlacements'), where('enabled', '==', true))));
  await assertFails(getDoc(doc(unauthDb, 'advertisingPlacements', 'plc_sidebar_disabled')));
  await assertFails(getDocs(collection(unauthDb, 'advertisingPlacements')));
  await assertFails(setDoc(doc(unauthDb, 'advertisingPlacements', 'plc_unauth_rogue'), validEnabledPlacement));
  await assertFails(setDoc(doc(ordinaryDb, 'advertisingPlacements', 'plc_rogue'), validEnabledPlacement));
  await assertFails(updateDoc(doc(unauthDb, 'advertisingPlacements', 'plc_article_in_content_1'), { adUnitCode: '9999999999' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'advertisingPlacements', 'plc_article_in_content_1'), { enabled: false }));
  await assertFails(deleteDoc(doc(unauthDb, 'advertisingPlacements', 'plc_article_in_content_1')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'advertisingPlacements', 'plc_article_in_content_1')));
  await assertSucceeds(updateDoc(doc(adminDb, 'advertisingPlacements', 'plc_article_in_content_1'), {
    displayOrder: 15,
    updatedAt: '2026-12-10T05:02:00Z'
  }));
  // Enabled placement without valid adUnitCode, invalid minHeightPx, invalid placementType, or invalid maxPerPage fails
  await assertFails(setDoc(doc(adminDb, 'advertisingPlacements', 'plc_bad_unit'), {
    ...validEnabledPlacement,
    id: 'plc_bad_unit',
    adUnitCode: ''
  }));
  await assertFails(setDoc(doc(adminDb, 'advertisingPlacements', 'plc_bad_height'), {
    ...validEnabledPlacement,
    id: 'plc_bad_height',
    minHeightPx: 10
  }));
  await assertFails(setDoc(doc(adminDb, 'advertisingPlacements', 'plc_bad_type'), {
    ...validEnabledPlacement,
    id: 'plc_bad_type',
    placementType: 'checkout-payment'
  }));
  await assertFails(setDoc(doc(adminDb, 'advertisingPlacements', 'plc_bad_max'), {
    ...validEnabledPlacement,
    id: 'plc_bad_max',
    maxPerPage: 10
  }));

  // Global Display Advertising Settings
  const validAdGlobalSettings = {
    id: 'global',
    enabled: true,
    activeNetworkId: 'adsense-primary',
    publisherId: 'ca-pub-1234567890123456',
    defaultDesktopEnabled: true,
    defaultTabletEnabled: true,
    defaultMobileEnabled: true,
    maxAdsPerArticle: 3,
    minArticleWordCount: 350,
    enableHomepageAds: true,
    enableArticleAds: true,
    enableCategoryAds: true,
    enableSearchAds: true,
    enableStoreAds: true,
    enableSidebarAds: true,
    enableFooterAds: true,
    previewMode: false,
    requireConsent: true,
    allowNonPersonalizedFallback: true,
    consentBannerTitle: 'Privacy & Advertising Preferences',
    consentBannerText: 'Choose personalized or non-personalized advertising preferences.',
    disclosureText: 'Advertisement',
    updatedAt: '2026-12-10T05:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'advertisingSettings', 'global'), validAdGlobalSettings));
  await assertSucceeds(getDoc(doc(unauthDb, 'advertisingSettings', 'global')));
  await assertFails(getDocs(collection(unauthDb, 'advertisingSettings')));
  await assertFails(setDoc(doc(unauthDb, 'advertisingSettings', 'global'), validAdGlobalSettings));
  await assertFails(setDoc(doc(ordinaryDb, 'advertisingSettings', 'global'), validAdGlobalSettings));
  await assertFails(updateDoc(doc(unauthDb, 'advertisingSettings', 'global'), { enabled: false }));
  await assertFails(updateDoc(doc(ordinaryDb, 'advertisingSettings', 'global'), { publisherId: 'ca-pub-9999999999999999' }));
  await assertFails(deleteDoc(doc(unauthDb, 'advertisingSettings', 'global')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'advertisingSettings', 'global')));
  await assertFails(deleteDoc(doc(adminDb, 'advertisingSettings', 'global')));
  await assertFails(setDoc(doc(adminDb, 'advertisingSettings', 'other'), { ...validAdGlobalSettings, id: 'other' }));
  await assertFails(updateDoc(doc(adminDb, 'advertisingSettings', 'global'), { maxAdsPerArticle: 99 }));

  // Zero-PII Display Advertising Telemetry Events (/advertisingEvents)
  const validAdEvent = {
    id: 'adev_test_1',
    eventType: 'render_attempt',
    placementId: 'plc_article_in_content_1',
    placementType: 'article-in-content',
    networkId: 'adsense-primary',
    deviceCategory: 'desktop',
    routeType: 'article',
    articleId: 'art-001',
    createdAt: '2026-12-10T05:05:00Z'
  };
  await assertSucceeds(setDoc(doc(unauthDb, 'advertisingEvents', 'adev_test_1'), validAdEvent));
  await assertFails(getDoc(doc(unauthDb, 'advertisingEvents', 'adev_test_1')));
  await assertFails(getDocs(collection(ordinaryDb, 'advertisingEvents')));
  await assertSucceeds(getDoc(doc(adminDb, 'advertisingEvents', 'adev_test_1')));
  await assertSucceeds(getDocs(collection(adminDb, 'advertisingEvents')));
  await assertFails(updateDoc(doc(unauthDb, 'advertisingEvents', 'adev_test_1'), { routeType: 'home' }));
  await assertFails(updateDoc(doc(ordinaryDb, 'advertisingEvents', 'adev_test_1'), { routeType: 'home' }));
  await assertFails(updateDoc(doc(adminDb, 'advertisingEvents', 'adev_test_1'), { routeType: 'home' }));
  await assertFails(deleteDoc(doc(unauthDb, 'advertisingEvents', 'adev_test_1')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'advertisingEvents', 'adev_test_1')));
  await assertFails(deleteDoc(doc(adminDb, 'advertisingEvents', 'adev_test_1')));
  // PII keys, fabricated revenue/impressions/clicks metrics, unofficial eventTypes, & non-active networks rejected
  await assertFails(setDoc(doc(unauthDb, 'advertisingEvents', 'adev_bad_pii'), {
    ...validAdEvent,
    id: 'adev_bad_pii',
    ip: '198.51.100.10',
    email: 'reader@example.com'
  }));
  await assertFails(setDoc(doc(unauthDb, 'advertisingEvents', 'adev_bad_metrics'), {
    ...validAdEvent,
    id: 'adev_bad_metrics',
    revenue: 42.5,
    impressions: 5000,
    clicks: 120,
    rpm: 8.5
  }));
  await assertFails(setDoc(doc(unauthDb, 'advertisingEvents', 'adev_bad_type'), {
    ...validAdEvent,
    id: 'adev_bad_type',
    eventType: 'impression'
  }));
  await assertFails(setDoc(doc(unauthDb, 'advertisingEvents', 'adev_bad_net'), {
    ...validAdEvent,
    id: 'adev_bad_net',
    networkId: 'adsense-draft'
  }));

  // Non-substantive Article.advertising updates preserve editorial approval while rejecting invalid schemas & enforcing all 10 array indices
  await assertSucceeds(setDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), validPublishedPayload));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), {
      advertising: {
        excludeAll: false,
        excludedPlacementIds: Array.from({ length: 10 }, (_, idx) => `plc_${idx}`)
      },
      updatedAt: '2026-12-10T05:10:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), {
      advertising: {
        excludeAll: false,
        excludedPlacementIds: ['bad/id/value']
      }
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), {
      advertising: {
        excludeAll: false,
        excludedPlacementIds: Array.from({ length: 9 }, (_, idx) => `plc_${idx}`).concat(['bad/id/at_9'])
      }
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), {
      advertising: {
        excludeAll: false,
        excludedPlacementIds: Array.from({ length: 11 }, (_, idx) => `plc_${idx}`)
      }
    })
  );
  await assertFails(
    updateDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), {
      advertising: {
        excludeAll: false,
        forceOverride: true
      }
    })
  );
  // Combined update with tools + affiliateSections + sponsorship + advertising (10 excludedPlacementIds) + approval passes cleanly
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articles', 'art-adv-pub-1'), {
      tools: [makeToolItem(0)],
      affiliateSections: [makeAffSectionItem(0)],
      sponsorship: {
        enabled: true,
        campaignId: 'camp-active-1',
        advertiserId: 'adv-acme',
        advertiserName: 'Acme Cloud Systems',
        brandWebsiteUrl: 'https://acme.example.com',
        disclosureLabel: 'Sponsored Article',
        updatedAt: '2026-12-10T05:12:00Z'
      },
      advertising: {
        excludeAll: false,
        excludedPlacementIds: Array.from({ length: 10 }, (_, idx) => `plc_c_${idx}`)
      },
      reviewedAt: '2026-12-10T05:12:00Z',
      reviewedRevisionHash: '4'.repeat(64),
      approval: {
        ...adminApprovalProof,
        reviewedAt: '2026-12-10T05:12:00Z',
        reviewedRevisionHash: '4'.repeat(64)
      },
      updatedAt: '2026-12-10T05:12:00Z'
    })
  );
  await assertSucceeds(deleteDoc(doc(adminDb, 'articles', 'art-adv-pub-1')));

  // Cleanup Display Advertising fixtures
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisingPlacements', 'plc_article_in_content_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisingPlacements', 'plc_sidebar_disabled')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisingNetworkPrivate', 'adsense-primary')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisingNetworks', 'adsense-primary')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisingNetworks', 'adsense-draft')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'advertisingNetworks', 'carbon-compat')));

  // 10e. Reader Accounts, Engagement & Community (Phase 5)
  const validReaderProfile123 = {
    uid: 'user_123',
    displayName: 'Pat Reader',
    email: 'reader@example.com',
    emailVerified: true,
    bio: 'Systems architecture researcher',
    preferredCategories: ['Technology', 'Business'],
    status: 'active',
    deletionRequested: false,
    createdAt: '2026-12-11T10:00:00Z',
    updatedAt: '2026-12-11T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), validReaderProfile123));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'readerProfiles', 'user_123')));
  await assertFails(getDoc(doc(ordinaryOtherDb, 'readerProfiles', 'user_123')));
  await assertFails(getDoc(doc(unauthDb, 'readerProfiles', 'user_123')));
  await assertFails(getDocs(collection(ordinaryDb, 'readerProfiles')));
  await assertFails(setDoc(doc(ordinaryDb, 'readerProfiles', 'user_456'), { ...validReaderProfile123, uid: 'user_456' }));
  await assertFails(setDoc(doc(ordinaryOtherDb, 'readerProfiles', 'user_other_bad'), {
    ...validReaderProfile123,
    uid: 'user_other_bad',
    email: 'other@example.com',
    status: 'suspended'
  }));
  await assertFails(updateDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), { status: 'suspended', updatedAt: '2026-12-11T10:01:00Z' }));
  await assertSucceeds(updateDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), {
    displayName: 'Pat Reader PhD',
    preferredCategories: ['Technology', 'News'],
    updatedAt: '2026-12-11T10:02:00Z'
  }));
  // Owner can submit and cancel deletion request; other users cannot touch or delete profile
  await assertSucceeds(updateDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), {
    deletionRequested: true,
    deletionRequestedAt: '2026-12-11T10:03:00Z',
    updatedAt: '2026-12-11T10:03:00Z'
  }));
  await assertSucceeds(updateDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), {
    deletionRequested: false,
    deletionRequestedAt: '',
    updatedAt: '2026-12-11T10:04:00Z'
  }));
  await assertFails(updateDoc(doc(ordinaryOtherDb, 'readerProfiles', 'user_123'), {
    deletionRequested: true,
    updatedAt: '2026-12-11T10:04:30Z'
  }));
  await assertFails(deleteDoc(doc(ordinaryOtherDb, 'readerProfiles', 'user_123')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'readerProfiles', 'user_123')));
  // Owner can submit and cancel deletion request; other users cannot touch or delete profile
  await assertSucceeds(updateDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), {
    deletionRequested: true,
    deletionRequestedAt: '2026-12-11T10:03:00Z',
    updatedAt: '2026-12-11T10:03:00Z'
  }));
  await assertSucceeds(updateDoc(doc(ordinaryDb, 'readerProfiles', 'user_123'), {
    deletionRequested: false,
    deletionRequestedAt: '',
    updatedAt: '2026-12-11T10:04:00Z'
  }));
  await assertFails(updateDoc(doc(ordinaryOtherDb, 'readerProfiles', 'user_123'), {
    deletionRequested: true,
    updatedAt: '2026-12-11T10:04:30Z'
  }));
  await assertFails(deleteDoc(doc(ordinaryOtherDb, 'readerProfiles', 'user_123')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'readerProfiles', 'user_123')));

  // Community Settings (/communitySettings/global): public read, admin-only write
  const validCommunityCfg = {
    id: 'global',
    commentsEnabled: true,
    requireVerifiedEmailForComments: true,
    allowReplies: true,
    maxCommentLength: 1500,
    newsletterEnabled: true,
    smtpConfigured: false,
    consentStatement: 'I consent to receive EIRVAN editorial dispatches.',
    updatedAt: '2026-12-11T10:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'communitySettings', 'global'), validCommunityCfg));
  await assertSucceeds(getDoc(doc(unauthDb, 'communitySettings', 'global')));
  await assertFails(setDoc(doc(ordinaryDb, 'communitySettings', 'global'), validCommunityCfg));
  await assertFails(deleteDoc(doc(adminDb, 'communitySettings', 'global')));

  // Cloud Bookmarks (/readerBookmarks): own create/read/delete on published articles only; updates forbidden
  const validBookmark = {
    id: 'user_123__art-001',
    uid: 'user_123',
    articleId: 'art-001',
    articleSlug: 'published-article',
    articleTitle: 'Published Article',
    category: 'Technology',
    createdAt: '2026-12-11T10:05:00Z',
    updatedAt: '2026-12-11T10:05:00Z'
  };
  await assertSucceeds(setDoc(doc(ordinaryDb, 'readerBookmarks', 'user_123__art-001'), validBookmark));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'readerBookmarks', 'user_123__art-001')));
  await assertFails(getDoc(doc(ordinaryOtherDb, 'readerBookmarks', 'user_123__art-001')));
  await assertFails(updateDoc(doc(ordinaryDb, 'readerBookmarks', 'user_123__art-001'), { articleTitle: 'Tampered' }));
  await assertFails(setDoc(doc(ordinaryDb, 'readerBookmarks', 'user_123__art-draft'), {
    ...validBookmark,
    id: 'user_123__art-draft',
    articleId: 'art-draft'
  }));
  await assertFails(setDoc(doc(ordinaryDb, 'readerBookmarks', 'user_123__art-archived'), {
    ...validBookmark,
    id: 'user_123__art-archived',
    articleId: 'art-archived'
  }));

  // Custom Reading Lists (/readerLists): validate all 25 entries including index 24; isolate per UID
  const validList = {
    id: 'list_tech_1',
    uid: 'user_123',
    title: 'Photonics Reading Queue',
    description: 'Deep hardware dispatches',
    articleIds: Array.from({ length: 25 }, (_, i) => `art_${i}`),
    createdAt: '2026-12-11T10:06:00Z',
    updatedAt: '2026-12-11T10:06:00Z'
  };
  await assertSucceeds(setDoc(doc(ordinaryDb, 'readerLists', 'list_tech_1'), validList));
  await assertFails(getDoc(doc(ordinaryOtherDb, 'readerLists', 'list_tech_1')));
  await assertFails(
    updateDoc(doc(ordinaryDb, 'readerLists', 'list_tech_1'), {
      articleIds: [...Array.from({ length: 24 }, (_, i) => `art_${i}`), 'bad/id$!'],
      updatedAt: '2026-12-11T10:07:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(ordinaryDb, 'readerLists', 'list_tech_1'), {
      articleIds: Array.from({ length: 26 }, (_, i) => `art_${i}`),
      updatedAt: '2026-12-11T10:07:00Z'
    })
  );

  // Private Reading History (/readerReadingHistory): strict +1 increments on published articles, private per reader
  const validHistory = {
    id: 'user_123__art-001',
    uid: 'user_123',
    articleId: 'art-001',
    articleSlug: 'published-article',
    articleTitle: 'Published Article',
    category: 'Technology',
    viewCount: 1,
    lastViewedAt: '2026-12-11T10:08:00Z',
    createdAt: '2026-12-11T10:08:00Z',
    updatedAt: '2026-12-11T10:08:00Z'
  };
  await assertSucceeds(setDoc(doc(ordinaryDb, 'readerReadingHistory', 'user_123__art-001'), validHistory));
  await assertSucceeds(
    updateDoc(doc(ordinaryDb, 'readerReadingHistory', 'user_123__art-001'), {
      viewCount: 2,
      lastViewedAt: '2026-12-11T10:15:00Z',
      updatedAt: '2026-12-11T10:15:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(ordinaryDb, 'readerReadingHistory', 'user_123__art-001'), {
      viewCount: 99,
      lastViewedAt: '2026-12-11T10:16:00Z',
      updatedAt: '2026-12-11T10:16:00Z'
    })
  );
  await assertFails(getDoc(doc(ordinaryOtherDb, 'readerReadingHistory', 'user_123__art-001')));
  await assertFails(setDoc(doc(ordinaryDb, 'readerReadingHistory', 'user_123__art-draft'), {
    ...validHistory,
    id: 'user_123__art-draft',
    articleId: 'art-draft'
  }));

  // Moderated Comments (/articleComments) & Reports (/commentReports)
  const validComment = {
    id: 'cmt_parent_1',
    articleId: 'art-001',
    articleSlug: 'published-article',
    articleTitle: 'Published Article',
    authorUid: 'user_123',
    authorDisplayName: 'Pat Reader PhD',
    body: 'Clear thermal comparison across interconnect generations.',
    status: 'pending',
    createdAt: '2026-12-11T10:20:00Z',
    updatedAt: '2026-12-11T10:20:00Z'
  };
  await assertSucceeds(setDoc(doc(ordinaryDb, 'articleComments', 'cmt_parent_1'), validComment));
  // Unverified, anonymous, pre-approved, HTML script tags, and replies to unapproved parent rejected
  await assertFails(setDoc(doc(unverifiedCustomerDb, 'articleComments', 'cmt_unver'), {
    ...validComment,
    id: 'cmt_unver',
    authorUid: 'user_unverified'
  }));
  await assertFails(setDoc(doc(ordinaryDb, 'articleComments', 'cmt_auto_app'), {
    ...validComment,
    id: 'cmt_auto_app',
    status: 'approved'
  }));
  await assertFails(setDoc(doc(ordinaryDb, 'articleComments', 'cmt_xss'), {
    ...validComment,
    id: 'cmt_xss',
    body: '<script>alert(1)</script>'
  }));
  await assertFails(setDoc(doc(ordinaryOtherDb, 'articleComments', 'cmt_reply_pending'), {
    ...validComment,
    id: 'cmt_reply_pending',
    authorUid: 'user_456',
    parentCommentId: 'cmt_parent_1'
  }));
  // Public cannot read pending comment; author & admin can
  await assertFails(getDoc(doc(unauthDb, 'articleComments', 'cmt_parent_1')));
  await assertSucceeds(getDoc(doc(ordinaryDb, 'articleComments', 'cmt_parent_1')));

  // Admin approves parent comment; public can read; verified peer posts 1-level reply; depth-2 reply denied
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articleComments', 'cmt_parent_1'), {
      status: 'approved',
      moderationNote: 'Approved for thread',
      moderatedByUid: 'admin_001',
      moderatedAt: '2026-12-11T10:21:00Z',
      updatedAt: '2026-12-11T10:21:00Z'
    })
  );
  await assertSucceeds(getDoc(doc(unauthDb, 'articleComments', 'cmt_parent_1')));
  await assertSucceeds(
    setDoc(doc(ordinaryOtherDb, 'articleComments', 'cmt_reply_1'), {
      ...validComment,
      id: 'cmt_reply_1',
      authorUid: 'user_456',
      authorDisplayName: 'Peer Reviewer',
      body: 'Concur on co-packaged optical losses.',
      parentCommentId: 'cmt_parent_1'
    })
  );
  await assertSucceeds(
    updateDoc(doc(adminDb, 'articleComments', 'cmt_reply_1'), {
      status: 'approved',
      moderatedByUid: 'admin_001',
      moderatedAt: '2026-12-11T10:22:00Z',
      updatedAt: '2026-12-11T10:22:00Z'
    })
  );
  await assertFails(
    setDoc(doc(ordinaryDb, 'articleComments', 'cmt_depth_2'), {
      ...validComment,
      id: 'cmt_depth_2',
      parentCommentId: 'cmt_reply_1'
    })
  );

  // Suspended reader blocked from submitting new comments
  await assertSucceeds(
    updateDoc(doc(adminDb, 'readerProfiles', 'user_123'), {
      status: 'suspended',
      suspensionReason: 'Cooldown test',
      updatedAt: '2026-12-11T10:23:00Z'
    })
  );
  await assertFails(
    setDoc(doc(ordinaryDb, 'articleComments', 'cmt_while_suspended'), {
      ...validComment,
      id: 'cmt_while_suspended'
    })
  );
  await assertSucceeds(
    updateDoc(doc(adminDb, 'readerProfiles', 'user_123'), {
      status: 'active',
      suspensionReason: '',
      updatedAt: '2026-12-11T10:24:00Z'
    })
  );

  // Comment Reports
  await assertSucceeds(
    setDoc(doc(ordinaryOtherDb, 'commentReports', 'rpt_1'), {
      id: 'rpt_1',
      commentId: 'cmt_parent_1',
      articleId: 'art-001',
      reporterUid: 'user_456',
      reason: 'off-topic',
      status: 'open',
      createdAt: '2026-12-11T10:25:00Z',
      updatedAt: '2026-12-11T10:25:00Z'
    })
  );
  await assertFails(getDocs(collection(ordinaryDb, 'commentReports')));
  await assertSucceeds(
    updateDoc(doc(adminDb, 'commentReports', 'rpt_1'), {
      status: 'resolved',
      resolvedByUid: 'admin_001',
      resolvedAt: '2026-12-11T10:26:00Z',
      updatedAt: '2026-12-11T10:26:00Z'
    })
  );

  // Newsletter Subscribers (/newsletterSubscribers): zero anonymous reads, explicit consent, single-use confirmation & unsubscribe token hashes
  const subEmail = 'subscriber.phase5@example.com';
  const subHash = crypto.createHash('sha256').update(subEmail).digest('hex');
  const rawVerifyToken = 'verify_secret_token_phase5_32bytes_hex_ok';
  const rawUnsubToken = 'unsub_secret_token_phase5_32bytes_hex_ok';
  const verifyHash = crypto.createHash('sha256').update(rawVerifyToken).digest('hex');
  const unsubHash = crypto.createHash('sha256').update(rawUnsubToken).digest('hex');

  await assertSucceeds(
    setDoc(doc(unauthDb, 'newsletterSubscribers', subHash), {
      id: subHash,
      email: subEmail,
      emailHash: subHash,
      status: 'pending',
      verified: false,
      consentGranted: true,
      consentStatement: 'I consent to receive EIRVAN dispatches.',
      source: 'footer',
      preferredTopics: ['Technology'],
      verificationTokenHash: verifyHash,
      unsubscribeTokenHash: unsubHash,
      createdAt: '2026-12-11T10:30:00Z',
      updatedAt: '2026-12-11T10:30:00Z'
    })
  );
  await assertFails(getDoc(doc(unauthDb, 'newsletterSubscribers', subHash)));
  await assertFails(getDocs(collection(unauthDb, 'newsletterSubscribers')));
  await assertFails(getDocs(collection(ordinaryDb, 'newsletterSubscribers')));
  await assertFails(
    setDoc(doc(unauthDb, 'newsletterSubscribers', 'f'.repeat(64)), {
      id: 'f'.repeat(64),
      email: 'noconsent@example.com',
      emailHash: 'f'.repeat(64),
      status: 'pending',
      verified: false,
      consentGranted: false,
      source: 'modal',
      preferredTopics: [],
      verificationTokenHash: verifyHash,
      unsubscribeTokenHash: unsubHash,
      createdAt: '2026-12-11T10:30:00Z',
      updatedAt: '2026-12-11T10:30:00Z'
    })
  );
  // Reject unauthenticated/spoofed uid attachment
  await assertFails(
    setDoc(doc(unauthDb, 'newsletterSubscribers', 'e'.repeat(64)), {
      id: 'e'.repeat(64),
      email: 'spoofuid@example.com',
      emailHash: 'e'.repeat(64),
      status: 'pending',
      verified: false,
      consentGranted: true,
      source: 'modal',
      preferredTopics: [],
      uid: 'user_123',
      verificationTokenHash: verifyHash,
      unsubscribeTokenHash: unsubHash,
      createdAt: '2026-12-11T10:30:00Z',
      updatedAt: '2026-12-11T10:30:00Z'
    })
  );
  // Reject unauthenticated/spoofed uid attachment
  await assertFails(
    setDoc(doc(unauthDb, 'newsletterSubscribers', 'e'.repeat(64)), {
      id: 'e'.repeat(64),
      email: 'spoofuid@example.com',
      emailHash: 'e'.repeat(64),
      status: 'pending',
      verified: false,
      consentGranted: true,
      source: 'modal',
      preferredTopics: [],
      uid: 'user_123',
      verificationTokenHash: verifyHash,
      unsubscribeTokenHash: unsubHash,
      createdAt: '2026-12-11T10:30:00Z',
      updatedAt: '2026-12-11T10:30:00Z'
    })
  );
  // Single-use confirmation requires matching SHA-256 tokenProofHash & rotated verificationTokenHash
  const rotatedVerifyHash = crypto.createHash('sha256').update('consumed_verify_token').digest('hex');
  await assertFails(
    updateDoc(doc(unauthDb, 'newsletterSubscribers', subHash), {
      status: 'verified',
      verified: true,
      tokenProofHash: '0'.repeat(64),
      verificationTokenHash: rotatedVerifyHash,
      confirmedAt: '2026-12-11T10:31:00Z',
      updatedAt: '2026-12-11T10:31:00Z'
    })
  );
  await assertSucceeds(
    updateDoc(doc(unauthDb, 'newsletterSubscribers', subHash), {
      status: 'verified',
      verified: true,
      tokenProofHash: verifyHash,
      verificationTokenHash: rotatedVerifyHash,
      confirmedAt: '2026-12-11T10:31:00Z',
      updatedAt: '2026-12-11T10:31:00Z'
    })
  );
  // Token unsubscribe works with matching unsubscribeTokenHash
  await assertSucceeds(
    updateDoc(doc(unauthDb, 'newsletterSubscribers', subHash), {
      status: 'unsubscribed',
      verified: false,
      tokenProofHash: unsubHash,
      unsubscribedAt: '2026-12-11T10:32:00Z',
      updatedAt: '2026-12-11T10:32:00Z'
    })
  );

  // Cleanup Phase 5 fixtures
  await assertSucceeds(deleteDoc(doc(adminDb, 'commentReports', 'rpt_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'articleComments', 'cmt_reply_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'articleComments', 'cmt_parent_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'readerReadingHistory', 'user_123__art-001')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'readerLists', 'list_tech_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'readerBookmarks', 'user_123__art-001')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'readerProfiles', 'user_123')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'newsletterSubscribers', subHash)));

  // 11. Role Hierarchy, UID Binding, Publish/Monetization Separation & Revocation (/adminEmails, /adminUsers, /editorialReviewers)
  const invitedEditorDoc = {
    email: 'invited-editor@eirvan.com',
    role: 'editor',
    status: 'invited',
    canPublish: false,
    name: 'Invited Editor',
    addedByUid: 'admin_001',
    addedByEmail: 'ashfaqtayyab318@gmail.com',
    createdAt: '2026-12-03T09:00:00Z',
    updatedAt: '2026-12-03T09:00:00Z'
  };
  const invitedPublisherDoc = {
    email: 'invited-publisher@eirvan.com',
    role: 'editor',
    status: 'invited',
    canPublish: true,
    canManageMedia: false,
    name: 'Invited Publisher Editor',
    addedByUid: 'admin_001',
    addedByEmail: 'ashfaqtayyab318@gmail.com',
    createdAt: '2026-12-03T09:00:00Z',
    updatedAt: '2026-12-03T09:00:00Z'
  };
  const invitedMediaEditorDoc = {
    email: 'invited-media-editor@eirvan.com',
    role: 'editor',
    status: 'invited',
    canPublish: false,
    canManageMedia: true,
    name: 'Invited Media Editor',
    addedByUid: 'admin_001',
    addedByEmail: 'ashfaqtayyab318@gmail.com',
    createdAt: '2026-12-03T09:00:00Z',
    updatedAt: '2026-12-03T09:00:00Z'
  };
  const invitedUploadMediaEditorDoc = {
    email: 'invited-upload-media@eirvan.com',
    role: 'editor',
    status: 'invited',
    canPublish: false,
    canManageMedia: false,
    canUploadMedia: true,
    name: 'Invited Upload-Only Editor',
    addedByUid: 'admin_001',
    addedByEmail: 'ashfaqtayyab318@gmail.com',
    createdAt: '2026-12-03T09:00:00Z',
    updatedAt: '2026-12-03T09:00:00Z'
  };
  const invitedFullAdminDoc = {
    email: 'invited-admin@eirvan.com',
    role: 'admin',
    status: 'invited',
    canPublish: true,
    name: 'Invited Full Admin',
    addedByUid: 'admin_001',
    addedByEmail: 'ashfaqtayyab318@gmail.com',
    createdAt: '2026-12-03T09:00:00Z',
    updatedAt: '2026-12-03T09:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'adminEmails', 'invited-editor@eirvan.com'), invitedEditorDoc));
  await assertSucceeds(setDoc(doc(adminDb, 'adminEmails', 'invited-publisher@eirvan.com'), invitedPublisherDoc));
  await assertSucceeds(setDoc(doc(adminDb, 'adminEmails', 'invited-media-editor@eirvan.com'), invitedMediaEditorDoc));
  await assertSucceeds(setDoc(doc(adminDb, 'adminEmails', 'invited-upload-media@eirvan.com'), invitedUploadMediaEditorDoc));
  await assertSucceeds(setDoc(doc(adminDb, 'adminEmails', 'invited-admin@eirvan.com'), invitedFullAdminDoc));
  await assertSucceeds(getDocs(collection(adminDb, 'adminEmails')));
  await assertFails(setDoc(doc(docAdminDb, 'adminEmails', 'rogue@eirvan.com'), { ...invitedEditorDoc, email: 'rogue@eirvan.com' }));
  await assertFails(getDocs(collection(docAdminDb, 'adminEmails')));
  await assertFails(getDoc(doc(ordinaryDb, 'adminEmails', 'invited-editor@eirvan.com')));

  const invitedEditorDb = testEnv.authenticatedContext('invited_uid_1', {
    email: 'invited-editor@eirvan.com',
    email_verified: true
  }).firestore();
  const hijackedEditorUidDb = testEnv.authenticatedContext('hijack_uid_999', {
    email: 'invited-editor@eirvan.com',
    email_verified: true
  }).firestore();
  const invitedPublisherDb = testEnv.authenticatedContext('invited_pub_uid', {
    email: 'invited-publisher@eirvan.com',
    email_verified: true
  }).firestore();
  const invitedMediaEditorDb = testEnv.authenticatedContext('invited_media_uid', {
    email: 'invited-media-editor@eirvan.com',
    email_verified: true
  }).firestore();
  const invitedUploadMediaEditorDb = testEnv.authenticatedContext('invited_upload_media_uid', {
    email: 'invited-upload-media@eirvan.com',
    email_verified: true
  }).firestore();
  const invitedFullAdminDb = testEnv.authenticatedContext('invited_admin_uid', {
    email: 'invited-admin@eirvan.com',
    email_verified: true
  }).firestore();

  await assertSucceeds(getDoc(doc(invitedEditorDb, 'adminEmails', 'invited-editor@eirvan.com')));
  await assertSucceeds(getDoc(doc(invitedEditorDb, 'articles', 'art-draft')));

  // Self-escalation attempts fail; one-time UID self-binding succeeds
  await assertFails(
    updateDoc(doc(invitedEditorDb, 'adminEmails', 'invited-editor@eirvan.com'), {
      uid: 'invited_uid_1',
      status: 'active',
      role: 'admin',
      canPublish: true,
      activatedAt: '2026-12-03T09:05:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertSucceeds(
    updateDoc(doc(invitedEditorDb, 'adminEmails', 'invited-editor@eirvan.com'), {
      uid: 'invited_uid_1',
      status: 'active',
      activatedAt: '2026-12-03T09:05:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertSucceeds(
    setDoc(doc(invitedEditorDb, 'adminUsers', 'invited_uid_1'), {
      uid: 'invited_uid_1',
      email: 'invited-editor@eirvan.com',
      role: 'editor',
      status: 'active',
      canPublish: false,
      name: 'Invited Editor',
      activatedAt: '2026-12-03T09:05:00Z',
      createdAt: '2026-12-03T09:00:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  // Different UID with same email is immediately blocked once UID is bound
  await assertFails(getDoc(doc(hijackedEditorUidDb, 'articles', 'art-draft')));
  await assertFails(setDoc(doc(hijackedEditorUidDb, 'articles', 'art-hijack'), { id: 'art-hijack', title: 'Hijack', status: 'draft' }));

  // Editor WITHOUT canPublish can manage draft/in_review + articlePrivate, but CANNOT publish or touch monetization/analytics/community
  await assertSucceeds(setDoc(doc(invitedEditorDb, 'articles', 'art-editor-draft'), { id: 'art-editor-draft', title: 'Editor Draft', status: 'draft', tools: [makeToolItem(0)] }));
  await assertSucceeds(setDoc(doc(invitedEditorDb, 'articlePrivate', 'art-editor-draft'), { articleId: 'art-editor-draft', editorialNotes: 'Draft memo' }));
  await assertFails(
    setDoc(doc(invitedEditorDb, 'articles', 'art-editor-pub-denied'), {
      ...validPublishedPayload,
      id: 'art-editor-pub-denied',
      reviewer: { uid: 'invited_uid_1', email: 'invited-editor@eirvan.com', name: 'Invited Editor' },
      approval: {
        reviewerUid: 'invited_uid_1',
        reviewerEmail: 'invited-editor@eirvan.com',
        reviewerName: 'Invited Editor',
        role: 'editor',
        reviewedAt: validPublishedPayload.reviewedAt,
        reviewedRevisionHash: validPublishedPayload.reviewedRevisionHash
      }
    })
  );
  await assertFails(
    setDoc(doc(invitedEditorDb, 'articles', 'art-editor-monetize-denied'), {
      id: 'art-editor-monetize-denied',
      title: 'Unauthorized Affiliate Insert',
      status: 'draft',
      affiliateSections: [makeAffSectionItem(0)]
    })
  );
  await assertFails(getDocs(collection(invitedEditorDb, 'digitalProductOrders')));
  await assertFails(getDocs(collection(invitedEditorDb, 'adMetrics')));
  await assertFails(getDocs(collection(invitedEditorDb, 'analytics')));
  await assertFails(getDocs(collection(invitedEditorDb, 'newsletterSubscribers')));
  await assertFails(getDocs(collection(invitedEditorDb, 'readerProfiles')));
  await assertSucceeds(deleteDoc(doc(invitedEditorDb, 'articlePrivate', 'art-editor-draft')));
  await assertSucceeds(deleteDoc(doc(invitedEditorDb, 'articles', 'art-editor-draft')));

  // Editor WITH canPublish: true can publish editorial stories + tools, still cannot write article monetization fields
  await assertSucceeds(
    setDoc(doc(invitedPublisherDb, 'articles', 'art-editor-pub-ok'), {
      ...validPublishedPayload,
      id: 'art-editor-pub-ok',
      slug: 'art-editor-pub-ok',
      reviewer: { uid: 'invited_pub_uid', email: 'invited-publisher@eirvan.com', name: 'Invited Publisher Editor' },
      reviewedAt: '2026-12-10T05:10:00Z',
      reviewedRevisionHash: '4'.repeat(64),
      approval: {
        reviewerUid: 'invited_pub_uid',
        reviewerEmail: 'invited-publisher@eirvan.com',
        reviewerName: 'Invited Publisher Editor',
        role: 'editor',
        reviewedAt: '2026-12-10T05:10:00Z',
        reviewedRevisionHash: '4'.repeat(64)
      },
      tools: [makeToolItem(0)]
    })
  );
  await assertFails(updateDoc(doc(invitedPublisherDb, 'articles', 'art-editor-pub-ok'), { affiliateSections: [makeAffSectionItem(0)] }));
  await assertFails(updateDoc(doc(invitedEditorDb, 'articles', 'art-editor-pub-ok'), { status: 'draft' }));
  await assertFails(updateDoc(doc(invitedEditorDb, 'articles', 'art-editor-pub-ok'), { title: 'Unauthorized Draft-Only Edit', status: 'in_review' }));
  // Editor WITH canPublish: true but WITHOUT canManageMedia CANNOT access or upload /media
  await assertFails(getDocs(collection(invitedPublisherDb, 'media')));
  await assertFails(
    setDoc(doc(invitedPublisherDb, 'media', 'media-pub-denied'), {
      id: 'media-pub-denied',
      name: 'DeniedPubMedia.webp',
      url: '/uploads/media/denied-pub.webp',
      mediaType: 'image',
      mimeType: 'image/webp',
      sizeBytes: 12000,
      createdAt: '2026-12-10T05:11:00Z',
      uploadedByUid: 'invited_pub_uid',
      uploadedByEmail: 'invited-publisher@eirvan.com'
    })
  );
  // Editor WITH explicit canManageMedia: true CAN list/upload/update /media, CANNOT delete /media, CANNOT publish
  const validEditorMediaDoc = {
    id: 'media-ed-allowed-1',
    name: 'AllowedEdMedia.webp',
    url: '/uploads/media/ed-allowed.webp',
    mediaType: 'image',
    mimeType: 'image/webp',
    sizeBytes: 12000,
    createdAt: '2026-12-10T05:11:30Z',
    uploadedByUid: 'invited_media_uid',
    uploadedByEmail: 'invited-media-editor@eirvan.com'
  };
  await assertSucceeds(setDoc(doc(invitedMediaEditorDb, 'media', 'media-ed-allowed-1'), validEditorMediaDoc));
  await assertSucceeds(getDoc(doc(invitedMediaEditorDb, 'media', 'media-ed-allowed-1')));
  await assertSucceeds(getDocs(collection(invitedMediaEditorDb, 'media')));
  await assertSucceeds(updateDoc(doc(invitedMediaEditorDb, 'media', 'media-ed-allowed-1'), { alt: 'Verified media caption' }));
  await assertFails(deleteDoc(doc(invitedMediaEditorDb, 'media', 'media-ed-allowed-1')));
  await assertFails(
    setDoc(doc(invitedMediaEditorDb, 'articles', 'art-media-ed-pub-denied'), {
      ...validPublishedPayload,
      id: 'art-media-ed-pub-denied',
      reviewer: { uid: 'invited_media_uid', email: 'invited-media-editor@eirvan.com', name: 'Invited Media Editor' },
      approval: {
        reviewerUid: 'invited_media_uid',
        reviewerEmail: 'invited-media-editor@eirvan.com',
        reviewerName: 'Invited Media Editor',
        role: 'editor',
        reviewedAt: validPublishedPayload.reviewedAt,
        reviewedRevisionHash: validPublishedPayload.reviewedRevisionHash
      }
    })
  );
  // Editor WITH explicit canUploadMedia: true (canManageMedia: false) CAN upload/create /media, CANNOT list/get/update/delete /media
  const validUploadOnlyMediaDoc = {
    id: 'media-ed-upload-only-1',
    name: 'UploadOnlyEdMedia.webp',
    url: '/uploads/media/ed-upload-only.webp',
    mediaType: 'image',
    mimeType: 'image/webp',
    sizeBytes: 12000,
    createdAt: '2026-12-10T05:11:45Z',
    uploadedByUid: 'invited_upload_media_uid',
    uploadedByEmail: 'invited-upload-media@eirvan.com'
  };
  await assertSucceeds(setDoc(doc(invitedUploadMediaEditorDb, 'media', 'media-ed-upload-only-1'), validUploadOnlyMediaDoc));
  await assertFails(getDoc(doc(invitedUploadMediaEditorDb, 'media', 'media-ed-upload-only-1')));
  await assertFails(getDocs(collection(invitedUploadMediaEditorDb, 'media')));
  await assertFails(updateDoc(doc(invitedUploadMediaEditorDb, 'media', 'media-ed-upload-only-1'), { alt: 'Blocked update' }));
  await assertFails(deleteDoc(doc(invitedUploadMediaEditorDb, 'media', 'media-ed-upload-only-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'media', 'media-ed-upload-only-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'media', 'media-ed-allowed-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'articles', 'art-editor-pub-ok')));

  // Revocation, suspended & disabled statuses immediately block staff even before token expiry
  await assertSucceeds(
    updateDoc(doc(adminDb, 'adminEmails', 'invited-publisher@eirvan.com'), {
      status: 'revoked',
      revokedAt: '2026-12-10T05:12:00Z',
      revokedByUid: 'admin_001',
      updatedAt: '2026-12-10T05:12:00Z'
    })
  );
  await assertFails(getDoc(doc(invitedPublisherDb, 'articles', 'art-draft')));
  await assertFails(setDoc(doc(invitedPublisherDb, 'articles', 'art-revoked-write'), { id: 'art-revoked-write', title: 'Blocked', status: 'draft' }));

  // Suspended & disabled account statuses fail closed on both /articles and /media
  await assertSucceeds(
    setDoc(doc(adminDb, 'adminUsers', 'suspended_uid_1'), {
      uid: 'suspended_uid_1',
      email: 'suspended-staff@eirvan.com',
      role: 'admin',
      status: 'suspended',
      canPublish: true,
      canManageMedia: true,
      updatedAt: '2026-12-10T05:12:30Z'
    })
  );
  const suspendedStaffDb = testEnv.authenticatedContext('suspended_uid_1', {
    email: 'suspended-staff@eirvan.com',
    email_verified: true
  }).firestore();
  await assertFails(getDoc(doc(suspendedStaffDb, 'articles', 'art-draft')));
  await assertFails(getDocs(collection(suspendedStaffDb, 'media')));
  await assertFails(setDoc(doc(suspendedStaffDb, 'articles', 'art-susp-write'), { id: 'art-susp-write', title: 'Blocked', status: 'draft' }));

  await assertSucceeds(
    setDoc(doc(adminDb, 'adminUsers', 'disabled_uid_1'), {
      uid: 'disabled_uid_1',
      email: 'disabled-staff@eirvan.com',
      role: 'editor',
      status: 'disabled',
      canPublish: false,
      canManageMedia: true,
      updatedAt: '2026-12-10T05:12:30Z'
    })
  );
  const disabledStaffDb = testEnv.authenticatedContext('disabled_uid_1', {
    email: 'disabled-staff@eirvan.com',
    email_verified: true
  }).firestore();
  await assertFails(getDoc(doc(disabledStaffDb, 'articles', 'art-draft')));
  await assertFails(getDocs(collection(disabledStaffDb, 'media')));
  await assertFails(setDoc(doc(disabledStaffDb, 'media', 'media-dis-write'), { ...validEditorMediaDoc, id: 'media-dis-write', uploadedByUid: 'disabled_uid_1', uploadedByEmail: 'disabled-staff@eirvan.com' }));

  // Invited Full Admin combined article create & update (tools + affiliateSections + sponsorship + advertising + approval) stays within 1,000-expression limit
  const invitedCombinedPayload = {
    ...validPublishedPayload,
    id: 'art-invited-combined-1',
    slug: 'art-invited-combined-1',
    reviewer: {
      uid: 'invited_admin_uid',
      email: 'invited-admin@eirvan.com',
      name: 'Invited Full Admin'
    },
    reviewedAt: '2026-12-10T05:15:00Z',
    reviewedRevisionHash: '5'.repeat(64),
    approval: {
      reviewerUid: 'invited_admin_uid',
      reviewerEmail: 'invited-admin@eirvan.com',
      reviewerName: 'Invited Full Admin',
      role: 'admin',
      reviewedAt: '2026-12-10T05:15:00Z',
      reviewedRevisionHash: '5'.repeat(64)
    },
    tools: [makeToolItem(0)],
    affiliateSections: [makeAffSectionItem(0)],
    sponsorship: {
      enabled: true,
      campaignId: 'camp-active-1',
      advertiserId: 'adv-acme',
      advertiserName: 'Acme Cloud Systems',
      brandWebsiteUrl: 'https://acme.example.com',
      disclosureLabel: 'Sponsored Article',
      updatedAt: '2026-12-10T05:15:00Z'
    },
    advertising: {
      excludeAll: false,
      excludedPlacementIds: Array.from({ length: 10 }, (_, idx) => `plc_inv_${idx}`)
    },
    updatedAt: '2026-12-10T05:15:00Z'
  };
  await assertSucceeds(setDoc(doc(invitedFullAdminDb, 'articles', 'art-invited-combined-1'), invitedCombinedPayload));
  await assertSucceeds(
    updateDoc(doc(invitedFullAdminDb, 'articles', 'art-invited-combined-1'), {
      ...invitedCombinedPayload,
      reviewedAt: '2026-12-10T05:16:00Z',
      reviewedRevisionHash: '6'.repeat(64),
      approval: {
        ...invitedCombinedPayload.approval,
        reviewedAt: '2026-12-10T05:16:00Z',
        reviewedRevisionHash: '6'.repeat(64)
      },
      updatedAt: '2026-12-10T05:16:00Z'
    })
  );
  // Full Admin still cannot list or modify adminEmails/adminUsers (Super Admin only)
  await assertFails(getDocs(collection(invitedFullAdminDb, 'adminEmails')));
  await assertFails(getDocs(collection(invitedFullAdminDb, 'adminUsers')));
  await assertSucceeds(deleteDoc(doc(invitedFullAdminDb, 'articles', 'art-invited-combined-1')));

  // Invited Admin Editor (admin_editor): can publish/unpublish/tools/media & create/update categories/authors,
  // CANNOT delete published articles, CANNOT delete categories/authors, CANNOT access monetization/analytics/community/readers/admin
  const invitedAdminEditorDoc = {
    email: 'invited-admin-editor@eirvan.com',
    role: 'admin_editor',
    status: 'invited',
    canPublish: true,
    name: 'Invited Admin Editor',
    addedByUid: 'admin_001',
    addedByEmail: 'ashfaqtayyab318@gmail.com',
    createdAt: '2026-12-03T09:00:00Z',
    updatedAt: '2026-12-03T09:00:00Z'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'adminEmails', 'invited-admin-editor@eirvan.com'), invitedAdminEditorDoc));

  const invitedAdminEditorDb = testEnv.authenticatedContext('invited_admin_editor_uid', {
    email: 'invited-admin-editor@eirvan.com',
    email_verified: true
  }).firestore();
  const hijackAdminEditorDb = testEnv.authenticatedContext('hijack_admin_editor_999', {
    email: 'invited-admin-editor@eirvan.com',
    email_verified: true
  }).firestore();

  // Self-escalation from admin_editor -> admin fails; one-time UID binding & adminUsers/editorialReviewers sync succeed
  await assertFails(
    updateDoc(doc(invitedAdminEditorDb, 'adminEmails', 'invited-admin-editor@eirvan.com'), {
      uid: 'invited_admin_editor_uid',
      status: 'active',
      role: 'admin',
      activatedAt: '2026-12-03T09:05:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'adminEmails', 'invited-admin-editor@eirvan.com'), {
      uid: 'invited_admin_editor_uid',
      status: 'active',
      activatedAt: '2026-12-03T09:05:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertFails(
    setDoc(doc(invitedAdminEditorDb, 'adminUsers', 'invited_admin_editor_uid'), {
      uid: 'invited_admin_editor_uid',
      email: 'invited-admin-editor@eirvan.com',
      role: 'admin',
      status: 'active',
      canPublish: true,
      name: 'Invited Admin Editor',
      activatedAt: '2026-12-03T09:05:00Z',
      createdAt: '2026-12-03T09:00:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertSucceeds(
    setDoc(doc(invitedAdminEditorDb, 'adminUsers', 'invited_admin_editor_uid'), {
      uid: 'invited_admin_editor_uid',
      email: 'invited-admin-editor@eirvan.com',
      role: 'admin_editor',
      status: 'active',
      canPublish: true,
      name: 'Invited Admin Editor',
      activatedAt: '2026-12-03T09:05:00Z',
      createdAt: '2026-12-03T09:00:00Z',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertSucceeds(
    setDoc(doc(invitedAdminEditorDb, 'editorialReviewers', 'invited_admin_editor_uid'), {
      uid: 'invited_admin_editor_uid',
      email: 'invited-admin-editor@eirvan.com',
      role: 'admin_editor',
      status: 'active',
      canPublish: true,
      name: 'Invited Admin Editor',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  // Standard editor cannot forge admin_editor into editorialReviewers; hijacked UID is blocked
  await assertFails(
    setDoc(doc(invitedEditorDb, 'editorialReviewers', 'invited_uid_1'), {
      uid: 'invited_uid_1',
      email: 'invited-editor@eirvan.com',
      role: 'admin_editor',
      status: 'active',
      canPublish: true,
      name: 'Escalated Editor',
      updatedAt: '2026-12-03T09:05:00Z'
    })
  );
  await assertFails(getDoc(doc(hijackAdminEditorDb, 'articles', 'art-draft')));

  // Allowed editorial workflow for admin_editor
  await assertSucceeds(
    setDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-draft'), {
      id: 'art-admin-editor-draft',
      title: 'Admin Editor Draft',
      status: 'draft',
      tools: [makeToolItem(0)]
    })
  );
  await assertSucceeds(
    setDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), {
      ...validPublishedPayload,
      id: 'art-admin-editor-pub',
      slug: 'art-admin-editor-pub',
      reviewer: { uid: 'invited_admin_editor_uid', email: 'invited-admin-editor@eirvan.com', name: 'Invited Admin Editor' },
      reviewedAt: '2026-12-10T06:00:00Z',
      reviewedRevisionHash: '7'.repeat(64),
      approval: {
        reviewerUid: 'invited_admin_editor_uid',
        reviewerEmail: 'invited-admin-editor@eirvan.com',
        reviewerName: 'Invited Admin Editor',
        role: 'admin_editor',
        reviewedAt: '2026-12-10T06:00:00Z',
        reviewedRevisionHash: '7'.repeat(64)
      },
      tools: [makeToolItem(0)]
    })
  );
  // Non-substantive metadata / internal links update + unpublish + media + category/author create & update succeed
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), {
      relatedArticleIds: ['art-admin-1'],
      updatedAt: '2026-12-10T06:02:00Z'
    })
  );
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), {
      status: 'draft',
      updatedAt: '2026-12-10T06:03:00Z'
    })
  );
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), {
      ...validPublishedPayload,
      id: 'art-admin-editor-pub',
      slug: 'art-admin-editor-pub',
      status: 'published',
      reviewer: { uid: 'invited_admin_editor_uid', email: 'invited-admin-editor@eirvan.com', name: 'Invited Admin Editor' },
      reviewedAt: '2026-12-10T06:04:00Z',
      reviewedRevisionHash: '8'.repeat(64),
      approval: {
        reviewerUid: 'invited_admin_editor_uid',
        reviewerEmail: 'invited-admin-editor@eirvan.com',
        reviewerName: 'Invited Admin Editor',
        role: 'admin_editor',
        reviewedAt: '2026-12-10T06:04:00Z',
        reviewedRevisionHash: '8'.repeat(64)
      }
    })
  );
  const validAdminEditorMedia = {
    id: 'media-admin-editor-1',
    name: 'Chart.webp',
    url: '/uploads/media/chart.webp',
    mediaType: 'image',
    mimeType: 'image/webp',
    sizeBytes: 12000,
    createdAt: '2026-12-10T06:05:00Z',
    uploadedByUid: 'invited_admin_editor_uid',
    uploadedByEmail: 'invited-admin-editor@eirvan.com'
  };
  const validPubHeroMedia = {
    id: 'media-pub-hero-1',
    name: 'PubHero.webp',
    url: '/uploads/media/pub-hero.webp',
    mediaType: 'image',
    mimeType: 'image/webp',
    sizeBytes: 18500,
    createdAt: '2026-12-10T06:05:10Z',
    uploadedByUid: 'admin_001',
    uploadedByEmail: 'ashfaqtayyab318@gmail.com'
  };
  await assertSucceeds(setDoc(doc(adminDb, 'media', 'media-pub-hero-1'), validPubHeroMedia));
  // 1. admin_editor can upload (/media create), list/browse (/media get/list), update alt, and select existing media in articles
  await assertSucceeds(setDoc(doc(invitedAdminEditorDb, 'media', 'media-admin-editor-1'), validAdminEditorMedia));
  await assertSucceeds(getDoc(doc(invitedAdminEditorDb, 'media', 'media-pub-hero-1')));
  await assertSucceeds(getDocs(collection(invitedAdminEditorDb, 'media')));
  await assertSucceeds(updateDoc(doc(invitedAdminEditorDb, 'media', 'media-admin-editor-1'), { alt: 'Quarterly benchmark chart' }));
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), {
      ...validPublishedPayload,
      id: 'art-admin-editor-pub',
      slug: 'art-admin-editor-pub',
      status: 'published',
      featuredImage: validPubHeroMedia.url,
      socialImage: validPubHeroMedia.url,
      imageAlt: 'Published hero graphic',
      reviewer: { uid: 'invited_admin_editor_uid', email: 'invited-admin-editor@eirvan.com', name: 'Invited Admin Editor' },
      reviewedAt: '2026-12-10T06:05:30Z',
      reviewedRevisionHash: '9'.repeat(64),
      approval: {
        reviewerUid: 'invited_admin_editor_uid',
        reviewerEmail: 'invited-admin-editor@eirvan.com',
        reviewerName: 'Invited Admin Editor',
        role: 'admin_editor',
        reviewedAt: '2026-12-10T06:05:30Z',
        reviewedRevisionHash: '9'.repeat(64)
      }
    })
  );
  // Unauthorized & ordinary readers fail closed on /media read/list/create
  await assertFails(getDoc(doc(unauthDb, 'media', 'media-admin-editor-1')));
  await assertFails(getDocs(collection(unauthDb, 'media')));
  await assertFails(getDoc(doc(ordinaryDb, 'media', 'media-admin-editor-1')));
  await assertFails(getDocs(collection(ordinaryDb, 'media')));
  await assertSucceeds(
    setDoc(doc(invitedAdminEditorDb, 'categories', 'cat-admin-editor-test'), {
      ...validCategoryDoc,
      id: 'cat-admin-editor-test',
      slug: 'admin-editor-desk'
    })
  );
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'categories', 'cat-admin-editor-test'), {
      name: 'Admin Editor Desk',
      updatedAt: '2026-12-10T06:06:00Z'
    })
  );
  await assertSucceeds(
    setDoc(doc(invitedAdminEditorDb, 'authors', 'auth-admin-editor-test'), {
      ...validAuthorDoc,
      id: 'auth-admin-editor-test',
      slug: 'admin-editor-author'
    })
  );
  await assertSucceeds(
    updateDoc(doc(invitedAdminEditorDb, 'authors', 'auth-admin-editor-test'), {
      role: 'Senior Desk Editor',
      updatedAt: '2026-12-10T06:07:00Z'
    })
  );

  // Prohibited actions for admin_editor
  await assertFails(deleteDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub')));
  await assertFails(deleteDoc(doc(invitedAdminEditorDb, 'categories', 'cat-admin-editor-test')));
  await assertFails(deleteDoc(doc(invitedAdminEditorDb, 'authors', 'auth-admin-editor-test')));
  await assertFails(deleteDoc(doc(invitedEditorDb, 'categories', 'cat-admin-editor-test')));
  await assertFails(deleteDoc(doc(invitedEditorDb, 'authors', 'auth-admin-editor-test')));
  await assertFails(
    updateDoc(doc(invitedAdminEditorDb, 'categories', 'cat-admin-editor-test'), {
      name: '   ',
      updatedAt: '2026-12-10T06:08:00Z'
    })
  );
  await assertFails(
    updateDoc(doc(invitedAdminEditorDb, 'authors', 'auth-admin-editor-test'), {
      name: '   ',
      updatedAt: '2026-12-10T06:08:00Z'
    })
  );
  await assertFails(
    setDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-monetize'), {
      id: 'art-admin-editor-monetize',
      title: 'Blocked Monetization',
      status: 'draft',
      affiliateSections: [makeAffSectionItem(0)]
    })
  );
  await assertFails(updateDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), { sponsorship: { enabled: true } }));
  await assertFails(updateDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-pub'), { advertising: { excludeAll: true, excludedPlacementIds: [] } }));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'analytics')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'adSlots')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'adMetrics')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'affiliatePartners')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'affiliateLinks')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'sponsorAdvertisers')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'sponsorshipCampaigns')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'advertisingSettings')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'digitalProductOrders')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'digitalProductPrivate')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'comments')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'readerProfiles')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'newsletterSubscribers')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'adminEmails')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'adminUsers')));

  // Draft delete succeeds for admin_editor; media delete (own, unused, OR used by published article) is DENIED for admin_editor & editor;
  // full admin media delete & published-article/category/author cleanup succeed
  await assertSucceeds(deleteDoc(doc(invitedAdminEditorDb, 'articles', 'art-admin-editor-draft')));
  await assertFails(deleteDoc(doc(invitedAdminEditorDb, 'media', 'media-admin-editor-1')));
  await assertFails(deleteDoc(doc(invitedAdminEditorDb, 'media', 'media-pub-hero-1')));
  await assertFails(deleteDoc(doc(invitedEditorDb, 'media', 'media-admin-editor-1')));
  await assertFails(deleteDoc(doc(invitedEditorDb, 'media', 'media-pub-hero-1')));
  await assertFails(deleteDoc(doc(ordinaryDb, 'media', 'media-admin-editor-1')));
  await assertFails(deleteDoc(doc(unauthDb, 'media', 'media-admin-editor-1')));
  await assertSucceeds(deleteDoc(doc(invitedFullAdminDb, 'media', 'media-admin-editor-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'media', 'media-pub-hero-1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'articles', 'art-admin-editor-pub')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'categories', 'cat-admin-editor-test')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'authors', 'auth-admin-editor-test')));

  // Revocation immediately blocks admin_editor even before token expiry (articles & media)
  await assertSucceeds(
    updateDoc(doc(adminDb, 'adminEmails', 'invited-admin-editor@eirvan.com'), {
      status: 'revoked',
      revokedAt: '2026-12-10T06:10:00Z',
      revokedByUid: 'admin_001',
      updatedAt: '2026-12-10T06:10:00Z'
    })
  );
  await assertFails(getDoc(doc(invitedAdminEditorDb, 'articles', 'art-draft')));
  await assertFails(getDocs(collection(invitedAdminEditorDb, 'media')));
  await assertFails(setDoc(doc(invitedAdminEditorDb, 'articles', 'art-ae-revoked'), { id: 'art-ae-revoked', title: 'Revoked', status: 'draft' }));
  await assertFails(setDoc(doc(invitedAdminEditorDb, 'media', 'media-ae-revoked'), { ...validAdminEditorMedia, id: 'media-ae-revoked' }));

  await assertSucceeds(deleteDoc(doc(adminDb, 'adminUsers', 'suspended_uid_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminUsers', 'disabled_uid_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminUsers', 'invited_admin_editor_uid')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'editorialReviewers', 'invited_admin_editor_uid')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminEmails', 'invited-admin-editor@eirvan.com')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminUsers', 'invited_uid_1')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminEmails', 'invited-editor@eirvan.com')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminEmails', 'invited-publisher@eirvan.com')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminEmails', 'invited-media-editor@eirvan.com')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminEmails', 'invited-upload-media@eirvan.com')));
  await assertSucceeds(deleteDoc(doc(adminDb, 'adminEmails', 'invited-admin@eirvan.com')));

  // 12. Admins collection client-write denial & existing unmatched document default deny
  await assertFails(getDoc(doc(unauthDb, 'admins', 'staff_99')));
  await assertFails(getDoc(doc(ordinaryDb, 'admins', 'staff_99')));
  await assertFails(setDoc(doc(unauthDb, 'admins', 'anon_admin'), { email: 'anon@evil.com' }));
  await assertFails(updateDoc(doc(unauthDb, 'admins', 'staff_99'), { role: 'superadmin' }));
  await assertFails(setDoc(doc(adminDb, 'admins', 'new_admin_uid'), { email: 'hacked@eirvan.com' }));
  await assertFails(updateDoc(doc(adminDb, 'admins', 'staff_99'), { role: 'superadmin' }));
  await assertFails(deleteDoc(doc(adminDb, 'admins', 'staff_99')));
  await assertFails(getDoc(doc(unauthDb, 'secret_collection', 'doc1')));
  await assertFails(setDoc(doc(unauthDb, 'secret_collection', 'doc1'), { leak: true }));
  await assertFails(updateDoc(doc(unauthDb, 'secret_collection', 'doc1'), { leak: true }));
  await assertFails(getDoc(doc(ordinaryDb, 'secret_collection', 'doc1')));
  await assertFails(setDoc(doc(ordinaryDb, 'secret_collection', 'doc1'), { leak: true }));
  await assertFails(getDoc(doc(adminDb, 'secret_collection', 'doc1')));
  await assertFails(setDoc(doc(adminDb, 'secret_collection', 'doc1'), { leak: true }));

  await testEnv.cleanup();
  console.log('[PASS] Hardened production firestore.rules verified cleanly.');
}

async function runAllEmulatorTests() {
  console.log('=== STARTING FIRESTORE RULES EMULATOR TEST SUITE (./firestore.rules) ===');
  await testHardenedProductionFirestoreRules();
  console.log('=== ALL FIRESTORE EMULATOR TESTS PASSED ===');
}

runAllEmulatorTests().catch((err) => {
  console.error('Emulator Test Execution Exception:', err?.stack || err);
  process.exit(1);
});
