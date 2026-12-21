import {
  Article,
  ArticleChangelogEntry,
  ArticleInteractiveTool,
  ArticleSchemaType,
  ArticleSource,
  ArticleStatus,
  FAQItem,
  HeadingItem,
  RobotsDirective,
  SearchIntent
} from '../types/blog';
import { AUTHORS, DEFAULT_AUTHORS } from '../data/authors';
import { CATEGORY_HUBS } from '../data/categories';
import { sanitizeArticleHtml, unwrapEditorialTables } from './sanitize';
import { validateAndNormalizeArticleImageUrl } from './articleImages';
import { MAX_TOOLS_PER_ARTICLE, normalizeArticleTools, validateInteractiveToolDraft } from './interactiveTools';

export const VALID_ARTICLE_STATUSES: readonly ArticleStatus[] = [
  'draft',
  'in_review',
  'approved',
  'scheduled',
  'published',
  'archived'
] as const;

export const VALID_CATEGORY_NAMES = CATEGORY_HUBS.map(h => h.name);

export const VALID_ARTICLE_TYPES: readonly ArticleSchemaType[] = [
  'Article',
  'BlogPosting',
  'NewsArticle'
] as const;

export const VALID_ROBOTS_DIRECTIVES: readonly RobotsDirective[] = [
  'index, follow',
  'noindex, follow'
] as const;

export const VALID_SEARCH_INTENTS: readonly SearchIntent[] = [
  'informational',
  'commercial',
  'navigational',
  'transactional'
] as const;

export const VALID_SOURCE_DATE_STATUSES = ['published', 'undated-evergreen'] as const;

const PROTECTED_SYSTEM_FIELDS = [
  'approval',
  'humanReviewed',
  'reviewedAt',
  'reviewedRevisionHash',
  'reviewer',
  'views',
  'reactions',
  'isBookmarked'
] as const;

const SUPPORTED_TOP_LEVEL_KEYS = new Set<string>([
  'id',
  'title',
  'slug',
  'canonicalUrl',
  'metaTitle',
  'metaDescription',
  'summary',
  'category',
  'topicCluster',
  'author',
  'status',
  'articleType',
  'robotsDirective',
  'searchIntent',
  'aiAssisted',
  'isFeatured',
  'isTrending',
  'featuredImage',
  'socialImage',
  'imageAlt',
  'contentHtml',
  'contentBlocks',
  'content',
  'headings',
  'sources',
  'faqs',
  'changelog',
  'tags',
  'targetKeywords',
  'focusTopic',
  'secondaryTopics',
  'previousSlugs',
  'relatedArticleIds',
  'publishedAt',
  'scheduledAt',
  'readTimeMinutes',
  'tools',
  'editorialNotes',
  ...PROTECTED_SYSTEM_FIELDS
]);

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtmlAttr(value: string): string {
  return escapeHtmlText(value);
}

/**
 * Converts a structured JSON article body array (headings, paragraphs, lists,
 * blockquotes, images with captions, code blocks, dividers, and tables) into
 * clean, semantic HTML ready for DOMPurify sanitization and the Visual Editor.
 */
function convertStructuredBlocksToHtml(
  blocks: unknown,
  fieldLabel: string,
  errors: string[],
  warnings: string[]
): string {
  if (!Array.isArray(blocks)) {
    errors.push(`"${fieldLabel}" must be an array of structured content block objects.`);
    return '';
  }
  if (blocks.length === 0) {
    errors.push(`"${fieldLabel}" must contain at least one content block.`);
    return '';
  }

  const parts: string[] = [];

  blocks.forEach((block, idx) => {
    const loc = `${fieldLabel}[${idx}]`;
    if (!isPlainObject(block)) {
      errors.push(`"${loc}" must be an object with a "type" property.`);
      return;
    }

    const type = typeof block.type === 'string' ? block.type.trim().toLowerCase() : '';
    if (!type) {
      errors.push(`"${loc}.type" is required.`);
      return;
    }

    if (type === 'heading') {
      const text = typeof block.text === 'string' ? block.text.trim() : '';
      const rawLevel = block.level === undefined ? 2 : block.level;
      if (rawLevel !== 2 && rawLevel !== 3 && rawLevel !== 4) {
        errors.push(`"${loc}.level" must be 2, 3, or 4.`);
        return;
      }
      if (!text) {
        errors.push(`"${loc}.text" is required for heading blocks.`);
        return;
      }
      const id =
        typeof block.id === 'string' && block.id.trim()
          ? slugifyText(block.id.trim())
          : slugifyText(text);
      const idAttr = id ? ` id="${escapeHtmlAttr(id)}"` : '';
      parts.push(`<h${rawLevel}${idAttr}>${escapeHtmlText(text)}</h${rawLevel}>`);
      return;
    }

    if (type === 'paragraph') {
      if (typeof block.html === 'string' && block.html.trim()) {
        parts.push(`<p>${block.html.trim()}</p>`);
        return;
      }
      const text = typeof block.text === 'string' ? block.text.trim() : '';
      if (!text) {
        errors.push(`"${loc}.text" (or "${loc}.html") is required for paragraph blocks.`);
        return;
      }
      parts.push(`<p>${escapeHtmlText(text)}</p>`);
      return;
    }

    if (type === 'list') {
      if (!Array.isArray(block.items) || block.items.length === 0) {
        errors.push(`"${loc}.items" must be a non-empty array of strings for list blocks.`);
        return;
      }
      const tag = block.ordered === true ? 'ol' : 'ul';
      const itemsHtml: string[] = [];
      block.items.forEach((item, itemIdx) => {
        if (typeof item !== 'string' || !item.trim()) {
          errors.push(`"${loc}.items[${itemIdx}]" must be a non-empty string.`);
          return;
        }
        itemsHtml.push(`<li>${escapeHtmlText(item.trim())}</li>`);
      });
      if (itemsHtml.length > 0) {
        parts.push(`<${tag}>${itemsHtml.join('')}</${tag}>`);
      }
      return;
    }

    if (type === 'blockquote' || type === 'quote') {
      const text = typeof block.text === 'string' ? block.text.trim() : '';
      if (!text) {
        errors.push(`"${loc}.text" is required for blockquote blocks.`);
        return;
      }
      const citation = typeof block.citation === 'string' ? block.citation.trim() : '';
      parts.push(
        `<blockquote><p>${escapeHtmlText(text)}</p>${
          citation ? `<footer><small>${escapeHtmlText(citation)}</small></footer>` : ''
        }</blockquote>`
      );
      return;
    }

    if (type === 'image') {
      const src = typeof block.src === 'string' ? block.src.trim() : '';
      const alt = typeof block.alt === 'string' ? block.alt.trim() : '';
      const caption = typeof block.caption === 'string' ? block.caption.trim() : '';
      const check = validateAndNormalizeArticleImageUrl(src, { allowEmpty: false });
      if (!check.valid) {
        errors.push(`Invalid "${loc}.src": ${check.error}`);
        return;
      }
      if (!alt) {
        warnings.push(`"${loc}.alt" is empty; add descriptive alt text for accessibility and SEO.`);
      }
      parts.push(
        `<figure><img src="${escapeHtmlAttr(check.normalized)}" alt="${escapeHtmlAttr(alt)}" loading="lazy" decoding="async" />${
          caption ? `<figcaption>${escapeHtmlText(caption)}</figcaption>` : ''
        }</figure>`
      );
      return;
    }

    if (type === 'code') {
      const code = typeof block.code === 'string' ? block.code : '';
      if (!code.trim()) {
        errors.push(`"${loc}.code" must be a non-empty string for code blocks.`);
        return;
      }
      const lang =
        typeof block.language === 'string' && /^[a-z0-9_-]+$/i.test(block.language.trim())
          ? ` class="language-${escapeHtmlAttr(block.language.trim().toLowerCase())}"`
          : '';
      parts.push(`<pre><code${lang}>${escapeHtmlText(code)}</code></pre>`);
      return;
    }

    if (type === 'table') {
      const caption = typeof block.caption === 'string' ? block.caption.trim() : '';
      if (!Array.isArray(block.headers) || block.headers.length === 0) {
        errors.push(`"${loc}.headers" must be a non-empty array of column header strings.`);
        return;
      }
      if (!Array.isArray(block.rows) || block.rows.length === 0) {
        errors.push(`"${loc}.rows" must be a non-empty array of row arrays.`);
        return;
      }
      const headers: string[] = [];
      block.headers.forEach((h, hIdx) => {
        if (typeof h !== 'string' || !h.trim()) {
          errors.push(`"${loc}.headers[${hIdx}]" must be a non-empty string.`);
          return;
        }
        headers.push(h.trim());
      });
      const rowsHtml: string[] = [];
      block.rows.forEach((row, rIdx) => {
        if (!Array.isArray(row)) {
          errors.push(`"${loc}.rows[${rIdx}]" must be an array of cell values.`);
          return;
        }
        if (headers.length > 0 && row.length !== headers.length) {
          warnings.push(
            `"${loc}.rows[${rIdx}]" has ${row.length} cell(s) while headers has ${headers.length}; verify column alignment.`
          );
        }
        const cells = row
          .map((cell) => {
            if (typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean') {
              return `<td>${escapeHtmlText(String(cell))}</td>`;
            }
            errors.push(`"${loc}.rows[${rIdx}]" contains an unsupported cell value; use string, number, or boolean.`);
            return '<td></td>';
          })
          .join('');
        rowsHtml.push(`<tr>${cells}</tr>`);
      });

      let tfootHtml = '';
      if (block.footer !== undefined) {
        if (!Array.isArray(block.footer)) {
          errors.push(`"${loc}.footer" must be an array of cell values when provided.`);
        } else {
          tfootHtml = `<tfoot><tr>${block.footer
            .map((c) => `<td>${escapeHtmlText(String(c ?? ''))}</td>`)
            .join('')}</tr></tfoot>`;
        }
      }

      if (headers.length > 0 && rowsHtml.length > 0) {
        parts.push(
          `<table>${
            caption ? `<caption>${escapeHtmlText(caption)}</caption>` : ''
          }<thead><tr>${headers
            .map((h) => `<th scope="col">${escapeHtmlText(h)}</th>`)
            .join('')}</tr></thead><tbody>${rowsHtml.join('')}</tbody>${tfootHtml}</table>`
        );
      }
      return;
    }

    if (type === 'divider' || type === 'hr') {
      parts.push('<hr />');
      return;
    }

    errors.push(
      `Unsupported block type "${type}" in "${loc}". Supported types: heading, paragraph, list, blockquote, image, code, table, divider.`
    );
  });

  return parts.join('\n');
}

export interface ArticleJsonImportResult {
  success: boolean;
  mappedForm?: Partial<Article>;
  errors: string[];
  warnings: string[];
  summary?: {
    title: string;
    slug: string;
    category: string;
    topicCluster: string;
    authorName: string;
    status: ArticleStatus;
    wordCount: number;
    readTimeMinutes: number;
    sourcesCount: number;
    faqsCount: number;
    headingsCount: number;
    changelogCount: number;
    toolsCount?: number;
  };
}

function slugifyText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

/**
 * Extracts <h2> / <h3> headings from sanitized HTML and guarantees each heading tag carries a deterministic id
 * so Table of Contents anchor links resolve reliably in ArticleView and static HTML output.
 */
export function extractAndEnsureHeadings(html: string): { html: string; headings: HeadingItem[] } {
  const headings: HeadingItem[] = [];
  const usedIds = new Set<string>();

  const updatedHtml = html.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (fullMatch, levelStr, attrs, innerHtml) => {
    const level = (levelStr === '3' ? 3 : 2) as 2 | 3;
    const plainText = decodeBasicEntities(innerHtml.replace(/<[^>]*>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();

    if (!plainText) {
      return fullMatch;
    }

    const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    const baseId = idMatch?.[1]?.trim() || slugifyText(plainText) || `section-${headings.length + 1}`;
    let finalId = baseId;
    let suffix = 2;
    while (usedIds.has(finalId)) {
      finalId = `${baseId}-${suffix++}`;
    }
    usedIds.add(finalId);

    headings.push({ id: finalId, text: plainText, level });

    if (idMatch) {
      return fullMatch;
    }
    const trimmedAttrs = attrs.trim();
    const nextAttrs = trimmedAttrs ? ` id="${finalId}" ${trimmedAttrs}` : ` id="${finalId}"`;
    return `<h${level}${nextAttrs}>${innerHtml}</h${level}>`;
  });

  return { html: updatedHtml, headings };
}

function unwrapJsonInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeStringArray(
  value: unknown,
  fieldName: string,
  errors: string[]
): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    errors.push(`"${fieldName}" must be an array of strings (e.g. ["tag-one", "tag-two"]).`);
    return undefined;
  }
  const result: string[] = [];
  value.forEach((item, idx) => {
    if (typeof item !== 'string') {
      errors.push(`"${fieldName}[${idx}]" must be a string.`);
    } else if (item.trim()) {
      result.push(item.trim());
    }
  });
  return result;
}

export function parseAndMapArticleJson(
  rawInput: string,
  options: {
    existingArticle?: Article | null;
    currentDraftId?: string;
  } = {}
): ArticleJsonImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rawInput || !rawInput.trim()) {
    return {
      success: false,
      errors: ['Paste a JSON object before importing.'],
      warnings
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(unwrapJsonInput(rawInput));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return {
      success: false,
      errors: [`JSON parse error: ${msg}`],
      warnings
    };
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 1 && isPlainObject(parsed[0])) {
      parsed = parsed[0];
      warnings.push('Unwrapped single-item JSON array to import the article object.');
    } else {
      return {
        success: false,
        errors: ['JSON root must be a single article object {...}, not an array of multiple items.'],
        warnings
      };
    }
  }

  if (!isPlainObject(parsed)) {
    return {
      success: false,
      errors: ['JSON root must be a JSON object {...}.'],
      warnings
    };
  }

  const raw = parsed as Record<string, unknown>;
  const existing = options.existingArticle || null;

  // Check if protected/system fields were passed in JSON
  const suppliedProtected = PROTECTED_SYSTEM_FIELDS.filter(key => raw[key] !== undefined);
  if (suppliedProtected.length > 0) {
    warnings.push(
      `Ignored system-managed/protected field(s) [${suppliedProtected.join(', ')}]. Editorial approval and live view counters cannot be imported from JSON.`
    );
  }

  // Report unknown / unsupported top-level keys explicitly (never silently drop)
  const unknownTopLevelKeys = Object.keys(raw).filter(key => !SUPPORTED_TOP_LEVEL_KEYS.has(key));
  if (unknownTopLevelKeys.length > 0) {
    warnings.push(
      `Unsupported/unrecognized JSON field(s) not mapped into Story Composer: [${unknownTopLevelKeys.join(', ')}]. Review JSON_ARTICLE_IMPORT_GUIDE.md for valid schema keys.`
    );
  }

  // 1. Title (required)
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) {
    errors.push('"title" is required and must be a non-empty string.');
  }

  const preservedFields: string[] = [];

  // 2. Slug & Canonical URL
  let slug = '';
  if (raw.slug !== undefined) {
    if (typeof raw.slug !== 'string' || !raw.slug.trim()) {
      errors.push('"slug" must be a non-empty lowercase kebab-case string when provided.');
    } else {
      slug = raw.slug.trim().replace(/^\/+|\/+$/g, '').replace(/^articles?\//i, '').toLowerCase();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        errors.push(
          `"slug" ("${slug}") must be lowercase kebab-case using only letters, numbers, and single hyphens (e.g. "quantum-photonic-interconnects").`
        );
      }
    }
  } else if (existing?.slug) {
    slug = existing.slug;
    preservedFields.push('slug');
  } else if (title) {
    slug = slugifyText(title);
    if (slug) {
      warnings.push(`Auto-generated kebab-case "slug": "${slug}" from "title".`);
    } else {
      errors.push('Could not auto-generate a valid kebab-case "slug" from "title"; provide "slug" explicitly.');
    }
  }

  const canonicalUrl = slug ? `https://eirvan.com/articles/${slug}` : '';
  if (typeof raw.canonicalUrl === 'string' && raw.canonicalUrl.trim() && raw.canonicalUrl.trim() !== canonicalUrl) {
    warnings.push(`Normalized "canonicalUrl" to "${canonicalUrl}" to match the canonical /articles/${slug} path.`);
  }

  // 3. Category Hub Selector
  const activeCategoryNames = CATEGORY_HUBS.map(h => h.name);
  let categoryName: string = CATEGORY_HUBS[0]?.name || 'Technology';
  if (raw.category !== undefined) {
    if (typeof raw.category !== 'string' || !raw.category.trim()) {
      errors.push(`"category" must be one of: ${activeCategoryNames.join(', ')}.`);
    } else {
      const candidate = raw.category.trim().toLowerCase();
      const matchedHub = CATEGORY_HUBS.find(
        h => h.name.toLowerCase() === candidate || h.slug.toLowerCase() === candidate
      );
      if (!matchedHub) {
        errors.push(
          `Invalid "category": "${raw.category}". Allowed Story Composer options are strictly: ${activeCategoryNames.join(', ')}.`
        );
      } else {
        categoryName = matchedHub.name;
      }
    }
  } else if (existing?.category) {
    const matchedExistingHub = CATEGORY_HUBS.find(
      h => h.name.toLowerCase() === existing.category.trim().toLowerCase() || h.slug.toLowerCase() === existing.category.trim().toLowerCase()
    );
    if (matchedExistingHub) {
      categoryName = matchedExistingHub.name;
      preservedFields.push('category');
    } else {
      warnings.push(`"category" omitted; defaulted to "${categoryName}".`);
    }
  } else {
    warnings.push(`"category" omitted; defaulted to "${categoryName}".`);
  }

  const selectedHub = CATEGORY_HUBS.find(h => h.name === categoryName) || CATEGORY_HUBS[0];

  // 4. Topic Cluster Selector
  let topicCluster = selectedHub.clusters[0] || 'General Coverage';
  if (raw.topicCluster !== undefined) {
    if (typeof raw.topicCluster !== 'string' || !raw.topicCluster.trim()) {
      errors.push(
        `"topicCluster" must be one of [${selectedHub.clusters.join(', ')}] for category "${selectedHub.name}".`
      );
    } else {
      const candidate = raw.topicCluster.trim().toLowerCase();
      const matchedCluster = selectedHub.clusters.find(cl => cl.toLowerCase() === candidate);
      if (!matchedCluster) {
        errors.push(
          `Invalid "topicCluster": "${raw.topicCluster}" for category "${selectedHub.name}". Allowed options for this Category Hub are strictly: ${selectedHub.clusters.join(', ')}.`
        );
      } else {
        topicCluster = matchedCluster;
      }
    }
  } else if (
    existing?.topicCluster &&
    selectedHub.clusters.some(cl => cl.toLowerCase() === existing.topicCluster!.trim().toLowerCase())
  ) {
    topicCluster = selectedHub.clusters.find(cl => cl.toLowerCase() === existing.topicCluster!.trim().toLowerCase())!;
    preservedFields.push('topicCluster');
  } else {
    warnings.push(`"topicCluster" omitted; defaulted to "${topicCluster}" for "${selectedHub.name}".`);
  }

  // 5. Author Selector (strictly 1 of the active masthead authors in AUTHORS)
  const activeAuthorPool = AUTHORS.length > 0 ? AUTHORS : DEFAULT_AUTHORS;
  let selectedAuthor = activeAuthorPool[0];
  if (raw.author !== undefined) {
    let lookupKey = '';
    if (typeof raw.author === 'string') {
      lookupKey = raw.author.trim().toLowerCase();
    } else if (isPlainObject(raw.author)) {
      const aObj = raw.author;
      const rawLookup = aObj.slug || aObj.id || aObj.name;
      if (typeof rawLookup === 'string') {
        lookupKey = rawLookup.trim().toLowerCase();
      }
    }

    const matchedAuthor = activeAuthorPool.find(
      a =>
        a.name.toLowerCase() === lookupKey ||
        a.slug.toLowerCase() === lookupKey ||
        a.id.toLowerCase() === lookupKey
    );

    if (!matchedAuthor) {
      errors.push(
        `Invalid "author". Allowed Story Composer options are strictly the ${activeAuthorPool.length} masthead authors: ${activeAuthorPool.map(
          a => `"${a.name}" (or "${a.slug}")`
        ).join(', ')}.`
      );
    } else {
      selectedAuthor = matchedAuthor;
    }
  } else if (existing?.author) {
    const existingAuthorKey = (existing.author.slug || existing.author.name || '').trim().toLowerCase();
    const matchedExistingAuthor = activeAuthorPool.find(
      a =>
        a.name.toLowerCase() === existingAuthorKey ||
        a.slug.toLowerCase() === existingAuthorKey ||
        a.id.toLowerCase() === existingAuthorKey
    );
    if (matchedExistingAuthor) {
      selectedAuthor = matchedExistingAuthor;
      preservedFields.push('author');
    } else {
      warnings.push(`"author" omitted; defaulted to "${selectedAuthor.name}".`);
    }
  } else {
    warnings.push(`"author" omitted; defaulted to "${selectedAuthor.name}".`);
  }

  // 6. Workflow Status Selector (strictly 1 of the 6 states; never bypasses approval gate)
  let status: ArticleStatus = existing
    ? (['approved', 'scheduled', 'published'].includes(existing.status) ? 'in_review' : existing.status)
    : 'draft';
  if (raw.status !== undefined) {
    if (typeof raw.status !== 'string' || !VALID_ARTICLE_STATUSES.includes(raw.status.trim() as ArticleStatus)) {
      errors.push(
        `Invalid "status": "${String(raw.status)}". Allowed Story Composer options are strictly: ${VALID_ARTICLE_STATUSES.join(', ')}.`
      );
    } else {
      const requestedStatus = raw.status.trim() as ArticleStatus;
      if (['approved', 'scheduled', 'published'].includes(requestedStatus)) {
        status = 'in_review';
        warnings.push(
          `Requested "status": "${requestedStatus}" was staged as "in_review" because imported stories require live administrator sign-off ("Approve Current Revision") before saving as ${requestedStatus}.`
        );
      } else {
        status = requestedStatus;
      }
    }
  } else if (existing && ['approved', 'scheduled', 'published'].includes(existing.status)) {
    warnings.push(
      `Existing article status "${existing.status}" was staged as "in_review" because importing JSON clears prior approval.`
    );
  }

  // 7. Schema.org Type Selector
  let articleType: ArticleSchemaType = existing?.articleType || 'Article';
  if (raw.articleType !== undefined) {
    if (typeof raw.articleType !== 'string' || !VALID_ARTICLE_TYPES.includes(raw.articleType as ArticleSchemaType)) {
      errors.push(
        `Invalid "articleType": "${String(raw.articleType)}". Allowed Story Composer options are strictly: ${VALID_ARTICLE_TYPES.join(', ')}.`
      );
    } else {
      articleType = raw.articleType as ArticleSchemaType;
    }
  } else if (existing?.articleType) {
    preservedFields.push('articleType');
  }

  // 8. Robots Indexation Directive Selector
  let robotsDirective: RobotsDirective = existing?.robotsDirective || 'index, follow';
  if (raw.robotsDirective !== undefined) {
    if (
      typeof raw.robotsDirective !== 'string' ||
      !VALID_ROBOTS_DIRECTIVES.includes(raw.robotsDirective as RobotsDirective)
    ) {
      errors.push(
        `Invalid "robotsDirective": "${String(raw.robotsDirective)}". Allowed Story Composer options are strictly: ${VALID_ROBOTS_DIRECTIVES.join(' | ')}.`
      );
    } else {
      robotsDirective = raw.robotsDirective as RobotsDirective;
    }
  } else if (existing?.robotsDirective) {
    preservedFields.push('robotsDirective');
  }

  // 9. Search Intent Selector
  let searchIntent: SearchIntent = existing?.searchIntent || 'informational';
  if (raw.searchIntent !== undefined) {
    if (
      typeof raw.searchIntent !== 'string' ||
      !VALID_SEARCH_INTENTS.includes(raw.searchIntent as SearchIntent)
    ) {
      errors.push(
        `Invalid "searchIntent": "${String(raw.searchIntent)}". Allowed Story Composer options are strictly: ${VALID_SEARCH_INTENTS.join(', ')}.`
      );
    } else {
      searchIntent = raw.searchIntent as SearchIntent;
    }
  } else if (existing?.searchIntent) {
    preservedFields.push('searchIntent');
  }

  // 10. Boolean checkboxes & flags
  const parseBooleanField = (val: unknown, name: string, fallback = false): boolean => {
    if (val === undefined) return fallback;
    if (typeof val !== 'boolean') {
      errors.push(`"${name}" must be a JSON boolean (true or false).`);
      return fallback;
    }
    return val;
  };
  const aiAssisted = parseBooleanField(raw.aiAssisted, 'aiAssisted', Boolean(existing?.aiAssisted));
  const isFeatured = parseBooleanField(raw.isFeatured, 'isFeatured', Boolean(existing?.isFeatured));
  const isTrending = parseBooleanField(raw.isTrending, 'isTrending', Boolean(existing?.isTrending));
  if (existing) {
    if (raw.aiAssisted === undefined && existing.aiAssisted !== undefined) preservedFields.push('aiAssisted');
    if (raw.isFeatured === undefined && existing.isFeatured !== undefined) preservedFields.push('isFeatured');
    if (raw.isTrending === undefined && existing.isTrending !== undefined) preservedFields.push('isTrending');
  }

  // 11. Summary, SEO Meta Title & Meta Description
  let summary = existing?.summary || '';
  if (raw.summary !== undefined) {
    if (typeof raw.summary !== 'string') {
      errors.push('"summary" must be a string.');
    } else {
      summary = raw.summary.trim();
    }
  } else if (existing?.summary) {
    preservedFields.push('summary');
  }
  if (!summary) {
    warnings.push('"summary" is empty; provide a concise 1–2 sentence editorial deck before publishing.');
  }

  let metaTitle = existing?.metaTitle || title;
  if (raw.metaTitle !== undefined) {
    if (typeof raw.metaTitle !== 'string') {
      errors.push('"metaTitle" must be a string.');
    } else if (raw.metaTitle.trim()) {
      metaTitle = raw.metaTitle.trim();
    }
  } else if (existing?.metaTitle) {
    preservedFields.push('metaTitle');
  }
  if (metaTitle && (metaTitle.length < 35 || metaTitle.length > 65)) {
    warnings.push(
      `"metaTitle" is ${metaTitle.length} chars (recommended for Google SERP: 35–65 chars).`
    );
  }

  let metaDescription = existing?.metaDescription || summary;
  if (raw.metaDescription !== undefined) {
    if (typeof raw.metaDescription !== 'string') {
      errors.push('"metaDescription" must be a string.');
    } else if (raw.metaDescription.trim()) {
      metaDescription = raw.metaDescription.trim();
    }
  } else if (existing?.metaDescription) {
    preservedFields.push('metaDescription');
  }
  if (metaDescription && (metaDescription.length < 115 || metaDescription.length > 160)) {
    warnings.push(
      `"metaDescription" is ${metaDescription.length} chars (recommended: 115–160 chars).`
    );
  }

  // 12. Body Content (supports contentHtml OR structured contentBlocks / array content) + Sanitization + Headings
  let rawBodyHtml = '';
  const hasContentHtml = raw.contentHtml !== undefined;
  const hasContentBlocks = raw.contentBlocks !== undefined;
  const hasContentArray = Array.isArray(raw.content);
  const hasContentString = typeof raw.content === 'string';

  if (raw.content !== undefined && !hasContentArray && !hasContentString) {
    errors.push('"content" must be either an HTML string or an array of structured content block objects.');
  }

  if (hasContentHtml) {
    if (typeof raw.contentHtml !== 'string' || !raw.contentHtml.trim()) {
      errors.push('"contentHtml" must be a non-empty HTML string.');
    } else {
      rawBodyHtml = raw.contentHtml;
      if (hasContentBlocks || hasContentArray || hasContentString) {
        warnings.push('Multiple body fields supplied; using "contentHtml" as the primary article body.');
      }
    }
  } else if (hasContentBlocks) {
    rawBodyHtml = convertStructuredBlocksToHtml(raw.contentBlocks, 'contentBlocks', errors, warnings);
    if (rawBodyHtml) {
      warnings.push('Converted structured "contentBlocks" into sanitized semantic HTML for the Visual Editor.');
    }
  } else if (hasContentArray) {
    rawBodyHtml = convertStructuredBlocksToHtml(raw.content, 'content', errors, warnings);
    if (rawBodyHtml) {
      warnings.push('Converted structured "content" blocks into sanitized semantic HTML for the Visual Editor.');
    }
  } else if (hasContentString) {
    if (!(raw.content as string).trim()) {
      errors.push('"content" must be a non-empty HTML string.');
    } else {
      rawBodyHtml = raw.content as string;
      warnings.push('Mapped "content" string into the article body ("contentHtml").');
    }
  } else {
    errors.push('Article body is required. Provide "contentHtml" (HTML string) or "contentBlocks" (structured JSON block array).');
  }

  let contentHtml = '';
  if (rawBodyHtml) {
    const sanitized = unwrapEditorialTables(sanitizeArticleHtml(rawBodyHtml));
    if (/<script\b|<iframe\b|\bon[a-z]+\s*=|\sstyle\s*=/i.test(rawBodyHtml)) {
      warnings.push('Sanitized disallowed HTML tags, inline styles, or event attributes from the imported article body.');
    }
    contentHtml = sanitized;
  }

  const extracted = extractAndEnsureHeadings(contentHtml);
  contentHtml = extracted.html;

  let headings: HeadingItem[] = extracted.headings;
  if (raw.headings !== undefined) {
    if (!Array.isArray(raw.headings)) {
      errors.push('"headings" must be an array of { id, text, level } objects where level is 2 or 3.');
    } else {
      const parsedHeadings: HeadingItem[] = [];
      raw.headings.forEach((h, idx) => {
        if (!isPlainObject(h)) {
          errors.push(`"headings[${idx}]" must be an object.`);
          return;
        }
        const hText = typeof h.text === 'string' ? h.text.trim() : '';
        const hId = typeof h.id === 'string' && h.id.trim() ? h.id.trim() : slugifyText(hText);
        if (!hText) errors.push(`"headings[${idx}].text" must be a non-empty string.`);
        if (!hId) errors.push(`"headings[${idx}].id" must be a non-empty string.`);
        if (h.level !== 2 && h.level !== 3) {
          errors.push(`"headings[${idx}].level" must strictly be 2 or 3 (<h2> or <h3>).`);
          return;
        }
        if (hText && hId) {
          parsedHeadings.push({ id: hId, text: hText, level: h.level });
        }
      });
      headings = parsedHeadings;
    }
  } else if (headings.length > 0) {
    warnings.push(`Auto-extracted ${headings.length} H2/H3 Table-of-Contents heading(s) from "contentHtml".`);
  }

  const plainWords = contentHtml.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean);
  const wordCount = plainWords.length;
  let readTimeMinutes = Math.max(3, Math.ceil(wordCount / 210));
  if (raw.readTimeMinutes !== undefined) {
    if (
      typeof raw.readTimeMinutes !== 'number' ||
      !Number.isFinite(raw.readTimeMinutes) ||
      raw.readTimeMinutes < 1
    ) {
      errors.push('"readTimeMinutes" must be a positive number (e.g. 6).');
    } else {
      readTimeMinutes = Math.round(raw.readTimeMinutes);
    }
  }

  // 13. Images & Alt Text (preserve existing article images when omitted during an update)
  let featuredImage = existing?.featuredImage || '/images/editorial/about-library-1200.webp';
  if (raw.featuredImage !== undefined) {
    if (typeof raw.featuredImage !== 'string') {
      errors.push('"featuredImage" must be a non-empty string starting with "/images/", "/uploads/media/", or "https://eirvan.com/".');
    } else {
      const check = validateAndNormalizeArticleImageUrl(raw.featuredImage, { allowEmpty: false });
      if (!check.valid) {
        errors.push(`Invalid "featuredImage" ("${raw.featuredImage}"): ${check.error}`);
      } else {
        featuredImage = check.normalized;
      }
    }
  } else if (existing?.featuredImage) {
    preservedFields.push('featuredImage');
  }

  let socialImage: string | undefined =
    raw.socialImage === undefined && existing?.socialImage
      ? existing.socialImage
      : featuredImage === '/images/editorial/about-library-1200.webp'
        ? '/images/editorial/about-library-1200.jpg'
        : undefined;
  if (raw.socialImage !== undefined) {
    if (typeof raw.socialImage !== 'string') {
      errors.push('"socialImage" must be a string starting with "/images/", "/uploads/media/", or "https://eirvan.com/" when provided.');
    } else if (!raw.socialImage.trim()) {
      errors.push('"socialImage" must be a non-empty URL or path when provided (omit the field to fall back to featuredImage).');
    } else {
      const check = validateAndNormalizeArticleImageUrl(raw.socialImage, { allowEmpty: false });
      if (!check.valid) {
        errors.push(`Invalid "socialImage" ("${raw.socialImage}"): ${check.error}`);
      } else {
        socialImage = check.normalized;
      }
    }
  } else if (existing?.socialImage) {
    preservedFields.push('socialImage');
  }

  let imageAlt = existing?.imageAlt || title;
  if (raw.imageAlt !== undefined) {
    if (typeof raw.imageAlt !== 'string') {
      errors.push('"imageAlt" must be a string.');
    } else if (raw.imageAlt.trim()) {
      imageAlt = raw.imageAlt.trim();
    }
  } else if (existing?.imageAlt) {
    preservedFields.push('imageAlt');
  }
  if (imageAlt && imageAlt.length < 15) {
    warnings.push('"imageAlt" is under 15 characters; SEO audit recommends at least 15 descriptive characters.');
  }

  // 14. Tags, Keywords, Focus Topic, Secondary Topics, Previous Slugs, Related IDs
  const parsedTags = normalizeStringArray(raw.tags, 'tags', errors);
  const tags = parsedTags ?? (existing?.tags && existing.tags.length > 0 ? existing.tags : [categoryName]);
  if (raw.tags === undefined && existing?.tags && existing.tags.length > 0) preservedFields.push('tags');

  const parsedTargetKeywords = normalizeStringArray(raw.targetKeywords, 'targetKeywords', errors);
  const targetKeywords = parsedTargetKeywords ?? (existing?.targetKeywords || []);
  if (raw.targetKeywords === undefined && existing?.targetKeywords && existing.targetKeywords.length > 0) {
    preservedFields.push('targetKeywords');
  }

  const parsedSecondaryTopics = normalizeStringArray(raw.secondaryTopics, 'secondaryTopics', errors);
  const secondaryTopics = parsedSecondaryTopics ?? (existing?.secondaryTopics || []);
  if (raw.secondaryTopics === undefined && existing?.secondaryTopics && existing.secondaryTopics.length > 0) {
    preservedFields.push('secondaryTopics');
  }

  const parsedRelatedIds = normalizeStringArray(raw.relatedArticleIds, 'relatedArticleIds', errors);
  const relatedArticleIds = parsedRelatedIds ?? (existing?.relatedArticleIds || []);
  if (raw.relatedArticleIds === undefined && existing?.relatedArticleIds && existing.relatedArticleIds.length > 0) {
    preservedFields.push('relatedArticleIds');
  }

  const rawPreviousSlugs = normalizeStringArray(raw.previousSlugs, 'previousSlugs', errors);
  const previousSlugs = rawPreviousSlugs
    ? rawPreviousSlugs.map(s => s.replace(/^\/+|\/+$/g, '').replace(/^articles?\//i, '').toLowerCase())
    : (existing?.previousSlugs || []);
  if (raw.previousSlugs === undefined && existing?.previousSlugs && existing.previousSlugs.length > 0) {
    preservedFields.push('previousSlugs');
  }

  let focusTopic = existing?.focusTopic || targetKeywords[0] || '';
  if (raw.focusTopic !== undefined) {
    if (typeof raw.focusTopic !== 'string') {
      errors.push('"focusTopic" must be a string.');
    } else {
      focusTopic = raw.focusTopic.trim();
    }
  } else if (existing?.focusTopic) {
    preservedFields.push('focusTopic');
  }

  // 15. Dates (publishedAt, scheduledAt)
  let publishedAt = options.existingArticle?.publishedAt || new Date().toISOString();
  if (raw.publishedAt !== undefined) {
    if (typeof raw.publishedAt !== 'string' || Number.isNaN(Date.parse(raw.publishedAt))) {
      errors.push('"publishedAt" must be a valid ISO-8601 date/timestamp string (e.g. "2026-11-20T09:00:00Z").');
    } else {
      publishedAt = new Date(raw.publishedAt).toISOString();
    }
  } else if (existing?.publishedAt) {
    preservedFields.push('publishedAt');
  }

  let scheduledAt: string | undefined = raw.scheduledAt === undefined ? existing?.scheduledAt : undefined;
  if (raw.scheduledAt !== undefined && raw.scheduledAt !== null && raw.scheduledAt !== '') {
    if (typeof raw.scheduledAt !== 'string' || Number.isNaN(Date.parse(raw.scheduledAt))) {
      errors.push('"scheduledAt" must be a valid ISO-8601 date/timestamp string.');
    } else {
      scheduledAt = new Date(raw.scheduledAt).toISOString();
    }
  } else if (raw.scheduledAt === undefined && existing?.scheduledAt) {
    preservedFields.push('scheduledAt');
  }

  // 16. Primary Sources
  let sources: ArticleSource[] = raw.sources === undefined && existing?.sources ? existing.sources : [];
  if (raw.sources === undefined && existing?.sources && existing.sources.length > 0) {
    preservedFields.push('sources');
  }
  if (raw.sources !== undefined) {
    if (!Array.isArray(raw.sources)) {
      errors.push('"sources" must be an array of primary source objects.');
    } else {
      raw.sources.forEach((src, idx) => {
        if (!isPlainObject(src)) {
          errors.push(`"sources[${idx}]" must be an object.`);
          return;
        }
        const sTitle = typeof src.title === 'string' ? src.title.trim() : '';
        const sPublisher = typeof src.publisher === 'string' ? src.publisher.trim() : '';
        const sUrl = typeof src.url === 'string' ? src.url.trim() : '';

        if (!sTitle) errors.push(`"sources[${idx}].title" is required.`);
        if (!sPublisher) errors.push(`"sources[${idx}].publisher" is required.`);
        if (!sUrl || !/^https?:\/\/.+/i.test(sUrl)) {
          errors.push(`"sources[${idx}].url" must be a valid http(s):// URL.`);
        }

        let dateStatus: ArticleSource['dateStatus'] | undefined;
        if (src.dateStatus !== undefined) {
          if (
            typeof src.dateStatus !== 'string' ||
            !VALID_SOURCE_DATE_STATUSES.includes(src.dateStatus as 'published' | 'undated-evergreen')
          ) {
            errors.push(
              `"sources[${idx}].dateStatus" must strictly be "published" or "undated-evergreen".`
            );
          } else {
            dateStatus = src.dateStatus as 'published' | 'undated-evergreen';
          }
        }

        if (sTitle && sPublisher && /^https?:\/\/.+/i.test(sUrl)) {
          sources.push({
            title: sTitle,
            publisher: sPublisher,
            url: sUrl,
            ...(typeof src.year === 'string' && src.year.trim() ? { year: src.year.trim() } : {}),
            ...(typeof src.publishedDate === 'string' && src.publishedDate.trim()
              ? { publishedDate: src.publishedDate.trim() }
              : {}),
            ...(dateStatus ? { dateStatus } : {}),
            ...(typeof src.accessedAt === 'string' && src.accessedAt.trim()
              ? { accessedAt: src.accessedAt.trim() }
              : {})
          });
        }
      });
    }
  }
  if (sources.length === 0) {
    warnings.push('No cited primary "sources" supplied; at least 1 primary source is required before editorial approval.');
  }

  // 17. FAQs
  let faqs: FAQItem[] = raw.faqs === undefined && existing?.faqs ? existing.faqs : [];
  if (raw.faqs === undefined && existing?.faqs && existing.faqs.length > 0) {
    preservedFields.push('faqs');
  }
  if (raw.faqs !== undefined) {
    if (!Array.isArray(raw.faqs)) {
      errors.push('"faqs" must be an array of { question, answer } objects.');
    } else {
      faqs = [];
      raw.faqs.forEach((f, idx) => {
        if (!isPlainObject(f)) {
          errors.push(`"faqs[${idx}]" must be an object.`);
          return;
        }
        const q = typeof f.question === 'string' ? f.question.trim() : '';
        const a = typeof f.answer === 'string' ? f.answer.trim() : '';
        if (!q) errors.push(`"faqs[${idx}].question" must be a non-empty string.`);
        if (!a) errors.push(`"faqs[${idx}].answer" must be a non-empty string.`);
        if (q && a) {
          faqs.push({ question: q, answer: a });
        }
      });
    }
  }

  // 18. Changelog
  let changelog: ArticleChangelogEntry[] =
    raw.changelog === undefined && existing?.changelog ? existing.changelog : [];
  if (raw.changelog === undefined && existing?.changelog && existing.changelog.length > 0) {
    preservedFields.push('changelog');
  }
  if (raw.changelog !== undefined) {
    if (!Array.isArray(raw.changelog)) {
      errors.push('"changelog" must be an array of { date, note } objects.');
    } else {
      changelog = [];
      raw.changelog.forEach((entry, idx) => {
        if (!isPlainObject(entry)) {
          errors.push(`"changelog[${idx}]" must be an object.`);
          return;
        }
        const d = typeof entry.date === 'string' ? entry.date.trim() : '';
        const n = typeof entry.note === 'string' ? entry.note.trim() : '';
        if (!d || Number.isNaN(Date.parse(d))) {
          errors.push(`"changelog[${idx}].date" must be a valid date string (recommended: "YYYY-MM-DD").`);
        }
        if (!n) {
          errors.push(`"changelog[${idx}].note" must be a non-empty string.`);
        }
        if (d && !Number.isNaN(Date.parse(d)) && n) {
          changelog.push({ date: d, note: n });
        }
      });
    }
  }

  // 19. Interactive Tools (optional)
  let tools: ArticleInteractiveTool[] = raw.tools === undefined && existing?.tools ? existing.tools : [];
  if (raw.tools === undefined && existing?.tools && existing.tools.length > 0) {
    preservedFields.push('tools');
  }
  if (raw.tools !== undefined) {
    if (!Array.isArray(raw.tools)) {
      errors.push('"tools" must be an array of interactive tool objects.');
    } else {
      if (raw.tools.length > MAX_TOOLS_PER_ARTICLE) {
        errors.push(`"tools" cannot exceed ${MAX_TOOLS_PER_ARTICLE} interactive tools per article.`);
      }
      const normalizedTools = normalizeArticleTools(raw.tools);
      raw.tools.slice(0, MAX_TOOLS_PER_ARTICLE).forEach((item, idx) => {
        if (!isPlainObject(item)) {
          errors.push(`"tools[${idx}]" must be an object.`);
          return;
        }
        const draftErrs = validateInteractiveToolDraft(item as Partial<ArticleInteractiveTool>);
        draftErrs.forEach(msg => errors.push(`"tools[${idx}]": ${msg}`));
      });
      tools = normalizedTools;
    }
  }

  // 20. Private editorialNotes (stored separately in /articlePrivate/{id} on Save)
  let editorialNotes = '';
  if (raw.editorialNotes !== undefined) {
    if (typeof raw.editorialNotes !== 'string') {
      errors.push('"editorialNotes" must be a string.');
    } else {
      editorialNotes = raw.editorialNotes.trim();
    }
  }

  if (existing && preservedFields.length > 0) {
    warnings.push(
      `Preserved existing article field(s) omitted from JSON: [${preservedFields.join(', ')}].`
    );
  }

  if (errors.length > 0) {
    return {
      success: false,
      errors,
      warnings
    };
  }

  const effectiveId =
    options.existingArticle?.id || options.currentDraftId || `art-${Date.now()}`;
  const effectiveViews = options.existingArticle?.views ?? 0;

  const mappedForm: Partial<Article> = {
    id: effectiveId,
    title,
    slug,
    canonicalUrl,
    metaTitle,
    metaDescription,
    summary,
    contentHtml,
    category: selectedHub.name,
    topicCluster,
    tags,
    targetKeywords,
    focusTopic,
    secondaryTopics,
    previousSlugs,
    relatedArticleIds,
    author: {
      name: selectedAuthor.name,
      role: selectedAuthor.role,
      avatar: selectedAuthor.avatar,
      slug: selectedAuthor.slug,
      bio: selectedAuthor.shortBio,
      verified: selectedAuthor.verified
    },
    articleType,
    robotsDirective,
    searchIntent,
    status,
    aiAssisted,
    isFeatured,
    isTrending,
    publishedAt,
    updatedAt: new Date().toISOString(),
    ...(scheduledAt ? { scheduledAt } : {}),
    readTimeMinutes,
    featuredImage,
    ...(socialImage ? { socialImage } : {}),
    imageAlt,
    headings,
    faqs,
    sources,
    changelog,
    ...(tools.length > 0 ? { tools } : {}),
    editorialNotes,
    // Strictly clear any editorial approval sign-off so imported content must be reviewed & approved by signed-in Admin
    humanReviewed: false,
    reviewedAt: undefined,
    reviewedRevisionHash: undefined,
    approval: undefined,
    reviewer: undefined,
    views: effectiveViews
  };

  return {
    success: true,
    mappedForm,
    errors: [],
    warnings,
    summary: {
      title,
      slug,
      category: selectedHub.name,
      topicCluster,
      authorName: selectedAuthor.name,
      status,
      wordCount,
      readTimeMinutes,
      sourcesCount: sources.length,
      faqsCount: faqs.length,
      headingsCount: headings.length,
      changelogCount: changelog.length,
      ...(tools.length > 0 ? { toolsCount: tools.length } : {})
    }
  };
}

export const JSON_MAKER_PROMPT = `You are producing a single valid JSON object ready for direct import into EIRVAN Publisher Studio (Story Composer -> Import JSON).

STRICT OUTPUT RULES:
1. Output ONLY raw valid JSON (no trailing commas, no comments, no prose outside the JSON).
2. Required fields: "title" (non-empty string) and ONE body field: "contentHtml" (semantic HTML string) OR "contentBlocks" (structured JSON block array). Do NOT invent undocumented top-level keys (every unknown key triggers an import warning).
3. Supported top-level keys:
   title, slug, canonicalUrl, metaTitle, metaDescription, summary, category, topicCluster, author, status, articleType, robotsDirective, searchIntent, aiAssisted, isFeatured, isTrending, featuredImage, socialImage, imageAlt, contentHtml, contentBlocks, content, headings, sources, faqs, changelog, tags, targetKeywords, focusTopic, secondaryTopics, previousSlugs, relatedArticleIds, publishedAt, scheduledAt, readTimeMinutes, tools, editorialNotes.
4. Protected/system keys — NEVER include:
   approval, humanReviewed, reviewedAt, reviewedRevisionHash, reviewer, views, reactions, isBookmarked, id.

CANONICAL SELECTOR VALUES (STRICT):
5. "category" (exact name or slug) and matching "topicCluster" (pick EXACTLY ONE cluster belonging to the chosen category):
   - "Technology": "Web Hosting & Cloud" | "Performance & Security" | "Applied AI & Software"
   - "Business": "Digital Strategy" | "Operations & Pricing" | "Market Infrastructure"
   - "Lifestyle": "Mindfulness & Reflection" | "Wellbeing Research" | "Daily Routines"
   - "Education": "IELTS Scoring & Prep" | "UK Online Courses" | "Study Planning"
   - "News": "Tech & Platform Shifts" | "Education & Policy" | "Industry Standards"
6. "author" (name, slug, or id — strictly 1 of the 6 masthead authors; no "Dr." prefixes):
   - "Evelyn Vance" ("evelyn-vance" / "auth-001")
   - "Marcus Sterling" ("marcus-sterling" / "auth-002")
   - "Clara Thorne" ("clara-thorne" / "auth-003")
   - "Aris Thorne" ("aris-thorne" / "auth-004")
   - "Elena Rostova" ("elena-rostova" / "auth-005")
   - "EIRVAN Editorial Desk" ("editorial-desk" / "auth-006")
7. Other strict enums & booleans:
   - "status": "draft" (recommended) | "in_review" (setting "approved", "scheduled", or "published" auto-stages as "in_review" pending live admin sign-off) | "archived"
   - "articleType": "Article" | "BlogPosting" | "NewsArticle"
   - "robotsDirective": "index, follow" | "noindex, follow"
   - "searchIntent": "informational" | "commercial" | "navigational" | "transactional"
   - "aiAssisted", "isFeatured", "isTrending": strict JSON booleans (true or false only)
   - "headings" (optional — auto-extracted from H2/H3 when omitted): [{ "id": "kebab-id", "text": "Heading", "level": 2 | 3 }]
   - "slug": lowercase kebab-case (/^[a-z0-9]+(?:-[a-z0-9]+)*$/); "canonicalUrl": "https://eirvan.com/articles/<slug>"

IMAGE URL ALLOWLIST (CRITICAL):
8. "featuredImage", "socialImage", and any inline image "src" MUST be:
   - Root-relative "/images/..." or "/uploads/media/..." (modern uploads use "/uploads/media/{YYYY}/{MM}/{filename}"), OR
   - Same-site HTTPS "https://eirvan.com/images/..." or "https://eirvan.com/uploads/media/..." ("www.eirvan.com" is canonicalized to "eirvan.com").
   - NEVER use arbitrary external image hosts, "http://", "javascript:", "data:", "vbscript:", "file:", "blob:", protocol-relative "//...", ".." traversal, credentials, custom ports, spaces, or bare "#" fragments.
   - Always include descriptive "imageAlt" (>= 15 characters).

BODY FORMATTING, CONTENT BLOCKS & PREMIUM EDITORIAL TABLES:
9. Option A — "contentBlocks" (preferred structured format; converted to sanitized semantic HTML in the Visual Editor). Supported block types ONLY:
   - { "type": "heading", "level": 2 | 3 | 4, "text": "Section Title", "id": "optional-kebab-id" }
   - { "type": "paragraph", "text": "Plain text" } OR { "type": "paragraph", "html": "Inline safe HTML with <a href=\\"/articles/...\\">links</a>, <strong>, <em>" }
   - { "type": "list", "ordered": false, "items": ["Plain text item 1", "Plain text item 2"] }
   - { "type": "blockquote", "text": "Quoted text", "citation": "Optional source" } (alias: "quote")
   - { "type": "image", "src": "/images/...", "alt": "Descriptive alt (>= 15 chars)", "caption": "Optional caption" }
   - { "type": "code", "code": "snippet", "language": "ts" }
   - { "type": "table", "caption": "Optional concise title", "headers": ["Column A", "Column B"], "rows": [["Value A", "Value B"]], "footer": ["Optional", "Totals"] } (cell values: string, number, or boolean only)
   - { "type": "divider" } (alias: "hr")
   Note: "list.items", "blockquote.text", "heading.text", "paragraph.text", "table.headers", and "table.rows" are HTML-escaped plain text. Use "paragraph.html" or "contentHtml" when inline links/bold/italic are needed.
10. Option B — "contentHtml" (semantic HTML string; "content" is also accepted as an HTML string or block array alias):
    - Use <h2> and <h3> headings ONLY (never <h1>; embedded <h1> tags are demoted to <h2>).
    - No inline CSS style="...", no <script>, <style>, <iframe>, <form>, <input>, <button>, or on* event handlers.
    - Include at least 1 internal link using canonical paths (e.g. "/editorial-policy", "/category/technology", "/articles/<slug>"; NEVER legacy "/article/<slug>").
    - For tables, output clean semantic HTML ONLY:
      <table><caption>Concise Title</caption><thead><tr><th scope="col">Column A</th><th scope="col">Column B</th></tr></thead><tbody><tr><td>Value</td><td>Value</td></tr></tbody></table>
    - Do NOT wrap <table> in custom scroll <div> elements — EIRVAN automatically wraps tables in .editorial-table-wrap for responsive horizontal scrolling and Premium Editorial styling (light & dark modes).
    - For inline figures use: <figure><img src="/images/..." alt="..." loading="lazy" decoding="async" /><figcaption>Caption</figcaption></figure>.

SEO, SOURCES & OPTIONAL FIELDS:
11. "metaTitle": 35–65 chars. "metaDescription": 115–160 chars. "summary": concise 1–2 sentence editorial deck. Body depth: >= 450 words and >= 2 <h2> headings for A+ SEO score.
12. "sources" (>= 1 required before admin approval/publishing):
    [{ "title": "...", "publisher": "...", "url": "https://...", "year": "2026", "publishedDate": "YYYY-MM-DD", "dateStatus": "published" | "undated-evergreen", "accessedAt": "YYYY-MM-DD" }]
13. Optional metadata: "tags" (string[]), "targetKeywords" (string[]), "focusTopic" (string), "secondaryTopics" (string[]), "previousSlugs" (string[]), "relatedArticleIds" (string[]), "publishedAt" (ISO-8601), "scheduledAt" (ISO-8601), "readTimeMinutes" (positive integer), "faqs" ([{ "question", "answer" }]), "changelog" ([{ "date": "YYYY-MM-DD", "note" }]), "editorialNotes" (private admin memo saved to /articlePrivate/{id}).
14. Optional "tools" (max 2 interactive tools per article):
    [{ "id": "kebab-id", "title": "...", "description": "...", "instructions": "optional", "html": "...", "css": "...", "js": "...", "position": "top" | "after-intro" | "middle" | "after-heading" | "before-sources" | "bottom", "headingId": "optional-when-after-heading", "isEnabled": true }]

UPDATING AN EXISTING ARTICLE:
15. When editing an existing article in Story Composer, OMIT any optional metadata you do NOT want to overwrite. Story Composer automatically preserves omitted optional fields (slug, category, topicCluster, author, articleType, robotsDirective, searchIntent, aiAssisted, isFeatured, isTrending, summary, metaTitle, metaDescription, tags, targetKeywords, secondaryTopics, relatedArticleIds, previousSlugs, focusTopic, publishedAt, scheduledAt, sources, faqs, changelog, tools, featuredImage, socialImage, imageAlt, editorialNotes) as well as document id and live views. Prior editorial approval is ALWAYS cleared on import and must be re-signed by a live administrator.`;

export const SAMPLE_IMPORT_ARTICLE_JSON = JSON.stringify(
  {
    title: 'Co-Packaged Silicon Photonics for Sub-Watt Datacenter Interconnects',
    metaTitle: 'Co-Packaged Silicon Photonics for Low-Power AI Interconnects',
    slug: 'co-packaged-silicon-photonics-sub-watt-interconnects',
    category: 'Technology',
    topicCluster: 'Web Hosting & Cloud',
    author: 'Evelyn Vance',
    status: 'draft',
    articleType: 'Article',
    robotsDirective: 'index, follow',
    searchIntent: 'informational',
    aiAssisted: false,
    isFeatured: false,
    isTrending: false,
    metaDescription:
      'Technical analysis of co-packaged optical engines reducing datacenter SerDes energy below 2 pJ/bit compared to copper retimers.',
    summary:
      'An architectural evaluation of co-packaged silicon photonics, laser thermal budgets, and link energy per bit across next-generation AI clusters.',
    featuredImage: '/images/articles/photonic-supercomputing-1200.webp',
    socialImage: '/images/articles/photonic-supercomputing-1200.jpg',
    imageAlt: 'Co-packaged silicon photonics optical waveguide wafer architecture diagram',
    tags: ['Silicon Photonics', 'Interconnects', 'Datacenter Hardware'],
    targetKeywords: ['co-packaged silicon photonics', 'optical interconnects', 'sub-watt serdes'],
    focusTopic: 'co-packaged silicon photonics',
    secondaryTopics: ['Co-Packaged Optics', 'Waveguide Thermal Tuning'],
    previousSlugs: [],
    contentHtml:
      '<h2 id="copper-wall">Copper Attenuation Limits Past 224G PAM4</h2><p>At 224 Gbps per lane, electrical PCB traces face severe skin-effect and dielectric insertion losses that require power-hungry DSP retimers within inches of the switch ASIC. See our <a href="/editorial-policy">editorial sourcing methodology</a> for how interconnect benchmarks are validated.</p><h3 id="energy-per-bit">Energy-Per-Bit Scaling Thresholds</h3><p>Co-packaged optical engines relocate optical modulation directly onto the organic package substrate, cutting electrical reach to a few millimeters and lowering total link energy below 2 picojoules per bit.</p><table><caption>Interconnect Architecture Energy &amp; Reach Comparison</caption><thead><tr><th scope="col">Architecture</th><th scope="col">Typical Reach</th><th scope="col">Link Energy (pJ/bit)</th><th scope="col">Primary Trade-Off</th></tr></thead><tbody><tr><td>Direct-Attach Copper (DAC)</td><td>&lt; 2 m</td><td>4.5–6.0</td><td>Low cost, tight airflow and reach limits</td></tr><tr><td>Pluggable Optics (OSFP)</td><td>100 m–2 km</td><td>12.0–15.0</td><td>Easy field servicing, higher DSP power</td></tr><tr><td>Co-Packaged Optics (CPO)</td><td>100 m–2 km</td><td>1.8–3.2</td><td>Lowest energy, complex thermal packaging</td></tr></tbody></table><h2 id="thermal-budget">Laser Coupling &amp; Thermal Constraints</h2><p>Micro-ring modulators remain sensitive to die temperature drift, making external continuous-wave laser sources and closed-loop thermal tuning essential for production yield.</p>',
    sources: [
      {
        title: 'IEEE ISSCC Optical Interconnect Energy Benchmarks',
        publisher: 'IEEE Solid-State Circuits Society',
        url: 'https://ieeexplore.ieee.org/',
        year: '2026',
        publishedDate: '2026-02-18',
        dateStatus: 'published',
        accessedAt: '2026-11-20'
      }
    ],
    faqs: [
      {
        question: 'Why does co-packaged optics save power over pluggable transceivers?',
        answer:
          'Co-packaged optics eliminates long copper traces and intermediate DSP retimer hops by placing the optical modulator directly adjacent to the switch silicon.'
      }
    ],
    changelog: [
      {
        date: '2026-11-20',
        note: 'Initial technical draft imported for editorial review.'
      }
    ],
    editorialNotes: 'Verify ISSCC table 4 energy figures against final PDF before signing off.'
  },
  null,
  2
);
