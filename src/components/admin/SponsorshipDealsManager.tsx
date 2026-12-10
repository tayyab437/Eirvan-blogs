import React, { useState } from 'react';
import { Check, Edit3, Loader2, Lock, Plus, Trash2, X } from 'lucide-react';
import type {
  Advertiser,
  SponsorshipCampaign,
  SponsorshipDeal,
  SponsorshipDealType,
  SponsorshipPaymentStatus
} from '../../types/sponsorship';
import {
  SPONSORSHIP_DEAL_TYPES,
  SPONSORSHIP_PAYMENT_STATUSES
} from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';
import { sanitizeSponsorshipId } from '../../utils/sponsorshipSecurity';

interface SponsorshipDealsManagerProps {
  deals: SponsorshipDeal[];
  advertisers: Advertiser[];
  campaigns: SponsorshipCampaign[];
  onNotify: (msg: string) => void;
}

export const SponsorshipDealsManager: React.FC<SponsorshipDealsManagerProps> = ({
  deals,
  advertisers,
  campaigns,
  onNotify
}) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [advertiserId, setAdvertiserId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [dealType, setDealType] = useState<SponsorshipDealType>('sponsored-article');
  const [agreedAmount, setAgreedAmount] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'EUR' | 'GBP' | 'PKR'>('USD');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<SponsorshipPaymentStatus>('not-invoiced');
  const [internalNotes, setInternalNotes] = useState('');
  const [originalCreatedAt, setOriginalCreatedAt] = useState<string | undefined>(undefined);

  const openCreate = () => {
    const firstAdv = advertisers[0];
    setEditingId(null);
    setAdvertiserId(firstAdv?.id || '');
    setCampaignId('');
    setDealType('sponsored-article');
    setAgreedAmount('');
    setCurrency('USD');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate('');
    setPaymentStatus('not-invoiced');
    setInternalNotes('');
    setOriginalCreatedAt(undefined);
    setError(null);
    setIsFormOpen(true);
  };

  const openEdit = (d: SponsorshipDeal) => {
    setEditingId(d.id);
    setAdvertiserId(d.advertiserId);
    setCampaignId(d.campaignId || '');
    setDealType(d.dealType);
    setAgreedAmount(String(d.agreedAmount));
    setCurrency(d.currency);
    setStartDate(d.startDate.slice(0, 10));
    setEndDate(d.endDate ? d.endDate.slice(0, 10) : '');
    setPaymentStatus(d.paymentStatus);
    setInternalNotes(d.internalNotes || '');
    setOriginalCreatedAt(d.createdAt);
    setError(null);
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const adv = advertisers.find(a => a.id === advertiserId);
    if (!adv) {
      setError('Select an advertiser first.');
      return;
    }
    const amt = Number(agreedAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      setError('Agreed commercial amount must be 0 or a positive number.');
      return;
    }
    const camp = campaigns.find(c => c.id === campaignId);
    const nowIso = new Date().toISOString();
    const id = editingId || sanitizeSponsorshipId(`deal-${Date.now().toString(36)}`);

    setSaving(true);
    try {
      await SponsorshipService.saveDeal({
        id,
        advertiserId: adv.id,
        advertiserName: adv.name,
        ...(camp ? { campaignId: camp.id, campaignTitle: camp.title } : {}),
        dealType,
        agreedAmount: amt,
        currency,
        startDate: new Date(startDate).toISOString(),
        ...(endDate ? { endDate: new Date(endDate).toISOString() } : {}),
        paymentStatus,
        ...(internalNotes.trim() ? { internalNotes: internalNotes.trim() } : {}),
        createdAt: originalCreatedAt || nowIso,
        updatedAt: nowIso
      });
      onNotify('Saved commercial deal record.');
      setIsFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save commercial deal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-amber-950">
        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        <div>
          <strong>Private Commercial Ledger (Recordkeeping Only):</strong> Stored strictly in <code className="font-mono">/sponsorshipDeals</code> for Admin-only offline invoice tracking. Zero payment gateway processing and zero public access.
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl">
          {error}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={openCreate}
          disabled={advertisers.length === 0}
          className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
          <span>New Commercial Deal</span>
        </button>
      </div>

      {isFormOpen && (
        <form onSubmit={handleSave} className="bg-white border border-stone-300 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="text-base font-serif font-bold text-stone-900">
              {editingId ? 'Edit Commercial Deal' : 'Record Commercial Agreement'}
            </h3>
            <button type="button" onClick={() => setIsFormOpen(false)} className="p-1 text-stone-400 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Advertiser *</span>
              <select
                required
                value={advertiserId}
                onChange={e => setAdvertiserId(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Select advertiser...</option>
                {advertisers.map(a => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Linked Campaign (Optional)</span>
              <select
                value={campaignId}
                onChange={e => setCampaignId(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Standalone Agreement</option>
                {campaigns
                  .filter(c => !advertiserId || c.advertiserId === advertiserId)
                  .map(c => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Deal Type</span>
              <select
                value={dealType}
                onChange={e => setDealType(e.target.value as SponsorshipDealType)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                {SPONSORSHIP_DEAL_TYPES.map(dt => (
                  <option key={dt.value} value={dt.value}>{dt.label}</option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 space-y-1 block">
                <span className="font-semibold text-stone-700 block">Agreed Amount *</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={agreedAmount}
                  onChange={e => setAgreedAmount(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Currency</span>
                <select
                  value={currency}
                  onChange={e => setCurrency(e.target.value as 'USD' | 'EUR' | 'GBP' | 'PKR')}
                  className="w-full px-2 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="PKR">PKR</option>
                </select>
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Settlement Status</span>
              <select
                value={paymentStatus}
                onChange={e => setPaymentStatus(e.target.value as SponsorshipPaymentStatus)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                {SPONSORSHIP_PAYMENT_STATUSES.map(ps => (
                  <option key={ps.value} value={ps.value}>{ps.label}</option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Start Date *</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">End Date</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
              </label>
            </div>
          </div>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Private Agreement Notes</span>
            <textarea
              rows={2}
              value={internalNotes}
              onChange={e => setInternalNotes(e.target.value)}
              placeholder="Invoice reference number, deliverables checklist, payment terms..."
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-stone-100 text-stone-700 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>Save Deal</span>
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {deals.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-stone-500">
            No commercial deals logged yet.
          </div>
        ) : (
          deals.map(d => (
            <div key={d.id} className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-serif font-bold text-base text-stone-900">
                    {d.advertiserName}
                  </span>
                  <span className="font-mono text-sm font-bold text-blue-900 tabular-nums">
                    {d.currency} {d.agreedAmount.toLocaleString()}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-stone-100 border border-stone-200 font-mono text-[10px] uppercase">
                    {d.paymentStatus}
                  </span>
                </div>
                <div className="text-stone-600">
                  {SPONSORSHIP_DEAL_TYPES.find(x => x.value === d.dealType)?.label || d.dealType}
                  {d.campaignTitle ? ` · ${d.campaignTitle}` : ''} · {d.startDate.slice(0, 10)}
                  {d.endDate ? ` → ${d.endDate.slice(0, 10)}` : ''}
                </div>
                {d.internalNotes && (
                  <div className="text-stone-500 italic">{d.internalNotes}</div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(d)}
                  className="p-2 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                {confirmDeleteId === d.id ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await SponsorshipService.deleteDeal(d.id);
                      setConfirmDeleteId(null);
                      onNotify('Deleted commercial deal record.');
                    }}
                    className="px-2.5 py-1.5 bg-rose-700 text-white rounded-lg font-semibold cursor-pointer"
                  >
                    Confirm
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(d.id)}
                    className="p-2 text-stone-400 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
