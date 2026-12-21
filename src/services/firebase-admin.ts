import {
  getFirebaseAuth,
  getFirebaseDB,
  getFirebaseStorage,
  getReaderFirebaseAuth,
  getReaderFirebaseDB
} from './firebase-config';
import {
  Article,
  PublicAdSlot,
  AdMetrics,
  AdSlotConfig,
  MediaAsset,
  CategoryHubConfig,
  AdminAccessRole,
  AdminAccessStatus,
  AdminEmailRecord
} from '../types/blog';
import { AuthorProfile } from '../types/author';
import { DEFAULT_CATEGORY_HUBS, sanitizeCategoryHub, setActiveCategoryHubs } from '../data/categories';
import { DEFAULT_AUTHORS, sanitizeAuthorProfile, setActiveAuthors } from '../data/authors';
import { handleFirestoreError, OperationType } from './firebase-sync';
import { toPublicAdSlot } from './storage';
import {
  validateEditorialApproval,
  invalidateApprovalOnSubstantiveChange,
  addDynamicAuthorizedReviewerEmail,
  upsertDynamicAuthorizedReviewerMeta,
  removeDynamicAuthorizedReviewerMeta
} from '../utils/editorialApproval';
import {
  canAccessMonetization,
  canDeleteCategoriesAndAuthors,
  canDeleteMedia,
  canDeletePublishedArticles,
  canManageMedia,
  canPublishArticles,
  canUploadMedia,
  invalidateAdminVerificationCache,
  isSuperAdminEmail,
  isValidAdminEmailFormat,
  normalizeAdminEmail,
  verifyAdminStatus
} from './auth-service';
import { normalizeArticleTools } from '../utils/interactiveTools';
import { normalizeArticleAffiliateSections } from '../utils/affiliateSecurity';
import { normalizeArticleSponsorship } from '../utils/sponsorshipSecurity';
import { normalizeArticleAdvertising } from '../utils/advertisingSecurity';
import { validateAndNormalizeArticleImageUrl } from '../utils/articleImages';
import type {
  DigitalProduct,
  DigitalProductFile,
  DigitalProductOrder,
  DigitalProductOrderStatus,
  DigitalProductPrivateFile,
  DigitalProductPrivateRecord
} from '../types/products';
import { getEffectiveProductPrice, normalizeDigitalProductRecord } from '../data/products';
import {
  sanitizeDigitalProductId,
  sanitizeDigitalProductSlug,
  validateDigitalProductBytes,
  validateDigitalProductOrderForApproval
} from '../utils/digitalProductSecurity';
import { startPerfSpan } from '../utils/perfMonitor';

let _mediaBackendUnavailable: boolean | null = null;
let _cloudStorageUnavailable = false;

function isStaticHostedOrigin(): boolean {
  if (typeof window === 'undefined') return true;
  if (import.meta.env.DEV) return false;
  const host = (window.location.hostname || '').toLowerCase();
  if (host === 'eirvan.com' || host.endsWith('.eirvan.com')) {
    return true;
  }
  return false;
}

function isLocalMediaApiSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (_mediaBackendUnavailable === true) return false;
  return !isStaticHostedOrigin();
}

function isFirebaseStorageUrl(url: string): boolean {
  return /^https:\/\/(?:firebasestorage\.googleapis\.com|[^/]+\.firebasestorage\.app)\//i.test(url);
}

export const FirebaseAdminService = {
  async fetchArticlePrivateNotes(articleId: string): Promise<{
    status: 'loaded' | 'missing' | 'error';
    editorialNotes: string;
  }> {
    if (!articleId) {
      return { status: 'missing', editorialNotes: '' };
    }
    try {
      const { auth } = await getFirebaseAuth();
      if (!auth?.currentUser || !auth.currentUser.emailVerified) {
        return { status: 'error', editorialNotes: '' };
      }
      const [db, { doc, getDocFromServer }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snap = await getDocFromServer(doc(db, 'articlePrivate', articleId));
      if (!snap.exists()) {
        return { status: 'missing', editorialNotes: '' };
      }
      const data = snap.data() as { editorialNotes?: unknown } | undefined;
      return {
        status: 'loaded',
        editorialNotes: typeof data?.editorialNotes === 'string' ? data.editorialNotes : ''
      };
    } catch (e) {
      handleFirestoreError(e, 'GET', `articlePrivate/${articleId}`);
      return { status: 'error', editorialNotes: '' };
    }
  },

  async saveArticle(
    article: Article,
    previousArticle?: Article | null,
    options?: { syncPrivateNotes?: boolean }
  ): Promise<void> {
    const endSavePerf = startPerfSpan('admin.article.save');
    const firestoreReadyPromise = Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    // Prevent unhandled rejection warnings if validation throws before we await Firestore below.
    firestoreReadyPromise.catch(() => {});

    let currentAdminUser: Awaited<ReturnType<typeof verifyAdminStatus>> = null;
    let cachedCurrentUser: Awaited<ReturnType<typeof getFirebaseAuth>>['auth']['currentUser'] | null = null;
    try {
      const { auth } = await getFirebaseAuth();
      cachedCurrentUser = auth?.currentUser ?? null;
      if (cachedCurrentUser) {
        currentAdminUser = await verifyAdminStatus(cachedCurrentUser, { allowSessionCache: true });
        if (!currentAdminUser) {
          endSavePerf({ status: 'blocked', isUpdate: Boolean(previousArticle) });
          throw new Error('Editorial Gate Blocked: Active verified staff authorization is required to save articles.');
        }
        if (
          !canPublishArticles(currentAdminUser) &&
          ['approved', 'scheduled', 'published'].includes(article.status)
        ) {
          endSavePerf({ status: 'blocked', isUpdate: Boolean(previousArticle) });
          throw new Error(
            'Editorial Gate Blocked: Editors without publishing permission can only save drafts or submit stories for review.'
          );
        }
      }
    } catch (authErr) {
      if (authErr instanceof Error && authErr.message.startsWith('Editorial Gate Blocked:')) {
        endSavePerf({ status: 'blocked', isUpdate: Boolean(previousArticle) });
        throw authErr;
      }
    }

    const featuredImageCheck = validateAndNormalizeArticleImageUrl(article.featuredImage, {
      allowEmpty: false
    });
    if (!featuredImageCheck.valid) {
      throw new Error(
        `Editorial Gate Blocked: Invalid featuredImage URL. ${featuredImageCheck.error}`
      );
    }
    const socialImageCheck = validateAndNormalizeArticleImageUrl(article.socialImage, {
      allowEmpty: true
    });
    if (!socialImageCheck.valid) {
      throw new Error(
        `Editorial Gate Blocked: Invalid socialImage URL. ${socialImageCheck.error}`
      );
    }

    const canEditMonetization = !currentAdminUser || canAccessMonetization(currentAdminUser);
    const effectiveAffiliateSource = canEditMonetization
      ? article.affiliateSections
      : previousArticle?.affiliateSections;
    const effectiveSponsorshipSource = canEditMonetization
      ? article.sponsorship
      : previousArticle?.sponsorship;
    const effectiveAdvertisingSource = canEditMonetization
      ? article.advertising
      : previousArticle?.advertising;

    const normalizedTools = normalizeArticleTools(article.tools);
    const normalizedAffiliateSections = normalizeArticleAffiliateSections(effectiveAffiliateSource);
    const normalizedSponsorship = normalizeArticleSponsorship(effectiveSponsorshipSource);
    const normalizedAdvertising = normalizeArticleAdvertising(effectiveAdvertisingSource);
    const preparedArticle: Article = {
      ...article,
      featuredImage: featuredImageCheck.normalized,
      socialImage: socialImageCheck.normalized || undefined,
      ...(normalizedTools.length > 0 ? { tools: normalizedTools } : { tools: undefined }),
      ...(normalizedAffiliateSections.length > 0
        ? { affiliateSections: normalizedAffiliateSections }
        : { affiliateSections: undefined }),
      ...(normalizedSponsorship ? { sponsorship: normalizedSponsorship } : { sponsorship: undefined }),
      ...(normalizedAdvertising ? { advertising: normalizedAdvertising } : { advertising: undefined })
    };
    const normalizedInput = previousArticle
      ? invalidateApprovalOnSubstantiveChange(previousArticle, preparedArticle)
      : preparedArticle;

    if (
      ['approved', 'scheduled', 'published'].includes(article.status) &&
      normalizedInput.status !== article.status
    ) {
      throw new Error(
        `Editorial Gate Blocked: Status "${article.status}" rejected because substantive content changed since prior approval. Re-approval by an authorized reviewer is required.`
      );
    }

    if (['approved', 'scheduled', 'published'].includes(normalizedInput.status)) {
      const check = validateEditorialApproval(normalizedInput);
      if (!check.valid) {
        throw new Error(
          `Editorial Gate Blocked: Status "${normalizedInput.status}" rejected. ${check.reason}`
        );
      }

      const approvalChanged =
        !previousArticle?.approval ||
        previousArticle.approval.reviewedRevisionHash !== normalizedInput.approval?.reviewedRevisionHash;
      if (approvalChanged) {
        try {
          const currentUser = cachedCurrentUser;
          if (currentUser) {
            if (!currentUser.emailVerified) {
              endSavePerf({ status: 'blocked', isUpdate: Boolean(previousArticle) });
              throw new Error('Editorial Gate Blocked: Signed-in reviewer email is not verified.');
            }
            if (
              normalizedInput.approval?.reviewerUid !== currentUser.uid ||
              normalizedInput.approval?.reviewerEmail?.toLowerCase() !==
                (currentUser.email || '').toLowerCase()
            ) {
              endSavePerf({ status: 'blocked', isUpdate: Boolean(previousArticle) });
              throw new Error(
                'Editorial Gate Blocked: Approval reviewer identity does not match the signed-in Firebase user.'
              );
            }
          }
        } catch (authErr) {
          if (authErr instanceof Error && authErr.message.startsWith('Editorial Gate Blocked:')) {
            endSavePerf({ status: 'blocked', isUpdate: Boolean(previousArticle) });
            throw authErr;
          }
        }
      }
    }
    try {
      const [db, { doc, deleteField, writeBatch }] = await firestoreReadyPromise;
      const {
        editorialNotes,
        views: rawViews,
        socialImage: inputSocialImage,
        tools: inputTools,
        affiliateSections: inputAffiliateSections,
        sponsorship: inputSponsorship,
        advertising: inputAdvertising,
        ...publicFields
      } = normalizedInput;
      const finalTools = normalizeArticleTools(inputTools);
      const finalAffiliateSections = normalizeArticleAffiliateSections(inputAffiliateSections);
      const finalSponsorship = normalizeArticleSponsorship(inputSponsorship);
      const finalAdvertising = normalizeArticleAdvertising(inputAdvertising);
      const finalSocialImage =
        typeof inputSocialImage === 'string' && inputSocialImage.trim().length > 0
          ? inputSocialImage.trim()
          : undefined;
      const hadSocialImagePreviously = Boolean(
        previousArticle?.socialImage && previousArticle.socialImage.trim().length > 0
      );
      const hadToolsPreviously = Boolean(previousArticle?.tools && previousArticle.tools.length > 0);
      const hadAffiliateSectionsPreviously = Boolean(
        previousArticle?.affiliateSections && previousArticle.affiliateSections.length > 0
      );
      const hadSponsorshipPreviously = Boolean(previousArticle?.sponsorship);
      const hadAdvertisingPreviously = Boolean(previousArticle?.advertising);
      const approvalCleared =
        !normalizedInput.approval &&
        Boolean(
          previousArticle?.approval ||
            previousArticle?.reviewer ||
            previousArticle?.reviewedAt ||
            previousArticle?.reviewedRevisionHash
        );
      const cleanedPayload = Object.fromEntries(
        Object.entries({
          ...publicFields,
          // Never overwrite live visitor views counter when editing an existing article
          ...(!previousArticle
            ? { views: typeof rawViews === 'number' && Number.isFinite(rawViews) ? rawViews : 0 }
            : {}),
          ...(finalSocialImage
            ? { socialImage: finalSocialImage }
            : hadSocialImagePreviously
              ? { socialImage: deleteField() }
              : {}),
          ...(finalTools.length > 0
            ? { tools: finalTools }
            : hadToolsPreviously
              ? { tools: deleteField() }
              : {}),
          ...(finalAffiliateSections.length > 0
            ? { affiliateSections: finalAffiliateSections }
            : hadAffiliateSectionsPreviously
              ? { affiliateSections: deleteField() }
              : {}),
          ...(finalSponsorship
            ? { sponsorship: finalSponsorship }
            : hadSponsorshipPreviously
              ? { sponsorship: deleteField() }
              : {}),
          ...(finalAdvertising
            ? { advertising: finalAdvertising }
            : hadAdvertisingPreviously
              ? { advertising: deleteField() }
              : {}),
          editorialNotes: deleteField(),
          ...(approvalCleared
            ? {
                approval: deleteField(),
                reviewer: deleteField(),
                reviewedAt: deleteField(),
                reviewedRevisionHash: deleteField()
              }
            : {}),
          updatedAt: normalizedInput.updatedAt || new Date().toISOString()
        }).filter(([, value]) => value !== undefined)
      );
      const trimmedNotes = typeof editorialNotes === 'string' ? editorialNotes.trim() : '';
      const batch = writeBatch(db);
      batch.set(doc(db, 'articles', normalizedInput.id), cleanedPayload, { merge: true });
      if (trimmedNotes.length > 0) {
        batch.set(
          doc(db, 'articlePrivate', normalizedInput.id),
          {
            articleId: normalizedInput.id,
            editorialNotes: trimmedNotes,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      } else if (options?.syncPrivateNotes) {
        batch.delete(doc(db, 'articlePrivate', normalizedInput.id));
      }
      const endCommitPerf = startPerfSpan('admin.article.save.commit');
      try {
        await batch.commit();
        endCommitPerf({ status: 'ok', phase: 'network' });
      } catch (commitErr) {
        endCommitPerf({ status: 'error', phase: 'network' });
        throw commitErr;
      }
      // Invalidate public REST cache strictly after atomic batch commit succeeds
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('articles:'))
        .catch(() => {});
      endSavePerf({ status: 'ok', phase: 'total', mode: previousArticle ? 'update' : 'create' });
    } catch (e) {
      endSavePerf({ status: 'error', phase: 'total', mode: previousArticle ? 'update' : 'create' });
      handleFirestoreError(e, 'WRITE', `articles/${normalizedInput.id}`);
      throw e;
    }
  },

  async deleteArticle(articleId: string, articleStatus?: Article['status']): Promise<void> {
    try {
      const [db, { doc, getDoc, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      try {
        const { auth } = await getFirebaseAuth();
        if (auth?.currentUser) {
          const currentAdminUser = await verifyAdminStatus(auth.currentUser, { allowSessionCache: true });
          if (!currentAdminUser) {
            throw new Error(
              'Editorial Gate Blocked: Active verified staff authorization is required to delete articles.'
            );
          }
          if (!canDeletePublishedArticles(currentAdminUser)) {
            let resolvedStatus = articleStatus;
            if (!resolvedStatus) {
              const snap = await getDoc(doc(db, 'articles', articleId));
              resolvedStatus = snap.exists()
                ? (snap.data()?.status as Article['status'] | undefined)
                : undefined;
            }
            if (resolvedStatus && ['approved', 'scheduled', 'published'].includes(resolvedStatus)) {
              throw new Error(
                'Editorial Gate Blocked: Only Full Administrators or Super Admin can delete approved, scheduled, or published articles.'
              );
            }
          }
        }
      } catch (authErr) {
        if (authErr instanceof Error && authErr.message.startsWith('Editorial Gate Blocked:')) {
          throw authErr;
        }
      }
      const batch = writeBatch(db);
      batch.delete(doc(db, 'articles', articleId));
      batch.delete(doc(db, 'articlePrivate', articleId));
      await batch.commit();
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('articles:'))
        .catch(() => {});
    } catch (e) {
      handleFirestoreError(e, 'DELETE', `articles/${articleId}`);
      throw e;
    }
  },

  /**
   * Public browsers must NEVER write impressions or clicks into /adSlots or /adMetrics.
   * Global impression/click aggregation requires a trusted server-side endpoint using Firebase Admin SDK.
   */
  async recordAdInteraction(_slotId: string, _type: 'impression' | 'click'): Promise<void> {
    // Intentionally disabled on client SDK to prevent public metric manipulation and /adSlots contamination.
    return;
  },

  async recordTelemetryPageView(articleId?: string): Promise<void> {
    try {
      const [db, { doc, setDoc, updateDoc, increment }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);

      if (articleId) {
        const artRef = doc(db, 'articles', articleId);
        try {
          // Single-attempt at-most-once dispatch: never blindly retry non-idempotent
          // FieldValue.increment(1) on ambiguous network/deadline-exceeded errors, because
          // a committed server write with a lost ACK would double-count the visit.
          await updateDoc(artRef, { views: increment(1) });
        } catch {
          // Intentionally do not retry until a trusted idempotent server endpoint is available
        }
      }

      try {
        const telemetryRef = doc(db, 'analytics', 'live_telemetry');
        await setDoc(
          telemetryRef,
          {
            totalPageviews: increment(1),
            lastUpdated: new Date().toISOString()
          },
          { merge: true }
        );
      } catch {
        // Keep article view increments independent if analytics telemetry is restricted
      }
    } catch {}
  },

  async recordPageView(articleId?: string): Promise<void> {
    return this.recordTelemetryPageView(articleId);
  },

  async resetAllTelemetry(articleIds: string[]): Promise<void> {
    try {
      const [db, { doc, setDoc, updateDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      // Reset main analytics doc
      const telemetryRef = doc(db, 'analytics', 'live_telemetry');
      await setDoc(telemetryRef, {
        totalPageviews: 0,
        lastUpdated: new Date().toISOString()
      }, { merge: true });

      // Reset individual article views in Firestore
      for (const id of articleIds) {
        const artRef = doc(db, 'articles', id);
        await updateDoc(artRef, { views: 0 }).catch(() => {});
      }
    } catch (e) {
      console.warn('Firestore reset telemetry failure', e);
    }
  },

  /**
   * Saves public creative ad configuration to /adSlots/{slotId} using merge semantics.
   * Writes only the allowlisted PublicAdSlot fields with { merge: true } so any unmigrated legacy
   * metric fields (impressions, clicks, revenue, ctr, etc.) remain untouched on the document.
   */
  async savePublicAdSlot(slot: PublicAdSlot): Promise<void> {
    try {
      const [db, { doc, setDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const publicConfig = toPublicAdSlot(slot);
      await setDoc(doc(db, 'adSlots', slot.id), publicConfig, { merge: true });
    } catch (e) {
      handleFirestoreError(e, 'WRITE', `adSlots/${slot.id}`);
      throw e;
    }
  },

  /**
   * Saves private advertising performance metrics to /adMetrics/{slotId} ONLY.
   */
  async saveAdMetrics(metrics: AdMetrics): Promise<void> {
    try {
      const [db, { doc, setDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const hasImpressions = typeof metrics.impressions === 'number';
      const hasClicks = typeof metrics.clicks === 'number';
      const hasRevenue = typeof metrics.revenue === 'number';
      await setDoc(
        doc(db, 'adMetrics', metrics.id),
        {
          id: metrics.id,
          impressions: hasImpressions ? metrics.impressions : null,
          clicks: hasClicks ? metrics.clicks : null,
          impressionsStatus: hasImpressions ? 'actual' : 'missing',
          clicksStatus: hasClicks ? 'actual' : 'missing',
          ...(metrics.revenue !== undefined
            ? {
                revenue: hasRevenue ? metrics.revenue : null,
                revenueStatus: hasRevenue ? 'actual' : 'missing'
              }
            : {}),
          lastUpdated: new Date().toISOString()
        },
        { merge: true }
      );
    } catch (e) {
      handleFirestoreError(e, 'WRITE', `adMetrics/${metrics.id}`);
      throw e;
    }
  },

  async saveAdSlot(slot: PublicAdSlot | AdSlotConfig): Promise<void> {
    await this.savePublicAdSlot(slot);
    if (
      ('impressions' in slot && typeof slot.impressions === 'number') ||
      ('clicks' in slot && typeof slot.clicks === 'number')
    ) {
      await this.saveAdMetrics({
        id: slot.id,
        impressions: typeof (slot as AdSlotConfig).impressions === 'number' ? ((slot as AdSlotConfig).impressions as number) : null,
        clicks: typeof (slot as AdSlotConfig).clicks === 'number' ? ((slot as AdSlotConfig).clicks as number) : null,
        ...(typeof (slot as AdSlotConfig).revenue === 'number' ? { revenue: (slot as AdSlotConfig).revenue } : {})
      }).catch(() => {});
    }
  },

  async saveAllPublicAdSlots(slots: PublicAdSlot[]): Promise<void> {
    for (const slot of slots) {
      await this.savePublicAdSlot(slot);
    }
  },

  async saveAllAdSlots(slots: PublicAdSlot[] | AdSlotConfig[]): Promise<void> {
    await this.saveAllPublicAdSlots(slots);
  },

  canSyncDiskMedia(): boolean {
    return isLocalMediaApiSupported();
  },

  async uploadMediaFile(
    file: File,
    options?: { alt?: string; onProgressLabel?: (label: string) => void }
  ): Promise<MediaAsset> {
    const ALLOWED_IMAGE_TYPES = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
      'image/gif'
    ]);
    const ALLOWED_VIDEO_TYPES = new Set([
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'video/ogg'
    ]);

    const mimeType = (file.type || '').toLowerCase();
    const isImage = ALLOWED_IMAGE_TYPES.has(mimeType);
    const isVideo = ALLOWED_VIDEO_TYPES.has(mimeType);
    if (!isImage && !isVideo) {
      throw new Error(
        `Unsupported media format "${file.type || file.name}". Allowed images: JPG, PNG, WebP, AVIF, GIF. Allowed videos: MP4, WebM, MOV, OGG.`
      );
    }

    const maxBytes = isImage ? 15 * 1024 * 1024 : 50 * 1024 * 1024;
    if (file.size <= 0) {
      throw new Error('Selected file is empty.');
    }
    if (file.size > maxBytes) {
      throw new Error(
        `File exceeds maximum allowed size (${isImage ? '15 MB for images' : '50 MB for videos'}).`
      );
    }

    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
      throw new Error('Verified administrator sign-in is required to upload media.');
    }
    const staffUser = await verifyAdminStatus(currentUser);
    if (!canUploadMedia(staffUser)) {
      throw new Error('Explicit media permission (canManageMedia or canUploadMedia) is required to upload media.');
    }

    let dimensions: { width?: number; height?: number } = {};
    if (isImage && typeof window !== 'undefined') {
      dimensions = await new Promise(resolve => {
        const objUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          URL.revokeObjectURL(objUrl);
          resolve(w > 0 && h > 0 ? { width: w, height: h } : {});
        };
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          resolve({});
        };
        img.src = objUrl;
      });
    }



    options?.onProgressLabel?.(`Uploading ${file.name} to server hosting...`);
    const idToken = await currentUser.getIdToken();

    // 1. Try PHP upload endpoint on IONOS (/api/upload.php)
    let response = await fetch('/api/upload.php', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': mimeType,
        'X-Media-Filename': encodeURIComponent(file.name)
      },
      body: file
    }).catch(() => null);

    // 2. If PHP endpoint is not found, try Node dev endpoint (/api/media/upload)
    if (!response || response.status === 404 || response.status === 405) {
      response = await fetch('/api/media/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': mimeType,
          'X-Media-Filename': encodeURIComponent(file.name)
        },
        body: file
      }).catch(() => null);
    }

    if (!response || !response.ok) {
      let errMessage = response ? `Upload failed (HTTP ${response.status})` : 'Network error during upload';
      try {
        const errJson = (await response?.json()) as { error?: string };
        if (errJson?.error) errMessage = errJson.error;
      } catch {
        // Fallback
      }
      throw new Error(errMessage);
    }

    const uploaded = (await response.json()) as {
      id: string;
      name: string;
      url: string;
      mediaType: 'image' | 'video';
      mimeType: string;
      sizeBytes: number;
    };

    const safeAlt = typeof options?.alt === 'string' ? options.alt.trim().slice(0, 500) : '';
    const asset: MediaAsset = {
      id: String(uploaded.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128),
      name: String(uploaded.name || file.name).slice(0, 200),
      url: String(uploaded.url).slice(0, 1000),
      mediaType: uploaded.mediaType === 'video' ? 'video' : 'image',
      mimeType: String(uploaded.mimeType || mimeType).slice(0, 100),
      sizeBytes: Number(uploaded.sizeBytes || file.size),
      ...(safeAlt ? { alt: safeAlt } : {}),
      ...(typeof dimensions.width === 'number' ? { width: dimensions.width } : {}),
      ...(typeof dimensions.height === 'number' ? { height: dimensions.height } : {}),
      createdAt: new Date().toISOString(),
      uploadedByUid: currentUser.uid.slice(0, 128),
      uploadedByEmail: currentUser.email.slice(0, 256)
    };

    const [db, { doc, setDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await setDoc(doc(db, 'media', asset.id), asset);
    return asset;
  },

  async registerExternalMediaUrl(input: {
    url: string;
    name?: string;
    alt?: string;
    mediaType?: 'image' | 'video';
  }): Promise<MediaAsset> {
    const cleanUrl = (input.url || '').trim();
    if (!cleanUrl || cleanUrl.length > 1000) {
      throw new Error('Provide a valid media URL (1-1000 characters).');
    }
    if (!/^https:\/\/.+/i.test(cleanUrl) && !cleanUrl.startsWith('/')) {
      throw new Error('Media URL must start with https:// or a site-relative path /.');
    }

    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
      throw new Error('Verified administrator sign-in is required to register media.');
    }
    const staffUser = await verifyAdminStatus(currentUser);
    if (!canManageMedia(staffUser)) {
      throw new Error('Explicit media permission (canManageMedia) is required to register media.');
    }

    const inferredVideo =
      input.mediaType === 'video' || /\.(mp4|webm|mov|ogg)(?:\?.*)?$/i.test(cleanUrl);
    const mediaType: 'image' | 'video' = inferredVideo ? 'video' : 'image';
    const rawName =
      (input.name || '').trim() ||
      cleanUrl.split('?')[0].split('/').filter(Boolean).pop() ||
      (mediaType === 'video' ? 'external-video' : 'external-image');
    const safeSlug = rawName
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'media';
    const id = `ext-${safeSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 128);
    const safeAlt = typeof input.alt === 'string' ? input.alt.trim().slice(0, 500) : '';

    const asset: MediaAsset = {
      id,
      name: rawName.slice(0, 200),
      url: cleanUrl,
      mediaType,
      mimeType: mediaType === 'video' ? 'video/mp4' : 'image/webp',
      sizeBytes: 0,
      ...(safeAlt ? { alt: safeAlt } : {}),
      createdAt: new Date().toISOString(),
      uploadedByUid: currentUser.uid.slice(0, 128),
      uploadedByEmail: currentUser.email.slice(0, 256)
    };

    const [db, { doc, setDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await setDoc(doc(db, 'media', asset.id), asset);
    return asset;
  },

  async registerExistingDiskMedia(item: {
    id: string;
    name: string;
    url: string;
    mediaType: 'image' | 'video';
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }): Promise<MediaAsset | null> {
    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified) return null;

    const asset: MediaAsset = {
      id: item.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128),
      name: item.name.slice(0, 200),
      url: item.url.slice(0, 1000),
      mediaType: item.mediaType,
      mimeType: item.mimeType.slice(0, 100),
      sizeBytes: item.sizeBytes,
      createdAt: item.createdAt.slice(0, 64),
      uploadedByUid: currentUser.uid.slice(0, 128),
      uploadedByEmail: currentUser.email.slice(0, 256)
    };
    const [db, { doc, setDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await setDoc(doc(db, 'media', asset.id), asset);
    return asset;
  },

  async listDiskMediaFiles(): Promise<
    Array<{
      id: string;
      name: string;
      url: string;
      mediaType: 'image' | 'video';
      mimeType: string;
      sizeBytes: number;
      createdAt: string;
    }>
  > {
    if (!isLocalMediaApiSupported()) {
      return [];
    }
    try {
      const { auth } = await getFirebaseAuth();
      const currentUser = auth?.currentUser;
      if (!currentUser || !currentUser.emailVerified) return [];
      const staffUser = await verifyAdminStatus(currentUser);
      if (!canManageMedia(staffUser)) return [];
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/media/list', {
        headers: { Authorization: `Bearer ${idToken}` }
      });
      if (res.status === 404 || res.status === 405) {
        _mediaBackendUnavailable = true;
        return [];
      }
      if (!res.ok) return [];
      const data = (await res.json()) as { files?: Array<any> };
      return Array.isArray(data.files) ? data.files : [];
    } catch {
      return [];
    }
  },

  async updateMediaMetadata(mediaId: string, patch: { name?: string; alt?: string }): Promise<void> {
    const [db, { doc, updateDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const payload: Record<string, string> = {};
    if (typeof patch.name === 'string' && patch.name.trim()) {
      payload.name = patch.name.trim().slice(0, 200);
    }
    if (typeof patch.alt === 'string') {
      payload.alt = patch.alt.trim().slice(0, 500);
    }
    if (Object.keys(payload).length === 0) return;
    await updateDoc(doc(db, 'media', mediaId), payload);
  },

  async deleteMediaAsset(asset: MediaAsset): Promise<void> {
    try {
      const { auth } = await getFirebaseAuth();
      const currentUser = auth?.currentUser;
      if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
        throw new Error(
          'Media Gate Blocked: Verified full administrator authentication is required to delete media assets.'
        );
      }
      const currentAdminUser = await verifyAdminStatus(currentUser);
      if (!canDeleteMedia(currentAdminUser)) {
        throw new Error(
          'Media Gate Blocked: Only Full Administrators or Super Admin can delete editorial media assets.'
        );
      }

      const [db, { doc, deleteDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      await deleteDoc(doc(db, 'media', asset.id));

      if (isFirebaseStorageUrl(asset.url)) {
        try {
          const [storage, { ref, deleteObject }] = await Promise.all([
            getFirebaseStorage(),
            import('firebase/storage')
          ]);
          await deleteObject(ref(storage, asset.url));
        } catch {
          // Storage object may already be removed or outside current bucket rules
        }
      } else if (asset.url.startsWith('/uploads/media/') && isLocalMediaApiSupported()) {
        const filename = asset.url.slice('/uploads/media/'.length);
        const { auth } = await getFirebaseAuth();
        const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
        if (idToken && filename) {
          const res = await fetch(`/api/media/${encodeURIComponent(filename)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${idToken}` }
          }).catch(() => null);
          if (res && (res.status === 404 || res.status === 405)) {
            _mediaBackendUnavailable = true;
          }
        }
      }
    } catch (e) {
      handleFirestoreError(e, 'DELETE', `media/${asset.id}`);
      throw e;
    }
  },

  async saveCategoryHub(
    hub: CategoryHubConfig,
    seedDefaultsWhenEmpty?: CategoryHubConfig[]
  ): Promise<CategoryHubConfig> {
    const clean = sanitizeCategoryHub(
      { ...hub, updatedAt: new Date().toISOString() },
      hub.order ?? 0
    );
    if (!clean) {
      throw new Error('Invalid category configuration: provide a valid name, slug, and at least one cluster.');
    }

    try {
      const [db, { collection, doc, getDocs, setDoc, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);

      const existingSnap = await getDocs(collection(db, 'categories'));
      if (existingSnap.empty && seedDefaultsWhenEmpty && seedDefaultsWhenEmpty.length > 0) {
        const batch = writeBatch(db);
        const now = new Date().toISOString();
        const mergedMap = new Map<string, CategoryHubConfig>();
        seedDefaultsWhenEmpty.forEach((item, idx) => {
          const sanitized = sanitizeCategoryHub({ ...item, updatedAt: item.updatedAt || now }, idx);
          if (sanitized) mergedMap.set(sanitized.id, sanitized);
        });
        mergedMap.set(clean.id, clean);
        mergedMap.forEach(item => {
          batch.set(doc(db, 'categories', item.id), item);
        });
        await batch.commit();
        setActiveCategoryHubs(Array.from(mergedMap.values()));
      } else {
        await setDoc(doc(db, 'categories', clean.id), clean);
      }
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('categories'))
        .catch(() => {});
      return clean;
    } catch (e) {
      handleFirestoreError(e, 'WRITE', `categories/${clean.id}`);
      throw e;
    }
  },

  async deleteCategoryHub(
    categoryId: string,
    remainingHubsIfEmpty?: CategoryHubConfig[]
  ): Promise<void> {
    try {
      try {
        const { auth } = await getFirebaseAuth();
        if (auth?.currentUser) {
          const currentAdminUser = await verifyAdminStatus(auth.currentUser);
          if (!currentAdminUser || !canDeleteCategoriesAndAuthors(currentAdminUser)) {
            throw new Error(
              'Permission Blocked: Only Full Administrators or Super Admin can delete editorial categories.'
            );
          }
        }
      } catch (authErr) {
        if (authErr instanceof Error && authErr.message.startsWith('Permission Blocked:')) {
          throw authErr;
        }
      }
      const [db, { collection, doc, getDocs, deleteDoc, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const existingSnap = await getDocs(collection(db, 'categories'));
      if (existingSnap.empty && remainingHubsIfEmpty && remainingHubsIfEmpty.length > 0) {
        const batch = writeBatch(db);
        const now = new Date().toISOString();
        remainingHubsIfEmpty.forEach((item, idx) => {
          if (item.id === categoryId) return;
          const sanitized = sanitizeCategoryHub({ ...item, updatedAt: item.updatedAt || now }, idx);
          if (sanitized) {
            batch.set(doc(db, 'categories', sanitized.id), sanitized);
          }
        });
        await batch.commit();
        void import('./firestore-rest')
          .then(m => m.invalidatePublicFirestoreRestCache('categories'))
          .catch(() => {});
        return;
      }
      await deleteDoc(doc(db, 'categories', categoryId));
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('categories'))
        .catch(() => {});
    } catch (e) {
      handleFirestoreError(e, 'DELETE', `categories/${categoryId}`);
      throw e;
    }
  },

  async resetCategoriesToDefaults(): Promise<CategoryHubConfig[]> {
    try {
      try {
        const { auth } = await getFirebaseAuth();
        if (auth?.currentUser) {
          const currentAdminUser = await verifyAdminStatus(auth.currentUser);
          if (!currentAdminUser || !canDeleteCategoriesAndAuthors(currentAdminUser)) {
            throw new Error(
              'Permission Blocked: Only Full Administrators or Super Admin can restore default categories.'
            );
          }
        }
      } catch (authErr) {
        if (authErr instanceof Error && authErr.message.startsWith('Permission Blocked:')) {
          throw authErr;
        }
      }
      const [db, { collection, doc, getDocs, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const existingSnap = await getDocs(collection(db, 'categories'));
      const batch = writeBatch(db);
      const defaultIds = new Set(DEFAULT_CATEGORY_HUBS.map(d => d.id));
      existingSnap.forEach(snap => {
        if (!defaultIds.has(snap.id)) {
          batch.delete(doc(db, 'categories', snap.id));
        }
      });
      const now = new Date().toISOString();
      const defaults = DEFAULT_CATEGORY_HUBS.map((d, idx) => ({ ...d, order: idx, updatedAt: now }));
      defaults.forEach(d => {
        batch.set(doc(db, 'categories', d.id), d);
      });
      await batch.commit();
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('categories'))
        .catch(() => {});
      return setActiveCategoryHubs(defaults);
    } catch (e) {
      handleFirestoreError(e, 'WRITE', 'categories');
      throw e;
    }
  },

  async saveAuthorProfile(
    author: AuthorProfile,
    seedDefaultsWhenEmpty?: AuthorProfile[]
  ): Promise<AuthorProfile> {
    const clean = sanitizeAuthorProfile(
      { ...author, updatedAt: new Date().toISOString() },
      author.order ?? 0
    );
    if (!clean) {
      throw new Error('Invalid author profile: provide a valid name, URL slug, role, and at least one expertise topic.');
    }

    try {
      const [db, { collection, doc, getDocs, setDoc, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);

      const existingSnap = await getDocs(collection(db, 'authors'));
      if (existingSnap.empty && seedDefaultsWhenEmpty && seedDefaultsWhenEmpty.length > 0) {
        const batch = writeBatch(db);
        const now = new Date().toISOString();
        const mergedMap = new Map<string, AuthorProfile>();
        seedDefaultsWhenEmpty.forEach((item, idx) => {
          const sanitized = sanitizeAuthorProfile({ ...item, updatedAt: item.updatedAt || now }, idx);
          if (sanitized) mergedMap.set(sanitized.id, sanitized);
        });
        mergedMap.set(clean.id, clean);
        mergedMap.forEach(item => {
          batch.set(doc(db, 'authors', item.id), item);
        });
        await batch.commit();
        setActiveAuthors(Array.from(mergedMap.values()));
      } else {
        await setDoc(doc(db, 'authors', clean.id), clean);
      }
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('authors'))
        .catch(() => {});
      return clean;
    } catch (e) {
      handleFirestoreError(e, 'WRITE', `authors/${clean.id}`);
      throw e;
    }
  },

  async deleteAuthorProfile(
    authorId: string,
    remainingAuthorsIfEmpty?: AuthorProfile[]
  ): Promise<void> {
    try {
      try {
        const { auth } = await getFirebaseAuth();
        if (auth?.currentUser) {
          const currentAdminUser = await verifyAdminStatus(auth.currentUser);
          if (!currentAdminUser || !canDeleteCategoriesAndAuthors(currentAdminUser)) {
            throw new Error(
              'Permission Blocked: Only Full Administrators or Super Admin can delete editorial authors.'
            );
          }
        }
      } catch (authErr) {
        if (authErr instanceof Error && authErr.message.startsWith('Permission Blocked:')) {
          throw authErr;
        }
      }
      const [db, { collection, doc, getDocs, deleteDoc, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const existingSnap = await getDocs(collection(db, 'authors'));
      if (existingSnap.empty && remainingAuthorsIfEmpty && remainingAuthorsIfEmpty.length > 0) {
        const batch = writeBatch(db);
        const now = new Date().toISOString();
        remainingAuthorsIfEmpty.forEach((item, idx) => {
          if (item.id === authorId) return;
          const sanitized = sanitizeAuthorProfile({ ...item, updatedAt: item.updatedAt || now }, idx);
          if (sanitized) {
            batch.set(doc(db, 'authors', sanitized.id), sanitized);
          }
        });
        await batch.commit();
        void import('./firestore-rest')
          .then(m => m.invalidatePublicFirestoreRestCache('authors'))
          .catch(() => {});
        return;
      }
      await deleteDoc(doc(db, 'authors', authorId));
      void import('./firestore-rest')
        .then(m => m.invalidatePublicFirestoreRestCache('authors'))
        .catch(() => {});
    } catch (e) {
      handleFirestoreError(e, 'DELETE', `authors/${authorId}`);
      throw e;
    }
  },

  async resetAuthorsToDefaults(): Promise<AuthorProfile[]> {
    try {
      try {
        const { auth } = await getFirebaseAuth();
        if (auth?.currentUser) {
          const currentAdminUser = await verifyAdminStatus(auth.currentUser);
          if (!currentAdminUser || !canDeleteCategoriesAndAuthors(currentAdminUser)) {
            throw new Error(
              'Permission Blocked: Only Full Administrators or Super Admin can restore default authors.'
            );
          }
        }
      } catch (authErr) {
        if (authErr instanceof Error && authErr.message.startsWith('Permission Blocked:')) {
          throw authErr;
        }
      }
      const [db, { collection, doc, getDocs, writeBatch }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const existingSnap = await getDocs(collection(db, 'authors'));
      const batch = writeBatch(db);
      const defaultIds = new Set(DEFAULT_AUTHORS.map(d => d.id));
      existingSnap.forEach(snap => {
        if (!defaultIds.has(snap.id)) {
          batch.delete(doc(db, 'authors', snap.id));
        }
      });
      const now = new Date().toISOString();
      const defaults = DEFAULT_AUTHORS.map((d, idx) => ({ ...d, order: idx, updatedAt: now }));
      defaults.forEach(d => {
        batch.set(doc(db, 'authors', d.id), d);
      });
      await batch.commit();
      return setActiveAuthors(defaults);
    } catch (e) {
      handleFirestoreError(e, 'WRITE', 'authors');
      throw e;
    }
  },

  async addOrUpdateAdminEmail(input: {
    email: string;
    role: AdminAccessRole;
    canPublish?: boolean;
    canManageMedia?: boolean;
    canUploadMedia?: boolean;
    name?: string;
    note?: string;
  }): Promise<AdminEmailRecord> {
    const normalizedEmail = normalizeAdminEmail(input.email);
    if (!isValidAdminEmailFormat(normalizedEmail)) {
      throw new Error('Enter a valid email address (for example: editor@example.com).');
    }
    if (isSuperAdminEmail(normalizedEmail)) {
      throw new Error('The primary Super Administrator account is permanent and cannot be modified here.');
    }

    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified || !isSuperAdminEmail(currentUser.email)) {
      throw new Error('Only the verified Super Administrator can manage admin access.');
    }

    const role: AdminAccessRole =
      input.role === 'editor'
        ? 'editor'
        : input.role === 'admin_editor'
          ? 'admin_editor'
          : 'admin';
    const canPublish = role === 'editor' ? Boolean(input.canPublish) : true;
    const canManageMediaFlag =
      role === 'editor' ? Boolean(input.canManageMedia || input.canUploadMedia) : true;
    const cleanName = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
    const cleanNote = typeof input.note === 'string' ? input.note.trim().slice(0, 200) : '';
    const nowIso = new Date().toISOString();

    try {
      const [db, { doc, getDoc, setDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const docRef = doc(db, 'adminEmails', normalizedEmail);
      const existingSnap = await getDoc(docRef);

      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Partial<AdminEmailRecord>;
        const boundUid = typeof existingData.uid === 'string' ? existingData.uid.trim() : '';
        const nextStatus: AdminAccessStatus =
          existingData.status === 'revoked'
            ? 'revoked'
            : boundUid
              ? 'active'
              : 'invited';
        const updatedRecord: AdminEmailRecord = {
          email: normalizedEmail,
          role,
          canPublish,
          canManageMedia: canManageMediaFlag,
          canUploadMedia: canManageMediaFlag,
          status: nextStatus,
          ...(boundUid ? { uid: boundUid } : {}),
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanNote ? { note: cleanNote } : {}),
          addedByUid: String(existingData.addedByUid || currentUser.uid).slice(0, 128),
          addedByEmail: String(existingData.addedByEmail || currentUser.email.toLowerCase()).slice(0, 254),
          ...(existingData.activatedAt ? { activatedAt: existingData.activatedAt } : {}),
          ...(existingData.revokedAt ? { revokedAt: existingData.revokedAt } : {}),
          ...(existingData.revokedByUid ? { revokedByUid: existingData.revokedByUid } : {}),
          createdAt: String(existingData.createdAt || nowIso).slice(0, 64),
          updatedAt: nowIso
        };
        await setDoc(docRef, updatedRecord);
        if (boundUid) {
          await setDoc(
            doc(db, 'adminUsers', boundUid),
            {
              uid: boundUid,
              email: normalizedEmail,
              role,
              status: nextStatus,
              canPublish,
              canManageMedia: canManageMediaFlag,
              canUploadMedia: canManageMediaFlag,
              ...(cleanName ? { name: cleanName } : {}),
              ...(cleanNote ? { note: cleanNote } : {}),
              addedByUid: updatedRecord.addedByUid,
              addedByEmail: updatedRecord.addedByEmail,
              ...(updatedRecord.activatedAt ? { activatedAt: updatedRecord.activatedAt } : {}),
              createdAt: updatedRecord.createdAt,
              updatedAt: nowIso
            },
            { merge: true }
          );
          await setDoc(
            doc(db, 'editorialReviewers', boundUid),
            {
              uid: boundUid,
              email: normalizedEmail,
              name: cleanName || normalizedEmail.split('@')[0],
              role,
              canPublish,
              canManageMedia: canManageMediaFlag,
              canUploadMedia: canManageMediaFlag,
              status: nextStatus,
              updatedAt: nowIso
            },
            { merge: true }
          );
        }
        if (nextStatus !== 'revoked' && canPublish) {
          addDynamicAuthorizedReviewerEmail(normalizedEmail);
        }
        invalidateAdminVerificationCache(boundUid || normalizedEmail);
        return updatedRecord;
      }

      const newRecord: AdminEmailRecord = {
        email: normalizedEmail,
        role,
        canPublish,
        canManageMedia: canManageMediaFlag,
        canUploadMedia: canManageMediaFlag,
        status: 'invited',
        ...(cleanName ? { name: cleanName } : {}),
        ...(cleanNote ? { note: cleanNote } : {}),
        addedByUid: currentUser.uid.slice(0, 128),
        addedByEmail: currentUser.email.trim().toLowerCase().slice(0, 254),
        createdAt: nowIso,
        updatedAt: nowIso
      };
      await setDoc(docRef, newRecord);
      if (canPublish) {
        addDynamicAuthorizedReviewerEmail(normalizedEmail);
      }
      invalidateAdminVerificationCache(normalizedEmail);
      return newRecord;
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `adminEmails/${normalizedEmail}`);
      throw e;
    }
  },

  async setAdminAccessStatus(input: {
    email: string;
    status: 'active' | 'revoked';
  }): Promise<void> {
    const normalizedEmail = normalizeAdminEmail(input.email);
    if (!isValidAdminEmailFormat(normalizedEmail)) {
      throw new Error('Invalid administrator email address.');
    }
    if (isSuperAdminEmail(normalizedEmail)) {
      throw new Error('The primary Super Administrator cannot be revoked.');
    }

    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified || !isSuperAdminEmail(currentUser.email)) {
      throw new Error('Only the verified Super Administrator can revoke or restore admin access.');
    }

    try {
      const [db, { doc, getDoc, setDoc, deleteField }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const emailRef = doc(db, 'adminEmails', normalizedEmail);
      const existingSnap = await getDoc(emailRef);
      if (!existingSnap.exists()) {
        throw new Error(`No administrator invitation found for ${normalizedEmail}.`);
      }
      const existing = existingSnap.data() as Partial<AdminEmailRecord>;
      const boundUid = typeof existing.uid === 'string' ? existing.uid.trim() : '';
      const nowIso = new Date().toISOString();
      const nextStatus: AdminAccessStatus =
        input.status === 'revoked' ? 'revoked' : boundUid ? 'active' : 'invited';

      await setDoc(
        emailRef,
        {
          status: nextStatus,
          ...(nextStatus === 'revoked'
            ? { revokedAt: nowIso, revokedByUid: currentUser.uid }
            : { revokedAt: deleteField(), revokedByUid: deleteField() }),
          updatedAt: nowIso
        },
        { merge: true }
      );

      if (boundUid) {
        await setDoc(
          doc(db, 'adminUsers', boundUid),
          {
            status: nextStatus,
            ...(nextStatus === 'revoked'
              ? { revokedAt: nowIso, revokedByUid: currentUser.uid }
              : { revokedAt: deleteField(), revokedByUid: deleteField() }),
            updatedAt: nowIso
          },
          { merge: true }
        );
        await setDoc(
          doc(db, 'editorialReviewers', boundUid),
          {
            status: nextStatus,
            updatedAt: nowIso
          },
          { merge: true }
        );
      }

      const resolvedRole: AdminAccessRole =
        existing.role === 'editor'
          ? 'editor'
          : existing.role === 'admin_editor'
            ? 'admin_editor'
            : 'admin';
      upsertDynamicAuthorizedReviewerMeta({
        email: normalizedEmail,
        uid: boundUid || undefined,
        role: resolvedRole,
        canPublish: resolvedRole === 'editor' ? Boolean(existing.canPublish) : true,
        status: nextStatus
      });
      invalidateAdminVerificationCache(boundUid || normalizedEmail);
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `adminEmails/${normalizedEmail}`);
      throw e;
    }
  },

  async removeAdminEmail(email: string): Promise<void> {
    const normalizedEmail = normalizeAdminEmail(email);
    if (!isValidAdminEmailFormat(normalizedEmail)) {
      throw new Error('Invalid administrator email address.');
    }
    if (isSuperAdminEmail(normalizedEmail)) {
      throw new Error('The primary Super Administrator cannot be removed.');
    }

    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified || !isSuperAdminEmail(currentUser.email)) {
      throw new Error('Only the verified Super Administrator can remove admin access.');
    }

    try {
      const [db, { doc, getDoc, deleteDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const emailRef = doc(db, 'adminEmails', normalizedEmail);
      const snap = await getDoc(emailRef);
      const boundUid =
        snap.exists() && typeof snap.data()?.uid === 'string'
          ? String(snap.data()?.uid).trim()
          : '';
      await deleteDoc(emailRef);
      if (boundUid) {
        await deleteDoc(doc(db, 'adminUsers', boundUid)).catch(() => {});
        await deleteDoc(doc(db, 'editorialReviewers', boundUid)).catch(() => {});
      }
      removeDynamicAuthorizedReviewerMeta(normalizedEmail, boundUid || undefined);
      invalidateAdminVerificationCache(boundUid || normalizedEmail);
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `adminEmails/${normalizedEmail}`);
      throw e;
    }
  },

  async uploadDigitalProductFile(input: {
    productId: string;
    file: File;
    label?: string;
    isSample?: boolean;
    isPrimary?: boolean;
    replaceFileId?: string;
  }): Promise<{ file: DigitalProductFile; privateFile: DigitalProductPrivateFile }> {
    const productId = sanitizeDigitalProductId(input.productId);
    if (!productId) {
      throw new Error('Invalid product ID for file upload.');
    }

    const buffer = new Uint8Array(await input.file.arrayBuffer());
    const localValidation = validateDigitalProductBytes({
      fileName: input.file.name,
      mimeType: input.file.type || '',
      bytes: buffer
    });
    if (!localValidation.ok) {
      throw new Error(localValidation.reason);
    }

    const { auth } = await getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!currentUser || !currentUser.email || !currentUser.emailVerified) {
      throw new Error('Verified administrator sign-in is required to upload digital product files.');
    }

    const idToken = await currentUser.getIdToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': input.file.type || localValidation.downloadMime,
      'X-Product-Id': productId,
      'X-File-Filename': encodeURIComponent(input.file.name),
      'X-File-Label': encodeURIComponent((input.label || localValidation.fileName).trim().slice(0, 200)),
      'X-File-Sample': input.isSample ? '1' : '0',
      'X-File-Primary': input.isPrimary ? '1' : '0',
      ...(input.replaceFileId ? { 'X-Replace-File-Id': input.replaceFileId } : {})
    };

    let response = await fetch('/api/product-upload.php', {
      method: 'POST',
      headers,
      body: input.file
    }).catch(() => null);

    if (!response || response.status === 404 || response.status === 405) {
      const devResp = await fetch('/api/products/upload', {
        method: 'POST',
        headers,
        body: input.file
      }).catch(() => null);
      if (devResp && devResp.status !== 404) {
        response = devResp;
      } else if (!response && devResp) {
        response = devResp;
      }
    }

    if (!response || !response.ok) {
      let errMsg = response ? `Product file upload failed (HTTP ${response.status}).` : 'Network error uploading product file.';
      try {
        const errJson = (await response?.json()) as { error?: string };
        if (errJson?.error) errMsg = errJson.error;
      } catch {
        // Non-JSON error response
      }
      throw new Error(errMsg);
    }

    const payload = (await response.json()) as {
      file: DigitalProductFile;
      privateFile: DigitalProductPrivateFile;
    };
    if (!payload?.file?.id || !payload?.privateFile?.storageKey) {
      throw new Error('Server upload response missing protected file metadata.');
    }
    return payload;
  },

  async deleteDigitalProductFile(productId: string, fileId: string, deleteAll = false): Promise<void> {
    const safeProductId = sanitizeDigitalProductId(productId);
    if (!safeProductId) {
      throw new Error('Invalid digital product ID for protected file deletion.');
    }
    const { auth } = await getFirebaseAuth();
    const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
    if (!idToken) {
      throw new Error('Verified administrator authentication token is required to delete protected files.');
    }

    const payload = JSON.stringify({
      productId: safeProductId,
      ...(fileId ? { fileId } : {}),
      deleteAll
    });
    const headers: Record<string, string> = {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json'
    };

    let res = await fetch('/api/product-file-delete.php', {
      method: 'POST',
      headers,
      body: payload
    }).catch(() => null);

    if (!res || res.status === 404 || res.status === 405) {
      const devFallback = await fetch('/api/products/file-delete', {
        method: 'POST',
        headers,
        body: payload
      }).catch(() => null);
      if (devFallback && devFallback.status !== 404) {
        res = devFallback;
      } else if (!res && devFallback) {
        res = devFallback;
      }
    }

    if (!res) {
      throw new Error('Protected file deletion service could not be reached.');
    }
    if (!res.ok) {
      let errMsg = `Protected file deletion failed (HTTP ${res.status}).`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson?.error) errMsg = errJson.error;
      } catch {
        // Non-JSON error response
      }
      throw new Error(errMsg);
    }
  },

  async fetchDigitalProductPrivate(productId: string): Promise<DigitalProductPrivateRecord | null> {
    const safeId = sanitizeDigitalProductId(productId);
    if (!safeId) return null;
    try {
      const [db, { doc, getDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snap = await getDoc(doc(db, 'digitalProductPrivate', safeId));
      if (!snap.exists()) return null;
      return snap.data() as DigitalProductPrivateRecord;
    } catch (e) {
      handleFirestoreError(e, OperationType.GET, `digitalProductPrivate/${safeId}`);
      return null;
    }
  },

  async saveDigitalProduct(
    product: DigitalProduct,
    privateFiles?: DigitalProductPrivateFile[],
    adminNotes?: string
  ): Promise<DigitalProduct> {
    const safeId = sanitizeDigitalProductId(product.id);
    if (!safeId) {
      throw new Error('Invalid digital product ID.');
    }
    const cleanSlug = sanitizeDigitalProductSlug(product.slug || product.title);
    if (!cleanSlug) {
      throw new Error('Provide a valid URL slug (letters, numbers, and hyphens).');
    }
    const normalized = normalizeDigitalProductRecord({
      ...product,
      id: safeId,
      slug: cleanSlug,
      title: (product.title || '').trim().slice(0, 200),
      shortDescription: (product.shortDescription || '').trim().slice(0, 500),
      ...(product.fullDescription ? { fullDescription: product.fullDescription.slice(0, 25000) } : {}),
      category: (product.category || 'Technology').trim().slice(0, 100),
      canonicalUrl: `https://eirvan.com/store/${cleanSlug}`,
      updatedAt: new Date().toISOString(),
      ...(product.status === 'published' && !product.publishedAt
        ? { publishedAt: new Date().toISOString() }
        : {})
    });

    try {
      const [db, { doc, setDoc, deleteField }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const { salePrice, ...rest } = normalized;
      const firestorePayload: Record<string, any> = {
        ...rest,
        files: normalized.files.slice(0, 10).map(f => ({
          id: f.id,
          fileName: f.fileName,
          label: f.label,
          format: f.format,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          isSample: Boolean(f.isSample),
          isPrimary: Boolean(f.isPrimary),
          uploadedAt: f.uploadedAt
        })),
        ...(typeof salePrice === 'number' ? { salePrice } : { salePrice: deleteField() })
      };

      await setDoc(doc(db, 'digitalProducts', safeId), firestorePayload, { merge: true });

      if (privateFiles !== undefined) {
        const cleanPrivateFiles = privateFiles.slice(0, 10).map(pf => ({
          id: pf.id,
          fileName: pf.fileName,
          storageKey: pf.storageKey,
          sha256: pf.sha256,
          mimeType: pf.mimeType,
          sizeBytes: pf.sizeBytes,
          isSample: Boolean(pf.isSample),
          isPrimary: Boolean(pf.isPrimary),
          uploadedAt: pf.uploadedAt
        }));
        const privRecord: Record<string, any> = {
          productId: safeId,
          files: cleanPrivateFiles,
          updatedAt: new Date().toISOString(),
          ...(typeof adminNotes === 'string' && adminNotes.trim()
            ? { adminNotes: adminNotes.trim().slice(0, 2000) }
            : {})
        };
        await setDoc(doc(db, 'digitalProductPrivate', safeId), privRecord);
      }

      return normalized;
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `digitalProducts/${safeId}`);
      throw e;
    }
  },

  async deleteDigitalProduct(productId: string): Promise<void> {
    const safeId = sanitizeDigitalProductId(productId);
    if (!safeId) return;
    try {
      // Remove protected disk binaries BEFORE deleting Firestore metadata so failures do not leave orphaned files.
      await this.deleteDigitalProductFile(safeId, '', true);
      const [db, { doc, deleteDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      await deleteDoc(doc(db, 'digitalProducts', safeId));
      await deleteDoc(doc(db, 'digitalProductPrivate', safeId));
    } catch (e) {
      handleFirestoreError(e, OperationType.DELETE, `digitalProducts/${safeId}`);
      throw e;
    }
  },

  async createPendingDigitalProductOrder(input: {
    product: DigitalProduct;
    gatewayProvider: string;
    customerName?: string;
  }): Promise<DigitalProductOrder> {
    const { auth } = await getReaderFirebaseAuth();
    const user = auth?.currentUser;
    if (!user || !user.email || !user.emailVerified) {
      throw new Error('Verified Google sign-in is required before creating an order.');
    }
    if (input.product.status !== 'published') {
      throw new Error('Orders can only be created for published digital products.');
    }
    const effectiveAmount = getEffectiveProductPrice(input.product);
    if (input.product.accessType !== 'paid' || !Number.isFinite(effectiveAmount) || effectiveAmount <= 0) {
      throw new Error('Orders can only be created for paid products with a valid positive price.');
    }

    const nowIso = new Date().toISOString();
    const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 128);

    const order: DigitalProductOrder = {
      id: orderId,
      productId: input.product.id,
      productSlug: input.product.slug.slice(0, 140),
      productTitle: input.product.title.slice(0, 200),
      customerUid: user.uid,
      customerEmail: user.email.trim().toLowerCase().slice(0, 254),
      ...(input.customerName?.trim() ? { customerName: input.customerName.trim().slice(0, 120) } : {}),
      amount: effectiveAmount,
      currency: input.product.currency,
      status: 'pending',
      gatewayProvider: (input.gatewayProvider || 'gateway-pending').slice(0, 60),
      createdAt: nowIso,
      updatedAt: nowIso
    };

    try {
      const [db, { doc, setDoc }] = await Promise.all([
        getReaderFirebaseDB(),
        import('firebase/firestore')
      ]);
      await setDoc(doc(db, 'digitalProductOrders', orderId), order);
      return order;
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `digitalProductOrders/${orderId}`);
      throw e;
    }
  },

  async updateDigitalProductOrderStatus(input: {
    orderId: string;
    status: DigitalProductOrderStatus;
    gatewayProvider: string;
    gatewayReference?: string;
    manualApprovalConfirmed?: boolean;
    approvalNote?: string;
  }): Promise<void> {
    const safeOrderId = sanitizeDigitalProductId(input.orderId);
    if (!safeOrderId) throw new Error('Invalid order ID.');
    try {
      const [{ auth }, db, { doc, getDoc, updateDoc }] = await Promise.all([
        getFirebaseAuth(),
        getFirebaseDB(),
        import('firebase/firestore')
      ]);

      const nowIso = new Date().toISOString();

      if (input.status === 'paid') {
        if (!input.manualApprovalConfirmed) {
          throw new Error('Explicit administrator confirmation is required for manual paid order approval.');
        }
        const adminUser = auth?.currentUser;
        if (!adminUser || !adminUser.uid || !adminUser.email || !adminUser.emailVerified) {
          throw new Error('Verified administrator sign-in is required to approve orders.');
        }

        const orderSnap = await getDoc(doc(db, 'digitalProductOrders', safeOrderId));
        if (!orderSnap.exists()) {
          throw new Error(`Order "${safeOrderId}" could not be found.`);
        }
        const orderData = orderSnap.data() as DigitalProductOrder;
        const safeProductId = sanitizeDigitalProductId(orderData.productId);
        if (!safeProductId) {
          throw new Error('Order contains an invalid product ID.');
        }

        const productSnap = await getDoc(doc(db, 'digitalProducts', safeProductId));
        if (!productSnap.exists()) {
          throw new Error('Referenced product no longer exists in Firestore.');
        }
        const productData = productSnap.data() as DigitalProduct;
        const validation = validateDigitalProductOrderForApproval(orderData, productData);
        if (!validation.valid) {
          throw new Error(`Manual approval blocked: ${validation.reason}`);
        }

        const cleanNote = (input.approvalNote || '').trim().slice(0, 300);
        const cleanRef = (input.gatewayReference || '').trim().slice(0, 200);
        await updateDoc(doc(db, 'digitalProductOrders', safeOrderId), {
          status: 'paid',
          gatewayProvider: 'manual-admin-approval',
          ...(cleanRef ? { gatewayReference: cleanRef } : {}),
          approvedByUid: adminUser.uid,
          approvedByEmail: adminUser.email.trim().toLowerCase().slice(0, 254),
          approvedAt: nowIso,
          manualApproval: true,
          ...(cleanNote ? { approvalNote: cleanNote } : {}),
          updatedAt: nowIso
        });
        return;
      }

      const cleanRef = (input.gatewayReference || '').trim().slice(0, 200);
      await updateDoc(doc(db, 'digitalProductOrders', safeOrderId), {
        status: input.status,
        gatewayProvider: input.gatewayProvider.slice(0, 60),
        ...(cleanRef ? { gatewayReference: cleanRef } : {}),
        updatedAt: nowIso
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.UPDATE, `digitalProductOrders/${safeOrderId}`);
      throw e;
    }
  }
};
