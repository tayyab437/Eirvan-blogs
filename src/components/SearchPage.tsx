import React, { useMemo, useState } from 'react';
import { ArrowLeft, Search, BookOpen } from 'lucide-react';
import type { Article } from '../types/blog';
import type {
  AdConsentPreferences,
  AdDeviceCategory,
  PublicAdvertisingBundle
} from '../types/advertising';
import { resolveEligiblePlacementsForSurface } from '../utils/advertisingSecurity';
import { ArticleCard } from './ArticleCard';
import { AdPlacement } from './advertising/AdPlacement';
import { Link } from '../utils/router';

interface SearchPageProps {
  articles: Article[];
  initialQuery?: string;
  advertisingBundle?: PublicAdvertisingBundle | null;
  adConsent?: AdConsentPreferences;
  deviceCategory?: AdDeviceCategory;
  onSelectArticle: (article: Article) => void;
  onToggleBookmark: (articleId: string) => void;
}

export const SearchPage: React.FC<SearchPageProps> = ({
  articles,
  initialQuery = '',
  advertisingBundle = null,
  adConsent,
  deviceCategory = 'desktop',
  onSelectArticle,
  onToggleBookmark
}) => {
  const [query, setQuery] = useState(initialQuery);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return articles.slice(0, 12);
    return articles.filter(a => {
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.targetKeywords?.some(k => k.toLowerCase().includes(q)) ||
        a.tags?.some(t => t.toLowerCase().includes(q))
      );
    });
  }, [articles, query]);

  const searchAdSlot = useMemo(() => {
    if (!advertisingBundle || !adConsent || results.length === 0) return null;
    return resolveEligiblePlacementsForSurface({
      placements: advertisingBundle.placements,
      networks: advertisingBundle.networks,
      settings: advertisingBundle.settings,
      consent: adConsent,
      placementTypes: ['search-page'],
      routeType: 'search',
      pathname: '/search',
      deviceCategory
    });
  }, [advertisingBundle, adConsent, results.length, deviceCategory]);

  return (
    <div className="bg-[#FAF9F6] text-stone-900 min-h-screen">
      <div className="border-b border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between text-xs">
          <Link
            href="/"
            className="flex items-center gap-1.5 text-stone-600 hover:text-blue-900 font-medium transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Dispatch Index</span>
          </Link>
          <span className="font-mono text-stone-500">SEARCH ARCHIVE</span>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <header className="space-y-4 border-b border-stone-200 pb-8">
          <span className="text-xs font-mono uppercase tracking-widest text-stone-500 block">
            Archive Discovery
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-stone-900">
            Search EIRVAN Dispatches
          </h1>
          <div className="relative max-w-2xl">
            <Search
              className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              aria-label="Search published articles"
              placeholder="Search headlines, categories, topics, or keywords..."
              className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-stone-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-900 text-stone-900"
            />
          </div>
          <p className="text-xs font-mono text-stone-500">
            {query.trim()
              ? `${results.length} matching dispatch${results.length === 1 ? '' : 'es'} for "${query.trim()}"`
              : `Showing ${results.length} recent dispatches`}
          </p>
        </header>

        {searchAdSlot &&
          searchAdSlot.mode !== 'blocked' &&
          searchAdSlot.placements.slice(0, 1).map(plc => (
            <AdPlacement
              key={plc.id}
              placement={plc}
              network={searchAdSlot.network}
              mode={searchAdSlot.mode}
              deviceCategory={deviceCategory}
              routeType="search"
              disclosureText={advertisingBundle?.settings.disclosureText}
              nonPersonalized={searchAdSlot.nonPersonalized}
            />
          ))}

        {results.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {results.map(art => (
              <ArticleCard
                key={art.id}
                article={art}
                variant="secondary"
                onSelect={onSelectArticle}
                onToggleBookmark={onToggleBookmark}
              />
            ))}
          </div>
        ) : (
          <div className="p-10 bg-white border border-stone-200 rounded-2xl text-center space-y-3">
            <BookOpen className="w-7 h-7 text-stone-400 mx-auto" aria-hidden="true" />
            <h2 className="text-lg font-serif font-semibold text-stone-900">
              No dispatches matched &ldquo;{query}&rdquo;
            </h2>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="px-4 py-2 text-xs font-semibold bg-stone-900 text-white rounded-lg cursor-pointer"
            >
              Reset Search
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
export default SearchPage;
