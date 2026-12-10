export interface HtmlTextSegment {
  rawStart: number;
  rawEnd: number;
  rawText: string;
  decodedText: string;
  /** Maps decodedText char index i -> [rawStartInHtml, rawEndInHtml] */
  charRawRanges: Array<[number, number]>;
}

export interface HtmlFindMatch {
  index: number;
  rawStart: number;
  rawEnd: number;
  rawMatchedText: string;
  matchedText: string;
  snippetBefore: string;
  snippetAfter: string;
}

export interface HtmlFindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™'
};

const WORD_CHAR_REGEX = /[\p{L}\p{N}_]/u;

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && WORD_CHAR_REGEX.test(ch));
}

function decodeHtmlEntityWithRanges(
  rawSegment: string,
  segmentOffsetInHtml: number
): { decodedText: string; charRawRanges: Array<[number, number]> } {
  const chars: string[] = [];
  const charRawRanges: Array<[number, number]> = [];
  let i = 0;

  while (i < rawSegment.length) {
    if (rawSegment[i] === '&') {
      const semicolonIdx = rawSegment.indexOf(';', i + 1);
      if (semicolonIdx > i + 1 && semicolonIdx - i <= 12) {
        const entityBody = rawSegment.slice(i + 1, semicolonIdx);
        let decoded: string | null = null;

        if (entityBody.startsWith('#x') || entityBody.startsWith('#X')) {
          const code = Number.parseInt(entityBody.slice(2), 16);
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            decoded = String.fromCodePoint(code);
          }
        } else if (entityBody.startsWith('#')) {
          const code = Number.parseInt(entityBody.slice(1), 10);
          if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
            decoded = String.fromCodePoint(code);
          }
        } else {
          const lower = entityBody.toLowerCase();
          if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)) {
            decoded = NAMED_HTML_ENTITIES[lower];
          }
        }

        if (decoded !== null) {
          const rawStart = segmentOffsetInHtml + i;
          const rawEnd = segmentOffsetInHtml + semicolonIdx + 1;
          for (let k = 0; k < decoded.length; k++) {
            chars.push(decoded[k]);
            charRawRanges.push([rawStart, rawEnd]);
          }
          i = semicolonIdx + 1;
          continue;
        }
      }
    }

    const rawStart = segmentOffsetInHtml + i;
    chars.push(rawSegment[i]);
    charRawRanges.push([rawStart, rawStart + 1]);
    i += 1;
  }

  return { decodedText: chars.join(''), charRawRanges };
}

/**
 * Scans an HTML tag starting at `<` (index `start`), respecting quoted attributes
 * so characters like `>` inside `alt="a > b"` never split a tag prematurely.
 */
function findTagEnd(html: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start + 1; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i + 1;
    }
  }
  return html.length;
}

/**
 * Tokenizes raw article HTML into visible HTML text-node segments ONLY.
 * Tags, attributes, comments, CDATA, `<script>`, and `<style>` blocks are skipped
 * so Find & Replace can never corrupt headings, links, images, lists, or markup.
 */
export function extractHtmlTextSegments(html: string): HtmlTextSegment[] {
  if (!html) return [];
  const segments: HtmlTextSegment[] = [];
  let cursor = 0;
  let textStart = 0;

  const pushTextSlice = (endIdx: number) => {
    if (endIdx <= textStart) return;
    const rawText = html.slice(textStart, endIdx);
    const { decodedText, charRawRanges } = decodeHtmlEntityWithRanges(rawText, textStart);
    if (decodedText.length > 0) {
      segments.push({
        rawStart: textStart,
        rawEnd: endIdx,
        rawText,
        decodedText,
        charRawRanges
      });
    }
  };

  while (cursor < html.length) {
    if (html[cursor] === '<') {
      const nextSlice = html.slice(cursor, cursor + 12).toLowerCase();

      // HTML Comment
      if (html.startsWith('<!--', cursor)) {
        pushTextSlice(cursor);
        const closeComment = html.indexOf('-->', cursor + 4);
        cursor = closeComment >= 0 ? closeComment + 3 : html.length;
        textStart = cursor;
        continue;
      }

      // CDATA
      if (html.startsWith('<![CDATA[', cursor)) {
        pushTextSlice(cursor);
        const closeCdata = html.indexOf(']]>', cursor + 9);
        cursor = closeCdata >= 0 ? closeCdata + 3 : html.length;
        textStart = cursor;
        continue;
      }

      // Skip raw script/style blocks safely if any exist
      if (/^<script\b/i.test(nextSlice)) {
        pushTextSlice(cursor);
        const closeTag = html.slice(cursor).search(/<\/script\s*>/i);
        if (closeTag >= 0) {
          const endBracket = html.indexOf('>', cursor + closeTag);
          cursor = endBracket >= 0 ? endBracket + 1 : html.length;
        } else {
          cursor = findTagEnd(html, cursor);
        }
        textStart = cursor;
        continue;
      }

      if (/^<style\b/i.test(nextSlice)) {
        pushTextSlice(cursor);
        const closeTag = html.slice(cursor).search(/<\/style\s*>/i);
        if (closeTag >= 0) {
          const endBracket = html.indexOf('>', cursor + closeTag);
          cursor = endBracket >= 0 ? endBracket + 1 : html.length;
        } else {
          cursor = findTagEnd(html, cursor);
        }
        textStart = cursor;
        continue;
      }

      // Standard opening/closing/self-closing/doctype tag
      const afterLt = html[cursor + 1];
      if (afterLt && /[a-zA-Z!/ ?]/.test(afterLt)) {
        pushTextSlice(cursor);
        cursor = findTagEnd(html, cursor);
        textStart = cursor;
        continue;
      }
    }

    cursor += 1;
  }

  pushTextSlice(html.length);
  return segments;
}

/**
 * Escapes `<`, `>`, and `&` when writing plain text into an HTML text node
 * so replacements like "R&D < 5%" never produce broken HTML markup.
 */
export function escapeTextForHtmlNode(plainText: string): string {
  return plainText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Finds all text-node matches inside article HTML without matching inside tags or attributes.
 * Runs in O(N) linear time for smooth performance on long articles.
 */
export function findHtmlTextMatches(
  html: string,
  query: string,
  options: HtmlFindOptions
): HtmlFindMatch[] {
  if (!query || !html) return [];

  const segments = extractHtmlTextSegments(html);
  const matches: HtmlFindMatch[] = [];
  const needle = options.caseSensitive ? query : query.toLowerCase();
  if (!needle) return [];

  const queryStartsWithWord = isWordChar(needle[0]);
  const queryEndsWithWord = isWordChar(needle[needle.length - 1]);

  for (const seg of segments) {
    const haystack = options.caseSensitive ? seg.decodedText : seg.decodedText.toLowerCase();
    let searchFrom = 0;

    while (searchFrom <= haystack.length - needle.length) {
      const idx = haystack.indexOf(needle, searchFrom);
      if (idx < 0) break;

      const endIdx = idx + needle.length;
      let validBoundary = true;

      if (options.wholeWord) {
        const prevChar = idx > 0 ? seg.decodedText[idx - 1] : undefined;
        const nextChar = endIdx < seg.decodedText.length ? seg.decodedText[endIdx] : undefined;
        if (queryStartsWithWord && isWordChar(prevChar)) {
          validBoundary = false;
        }
        if (validBoundary && queryEndsWithWord && isWordChar(nextChar)) {
          validBoundary = false;
        }
      }

      if (validBoundary) {
        const rawStart = seg.charRawRanges[idx][0];
        const rawEnd = seg.charRawRanges[endIdx - 1][1];
        const beforeSlice = seg.decodedText.slice(Math.max(0, idx - 36), idx);
        const afterSlice = seg.decodedText.slice(endIdx, Math.min(seg.decodedText.length, endIdx + 36));

        matches.push({
          index: matches.length,
          rawStart,
          rawEnd,
          rawMatchedText: html.slice(rawStart, rawEnd),
          matchedText: seg.decodedText.slice(idx, endIdx),
          snippetBefore: beforeSlice.replace(/\s+/g, ' '),
          snippetAfter: afterSlice.replace(/\s+/g, ' ')
        });
        searchFrom = endIdx;
      } else {
        searchFrom = idx + 1;
      }
    }
  }

  return matches;
}

/**
 * Replaces a single matched text-node range inside `html`, safely encoding any HTML metacharacters.
 */
export function replaceSingleHtmlTextMatch(
  html: string,
  match: HtmlFindMatch,
  replacementPlainText: string
): {
  nextHtml: string;
  replacementStart: number;
  replacementEnd: number;
} {
  const safeReplacement = escapeTextForHtmlNode(replacementPlainText);
  const nextHtml =
    html.slice(0, match.rawStart) + safeReplacement + html.slice(match.rawEnd);
  return {
    nextHtml,
    replacementStart: match.rawStart,
    replacementEnd: match.rawStart + safeReplacement.length
  };
}

/**
 * Replaces all matched text-node occurrences inside `html` in one safe reverse-offset pass
 * so HTML structure, headings, attributes, links, and media embeds stay intact.
 */
export function replaceAllHtmlTextMatches(
  html: string,
  query: string,
  replacementPlainText: string,
  options: HtmlFindOptions
): {
  nextHtml: string;
  replacedCount: number;
} {
  const matches = findHtmlTextMatches(html, query, options);
  if (matches.length === 0) {
    return { nextHtml: html, replacedCount: 0 };
  }

  const safeReplacement = escapeTextForHtmlNode(replacementPlainText);
  const parts: string[] = [];
  let cursor = 0;

  for (const m of matches) {
    parts.push(html.slice(cursor, m.rawStart));
    parts.push(safeReplacement);
    cursor = m.rawEnd;
  }
  parts.push(html.slice(cursor));

  return {
    nextHtml: parts.join(''),
    replacedCount: matches.length
  };
}

export interface HtmlTagMatch {
  index: number;
  tagName: string;
  rawStart: number;
  rawEnd: number;
  openTagStart: number;
  openTagEnd: number;
  openTagNameStart: number;
  openTagNameEnd: number;
  closeTagStart: number | null;
  closeTagEnd: number | null;
  closeTagNameStart: number | null;
  closeTagNameEnd: number | null;
  openTagSnippet: string;
  innerPreview: string;
  hasClosingTag: boolean;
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

const DISALLOWED_REPLACEMENT_HTML_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'base'
]);

const VALID_TAG_NAME_REGEX = /^[a-zA-Z][a-zA-Z0-9-]*$/;

/**
 * Normalizes user input such as "h2", "H2", "<h2>", or "</h2>" into a lowercase
 * HTML tag identifier ("h2"), returning null if the input is empty or invalid.
 */
export function normalizeHtmlTagQuery(raw: string): string | null {
  let trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('<')) {
    trimmed = trimmed.slice(1).trim();
  }
  if (trimmed.startsWith('/')) {
    trimmed = trimmed.slice(1).trim();
  }
  if (trimmed.endsWith('>')) {
    trimmed = trimmed.slice(0, -1).trim();
  }
  if (trimmed.endsWith('/')) {
    trimmed = trimmed.slice(0, -1).trim();
  }
  // If user pasted `<h2 class="...">`, take the tag token before whitespace
  const firstToken = trimmed.split(/\s+/)[0] || '';
  if (!VALID_TAG_NAME_REGEX.test(firstToken)) {
    return null;
  }
  return firstToken.toLowerCase();
}

export function validateReplacementHtmlTag(raw: string): {
  tag: string | null;
  error: string | null;
} {
  if (!(raw || '').trim()) {
    return { tag: null, error: null };
  }
  const normalized = normalizeHtmlTagQuery(raw);
  if (!normalized) {
    return {
      tag: null,
      error: 'Enter a valid HTML tag name (for example: h2, h3, p, strong).'
    };
  }
  if (DISALLOWED_REPLACEMENT_HTML_TAGS.has(normalized)) {
    return {
      tag: null,
      error: `Tag <${normalized}> cannot be used as a replacement target for safety.`
    };
  }
  return { tag: normalized, error: null };
}

function buildTagInnerPreview(html: string, start: number, end: number): string {
  if (end <= start) return '';
  const slice = html.slice(start, Math.min(end, start + 1200));
  const stripped = slice
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= 64) return stripped;
  return `${stripped.slice(0, 61)}...`;
}

/**
 * Finds HTML elements matching `rawTagQuery` (e.g. "h2" or "<h2>"), pairing each opening
 * tag with its matching closing tag so attributes and inner HTML remain intact.
 * Skips comments, CDATA, `<script>`, and `<style>` blocks.
 */
export function findHtmlTagMatches(html: string, rawTagQuery: string): HtmlTagMatch[] {
  const targetTag = normalizeHtmlTagQuery(rawTagQuery);
  if (!html || !targetTag) return [];

  interface OpenTagFrame {
    tagNameLower: string;
    openTagStart: number;
    openTagEnd: number;
    openTagNameStart: number;
    openTagNameEnd: number;
  }

  const stack: OpenTagFrame[] = [];
  const rawMatches: Array<Omit<HtmlTagMatch, 'index'>> = [];

  const pushMatchedFrame = (
    frame: OpenTagFrame,
    closeInfo: {
      closeTagStart: number;
      closeTagEnd: number;
      closeTagNameStart: number;
      closeTagNameEnd: number;
    } | null
  ) => {
    if (frame.tagNameLower !== targetTag) return;
    const rawEnd = closeInfo ? closeInfo.closeTagEnd : frame.openTagEnd;
    const rawOpenSnippet = html.slice(frame.openTagStart, frame.openTagEnd).replace(/\s+/g, ' ');
    const openTagSnippet =
      rawOpenSnippet.length > 48 ? `${rawOpenSnippet.slice(0, 45)}...>` : rawOpenSnippet;

    rawMatches.push({
      tagName: targetTag,
      rawStart: frame.openTagStart,
      rawEnd,
      openTagStart: frame.openTagStart,
      openTagEnd: frame.openTagEnd,
      openTagNameStart: frame.openTagNameStart,
      openTagNameEnd: frame.openTagNameEnd,
      closeTagStart: closeInfo ? closeInfo.closeTagStart : null,
      closeTagEnd: closeInfo ? closeInfo.closeTagEnd : null,
      closeTagNameStart: closeInfo ? closeInfo.closeTagNameStart : null,
      closeTagNameEnd: closeInfo ? closeInfo.closeTagNameEnd : null,
      openTagSnippet,
      innerPreview: closeInfo
        ? buildTagInnerPreview(html, frame.openTagEnd, closeInfo.closeTagStart)
        : '',
      hasClosingTag: Boolean(closeInfo)
    });
  };

  let cursor = 0;
  while (cursor < html.length) {
    if (html[cursor] !== '<') {
      cursor += 1;
      continue;
    }

    // HTML comment
    if (html.startsWith('<!--', cursor)) {
      const closeComment = html.indexOf('-->', cursor + 4);
      cursor = closeComment >= 0 ? closeComment + 3 : html.length;
      continue;
    }

    // CDATA
    if (html.startsWith('<![CDATA[', cursor)) {
      const closeCdata = html.indexOf(']]>', cursor + 9);
      cursor = closeCdata >= 0 ? closeCdata + 3 : html.length;
      continue;
    }

    const afterLt = html[cursor + 1];
    if (!afterLt) break;

    // Doctype / processing instructions
    if (afterLt === '!' || afterLt === '?') {
      cursor = findTagEnd(html, cursor);
      continue;
    }

    // Closing tag `</tagName>`
    if (afterLt === '/') {
      const tagEnd = findTagEnd(html, cursor);
      let nameStart = cursor + 2;
      while (nameStart < tagEnd && /\s/.test(html[nameStart])) {
        nameStart += 1;
      }
      let nameEnd = nameStart;
      while (nameEnd < tagEnd && /[a-zA-Z0-9-]/.test(html[nameEnd])) {
        nameEnd += 1;
      }
      const closeTagLower = html.slice(nameStart, nameEnd).toLowerCase();
      if (closeTagLower) {
        let matchIdx = -1;
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s].tagNameLower === closeTagLower) {
            matchIdx = s;
            break;
          }
        }
        if (matchIdx >= 0) {
          // Close any unclosed inner frames first so nested matches aren't lost
          while (stack.length - 1 > matchIdx) {
            const orphan = stack.pop()!;
            pushMatchedFrame(orphan, null);
          }
          const matched = stack.pop()!;
          pushMatchedFrame(matched, {
            closeTagStart: cursor,
            closeTagEnd: tagEnd,
            closeTagNameStart: nameStart,
            closeTagNameEnd: nameEnd
          });
        }
      }
      cursor = tagEnd;
      continue;
    }

    // Opening tag `<tagName ...>`
    if (/[a-zA-Z]/.test(afterLt)) {
      const nextSlice = html.slice(cursor, cursor + 12).toLowerCase();

      // Skip <script> and <style> blocks safely
      if (/^<script\b/i.test(nextSlice)) {
        const closeIdx = html.slice(cursor).search(/<\/script\s*>/i);
        if (closeIdx >= 0) {
          const endBracket = html.indexOf('>', cursor + closeIdx);
          cursor = endBracket >= 0 ? endBracket + 1 : html.length;
        } else {
          cursor = findTagEnd(html, cursor);
        }
        continue;
      }
      if (/^<style\b/i.test(nextSlice)) {
        const closeIdx = html.slice(cursor).search(/<\/style\s*>/i);
        if (closeIdx >= 0) {
          const endBracket = html.indexOf('>', cursor + closeIdx);
          cursor = endBracket >= 0 ? endBracket + 1 : html.length;
        } else {
          cursor = findTagEnd(html, cursor);
        }
        continue;
      }

      const tagEnd = findTagEnd(html, cursor);
      const nameStart = cursor + 1;
      let nameEnd = nameStart;
      while (nameEnd < tagEnd && /[a-zA-Z0-9-]/.test(html[nameEnd])) {
        nameEnd += 1;
      }
      const tagNameLower = html.slice(nameStart, nameEnd).toLowerCase();
      const rawTagText = html.slice(cursor, tagEnd);
      const isSelfClosing =
        VOID_HTML_TAGS.has(tagNameLower) || /\/\s*>$/.test(rawTagText);

      const frame: OpenTagFrame = {
        tagNameLower,
        openTagStart: cursor,
        openTagEnd: tagEnd,
        openTagNameStart: nameStart,
        openTagNameEnd: nameEnd
      };

      if (isSelfClosing) {
        pushMatchedFrame(frame, null);
      } else {
        stack.push(frame);
      }
      cursor = tagEnd;
      continue;
    }

    cursor += 1;
  }

  // Emit any remaining unclosed openers matching targetTag
  while (stack.length > 0) {
    const remaining = stack.pop()!;
    pushMatchedFrame(remaining, null);
  }

  rawMatches.sort((a, b) => a.openTagStart - b.openTagStart);
  return rawMatches.map((m, idx) => ({ ...m, index: idx }));
}

function applyTagNameReplacements(
  html: string,
  ranges: Array<{ start: number; end: number }>,
  replacementTag: string
): string {
  if (ranges.length === 0) return html;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const parts: string[] = [];
  let cursor = 0;

  for (const range of sorted) {
    if (range.start < cursor) continue;
    parts.push(html.slice(cursor, range.start));
    parts.push(replacementTag);
    cursor = range.end;
  }
  parts.push(html.slice(cursor));
  return parts.join('');
}

/**
 * Converts a single matched HTML element (both opening and matching closing tag)
 * into `replacementTagRaw`, preserving all attributes and inner HTML.
 */
export function replaceSingleHtmlTagMatch(
  html: string,
  match: HtmlTagMatch,
  replacementTagRaw: string
): {
  nextHtml: string;
  selectionStart: number;
  selectionEnd: number;
} | null {
  const { tag: replacementTag, error } = validateReplacementHtmlTag(replacementTagRaw);
  if (!replacementTag || error) return null;

  const ranges: Array<{ start: number; end: number }> = [
    { start: match.openTagNameStart, end: match.openTagNameEnd }
  ];
  if (match.closeTagNameStart !== null && match.closeTagNameEnd !== null) {
    ranges.push({ start: match.closeTagNameStart, end: match.closeTagNameEnd });
  }

  const nextHtml = applyTagNameReplacements(html, ranges, replacementTag);
  const openDelta = replacementTag.length - (match.openTagNameEnd - match.openTagNameStart);
  const closeDelta =
    match.closeTagNameStart !== null && match.closeTagNameEnd !== null
      ? replacementTag.length - (match.closeTagNameEnd - match.closeTagNameStart)
      : 0;

  return {
    nextHtml,
    selectionStart: match.openTagStart,
    selectionEnd: Math.max(match.openTagStart, match.rawEnd + openDelta + closeDelta)
  };
}

/**
 * Converts all matched HTML elements (`rawFindTag` -> `replacementTagRaw`) across `html`
 * in one linear pass, handling nested tags cleanly while preserving attributes and inner content.
 */
export function replaceAllHtmlTagMatches(
  html: string,
  rawFindTag: string,
  replacementTagRaw: string
): {
  nextHtml: string;
  replacedCount: number;
} {
  const { tag: replacementTag, error } = validateReplacementHtmlTag(replacementTagRaw);
  if (!replacementTag || error) {
    return { nextHtml: html, replacedCount: 0 };
  }

  const matches = findHtmlTagMatches(html, rawFindTag);
  if (matches.length === 0) {
    return { nextHtml: html, replacedCount: 0 };
  }

  const ranges: Array<{ start: number; end: number }> = [];
  for (const m of matches) {
    ranges.push({ start: m.openTagNameStart, end: m.openTagNameEnd });
    if (m.closeTagNameStart !== null && m.closeTagNameEnd !== null) {
      ranges.push({ start: m.closeTagNameStart, end: m.closeTagNameEnd });
    }
  }

  return {
    nextHtml: applyTagNameReplacements(html, ranges, replacementTag),
    replacedCount: matches.length
  };
}

