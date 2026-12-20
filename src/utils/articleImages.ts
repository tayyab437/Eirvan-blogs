export const CANONICAL_IMAGE_SITE_ORIGIN = 'https://eirvan.com';

export const APPROVED_RELATIVE_IMAGE_PREFIXES = ['/images/', '/uploads/media/'] as const;

export interface ArticleImageValidationResult {
  valid: boolean;
  normalized: string;
  absoluteUrl: string;
  error?: string;
}

export interface ArticleImageSyncAnalysis {
  status: 'aligned' | 'fallback' | 'divergent';
  isDivergent: boolean;
  isStaleAfterFeaturedChange: boolean;
  statusLabel: string;
  warningMessage: string | null;
}

const UNSAFE_URL_CHAR_REGEX = /[\s\u0000-\u001F\u007F<>"'`{}|\\^]/;
const SCHEME_PREFIX_REGEX = /^([a-z][a-z0-9+.-]*):/i;
const RESPONSIVE_STEM_REGEX =
  /^(\/images\/(?:articles|authors|editorial)\/[^/?#]+?)(?:-(?:160|400|600|800|1200))?\.(?:avif|webp|jpg|jpeg|png)$/i;

function hasPathTraversalOrUnsafeEncoding(rawPath: string): boolean {
  const lower = rawPath.toLowerCase();
  if (
    lower.includes('..') ||
    lower.includes('\\') ||
    lower.includes('%2e') ||
    lower.includes('%5c') ||
    lower.includes('%00')
  ) {
    return true;
  }
  return false;
}

function hasApprovedImagePrefix(cleanPath: string): boolean {
  return APPROVED_RELATIVE_IMAGE_PREFIXES.some(prefix => {
    if (!cleanPath.startsWith(prefix)) return false;
    const remainder = cleanPath.slice(prefix.length);
    return remainder.length > 0 && !remainder.endsWith('/');
  });
}

function collapseSlashes(pathPart: string): string {
  return pathPart.replace(/\/{2,}/g, '/');
}

/**
 * Validates and normalizes article featuredImage / socialImage URLs.
 *
 * Accepted forms:
 * - Approved same-site absolute HTTPS URLs on eirvan.com (www.eirvan.com canonicalized to eirvan.com)
 *   pointing under /images/... or /uploads/media/...
 * - Approved root-relative paths under /images/... or /uploads/media/...
 *
 * Rejected forms:
 * - javascript:, data:, vbscript:, file:, blob:, http:, protocol-relative //..., arbitrary external hosts,
 *   paths outside /images/ or /uploads/media/, traversal sequences (..), whitespace, or malformed URLs.
 */
export function validateAndNormalizeArticleImageUrl(
  rawUrl: string | undefined | null,
  options: { allowEmpty?: boolean } = {}
): ArticleImageValidationResult {
  const raw = typeof rawUrl === 'string' ? rawUrl.trim() : '';

  if (!raw) {
    if (options.allowEmpty) {
      return { valid: true, normalized: '', absoluteUrl: '' };
    }
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Image URL is required. Use https://eirvan.com/images/..., /images/..., or /uploads/media/...'
    };
  }

  if (UNSAFE_URL_CHAR_REGEX.test(raw)) {
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Image URL cannot contain spaces, backslashes, control characters, or HTML-unsafe characters.'
    };
  }

  if (raw.startsWith('//')) {
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Protocol-relative URLs (//...) are not allowed. Use https://eirvan.com/... or a root-relative path.'
    };
  }

  const schemeMatch = raw.match(SCHEME_PREFIX_REGEX);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'https') {
      return {
        valid: false,
        normalized: '',
        absoluteUrl: '',
        error: `Unsupported or insecure protocol "${scheme}:". Only https://eirvan.com/... or root-relative /images/ and /uploads/media/ paths are allowed.`
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return {
        valid: false,
        normalized: '',
        absoluteUrl: '',
        error: 'Malformed https:// image URL.'
      };
    }

    if (parsed.username || parsed.password || parsed.port) {
      return {
        valid: false,
        normalized: '',
        absoluteUrl: '',
        error: 'Image URL must not include credentials or custom ports.'
      };
    }

    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== 'eirvan.com' && hostname !== 'www.eirvan.com') {
      return {
        valid: false,
        normalized: '',
        absoluteUrl: '',
        error: `External host "${parsed.hostname}" is not allowed. Host article media on https://eirvan.com/images/... or /uploads/media/...`
      };
    }

    if (hasPathTraversalOrUnsafeEncoding(parsed.pathname)) {
      return {
        valid: false,
        normalized: '',
        absoluteUrl: '',
        error: 'Image path contains forbidden traversal or encoded path characters.'
      };
    }

    const cleanPath = collapseSlashes(parsed.pathname);
    if (!hasApprovedImagePrefix(cleanPath)) {
      return {
        valid: false,
        normalized: '',
        absoluteUrl: '',
        error: 'Same-site image URLs must point to a file under /images/ or /uploads/media/.'
      };
    }

    const canonicalUrl = `${CANONICAL_IMAGE_SITE_ORIGIN}${cleanPath}${parsed.search}`;
    return {
      valid: true,
      normalized: canonicalUrl,
      absoluteUrl: canonicalUrl
    };
  }

  if (!raw.startsWith('/')) {
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Relative image path must start with "/images/" or "/uploads/media/" (or use "https://eirvan.com/...").'
    };
  }

  const queryIdx = raw.search(/[?#]/);
  const pathPart = queryIdx >= 0 ? raw.slice(0, queryIdx) : raw;
  const suffixPart = queryIdx >= 0 ? raw.slice(queryIdx) : '';

  if (suffixPart.startsWith('#')) {
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Image path must not end with a bare URL fragment.'
    };
  }

  if (hasPathTraversalOrUnsafeEncoding(pathPart)) {
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Image path contains forbidden traversal or encoded path characters.'
    };
  }

  const cleanPath = collapseSlashes(pathPart);
  if (!hasApprovedImagePrefix(cleanPath)) {
    return {
      valid: false,
      normalized: '',
      absoluteUrl: '',
      error: 'Root-relative image path must start with "/images/" or "/uploads/media/" and point to a file.'
    };
  }

  const cleanSuffix = suffixPart.split('#')[0] || '';
  const normalized = `${cleanPath}${cleanSuffix}`;
  return {
    valid: true,
    normalized,
    absoluteUrl: `${CANONICAL_IMAGE_SITE_ORIGIN}${normalized}`
  };
}

/**
 * Converts a valid article image path or same-site URL into its canonical https://eirvan.com/... URL.
 */
export function toAbsoluteArticleImageUrl(rawUrl: string | undefined | null): string {
  const result = validateAndNormalizeArticleImageUrl(rawUrl, { allowEmpty: true });
  return result.valid ? result.absoluteUrl : '';
}

/**
 * Extracts a comparable asset identifier (e.g. "/images/articles/web-hosting-provider")
 * so format/width variants (-400/-800/-1200 .avif/.webp/.jpg) of the same first-party asset
 * are recognized as matching while distinct assets or legacy uploads are flagged.
 */
export function getArticleAssetKey(rawUrl: string | undefined | null): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return '';

  let pathOnly = '';
  if (trimmed.startsWith('/')) {
    pathOnly = collapseSlashes(trimmed.split(/[?#]/)[0] || '');
  } else {
    try {
      const parsed = new URL(trimmed);
      pathOnly = `${parsed.origin.toLowerCase().replace('://www.', '://')}${collapseSlashes(parsed.pathname)}`;
      if (/^https:\/\/eirvan\.com$/i.test(parsed.origin.replace('://www.', '://'))) {
        pathOnly = collapseSlashes(parsed.pathname);
      }
    } catch {
      return trimmed.toLowerCase();
    }
  }

  const stemMatch = pathOnly.match(RESPONSIVE_STEM_REGEX);
  if (stemMatch?.[1]) {
    return stemMatch[1].toLowerCase();
  }
  return pathOnly.toLowerCase();
}

/**
 * Evaluates whether socialImage matches featuredImage, falls back to featuredImage,
 * or appears stale / divergent after featuredImage changes.
 */
export function analyzeArticleImageSyncState(params: {
  featuredImage?: string | null;
  socialImage?: string | null;
  previousFeaturedImage?: string | null;
  previousSocialImage?: string | null;
}): ArticleImageSyncAnalysis {
  const featuredTrimmed = typeof params.featuredImage === 'string' ? params.featuredImage.trim() : '';
  const socialTrimmed = typeof params.socialImage === 'string' ? params.socialImage.trim() : '';
  const prevFeaturedTrimmed =
    typeof params.previousFeaturedImage === 'string' ? params.previousFeaturedImage.trim() : '';

  if (!socialTrimmed) {
    return {
      status: 'fallback',
      isDivergent: false,
      isStaleAfterFeaturedChange: false,
      statusLabel: 'Auto Fallback (Uses Featured Image)',
      warningMessage: null
    };
  }

  const featuredKey = getArticleAssetKey(featuredTrimmed);
  const socialKey = getArticleAssetKey(socialTrimmed);
  const prevFeaturedKey = getArticleAssetKey(prevFeaturedTrimmed);

  if (featuredKey && socialKey && featuredKey === socialKey) {
    return {
      status: 'aligned',
      isDivergent: false,
      isStaleAfterFeaturedChange: false,
      statusLabel: 'Aligned with Featured Image',
      warningMessage: null
    };
  }

  const featuredChanged =
    Boolean(prevFeaturedTrimmed) &&
    featuredKey !== prevFeaturedKey;

  if (featuredChanged) {
    return {
      status: 'divergent',
      isDivergent: true,
      isStaleAfterFeaturedChange: true,
      statusLabel: 'Stale Social Image Warning',
      warningMessage:
        'Featured Image changed while Social Image still points to a different asset. Copy Featured Absolute URL or update Social Image to avoid stale og:image, twitter:image, and JSON-LD metadata.'
    };
  }

  return {
    status: 'divergent',
    isDivergent: true,
    isStaleAfterFeaturedChange: false,
    statusLabel: 'Custom Social Override (Differs from Hero)',
    warningMessage:
      'Social Image points to a different asset than Featured Image. Confirm this override is intentional or click "Copy Featured Absolute URL" to align Open Graph, Twitter, and JSON-LD metadata.'
  };
}
