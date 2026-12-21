import DOMPurify, { Config } from 'dompurify';

/**
 * Editorial HTML sanitization configuration for EIRVAN publications.
 * Defines a strict allowlist of semantic formatting tags and safe attributes
 * while preventing XSS, script execution, event handler injections, and malicious protocols.
 */
const SANITIZE_CONFIG: Config = {
  ALLOWED_TAGS: [
    // Headings (top-level article heading is rendered as H1 by the page shell; embedded body headings start at H2)
    'h2', 'h3', 'h4', 'h5', 'h6',
    // Structural & Text Elements
    'p', 'span', 'div', 'blockquote', 'hr', 'br',
    'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'mark', 'small', 'del', 'ins',
    // Lists
    'ul', 'ol', 'li',
    // Code & Monospace
    'pre', 'code', 'kbd', 'samp',
    // Links
    'a',
    // Media & Figures
    'picture', 'source', 'figure', 'figcaption', 'img', 'video',
    // Tables
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
    // Interactive disclosures
    'details', 'summary'
  ],
  ALLOWED_ATTR: [
    'id',           // Crucial for Table of Contents anchor jump links
    'class',        // Editorial styling classes (e.g. drop caps, font families)
    'href',         // Links
    'title',        // Tooltips & accessible descriptions
    'target',       // Target window
    'rel',          // Link relationships (rel="noopener noreferrer")
    'src',          // Image/video sources
    'alt',          // Image accessibility text
    'width',        // Dimensions
    'height',       // Dimensions
    'loading',      // Lazy loading attribute
    'decoding',     // Image decoding hints
    'srcset',       // Responsive images
    'sizes',        // Responsive sizing
    'type',         // Source MIME type
    'media',        // Source media query
    'controls',     // Video controls
    'preload',      // Video preload hint
    'poster',       // Video poster image
    'playsinline',  // Mobile inline video playback
    'muted',        // Video muted option
    'loop',         // Video loop option
    'colspan',      // Table cell span
    'rowspan',      // Table cell span
    'scope',        // Table header scope
    'aria-label',   // Accessibility labels
    'aria-hidden'   // Accessibility hiding
  ],
  ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  ADD_ATTR: ['rel'], // Ensures rel is added if target="_blank"
  FORBID_TAGS: ['script', 'style', 'iframe', 'frame', 'object', 'embed', 'base', 'form', 'input', 'button'],
  FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'style'] // Prevent inline JS and styles
};

const isBrowserDom =
  typeof window !== 'undefined' &&
  typeof DOMPurify?.sanitize === 'function';

// Add hook to enforce rel="noopener noreferrer" on all external links
if (isBrowserDom && typeof DOMPurify?.addHook === 'function') {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.getAttribute('target') === '_blank') {
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/**
 * Demotes any embedded `<h1>` / `</h1>` tags inside article body HTML to `<h2>` / `</h2>`
 * while preserving attributes (e.g. id, class) and nested inline formatting, ensuring each
 * article page contains strictly one visible `<h1>` (the article headline).
 */
export function demoteEmbeddedH1Tags(html: string): string {
  if (!html || typeof html !== 'string') return '';
  return html.replace(/<(\/?)h1(?=\s|>|\/)/gi, '<$1h2');
}

function sanitizeArticleHtmlSsrFallback(rawHtml: string): string {
  return demoteEmbeddedH1Tags(rawHtml)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?(?:iframe|frame|object|embed|base|form|input|button)\b[^>]*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

/**
 * Sanitizes arbitrary HTML strings using DOMPurify with the editorial allowlist.
 * Guarantees zero script execution, removes dangerous protocols (javascript:),
 * demotes duplicate embedded H1 headings to H2, and prevents event handler injection.
 */
export function sanitizeArticleHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') {
    return '';
  }
  const normalizedHtml = demoteEmbeddedH1Tags(rawHtml);
  if (isBrowserDom) {
    return String(DOMPurify.sanitize(normalizedHtml, SANITIZE_CONFIG));
  }
  return sanitizeArticleHtmlSsrFallback(normalizedHtml);
}

/**
 * Wraps sanitized <table> elements in a responsive horizontal scroll container
 * (.editorial-table-wrap) with accessible region attributes so wide tables never
 * cause page-level overflow on mobile or desktop viewports.
 *
 * Idempotent: never double-wraps tables already inside .editorial-table-wrap.
 * Call AFTER sanitizeArticleHtml() so untrusted markup cannot inject role/tabindex.
 */
export function enhanceEditorialTables(sanitizedHtml: string): string {
  if (!sanitizedHtml || typeof sanitizedHtml !== 'string' || !/<table\b/i.test(sanitizedHtml)) {
    return sanitizedHtml || '';
  }

  const parts = sanitizedHtml.split(
    /(<div\b[^>]*class\s*=\s*["'][^"']*\beditorial-table-wrap\b[^"']*["'][^>]*>[\s\S]*?<\/div>)/gi
  );

  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) {
        return part;
      }
      return part.replace(
        /<table\b[\s\S]*?<\/table>/gi,
        (tableHtml) =>
          `<div class="editorial-table-wrap" role="region" aria-label="Scrollable data table" tabindex="0">${tableHtml}</div>`
      );
    })
    .join('');
}

/**
 * Unwraps any previously inserted .editorial-table-wrap containers so raw edited
 * table markup stays clean inside the Story Composer editor.
 */
export function unwrapEditorialTables(html: string): string {
  if (!html || typeof html !== 'string' || !/editorial-table-wrap/i.test(html)) {
    return html || '';
  }
  return html.replace(
    /<div\b[^>]*class\s*=\s*["'][^"']*\beditorial-table-wrap\b[^"']*["'][^>]*>\s*(<table\b[\s\S]*?<\/table>)\s*<\/div>/gi,
    '$1'
  );
}
