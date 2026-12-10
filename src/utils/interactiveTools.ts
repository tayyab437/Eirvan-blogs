import { ArticleInteractiveTool, ToolPlacementPosition } from '../types/blog';

export const MAX_TOOLS_PER_ARTICLE = 2;
export const MAX_TOOL_HTML_BYTES = 40_000;
export const MAX_TOOL_CSS_BYTES = 30_000;
export const MAX_TOOL_JS_BYTES = 40_000;

export const VALID_TOOL_POSITIONS: readonly ToolPlacementPosition[] = [
  'top',
  'after-intro',
  'middle',
  'after-heading',
  'before-sources',
  'bottom'
] as const;

export const TOOL_POSITION_LABELS: Record<ToolPlacementPosition, string> = {
  top: 'Top of Article (Before Body)',
  'after-intro': 'After Introduction (First Section)',
  middle: 'Middle of Article',
  'after-heading': 'After Specific Section Heading',
  'before-sources': 'End of Article (Before Sources)',
  bottom: 'Bottom of Article (After Sources)'
};

function sanitizeToolId(rawId: unknown, fallbackIdx: number): string {
  if (typeof rawId === 'string') {
    const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
    if (cleaned.length > 0) return cleaned;
  }
  return `tool-${Date.now().toString(36)}-${fallbackIdx}`;
}

export function normalizeArticleTools(rawTools: unknown): ArticleInteractiveTool[] {
  if (!Array.isArray(rawTools) || rawTools.length === 0) return [];
  const normalized: ArticleInteractiveTool[] = [];
  const seenIds = new Set<string>();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < Math.min(rawTools.length, MAX_TOOLS_PER_ARTICLE); i++) {
    const item = rawTools[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    let id = sanitizeToolId(obj.id, i + 1);
    while (seenIds.has(id)) {
      id = `${id.slice(0, 118)}-${i + 1}`;
    }
    seenIds.add(id);

    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 200) : '';
    if (!title) continue;

    const description =
      typeof obj.description === 'string' ? obj.description.trim().slice(0, 1000) : '';
    const instructions =
      typeof obj.instructions === 'string' && obj.instructions.trim()
        ? obj.instructions.trim().slice(0, 3000)
        : undefined;
    const html = typeof obj.html === 'string' ? obj.html.slice(0, MAX_TOOL_HTML_BYTES) : '';
    const css = typeof obj.css === 'string' ? obj.css.slice(0, MAX_TOOL_CSS_BYTES) : '';
    const js = typeof obj.js === 'string' ? obj.js.slice(0, MAX_TOOL_JS_BYTES) : '';

    const rawPos = typeof obj.position === 'string' ? obj.position.trim() : 'after-intro';
    const position: ToolPlacementPosition = VALID_TOOL_POSITIONS.includes(
      rawPos as ToolPlacementPosition
    )
      ? (rawPos as ToolPlacementPosition)
      : 'after-intro';

    const headingId =
      position === 'after-heading' && typeof obj.headingId === 'string' && obj.headingId.trim()
        ? obj.headingId.trim().slice(0, 200)
        : undefined;

    const isEnabled = typeof obj.isEnabled === 'boolean' ? obj.isEnabled : true;
    const createdAt =
      typeof obj.createdAt === 'string' && obj.createdAt.trim()
        ? obj.createdAt.trim().slice(0, 64)
        : nowIso;
    const updatedAt =
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim().slice(0, 64)
        : createdAt;

    normalized.push({
      id,
      title,
      description,
      ...(instructions ? { instructions } : {}),
      html,
      css,
      js,
      position,
      ...(headingId ? { headingId } : {}),
      isEnabled,
      createdAt,
      updatedAt
    });
  }

  return normalized;
}

export function validateInteractiveToolDraft(tool: Partial<ArticleInteractiveTool>): string[] {
  const errors: string[] = [];
  const title = (tool.title || '').trim();
  const description = (tool.description || '').trim();
  const instructions = (tool.instructions || '').trim();
  const html = tool.html || '';
  const css = tool.css || '';
  const js = tool.js || '';

  if (!title) errors.push('Tool title is required.');
  if (title.length > 200) errors.push('Tool title must be 200 characters or fewer.');
  if (description.length > 1000) errors.push('Short description must be 1,000 characters or fewer.');
  if (instructions.length > 3000) errors.push('Instructions must be 3,000 characters or fewer.');
  if (!html.trim() && !js.trim()) {
    errors.push('Provide HTML structure or JavaScript logic for the interactive tool.');
  }
  if (html.length > MAX_TOOL_HTML_BYTES) {
    errors.push(`HTML exceeds ${MAX_TOOL_HTML_BYTES.toLocaleString()} character safety limit.`);
  }
  if (css.length > MAX_TOOL_CSS_BYTES) {
    errors.push(`CSS exceeds ${MAX_TOOL_CSS_BYTES.toLocaleString()} character safety limit.`);
  }
  if (js.length > MAX_TOOL_JS_BYTES) {
    errors.push(`JavaScript exceeds ${MAX_TOOL_JS_BYTES.toLocaleString()} character safety limit.`);
  }
  if (tool.position === 'after-heading' && !(tool.headingId || '').trim()) {
    errors.push('Select a section heading for "After Specific Section Heading" placement.');
  }
  return errors;
}

/**
 * Escapes closing </tag> sequences inside raw style/script strings so embedded
 * tool code can never prematurely break out of its inner <style> or <script> element.
 */
function escapeClosingStyleTag(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

function escapeClosingScriptTag(js: string): string {
  return js.replace(/<\/script/gi, '<\\/script');
}

/**
 * Strips potentially dangerous outer document wrappers or external script tags from tool HTML
 * so the sandbox stays purely self-contained inside our strict CSP document.
 */
function sanitizeToolInnerHtml(rawHtml: string): string {
  return (rawHtml || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?(?:html|head|body|meta|base|iframe|frame|object|embed)\b[^>]*>/gi, '');
}

/**
 * Builds an isolated HTML5 document for `<iframe sandbox="allow-scripts">` (opaque null origin).
 * - Blocks parent DOM, cookies, storage, top-level navigation, popups, and outbound fetch/XHR.
 * - Reports dynamic height and runtime errors safely to the parent via token-bound postMessage.
 */
export function buildToolSandboxSrcDoc(
  tool: Pick<ArticleInteractiveTool, 'id' | 'title' | 'html' | 'css' | 'js'>,
  instanceToken: string
): string {
  const safeTitle = (tool.title || 'Interactive Tool')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const cleanHtml = sanitizeToolInnerHtml(tool.html || '');
  const cleanCss = escapeClosingStyleTag(tool.css || '');
  const cleanJs = escapeClosingScriptTag(tool.js || '');
  const payloadTokenJson = JSON.stringify(instanceToken);
  const payloadToolIdJson = JSON.stringify(tool.id || 'tool');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; font-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none';" />
  <title>${safeTitle}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: transparent;
      color: #1c1917;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      line-height: 1.5;
      overflow-x: hidden;
    }
    #eirvan-tool-root {
      padding: 4px 2px 8px 2px;
      width: 100%;
    }
    input, select, textarea, button {
      font-family: inherit;
    }
    ${cleanCss}
  </style>
</head>
<body>
  <div id="eirvan-tool-root">${cleanHtml}</div>
  <script>
    (function() {
      var TOOL_ID = ${payloadToolIdJson};
      var TOKEN = ${payloadTokenJson};
      var lastSentHeight = 0;

      function postSafe(payload) {
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage(payload, '*');
          }
        } catch (e) {}
      }

      function measureAndNotify() {
        try {
          var root = document.getElementById('eirvan-tool-root');
          var h1 = root ? Math.ceil(root.getBoundingClientRect().height) : 0;
          var h2 = document.body ? document.body.scrollHeight : 0;
          var height = Math.max(80, Math.min(2400, Math.max(h1, h2) + 8));
          if (Math.abs(height - lastSentHeight) >= 2) {
            lastSentHeight = height;
            postSafe({ type: 'eirvan-tool-resize', toolId: TOOL_ID, token: TOKEN, height: height });
          }
        } catch (e) {}
      }

      function reportError(message) {
        postSafe({
          type: 'eirvan-tool-error',
          toolId: TOOL_ID,
          token: TOKEN,
          message: String(message || 'Runtime error inside interactive tool.')
        });
      }

      window.addEventListener('error', function(ev) {
        reportError(ev && ev.message ? ev.message : 'Uncaught script error');
      });
      window.addEventListener('unhandledrejection', function(ev) {
        var reason = ev && ev.reason;
        reportError(reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection'));
      });

      if (typeof ResizeObserver === 'function') {
        try {
          var ro = new ResizeObserver(function() { measureAndNotify(); });
          var rootEl = document.getElementById('eirvan-tool-root');
          if (rootEl) ro.observe(rootEl);
          if (document.body) ro.observe(document.body);
        } catch (e) {}
      }

      window.addEventListener('load', measureAndNotify);
      window.addEventListener('resize', measureAndNotify);
      setTimeout(measureAndNotify, 40);
      setTimeout(measureAndNotify, 220);

      try {
        ${cleanJs}
      } catch (err) {
        reportError(err && err.message ? err.message : String(err));
      }
      setTimeout(measureAndNotify, 20);
    })();
  </script>
</body>
</html>`;
}

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
]);

/**
 * Splits sanitized article HTML into top-level HTML block strings without ever breaking
 * nested elements (ul/ol/table/blockquote/figure/details/div).
 * Deterministic across Node SSR and browser React hydration.
 */
export function splitHtmlIntoTopLevelBlocks(html: string): string[] {
  const input = (html || '').trim();
  if (!input) return [];

  const blocks: string[] = [];
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^>]*)?(\/?)>/g;
  let depth = 0;
  let blockStart = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(input)) !== null) {
    const isClosing = match[1] === '/';
    const tagName = match[2].toLowerCase();
    const isSelfClosing = match[3] === '/' || VOID_HTML_TAGS.has(tagName);
    const matchEnd = tagRegex.lastIndex;

    if (!isClosing && !isSelfClosing) {
      if (depth === 0) {
        const leadingText = input.slice(blockStart, match.index);
        if (leadingText.trim()) {
          blocks.push(leadingText.trim());
        }
        blockStart = match.index;
      }
      depth++;
    } else if (isClosing) {
      if (depth > 0) depth--;
      if (depth === 0) {
        const chunk = input.slice(blockStart, matchEnd).trim();
        if (chunk) blocks.push(chunk);
        blockStart = matchEnd;
      }
    } else if (isSelfClosing && depth === 0) {
      const leadingText = input.slice(blockStart, match.index);
      if (leadingText.trim()) blocks.push(leadingText.trim());
      const tagChunk = input.slice(match.index, matchEnd).trim();
      if (tagChunk) blocks.push(tagChunk);
      blockStart = matchEnd;
    }
  }

  const trailing = input.slice(blockStart).trim();
  if (trailing) {
    blocks.push(trailing);
  }

  return blocks.length > 0 ? blocks : [input];
}

export type ArticleBodySegment =
  | { type: 'html'; key: string; html: string }
  | { type: 'tool'; key: string; tool: ArticleInteractiveTool };

/**
 * Interleaves enabled interactive tools cleanly into sanitized article body HTML
 * according to each tool's assigned placement (`top`, `after-intro`, `middle`,
 * `after-heading`, `before-sources`). `bottom` tools render separately after Sources.
 */
export function buildArticleBodySegments(
  sanitizedHtml: string,
  tools: ArticleInteractiveTool[] | undefined
): {
  bodySegments: ArticleBodySegment[];
  afterSourcesTools: ArticleInteractiveTool[];
} {
  const enabledTools = (tools || []).filter(t => t && t.isEnabled !== false);
  const afterSourcesTools = enabledTools.filter(t => t.position === 'bottom');
  const inBodyTools = enabledTools.filter(t => t.position !== 'bottom');

  if (inBodyTools.length === 0) {
    return {
      bodySegments: sanitizedHtml.trim()
        ? [{ type: 'html', key: 'body-all', html: sanitizedHtml }]
        : [],
      afterSourcesTools
    };
  }

  const blocks = splitHtmlIntoTopLevelBlocks(sanitizedHtml);
  const topTools = inBodyTools.filter(t => t.position === 'top');
  const afterIntroTools = inBodyTools.filter(t => t.position === 'after-intro');
  const middleTools = inBodyTools.filter(t => t.position === 'middle');
  const beforeSourcesTools = inBodyTools.filter(t => t.position === 'before-sources');
  const afterHeadingTools = inBodyTools.filter(t => t.position === 'after-heading');

  // Determine insertion index (after block i) for intro, middle, and heading-anchored tools
  const firstParaIdx = blocks.findIndex(b => /^<p[\s>]/i.test(b));
  const afterIntroIdx = firstParaIdx >= 0 ? firstParaIdx : 0;
  const middleIdx = Math.max(0, Math.floor((blocks.length - 1) / 2));

  const toolsAfterBlock = new Map<number, ArticleInteractiveTool[]>();
  const pushAfterBlock = (idx: number, tool: ArticleInteractiveTool) => {
    const safeIdx = Math.max(0, Math.min(blocks.length - 1, idx));
    const existing = toolsAfterBlock.get(safeIdx) || [];
    existing.push(tool);
    toolsAfterBlock.set(safeIdx, existing);
  };

  if (blocks.length > 0) {
    afterIntroTools.forEach(t => pushAfterBlock(afterIntroIdx, t));
    middleTools.forEach(t => pushAfterBlock(middleIdx, t));
    afterHeadingTools.forEach(t => {
      const targetId = (t.headingId || '').trim().toLowerCase();
      let matchedIdx = -1;
      if (targetId) {
        matchedIdx = blocks.findIndex(b => {
          const idMatch = b.match(/^<h[23][^>]*\bid=["']([^"']+)["']/i);
          return idMatch ? idMatch[1].trim().toLowerCase() === targetId : false;
        });
      }
      if (matchedIdx >= 0) {
        // Place right after the section's first paragraph if available, otherwise right after heading
        const nextBlock = blocks[matchedIdx + 1];
        const insertIdx =
          nextBlock && /^<p[\s>]/i.test(nextBlock) ? matchedIdx + 1 : matchedIdx;
        pushAfterBlock(insertIdx, t);
      } else {
        pushAfterBlock(blocks.length - 1, t);
      }
    });
  }

  const segments: ArticleBodySegment[] = [];
  topTools.forEach(t => segments.push({ type: 'tool', key: `tool-top-${t.id}`, tool: t }));

  let htmlBuffer: string[] = [];
  const flushHtml = (suffix: string | number) => {
    if (htmlBuffer.length === 0) return;
    segments.push({
      type: 'html',
      key: `html-${suffix}`,
      html: htmlBuffer.join('\n')
    });
    htmlBuffer = [];
  };

  blocks.forEach((blk, idx) => {
    htmlBuffer.push(blk);
    const attached = toolsAfterBlock.get(idx);
    if (attached && attached.length > 0) {
      flushHtml(idx);
      attached.forEach(t =>
        segments.push({ type: 'tool', key: `tool-blk-${idx}-${t.id}`, tool: t })
      );
    }
  });
  flushHtml('tail');

  if (blocks.length === 0) {
    [...afterIntroTools, ...middleTools, ...afterHeadingTools].forEach(t =>
      segments.push({ type: 'tool', key: `tool-empty-${t.id}`, tool: t })
    );
  }

  beforeSourcesTools.forEach(t =>
    segments.push({ type: 'tool', key: `tool-end-${t.id}`, tool: t })
  );

  return { bodySegments: segments, afterSourcesTools };
}

export interface PublicToolDirectoryEntry {
  key: string;
  tool: ArticleInteractiveTool;
  article: {
    id: string;
    slug: string;
    title: string;
    summary: string;
    category: string;
    publishedAt: string;
    updatedAt: string;
    readTimeMinutes: number;
    authorName: string;
  };
  hasInlineSource: boolean;
}

/**
 * Extracts all public interactive tool entries across published, non-future articles.
 * Preserves multiple enabled tools per article and strictly excludes drafts, unpublished,
 * future-scheduled, or disabled tools without creating duplicate tool records.
 */
export function extractPublicToolsDirectoryEntries(
  articles: Array<{
    id: string;
    slug: string;
    title: string;
    summary: string;
    category: string;
    publishedAt: string;
    updatedAt: string;
    scheduledAt?: string;
    readTimeMinutes: number;
    status: string;
    author?: { name?: string };
    tools?: ArticleInteractiveTool[];
  }>,
  nowMs: number = Date.now()
): PublicToolDirectoryEntry[] {
  const entries: PublicToolDirectoryEntry[] = [];

  for (const article of articles) {
    if (!article || article.status !== 'published') continue;
    if (article.scheduledAt) {
      const schedMs = Date.parse(article.scheduledAt);
      if (!Number.isNaN(schedMs) && schedMs > nowMs) continue;
    }

    const normalizedTools = normalizeArticleTools(article.tools);
    const enabledTools = normalizedTools.filter(tool => tool.isEnabled !== false);
    if (enabledTools.length === 0) continue;

    for (const tool of enabledTools) {
      entries.push({
        key: `${article.id}::${tool.id}`,
        tool,
        article: {
          id: article.id,
          slug: article.slug,
          title: article.title,
          summary: article.summary,
          category: article.category,
          publishedAt: article.publishedAt,
          updatedAt: article.updatedAt,
          readTimeMinutes: article.readTimeMinutes,
          authorName: article.author?.name || 'EIRVAN Editorial Desk'
        },
        hasInlineSource: Boolean((tool.html && tool.html.trim()) || (tool.js && tool.js.trim()))
      });
    }
  }

  return entries;
}

