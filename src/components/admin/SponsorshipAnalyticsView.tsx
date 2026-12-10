import React, { useMemo } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import type {
  Advertiser,
  SponsoredPlacement,
  SponsorshipCampaign,
  SponsorshipEvent
} from '../../types/sponsorship';
import { computeSponsorshipAnalyticsSummary } from '../../services/sponsorship-service';

interface SponsorshipAnalyticsViewProps {
  events: SponsorshipEvent[];
  campaigns: SponsorshipCampaign[];
  placements: SponsoredPlacement[];
  advertisers: Advertiser[];
  loading: boolean;
  onRefresh: () => void;
}

export const SponsorshipAnalyticsView: React.FC<SponsorshipAnalyticsViewProps> = ({
  events,
  campaigns,
  placements,
  advertisers,
  loading,
  onRefresh
}) => {
  const summary = useMemo(
    () =>
      computeSponsorshipAnalyticsSummary({
        events,
        campaigns,
        placements,
        advertisers
      }),
    [events, campaigns, placements, advertisers]
  );

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-stone-900 text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="font-mono uppercase text-[10px] tracking-wider text-stone-300">
            First-Party Measured Telemetry · Zero PII
          </span>
          <h3 className="text-lg font-serif font-bold">
            Sponsorship Impressions, Clicks &amp; Measured CTR
          </h3>
          <p className="text-stone-300 max-w-2xl leading-relaxed">
            Every figure below comes strictly from recorded <code className="text-amber-300">sponsorshipEvents</code> documents. When impressions are zero, CTR displays cleanly as N/A without estimated conversions or fabricated revenue.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="px-4 py-2 bg-white text-stone-900 hover:bg-stone-100 font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Analytics</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 bg-white border border-stone-200 rounded-xl">
          <span className="text-[11px] font-mono uppercase text-stone-500 block">Impressions</span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.totalImpressions.toLocaleString()}
          </div>
        </div>
        <div className="p-4 bg-white border border-stone-200 rounded-xl">
          <span className="text-[11px] font-mono uppercase text-stone-500 block">Total Clicks</span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.totalClicks.toLocaleString()}
          </div>
        </div>
        <div className="p-4 bg-white border border-stone-200 rounded-xl">
          <span className="text-[11px] font-mono uppercase text-stone-500 block">Measured CTR</span>
          <div className="text-2xl font-serif font-bold text-blue-900 mt-1 tabular-nums">
            {summary.measuredCtrPct !== null ? `${summary.measuredCtrPct}%` : 'N/A'}
          </div>
        </div>
        <div className="p-4 bg-white border border-stone-200 rounded-xl">
          <span className="text-[11px] font-mono uppercase text-stone-500 block">Article Views</span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.sponsoredArticleViews.toLocaleString()}
          </div>
        </div>
        <div className="p-4 bg-white border border-stone-200 rounded-xl">
          <span className="text-[11px] font-mono uppercase text-stone-500 block">Product Clicks</span>
          <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
            {summary.sponsoredProductClicks.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Campaign Performance */}
        <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
          <h4 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-900" />
            <span>Campaign Performance</span>
          </h4>
          {summary.byCampaign.length === 0 ? (
            <p className="text-stone-500 py-4">No campaign events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 font-mono text-[10px] uppercase">
                    <th className="py-2 pr-3">Campaign</th>
                    <th className="py-2 px-2 text-right">Imps</th>
                    <th className="py-2 px-2 text-right">Clicks</th>
                    <th className="py-2 px-2 text-right">CTR</th>
                    <th className="py-2 pl-2 text-right">Art Views</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {summary.byCampaign.map(row => (
                    <tr key={row.campaignId}>
                      <td className="py-2 pr-3">
                        <div className="font-semibold text-stone-900">{row.title}</div>
                        <div className="text-[11px] text-stone-500">{row.advertiserName}</div>
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">{row.impressions}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold">{row.clicks}</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {row.ctrPct !== null ? `${row.ctrPct}%` : 'N/A'}
                      </td>
                      <td className="py-2 pl-2 text-right tabular-nums">{row.articleViews}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Placement Performance */}
        <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
          <h4 className="font-serif font-bold text-base text-stone-900">Placement Breakdown</h4>
          {summary.byPlacement.length === 0 ? (
            <p className="text-stone-500 py-4">No placement events recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500 font-mono text-[10px] uppercase">
                    <th className="py-2 pr-3">Placement</th>
                    <th className="py-2 px-2">Slot</th>
                    <th className="py-2 px-2 text-right">Imps</th>
                    <th className="py-2 px-2 text-right">Clicks</th>
                    <th className="py-2 pl-2 text-right">CTR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {summary.byPlacement.map(row => (
                    <tr key={row.placementId}>
                      <td className="py-2 pr-3 font-medium text-stone-900">{row.title}</td>
                      <td className="py-2 px-2 font-mono text-[10px] text-stone-500">{row.slot}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{row.impressions}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold">{row.clicks}</td>
                      <td className="py-2 pl-2 text-right tabular-nums">
                        {row.ctrPct !== null ? `${row.ctrPct}%` : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 14-day Trend */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
        <h4 className="font-serif font-bold text-base text-stone-900">14-Day Measured Trend</h4>
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
          {summary.dailyTrend.map(day => (
            <div key={day.date} className="p-2.5 bg-stone-50 border border-stone-200 rounded-lg">
              <div className="font-mono text-[10px] text-stone-500">{day.date.slice(5)}</div>
              <div className="text-stone-900 font-semibold mt-1 tabular-nums">
                {day.impressions} imp · {day.clicks} clk
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
