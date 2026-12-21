import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Calculator,
  Play,
  Search,
  X
} from 'lucide-react';
import { Article, ArticleInteractiveTool, CategoryHubConfig } from '../types/blog';
import { getCategoryHubByName, CATEGORY_HUBS } from '../data/categories';
import { Link, getArticlePath, getCategoryPath } from '../utils/router';
import {
  extractPublicToolsDirectoryEntries,
  PublicToolDirectoryEntry,
  normalizeArticleTools
} from '../utils/interactiveTools';
import { InteractiveToolFrame } from './InteractiveToolFrame';

export interface ToolsPageProps {
  articles: Article[];
  categories?: CategoryHubConfig[];
  isLoadingCatalog?: boolean;
  onSelectArticle: (article: Article) => void;
  onHydrateArticle?: (article: Article) => void;
  onBackToHome: () => void;
}

export const ToolsPage: React.FC<ToolsPageProps> = ({
  articles,
  categories,
  isLoadingCatalog = false,
  onSelectArticle,
  onHydrateArticle,
  onBackToHome
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeEntry, setActiveEntry] = useState<PublicToolDirectoryEntry | null>(null);
  const [resolvedTool, setResolvedTool] = useState<ArticleInteractiveTool | null>(null);
  const [isLoadingToolCode, setIsLoadingToolCode] = useState(false);
  const [toolLoadError, setToolLoadError] = useState<string | null>(null);

  const activeCategories = categories && categories.length > 0 ? categories : CATEGORY_HUBS;

  const toolEntries = useMemo(() => {
    return extractPublicToolsDirectoryEntries(articles);
  }, [articles]);

  const articleToolCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of toolEntries) {
      counts.set(entry.article.id, (counts.get(entry.article.id) || 0) + 1);
    }
    return counts;
  }, [toolEntries]);

  const availableCategorySlugs = useMemo(() => {
    const slugs = new Set<string>();
    for (const entry of toolEntries) {
      slugs.add(getCategoryHubByName(entry.article.category).slug);
    }
    return slugs;
  }, [toolEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return toolEntries.filter(entry => {
      if (selectedCategory !== 'all') {
        const hub = getCategoryHubByName(entry.article.category);
        if (hub.slug !== selectedCategory) return false;
      }
      if (!q) return true;
      const haystack = `${entry.tool.title} ${entry.tool.description} ${entry.article.title} ${entry.article.category}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [toolEntries, selectedCategory, searchQuery]);

  const distinctArticleCount = articleToolCounts.size;

  const closeToolModal = () => {
    setActiveEntry(null);
    setResolvedTool(null);
    setIsLoadingToolCode(false);
    setToolLoadError(null);
  };

  useEffect(() => {
    if (!activeEntry) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeToolModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeEntry]);

  const handleLaunchTool = async (entry: PublicToolDirectoryEntry) => {
    setActiveEntry(entry);
    setToolLoadError(null);

    if (entry.hasInlineSource) {
      setResolvedTool(entry.tool);
      setIsLoadingToolCode(false);
      return;
    }

    setResolvedTool(null);
    setIsLoadingToolCode(true);
    try {
      const { fetchArticleBySlugRest } = await import('../services/firestore-rest');
      const fullArticle = await fetchArticleBySlugRest(entry.article.slug);
      if (fullArticle) {
        onHydrateArticle?.(fullArticle);
        const freshTools = normalizeArticleTools(fullArticle.tools).filter(
          t => t.isEnabled !== false
        );
        const matched = freshTools.find(t => t.id === entry.tool.id) || freshTools[0];
        if (matched && ((matched.html && matched.html.trim()) || (matched.js && matched.js.trim()))) {
          setResolvedTool(matched);
          setIsLoadingToolCode(false);
          return;
        }
      }
      setToolLoadError('Unable to load interactive tool code right now. Open the associated article to use it directly.');
    } catch {
      setToolLoadError('Network delay loading interactive tool. You can open the full article directly below.');
    } finally {
      setIsLoadingToolCode(false);
    }
  };

  const findFullArticleForEntry = (entry: PublicToolDirectoryEntry): Article | undefined => {
    return articles.find(a => a.id === entry.article.id || a.slug === entry.article.slug);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-900">
      {/* Top Breadcrumb Bar */}
      <div className="border-b border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between text-xs">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-stone-500">
            <Link href="/" onClick={onBackToHome} className="hover:text-blue-900">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-stone-900">Interactive Tools</span>
          </nav>
          <Link
            href="/"
            onClick={onBackToHome}
            className="flex items-center gap-1.5 text-stone-600 hover:text-blue-900 font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-10">
        {/* Editorial Page Header */}
        <header className="border-b border-stone-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="text-xs font-mono uppercase tracking-widest text-emerald-800 font-semibold flex items-center gap-2">
              <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
              <span>EIRVAN Interactive Utilities</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">
              Interactive Tools &amp; Calculators
            </h1>
            <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
              Practical calculators, scoring models, and interactive estimators built directly into published EIRVAN research dispatches. Launch any tool directly or read its companion article for methodology and citations.
            </p>
          </div>

          <div className="flex items-center gap-6 text-xs font-mono text-stone-600 shrink-0 border-t lg:border-t-0 pt-4 lg:pt-0 border-stone-200">
            <div>
              <span className="block text-xl font-serif font-bold text-stone-900 tabular-nums">
                {toolEntries.length}
              </span>
              <span>Active Tools</span>
            </div>
            <div className="h-8 w-px bg-stone-200" aria-hidden="true" />
            <div>
              <span className="block text-xl font-serif font-bold text-stone-900 tabular-nums">
                {distinctArticleCount}
              </span>
              <span>Published Articles</span>
            </div>
          </div>
        </header>

        {/* Filter Controls */}
        {toolEntries.length > 0 && (
          <section
            aria-label="Filter Interactive Tools"
            className="flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search tools, calculators, or article topics..."
                aria-label="Search interactive tools"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-stone-200 rounded-lg text-stone-900 placeholder:text-stone-400 focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3.5 py-2 rounded-lg border transition-colors cursor-pointer min-h-[38px] ${
                  selectedCategory === 'all'
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-blue-900'
                }`}
              >
                All Tools ({toolEntries.length})
              </button>
              {activeCategories
                .filter(hub => availableCategorySlugs.has(hub.slug))
                .map(hub => {
                  const count = toolEntries.filter(
                    e => getCategoryHubByName(e.article.category).slug === hub.slug
                  ).length;
                  const isActive = selectedCategory === hub.slug;
                  return (
                    <button
                      key={hub.slug}
                      type="button"
                      onClick={() => setSelectedCategory(hub.slug)}
                      className={`px-3.5 py-2 rounded-lg border transition-colors cursor-pointer min-h-[38px] ${
                        isActive
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-200 hover:border-blue-900'
                      }`}
                    >
                      {hub.shortLabel || hub.name} ({count})
                    </button>
                  );
                })}
            </div>
          </section>
        )}

        {/* Tool Directory Grid */}
        {isLoadingCatalog && toolEntries.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-label="Loading tools">
            {[1, 2].map(n => (
              <div
                key={n}
                className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4 animate-pulse"
              >
                <div className="h-3 w-28 bg-stone-200 rounded" />
                <div className="h-6 w-3/4 bg-stone-200 rounded" />
                <div className="h-4 w-full bg-stone-100 rounded" />
                <div className="h-10 w-36 bg-stone-200 rounded-lg" />
              </div>
            ))}
          </div>
        ) : filteredEntries.length > 0 ? (
          <section aria-label="Available Interactive Tools" className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredEntries.map(entry => {
              const catHub = getCategoryHubByName(entry.article.category);
              const articleUrl = getArticlePath(entry.article.slug);
              const deepToolUrl = `${articleUrl}#tool-${entry.tool.id}`;
              const formattedDate = new Date(
                entry.article.publishedAt || entry.article.updatedAt
              ).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC'
              });
              const multiToolTotal = articleToolCounts.get(entry.article.id) || 1;
              const matchedFullArticle = findFullArticleForEntry(entry);

              return (
                <article
                  key={entry.key}
                  className="bg-white border border-stone-200 rounded-2xl p-6 flex flex-col justify-between gap-6 hover:shadow-md transition-shadow"
                >
                  <div className="space-y-3">
                    <div className="flex items-center flex-wrap gap-2 text-xs font-medium text-stone-500">
                      <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold uppercase tracking-wider">
                        <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Interactive Tool</span>
                      </span>
                      <span aria-hidden="true" className="text-stone-300">·</span>
                      <Link
                        href={getCategoryPath(catHub.name)}
                        className="text-blue-900 font-semibold hover:underline"
                      >
                        {catHub.name}
                      </Link>
                      {multiToolTotal > 1 && (
                        <>
                          <span aria-hidden="true" className="text-stone-300">·</span>
                          <span className="font-mono text-[11px] text-stone-500">
                            {multiToolTotal} tools in article
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 leading-snug">
                      {entry.tool.title}
                    </h2>

                    <p className="text-sm text-stone-600 leading-relaxed">
                      {entry.tool.description || entry.article.summary}
                    </p>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-stone-100">
                    {/* Associated Article Reference */}
                    <div className="space-y-1">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
                        Featured In Published Article · {formattedDate}
                      </span>
                      <Link
                        href={deepToolUrl}
                        onClick={() => {
                          if (matchedFullArticle) onSelectArticle(matchedFullArticle);
                        }}
                        className="inline-flex items-start gap-1.5 text-sm font-serif font-semibold text-stone-900 hover:text-blue-900 hover:underline leading-snug"
                      >
                        <BookOpen className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{entry.article.title}</span>
                      </Link>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleLaunchTool(entry)}
                        className="px-4 py-2.5 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open Tool</span>
                      </button>

                      <Link
                        href={deepToolUrl}
                        className="px-4 py-2.5 bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 hover:border-blue-900 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <span>Read Article</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto space-y-4">
            <Calculator className="w-8 h-8 text-stone-300 mx-auto" aria-hidden="true" />
            <h2 className="text-xl font-serif font-bold text-stone-900">
              {toolEntries.length === 0
                ? 'No Interactive Tools Published Yet'
                : 'No Matching Tools Found'}
            </h2>
            <p className="text-sm text-stone-600 leading-relaxed">
              {toolEntries.length === 0
                ? 'Interactive calculators and utilities appear here automatically whenever a published article includes enabled tools.'
                : 'Try clearing your search filter or switching to All Tools.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {toolEntries.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }}
                  className="px-4 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-900 transition-colors cursor-pointer"
                >
                  Reset Filters
                </button>
              ) : (
                <Link
                  href="/"
                  className="px-5 py-2.5 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-900 transition-colors"
                >
                  Browse Published Articles
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sandboxed Interactive Tool Runner Modal */}
      {activeEntry && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={activeEntry.tool.title}
          onClick={e => {
            if (e.target === e.currentTarget) closeToolModal();
          }}
        >
          <div className="w-full max-w-3xl bg-[#FAF9F6] border border-stone-200 rounded-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-white border-b border-stone-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
                  Companion Article
                </span>
                <Link
                  href={`${getArticlePath(activeEntry.article.slug)}#tool-${activeEntry.tool.id}`}
                  onClick={closeToolModal}
                  className="text-sm font-serif font-bold text-blue-900 hover:underline truncate block"
                >
                  {activeEntry.article.title}
                </Link>
              </div>
              <button
                type="button"
                onClick={closeToolModal}
                aria-label="Close tool"
                className="p-2 rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 cursor-pointer shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 sm:p-6 max-h-[80vh] overflow-y-auto">
              {isLoadingToolCode ? (
                <div className="py-12 text-center space-y-3">
                  <div className="w-7 h-7 rounded-full border-2 border-blue-900 border-t-transparent animate-spin mx-auto" />
                  <p className="text-xs font-mono text-stone-500">
                    Loading sandboxed interactive tool...
                  </p>
                </div>
              ) : resolvedTool ? (
                <InteractiveToolFrame tool={resolvedTool} />
              ) : (
                <div className="p-6 bg-white rounded-xl border border-stone-200 text-center space-y-3">
                  <p className="text-sm text-stone-700">
                    {toolLoadError || 'This interactive tool can be opened inside its companion article.'}
                  </p>
                  <Link
                    href={`${getArticlePath(activeEntry.article.slug)}#tool-${activeEntry.tool.id}`}
                    onClick={closeToolModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-900 text-white text-xs font-semibold rounded-lg hover:bg-blue-900"
                  >
                    <span>Open Companion Article</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
