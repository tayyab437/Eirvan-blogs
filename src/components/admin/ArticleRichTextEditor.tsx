import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Quote,
  Link2,
  Image as ImageIcon,
  Table2,
  RemoveFormatting,
  Code2,
  Eye,
  Plus,
  Minus,
  Trash2,
  Undo2,
  Redo2,
  Search
} from 'lucide-react';
import { sanitizeArticleHtml, unwrapEditorialTables } from '../../utils/sanitize';
import { validateAndNormalizeArticleImageUrl } from '../../utils/articleImages';
import { ArticleFindReplaceBar } from './ArticleFindReplaceBar';

export type EditorViewMode = 'visual' | 'html';

interface ArticleRichTextEditorProps {
  value: string;
  onChange: (
    nextHtml: string,
    selectionRange?: { start: number; end: number },
    options?: { coalesceTyping?: boolean }
  ) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  mode: EditorViewMode;
  onModeChange: (mode: EditorViewMode) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  showFindReplace: boolean;
  onToggleFindReplace: () => void;
  onCloseFindReplace: () => void;
  onOpenFindReplace: () => void;
  syncToken?: number;
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function normalizeEditorHtml(raw: string): string {
  return unwrapEditorialTables(sanitizeArticleHtml(raw || ''));
}

function isSafeLinkUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return true;
  return /^(?:https?:|mailto:|tel:)/i.test(trimmed);
}

export const ArticleRichTextEditor: React.FC<ArticleRichTextEditorProps> = ({
  value,
  onChange,
  textareaRef,
  mode,
  onModeChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  showFindReplace,
  onToggleFindReplace,
  onCloseFindReplace,
  onOpenFindReplace,
  syncToken = 0
}) => {
  const visualRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>(value || '');
  const savedRangeRef = useRef<Range | null>(null);

  const [activePopover, setActivePopover] = useState<'none' | 'link' | 'image' | 'table'>('none');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);

  const [tableCaption, setTableCaption] = useState('');
  const [tableCols, setTableCols] = useState(3);
  const [tableRows, setTableRows] = useState(3);
  const [insideTable, setInsideTable] = useState(false);

  // Keep visual editor DOM synchronized when value changes externally (JSON import, undo/redo, find/replace, mode switch)
  useEffect(() => {
    if (mode !== 'visual') return;
    const el = visualRef.current;
    if (!el) return;
    const cleanIncoming = normalizeEditorHtml(value || '');
    if (value !== lastEmittedRef.current || el.innerHTML === '') {
      if (el.innerHTML !== cleanIncoming) {
        el.innerHTML = cleanIncoming;
      }
      lastEmittedRef.current = value || '';
    }
  }, [value, mode, syncToken]);

  const updateInsideTableFlag = () => {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !visualRef.current) {
      setInsideTable(false);
      return;
    }
    let node: Node | null = sel.anchorNode;
    while (node && node !== visualRef.current) {
      if (node.nodeType === 1) {
        const tag = (node as HTMLElement).tagName;
        if (tag === 'TD' || tag === 'TH' || tag === 'TABLE') {
          setInsideTable(true);
          return;
        }
      }
      node = node.parentNode;
    }
    setInsideTable(false);
  };

  const captureSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && visualRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
    updateInsideTableFlag();
  };

  const restoreSelection = () => {
    const el = visualRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      try {
        sel.removeAllRanges();
        sel.addRange(savedRangeRef.current);
      } catch {
        // Ignore stale range
      }
    }
  };

  const emitFromVisual = (coalesceTyping = true) => {
    const el = visualRef.current;
    if (!el) return;
    const clean = normalizeEditorHtml(el.innerHTML);
    lastEmittedRef.current = clean;
    onChange(clean, undefined, { coalesceTyping });
    updateInsideTableFlag();
  };

  const execCommand = (command: string, cmdValue?: string) => {
    if (mode !== 'visual') return;
    restoreSelection();
    document.execCommand(command, false, cmdValue);
    emitFromVisual(false);
  };

  const insertHtmlAtCursor = (htmlSnippet: string) => {
    if (mode !== 'visual') return;
    restoreSelection();
    const safeSnippet = normalizeEditorHtml(htmlSnippet);
    if (!safeSnippet) return;
    const ok = document.execCommand('insertHTML', false, safeSnippet);
    if (!ok && visualRef.current) {
      visualRef.current.insertAdjacentHTML('beforeend', safeSnippet);
    }
    emitFromVisual(false);
  };

  const handleVisualPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const pastedHtml = e.clipboardData.getData('text/html');
    const pastedText = e.clipboardData.getData('text/plain');
    if (pastedHtml && pastedHtml.trim()) {
      const cleaned = normalizeEditorHtml(pastedHtml);
      document.execCommand('insertHTML', false, cleaned);
    } else if (pastedText) {
      const escaped = pastedText
        .split(/\n{2,}/)
        .map(block => `<p>${escapeText(block).replace(/\n/g, '<br />')}</p>`)
        .join('');
      document.execCommand('insertHTML', false, escaped);
    }
    emitFromVisual(false);
  };

  const handleVisualKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
      e.preventDefault();
      onModeChange('html');
      onOpenFindReplace();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) onRedo();
      else onUndo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      onRedo();
    }
  };

  const getActiveTableCell = (): HTMLTableCellElement | null => {
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode || !visualRef.current) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== visualRef.current) {
      if (node.nodeType === 1) {
        const tag = (node as HTMLElement).tagName;
        if (tag === 'TD' || tag === 'TH') {
          return node as HTMLTableCellElement;
        }
      }
      node = node.parentNode;
    }
    return null;
  };

  const handleAddRow = () => {
    const cell = getActiveTableCell();
    const row = cell?.closest('tr');
    const section = row?.parentElement;
    if (!cell || !row || !section) return;
    const colCount = row.cells.length;
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement('td');
      td.textContent = 'Cell';
      newRow.appendChild(td);
    }
    if (section.tagName === 'THEAD') {
      const table = row.closest('table');
      const tbody = table?.querySelector('tbody');
      if (tbody) tbody.insertBefore(newRow, tbody.firstChild);
    } else {
      row.after(newRow);
    }
    emitFromVisual(false);
  };

  const handleDeleteRow = () => {
    const cell = getActiveTableCell();
    const row = cell?.closest('tr');
    const table = row?.closest('table');
    if (!row || !table) return;
    const section = row.parentElement;
    if (section?.tagName === 'THEAD') return; // preserve header row
    row.remove();
    emitFromVisual(false);
  };

  const handleAddColumn = () => {
    const cell = getActiveTableCell();
    const table = cell?.closest('table');
    if (!cell || !table) return;
    const insertIdx = cell.cellIndex + 1;
    table.querySelectorAll('tr').forEach((tr) => {
      const isHeaderRow = tr.parentElement?.tagName === 'THEAD';
      const newCell = document.createElement(isHeaderRow ? 'th' : 'td');
      if (isHeaderRow) {
        newCell.setAttribute('scope', 'col');
        newCell.textContent = 'Column';
      } else {
        newCell.textContent = 'Value';
      }
      const refCell = tr.cells[insertIdx] || null;
      tr.insertBefore(newCell, refCell);
    });
    emitFromVisual(false);
  };

  const handleDeleteColumn = () => {
    const cell = getActiveTableCell();
    const table = cell?.closest('table');
    if (!cell || !table) return;
    const idx = cell.cellIndex;
    const totalCols = cell.closest('tr')?.cells.length || 0;
    if (totalCols <= 1) return;
    table.querySelectorAll('tr').forEach((tr) => {
      if (tr.cells[idx]) {
        tr.cells[idx].remove();
      }
    });
    emitFromVisual(false);
  };

  const handleDeleteTable = () => {
    const cell = getActiveTableCell();
    const table = cell?.closest('table');
    if (!table) return;
    table.remove();
    setInsideTable(false);
    emitFromVisual(false);
  };

  const openPopover = (target: 'link' | 'image' | 'table') => {
    captureSelection();
    if (activePopover === target) {
      setActivePopover('none');
      return;
    }
    setLinkError(null);
    setImageError(null);
    if (target === 'link') {
      const selected = window.getSelection()?.toString() || '';
      setLinkText(selected);
    }
    setActivePopover(target);
  };

  const handleInsertLink = () => {
    const trimmedUrl = linkUrl.trim();
    if (!isSafeLinkUrl(trimmedUrl)) {
      setLinkError('Enter a valid https://, http://, mailto:, tel:, #anchor, or /relative URL.');
      return;
    }
    const label = linkText.trim() || trimmedUrl;
    const isExternal = /^https?:\/\//i.test(trimmedUrl) && !/^https?:\/\/(?:www\.)?eirvan\.com\b/i.test(trimmedUrl);
    const relAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    insertHtmlAtCursor(`<a href="${escapeAttr(trimmedUrl)}"${relAttr}>${escapeText(label)}</a>`);
    setLinkUrl('');
    setLinkText('');
    setLinkError(null);
    setActivePopover('none');
  };

  const handleInsertImage = () => {
    const check = validateAndNormalizeArticleImageUrl(imageUrl, { allowEmpty: false });
    if (!check.valid) {
      setImageError(check.error || 'Invalid image URL.');
      return;
    }
    const alt = imageAlt.trim();
    const caption = imageCaption.trim();
    insertHtmlAtCursor(
      `<figure><img src="${escapeAttr(check.normalized)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async" />${
        caption ? `<figcaption>${escapeText(caption)}</figcaption>` : ''
      }</figure><p><br /></p>`
    );
    setImageUrl('');
    setImageAlt('');
    setImageCaption('');
    setImageError(null);
    setActivePopover('none');
  };

  const handleInsertTable = () => {
    const cols = Math.min(8, Math.max(1, Math.round(tableCols) || 3));
    const rows = Math.min(12, Math.max(1, Math.round(tableRows) || 3));
    const captionHtml = tableCaption.trim()
      ? `<caption>${escapeText(tableCaption.trim())}</caption>`
      : '';
    const headerCells = Array.from({ length: cols }, (_, i) => `<th scope="col">Header ${i + 1}</th>`).join('');
    const bodyRows = Array.from(
      { length: rows },
      () => `<tr>${Array.from({ length: cols }, () => '<td>Value</td>').join('')}</tr>`
    ).join('');
    insertHtmlAtCursor(
      `<table>${captionHtml}<thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br /></p>`
    );
    setTableCaption('');
    setActivePopover('none');
  };

  const handleSwitchMode = (nextMode: EditorViewMode) => {
    if (nextMode === mode) return;
    if (mode === 'visual' && visualRef.current) {
      emitFromVisual(false);
    }
    setActivePopover('none');
    onModeChange(nextMode);
  };

  const toolbarBtnClass =
    'inline-flex items-center justify-center gap-1 h-8 px-2 text-xs font-medium rounded-md border border-transparent text-stone-700 hover:bg-stone-200/70 hover:text-stone-900 cursor-pointer transition-colors';

  return (
    <div className="space-y-2.5">
      {/* Header row: Label + Visual/HTML switcher + Undo/Redo + Find & Replace */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="block font-semibold text-stone-700">
            Article Body
          </label>
          <div
            role="tablist"
            aria-label="Article editor mode"
            className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'visual'}
              onClick={() => handleSwitchMode('visual')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                mode === 'visual'
                  ? 'bg-white text-blue-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              Visual Editor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'html'}
              onClick={() => handleSwitchMode('html')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                mode === 'html'
                  ? 'bg-white text-blue-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              HTML Source
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo body edit (Ctrl+Z)"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" /> Undo
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo body edit (Ctrl+Y / Ctrl+Shift+Z)"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" /> Redo
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === 'visual' && !showFindReplace) {
                handleSwitchMode('html');
              }
              onToggleFindReplace();
            }}
            aria-expanded={showFindReplace}
            title="Find & Replace in article HTML (Ctrl+F / Ctrl+H)"
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md border transition cursor-pointer ${
              showFindReplace
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-stone-100 text-stone-800 border-stone-200 hover:bg-stone-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" /> Find &amp; Replace
          </button>
        </div>
      </div>

      {showFindReplace && mode === 'html' && (
        <ArticleFindReplaceBar
          contentHtml={value || ''}
          textareaRef={textareaRef}
          onApplyContentChange={(nextHtml, selectionRange) =>
            onChange(nextHtml, selectionRange, { coalesceTyping: false })
          }
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          onClose={onCloseFindReplace}
        />
      )}

      {mode === 'visual' ? (
        <div className="border border-stone-200 rounded-xl bg-white overflow-hidden">
          {/* Rich-Text Formatting Toolbar */}
          <div className="flex flex-wrap items-center gap-1 px-2.5 py-2 bg-stone-50 border-b border-stone-200">
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('formatBlock', 'P')}
              title="Paragraph"
              className={toolbarBtnClass}
            >
              P
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('formatBlock', 'H2')}
              title="Heading 2"
              className={`${toolbarBtnClass} font-bold`}
            >
              H2
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('formatBlock', 'H3')}
              title="Heading 3"
              className={`${toolbarBtnClass} font-semibold`}
            >
              H3
            </button>

            <span className="h-5 w-px bg-stone-300 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('bold')}
              title="Bold (Ctrl+B)"
              aria-label="Bold"
              className={toolbarBtnClass}
            >
              <Bold className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('italic')}
              title="Italic (Ctrl+I)"
              aria-label="Italic"
              className={toolbarBtnClass}
            >
              <Italic className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('underline')}
              title="Underline (Ctrl+U)"
              aria-label="Underline"
              className={toolbarBtnClass}
            >
              <Underline className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <span className="h-5 w-px bg-stone-300 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('insertUnorderedList')}
              title="Bulleted list"
              aria-label="Bulleted list"
              className={toolbarBtnClass}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('insertOrderedList')}
              title="Numbered list"
              aria-label="Numbered list"
              className={toolbarBtnClass}
            >
              <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('formatBlock', 'BLOCKQUOTE')}
              title="Blockquote"
              aria-label="Blockquote"
              className={toolbarBtnClass}
            >
              <Quote className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <span className="h-5 w-px bg-stone-300 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => openPopover('link')}
              title="Insert link"
              aria-expanded={activePopover === 'link'}
              className={`${toolbarBtnClass} ${activePopover === 'link' ? 'bg-blue-50 border-blue-200 text-blue-900' : ''}`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Link</span>
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => openPopover('image')}
              title="Insert image with caption"
              aria-expanded={activePopover === 'image'}
              className={`${toolbarBtnClass} ${activePopover === 'image' ? 'bg-blue-50 border-blue-200 text-blue-900' : ''}`}
            >
              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Image</span>
            </button>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => openPopover('table')}
              title="Insert Premium Editorial table"
              aria-expanded={activePopover === 'table'}
              className={`${toolbarBtnClass} ${activePopover === 'table' ? 'bg-blue-50 border-blue-200 text-blue-900' : ''}`}
            >
              <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>

            <span className="h-5 w-px bg-stone-300 mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => execCommand('removeFormat')}
              title="Clear inline formatting"
              aria-label="Clear formatting"
              className={toolbarBtnClass}
            >
              <RemoveFormatting className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Contextual Table Editing Strip */}
          {insideTable && (
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-amber-50/70 border-b border-amber-200/80 text-[11px] text-stone-800">
              <span className="font-semibold text-amber-900 mr-1">Table controls:</span>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200 hover:border-blue-900 cursor-pointer"
              >
                <Plus className="w-3 h-3" aria-hidden="true" /> Row
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleDeleteRow}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200 hover:border-rose-700 cursor-pointer"
              >
                <Minus className="w-3 h-3" aria-hidden="true" /> Row
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleAddColumn}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200 hover:border-blue-900 cursor-pointer"
              >
                <Plus className="w-3 h-3" aria-hidden="true" /> Col
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleDeleteColumn}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-stone-200 hover:border-rose-700 cursor-pointer"
              >
                <Minus className="w-3 h-3" aria-hidden="true" /> Col
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={handleDeleteTable}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-rose-200 text-rose-800 hover:bg-rose-50 cursor-pointer ml-auto"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" /> Remove Table
              </button>
            </div>
          )}

          {/* Inline Insert Popovers (no window.prompt) */}
          {activePopover === 'link' && (
            <div className="p-3 bg-stone-50 border-b border-stone-200 flex flex-wrap items-end gap-2 text-xs">
              <div className="flex-1 min-w-[180px]">
                <label className="block font-medium text-stone-600 mb-1">Link URL</label>
                <input
                  type="text"
                  value={linkUrl}
                  onChange={e => {
                    setLinkUrl(e.target.value);
                    setLinkError(null);
                  }}
                  placeholder="https://... or /articles/..."
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <label className="block font-medium text-stone-600 mb-1">Link Text</label>
                <input
                  type="text"
                  value={linkText}
                  onChange={e => setLinkText(e.target.value)}
                  placeholder="Visible anchor text"
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <button
                type="button"
                onClick={handleInsertLink}
                className="px-3 py-1.5 bg-blue-900 text-white font-semibold rounded-md hover:bg-blue-800 cursor-pointer"
              >
                Insert
              </button>
              <button
                type="button"
                onClick={() => setActivePopover('none')}
                className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              {linkError && <p className="w-full text-[11px] text-rose-700">{linkError}</p>}
            </div>
          )}

          {activePopover === 'image' && (
            <div className="p-3 bg-stone-50 border-b border-stone-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs items-end">
              <div>
                <label className="block font-medium text-stone-600 mb-1">Image URL</label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={e => {
                    setImageUrl(e.target.value);
                    setImageError(null);
                  }}
                  placeholder="/images/articles/... or /uploads/media/..."
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-stone-600 mb-1">Alt Text</label>
                <input
                  type="text"
                  value={imageAlt}
                  onChange={e => setImageAlt(e.target.value)}
                  placeholder="Describe the image"
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <div>
                <label className="block font-medium text-stone-600 mb-1">Caption (optional)</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={imageCaption}
                    onChange={e => setImageCaption(e.target.value)}
                    placeholder="Source / figure caption"
                    className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                  />
                  <button
                    type="button"
                    onClick={handleInsertImage}
                    className="px-3 py-1.5 bg-blue-900 text-white font-semibold rounded-md hover:bg-blue-800 cursor-pointer shrink-0"
                  >
                    Insert
                  </button>
                </div>
              </div>
              {imageError && <p className="sm:col-span-3 text-[11px] text-rose-700">{imageError}</p>}
            </div>
          )}

          {activePopover === 'table' && (
            <div className="p-3 bg-stone-50 border-b border-stone-200 flex flex-wrap items-end gap-2 text-xs">
              <div className="flex-1 min-w-[180px]">
                <label className="block font-medium text-stone-600 mb-1">Table Caption (optional)</label>
                <input
                  type="text"
                  value={tableCaption}
                  onChange={e => setTableCaption(e.target.value)}
                  placeholder="e.g. Performance Benchmark Comparison"
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <div className="w-20">
                <label className="block font-medium text-stone-600 mb-1">Columns</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={tableCols}
                  onChange={e => setTableCols(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <div className="w-20">
                <label className="block font-medium text-stone-600 mb-1">Rows</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={tableRows}
                  onChange={e => setTableRows(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-white border border-stone-200 rounded-md"
                />
              </div>
              <button
                type="button"
                onClick={handleInsertTable}
                className="px-3 py-1.5 bg-blue-900 text-white font-semibold rounded-md hover:bg-blue-800 cursor-pointer"
              >
                Insert Table
              </button>
              <button
                type="button"
                onClick={() => setActivePopover('none')}
                className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-md text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Editable Visual Surface */}
          <div
            ref={visualRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Rich-text article body editor"
            data-placeholder="Write your article or import JSON above to populate formatted content..."
            onInput={() => emitFromVisual(true)}
            onBlur={() => {
              captureSelection();
              emitFromVisual(false);
            }}
            onMouseUp={captureSelection}
            onKeyUp={captureSelection}
            onPaste={handleVisualPaste}
            onKeyDown={handleVisualKeyDown}
            className="prose-editorial editorial-rte-surface min-h-[340px] max-h-[680px] overflow-y-auto px-5 py-4 focus:outline-none text-[15px] leading-relaxed bg-white"
          />
          <div className="px-3.5 py-1.5 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
            <span>Formatted visual view synced live with sanitized HTML. Inline styles &amp; unsafe scripts are stripped automatically.</span>
            <span>Switch to HTML Source for Find &amp; Replace or raw markup.</span>
          </div>
        </div>
      ) : (
        <textarea
          ref={textareaRef}
          rows={14}
          value={value || ''}
          onChange={e => onChange(e.target.value, undefined, { coalesceTyping: true })}
          onKeyDown={e => {
            if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
              e.preventDefault();
              onOpenFindReplace();
              return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
              e.preventDefault();
              if (e.shiftKey) onRedo();
              else onUndo();
              return;
            }
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
              e.preventDefault();
              onRedo();
            }
          }}
          className="w-full px-3 py-2 font-mono text-xs bg-stone-50 border border-stone-200 rounded-lg leading-relaxed"
        />
      )}
    </div>
  );
};
