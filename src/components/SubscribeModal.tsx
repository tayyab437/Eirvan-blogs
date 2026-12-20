import React, { useState, useEffect, useRef } from 'react';
import { X, Mail, CheckCircle2, Shield, ArrowRight, Bell, Rss } from 'lucide-react';
import { StorageService } from '../services/storage';
import { subscribeToNewsletter } from '../services/newsletter-service';
import { CATEGORY_HUBS } from '../data/categories';
import { DEFAULT_NEWSLETTER_CONSENT_STATEMENT } from '../data/communityDefaults';
import { CategoryHubConfig } from '../types/blog';

interface SubscribeModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories?: CategoryHubConfig[];
  readerUid?: string;
}

export const SubscribeModal: React.FC<SubscribeModalProps> = ({
  isOpen,
  onClose,
  categories,
  readerUid
}) => {
  const activeCategories = categories && categories.length > 0 ? categories : CATEGORY_HUBS;
  const [email, setEmail] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [resultStatus, setResultStatus] = useState<'pending' | 'verified' | 'unsubscribed'>('pending');
  const [emailDelivered, setEmailDelivered] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [resultMessage, setResultMessage] = useState('');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([
    'Technology',
    'Business',
    'News'
  ]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setStatus('idle');
      setResultStatus('pending');
      setEmailDelivered(false);
      setSmtpConfigured(false);
      setEmail('');
      setConsentGranted(false);
      setHoneypot('');
      setErrorMessage('');
      setResultMessage('');
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setResultMessage('');

    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email.trim() || !re.test(email.trim())) {
      setErrorMessage('Please enter a valid email address (e.g. name@domain.com).');
      setStatus('error');
      return;
    }

    if (!consentGranted) {
      setErrorMessage('Please check the consent box before subscribing.');
      setStatus('error');
      return;
    }

    setStatus('submitting');
    const res = await subscribeToNewsletter({
      email,
      consentGranted: true,
      consentStatement: DEFAULT_NEWSLETTER_CONSENT_STATEMENT,
      source: 'modal',
      preferredTopics: selectedTopics,
      uid: readerUid,
      honeypot
    });

    if (res.ok) {
      StorageService.addSubscriber(email);
      setResultStatus(res.status || 'pending');
      setEmailDelivered(Boolean(res.emailDelivered));
      setSmtpConfigured(Boolean(res.smtpConfigured));
      setResultMessage(res.message);
      setStatus('success');
    } else {
      setErrorMessage(res.error || res.message || 'Unable to process subscription right now.');
      setStatus('error');
    }
  };

  const toggleTopic = (topic: string) => {
    setSelectedTopics(prev =>
      prev.includes(topic) ? prev.filter(t => t !== topic) : [...prev, topic]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-xs"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscribe-modal-title"
    >
      <div className="bg-white rounded-2xl border border-stone-200 w-full max-w-lg shadow-2xl overflow-hidden relative">
        <div className="bg-stone-900 p-6 sm:p-8 text-white relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-stone-400 hover:text-white rounded-lg cursor-pointer"
            aria-label="Close subscription dialog"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="text-xs font-mono uppercase tracking-widest text-stone-300 mb-2">
            EIRVAN Reader Dispatch
          </div>
          <h2 id="subscribe-modal-title" className="text-2xl sm:text-3xl font-serif font-bold text-white">
            Subscribe to Briefings
          </h2>
          <p className="text-xs sm:text-sm text-stone-300 mt-2 leading-relaxed">
            Register your dispatch consent and preferred desks, or subscribe directly via our XML feed.
          </p>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {status === 'success' ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-12 h-12 bg-emerald-50 text-emerald-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <span
                  className={`inline-block px-2.5 py-0.5 rounded font-mono text-[11px] uppercase font-semibold ${
                    resultStatus === 'verified'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-900 border border-amber-200'
                  }`}
                >
                  {resultStatus === 'verified'
                    ? 'Confirmed Subscription'
                    : 'Pending Confirmation'}
                </span>
                <h3 className="text-xl font-serif font-bold text-stone-900">
                  {resultStatus === 'verified'
                    ? 'Subscription Confirmed'
                    : 'Subscription Request Recorded'}
                </h3>
                <p className="text-xs text-stone-600 max-w-sm mx-auto leading-relaxed">
                  <span className="font-semibold text-stone-900">{email}</span> — {resultMessage}
                </p>
                {resultStatus === 'pending' && !emailDelivered && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 max-w-sm mx-auto">
                    {smtpConfigured
                      ? 'Awaiting confirmation token verification. This request is not marked confirmed yet.'
                      : 'No outbound email provider (SMTP/ESP) is configured on this server; confirmation emails are not dispatched yet and your request remains in Pending Confirmation status.'}
                  </p>
                )}
              </div>

              <div className="p-4 bg-[#FAF9F6] rounded-xl border border-stone-200 text-left text-xs text-stone-600 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-stone-900">
                  <Bell className="w-4 h-4 text-blue-900" aria-hidden="true" />
                  <span>Selected Desks: {selectedTopics.join(', ')}</span>
                </div>
                <a
                  href="/rss.xml"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-blue-900 font-semibold hover:underline"
                >
                  <Rss className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open /rss.xml Feed</span>
                </a>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 bg-stone-900 hover:bg-blue-900 text-white font-semibold text-xs rounded-lg cursor-pointer"
              >
                Return to EIRVAN
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              toolname="save_reader_dispatch_preferences"
              tooldescription="Submit consent-verified newsletter subscription request and preferred editorial desks."
              className="space-y-5"
            >
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={e => setHoneypot(e.target.value)}
                className="hidden"
                aria-hidden="true"
              />

              <div>
                <label htmlFor="subscribe-email-modal" className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    ref={inputRef}
                    id="subscribe-email-modal"
                    name="email"
                    type="email"
                    toolparamdescription="Reader email address for newsletter subscription."
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="reader@domain.com"
                    className="w-full pl-10 pr-4 py-3 bg-[#FAF9F6] border border-stone-200 rounded-lg text-sm text-stone-900 focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                    disabled={status === 'submitting'}
                  />
                </div>
                {status === 'error' && errorMessage && (
                  <p className="text-xs text-rose-700 font-medium mt-1.5">{errorMessage}</p>
                )}
              </div>

              <div>
                <span className="block text-xs font-semibold text-stone-700 mb-2">
                  Editorial Sections of Interest
                </span>
                <div className="flex flex-wrap gap-2">
                  {activeCategories.map(hub => {
                    const isSelected = selectedTopics.includes(hub.name);
                    return (
                      <button
                        key={hub.slug}
                        type="button"
                        onClick={() => toggleTopic(hub.name)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-stone-900 border-stone-900 text-white'
                            : 'bg-[#FAF9F6] border-stone-200 text-stone-700 hover:border-stone-400'
                        }`}
                      >
                        {hub.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentGranted}
                  onChange={e => setConsentGranted(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300"
                />
                <span>{DEFAULT_NEWSLETTER_CONSENT_STATEMENT}</span>
              </label>

              <div className="flex items-center gap-2 text-[11px] text-stone-500">
                <Shield className="w-3.5 h-3.5 text-blue-900 shrink-0" aria-hidden="true" />
                <span>
                  Double opt-in status recorded securely. You can also follow via{' '}
                  <a href="/rss.xml" className="text-blue-900 underline">RSS 2.0</a>.
                </span>
              </div>

              <button
                type="submit"
                disabled={status === 'submitting'}
                className="w-full py-3.5 bg-stone-900 hover:bg-blue-900 text-white font-semibold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{status === 'submitting' ? 'Submitting…' : 'Confirm Subscription Request'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

