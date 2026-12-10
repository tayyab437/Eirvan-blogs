import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronUp,
  ChevronDown,
  Replace,
  ReplaceAll,
  X,
  CaseSensitive,
  WholeWord,
  Undo2,
  Redo2,
  AlertCircle,
  CheckCircle2,
  Code2,
  ArrowRight
} from 'lucide-react';
import {
  findHtmlTextMatches,
  replaceSingleHtmlTextMatch,
  replaceAllHtmlTextMatches,
  findHtmlTagMatches,
  replaceSingleHtmlTagMatch,
  replaceAllHtmlTagMatches,
  normalizeHtmlTagQuery,
  validateReplacementHtmlTag,
  HtmlFindMatch,
  HtmlTagMatch
} from '../../utils/htmlFindReplace';

interface ArticleFindReplaceBarProps {
  contentHtml: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onApplyContentChange: (
    nextHtml: string,
    selectionRange?: { start: number; end: number },
    label?: string
  ) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClose: () => void;
}

type FindReplaceMode = 'text' | 'tags';

const TAG_CONVERSION_PRESETS: Array<{ from: string; to: string; label: string }> = [
  { from: 'h1', to: 'h2', label: 'h1 → h2' },
  { from: 'h2', to: 'h3', label: 'h2 → h3' },
  { from: 'h3', to: 'h2', label: 'h3 → h2' },
  { from: 'h3', to: 'h4', label: 'h3 → h4' },
  { from: 'b', to: 'strong', label: 'b → strong' },
  { from: 'i', to: 'em', label: 'i → em' }
];

const SUGGESTED_HTML_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'div',
  'span',
  'strong',
  'em',
  'b',
  'i',
  'blockquote',
  'section',
  'ul',
  'ol',
  'li'
];

export const ArticleFindReplaceBar: React.FC<ArticleFindReplaceBarProps> = ({
  contentHtml,
  textareaRef,
  onApplyContentChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClose
}) => {
  const [mode, setMode] = useState<FindReplaceMode>('text');

  // Text mode state
  const [findQuery, setFindQuery] = useState('');
  const [replaceValue, setReplaceValue] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);

  // HTML Tag mode state
  const [findTagQuery, setFindTagQuery] = useState('');
  const [replaceTagValue, setReplaceTagValue] = useState('');

  const [activeIndex, setActiveIndex] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    findInputRef.current?.focus();
    findInputRef.current?.select();
  }, [mode]);

  const textMatches = useMemo(
    () =>
      mode === 'text'
        ? findHtmlTextMatches(contentHtml, findQuery, { caseSensitive, wholeWord })
        : [],
    [mode, contentHtml, findQuery, caseSensitive, wholeWord]
  );

  const normalizedFindTag = useMemo(
    () => normalizeHtmlTagQuery(findTagQuery),
    [findTagQuery]
  );

  const replaceTagValidation = useMemo(
    () => validateReplacementHtmlTag(replaceTagValue),
    [replaceTagValue]
  );

  const tagMatches = useMemo(
    () => (mode === 'tags' ? findHtmlTagMatches(contentHtml, findTagQuery) : []),
    [mode, contentHtml, findTagQuery]
  );

  const currentMatchCount = mode === 'text' ? textMatches.length : tagMatches.length;
  const safeActiveIndex =
    currentMatchCount > 0 ? Math.min(activeIndex, currentMatchCount - 1) : -1;

  const activeTextMatch: HtmlFindMatch | null =
    mode === 'text' && safeActiveIndex >= 0 ? textMatches[safeActiveIndex] : null;
  const activeTagMatch: HtmlTagMatch | null =
    mode === 'tags' && safeActiveIndex >= 0 ? tagMatches[safeActiveIndex] : null;

  // Scroll the editor textarea to show the active match and apply selection range without stealing focus while typing
  const syncTextareaToRange = (
    rawStart: number,
    rawEnd: number,
    focusTextarea = false
  ) => {
    const el = textareaRef.current;
    if (!el) return;

    const precedingLines = contentHtml.slice(0, rawStart).split('\n').length;
    const totalLines = Math.max(1, contentHtml.split('\n').length);
    const approxRatio = Math.max(0, (precedingLines - 2) / totalLines);
    const targetScrollTop = Math.max(
      0,
      Math.round(approxRatio * Math.max(0, el.scrollHeight - el.clientHeight))
    );

    try {
      el.setSelectionRange(rawStart, rawEnd);
      el.scrollTop = targetScrollTop;
      if (focusTextarea) {
        el.focus({ preventScroll: true });
      }
    } catch {
      // Ignore selection errors if textarea is temporarily unmounted
    }
  };

  const getTagHighlightRange = (match: HtmlTagMatch): { start: number; end: number } => {
    if (match.rawEnd - match.rawStart <= 320) {
      return { start: match.rawStart, end: match.rawEnd };
    }
    return { start: match.openTagStart, end: match.openTagEnd };
  };

  useEffect(() => {
    if (mode === 'text' && activeTextMatch) {
      syncTextareaToRange(activeTextMatch.rawStart, activeTextMatch.rawEnd, false);
    } else if (mode === 'tags' && activeTagMatch) {
      const range = getTagHighlightRange(activeTagMatch);
      syncTextareaToRange(range.start, range.end, false);
    }
  }, [
    mode,
    activeTextMatch?.rawStart,
    activeTextMatch?.rawEnd,
    activeTagMatch?.rawStart,
    activeTagMatch?.rawEnd
  ]);

  const handleFindNext = () => {
    setStatusMessage(null);
    if (currentMatchCount === 0) return;
    const nextIdx = (safeActiveIndex + 1) % currentMatchCount;
    setActiveIndex(nextIdx);
    if (mode === 'text') {
      const m = textMatches[nextIdx];
      syncTextareaToRange(m.rawStart, m.rawEnd, false);
    } else {
      const range = getTagHighlightRange(tagMatches[nextIdx]);
      syncTextareaToRange(range.start, range.end, false);
    }
  };

  const handleFindPrev = () => {
    setStatusMessage(null);
    if (currentMatchCount === 0) return;
    const prevIdx = (safeActiveIndex - 1 + currentMatchCount) % currentMatchCount;
    setActiveIndex(prevIdx);
    if (mode === 'text') {
      const m = textMatches[prevIdx];
      syncTextareaToRange(m.rawStart, m.rawEnd, false);
    } else {
      const range = getTagHighlightRange(tagMatches[prevIdx]);
      syncTextareaToRange(range.start, range.end, false);
    }
  };

  const isTagReplaceReady =
    Boolean(normalizedFindTag) &&
    Boolean(replaceTagValidation.tag) &&
    !replaceTagValidation.error &&
    normalizedFindTag !== replaceTagValidation.tag;

  const handleReplaceCurrent = () => {
    if (mode === 'text') {
      if (!activeTextMatch) return;
      const result = replaceSingleHtmlTextMatch(contentHtml, activeTextMatch, replaceValue);
      setStatusMessage('Replaced 1 occurrence.');
      onApplyContentChange(
        result.nextHtml,
        { start: result.replacementStart, end: result.replacementEnd },
        'Find & Replace'
      );
      const nextMatches = findHtmlTextMatches(result.nextHtml, findQuery, {
        caseSensitive,
        wholeWord
      });
      setActiveIndex(nextMatches.length > 0 ? Math.min(safeActiveIndex, nextMatches.length - 1) : 0);
      return;
    }

    if (!activeTagMatch || !isTagReplaceReady || !replaceTagValidation.tag) return;
    const result = replaceSingleHtmlTagMatch(
      contentHtml,
      activeTagMatch,
      replaceTagValidation.tag
    );
    if (!result) return;
    setStatusMessage(
      `Converted 1 <${activeTagMatch.tagName}> element to <${replaceTagValidation.tag}>.`
    );
    onApplyContentChange(
      result.nextHtml,
      { start: result.selectionStart, end: Math.min(result.selectionEnd, result.selectionStart + 320) },
      `Convert <${activeTagMatch.tagName}> to <${replaceTagValidation.tag}>`
    );
    const remaining = findHtmlTagMatches(result.nextHtml, findTagQuery);
    setActiveIndex(remaining.length > 0 ? Math.min(safeActiveIndex, remaining.length - 1) : 0);
  };

  const handleReplaceAll = () => {
    if (mode === 'text') {
      if (!findQuery || textMatches.length === 0) return;
      const { nextHtml, replacedCount } = replaceAllHtmlTextMatches(
        contentHtml,
        findQuery,
        replaceValue,
        { caseSensitive, wholeWord }
      );
      if (replacedCount > 0) {
        const preservedPos = textareaRef.current?.selectionStart ?? 0;
        onApplyContentChange(
          nextHtml,
          {
            start: Math.min(preservedPos, nextHtml.length),
            end: Math.min(preservedPos, nextHtml.length)
          },
          `Replace All (${replacedCount})`
        );
        setActiveIndex(0);
        setStatusMessage(
          `Replaced ${replacedCount} occurrence${replacedCount === 1 ? '' : 's'} safely.`
        );
      }
      return;
    }

    if (!isTagReplaceReady || !replaceTagValidation.tag || tagMatches.length === 0) return;
    const { nextHtml, replacedCount } = replaceAllHtmlTagMatches(
      contentHtml,
      findTagQuery,
      replaceTagValidation.tag
    );
    if (replacedCount > 0) {
      const preservedPos = textareaRef.current?.selectionStart ?? 0;
      onApplyContentChange(
        nextHtml,
        {
          start: Math.min(preservedPos, nextHtml.length),
          end: Math.min(preservedPos, nextHtml.length)
        },
        `Convert All <${normalizedFindTag}> to <${replaceTagValidation.tag}> (${replacedCount})`
      );
      setActiveIndex(0);
      setStatusMessage(
        `Converted ${replacedCount} <${normalizedFindTag}> tag${replacedCount === 1 ? '' : 's'} to <${replaceTagValidation.tag}>.`
      );
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        if (canRedo) onRedo();
      } else if (canUndo) {
        onUndo();
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      if (canRedo) onRedo();
      return;
    }
    if (e.key === 'Enter' && e.target === findInputRef.current) {
      e.preventDefault();
      if (e.shiftKey) handleFindPrev();
      else handleFindNext();
    }
  };

  const switchMode = (nextMode: FindReplaceMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setActiveIndex(0);
    setStatusMessage(null);
  };

  const isFindTagInvalid =
    mode === 'tags' && findTagQuery.trim().length > 0 && !normalizedFindTag;

  return (
    <div
      onKeyDown={handleKeyDown}
      className="rounded-lg border border-stone-200 bg-stone-50 p-3 shadow-sm space-y-2.5"
      role="region"
      aria-label="Find and Replace in Article Content"
    >
      {/* Header + Mode Switcher + Undo/Redo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-stone-700">
            <Search className="w-3.5 h-3.5 text-emerald-700" />
            <span>Find &amp; Replace</span>
          </div>

          <div
            role="tablist"
            aria-label="Find and Replace mode"
            className="inline-flex items-center rounded-md border border-stone-200 bg-white p-0.5 text-[11px] font-semibold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'text'}
              onClick={() => switchMode('text')}
              className={`px-2 py-0.5 rounded transition cursor-pointer ${
                mode === 'text'
                  ? 'bg-emerald-700 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Text Copy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'tags'}
              onClick={() => switchMode('tags')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer ${
                mode === 'tags'
                  ? 'bg-emerald-700 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>HTML Tags</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo content change (Ctrl+Z)"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3 h-3" /> Undo
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo content change (Ctrl+Y / Ctrl+Shift+Z)"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3 h-3" /> Redo
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Find and Replace"
            className="p-1 text-stone-400 hover:text-stone-800 rounded hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Tag Presets (HTML Tags Mode only) */}
      {mode === 'tags' && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-stone-500 font-medium">Quick convert:</span>
          {TAG_CONVERSION_PRESETS.map(preset => {
            const isSelected =
              normalizedFindTag === preset.from && replaceTagValidation.tag === preset.to;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setFindTagQuery(preset.from);
                  setReplaceTagValue(preset.to);
                  setActiveIndex(0);
                  setStatusMessage(null);
                }}
                className={`px-2 py-0.5 rounded border font-mono transition cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-emerald-400'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Inputs + Actions Row */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
        {mode === 'text' ? (
          <>
            {/* Find text input + toggles */}
            <div className="md:col-span-5 flex items-center gap-1.5 bg-white border border-stone-200 rounded-md px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-emerald-700">
              <Search className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                ref={findInputRef}
                type="text"
                value={findQuery}
                onChange={e => {
                  setFindQuery(e.target.value);
                  setActiveIndex(0);
                  setStatusMessage(null);
                }}
                placeholder="Find text in article..."
                aria-label="Find text"
                className="w-full text-xs text-stone-900 bg-transparent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setCaseSensitive(v => !v);
                  setActiveIndex(0);
                }}
                aria-pressed={caseSensitive}
                title="Match Case"
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold border transition cursor-pointer ${
                  caseSensitive
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                }`}
              >
                <CaseSensitive className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setWholeWord(v => !v);
                  setActiveIndex(0);
                }}
                aria-pressed={wholeWord}
                title="Whole Word"
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold border transition cursor-pointer ${
                  wholeWord
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-stone-100 text-stone-600 border-stone-200 hover:bg-stone-200'
                }`}
              >
                <WholeWord className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Replace text input */}
            <div className="md:col-span-4 flex items-center gap-1.5 bg-white border border-stone-200 rounded-md px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-emerald-700">
              <Replace className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                type="text"
                value={replaceValue}
                onChange={e => setReplaceValue(e.target.value)}
                placeholder="Replace with..."
                aria-label="Replace with text"
                className="w-full text-xs text-stone-900 bg-transparent focus:outline-none"
              />
            </div>
          </>
        ) : (
          <>
            {/* Find HTML tag input */}
            <div className="md:col-span-5 flex items-center gap-1.5 bg-white border border-stone-200 rounded-md px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-emerald-700">
              <Code2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                ref={findInputRef}
                type="text"
                list="eirvan-html-tags-list"
                value={findTagQuery}
                onChange={e => {
                  setFindTagQuery(e.target.value);
                  setActiveIndex(0);
                  setStatusMessage(null);
                }}
                placeholder="Find HTML tag (e.g. h2, h1, b)..."
                aria-label="Find HTML tag"
                className="w-full font-mono text-xs text-stone-900 bg-transparent focus:outline-none"
              />
              {normalizedFindTag && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200 shrink-0">
                  &lt;{normalizedFindTag}&gt;
                </span>
              )}
            </div>

            {/* Replace with HTML tag input */}
            <div className="md:col-span-4 flex items-center gap-1.5 bg-white border border-stone-200 rounded-md px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-emerald-700">
              <ArrowRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                type="text"
                list="eirvan-html-tags-list"
                value={replaceTagValue}
                onChange={e => {
                  setReplaceTagValue(e.target.value);
                  setStatusMessage(null);
                }}
                placeholder="Convert to tag (e.g. h3, h2)..."
                aria-label="Convert to HTML tag"
                className="w-full font-mono text-xs text-stone-900 bg-transparent focus:outline-none"
              />
              {replaceTagValidation.tag && !replaceTagValidation.error && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                  &lt;{replaceTagValidation.tag}&gt;
                </span>
              )}
            </div>

            <datalist id="eirvan-html-tags-list">
              {SUGGESTED_HTML_TAGS.map(tag => (
                <option key={tag} value={tag} />
              ))}
            </datalist>
          </>
        )}

        {/* Action buttons */}
        <div className="md:col-span-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleFindPrev}
            disabled={currentMatchCount === 0}
            title="Find Previous (Shift+Enter)"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-white border border-stone-200 rounded hover:bg-stone-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronUp className="w-3.5 h-3.5" /> Prev
          </button>
          <button
            type="button"
            onClick={handleFindNext}
            disabled={currentMatchCount === 0}
            title="Find Next (Enter)"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-white border border-stone-200 rounded hover:bg-stone-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Next <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReplaceCurrent}
            disabled={
              mode === 'text'
                ? !activeTextMatch
                : !activeTagMatch || !isTagReplaceReady
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-stone-800 text-white rounded hover:bg-stone-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            Replace
          </button>
          <button
            type="button"
            onClick={handleReplaceAll}
            disabled={
              mode === 'text'
                ? currentMatchCount === 0
                : currentMatchCount === 0 || !isTagReplaceReady
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-emerald-700 text-white rounded hover:bg-emerald-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ReplaceAll className="w-3.5 h-3.5" /> All
          </button>
        </div>
      </div>

      {/* Match status + highlighted context strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {mode === 'text' ? (
            !findQuery ? (
              <span className="text-stone-500">
                Searches article copy only — HTML tags, links, headings, attributes, and media embeds remain untouched.
              </span>
            ) : textMatches.length === 0 ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> No matches found
              </span>
            ) : activeTextMatch ? (
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">
                  {safeActiveIndex + 1} of {textMatches.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    syncTextareaToRange(activeTextMatch.rawStart, activeTextMatch.rawEnd, true)
                  }
                  title="Focus and highlight inside the HTML editor"
                  className="text-left font-mono text-[11px] text-stone-600 bg-white border border-stone-200 rounded px-2 py-0.5 truncate max-w-full hover:border-emerald-400 cursor-pointer"
                >
                  <span className="text-stone-400">{activeTextMatch.snippetBefore}</span>
                  <mark className="bg-amber-200 text-stone-950 px-0.5 rounded font-bold">
                    {activeTextMatch.matchedText}
                  </mark>
                  <span className="text-stone-400">{activeTextMatch.snippetAfter}</span>
                </button>
              </div>
            ) : null
          ) : isFindTagInvalid ? (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> Enter a valid HTML tag name (e.g. h2, h3, p, strong).
            </span>
          ) : replaceTagValidation.error ? (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {replaceTagValidation.error}
            </span>
          ) : !normalizedFindTag ? (
            <span className="text-stone-500">
              Converts paired HTML opening &amp; closing tags (e.g. h2 → h3, h1 → h2) while keeping all attributes and inner content intact.
            </span>
          ) : tagMatches.length === 0 ? (
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> No &lt;{normalizedFindTag}&gt; tags found
            </span>
          ) : activeTagMatch ? (
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded shrink-0">
                {safeActiveIndex + 1} of {tagMatches.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  const range = getTagHighlightRange(activeTagMatch);
                  syncTextareaToRange(range.start, range.end, true);
                }}
                title="Focus and highlight this HTML element in the editor"
                className="text-left font-mono text-[11px] text-stone-600 bg-white border border-stone-200 rounded px-2 py-0.5 truncate max-w-full hover:border-emerald-400 cursor-pointer"
              >
                <mark className="bg-amber-200 text-stone-950 px-0.5 rounded font-bold">
                  {activeTagMatch.openTagSnippet}
                </mark>
                {activeTagMatch.innerPreview && (
                  <span className="text-stone-600 mx-1">{activeTagMatch.innerPreview}</span>
                )}
                {activeTagMatch.hasClosingTag && (
                  <mark className="bg-amber-200 text-stone-950 px-0.5 rounded font-bold">
                    &lt;/{activeTagMatch.tagName}&gt;
                  </mark>
                )}
              </button>
              {normalizedFindTag === replaceTagValidation.tag && (
                <span className="text-amber-700 font-medium">
                  Choose a different target tag
                </span>
              )}
            </div>
          ) : null}
        </div>
        {statusMessage && (
          <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" /> {statusMessage}
          </span>
        )}
      </div>
    </div>
  );
};

