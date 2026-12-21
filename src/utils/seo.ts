import { Article, CategoryHubConfig } from '../types/blog';
import { AuthorProfile } from '../types/author';
import { DigitalProduct } from '../types/products';
import { AffiliateProduct } from '../types/affiliate';
import { AUTHORS, getAuthorByName } from '../data/authors';
import {
  CATEGORY_HUBS,
  findCategoryHubBySlugInList,
  getCategoryHubByName
} from '../data/categories';
import { getEffectiveProductPrice } from '../data/products';
import { RouteState } from './router';

export const SITE_URL = 'https://eirvan.com';
export const SITE_NAME = 'EIRVAN';
export const DEFAULT_BRAND_IMAGE = `${SITE_URL}/images/brand/eirvan-logo-360.png`;
export const DEFAULT_SOCIAL_IMAGE = `${SITE_URL}/images/editorial/about-library-1200.jpg`;

export interface ResponsiveImageSet {
  fallbackSrc: string;
  webpSrcSet?: string;
  avifSrcSet?: string;
  jpegSrcSet?: string;
  sizes?: string;
  isLocalResponsive: boolean;
}

export function toAbsoluteImageUrl(pathOrUrl?: string): string {
  if (!pathOrUrl) return DEFAULT_SOCIAL_IMAGE;
  const trimmed = pathOrUrl.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  const clean = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${SITE_URL}${clean}`;
}

export function isDeadLegacyFlatUploadPath(url?: string): boolean {
  if (!url) return false;
  return /^(?:https?:\/\/(?:www\.)?eirvan\.com)?\/uploads\/media\/[^/]+$/i.test(url.trim());
}

function extractLocalEirvanAssetPath(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    return trimmed.split(/[?#]/)[0];
  }
  try {
    const parsed = new URL(trimmed);
    if (/^(?:www\.)?eirvan\.com$/i.test(parsed.hostname)) {
      return parsed.pathname;
    }
  } catch {
    return null;
  }
  return null;
}

export const REMEDIATED_EXTERNAL_IMAGE_MAP: Record<
  string,
  { localUrl: string; fallbackAlt: string }
> = {
  ANd9GcQGYt0nlzWwf5CijP5hjPkjwiPEvpyqcZ4_bsyxnJPy0A: {
    localUrl: '/images/articles/spirituality-mindfulness-1200.webp',
    fallbackAlt:
      'Morning sunlight filtering through tall evergreen trees along a quiet misty forest trail representing reflection and mindfulness'
  }
};

export function remediateLegacyExternalImageUrl(
  url?: string,
  currentAlt?: string,
  articleTitle?: string
): { url: string; alt?: string; remediated: boolean } {
  const trimmed = String(url || '').trim();
  if (!trimmed) {
    return { url: trimmed, alt: currentAlt, remediated: false };
  }
  const tbnMatch = trimmed.match(
    /^https?:\/\/encrypted-tbn\d*\.gstatic\.com\/images\?(?:[^#]*&)?q=tbn:([^&#]+)/i
  );
  if (tbnMatch && REMEDIATED_EXTERNAL_IMAGE_MAP[tbnMatch[1]]) {
    const entry = REMEDIATED_EXTERNAL_IMAGE_MAP[tbnMatch[1]];
    const cleanAlt = String(currentAlt || '').trim();
    const cleanTitle = String(articleTitle || '').trim();
    const resolvedAlt =
      !cleanAlt || (cleanTitle && cleanAlt.toLowerCase() === cleanTitle.toLowerCase())
        ? entry.fallbackAlt
        : cleanAlt;
    return {
      url: entry.localUrl,
      alt: resolvedAlt,
      remediated: true
    };
  }
  return { url: trimmed, alt: currentAlt, remediated: false };
}

/**
 * Resolves a local responsive image asset (/images/...-<width>.(avif|webp|jpg))
 * or external image URL, returning an absolute HTTPS URL (https://eirvan.com/...)
 * to prevent relative path 404 errors on production static hosting (IONOS).
 */
export function getOptimizedImageUrl(url?: string, width = 800, _quality = 76): string {
  const remediated = remediateLegacyExternalImageUrl(url);
  const resolvedInput = remediated.remediated ? remediated.url : url;

  if (!resolvedInput || isDeadLegacyFlatUploadPath(resolvedInput)) {
    return toAbsoluteImageUrl(`/images/editorial/about-library-${width <= 700 ? 600 : 1200}.webp`);
  }

  // Handle legacy /src/assets/images/... references safely if any exist in cached localStorage
  if (resolvedInput.startsWith('/src/assets/images/')) {
    if (resolvedInput.includes('about_editorial_masthead')) return toAbsoluteImageUrl('/images/editorial/about-masthead-800.webp');
    return toAbsoluteImageUrl('/images/editorial/about-library-1200.webp');
  }

  const localPath = extractLocalEirvanAssetPath(resolvedInput);
  if (localPath) {
    const localArticleMatch = localPath.match(/^(\/images\/articles\/[^/]+)-(400|800|1200)\.(avif|webp|jpg)$/);
    if (localArticleMatch) {
      const targetW = width <= 500 ? 400 : width <= 950 ? 800 : 1200;
      return toAbsoluteImageUrl(`${localArticleMatch[1]}-${targetW}.webp`);
    }

    const localAuthorMatch = localPath.match(/^(\/images\/authors\/[^/]+)-(160|400)\.(avif|webp|jpg)$/);
    if (localAuthorMatch) {
      const targetW = width <= 200 ? 160 : 400;
      return toAbsoluteImageUrl(`${localAuthorMatch[1]}-${targetW}.webp`);
    }

    const localEditorialLibraryMatch = localPath.match(/^(\/images\/editorial\/about-library)-(600|1200)\.(avif|webp|jpg)$/);
    if (localEditorialLibraryMatch) {
      const targetW = width <= 700 ? 600 : 1200;
      return toAbsoluteImageUrl(`${localEditorialLibraryMatch[1]}-${targetW}.webp`);
    }

    const localEditorialMastheadMatch = localPath.match(/^(\/images\/editorial\/about-masthead)-(400|800)\.(avif|webp|jpg)$/);
    if (localEditorialMastheadMatch) {
      const targetW = width <= 500 ? 400 : 800;
      return toAbsoluteImageUrl(`${localEditorialMastheadMatch[1]}-${targetW}.webp`);
    }
  }

  if (resolvedInput.includes('images.unsplash.com')) {
    const baseUrl = resolvedInput.split('?')[0];
    return `${baseUrl}?auto=format&fit=crop&w=${width}&q=75&fm=webp`;
  }

  return toAbsoluteImageUrl(resolvedInput);
}

export function getResponsiveImageSet(url?: string, sizes = '(max-width: 768px) 100vw, 800px'): ResponsiveImageSet {
  const normalized = getOptimizedImageUrl(url, 1200);
  const localPath = extractLocalEirvanAssetPath(normalized);

  if (localPath) {
    const articleMatch = localPath.match(/^(\/images\/articles\/[^/]+)-(400|800|1200)\.(avif|webp|jpg)$/);
    if (articleMatch) {
      const prefix = articleMatch[1];
      return {
        isLocalResponsive: true,
        fallbackSrc: `${prefix}-800.jpg`,
        avifSrcSet: `${prefix}-400.avif 400w, ${prefix}-800.avif 800w, ${prefix}-1200.avif 1200w`,
        webpSrcSet: `${prefix}-400.webp 400w, ${prefix}-800.webp 800w, ${prefix}-1200.webp 1200w`,
        jpegSrcSet: `${prefix}-400.jpg 400w, ${prefix}-800.jpg 800w, ${prefix}-1200.jpg 1200w`,
        sizes
      };
    }

    const authorMatch = localPath.match(/^(\/images\/authors\/[^/]+)-(160|400)\.(avif|webp|jpg)$/);
    if (authorMatch) {
      const prefix = authorMatch[1];
      return {
        isLocalResponsive: true,
        fallbackSrc: `${prefix}-400.jpg`,
        avifSrcSet: `${prefix}-160.avif 160w, ${prefix}-400.avif 400w`,
        webpSrcSet: `${prefix}-160.webp 160w, ${prefix}-400.webp 400w`,
        jpegSrcSet: `${prefix}-160.jpg 160w, ${prefix}-400.jpg 400w`,
        sizes
      };
    }

    const editorialLibraryMatch = localPath.match(/^(\/images\/editorial\/about-library)-(600|1200)\.(avif|webp|jpg)$/);
    if (editorialLibraryMatch) {
      const prefix = editorialLibraryMatch[1];
      return {
        isLocalResponsive: true,
        fallbackSrc: `${prefix}-1200.jpg`,
        avifSrcSet: `${prefix}-600.avif 600w, ${prefix}-1200.avif 1200w`,
        webpSrcSet: `${prefix}-600.webp 600w, ${prefix}-1200.webp 1200w`,
        jpegSrcSet: `${prefix}-600.jpg 600w, ${prefix}-1200.jpg 1200w`,
        sizes
      };
    }

    const editorialMastheadMatch = localPath.match(/^(\/images\/editorial\/about-masthead)-(400|800)\.(avif|webp|jpg)$/);
    if (editorialMastheadMatch) {
      const prefix = editorialMastheadMatch[1];
      return {
        isLocalResponsive: true,
        fallbackSrc: `${prefix}-800.jpg`,
        avifSrcSet: `${prefix}-400.avif 400w, ${prefix}-800.avif 800w`,
        webpSrcSet: `${prefix}-400.webp 400w, ${prefix}-800.webp 800w`,
        jpegSrcSet: `${prefix}-400.jpg 400w, ${prefix}-800.jpg 800w`,
        sizes
      };
    }
  }

  return {
    isLocalResponsive: false,
    fallbackSrc: normalized,
    sizes
  };
}

export function toAbsoluteSiteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return SITE_URL;
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }
  const clean = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_URL}${clean}`;
}

export function getOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_URL}/images/brand/eirvan-logo-360.png`,
      width: 360,
      height: 180
    },
    description:
      'Independent digital publication covering Technology, Business, Lifestyle, Education, and News with cited primary sources and transparent editorial standards.',
    publishingPrinciples: `${SITE_URL}/editorial-policy`,
    correctionsPolicy: `${SITE_URL}/corrections-policy`,
    contactPoint: {
      '@type': 'ContactPoint',
      email: 'editorial@eirvan.com',
      contactType: 'editorial'
    },
    sameAs: ['https://x.com/eirvan', 'https://linkedin.com/company/eirvan']
  };
}

export function isIndexableRobotsDirective(directive?: string): boolean {
  const normalized = (directive || 'index, follow').toLowerCase();
  return !/\b(?:noindex|none)\b/.test(normalized);
}

export function isPublicPublishedArticle(article: Article, nowMs: number = Date.now()): boolean {
  if (!article || article.status !== 'published') return false;
  if (article.scheduledAt) {
    const schedMs = Date.parse(article.scheduledAt);
    if (!Number.isNaN(schedMs) && schedMs > nowMs) return false;
  }
  return true;
}

export function isPublicIndexableArticle(article: Article, nowMs: number = Date.now()): boolean {
  return isPublicPublishedArticle(article, nowMs) && isIndexableRobotsDirective(article.robotsDirective);
}

export function isPublicPublishedDigitalProduct(
  product: DigitalProduct,
  nowMs: number = Date.now()
): boolean {
  if (!product || product.status !== 'published' || !product.slug || !product.title) return false;
  if (product.publishedAt) {
    const pubMs = Date.parse(product.publishedAt);
    if (!Number.isNaN(pubMs) && pubMs > nowMs + 60000) return false;
  }
  return true;
}

export function getWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: ['EIRVAN Blogs', 'Eirvan.com'],
    url: SITE_URL,
    publisher: { '@id': `${SITE_URL}/#organization` }
  };
}

export function getBreadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: toAbsoluteSiteUrl(item.url)
    }))
  };
}

function isCollectiveEditorialAuthor(slug?: string, name?: string): boolean {
  const normalizedSlug = (slug || '').trim().toLowerCase();
  const normalizedName = (name || '').trim().toLowerCase();
  return (
    normalizedSlug === 'editorial-desk' ||
    normalizedName === 'eirvan editorial desk' ||
    normalizedName === 'editorial desk'
  );
}

export function getAuthorPersonSchema(author: AuthorProfile) {
  if (isCollectiveEditorialAuthor(author.slug, author.name)) {
    return {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${SITE_URL}/author/${author.slug}#organization`,
      name: author.name,
      description: author.shortBio,
      url: `${SITE_URL}/author/${author.slug}`,
      logo: toAbsoluteSiteUrl(author.avatar),
      parentOrganization: { '@id': `${SITE_URL}/#organization` },
      sameAs: Object.values(author.socialLinks || {}).filter(Boolean)
    };
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    '@id': `${SITE_URL}/author/${author.slug}#person`,
    name: author.name,
    jobTitle: author.role,
    description: author.shortBio,
    url: `${SITE_URL}/author/${author.slug}`,
    image: toAbsoluteSiteUrl(author.avatar),
    worksFor: { '@id': `${SITE_URL}/#organization` },
    knowsAbout: author.expertise,
    sameAs: Object.values(author.socialLinks || {}).filter(Boolean)
  };
}

export function generateArticleSchema(article: Article) {
  const categoryHub = getCategoryHubByName(article.category);
  const authorProfile = getAuthorByName(article.author?.name || '');
  const isCollectiveAuthor = isCollectiveEditorialAuthor(authorProfile.slug, authorProfile.name);
  const canonical = toAbsoluteSiteUrl(article.canonicalUrl || `/articles/${article.slug}`);
  const schemaType =
    article.articleType ||
    (categoryHub.slug === 'news' ? 'NewsArticle' : categoryHub.slug === 'education' ? 'BlogPosting' : 'Article');
  const safeSocialImage =
    article.socialImage && !isDeadLegacyFlatUploadPath(article.socialImage)
      ? article.socialImage
      : undefined;
  const heroImage = toAbsoluteSiteUrl(safeSocialImage || getOptimizedImageUrl(article.featuredImage, 1200));
  const plainText = (article.contentHtml || '').replace(/<[^>]*>/g, ' ').trim();
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;

  const authorSchema = isCollectiveAuthor
    ? {
        '@type': 'Organization',
        name: authorProfile.name,
        url: `${SITE_URL}/author/${authorProfile.slug}`
      }
    : {
        '@type': 'Person',
        name: authorProfile.name,
        jobTitle: article.author?.role || authorProfile.role,
        url: `${SITE_URL}/author/${authorProfile.slug}`
      };

  const articleNode: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonical
    },
    headline: article.title,
    description: article.metaDescription || article.summary,
    image: [heroImage],
    datePublished: article.publishedAt,
    dateModified: article.updatedAt || article.publishedAt,
    articleSection: categoryHub.name,
    wordCount,
    inLanguage: 'en-US',
    author: authorSchema,
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/images/brand/eirvan-logo-360.png`
      }
    },
    keywords: (article.tags || []).join(', ')
  };

  if (article.sources && article.sources.length > 0) {
    articleNode.citation = article.sources.map(s => s.url).filter(Boolean);
  }

  const schemas: unknown[] = [
    articleNode,
    getBreadcrumbSchema([
      { name: 'Home', url: SITE_URL },
      { name: categoryHub.name, url: `${SITE_URL}/category/${categoryHub.slug}` },
      { name: article.title, url: canonical }
    ])
  ];

  return schemas;
}

export interface HeadMetadataPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'article' | 'profile' | 'product';
  ogImage: string;
  prevUrl?: string;
  nextUrl?: string;
  schemas: unknown[];
}

export function buildRouteHeadMetadata(
  route: RouteState,
  options: {
    article?: Article | null;
    author?: AuthorProfile | null;
    product?: DigitalProduct | null;
    affiliateProduct?: AffiliateProduct | null;
    categories?: CategoryHubConfig[];
    totalPages?: number;
    homeArticleCount?: number;
    categoryArticleCount?: number;
    authorArticleCount?: number;
    toolCount?: number;
    storeItemCount?: number;
    productCount?: number;
  } = {}
): HeadMetadataPayload {
  const { article, author, product, affiliateProduct, totalPages = 1 } = options;

  if (route.routeType === 'article' && article) {
    const slug = (article.slug || '').trim();
    const canonical = toAbsoluteSiteUrl(
      article.canonicalUrl && article.canonicalUrl.includes('/articles/')
        ? article.canonicalUrl
        : `/articles/${slug}`
    );
    const safeSocialImage =
      article.socialImage && !isDeadLegacyFlatUploadPath(article.socialImage)
        ? article.socialImage
        : undefined;
    const ogImage = toAbsoluteSiteUrl(safeSocialImage || getOptimizedImageUrl(article.featuredImage, 1200));
    const isPublished = isPublicPublishedArticle(article);
    const robots = !isPublished
      ? 'noindex, nofollow'
      : !isIndexableRobotsDirective(article.robotsDirective)
        ? 'noindex, follow'
        : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

    return {
      title: `${article.metaTitle || article.title} | ${SITE_NAME}`,
      description: article.metaDescription || article.summary,
      canonicalUrl: canonical,
      robots,
      ogType: 'article',
      ogImage,
      schemas: generateArticleSchema(article)
    };
  }

  if (route.routeType === 'category' && route.param) {
    const hubs = options.categories && options.categories.length > 0 ? options.categories : CATEGORY_HUBS;
    const hub = findCategoryHubBySlugInList(route.param, hubs);
    const page = route.page || 1;
    const categoryCount = options.categoryArticleCount ?? 0;
    const outOfRange =
      !hub ||
      page < 1 ||
      (categoryCount === 0 && page > 1) ||
      (categoryCount > 0 && page > totalPages);

    if (outOfRange || !hub) {
      return {
        title: `Page Not Found (404) | ${SITE_NAME}`,
        description:
          'The requested category page could not be found on EIRVAN. Return to the homepage or browse active editorial desks.',
        canonicalUrl: `${SITE_URL}/404.html`,
        robots: 'noindex, nofollow',
        ogType: 'website',
        ogImage: DEFAULT_SOCIAL_IMAGE,
        schemas: []
      };
    }

    const base = `${SITE_URL}/category/${hub.slug}`;
    const canonical = page > 1 ? `${base}/page/${page}` : base;
    const title = page > 1 ? `${hub.metaTitle} (Page ${page}) | ${SITE_NAME}` : `${hub.metaTitle} | ${SITE_NAME}`;
    const isEmptyCategory = categoryCount === 0;

    return {
      title,
      description: hub.metaDescription,
      canonicalUrl: canonical,
      robots: isEmptyCategory ? 'noindex, follow' : 'index, follow, max-snippet:-1, max-image-preview:large',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      prevUrl: !isEmptyCategory && page > 1 ? (page === 2 ? base : `${base}/page/${page - 1}`) : undefined,
      nextUrl: !isEmptyCategory && page < totalPages ? `${base}/page/${page + 1}` : undefined,
      schemas: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `${hub.name} — ${SITE_NAME}`,
          description: hub.metaDescription,
          url: canonical,
          isPartOf: { '@id': `${SITE_URL}/#website` }
        },
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: hub.name, url: canonical }
        ])
      ]
    };
  }

  if (route.routeType === 'author') {
    const targetAuthor = author || AUTHORS[0];
    const canonical = `${SITE_URL}/author/${targetAuthor.slug}`;
    const isEmptyAuthor = (options.authorArticleCount ?? 0) === 0;
    return {
      title: `${targetAuthor.name} — ${targetAuthor.department} | ${SITE_NAME}`,
      description: `${targetAuthor.name}: ${targetAuthor.role}. ${targetAuthor.shortBio}`,
      canonicalUrl: canonical,
      robots: isEmptyAuthor ? 'noindex, follow' : 'index, follow, max-snippet:-1, max-image-preview:large',
      ogType: 'profile',
      ogImage: toAbsoluteSiteUrl(targetAuthor.avatar),
      schemas: [
        getAuthorPersonSchema(targetAuthor),
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: targetAuthor.name, url: canonical }
        ])
      ]
    };
  }

  if (route.routeType === 'tools') {
    const canonical = `${SITE_URL}/tools`;
    const isEmptyTools = (options.toolCount ?? 0) === 0;
    const description =
      'Interactive calculators, estimators, and practical analytical tools embedded across published EIRVAN research articles.';
    return {
      title: `Interactive Tools & Calculators | ${SITE_NAME}`,
      description,
      canonicalUrl: canonical,
      robots: isEmptyTools
        ? 'noindex, follow'
        : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `Interactive Tools & Calculators — ${SITE_NAME}`,
          description,
          url: canonical,
          isPartOf: { '@id': `${SITE_URL}/#website` }
        },
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Tools', url: canonical }
        ])
      ]
    };
  }

  if (route.routeType === 'about') {
    return {
      title: `About ${SITE_NAME} — Editorial Mission, Masthead & Standards`,
      description:
        'Learn about EIRVAN’s editorial methodology, category desks across Technology, Business, Lifestyle, Education, and News, and our masthead contributors.',
      canonicalUrl: `${SITE_URL}/about`,
      robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      ogType: 'website',
      ogImage: `${SITE_URL}/images/editorial/about-library-1200.jpg`,
      schemas: [
        getOrganizationSchema(),
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'About', url: `${SITE_URL}/about` }
        ])
      ]
    };
  }

  if (route.routeType === 'advertise') {
    return {
      title: `Sponsorships & Commercial Partnerships | ${SITE_NAME}`,
      description:
        'Partner with EIRVAN through transparently labelled sponsored articles, contextual brand placements, and Store promotions with strict editorial independence.',
      canonicalUrl: `${SITE_URL}/advertise`,
      robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        getOrganizationSchema(),
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Advertise & Sponsor', url: `${SITE_URL}/advertise` }
        ])
      ]
    };
  }

  if (route.routeType === 'editorial-policy') {
    return {
      title: `Editorial Policy & Verification Standards | ${SITE_NAME}`,
      description:
        'How EIRVAN sources primary research, separates reporting from commentary, discloses AI-assisted workflow aids, and conducts peer-level technical review.',
      canonicalUrl: `${SITE_URL}/editorial-policy`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        getOrganizationSchema(),
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Editorial Policy', url: `${SITE_URL}/editorial-policy` }
        ])
      ]
    };
  }

  if (route.routeType === 'corrections-policy') {
    return {
      title: `Corrections & Versioning Policy | ${SITE_NAME}`,
      description:
        'EIRVAN’s public corrections standards, timestamped article revision logs, and how to submit factual errata notices.',
      canonicalUrl: `${SITE_URL}/corrections-policy`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        getOrganizationSchema(),
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Corrections Policy', url: `${SITE_URL}/corrections-policy` }
        ])
      ]
    };
  }

  if (route.routeType === 'contact') {
    return {
      title: `Contact the Editorial & Syndication Desk | ${SITE_NAME}`,
      description:
        'Contact EIRVAN for editorial pitches, factual corrections, press inquiries, privacy requests, or advertising disclosures.',
      canonicalUrl: `${SITE_URL}/contact`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        getOrganizationSchema(),
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Contact', url: `${SITE_URL}/contact` }
        ])
      ]
    };
  }

  if (route.routeType === 'terms') {
    return {
      title: `Terms of Service | ${SITE_NAME}`,
      description: 'Terms of Service, fair-use citation permissions, and financial/medical disclaimers for EIRVAN.',
      canonicalUrl: `${SITE_URL}/terms`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Terms of Service', url: `${SITE_URL}/terms` }
        ])
      ]
    };
  }

  if (route.routeType === 'privacy') {
    return {
      title: `Privacy Policy | ${SITE_NAME}`,
      description: 'How EIRVAN handles reader privacy, browser storage, optional analytics, and GDPR/CCPA rights.',
      canonicalUrl: `${SITE_URL}/privacy`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Privacy Policy', url: `${SITE_URL}/privacy` }
        ])
      ]
    };
  }

  // Utility, private, checkout, search, admin, and 404 routes: strictly noindex
  const noindexRoutes = new Set([
    'admin',
    'bookmarks',
    'account',
    'search',
    'not-found',
    'checkout-cart',
    'checkout-details',
    'checkout-payment',
    'checkout-confirmation'
  ]);

  if (noindexRoutes.has(route.routeType)) {
    const titleMap: Record<string, string> = {
      admin: `Publisher Studio CMS | ${SITE_NAME}`,
      bookmarks: `Saved Reading List | ${SITE_NAME}`,
      account: `Reader Account | ${SITE_NAME}`,
      search: `Search Articles | ${SITE_NAME}`,
      'not-found': `Page Not Found (404) | ${SITE_NAME}`,
      'checkout-cart': `Checkout Cart | ${SITE_NAME}`,
      'checkout-details': `Checkout Billing Details | ${SITE_NAME}`,
      'checkout-payment': `Checkout Payment | ${SITE_NAME}`,
      'checkout-confirmation': `Order Confirmation | ${SITE_NAME}`
    };

    const descMap: Record<string, string> = {
      account: 'Manage your EIRVAN reader profile, saved reading lists, reading history, and newsletter preferences.',
      'not-found':
        'The requested page could not be found on EIRVAN. Return to the homepage or browse Technology, Business, Lifestyle, Education, and News dispatches.'
    };

    return {
      title: titleMap[route.routeType] || `${SITE_NAME}`,
      description: descMap[route.routeType] || 'EIRVAN utility and administrative view.',
      canonicalUrl: `${SITE_URL}${route.pathname === '/not-found' ? '/404.html' : route.pathname}`,
      robots: route.routeType === 'account' ? 'noindex, nofollow' : 'noindex, follow',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: []
    };
  }

  if (route.routeType === 'products') {
    const canonical = `${SITE_URL}/store`;
    const storeCount = options.storeItemCount ?? options.productCount ?? 0;
    const isEmptyStore = storeCount === 0;
    const description =
      'Browse downloadable ebooks, PDF guides, spreadsheets, templates, worksheets, checklists, and research resource packs published by EIRVAN.';
    return {
      title: `Digital Store — Guides, Templates & Toolkits | ${SITE_NAME}`,
      description,
      canonicalUrl: canonical,
      robots: isEmptyStore ? 'noindex, follow' : 'index, follow, max-snippet:-1, max-image-preview:large',
      ogType: 'website',
      ogImage: DEFAULT_SOCIAL_IMAGE,
      schemas: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `EIRVAN Digital Store`,
          description,
          url: canonical,
          isPartOf: { '@id': `${SITE_URL}/#website` }
        },
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Digital Store', url: canonical }
        ])
      ]
    };
  }

  if (route.routeType === 'affiliate-product') {
    if (!affiliateProduct || affiliateProduct.status !== 'published') {
      return {
        title: `Recommended Product Unavailable | ${SITE_NAME}`,
        description: 'This recommended product listing is currently unavailable.',
        canonicalUrl: `${SITE_URL}${route.pathname}`,
        robots: 'noindex, follow',
        ogType: 'website',
        ogImage: DEFAULT_SOCIAL_IMAGE,
        schemas: []
      };
    }

    const canonical = `${SITE_URL}/store/affiliate/${affiliateProduct.slug}`;
    const title = `${affiliateProduct.title} | ${SITE_NAME} Store`;
    const description =
      affiliateProduct.shortDescription ||
      `Explore specifications and verified merchant offers for ${affiliateProduct.title}.`;
    const ogImage = affiliateProduct.mainImageUrl
      ? toAbsoluteSiteUrl(affiliateProduct.mainImageUrl)
      : DEFAULT_SOCIAL_IMAGE;

    return {
      title,
      description,
      canonicalUrl: canonical,
      robots: affiliateProduct.showInStore ? 'index, follow, max-snippet:-1, max-image-preview:large' : 'noindex, follow',
      ogType: 'product',
      ogImage,
      schemas: [
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Store', url: `${SITE_URL}/store` },
          { name: affiliateProduct.title, url: canonical }
        ])
      ]
    };
  }

  if (route.routeType === 'product') {
    if (!product || !isPublicPublishedDigitalProduct(product)) {
      return {
        title: `Digital Product Unavailable | ${SITE_NAME}`,
        description: 'This digital resource is currently unavailable or in draft.',
        canonicalUrl: `${SITE_URL}${route.pathname}`,
        robots: 'noindex, follow',
        ogType: 'website',
        ogImage: DEFAULT_SOCIAL_IMAGE,
        schemas: []
      };
    }

    const canonical = `${SITE_URL}/store/${product.slug}`;
    const title = `${product.metaTitle || product.title} | ${SITE_NAME}`;
    const description = product.metaDescription || product.shortDescription;
    const ogImage = toAbsoluteSiteUrl(product.coverImage || DEFAULT_SOCIAL_IMAGE);
    const effectivePrice = getEffectiveProductPrice(product);
    const isFreeProduct = product.accessType === 'free' || effectivePrice === 0;

    return {
      title,
      description,
      canonicalUrl: canonical,
      robots: 'index, follow, max-snippet:-1, max-image-preview:large',
      ogType: 'product',
      ogImage,
      schemas: [
        {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.title,
          description,
          image: [ogImage],
          category: product.category,
          url: canonical,
          ...(isFreeProduct ? { isAccessibleForFree: true } : {}),
          brand: {
            '@type': 'Brand',
            name: SITE_NAME
          },
          offers: {
            '@type': 'Offer',
            url: canonical,
            priceCurrency: product.currency,
            price: effectivePrice.toFixed(2),
            availability: 'https://schema.org/InStock',
            seller: { '@id': `${SITE_URL}/#organization` }
          }
        },
        getBreadcrumbSchema([
          { name: 'Home', url: SITE_URL },
          { name: 'Digital Store', url: `${SITE_URL}/store` },
          { name: product.title, url: canonical }
        ])
      ]
    };
  }

  // Homepage (/ or /page/:n)
  const homePage = route.page || 1;
  const canonical = homePage > 1 ? `${SITE_URL}/page/${homePage}` : SITE_URL;
  const isEmptyHome = (options.homeArticleCount ?? 0) === 0;
  return {
    title:
      homePage > 1
        ? `${SITE_NAME} — Archive Page ${homePage} | Explore, Learn & Stay Informed`
        : `${SITE_NAME} — Explore, Learn & Stay Informed`,
    description:
      'Independent editorial publication covering Technology, Business, Lifestyle, Education, and News with verified primary sources and fast, distraction-free reading.',
    canonicalUrl: canonical,
    robots: 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
    ogType: 'website',
    ogImage: DEFAULT_SOCIAL_IMAGE,
    prevUrl: !isEmptyHome && homePage > 1 ? (homePage === 2 ? SITE_URL : `${SITE_URL}/page/${homePage - 1}`) : undefined,
    nextUrl: !isEmptyHome && homePage < totalPages ? `${SITE_URL}/page/${homePage + 1}` : undefined,
    schemas: [getOrganizationSchema(), getWebSiteSchema()]
  };
}

/**
 * Updates DOM <head> metadata on client-side navigation.
 */
export function updateRouteSEO(
  route: RouteState,
  options: {
    article?: Article | null;
    author?: AuthorProfile | null;
    product?: DigitalProduct | null;
    affiliateProduct?: AffiliateProduct | null;
    categories?: CategoryHubConfig[];
    totalPages?: number;
    homeArticleCount?: number;
    categoryArticleCount?: number;
    authorArticleCount?: number;
    toolCount?: number;
    storeItemCount?: number;
    productCount?: number;
  } = {}
) {
  if (typeof document === 'undefined') return;
  const meta = buildRouteHeadMetadata(route, options);

  document.title = meta.title;

  const setMetaTag = (selector: string, attrName: string, attrVal: string, content: string) => {
    let el = document.querySelector(selector);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  setMetaTag('meta[name="description"]', 'name', 'description', meta.description);
  setMetaTag('meta[name="robots"]', 'name', 'robots', meta.robots);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', meta.description);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', meta.canonicalUrl);
  setMetaTag('meta[property="og:type"]', 'property', 'og:type', meta.ogType);
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', meta.ogImage);
  setMetaTag('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', meta.ogImage);

  const setLinkTag = (rel: string, href?: string) => {
    let el = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
    if (!href) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('link');
      el.setAttribute('rel', rel);
      document.head.appendChild(el);
    }
    el.setAttribute('href', href);
  };

  setLinkTag('canonical', meta.canonicalUrl);
  setLinkTag('prev', meta.prevUrl);
  setLinkTag('next', meta.nextUrl);

  injectJSONLDSchema(meta.schemas);
}

/**
 * Legacy helper kept for backward compatibility with direct article callers
 */
export function updateHeadSEO(article: Article | null) {
  if (article) {
    updateRouteSEO(
      {
        path: `/articles/${article.slug}`,
        pathname: `/articles/${article.slug}`,
        search: '',
        queryParams: {},
        routeType: 'article',
        param: article.slug
      },
      { article }
    );
  } else {
    updateRouteSEO({
      path: '/',
      pathname: '/',
      search: '',
      queryParams: {},
      routeType: 'home',
      page: 1
    });
  }
}

export function injectJSONLDSchema(schemaObj: unknown) {
  if (typeof document === 'undefined') return;
  const scriptId = 'dynamic-article-schema';
  let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!scriptEl) {
    scriptEl = document.createElement('script');
    scriptEl.id = scriptId;
    scriptEl.type = 'application/ld+json';
    document.head.appendChild(scriptEl);
  }
  scriptEl.textContent = JSON.stringify(schemaObj, null, 2);
}
