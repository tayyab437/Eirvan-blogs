import { getFirebaseAuth, getFirebaseDB, getFirebaseStorage } from './firebase-config';
import { Article, PublicAdSlot, AdMetrics, AdSlotConfig, MediaAsset, CategoryHubConfig } from '../types/blog';
import { AuthorProfile } from '../types/author';
import { DEFAULT_CATEGORY_HUBS, sanitizeCategoryHub, setActiveCategoryHubs } from '../data/categories';
import { DEFAULT_AUTHORS, sanitizeAuthorProfile, setActiveAuthors } from '../data/authors';
import { handleFirestoreError } from './firebase-sync';
import { toPublicAdSlot } from './storage';
import {
  validateEditorialApproval,
  invalidateApprovalOnSubstantiveChange
} from '../utils/editorialApproval';

let _mediaBackendUnavailable: boolean | null = null;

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
    const normalizedInput = previousArticle
      ? invalidateApprovalOnSubstantiveChange(previousArticle, article)
      : article;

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
          const { auth } = await getFirebaseAuth();
          const currentUser = auth?.currentUser;
          if (currentUser) {
            if (!currentUser.emailVerified) {
              throw new Error('Editorial Gate Blocked: Signed-in reviewer email is not verified.');
            }
            if (
              normalizedInput.approval?.reviewerUid !== currentUser.uid ||
              normalizedInput.approval?.reviewerEmail?.toLowerCase() !==
                (currentUser.email || '').toLowerCase()
            ) {
              throw new Error(
                'Editorial Gate Blocked: Approval reviewer identity does not match the signed-in Firebase user.'
              );
            }
          }
        } catch (authErr) {
          if (authErr instanceof Error && authErr.message.startsWith('Editorial Gate Blocked:')) {
            throw authErr;
          }
        }
      }
    }
    try {
      const [db, { doc, setDoc, deleteDoc, deleteField }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const { editorialNotes, views: rawViews, ...publicFields } = normalizedInput;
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
      await setDoc(doc(db, 'articles', normalizedInput.id), cleanedPayload, { merge: true });
      const trimmedNotes = typeof editorialNotes === 'string' ? editorialNotes.trim() : '';
      if (trimmedNotes.length > 0) {
        await setDoc(
          doc(db, 'articlePrivate', normalizedInput.id),
          {
            articleId: normalizedInput.id,
            editorialNotes: trimmedNotes,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      } else if (options?.syncPrivateNotes) {
        await deleteDoc(doc(db, 'articlePrivate', normalizedInput.id));
      }
    } catch (e) {
      handleFirestoreError(e, 'WRITE', `articles/${normalizedInput.id}`);
      throw e;
    }
  },

  async deleteArticle(articleId: string): Promise<void> {
    try {
      const [db, { doc, deleteDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      await deleteDoc(doc(db, 'articles', articleId));
      await deleteDoc(doc(db, 'articlePrivate', articleId)).catch(privErr => {
        handleFirestoreError(privErr, 'DELETE', `articlePrivate/${articleId}`);
      });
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

    let uploaded: {
      id: string;
      name: string;
      url: string;
      mediaType: 'image' | 'video';
      mimeType: string;
      sizeBytes: number;
    } | null = null;

    if (isLocalMediaApiSupported()) {
      options?.onProgressLabel?.(`Uploading ${file.name} to editorial disk...`);
      const idToken = await currentUser.getIdToken();
      const response = await fetch('/api/media/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': mimeType,
          'X-Media-Filename': encodeURIComponent(file.name)
        },
        body: file
      });

      if (response.ok) {
        uploaded = (await response.json()) as {
          id: string;
          name: string;
          url: string;
          mediaType: 'image' | 'video';
          mimeType: string;
          sizeBytes: number;
        };
      } else if (response.status === 404 || response.status === 405) {
        // Static Apache/CDN hosting without Node API — remember and use Firebase Storage
        _mediaBackendUnavailable = true;
      } else {
        let errMessage = `Upload failed (HTTP ${response.status})`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson?.error) errMessage = errJson.error;
        } catch {
          // Fallback to HTTP status message
        }
        throw new Error(errMessage);
      }
    }

    if (!uploaded) {
      options?.onProgressLabel?.(`Uploading ${file.name} to Firebase Storage...`);
      try {
        const [storage, { ref, uploadBytes, getDownloadURL }] = await Promise.all([
          getFirebaseStorage(),
          import('firebase/storage')
        ]);
        const safeBase = (file.name || (isVideo ? 'video' : 'image'))
          .replace(/\.[^.]+$/, '')
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48) || (isVideo ? 'video' : 'image');
        const extMatch = file.name.match(/\.([a-z0-9]+)$/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : isVideo ? 'mp4' : 'jpg';
        const suffix = Math.random().toString(36).slice(2, 8);
        const assetId = `${safeBase}-${Date.now()}-${suffix}`.slice(0, 128);
        const objectPath = `media/${assetId}.${ext}`;
        const storageRef = ref(storage, objectPath);
        await uploadBytes(storageRef, file, {
          contentType: mimeType,
          customMetadata: {
            uploadedByUid: currentUser.uid,
            originalName: file.name.slice(0, 150)
          }
        });
        const downloadUrl = await getDownloadURL(storageRef);
        uploaded = {
          id: assetId,
          name: file.name,
          url: downloadUrl,
          mediaType: isVideo ? 'video' : 'image',
          mimeType,
          sizeBytes: file.size
        };
      } catch (storageErr: any) {
        const code = typeof storageErr?.code === 'string' ? storageErr.code : '';
        if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
          throw new Error(
            'Cloud upload blocked by Firebase Storage rules. Enable Firebase Storage rules for authenticated admins in Firebase Console, or use "Add Media by URL" / upload in Studio Preview before building dist/.'
          );
        }
        throw new Error(
          storageErr?.message ||
            'Static host does not have a local disk upload server and cloud storage upload failed. Use "Add Media by URL" or upload via Studio Preview before rebuilding dist/.'
        );
      }
    }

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
        return;
      }
      await deleteDoc(doc(db, 'categories', categoryId));
    } catch (e) {
      handleFirestoreError(e, 'DELETE', `categories/${categoryId}`);
      throw e;
    }
  },

  async resetCategoriesToDefaults(): Promise<CategoryHubConfig[]> {
    try {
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
        return;
      }
      await deleteDoc(doc(db, 'authors', authorId));
    } catch (e) {
      handleFirestoreError(e, 'DELETE', `authors/${authorId}`);
      throw e;
    }
  },

  async resetAuthorsToDefaults(): Promise<AuthorProfile[]> {
    try {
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
  }
};
