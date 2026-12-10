import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Megaphone,
  ShieldCheck,
  Send,
  Layers,
  BarChart3,
  FileText
} from 'lucide-react';
import { SPONSORSHIP_INQUIRY_CAMPAIGN_TYPES } from '../../data/sponsorshipDefaults';
import type { PublicSponsorshipBundle } from '../../types/sponsorship';
import { selectActivePlacementsForSlot } from '../../utils/sponsorshipSecurity';
import { submitSponsorshipInquiryRest } from '../../services/firestore-rest';
import { SponsoredPlacementCard } from './SponsoredPlacementCard';

interface AdvertisePageProps {
  onBackToHome: () => void;
  sponsorshipBundle?: PublicSponsorshipBundle | null;
}

export const AdvertisePage: React.FC<AdvertisePageProps> = ({
  onBackToHome,
  sponsorshipBundle
}) => {
  const [companyName, setCompanyName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [campaignType, setCampaignType] = useState<string>(SPONSORSHIP_INQUIRY_CAMPAIGN_TYPES[0]);
  const [budgetRange, setBudgetRange] = useState('');
  const [goals, setGoals] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const hubPlacements = sponsorshipBundle
    ? selectActivePlacementsForSlot({
        placements: sponsorshipBundle.placements,
        campaigns: sponsorshipBundle.campaigns,
        slot: 'sponsored-hub',
        settings: sponsorshipBundle.settings
      })
    : [];
  const campMap = new Map((sponsorshipBundle?.campaigns || []).map(c => [c.id, c]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await submitSponsorshipInquiryRest({
        companyName,
        contactName,
        contactEmail,
        websiteUrl,
        campaignType,
        budgetRange,
        goals,
        message,
        honeypot
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Please check your inquiry details and try again.');
        return;
      }
      setSubmittedId(res.inquiryId || 'recorded');
      setCompanyName('');
      setContactName('');
      setContactEmail('');
      setWebsiteUrl('');
      setBudgetRange('');
      setGoals('');
      setMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
      <div>
        <button
          type="button"
          onClick={onBackToHome}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to EIRVAN</span>
        </button>

        <header className="max-w-3xl space-y-4">
          <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-amber-900 font-semibold">
            <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sponsorships &amp; Commercial Partnerships</span>
          </span>
          <h1 className="text-3xl sm:text-5xl font-serif font-bold text-stone-900 leading-tight">
            Partner with EIRVAN Through Transparent Brand Placements
          </h1>
          <p className="text-base sm:text-lg text-stone-600 leading-relaxed">
            Reach readers across Technology, Business, Lifestyle, Education, and News without compromising editorial independence. Every commercial placement on EIRVAN carries unmistakable disclosure labels and respects reader privacy.
          </p>
        </header>
      </div>

      {/* Format Cards */}
      <section aria-label="Sponsorship Formats" className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-3">
          <FileText className="w-5 h-5 text-blue-900" aria-hidden="true" />
          <h2 className="text-lg font-serif font-bold text-stone-900">
            Sponsored Articles &amp; Briefings
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Dedicated partner briefings clearly labelled as <strong>Sponsored Article</strong> or <strong>Paid Partnership</strong>, reviewed by our editorial desk for factual clarity and visible partner attribution.
          </p>
        </div>

        <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-3">
          <Layers className="w-5 h-5 text-blue-900" aria-hidden="true" />
          <h2 className="text-lg font-serif font-bold text-stone-900">
            Contextual &amp; Store Placements
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Non-intrusive homepage spotlights, mid-article partner cards, and dedicated Store promotions scheduled with explicit start/end campaign windows.
          </p>
        </div>

        <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-3">
          <BarChart3 className="w-5 h-5 text-blue-900" aria-hidden="true" />
          <h2 className="text-lg font-serif font-bold text-stone-900">
            First-Party Campaign Reporting
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Genuine impression, click, and placement performance measurement powered by privacy-respecting first-party tracking without invasive third-party ad networks.
          </p>
        </div>
      </section>

      {/* Editorial Firewall Notice */}
      <section
        aria-label="Editorial Independence Firewall"
        className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 flex flex-col sm:flex-row items-start gap-4"
      >
        <ShieldCheck className="w-6 h-6 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1.5">
          <h2 className="font-serif font-bold text-lg text-stone-900">
            Editorial Independence &amp; Disclosure Policy
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Commercial sponsorship agreements never purchase editorial control over independent news reporting, source selection, or review sign-offs. Sponsored content and partner products are visually delineated and include <code className="text-xs bg-stone-100 px-1.5 py-0.5 rounded">rel=&quot;sponsored&quot;</code> outbound links.
          </p>
        </div>
      </section>

      {/* Active Hub Showcases if any */}
      {hubPlacements.length > 0 && sponsorshipBundle && (
        <section aria-label="Featured Sponsorship Partners" className="space-y-4">
          <h2 className="text-2xl font-serif font-bold text-stone-900">
            Current Partner Showcases
          </h2>
          <div className="space-y-4">
            {hubPlacements.map(plc => (
              <SponsoredPlacementCard
                key={plc.id}
                placement={plc}
                campaign={campMap.get(plc.campaignId)}
                settings={sponsorshipBundle.settings}
                source="advertise"
              />
            ))}
          </div>
        </section>
      )}

      {/* Partnership Inquiry Form */}
      <section
        aria-label="Sponsorship Inquiry Form"
        className="rounded-2xl border border-stone-200 bg-white p-6 sm:p-10 shadow-xs"
      >
        <div className="max-w-2xl mb-8 space-y-2">
          <span className="text-xs font-mono uppercase tracking-wider text-stone-500 font-semibold block">
            Direct Commercial Desk
          </span>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900">
            Submit a Sponsorship Inquiry
          </h2>
          <p className="text-sm text-stone-600">
            Share your campaign goals and preferred timeline. Our commercial team reviews inquiries directly inside Publisher Studio.
          </p>
        </div>

        {submittedId ? (
          <div className="p-6 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
            <div className="flex items-center gap-2 text-emerald-900 font-semibold">
              <CheckCircle2 className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <span>Sponsorship Inquiry Recorded</span>
            </div>
            <p className="text-sm text-emerald-900/90 leading-relaxed">
              Thank you. Your inquiry has been logged cleanly for editorial &amp; commercial review (Reference: <span className="font-mono font-semibold">{submittedId}</span>).
            </p>
            <button
              type="button"
              onClick={() => setSubmittedId(null)}
              className="px-4 py-2 rounded-lg bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              Submit Another Inquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Hidden anti-spam honeypot */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="sp-website-hp">Leave this blank</label>
              <input
                id="sp-website-hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={e => setHoneypot(e.target.value)}
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
              >
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="sp-company"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Company / Brand Name *
                </label>
                <input
                  id="sp-company"
                  type="text"
                  required
                  minLength={2}
                  maxLength={140}
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  placeholder="Acme Systems Inc."
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="sp-contact-name"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Contact Person *
                </label>
                <input
                  id="sp-contact-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={contactName}
                  onChange={e => setContactName(e.target.value)}
                  placeholder="Full name"
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="sp-email"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Work Email *
                </label>
                <input
                  id="sp-email"
                  type="email"
                  required
                  maxLength={254}
                  value={contactEmail}
                  onChange={e => setContactEmail(e.target.value)}
                  placeholder="partnerships@company.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="sp-website"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Company Website (Optional)
                </label>
                <input
                  id="sp-website"
                  type="url"
                  maxLength={500}
                  value={websiteUrl}
                  onChange={e => setWebsiteUrl(e.target.value)}
                  placeholder="https://company.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>

              <div>
                <label
                  htmlFor="sp-type"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Desired Campaign Type *
                </label>
                <select
                  id="sp-type"
                  value={campaignType}
                  onChange={e => setCampaignType(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                >
                  {SPONSORSHIP_INQUIRY_CAMPAIGN_TYPES.map(opt => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="sp-budget"
                  className="block text-xs font-semibold text-stone-800 mb-1.5"
                >
                  Indicative Budget Range (Optional)
                </label>
                <input
                  id="sp-budget"
                  type="text"
                  maxLength={80}
                  value={budgetRange}
                  onChange={e => setBudgetRange(e.target.value)}
                  placeholder="e.g. $1,500 – $5,000 or Q2 Retainer"
                  className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="sp-goals"
                className="block text-xs font-semibold text-stone-800 mb-1.5"
              >
                Target Audience &amp; Campaign Goals
              </label>
              <input
                id="sp-goals"
                type="text"
                maxLength={500}
                value={goals}
                onChange={e => setGoals(e.target.value)}
                placeholder="e.g. Product launch awareness among engineering & executive readers"
                className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div>
              <label
                htmlFor="sp-message"
                className="block text-xs font-semibold text-stone-800 mb-1.5"
              >
                Campaign Brief &amp; Message *
              </label>
              <textarea
                id="sp-message"
                required
                minLength={10}
                maxLength={3000}
                rows={4}
                value={message}
                onChange={e => setMessage(e.target.value)}
                placeholder="Describe your product/brand, preferred flight dates, and desired placements..."
                className="w-full px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-stone-900 hover:bg-blue-900 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submitting ? 'Submitting Inquiry...' : 'Submit Partnership Inquiry'}</span>
            </button>
          </form>
        )}
      </section>
    </div>
  );
};
