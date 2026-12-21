export interface PerfEntryRecord {
  label: string;
  durationMs: number;
  ts: number;
  meta?: Record<string, string | number | boolean>;
}

const MAX_PERF_ENTRIES = 120;
const PERF_STORAGE_KEY = 'eirvan_perf_debug';

const ALLOWED_META_KEYS = new Set([
  'status',
  'count',
  'cached',
  'route',
  'bytes',
  'ok',
  'deduped',
  'negativeCached',
  'mode',
  'phase'
]);

const entries: PerfEntryRecord[] = [];

export function isPerfMonitorEnabled(): boolean {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) {
      return true;
    }
  } catch {
    // Ignore environments without import.meta.env
  }
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('eirvanPerf') === '1') return true;
  } catch {
    // Ignore URL parsing errors
  }
  try {
    return window.localStorage.getItem(PERF_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function sanitizeMeta(
  raw?: Record<string, string | number | boolean>
): Record<string, string | number | boolean> | undefined {
  if (!raw) return undefined;
  const clean: Record<string, string | number | boolean> = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_META_KEYS.has(k)) continue;
    if (typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = v;
      hasAny = true;
    } else if (typeof v === 'string') {
      // Strictly truncate and avoid accidental emails/tokens/URLs with queries
      clean[k] = v.replace(/[?#].*$/, '').slice(0, 64);
      hasAny = true;
    }
  }
  return hasAny ? clean : undefined;
}

export function startPerfSpan(label: string): (meta?: Record<string, string | number | boolean>) => void {
  if (!isPerfMonitorEnabled()) {
    return () => {};
  }
  const hasPerf = typeof performance !== 'undefined' && typeof performance.now === 'function';
  const startMs = hasPerf ? performance.now() : Date.now();
  const markStart = `eirvan:${label}:start:${Math.round(startMs)}`;
  if (hasPerf && typeof performance.mark === 'function') {
    try {
      performance.mark(markStart);
    } catch {
      // Ignore mark quota/errors
    }
  }

  let finished = false;
  return (meta?: Record<string, string | number | boolean>) => {
    if (finished) return;
    finished = true;
    const endMs = hasPerf ? performance.now() : Date.now();
    const durationMs = Math.max(0, Math.round((endMs - startMs) * 10) / 10);
    const safeMeta = sanitizeMeta(meta);
    if (hasPerf && typeof performance.measure === 'function') {
      try {
        performance.measure(`eirvan:${label}`, markStart);
      } catch {
        // Ignore measure errors
      }
    }
    const record: PerfEntryRecord = {
      label,
      durationMs,
      ts: Date.now(),
      ...(safeMeta ? { meta: safeMeta } : {})
    };
    entries.push(record);
    if (entries.length > MAX_PERF_ENTRIES) {
      entries.splice(0, entries.length - MAX_PERF_ENTRIES);
    }
    if (typeof console !== 'undefined' && typeof console.debug === 'function') {
      console.debug(`[EIRVAN Perf] ${label}: ${durationMs}ms`, safeMeta || '');
    }
  };
}

export function getPerfEntries(): PerfEntryRecord[] {
  return entries.slice();
}

export function clearPerfEntries(): void {
  entries.length = 0;
}

export function getPerfSummaryByLabel(): Record<string, { count: number; avgMs: number; maxMs: number }> {
  const buckets = new Map<string, number[]>();
  for (const e of entries) {
    const arr = buckets.get(e.label) || [];
    arr.push(e.durationMs);
    buckets.set(e.label, arr);
  }
  const out: Record<string, { count: number; avgMs: number; maxMs: number }> = {};
  for (const [label, times] of buckets.entries()) {
    const sum = times.reduce((a, b) => a + b, 0);
    out[label] = {
      count: times.length,
      avgMs: Math.round((sum / times.length) * 10) / 10,
      maxMs: Math.max(...times)
    };
  }
  return out;
}
