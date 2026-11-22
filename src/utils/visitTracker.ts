export interface VisitCandidate {
  visitSeq: number;
  routeType: string;
  pathname: string;
  articleId?: string;
  awaitingArticleResolution: boolean;
}

export interface RecordedVisitEntry {
  visitSeq: number;
  targetKey: string;
}

export interface VisitTracker {
  shouldRecord(candidate: VisitCandidate): { record: boolean; targetKey?: string };
  reset(): void;
}

/**
 * Guarantees deterministic single-count per route visit:
 * - Waits for cold-load article resolution before counting
 * - Prevents duplicate counts from React StrictMode double-effects, background catalog refreshes,
 *   bookmark toggles, or canonical replaceState updates within the same visitSeq
 * - Counts legitimately when a visitor leaves an article and returns in a new navigation (new visitSeq)
 */
export function createVisitTracker(): VisitTracker {
  let lastRecorded: RecordedVisitEntry | null = null;

  return {
    shouldRecord(candidate: VisitCandidate): { record: boolean; targetKey?: string } {
      if (candidate.routeType === 'admin') {
        return { record: false };
      }

      if (candidate.awaitingArticleResolution) {
        return { record: false };
      }

      const targetKey = candidate.articleId
        ? `article:${candidate.articleId}`
        : `route:${candidate.routeType}:${candidate.pathname}`;

      if (
        lastRecorded &&
        lastRecorded.visitSeq === candidate.visitSeq &&
        lastRecorded.targetKey === targetKey
      ) {
        return { record: false };
      }

      lastRecorded = {
        visitSeq: candidate.visitSeq,
        targetKey
      };

      return { record: true, targetKey };
    },
    reset() {
      lastRecorded = null;
    }
  };
}

export interface ArticleWithViews {
  id: string;
  views: number;
}

export interface ReconcileInitialArticlesResult<T extends ArticleWithViews> {
  merged: T[];
  immediateRefreshIds: string[];
}

export interface ArticleViewSyncCoordinator {
  beginInitialFetch(): void;
  beginIncrement(articleId: string): void;
  finishIncrement(articleId: string): { shouldRefreshAuthoritative: boolean };
  completeInitialFetch<T extends ArticleWithViews>(freshArticles: T[]): string[];
  reconcileInitialArticles<T extends ArticleWithViews>(
    prevArticles: T[],
    freshArticles: T[]
  ): ReconcileInitialArticlesResult<T>;
  applyAuthoritativeArticleViews<T extends ArticleWithViews>(
    articles: T[],
    articleId: string,
    authoritativeViews: number
  ): T[];
  getInFlightCount(articleId: string): number;
  reset(): void;
}

/**
 * Coordinates cold-load article sync against concurrent optimistic +1 visit increments:
 * - Preserves optimistic or committed +1 counts when an overlapping initial fetch resolves with stale views
 * - Signals when a post-commit authoritative read from Firestore should sync the exact server count
 * - Never overwrites newer in-flight increments during subsequent navigations
 */
export function createArticleViewSyncCoordinator(): ArticleViewSyncCoordinator {
  let initialFetchCompleted = false;
  const inFlightIncrements = new Map<string, number>();
  const overlappedInitialArticleIds = new Set<string>();
  const deferredAuthoritativeRefreshIds = new Set<string>();

  const recordInitialOverlap = (freshArticles: ArticleWithViews[]): string[] => {
    initialFetchCompleted = true;
    const immediateRefreshIds: string[] = [];

    for (const art of freshArticles) {
      const pendingDelta = inFlightIncrements.get(art.id) || 0;
      const overlapped = overlappedInitialArticleIds.has(art.id);
      if (pendingDelta > 0 || overlapped) {
        overlappedInitialArticleIds.add(art.id);
        if (pendingDelta > 0) {
          deferredAuthoritativeRefreshIds.add(art.id);
        } else {
          immediateRefreshIds.push(art.id);
        }
      }
    }

    return immediateRefreshIds;
  };

  return {
    beginInitialFetch() {
      initialFetchCompleted = false;
      overlappedInitialArticleIds.clear();
    },

    beginIncrement(articleId: string) {
      inFlightIncrements.set(articleId, (inFlightIncrements.get(articleId) || 0) + 1);
      if (!initialFetchCompleted) {
        overlappedInitialArticleIds.add(articleId);
      }
    },

    finishIncrement(articleId: string): { shouldRefreshAuthoritative: boolean } {
      const currentPending = inFlightIncrements.get(articleId) || 0;
      if (currentPending <= 1) {
        inFlightIncrements.delete(articleId);
        const shouldRefresh = deferredAuthoritativeRefreshIds.delete(articleId);
        return { shouldRefreshAuthoritative: shouldRefresh };
      }
      inFlightIncrements.set(articleId, currentPending - 1);
      return { shouldRefreshAuthoritative: false };
    },

    completeInitialFetch<T extends ArticleWithViews>(freshArticles: T[]): string[] {
      return recordInitialOverlap(freshArticles);
    },

    reconcileInitialArticles<T extends ArticleWithViews>(
      prevArticles: T[],
      freshArticles: T[]
    ): ReconcileInitialArticlesResult<T> {
      const immediateRefreshIds = recordInitialOverlap(freshArticles);
      const prevViewsById = new Map(prevArticles.map(a => [a.id, a.views || 0]));

      const merged = freshArticles.map(art => {
        const pendingDelta = inFlightIncrements.get(art.id) || 0;
        const overlappedInitialFetch = overlappedInitialArticleIds.has(art.id);

        if (pendingDelta > 0 || overlappedInitialFetch) {
          const localViews = prevViewsById.get(art.id) || 0;
          return { ...art, views: Math.max(art.views || 0, localViews) };
        }
        return art;
      });

      return { merged, immediateRefreshIds };
    },

    applyAuthoritativeArticleViews<T extends ArticleWithViews>(
      articles: T[],
      articleId: string,
      authoritativeViews: number
    ): T[] {
      if ((inFlightIncrements.get(articleId) || 0) > 0) {
        deferredAuthoritativeRefreshIds.add(articleId);
        return articles;
      }
      const normalizedViews =
        typeof authoritativeViews === 'number' && Number.isFinite(authoritativeViews) && authoritativeViews >= 0
          ? Math.floor(authoritativeViews)
          : 0;
      return articles.map(a =>
        a.id === articleId ? { ...a, views: normalizedViews } : a
      );
    },

    getInFlightCount(articleId: string): number {
      return inFlightIncrements.get(articleId) || 0;
    },

    reset() {
      initialFetchCompleted = false;
      inFlightIncrements.clear();
      overlappedInitialArticleIds.clear();
      deferredAuthoritativeRefreshIds.clear();
    }
  };
}

