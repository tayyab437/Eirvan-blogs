import { FAQItem, ArticleInteractiveTool } from '../src/types/blog';
import { createIeltsCalculatorTool } from '../src/utils/ieltsCalculator';

/**
 * Local draft patch specifications for ALL 9 live Firestore articles.
 *
 * GOVERNANCE NOTICE:
 * - Do NOT import this file into runtime client bundles (src/App.tsx, publicCatalog.ts, etc.).
 * - Do NOT write these patches automatically to live Firestore.
 * - Any substantive update applied in Publisher Studio (featuredImage, contentHtml, tools, faqs)
 *   requires re-signing with applyAuthorizedApproval() by an authorized human editor.
 */
export interface LiveArticleDraftPatch {
  articleId: string;
  slug: string;
  category: 'Technology' | 'Education' | 'Lifestyle' | 'Business' | 'News';
  currentLiveSnapshot: {
    featuredImage: string;
    topicCluster: string;
  };
  proposedFields: {
    featuredImage: string;
    socialImage: string;
    imageAlt: string;
    topicCluster: string;
    relatedArticleIds: string[];
    faqs?: FAQItem[];
    tools?: ArticleInteractiveTool[];
  };
  bodyCleanupChecklist: string[];
  proposedBodyReplacements?: Array<{
    description: string;
    findHtml: string;
    replaceHtml: string;
  }>;
  contextualCrossLinks: Array<{
    targetSlug: string;
    anchorText: string;
    placementNote: string;
  }>;
  note: string;
}

export const IELTS_ARTICLE_DRAFT_FAQS: FAQItem[] = [
  {
    question: 'How is the overall IELTS band score calculated?',
    answer:
      'IELTS computes the arithmetic mean of your four individual skill bands (Listening, Reading, Writing, and Speaking) and rounds the average to the nearest half or whole band score.'
  },
  {
    question: 'How does IELTS rounding work for .25 and .75 averages?',
    answer:
      'If the four-skill average ends in .25 (for example, 6.25), IELTS rounds UP to .5 (6.5). If the average ends in .75 (for example, 6.75), IELTS rounds UP to the next whole band (7.0).'
  },
  {
    question: 'Do Academic and General Training Reading use the same raw-to-band conversion?',
    answer:
      'No. Although both papers have 40 questions, General Training Reading texts are shorter and more everyday-focused, so a slightly higher number of correct answers is generally needed to reach the same band score as Academic Reading.'
  },
  {
    question: 'Are raw score conversion tables exact for every IELTS sitting?',
    answer:
      'No. Official IELTS forms undergo slight version-to-version equating, so raw-to-band tables provide reliable planning estimates rather than a guaranteed official Test Report Form score.'
  },
  {
    question: 'Why do universities and immigration agencies check minimum component scores as well as overall band?',
    answer:
      'Even when an overall average reaches 6.5 or 7.0, programs such as UK degree admissions, Canada Express Entry (CLB thresholds), and Australian skilled visas typically enforce minimum band floors in each individual skill.'
  }
];

export const LIVE_ARTICLE_DRAFT_PATCHES: LiveArticleDraftPatch[] = [
  // --- ORIGINAL 4 AUDITED ARTICLES (VALIDATED & CORRECTED) ---
  {
    articleId: 'art-1796811490718',
    slug: 'how-to-choose-best-web-hosting-provider',
    category: 'Technology',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--3-1796811550-8c8c7f.jfif',
      topicCluster: 'Web Hosting & Website Infrastructure'
    },
    proposedFields: {
      featuredImage: '/images/articles/web-hosting-provider-1200.webp',
      socialImage: '/images/articles/web-hosting-provider-1200.webp',
      imageAlt:
        'Rows of enterprise server racks along an illuminated data center aisle supporting cloud and web hosting infrastructure',
      topicCluster: 'Web Hosting & Website Infrastructure',
      relatedArticleIds: ['art-1797100559882', 'art-1797099208642', 'art-1797099587530']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif hero URL with verified local responsive WebP/AVIF/JPG stems (/images/articles/web-hosting-provider-{400,800,1200}).',
      'Live body currently has 0 <h1> tags; keep single-H1 enforcement active via demoteEmbeddedH1Tags().',
      'Verify internal links to domain-name-vs-web-hosting and business-email-hosting remain contextual and remove any promotional overstatement.'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'domain-name-vs-web-hosting',
        anchorText: 'domain names, DNS records, and how they connect to web hosting',
        placementNote: 'Link in section explaining DNS setup and domain registration alongside hosting.'
      },
      {
        targetSlug: 'business-email-hosting',
        anchorText: 'business email hosting options vs bundled web-host mailboxes',
        placementNote: 'Link where bundled email vs dedicated mail hosting trade-offs are discussed.'
      }
    ],
    note: 'Validated against live document: corrected alt text to match data-center photo, aligned cluster with Web Hosting & Website Infrastructure, and linked live infrastructure siblings.'
  },
  {
    articleId: 'art-1796323250162',
    slug: 'ielts-band-score-calculator-overall-band-requirements',
    category: 'Education',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--1-1796323105-25ef96.jfif',
      topicCluster: 'IELTS Preparation & Scoring'
    },
    proposedFields: {
      featuredImage: '/images/articles/ielts-band-score-1200.webp',
      socialImage: '/images/articles/ielts-band-score-1200.webp',
      imageAlt:
        'Open study notebook with fountain pen, pencil, and ceramic mug on a wooden desk beside a bright window',
      topicCluster: 'IELTS Preparation & Scoring',
      relatedArticleIds: ['art-1797100313114', 'art-1795198003137'],
      faqs: IELTS_ARTICLE_DRAFT_FAQS,
      tools: [createIeltsCalculatorTool()]
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif hero URL with verified local responsive assets (/images/articles/ielts-band-score-{400,800,1200}).',
      'Attach sandboxed IELTS Band Score Calculator interactive tool (id: ielts-band-score-calculator, position: after-intro).',
      'Populate structured faqs array matching visible FAQ section (without emitting FAQPage JSON-LD schema).',
      'Keep topicCluster aligned to IELTS Preparation & Scoring and link directly to IELTS Speaking Band Descriptors.'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'ielts-speaking-band-descriptors',
        anchorText: 'IELTS Speaking band descriptors and the four official scoring criteria',
        placementNote: 'Link where Listening/Reading raw scores are contrasted with Speaking examiner descriptors.'
      },
      {
        targetSlug: 'online-courses-uk-choose-check-accreditation-funding',
        anchorText: 'accredited UK online courses and university degree pathways',
        placementNote: 'Link inside UK university English-language band requirement table.'
      }
    ],
    note: 'Validated against live document: corrected alt text to match desk study photo, aligned IELTS Preparation & Scoring cluster, preserved tool + FAQs attachment.'
  },
  {
    articleId: 'art-1795943083316',
    slug: 'what-is-spirituality-meaning-practices-how-to-begin',
    category: 'Lifestyle',
    currentLiveSnapshot: {
      featuredImage:
        'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQGYt0nlzWwf5CijP5hjPkjwiPEvpyqcZ4_bsyxnJPy0A&s=10',
      topicCluster: 'Spirituality & Personal Beliefs'
    },
    proposedFields: {
      featuredImage: '/images/articles/spirituality-mindfulness-1200.webp',
      socialImage: '/images/articles/spirituality-mindfulness-1200.webp',
      imageAlt:
        'Morning sunlight filtering through tall evergreen trees along a quiet misty forest trail representing reflection and mindfulness',
      topicCluster: 'Spirituality & Personal Beliefs',
      relatedArticleIds: []
    },
    bodyCleanupChecklist: [
      'Replace external Google encrypted-tbn0 thumbnail URL with local /images/articles/spirituality-mindfulness-{400,800,1200} stems.',
      'Apply proposedBodyReplacements[0] to convert all 4 plain-text reference URLs into semantic <a> elements with descriptive anchor text and rel="noopener noreferrer".',
      'Live body has 0 <h1> tags; confirm no unverified wellness or clinical efficacy claims exist.'
    ],
    proposedBodyReplacements: [
      {
        description:
          'Convert 4 bare plain-text reference URLs in "References and Further Reading" into a unified semantic <ol> list with descriptive <a rel="noopener noreferrer"> links preserving original destinations.',
        findHtml:
          '<ol><li>Lucchetti, G., Koenig, H. G., &amp; Lucchetti, A. L. G. (2021). <strong>Spirituality, religiousness, and mental health: A review of the current scientific evidence.</strong> <em>World Journal of Clinical Cases, 9(26), 7620–7631.</em></li></ol><p>https://pmc.ncbi.nlm.nih.gov/articles/PMC8462234/</p><ol><li>World Psychiatric Association. <strong>Position Statement on Spirituality and Religion in Psychiatry.</strong></li></ol><p>https://www.wpanet.org/</p><ol><li>U.S. Department of Veterans Affairs, National Center for PTSD. <strong>Addressing Religious or Spiritual Dimensions of Trauma and PTSD.</strong></li></ol><p>https://www.ptsd.va.gov/professional/treat/care/spirituality_trauma.asp</p><ol><li>World Health Organization. <strong>WHOQOL: Measuring Quality of Life.</strong></li></ol><p>https://www.who.int/tools/whoqol</p>',
        replaceHtml:
          '<ol><li>Lucchetti, G., Koenig, H. G., &amp; Lucchetti, A. L. G. (2021). <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8462234/" target="_blank" rel="noopener noreferrer">Spirituality, religiousness, and mental health: A review of the current scientific evidence</a>. <em>World Journal of Clinical Cases, 9(26), 7620–7631</em> (PubMed Central PMC8462234).</li><li>World Psychiatric Association: <a href="https://www.wpanet.org/" target="_blank" rel="noopener noreferrer">Position Statement on Spirituality and Religion in Psychiatry (WPA official portal)</a>.</li><li>U.S. Department of Veterans Affairs, National Center for PTSD: <a href="https://www.ptsd.va.gov/professional/treat/care/spirituality_trauma.asp" target="_blank" rel="noopener noreferrer">Addressing Religious or Spiritual Dimensions of Trauma and PTSD</a>.</li><li>World Health Organization: <a href="https://www.who.int/tools/whoqol" target="_blank" rel="noopener noreferrer">WHOQOL: Measuring Quality of Life</a>.</li></ol>'
      }
    ],
    contextualCrossLinks: [],
    note: 'Validated against live document: fixed alt text to accurately describe misty forest trail photo, aligned cluster to Spirituality & Personal Beliefs, flagged 4 live plain-text URLs for semantic linking.'
  },
  {
    articleId: 'art-1795198003137',
    slug: 'online-courses-uk-choose-check-accreditation-funding',
    category: 'Education',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--9-1797105481-983c72.jfif',
      topicCluster: 'Online Courses & Certifications'
    },
    proposedFields: {
      featuredImage: '/images/articles/online-courses-uk-1200.webp',
      socialImage: '/images/articles/online-courses-uk-1200.webp',
      imageAlt:
        'Closed laptop on a classic wooden study desk beside stacked reference books and a green banker lamp overlooking UK Georgian architecture',
      topicCluster: 'Online Courses & Certifications',
      relatedArticleIds: ['art-1797100258938', 'art-1796323250162']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif hero URL with local responsive /images/articles/online-courses-uk-{400,800,1200} stems.',
      'Live body has 0 <h1> tags and aligned topicCluster ("Online Courses & Certifications").',
      'Add bidirectional internal links to sibling guide free-online-courses-uk-with-certificates and IELTS requirement guide.'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'free-online-courses-uk-with-certificates',
        anchorText: 'free UK online courses and which certificates require payment',
        placementNote: 'Link in budgeting and course comparison section.'
      },
      {
        targetSlug: 'ielts-band-score-calculator-overall-band-requirements',
        anchorText: 'IELTS band score requirements and overall score calculator',
        placementNote: 'Link in admissions prerequisites section covering English proficiency requirements for UK degrees.'
      }
    ],
    note: 'Validated against live document: fixed alt text to match closed laptop & study library scene, updated stale checklist, replaced unrelated hosting link with free-online-courses-uk sibling.'
  },

  // --- ADDITIONAL 5 LIVE ARTICLES (STAGE 1 IMAGE & PATCH COVERAGE) ---
  {
    articleId: 'art-1797100559882',
    slug: 'domain-name-vs-web-hosting',
    category: 'Technology',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--8-1797101725-3eb40e.jfif',
      topicCluster: 'Web Hosting & Website Infrastructure'
    },
    proposedFields: {
      featuredImage: '/images/articles/domain-name-vs-web-hosting-1200.webp',
      socialImage: '/images/articles/domain-name-vs-web-hosting-1200.webp',
      imageAlt:
        'Matte charcoal server unit connected via a blue fiber-optic cable to a brass compass and wood block illustrating how domains link to hosting',
      topicCluster: 'Web Hosting & Website Infrastructure',
      relatedArticleIds: ['art-1796811490718', 'art-1797099208642']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif upload URL with /images/articles/domain-name-vs-web-hosting-{400,800,1200} responsive stems.',
      'Confirm socialImage and imageAlt match generated responsive asset cleanly.'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'how-to-choose-best-web-hosting-provider',
        anchorText: 'choosing the right web hosting provider for your traffic and budget',
        placementNote: 'Already linked in hosting selection section; retain contextual anchor.'
      },
      {
        targetSlug: 'business-email-hosting',
        anchorText: 'configuring custom-domain business email hosting via MX and SPF records',
        placementNote: 'Link alongside DNS records explanation.'
      }
    ],
    note: 'Local staged image replacement and infrastructure cluster mapping for live Technology article.'
  },
  {
    articleId: 'art-1797100313114',
    slug: 'ielts-speaking-band-descriptors',
    category: 'Education',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--7-1797100532-25c664.jfif',
      topicCluster: 'IELTS Preparation & Scoring'
    },
    proposedFields: {
      featuredImage: '/images/articles/ielts-speaking-descriptors-1200.webp',
      socialImage: '/images/articles/ielts-speaking-descriptors-1200.webp',
      imageAlt:
        'Studio condenser microphone beside an open lined study notebook and fountain pen on an oak desk for IELTS speaking preparation',
      topicCluster: 'IELTS Preparation & Scoring',
      relatedArticleIds: ['art-1796323250162', 'art-1795198003137']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif upload URL with /images/articles/ielts-speaking-descriptors-{400,800,1200} responsive stems.',
      'Replace generic library alt text with accurate description of microphone and study notebook.'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'ielts-band-score-calculator-overall-band-requirements',
        anchorText: 'compute how your Speaking band combines with Listening, Reading, and Writing',
        placementNote: 'Link in Speaking score averaging section.'
      }
    ],
    note: 'Local staged image replacement and IELTS cluster mapping for live Education article.'
  },
  {
    articleId: 'art-1797100258938',
    slug: 'free-online-courses-uk-with-certificates',
    category: 'Education',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--5-1797099847-0af4fd.jfif',
      topicCluster: 'Online Courses & Certifications'
    },
    proposedFields: {
      featuredImage: '/images/articles/free-online-courses-uk-1200.webp',
      socialImage: '/images/articles/free-online-courses-uk-1200.webp',
      imageAlt:
        'Open laptop displaying online course modules on an oak library table next to study notebooks, glasses, and a stone teacup',
      topicCluster: 'Online Courses & Certifications',
      relatedArticleIds: ['art-1795198003137', 'art-1796323250162']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif upload URL with /images/articles/free-online-courses-uk-{400,800,1200} responsive stems.',
      'Keep internal cross-links to online-courses-uk-choose-check-accreditation-funding.'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'online-courses-uk-choose-check-accreditation-funding',
        anchorText: 'verify UK course accreditation and adult learning funding rules',
        placementNote: 'Link where paid certificates vs regulated qualifications are compared.'
      }
    ],
    note: 'Local staged image replacement and UK online education cluster mapping.'
  },
  {
    articleId: 'art-1797099587530',
    slug: 'email-marketing-for-small-business',
    category: 'Business',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--6-1797100111-897672.jfif',
      topicCluster: 'Algorithmic Execution'
    },
    proposedFields: {
      featuredImage: '/images/articles/email-marketing-small-business-1200.webp',
      socialImage: '/images/articles/email-marketing-small-business-1200.webp',
      imageAlt:
        'Laptop displaying newsletter layout blocks and analytics bars beside kraft stationery envelopes, pen, and mug on a light wooden desk',
      topicCluster: 'Digital Marketing & Business Email',
      relatedArticleIds: ['art-1797099208642', 'art-1796811490718']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif upload URL with /images/articles/email-marketing-small-business-{400,800,1200} responsive stems.',
      'Fix mismatched live topicCluster from "Algorithmic Execution" to "Digital Marketing & Business Email".'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'business-email-hosting',
        anchorText: 'set up authenticated custom-domain email hosting before sending campaigns',
        placementNote: 'Link in SPF/DKIM/DMARC domain authentication step.'
      }
    ],
    note: 'Local staged image replacement and topicCluster correction (removing legacy "Algorithmic Execution" tag).'
  },
  {
    articleId: 'art-1797099208642',
    slug: 'business-email-hosting',
    category: 'Business',
    currentLiveSnapshot: {
      featuredImage: 'https://eirvan.com/uploads/media/2026/12/images--4-1797099283-614c61.jfif',
      topicCluster: 'Digital Marketing'
    },
    proposedFields: {
      featuredImage: '/images/articles/business-email-hosting-1200.webp',
      socialImage: '/images/articles/business-email-hosting-1200.webp',
      imageAlt:
        'Brushed aluminum mail server node beside a navy-blue envelope tray and hardware security key on a sunlit stone desk',
      topicCluster: 'Digital Marketing & Business Email',
      relatedArticleIds: ['art-1797099587530', 'art-1797100559882', 'art-1796811490718']
    },
    bodyCleanupChecklist: [
      'Replace legacy .jfif upload URL with /images/articles/business-email-hosting-{400,800,1200} responsive stems.',
      'Replace generic editorial library imageAlt with descriptive hardware/email hosting alt text.',
      'Align topicCluster cleanly with email-marketing-for-small-business ("Digital Marketing & Business Email").'
    ],
    contextualCrossLinks: [
      {
        targetSlug: 'email-marketing-for-small-business',
        anchorText: 'launch your first permission-based small business email campaign',
        placementNote: 'Link in section transitioning from mailbox setup to customer communications.'
      },
      {
        targetSlug: 'domain-name-vs-web-hosting',
        anchorText: 'manage DNS, nameservers, and domain records correctly',
        placementNote: 'Link in MX, SPF, DKIM, and DMARC DNS configuration checklist.'
      }
    ],
    note: 'Local staged image replacement, alt text update, and cross-link alignment for live Business article.'
  }
];
