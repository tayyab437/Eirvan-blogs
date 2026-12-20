import { Article, CategoryHubConfig } from '../types/blog';
import { DigitalProduct } from '../types/products';
import { AUTHORS, getAuthorByName } from '../data/authors';
import { CATEGORY_HUBS, findCategoryHubForArticle } from '../data/categories';
import { getArticlePath } from './router';
import {
  SITE_URL,
  getOptimizedImageUrl,
  isPublicIndexableArticle,
  isPublicPublishedDigitalProduct,
  toAbsoluteSiteUrl
} from './seo';
import { extractPublicToolsDirectoryEntries } from './interactiveTools';

function escapeXml(unsafe: string): string {
  if (!unsafe) return '';
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(value?: string): string {
  if (!value) return new Date().toISOString().split('T')[0];
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString().split('T')[0] : d.toISOString();
}

export interface SitemapOptions {
  siteUrl?: string;
  pageSize?: number;
  products?: DigitalProduct[];
  categories?: CategoryHubConfig[];
  storeAffiliateCount?: number;
}

/**
 * Generates a clean XML Sitemap including:
 * - Homepage & paginated archive pages (/page/N)
 * - Category hubs (/category/:slug) & paginated category pages
 * - Published, indexable articles (/articles/:slug) with image sitemap entries
 * - Author profile pages (/author/:slug)
 * - Public editorial trust & policy pages (/about, /editorial-policy, /corrections-policy, /contact, /terms, /privacy)
 *
 * Strictly excludes drafts, in_review, approved, scheduled, archived, noindex articles,
 * as well as /admin, /bookmarks, /search, and /checkout routes.
 */
export function generateSitemapXml(articles: Article[], options: SitemapOptions = {}): string {
  const siteUrl = (options.siteUrl || SITE_URL).replace(/\/+$/, '');
  const pageSize = options.pageSize || 6;

  const indexableArticles = articles
    .filter(a => isPublicIndexableArticle(a))
    .sort((a, b) => new Date(b.publishedAt || b.updatedAt).getTime() - new Date(a.publishedAt || a.updatedAt).getTime());

  const latestUpdate = indexableArticles[0]
    ? toIsoDate(indexableArticles[0].updatedAt || indexableArticles[0].publishedAt)
    : new Date().toISOString();

  const urls: string[] = [];

  // 1. Homepage & paginated home archive (excluded while 0 published articles exist)
  if (indexableArticles.length > 0) {
    urls.push(`  <url>
    <loc>${siteUrl}/</loc>
    <lastmod>${latestUpdate}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>`);

    const totalHomePages = Math.max(1, Math.ceil(indexableArticles.length / pageSize));
    for (let p = 2; p <= totalHomePages; p++) {
      urls.push(`  <url>
    <loc>${siteUrl}/page/${p}</loc>
    <lastmod>${latestUpdate}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.6</priority>
  </url>`);
    }
  }

  // 2. Category Hubs + paginated category pages (only include populated hubs)
  const categoryHubs = options.categories && options.categories.length > 0 ? options.categories : CATEGORY_HUBS;
  for (const hub of categoryHubs) {
    const catArticles = indexableArticles.filter(
      a => findCategoryHubForArticle(a.category, categoryHubs)?.slug === hub.slug
    );
    if (catArticles.length === 0) continue;

    const catLastMod = toIsoDate(catArticles[0].updatedAt || catArticles[0].publishedAt);

    urls.push(`  <url>
    <loc>${siteUrl}/category/${hub.slug}</loc>
    <lastmod>${catLastMod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.85</priority>
  </url>`);

    const totalCatPages = Math.max(1, Math.ceil(catArticles.length / pageSize));
    for (let p = 2; p <= totalCatPages; p++) {
      urls.push(`  <url>
    <loc>${siteUrl}/category/${hub.slug}/page/${p}</loc>
    <lastmod>${catLastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>`);
    }
  }

  // 3. Published Indexable Articles (with image metadata)
  for (const article of indexableArticles) {
    const loc = toAbsoluteSiteUrl(article.canonicalUrl || getArticlePath(article.slug));
    const lastmod = toIsoDate(article.updatedAt || article.publishedAt);
    const imgUrl = toAbsoluteSiteUrl(getOptimizedImageUrl(article.featuredImage, 1200));

    urls.push(`  <url>
    <loc>${escapeXml(loc)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
    <image:image>
      <image:loc>${escapeXml(imgUrl)}</image:loc>
      <image:title>${escapeXml(article.title)}</image:title>
      <image:caption>${escapeXml(article.imageAlt || article.title)}</image:caption>
    </image:image>
  </url>`);
  }

  // 4. Author Profile Pages (only include authors with at least 1 published dispatch)
  for (const author of AUTHORS) {
    const authored = indexableArticles.filter(
      a => a.author?.slug === author.slug || getAuthorByName(a.author?.name || '').slug === author.slug
    );
    if (authored.length === 0) continue;

    urls.push(`  <url>
    <loc>${siteUrl}/author/${author.slug}</loc>
    <lastmod>${toIsoDate(authored[0].updatedAt || authored[0].publishedAt)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>`);
  }

  // 5. Published Digital Store Products (/store/:slug)
  const publishedProducts = (options.products || [])
    .filter(p => isPublicPublishedDigitalProduct(p))
    .sort(
      (a, b) =>
        new Date(b.publishedAt || b.updatedAt).getTime() -
        new Date(a.publishedAt || a.updatedAt).getTime()
    );

  for (const product of publishedProducts) {
    const prodLoc = `${siteUrl}/store/${encodeURIComponent(product.slug)}`;
    const prodLastMod = toIsoDate(product.updatedAt || product.publishedAt);
    const coverImgTag = product.coverImage
      ? `\n    <image:image>\n      <image:loc>${escapeXml(toAbsoluteSiteUrl(product.coverImage))}</image:loc>\n      <image:title>${escapeXml(product.title)}</image:title>\n    </image:image>`
      : '';
    urls.push(`  <url>
    <loc>${escapeXml(prodLoc)}</loc>
    <lastmod>${prodLastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>${coverImgTag}
  </url>`);
  }

  // 6. Institutional Trust, Tools, Storefront & Legal Pages
  const publishedToolsCount = extractPublicToolsDirectoryEntries(indexableArticles).length;
  const storeItemCount = publishedProducts.length + (options.storeAffiliateCount ?? 0);

  const staticPages = [
    ...(publishedToolsCount > 0 ? [{ path: '/tools', priority: '0.8', changefreq: 'weekly' }] : []),
    ...(storeItemCount > 0 ? [{ path: '/store', priority: '0.8', changefreq: 'weekly' }] : []),
    { path: '/about', priority: '0.7', changefreq: 'monthly' },
    { path: '/editorial-policy', priority: '0.6', changefreq: 'monthly' },
    { path: '/corrections-policy', priority: '0.6', changefreq: 'monthly' },
    { path: '/contact', priority: '0.6', changefreq: 'monthly' },
    { path: '/advertise', priority: '0.6', changefreq: 'monthly' },
    { path: '/privacy', priority: '0.4', changefreq: 'yearly' },
    { path: '/terms', priority: '0.4', changefreq: 'yearly' }
  ];

  for (const page of staticPages) {
    urls.push(`  <url>
    <loc>${siteUrl}${page.path}</loc>
    <lastmod>${latestUpdate}</lastmod>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>
`;
}
