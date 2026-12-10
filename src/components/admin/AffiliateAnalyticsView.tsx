import React, { useMemo } from 'react';
import {
  BarChart3,
  ExternalLink,
  Loader2,
  MousePointerClick,
  RefreshCw
} from 'lucide-react';
import type { Article } from '../../types/blog';
import type {
  AffiliateClickEvent,
  AffiliatePlatform,
  AffiliateProduct
} from '../../types/affiliate';
import { computeAffiliateAnalyticsSummary } from '../../services/affiliate-service';

interface AffiliateAnalyticsViewProps {
  clicks: AffiliateClickEvent[];
  products: AffiliateProduct[];
  platforms: AffiliatePlatform[];
  articles: Article[];
  loading: boolean;
  onRefresh: () => void;
}

export const AffiliateAnalyticsView: React.FC<AffiliateAnalyticsViewProps> = ({
  clicks,
  products,
  platforms,
  articles,
  loading,
  onRefresh
}) => {
  const summary = useMemo(
    () =>
      computeAffiliateAnalyticsSummary({
        clicks,
        products,
        platforms,
        articles
      }),
    [clicks, products, platforms, articles]
  );

  const maxDaily = Math.max(1, ...summary.dailyTrend.map(d => d.clicks));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-serif font-bold text-stone-900">
            First-Party Affiliate Outbound Click Analytics
          </h3>
          <p className="text-xs text-stone-500">
            Real outbound click events recorded by first-party endpoints into Firestore. No estimated commissions or fabricated conversions are displayed.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="px-3.5 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          <span>Refresh Clicks</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Total Recorded Clicks
          </span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.totalClicks.toLocaleString()}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">Loaded up to latest 1,000 events</span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Last 7 Days
          </span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.last7DaysClicks.toLocaleString()}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">Real outbound redirects</span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Last 30 Days
          </span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.last30DaysClicks.toLocaleString()}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">Rolling 30-day window</span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-stone-200">
          <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">
            Active Marketplaces
          </span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.byPlatform.length}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            {summary.byProduct.length} clicked products
          </span>
        </div>
      </div>

      {/* 14-Day Trend Bar Chart */}
      <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-stone-600 font-semibold">
            <BarChart3 className="w-4 h-4 text-blue-900" />
            <span>14-Day Click Trend (UTC)</span>
          </div>
          <span className="text-[11px] font-mono text-stone-400">Daily totals</span>
        </div>

        <div className="grid grid-cols-14 gap-1.5 items-end h-32 pt-4">
          {summary.dailyTrend.map(day => {
            const pct = Math.max(4, Math.round((day.clicks / maxDaily) * 100));
            return (
              <div key={day.date} className="flex flex-col items-center gap-1 h-full justify-end group">
                <span className="text-[10px] font-mono text-stone-500 tabular-nums opacity-80">
                  {day.clicks}
                </span>
                <div
                  title={`${day.date}: ${day.clicks} clicks`}
                  style={{ height: `${day.clicks === 0 ? 4 : pct}%` }}
                  className={`w-full rounded-t transition-colors ${
                    day.clicks > 0 ? 'bg-blue-900' : 'bg-stone-200'
                  }`}
                />
                <span className="text-[9px] font-mono text-stone-400 truncate max-w-full">
                  {day.date.slice(5)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Breakdown Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Products */}
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-wider text-stone-600 font-semibold">
            Clicks by Product
          </h4>
          {summary.byProduct.length === 0 ? (
            <p className="text-xs text-stone-500 py-4">No product clicks recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {summary.byProduct.slice(0, 10).map(row => (
                <div key={row.productId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-3">
                    <span className="font-medium text-stone-900 truncate">{row.title}</span>
                    <span className="font-mono text-stone-700 tabular-nums shrink-0">
                      {row.clicks} ({row.sharePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full bg-stone-900 rounded-full"
                      style={{ width: `${Math.max(3, row.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Clicks by Marketplace Platform */}
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-wider text-stone-600 font-semibold">
            Clicks by Marketplace Platform
          </h4>
          {summary.byPlatform.length === 0 ? (
            <p className="text-xs text-stone-500 py-4">No marketplace clicks recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {summary.byPlatform.map(row => (
                <div key={row.platformId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-3">
                    <span className="inline-flex items-center gap-2 font-medium text-stone-900">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: row.accentColor }}
                      />
                      <span>{row.name}</span>
                    </span>
                    <span className="font-mono text-stone-700 tabular-nums">
                      {row.clicks} ({row.sharePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(3, row.sharePct)}%`,
                        backgroundColor: row.accentColor
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Clicks by Article & Source */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-wider text-stone-600 font-semibold">
            Top Referring Articles
          </h4>
          {summary.byArticle.length === 0 ? (
            <p className="text-xs text-stone-500 py-4">No article-attributed affiliate clicks yet.</p>
          ) : (
            <div className="divide-y divide-stone-100 text-xs">
              {summary.byArticle.slice(0, 10).map(row => (
                <div key={row.articleId} className="py-2 flex items-center justify-between gap-3">
                  <span className="font-medium text-stone-800 truncate">{row.title}</span>
                  <span className="font-mono font-semibold text-stone-900 tabular-nums shrink-0">
                    {row.clicks} clicks
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
          <h4 className="text-xs font-mono uppercase tracking-wider text-stone-600 font-semibold">
            Recent Click Events
          </h4>
          {summary.recentClicks.length === 0 ? (
            <div className="py-4 text-xs text-stone-500 flex items-center gap-2">
              <MousePointerClick className="w-4 h-4 text-stone-400" />
              <span>Outbound link clicks appear here once visitors click affiliate buttons.</span>
            </div>
          ) : (
            <div className="divide-y divide-stone-100 text-[11px] max-h-64 overflow-y-auto">
              {summary.recentClicks.slice(0, 20).map(clk => (
                <div key={clk.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-stone-800 truncate">
                      {products.find(p => p.id === clk.productId)?.title || clk.productId}
                    </div>
                    <div className="font-mono text-stone-500">
                      {platforms.find(p => p.id === clk.platformId)?.name || clk.platformId} · {clk.source}
                      {clk.template ? ` · ${clk.template}` : ''}
                    </div>
                  </div>
                  <div className="text-right font-mono text-stone-400 shrink-0 flex items-center gap-1">
                    <span>{clk.createdAt.slice(0, 16).replace('T', ' ')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
