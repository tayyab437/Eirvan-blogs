import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Database,
  Globe,
  CheckCircle2,
  Mail,
  UserCheck
} from 'lucide-react';
import { Link } from '../utils/router';
import { AdConsentPreferencesPanel } from './advertising/AdConsentBanner';

interface PrivacyPageProps {
  onBackToHome: () => void;
}

export const PrivacyPage: React.FC<PrivacyPageProps> = ({ onBackToHome }) => {
  const [activeSection, setActiveSection] = useState<string>('overview');

  const sections = [
    { id: 'overview', title: '1. Privacy Overview & Optional Accounts' },
    { id: 'collection', title: '2. Data Processed & Storage Locations' },
    { id: 'cookies', title: '3. Cookies, Display Ads & Consent' },
    { id: 'usage', title: '4. Purpose of Processing' },
    { id: 'thirdparty', title: '5. Hosting & Infrastructure Processors' },
    { id: 'rights', title: '6. GDPR, CCPA & Account Deletion' },
    { id: 'security', title: '7. Data Security & Retention' },
    { id: 'contact', title: '8. Privacy Office Contact' }
  ];

  return (
    <article className="min-h-screen bg-[#FAF9F6] text-stone-900 selection:bg-blue-100 selection:text-blue-900">
      <div className="border-b border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between text-xs font-mono">
          <Link
            href="/"
            onClick={onBackToHome}
            className="flex items-center gap-2 text-stone-600 hover:text-blue-900 transition-colors font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-blue-900" aria-hidden="true" />
            <span>Return to Dispatch Index</span>
          </Link>
          <div className="flex items-center gap-3 text-stone-500">
            <span>PRIVACY POLICY</span>
            <span aria-hidden="true">·</span>
            <span className="text-stone-800 font-semibold">DATA MINIMIZATION</span>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-12">
        <header className="space-y-4 border-b border-stone-200 pb-8">
          <div className="text-xs font-mono text-stone-500 uppercase tracking-widest">
            EIRVAN Legal Documentation · Privacy Charter
          </div>

          <h1 className="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">
            Privacy Policy
          </h1>

          <p className="text-sm sm:text-base text-stone-600 max-w-3xl leading-relaxed">
            This Privacy Policy explains what information EIRVAN (eirvan.com) processes when you read guides, use interactive tools, create an optional reader account, subscribe to newsletter updates, participate in moderated discussions, or browse advertisements, alongside your GDPR and CCPA rights.
          </p>

          <div className="pt-1 flex flex-wrap items-center gap-4 text-xs font-mono text-stone-500">
            <span>Last Updated: December 12, 2026</span>
            <span aria-hidden="true">·</span>
            <span>Optional Reader Accounts · No Mandatory Sign-In to Read</span>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
            <div className="bg-white rounded-2xl p-6 border border-stone-200 space-y-3">
              <span className="text-xs font-mono uppercase tracking-widest text-stone-500 font-bold block">
                Table of Contents
              </span>
              <nav className="space-y-1 text-xs">
                {sections.map(s => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    onClick={() => setActiveSection(s.id)}
                    className={`block py-1.5 px-3 rounded-lg transition-colors ${
                      activeSection === s.id
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                    }`}
                  >
                    {s.title}
                  </a>
                ))}
              </nav>

              <div className="pt-3 border-t border-stone-100 text-[11px] font-mono text-stone-500">
                Privacy inquiries:{' '}
                <a href="mailto:privacy@eirvan.com" className="text-blue-900 hover:underline">
                  privacy@eirvan.com
                </a>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-stone-200 text-xs text-stone-600 space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-stone-900">
                <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>Data Minimization Commitment</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                EIRVAN never gates articles behind mandatory sign-up walls and never sells reader information to data brokers.
              </p>
            </div>
          </aside>

          <div className="lg:col-span-8 bg-white rounded-2xl p-8 sm:p-10 border border-stone-200 space-y-10 text-stone-700 text-sm sm:text-base leading-relaxed">
            <section id="overview" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 01
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  1. Privacy Philosophy &amp; Optional Accounts
                </h2>
              </div>
              <p>
                EIRVAN is designed around <em>data minimization</em>. You can read published articles, inspect references, use interactive tools, and save local bookmarks in your browser without creating an account or logging in.
              </p>
              <p>
                Readers who choose to register an optional EIRVAN account gain cross-device cloud synchronization for bookmarks, custom reading lists, reading history, and verified community participation such as posting moderated article comments.
              </p>
            </section>

            <section id="collection" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 02
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  2. Data Processed &amp; Storage Locations
                </h2>
              </div>

              <div className="space-y-3 pt-1">
                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                  <h3 className="font-bold text-stone-900 font-mono flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-blue-900" aria-hidden="true" />
                    <span>Optional Reader Accounts &amp; Synced Library</span>
                  </h3>
                  <p className="text-stone-600 leading-relaxed">
                    When you voluntarily sign up with email/password or Google Sign-In via Firebase Authentication, we process your account UID, email address, verification status, optional display name, and profile preferences inside Cloud Firestore (<span className="font-mono">readerProfiles</span>). Signed-in accounts may also store synced bookmarks (<span className="font-mono">readerBookmarks</span>), named reading lists (<span className="font-mono">readerLists</span>), and private reading history (<span className="font-mono">readerReadingHistory</span>). You can remove bookmarks or clear your reading history at any time from your account dashboard.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                  <h3 className="font-bold text-stone-900 font-mono flex items-center gap-1.5">
                    <Mail className="w-4 h-4 text-blue-900" aria-hidden="true" />
                    <span>Newsletter Dispatch Requests &amp; Subscription Records</span>
                  </h3>
                  <p className="text-stone-600 leading-relaxed">
                    When you submit your email address through the newsletter signup form, the request is transmitted to our server endpoint (<span className="font-mono">/api/newsletter.php</span>) and stored in Cloud Firestore (<span className="font-mono">newsletterSubscribers</span>) with explicit consent metadata and status (<span className="font-mono">pending</span>, <span className="font-mono">verified</span>, or <span className="font-mono">unsubscribed</span>). Unless an external transactional email provider (SMTP/ESP) is configured, automated confirmation emails are not dispatched and new subscriptions remain marked <span className="font-mono">pending</span> rather than automatically verified. You may unsubscribe at any time.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                  <h3 className="font-bold text-stone-900 font-mono flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                    <span>Moderated Comments, Digital Orders &amp; Browser Local Storage</span>
                  </h3>
                  <p className="text-stone-600 leading-relaxed">
                    Email-verified signed-in readers who are not restricted from commenting may submit article comments (<span className="font-mono">articleComments</span>) or moderation reports (<span className="font-mono">commentReports</span>). Comments remain hidden until approved by editorial moderators. Device-local bookmarks, font preferences, and consent choices remain in your browser&apos;s <span className="font-mono">localStorage</span> unless you opt into account sync.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1.5">
                  <h3 className="font-bold text-stone-900 font-mono flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-stone-700" aria-hidden="true" />
                    <span>Aggregate Affiliate, Sponsorship &amp; Server Security Logs</span>
                  </h3>
                  <p className="text-stone-600 leading-relaxed">
                    Outbound affiliate clicks (<span className="font-mono">/api/affiliate-click.php</span>) and sponsorship interaction metrics (<span className="font-mono">/api/sponsorship-track.php</span>) record aggregate event counts without storing raw IP addresses, emails, or personal identities inside Firestore telemetry collections. Transient SHA-256 IP hashes are used solely in short-lived server cache files for rate limiting against abuse, alongside standard web server access logs managed by our hosting provider.
                  </p>
                </div>
              </div>
            </section>

            <section id="cookies" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 03
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  3. Cookies, Display Advertising &amp; Optional Analytics
                </h2>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-xs text-stone-600">
                <li><strong>Essential Browser Storage:</strong> Preserves local bookmarks, display typography preferences, advertising consent decisions, and active Firebase authentication sessions.</li>
                <li><strong>Display Advertising &amp; Consent Gating:</strong> When display advertising (such as Google AdSense or configured network partners) is enabled, third-party ad network scripts remain blocked until you grant consent via the banner or controls below. Display ads are never loaded on account, checkout, or admin console views.</li>
                <li><strong>Non-Personalized Delivery &amp; First-Party Slot Telemetry:</strong> You can choose non-personalized ads or decline/revoke advertising consent at any time. EIRVAN&apos;s first-party ad telemetry (<span className="font-mono">adTelemetryEvents</span>) stores slot metadata only and collects zero names, emails, IP addresses, or user agent strings.</li>
                <li><strong>Direct Sponsor Cards:</strong> Static partner sponsorship placements do not execute third-party behavioral ad scripts.</li>
              </ul>

              <AdConsentPreferencesPanel />
            </section>

            <section id="usage" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 04
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  4. Purpose of Processing
                </h2>
              </div>
              <p>
                We process limited account, subscription, comment moderation, and aggregate diagnostic information strictly to operate optional reader libraries, publish verified community commentary, deliver requested updates when email transport is active, measure aggregate feature reliability, and protect the publication against automated abuse.
              </p>
            </section>

            <section id="thirdparty" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 05
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  5. Hosting &amp; Infrastructure Processors
                </h2>
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
                  <span><strong>IONOS Web Hosting Plus:</strong> Hosts static HTML publication pages, optimized media assets, PHP API endpoints, and HTTPS delivery.</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
                  <span><strong>Google Cloud Platform &amp; Firebase:</strong> Provides Cloud Firestore storage and Firebase Authentication for editorial operations and optional reader accounts.</span>
                </div>
              </div>
            </section>

            <section id="rights" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 06
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  6. GDPR, CCPA &amp; Account Deletion Rights
                </h2>
              </div>
              <div className="p-5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2 text-xs text-stone-800">
                <h3 className="font-bold text-blue-900 font-mono uppercase tracking-wider flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-blue-900" aria-hidden="true" />
                  <span>Your Enforceable Data Rights</span>
                </h3>
                <ul className="space-y-1.5">
                  <li><strong>Right to Access, Export &amp; Correction:</strong> Review and update your profile, bookmarks, reading lists, reading history, and newsletter preferences directly in your Account Dashboard or request a copy via privacy@eirvan.com.</li>
                  <li><strong>Account Deletion Requests:</strong> Signed-in readers can submit or cancel an account deletion request from the Account Dashboard. Upon administrative review, EIRVAN purges reader library and profile documents stored in Firestore; automated removal of underlying Firebase Authentication credentials applies only where trusted administrative backend credentials are configured, or via direct privacy desk processing.</li>
                  <li><strong>Right to Opt-Out of Sale:</strong> EIRVAN never sells or rents personal data to third parties.</li>
                </ul>
              </div>
              <p className="text-xs text-stone-500">
                Submit data access, correction, or deletion requests to{' '}
                <a href="mailto:privacy@eirvan.com" className="text-blue-900 underline font-mono">
                  privacy@eirvan.com
                </a>
                .
              </p>
            </section>

            <section id="security" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 07
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  7. Data Security &amp; Retention
                </h2>
              </div>
              <p>
                HTTPS transport security, strict Content-Security-Policy and security response headers, editorial HTML sanitization, rate-limited API endpoints, and per-user Firebase Firestore security rules isolate private reader records from public content.
              </p>
            </section>

            <section id="contact" className="space-y-4 scroll-mt-24">
              <div className="border-b border-stone-100 pb-2">
                <span className="text-xs font-mono text-blue-900 uppercase tracking-widest font-bold">
                  Clause 08
                </span>
                <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                  8. Privacy Office Contact
                </h2>
              </div>
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono space-y-1">
                <div className="text-stone-900 font-bold">EIRVAN Privacy Desk</div>
                <div>
                  Email:{' '}
                  <a href="mailto:privacy@eirvan.com" className="text-blue-900 hover:underline">
                    privacy@eirvan.com
                  </a>
                </div>
                <div>
                  Web Contact:{' '}
                  <Link href="/contact" className="text-blue-900 hover:underline">
                    https://eirvan.com/contact
                  </Link>
                </div>
              </div>
            </section>
          </div>
        </div>

        <div className="pt-8 border-t border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-stone-500">
          <Link href="/terms" className="text-blue-900 hover:underline flex items-center gap-1 font-semibold">
            <span>Read Terms of Service</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <span>EIRVAN · eirvan.com</span>
        </div>
      </div>
    </article>
  );
};

export default PrivacyPage;
