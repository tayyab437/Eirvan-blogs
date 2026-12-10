import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Lock, Mail } from 'lucide-react';
import type {
  SponsorshipInquiry,
  SponsorshipInquiryStatus
} from '../../types/sponsorship';
import { SponsorshipService } from '../../services/sponsorship-service';

interface SponsorshipInquiriesManagerProps {
  inquiries: SponsorshipInquiry[];
  onNotify: (msg: string) => void;
}

export const SponsorshipInquiriesManager: React.FC<SponsorshipInquiriesManagerProps> = ({
  inquiries,
  onNotify
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | SponsorshipInquiryStatus>('all');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const filtered = useMemo(
    () => inquiries.filter(i => statusFilter === 'all' || i.status === statusFilter),
    [inquiries, statusFilter]
  );

  const handleSaveInquiry = async (
    inq: SponsorshipInquiry,
    nextStatus: SponsorshipInquiryStatus
  ) => {
    setSavingId(inq.id);
    try {
      const notes = notesDraft[inq.id] ?? inq.internalNotes ?? '';
      await SponsorshipService.updateInquiry(inq.id, {
        status: nextStatus,
        internalNotes: notes
      });
      onNotify(`Updated inquiry from "${inq.companyName}" (${nextStatus}).`);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-amber-950">
        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        <div>
          <strong>Private Lead Inbox:</strong> Submissions from <code className="font-mono">/advertise</code> write to <code className="font-mono">/sponsorshipInquiries</code> and are readable exclusively by authenticated Admins.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'new', 'reviewing', 'qualified', 'archived'] as const).map(st => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg font-medium border capitalize cursor-pointer ${
              statusFilter === st
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-white text-stone-700 border-stone-200'
            }`}
          >
            {st} ({st === 'all' ? inquiries.length : inquiries.filter(i => i.status === st).length})
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-stone-500">
            No sponsorship inquiries in this filter yet.
          </div>
        ) : (
          filtered.map(inq => {
            const currentNotes = notesDraft[inq.id] ?? inq.internalNotes ?? '';
            return (
              <div key={inq.id} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-serif font-bold text-base text-stone-900">
                        {inq.companyName}
                      </h4>
                      <span className="px-2 py-0.5 rounded bg-stone-100 border border-stone-200 font-mono text-[10px] uppercase">
                        {inq.status}
                      </span>
                      <span className="font-mono text-[11px] text-stone-500">
                        {inq.createdAt.slice(0, 10)}
                      </span>
                    </div>
                    <div className="text-stone-600 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>{inq.contactName}</span>
                      <a
                        href={`mailto:${inq.contactEmail}`}
                        className="text-blue-900 hover:underline inline-flex items-center gap-1"
                      >
                        <Mail className="w-3 h-3" />
                        <span>{inq.contactEmail}</span>
                      </a>
                      {inq.websiteUrl && (
                        <a
                          href={inq.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-900 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{inq.websiteUrl.replace(/^https?:\/\//, '')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <select
                    value={inq.status}
                    disabled={savingId === inq.id}
                    onChange={e =>
                      handleSaveInquiry(inq, e.target.value as SponsorshipInquiryStatus)
                    }
                    className="px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg font-medium"
                  >
                    <option value="new">New</option>
                    <option value="reviewing">Reviewing</option>
                    <option value="qualified">Qualified</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-stone-50 border border-stone-200 rounded-xl">
                  <div>
                    <span className="font-semibold text-stone-700">Campaign Type: </span>
                    <span className="text-stone-800">{inq.campaignType}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-stone-700">Budget Range: </span>
                    <span className="text-stone-800">{inq.budgetRange || 'Not specified'}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-semibold text-stone-700">Goals: </span>
                    <span className="text-stone-800">{inq.goals}</span>
                  </div>
                  <div className="sm:col-span-2 text-stone-700 whitespace-pre-line">
                    {inq.message}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                  <label className="flex-1 space-y-1 block">
                    <span className="font-semibold text-stone-700 block">
                      Internal Admin Notes
                    </span>
                    <input
                      type="text"
                      value={currentNotes}
                      onChange={e =>
                        setNotesDraft(prev => ({ ...prev, [inq.id]: e.target.value }))
                      }
                      placeholder="Follow-up log, rate quote sent, disqualifying reason..."
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={savingId === inq.id}
                    onClick={() => handleSaveInquiry(inq, inq.status)}
                    className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Notes</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
