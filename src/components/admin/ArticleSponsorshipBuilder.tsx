import React, { useEffect, useState } from 'react';
import { Award, ShieldAlert, X } from 'lucide-react';
import type {
  Advertiser,
  ArticleSponsorshipConfig,
  SponsorshipCampaign
} from '../../types/sponsorship';
import { SPONSORSHIP_DISCLOSURE_PRESETS } from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';

interface ArticleSponsorshipBuilderProps {
  sponsorship?: ArticleSponsorshipConfig;
  onChangeSponsorship: (next: ArticleSponsorshipConfig | undefined) => void;
}

export const ArticleSponsorshipBuilder: React.FC<ArticleSponsorshipBuilderProps> = ({
  sponsorship,
  onChangeSponsorship
}) => {
  const [campaigns, setCampaigns] = useState<SponsorshipCampaign[]>([]);
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);

  useEffect(() => {
    const unsubC = SponsorshipService.subscribeCampaigns(setCampaigns);
    const unsubA = SponsorshipService.subscribeAdvertisers(setAdvertisers);
    return () => {
      unsubC();
      unsubA();
    };
  }, []);

  const handleSelectCampaign = (campaignId: string) => {
    if (!campaignId) {
      onChangeSponsorship(undefined);
      return;
    }
    const camp = campaigns.find(c => c.id === campaignId);
    if (!camp) return;
    const adv = advertisers.find(a => a.id === camp.advertiserId);
    const nowIso = new Date().toISOString();

    onChangeSponsorship({
      enabled: sponsorship?.enabled ?? true,
      campaignId: camp.id,
      advertiserId: camp.advertiserId,
      advertiserName: camp.advertiserName || adv?.name || 'Sponsor Brand',
      ...(camp.brandLogoUrl || adv?.logoUrl
        ? { brandLogoUrl: camp.brandLogoUrl || adv?.logoUrl }
        : {}),
      ...(camp.brandWebsiteUrl || adv?.websiteUrl
        ? { brandWebsiteUrl: camp.brandWebsiteUrl || adv?.websiteUrl }
        : {}),
      disclosureLabel:
        sponsorship?.disclosureLabel ||
        camp.disclosureLabel ||
        'Sponsored Article',
      campaignName: camp.title,
      ...(camp.startDate ? { startDate: camp.startDate } : {}),
      ...(camp.endDate ? { endDate: camp.endDate } : {}),
      updatedAt: nowIso
    });
  };

  return (
    <div className="pt-4 border-t border-stone-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-stone-900 flex items-center gap-1.5 text-xs">
            <Award className="w-4 h-4 text-amber-700" />
            <span>Sponsored Article Disclosure &amp; Campaign Attribution</span>
          </span>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Designate this article as sponsored without mutating stored HTML or altering existing human editorial review sign-offs.
          </p>
        </div>

        {sponsorship && (
          <button
            type="button"
            onClick={() => onChangeSponsorship(undefined)}
            className="px-2.5 py-1 bg-stone-100 hover:bg-rose-50 hover:text-rose-700 text-stone-700 rounded-md text-xs inline-flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Remove Sponsorship</span>
          </button>
        )}
      </div>

      <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">
              Linked Sponsorship Campaign
            </span>
            <select
              value={sponsorship?.campaignId || ''}
              onChange={e => handleSelectCampaign(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
            >
              <option value="">Not Sponsored (Standard Editorial)</option>
              {campaigns.map(c => (
                <option key={c.id} value={c.id}>
                  {c.title} — {c.advertiserName} ({c.status})
                </option>
              ))}
            </select>
          </label>

          {sponsorship && (
            <>
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">
                  Visible Disclosure Label
                </span>
                <select
                  value={sponsorship.disclosureLabel}
                  onChange={e =>
                    onChangeSponsorship({
                      ...sponsorship,
                      disclosureLabel: e.target.value,
                      updatedAt: new Date().toISOString()
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                >
                  {SPONSORSHIP_DISCLOSURE_PRESETS.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 font-medium text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sponsorship.enabled}
                    onChange={e =>
                      onChangeSponsorship({
                        ...sponsorship,
                        enabled: e.target.checked,
                        updatedAt: new Date().toISOString()
                      })
                    }
                  />
                  <span>Display Sponsored Banner &amp; Badge</span>
                </label>
              </div>
            </>
          )}
        </div>

        {sponsorship && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-200">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Schedule Start Override</span>
              <input
                type="datetime-local"
                value={sponsorship.startDate ? sponsorship.startDate.slice(0, 16) : ''}
                onChange={e =>
                  onChangeSponsorship({
                    ...sponsorship,
                    startDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                    updatedAt: new Date().toISOString()
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Schedule End Override</span>
              <input
                type="datetime-local"
                value={sponsorship.endDate ? sponsorship.endDate.slice(0, 16) : ''}
                onChange={e =>
                  onChangeSponsorship({
                    ...sponsorship,
                    endDate: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                    updatedAt: new Date().toISOString()
                  })
                }
                className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
              />
            </label>

            <div className="sm:col-span-2 flex items-start gap-2 text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                <strong>Disclosure Preview:</strong> Readers will see a prominent <em>{sponsorship.disclosureLabel}</em> badge and &ldquo;Sponsored by {sponsorship.advertiserName}&rdquo; banner while keeping real editorial authorship &amp; reviewer attribution truthful.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
