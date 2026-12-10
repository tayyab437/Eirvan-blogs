import React, { useEffect, useState } from 'react';
import {
  ArticleInteractiveTool,
  HeadingItem,
  ToolPlacementPosition
} from '../../types/blog';
import {
  MAX_TOOLS_PER_ARTICLE,
  MAX_TOOL_HTML_BYTES,
  MAX_TOOL_CSS_BYTES,
  MAX_TOOL_JS_BYTES,
  TOOL_POSITION_LABELS,
  VALID_TOOL_POSITIONS,
  validateInteractiveToolDraft
} from '../../utils/interactiveTools';
import { CodeEditorField } from './CodeEditorField';
import { InteractiveToolFrame } from '../InteractiveToolFrame';
import {
  Plus,
  Wrench,
  Eye,
  Save,
  Trash2,
  Edit3,
  Power,
  AlertCircle,
  CheckCircle2,
  X,
  ShieldCheck,
  Sparkles
} from 'lucide-react';

interface InteractiveToolBuilderProps {
  tools: ArticleInteractiveTool[];
  headings: HeadingItem[];
  focusedToolId?: string | null;
  onClearFocus?: () => void;
  onChangeTools: (nextTools: ArticleInteractiveTool[]) => void;
}

const STARTER_CALCULATOR_TEMPLATE = {
  title: 'Compound Return Estimator',
  description: 'Calculate projected value over time using principal, annual rate, and compounding years.',
  instructions: 'Enter initial investment, expected annual percentage rate, and duration in years, then click Calculate.',
  html: `<div class="calc-grid">
  <label class="field">
    <span>Initial Amount ($)</span>
    <input id="principal" type="number" min="0" value="1000" />
  </label>
  <label class="field">
    <span>Annual Rate (%)</span>
    <input id="rate" type="number" step="0.1" value="7" />
  </label>
  <label class="field">
    <span>Years</span>
    <input id="years" type="number" min="1" max="100" value="10" />
  </label>
</div>
<button id="calcBtn" type="button" class="calc-btn">Calculate Total</button>
<div id="result" class="calc-result" aria-live="polite"></div>`,
  css: `.calc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 14px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; color: #44403c; }
.field input { padding: 9px 11px; border: 1px solid #d6d3d1; border-radius: 8px; font-size: 14px; }
.calc-btn { background: #047857; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-size: 14px; font-weight: 600; cursor: pointer; }
.calc-btn:hover { background: #065f46; }
.calc-result { margin-top: 14px; padding: 12px 14px; border-radius: 8px; background: #ecfdf5; border: 1px solid #a7f3d0; font-size: 15px; font-weight: 600; color: #065f46; }`,
  js: `function runCalc() {
  var p = parseFloat(document.getElementById('principal').value) || 0;
  var r = (parseFloat(document.getElementById('rate').value) || 0) / 100;
  var y = parseFloat(document.getElementById('years').value) || 0;
  var total = p * Math.pow(1 + r, y);
  document.getElementById('result').textContent =
    'Projected Value after ' + y + ' years: $' + total.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
document.getElementById('calcBtn').addEventListener('click', runCalc);
runCalc();`
};

function createEmptyToolDraft(): ArticleInteractiveTool {
  const now = new Date().toISOString();
  return {
    id: `tool-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    description: '',
    instructions: '',
    html: '',
    css: '',
    js: '',
    position: 'after-intro',
    isEnabled: true,
    createdAt: now,
    updatedAt: now
  };
}

export const InteractiveToolBuilder: React.FC<InteractiveToolBuilderProps> = ({
  tools,
  headings,
  focusedToolId,
  onClearFocus,
  onChangeTools
}) => {
  const [editingDraft, setEditingDraft] = useState<ArticleInteractiveTool | null>(null);
  const [isNewDraft, setIsNewDraft] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [draftErrors, setDraftErrors] = useState<string[]>([]);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!focusedToolId) return;
    const target = tools.find(t => t.id === focusedToolId);
    if (target) {
      setEditingDraft({ ...target });
      setIsNewDraft(false);
      setShowLivePreview(true);
      setDraftErrors([]);
      onClearFocus?.();
    }
  }, [focusedToolId, tools]);

  const handleStartNew = () => {
    if (tools.length >= MAX_TOOLS_PER_ARTICLE) {
      setDraftErrors([`Maximum ${MAX_TOOLS_PER_ARTICLE} interactive tools allowed per article.`]);
      return;
    }
    setEditingDraft(createEmptyToolDraft());
    setIsNewDraft(true);
    setShowLivePreview(true);
    setDraftErrors([]);
    setSavedBanner(null);
    setPreviewNonce(n => n + 1);
  };

  const handleLoadStarter = () => {
    if (!editingDraft) return;
    setEditingDraft({
      ...editingDraft,
      title: editingDraft.title.trim() ? editingDraft.title : STARTER_CALCULATOR_TEMPLATE.title,
      description: editingDraft.description.trim()
        ? editingDraft.description
        : STARTER_CALCULATOR_TEMPLATE.description,
      instructions: editingDraft.instructions?.trim()
        ? editingDraft.instructions
        : STARTER_CALCULATOR_TEMPLATE.instructions,
      html: STARTER_CALCULATOR_TEMPLATE.html,
      css: STARTER_CALCULATOR_TEMPLATE.css,
      js: STARTER_CALCULATOR_TEMPLATE.js
    });
    setPreviewNonce(n => n + 1);
    setShowLivePreview(true);
  };

  const handleSaveDraft = () => {
    if (!editingDraft) return;
    const errors = validateInteractiveToolDraft(editingDraft);
    if (errors.length > 0) {
      setDraftErrors(errors);
      return;
    }

    const now = new Date().toISOString();
    const cleanTool: ArticleInteractiveTool = {
      ...editingDraft,
      title: editingDraft.title.trim(),
      description: editingDraft.description.trim(),
      ...(editingDraft.instructions?.trim()
        ? { instructions: editingDraft.instructions.trim() }
        : {}),
      headingId:
        editingDraft.position === 'after-heading' ? editingDraft.headingId?.trim() : undefined,
      updatedAt: now
    };
    if (!cleanTool.instructions) delete cleanTool.instructions;
    if (!cleanTool.headingId) delete cleanTool.headingId;

    const existingIdx = tools.findIndex(t => t.id === cleanTool.id);
    const nextTools =
      existingIdx >= 0
        ? tools.map(t => (t.id === cleanTool.id ? cleanTool : t))
        : [...tools, cleanTool];

    onChangeTools(nextTools);
    setEditingDraft(null);
    setIsNewDraft(false);
    setDraftErrors([]);
    setSavedBanner(`Tool "${cleanTool.title}" staged in this article. Click Save/Update Story to persist.`);
  };

  const handleRemoveTool = (toolId: string) => {
    const next = tools.filter(t => t.id !== toolId);
    onChangeTools(next);
    if (editingDraft?.id === toolId) {
      setEditingDraft(null);
      setIsNewDraft(false);
    }
    setConfirmRemoveId(null);
  };

  const handleToggleEnabled = (toolId: string) => {
    const now = new Date().toISOString();
    onChangeTools(
      tools.map(t =>
        t.id === toolId ? { ...t, isEnabled: !t.isEnabled, updatedAt: now } : t
      )
    );
  };

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-stone-900">
              Interactive Tools ({tools.length}/{MAX_TOOLS_PER_ARTICLE})
            </h3>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Embed working calculators, estimators, or interactive widgets isolated inside strict zero-privilege sandboxes.
          </p>
        </div>
        <button
          type="button"
          onClick={handleStartNew}
          disabled={tools.length >= MAX_TOOLS_PER_ARTICLE}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 transition cursor-pointer disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" /> Add Interactive Tool
        </button>
      </div>

      {savedBanner && (
        <div className="p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            {savedBanner}
          </span>
          <button
            type="button"
            onClick={() => setSavedBanner(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Existing Attached Tools List */}
      {tools.length > 0 && (
        <div className="space-y-2.5">
          {tools.map((tool, index) => (
            <div
              key={tool.id}
              className="rounded-lg border border-stone-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono text-stone-400">#{index + 1}</span>
                  <span className="text-sm font-bold text-stone-900 truncate">{tool.title}</span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${
                      tool.isEnabled
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-stone-100 text-stone-500 border border-stone-200'
                    }`}
                  >
                    {tool.isEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                  <span className="text-[11px] font-medium text-stone-600 bg-stone-100 px-2 py-0.5 rounded">
                    {TOOL_POSITION_LABELS[tool.position]}
                    {tool.position === 'after-heading' && tool.headingId ? ` (#${tool.headingId})` : ''}
                  </span>
                </div>
                {tool.description && (
                  <p className="text-xs text-stone-500 mt-1 line-clamp-1">{tool.description}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleEnabled(tool.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-stone-200 rounded hover:bg-stone-100 cursor-pointer"
                >
                  <Power className="w-3 h-3" /> {tool.isEnabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDraft({ ...tool });
                    setIsNewDraft(false);
                    setShowLivePreview(true);
                    setDraftErrors([]);
                    setPreviewNonce(n => n + 1);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-stone-800 text-white rounded hover:bg-stone-700 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
                {confirmRemoveId === tool.id ? (
                  <div className="inline-flex items-center gap-1 bg-red-50 border border-red-200 rounded px-2 py-1">
                    <button
                      type="button"
                      onClick={() => handleRemoveTool(tool.id)}
                      className="text-[11px] font-bold text-red-700 hover:underline cursor-pointer"
                    >
                      Confirm Remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveId(null)}
                      className="text-[11px] text-stone-500 hover:text-stone-800 ml-1 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveId(tool.id)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-red-700 border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Remove Tool
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dedicated HTML / CSS / JS Tool Builder Drawer */}
      {editingDraft && (
        <div className="rounded-xl border border-emerald-200 bg-white p-4 sm:p-5 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <span className="text-sm font-bold text-stone-900">
                {isNewDraft ? 'New Interactive Tool' : `Editing: ${editingDraft.title || 'Untitled Tool'}`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadStarter}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-stone-700 bg-stone-100 border border-stone-200 rounded hover:bg-stone-200 cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-emerald-700" /> Load Sample Calculator
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingDraft(null);
                  setDraftErrors([]);
                }}
                className="p-1 text-stone-400 hover:text-stone-800 rounded hover:bg-stone-100 cursor-pointer"
                aria-label="Close tool editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {draftErrors.length > 0 && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-red-600" /> Fix tool validation errors:
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {draftErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Tool Metadata & Position Settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1">
                Tool Title *
              </label>
              <input
                type="text"
                value={editingDraft.title}
                onChange={e => setEditingDraft({ ...editingDraft, title: e.target.value })}
                placeholder="e.g. Compound Interest Calculator"
                maxLength={200}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1">
                Position Within Article
              </label>
              <select
                value={editingDraft.position}
                onChange={e =>
                  setEditingDraft({
                    ...editingDraft,
                    position: e.target.value as ToolPlacementPosition
                  })
                }
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
              >
                {VALID_TOOL_POSITIONS.map(pos => (
                  <option key={pos} value={pos}>
                    {TOOL_POSITION_LABELS[pos]}
                  </option>
                ))}
              </select>
            </div>

            {editingDraft.position === 'after-heading' && (
              <div className="md:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1">
                  Target Section Heading
                </label>
                {headings.length > 0 ? (
                  <select
                    value={editingDraft.headingId || ''}
                    onChange={e =>
                      setEditingDraft({ ...editingDraft, headingId: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-stone-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    <option value="">Select heading...</option>
                    {headings.map(h => (
                      <option key={h.id} value={h.id}>
                        {h.level === 3 ? '↳ ' : ''}
                        {h.text} (#{h.id})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={editingDraft.headingId || ''}
                    onChange={e =>
                      setEditingDraft({ ...editingDraft, headingId: e.target.value })
                    }
                    placeholder="Enter target heading id (e.g. calculation-formula)"
                    className="w-full px-3 py-2 text-sm border border-stone-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1">
                Short Description
              </label>
              <input
                type="text"
                value={editingDraft.description}
                onChange={e =>
                  setEditingDraft({ ...editingDraft, description: e.target.value })
                }
                placeholder="Brief summary shown under the tool title"
                maxLength={1000}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-600 mb-1">
                Optional Instructions
              </label>
              <input
                type="text"
                value={editingDraft.instructions || ''}
                onChange={e =>
                  setEditingDraft({ ...editingDraft, instructions: e.target.value })
                }
                placeholder="Shown in collapsible 'How to Use' guide for readers"
                maxLength={3000}
                className="w-full px-3 py-2 text-sm border border-stone-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={editingDraft.isEnabled}
              onChange={e =>
                setEditingDraft({ ...editingDraft, isEnabled: e.target.checked })
              }
              className="w-4 h-4 text-emerald-700 rounded"
            />
            <span>Enabled on published article (uncheck to temporarily hide without deleting code)</span>
          </label>

          {/* Three Separate Code Editors: HTML, CSS, JavaScript */}
          <div className="space-y-4">
            <CodeEditorField
              language="html"
              label="HTML"
              value={editingDraft.html}
              onChange={next => setEditingDraft({ ...editingDraft, html: next })}
              maxLength={MAX_TOOL_HTML_BYTES}
              rows={9}
              placeholder={'<div class="tool-box">\n  <label>Input <input id="val" type="number" value="10" /></label>\n</div>'}
            />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <CodeEditorField
                language="css"
                label="CSS"
                value={editingDraft.css}
                onChange={next => setEditingDraft({ ...editingDraft, css: next })}
                maxLength={MAX_TOOL_CSS_BYTES}
                rows={9}
                placeholder={'.tool-box { padding: 12px; border-radius: 8px; }'}
              />
              <CodeEditorField
                language="javascript"
                label="JavaScript"
                value={editingDraft.js}
                onChange={next => setEditingDraft({ ...editingDraft, js: next })}
                maxLength={MAX_TOOL_JS_BYTES}
                rows={9}
                placeholder={'document.getElementById("val").addEventListener("input", function() {\n  // Tool logic runs strictly inside sandbox\n});'}
              />
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowLivePreview(true);
                  setPreviewNonce(n => n + 1);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-stone-100 text-stone-800 border border-stone-200 rounded-md hover:bg-stone-200 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-emerald-700" />
                {showLivePreview ? 'Refresh Live Preview' : 'Preview Tool'}
              </button>
              {!isNewDraft && (
                <button
                  type="button"
                  onClick={() => handleRemoveTool(editingDraft.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Tool
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingDraft(null);
                  setDraftErrors([]);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-stone-600 bg-white border border-stone-200 rounded-md hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-md hover:bg-emerald-800 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Save Tool
              </button>
            </div>
          </div>

          {/* Live Sandboxed Preview */}
          {showLivePreview && (
            <div className="pt-2">
              <InteractiveToolFrame
                tool={{
                  id: editingDraft.id,
                  title: editingDraft.title.trim() || 'Untitled Interactive Tool',
                  description: editingDraft.description.trim(),
                  instructions: editingDraft.instructions?.trim(),
                  html: editingDraft.html,
                  css: editingDraft.css,
                  js: editingDraft.js
                }}
                previewMode={true}
                refreshNonce={previewNonce}
                onRefresh={() => setPreviewNonce(n => n + 1)}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
