import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Maximize2, Minimize2 } from 'lucide-react';

export type CodeLanguage = 'html' | 'css' | 'javascript';

interface CodeEditorFieldProps {
  language: CodeLanguage;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  maxLength?: number;
  rows?: number;
}

interface HighlightToken {
  text: string;
  className: string;
}

const VOID_TAGS = new Set([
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

const JS_KEYWORDS = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'let',
  'new',
  'null',
  'return',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'with',
  'async',
  'await',
  'of'
]);

function tokenizeLine(line: string, language: CodeLanguage): HighlightToken[] {
  if (!line) return [{ text: ' ', className: '' }];

  const tokens: HighlightToken[] = [];
  let i = 0;

  if (language === 'html') {
    while (i < line.length) {
      if (line.startsWith('<!--', i)) {
        const end = line.indexOf('-->', i + 4);
        const sliceEnd = end >= 0 ? end + 3 : line.length;
        tokens.push({ text: line.slice(i, sliceEnd), className: 'text-stone-400 italic' });
        i = sliceEnd;
      } else if (line[i] === '<') {
        const gt = line.indexOf('>', i);
        const tagSlice = line.slice(i, gt >= 0 ? gt + 1 : line.length);
        tokens.push({ text: tagSlice, className: 'text-sky-700' });
        i = gt >= 0 ? gt + 1 : line.length;
      } else {
        const nextLt = line.indexOf('<', i);
        const end = nextLt >= 0 ? nextLt : line.length;
        tokens.push({ text: line.slice(i, end), className: 'text-stone-800' });
        i = end;
      }
    }
    return tokens;
  }

  if (language === 'css') {
    const regex = /(\/\*[\s\S]*?\*\/|@[a-zA-Z-]+|#[0-9a-fA-F]{3,8}\b|"[^"]*"|'[^']*'|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|ms|s)?\b|[a-zA-Z-]+(?=\s*:))/g;
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) {
        tokens.push({ text: line.slice(last, match.index), className: 'text-stone-800' });
      }
      const val = match[0];
      let cls = 'text-stone-800';
      if (val.startsWith('/*')) cls = 'text-stone-400 italic';
      else if (val.startsWith('@')) cls = 'text-purple-700 font-semibold';
      else if (val.startsWith('#')) cls = 'text-amber-700';
      else if (val.startsWith('"') || val.startsWith("'")) cls = 'text-emerald-700';
      else if (/^\d/.test(val)) cls = 'text-amber-700';
      else cls = 'text-sky-700';
      tokens.push({ text: val, className: cls });
      last = regex.lastIndex;
    }
    if (last < line.length) {
      tokens.push({ text: line.slice(last), className: 'text-stone-800' });
    }
    return tokens;
  }

  // JavaScript tokenizer
  const jsRegex = /(\/\/.*$|\/\*[\s\S]*?\*\/|`(?:\\.|[^`])*`|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_$][a-zA-Z0-9_$]*\b)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = jsRegex.exec(line)) !== null) {
    if (match.index > last) {
      tokens.push({ text: line.slice(last, match.index), className: 'text-stone-800' });
    }
    const val = match[0];
    let cls = 'text-stone-800';
    if (val.startsWith('//') || val.startsWith('/*')) cls = 'text-stone-400 italic';
    else if (val.startsWith('"') || val.startsWith("'") || val.startsWith('`')) cls = 'text-emerald-700';
    else if (/^\d/.test(val)) cls = 'text-amber-700';
    else if (JS_KEYWORDS.has(val)) cls = 'text-purple-700 font-semibold';
    tokens.push({ text: val, className: cls });
    last = jsRegex.lastIndex;
  }
  if (last < line.length) {
    tokens.push({ text: line.slice(last), className: 'text-stone-800' });
  }
  return tokens;
}

export function validateCodeSyntax(language: CodeLanguage, code: string): string | null {
  const trimmed = (code || '').trim();
  if (!trimmed) return null;

  if (language === 'javascript') {
    if (/<\/script/i.test(trimmed)) {
      return 'Avoid literal </script tags inside JS (escaped automatically in sandbox).';
    }
    try {
      // Parse-only check using Function constructor without invoking it
      new Function(trimmed);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'JavaScript syntax error';
    }
  }

  if (language === 'css') {
    if (/<\/style/i.test(trimmed)) {
      return 'Avoid literal </style tags inside CSS.';
    }
    let depth = 0;
    let inString: '"' | "'" | null = null;
    let inComment = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      const next = trimmed[i + 1];
      if (inComment) {
        if (ch === '*' && next === '/') {
          inComment = false;
          i++;
        }
        continue;
      }
      if (inString) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === inString) inString = null;
        continue;
      }
      if (ch === '/' && next === '*') {
        inComment = true;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inString = ch;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth < 0) return 'Unexpected closing brace "}" in CSS.';
      }
    }
    if (inComment) return 'Unclosed CSS comment "/*".';
    if (depth > 0) return `${depth} unclosed CSS brace(s) "{".`;
    return null;
  }

  // HTML lightweight structural check
  if (/<script\b/i.test(trimmed)) {
    return 'Place JavaScript inside the dedicated JavaScript editor rather than <script> tags in HTML.';
  }
  const stack: string[] = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^>]*)?\/?>/g;
  let m: RegExpExecArray | null;
  const cleaned = trimmed.replace(/<!--[\s\S]*?-->/g, '');
  while ((m = tagRe.exec(cleaned)) !== null) {
    const full = m[0];
    const tag = m[1].toLowerCase();
    const isClosing = full.startsWith('</');
    const isSelfClosing = full.endsWith('/>') || VOID_TAGS.has(tag);
    if (isSelfClosing) continue;
    if (!isClosing) {
      stack.push(tag);
    } else {
      if (stack.length === 0) {
        return `Unexpected closing tag </${tag}>.`;
      }
      const lastOpen = stack.pop();
      if (lastOpen !== tag) {
        return `Mismatched HTML tag: expected </${lastOpen}> before </${tag}>.`;
      }
    }
  }
  if (stack.length > 0) {
    return `Unclosed HTML tag <${stack[stack.length - 1]}>.`;
  }
  return null;
}

export const CodeEditorField: React.FC<CodeEditorFieldProps> = ({
  language,
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  rows = 11
}) => {
  const [expanded, setExpanded] = useState(false);
  const [syntaxError, setSyntaxError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSyntaxError(validateCodeSyntax(language, value));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [language, value]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const lines = useMemo(() => (value ? value.split('\n') : ['']), [value]);
  const highlightedLines = useMemo(
    () => lines.map(line => tokenizeLine(line, language)),
    [lines, language]
  );

  const handleScroll = () => {
    const el = textareaRef.current;
    if (!el) return;
    if (preRef.current) {
      preRef.current.scrollTop = el.scrollTop;
      preRef.current.scrollLeft = el.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = el.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const next = value.slice(0, start) + '  ' + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.setSelectionRange(start + 2, start + 2);
        }
      });
    }
  };

  const langBadgeColors: Record<CodeLanguage, string> = {
    html: 'bg-orange-50 text-orange-800 border-orange-200',
    css: 'bg-sky-50 text-sky-800 border-sky-200',
    javascript: 'bg-amber-50 text-amber-800 border-amber-200'
  };

  const heightPx = expanded ? 'calc(100vh - 11rem)' : `${Math.max(8, rows) * 20}px`;

  const editorCore = (
    <div
      className={`rounded-lg border overflow-hidden bg-white ${
        syntaxError ? 'border-amber-400' : 'border-stone-200'
      } ${expanded ? 'shadow-2xl flex flex-col h-full' : ''}`}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-stone-100 border-b border-stone-200">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${langBadgeColors[language]}`}
          >
            {label}
          </span>
          <span className="text-[11px] font-mono text-stone-500">
            {lines.length} line{lines.length === 1 ? '' : 's'}
            {maxLength ? ` · ${value.length.toLocaleString()}/${maxLength.toLocaleString()}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {syntaxError ? (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 truncate max-w-[240px]"
              title={syntaxError}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{syntaxError}</span>
            </span>
          ) : value.trim() ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" /> Valid
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            title={expanded ? 'Exit full-screen editor (Esc)' : 'Expand code editor'}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-stone-700 bg-white border border-stone-200 rounded hover:bg-stone-50 cursor-pointer"
          >
            {expanded ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" /> Exit
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" /> Expand
              </>
            )}
          </button>
        </div>
      </div>

      {/* Synchronized Line Numbers + Syntax Overlay + Textarea */}
      <div
        className="relative flex font-mono text-[12px] leading-[20px] bg-white"
        style={{ height: heightPx }}
      >
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-10 shrink-0 select-none overflow-hidden bg-stone-50 border-r border-stone-200 py-2.5 px-1.5 text-right text-[11px] text-stone-400"
        >
          {lines.map((_, idx) => (
            <div key={idx} className="leading-[20px] h-[20px]">
              {idx + 1}
            </div>
          ))}
        </div>

        <div className="relative flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 py-2.5 px-3 overflow-hidden whitespace-pre font-mono text-[12px] leading-[20px] tab-2"
          >
            {highlightedLines.map((toks, lineIdx) => (
              <div key={lineIdx} className="leading-[20px] min-h-[20px]">
                {toks.map((tok, tokIdx) => (
                  <span key={tokIdx} className={tok.className}>
                    {tok.text}
                  </span>
                ))}
              </div>
            ))}
          </pre>

          <textarea
            ref={textareaRef}
            value={value}
            onChange={e => onChange(maxLength ? e.target.value.slice(0, maxLength) : e.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            placeholder={placeholder}
            aria-label={`${label} code editor`}
            className="relative z-10 w-full h-full m-0 py-2.5 px-3 bg-transparent text-transparent caret-stone-900 resize-none overflow-auto whitespace-pre font-mono text-[12px] leading-[20px] focus:outline-none selection:bg-emerald-200/50"
          />
        </div>
      </div>

      {syntaxError && (
        <div className="px-3 py-1.5 bg-amber-50 border-t border-amber-200 text-[11px] text-amber-900 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          <span>{syntaxError}</span>
        </div>
      )}
    </div>
  );

  if (!expanded) {
    return editorCore;
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/75 p-4 md:p-8 flex flex-col justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Expanded ${label} Editor`}
    >
      <div className="w-full max-w-6xl mx-auto h-full max-h-[90vh]">{editorCore}</div>
    </div>
  );
};
