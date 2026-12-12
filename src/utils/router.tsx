import React, { useEffect, useState, useCallback } from 'react';
import { CATEGORY_HUBS, getCategoryHubBySlug, getCategoryHubByName, LEGACY_CATEGORY_ALIASES } from '../data/categories';

export interface RouteState {
  path: string;
  pathname: string;
  search: string;
  queryParams: Record<string, string>;
  visitSeq?: number;
  routeType:
    | 'home'
    | 'category'
    | 'article'
    | 'products'
    | 'product'
    | 'affiliate-product'
    | 'checkout-cart'
    | 'checkout-details'
    | 'checkout-payment'
    | 'checkout-confirmation'
    | 'bookmarks'
    | 'account'
    | 'tools'
    | 'about'
    | 'advertise'
    | 'editorial-policy'
    | 'corrections-policy'
    | 'contact'
    | 'terms'
    | 'privacy'
    | 'admin'
    | 'author'
    | 'search'
    | 'not-found';
  param?: string;
  page?: number;
}

export const CATEGORY_MAP: Record<string, string> = {
  ...LEGACY_CATEGORY_ALIASES
};

export const REVERSE_CATEGORY_MAP: Record<string, string> = {
  'Technology': 'technology',
  'Technology & AI': 'technology',
  'Business': 'business',
  'Global Markets & Finance': 'business',
  'Lifestyle': 'lifestyle',
  'Biotech & Longevity': 'lifestyle',
  'Education': 'education',
  'Productivity & Mindset': 'education',
  'Future of Work': 'education',
  'News': 'news'
};

export function getArticlePath(slug: string): string {
  const clean = (slug || '').replace(/^\/+/, '').replace(/^articles?\//, '');
  return `/articles/${clean}`;
}

export function getCategoryPath(category: string, page = 1): string {
  if (!category || category.toLowerCase() === 'all') {
    return page > 1 ? `/page/${page}` : '/';
  }
  const slug = categoryToSlug(category);
  return page > 1 ? `/category/${slug}/page/${page}` : `/category/${slug}`;
}

export function categoryToSlug(category: string): string {
  if (!category || category.toLowerCase() === 'all') return 'all';
  const clean = category.trim().toLowerCase();
  const active = CATEGORY_HUBS.find(
    c => c.name.toLowerCase() === clean || c.slug.toLowerCase() === clean
  );
  if (active) return active.slug;
  if (REVERSE_CATEGORY_MAP[category]) return REVERSE_CATEGORY_MAP[category];
  return getCategoryHubByName(category).slug;
}

export function slugToCategory(slug: string): string {
  if (!slug || slug.toLowerCase() === 'all') return 'all';
  const hub = getCategoryHubBySlug(slug);
  return hub ? hub.name : 'all';
}

let currentVisitSeq = 1;
let popstateSeqListenerAttached = false;

function ensurePopstateSeqListener() {
  if (typeof window !== 'undefined' && !popstateSeqListenerAttached) {
    popstateSeqListenerAttached = true;
    window.addEventListener('popstate', () => {
      currentVisitSeq += 1;
    });
  }
}

ensurePopstateSeqListener();

export function parseRoute(
  pathname: string,
  search: string = typeof window !== 'undefined' ? window.location.search : '',
  visitSeq: number = currentVisitSeq
): RouteState {
  const normalizedPath =
    pathname
      .replace(/\/index\.html$/i, '')
      .replace(/\/+$/, '') || '/';
  const searchParams = new URLSearchParams(search);
  const queryParams: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    queryParams[key] = value;
  });

  if (normalizedPath === '/') {
    const queryPage = Math.max(1, parseInt(queryParams.page || '1', 10) || 1);
    return { path: '/', pathname: '/', search, queryParams, visitSeq, routeType: 'home', page: queryPage };
  }

  const homePageMatch = normalizedPath.match(/^\/page\/(\d+)$/);
  if (homePageMatch) {
    const pageNum = Math.max(1, parseInt(homePageMatch[1], 10) || 1);
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'home', page: pageNum };
  }

  if (normalizedPath === '/bookmarks') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'bookmarks' };
  }

  if (normalizedPath === '/account' || normalizedPath.startsWith('/account/')) {
    return { path: '/account', pathname: '/account', search, queryParams, visitSeq, routeType: 'account' };
  }

  if (normalizedPath === '/tools') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'tools' };
  }

  if (normalizedPath === '/about') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'about' };
  }

  if (
    normalizedPath === '/advertise' ||
    normalizedPath === '/sponsor' ||
    normalizedPath === '/sponsorships'
  ) {
    return { path: '/advertise', pathname: '/advertise', search, queryParams, visitSeq, routeType: 'advertise' };
  }

  if (normalizedPath === '/editorial-policy') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'editorial-policy' };
  }

  if (normalizedPath === '/corrections-policy') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'corrections-policy' };
  }

  if (normalizedPath === '/contact') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'contact' };
  }

  if (normalizedPath === '/terms') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'terms' };
  }

  if (normalizedPath === '/privacy') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'privacy' };
  }

  if (normalizedPath === '/admin') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'admin' };
  }

  if (normalizedPath === '/search') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'search' };
  }

  if (normalizedPath === '/store' || normalizedPath === '/products') {
    return { path: '/store', pathname: '/store', search, queryParams, visitSeq, routeType: 'products' };
  }

  if (normalizedPath === '/checkout' || normalizedPath === '/checkout/cart') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'checkout-cart' };
  }

  if (normalizedPath === '/checkout/details' || normalizedPath === '/checkout/information') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'checkout-details' };
  }

  if (normalizedPath === '/checkout/payment') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'checkout-payment' };
  }

  if (normalizedPath === '/checkout/confirmation' || normalizedPath === '/checkout/success') {
    return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'checkout-confirmation' };
  }

  const affiliateProductMatch = normalizedPath.match(/^\/store\/affiliate\/([^/]+)$/);
  if (affiliateProductMatch) {
    return {
      path: `/store/affiliate/${affiliateProductMatch[1]}`,
      pathname: `/store/affiliate/${affiliateProductMatch[1]}`,
      search,
      queryParams,
      visitSeq,
      routeType: 'affiliate-product',
      param: affiliateProductMatch[1]
    };
  }

  const productMatch = normalizedPath.match(/^\/(?:store|product)\/([^/]+)$/);
  if (productMatch) {
    const canonicalProductPath = `/store/${productMatch[1]}`;
    return {
      path: canonicalProductPath,
      pathname: canonicalProductPath,
      search,
      queryParams,
      visitSeq,
      routeType: 'product',
      param: productMatch[1]
    };
  }

  const articleMatch = normalizedPath.match(/^\/(?:articles?|briefing|post)\/([^/]+)$/);
  if (articleMatch) {
    return {
      path: normalizedPath,
      pathname: normalizedPath,
      search,
      queryParams,
      visitSeq,
      routeType: 'article',
      param: articleMatch[1]
    };
  }

  const authorMatch = normalizedPath.match(/^\/author\/([^/]+)$/);
  if (authorMatch) {
    return {
      path: normalizedPath,
      pathname: normalizedPath,
      search,
      queryParams,
      visitSeq,
      routeType: 'author',
      param: authorMatch[1]
    };
  }

  const categoryPageMatch = normalizedPath.match(/^\/category\/([^/]+)\/page\/(\d+)$/);
  if (categoryPageMatch) {
    const hub = getCategoryHubBySlug(categoryPageMatch[1]);
    if (!hub) {
      return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'not-found' };
    }
    return {
      path: normalizedPath,
      pathname: normalizedPath,
      search,
      queryParams,
      visitSeq,
      routeType: 'category',
      param: hub.slug,
      page: Math.max(1, parseInt(categoryPageMatch[2], 10) || 1)
    };
  }

  const categoryMatch = normalizedPath.match(/^\/category\/([^/]+)$/);
  if (categoryMatch) {
    const hub = getCategoryHubBySlug(categoryMatch[1]);
    if (!hub) {
      return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'not-found' };
    }
    const queryPage = Math.max(1, parseInt(queryParams.page || '1', 10) || 1);
    return {
      path: normalizedPath,
      pathname: normalizedPath,
      search,
      queryParams,
      visitSeq,
      routeType: 'category',
      param: hub.slug,
      page: queryPage
    };
  }

  return { path: normalizedPath, pathname: normalizedPath, search, queryParams, visitSeq, routeType: 'not-found' };
}

export function navigate(url: string, options: { replace?: boolean; scroll?: boolean } = {}) {
  const { replace = false, scroll = true } = options;
  const currentUrl = `${window.location.pathname.replace(/\/+$/, '') || '/'}${window.location.search}`;
  const targetParsed = new URL(url, window.location.origin);
  const targetNormalized = `${targetParsed.pathname.replace(/\/+$/, '') || '/'}${targetParsed.search}`;

  if (targetNormalized === currentUrl && !replace) {
    if (scroll) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  if (replace) {
    window.history.replaceState(null, '', url);
  } else {
    window.history.pushState(null, '', url);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  if (scroll) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

export function useRouter(ssrRoute?: RouteState) {
  const [route, setRoute] = useState<RouteState>(() => {
    if (ssrRoute) return ssrRoute;
    if (typeof window === 'undefined') {
      return parseRoute('/', '', currentVisitSeq);
    }
    return parseRoute(window.location.pathname, window.location.search, currentVisitSeq);
  });

  useEffect(() => {
    const handleLocationChange = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search, currentVisitSeq));
    };

    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, []);

  const push = useCallback((url: string, options?: { replace?: boolean; scroll?: boolean }) => {
    navigate(url, options);
  }, []);

  return { route, navigate: push };
}

interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  children: React.ReactNode;
  replace?: boolean;
  scroll?: boolean;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

export const Link: React.FC<LinkProps> = ({
  href,
  children,
  replace,
  scroll = true,
  className,
  onClick,
  ...rest
}) => {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) {
      onClick(e);
    }
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
      return;
    }
    e.preventDefault();
    navigate(href, { replace, scroll });
  };

  return (
    <a href={href} className={className} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};
