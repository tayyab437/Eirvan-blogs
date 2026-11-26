import { getFirebaseAuth, getFirebaseDB } from './firebase-config';
import { Article, PublicAdSlot, AdMetrics, AdSlotConfig } from '../types/blog';
import { handleFirestoreError } from './firebase-sync';
import { toPublicAdSlot } from './storage';
import {
  validateEditorialApproval,
  invalidateApprovalOnSubstantiveChange
} from '../utils/editorialApproval';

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
  }
};
