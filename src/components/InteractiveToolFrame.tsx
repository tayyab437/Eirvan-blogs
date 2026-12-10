import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArticleInteractiveTool } from '../types/blog';
import { buildToolSandboxSrcDoc } from '../utils/interactiveTools';
import { RefreshCw, HelpCircle, AlertTriangle, Calculator } from 'lucide-react';

interface InteractiveToolFrameProps {
  tool: Pick<
    ArticleInteractiveTool,
    'id' | 'title' | 'description' | 'instructions' | 'html' | 'css' | 'js'
  >;
  previewMode?: boolean;
  refreshNonce?: number;
  onRefresh?: () => void;
}

export const InteractiveToolFrame: React.FC<InteractiveToolFrameProps> = ({
  tool,
  previewMode = false,
  refreshNonce = 0,
  onRefresh
}) => {
  const reactId = useId();
  const [mounted, setMounted] = useState(false);
  const [frameHeight, setFrameHeight] = useState<number>(220);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const instanceToken = useMemo(
    () => `eirvan-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}-${tool.id}-${refreshNonce}`,
    [reactId, tool.id, refreshNonce]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setRuntimeError(null);
    setFrameHeight(220);
  }, [tool.id, tool.html, tool.css, tool.js, refreshNonce]);

  useEffect(() => {
    if (!mounted) return;
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as
        | { type?: string; token?: string; height?: unknown; message?: unknown }
        | null
        | undefined;
      if (!data || typeof data !== 'object' || data.token !== instanceToken) {
        return;
      }

      if (data.type === 'eirvan-tool-resize' && typeof data.height === 'number' && Number.isFinite(data.height)) {
        const clamped = Math.max(120, Math.min(2400, Math.round(data.height)));
        setFrameHeight(clamped);
      } else if (data.type === 'eirvan-tool-error' && typeof data.message === 'string') {
        setRuntimeError(data.message.slice(0, 300));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [mounted, instanceToken]);

  const srcDoc = useMemo(() => {
    if (!mounted) return '';
    return buildToolSandboxSrcDoc(tool, instanceToken);
  }, [mounted, tool.id, tool.title, tool.html, tool.css, tool.js, instanceToken]);

  return (
    <section
      id={`tool-${tool.id}`}
      className="my-8 scroll-mt-24 rounded-xl border border-stone-200 bg-white shadow-sm overflow-hidden not-prose"
      aria-label={tool.title || 'Interactive Tool'}
    >
      {/* Editorial Header */}
      <div className="px-5 py-4 bg-stone-50 border-b border-stone-200 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-emerald-800 mb-1">
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>Interactive Tool</span>
            {previewMode && (
              <span className="text-[10px] font-mono text-stone-500 normal-case tracking-normal">
                · Sandboxed Preview
              </span>
            )}
          </div>
          <h3 className="font-serif text-xl font-bold text-stone-900 leading-snug">
            {tool.title}
          </h3>
          {tool.description && (
            <p className="text-sm text-stone-600 mt-1 leading-relaxed">{tool.description}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tool.instructions && tool.instructions.trim() && (
            <button
              type="button"
              onClick={() => setShowInstructions(v => !v)}
              aria-expanded={showInstructions}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-200 rounded-md hover:bg-stone-100 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-700" />
              <span>{showInstructions ? 'Hide Guide' : 'How to Use'}</span>
            </button>
          )}
          {previewMode && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Preview</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Instructions */}
      {showInstructions && tool.instructions && (
        <div className="px-5 py-3 bg-emerald-50/60 border-b border-stone-200 text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line">
          {tool.instructions}
        </div>
      )}

      {/* Sandboxed Execution Surface (Hydration-safe: mounts iframe strictly after client mount) */}
      <div className="p-4 sm:p-5 bg-white">
        {mounted ? (
          <iframe
            ref={iframeRef}
            key={instanceToken}
            title={tool.title || 'Interactive Tool'}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            style={{ height: `${frameHeight}px` }}
            className="w-full border-0 block bg-transparent transition-[height] duration-150 ease-out"
          />
        ) : (
          <div
            className="w-full flex items-center justify-center text-xs text-stone-500 bg-stone-50 rounded-lg border border-dashed border-stone-200"
            style={{ height: '160px' }}
          >
            Interactive tool: {tool.title}
          </div>
        )}

        {previewMode && runtimeError && (
          <div className="mt-3 p-2.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div>
              <strong className="font-semibold">Tool JavaScript Error:</strong> {runtimeError}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
