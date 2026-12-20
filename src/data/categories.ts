import { CategoryHubConfig } from '../types/blog';

export const DEFAULT_CATEGORY_HUBS: CategoryHubConfig[] = [
  {
    id: 'cat-tech',
    slug: 'technology',
    name: 'Technology',
    shortLabel: 'Technology',
    order: 0,
    kicker: 'Web Infrastructure · Software · Computing',
    headline: 'Practical Software, Hosting & Systems Guides',
    description:
      'Evidence-based comparisons, web hosting evaluations, cloud infrastructure explainers, and practical software selection frameworks.',
    metaTitle: 'Technology Guides: Hosting, Cloud Infrastructure & Software',
    metaDescription:
      'Practical technology guides on choosing web hosting, evaluating cloud and server architecture, security trade-offs, and software infrastructure.',
    pillarTopic: 'Practical Web Infrastructure & Computing Systems',
    clusters: ['Web Hosting & Cloud', 'Performance & Security', 'Applied AI & Software'],
    faqs: [
      {
        question: 'What does the EIRVAN Technology desk publish?',
        answer:
          'We publish practical buying frameworks, infrastructure comparisons, performance evaluations, and technical explainers focused on reliability, cost, and real-world trade-offs.'
      },
      {
        question: 'How are software and hosting claims verified?',
        answer:
          'Guides cross-reference published provider documentation, SLA terms, independent performance standards, and transparent cost modeling.'
      }
    ]
  },
  {
    id: 'cat-business',
    slug: 'business',
    name: 'Business',
    shortLabel: 'Business',
    order: 1,
    kicker: 'Operations · Digital Strategy · Economics',
    headline: 'Practical Operations, Strategy & Market Explainers',
    description:
      'Analytical explainers and decision guides covering digital business operations, SaaS unit economics, online payments, and financial literacy.',
    metaTitle: 'Business Guides, Strategy Frameworks & Market Explainers',
    metaDescription:
      'Practical guides and analytical explainers on digital business models, pricing strategy, operations, and financial infrastructure.',
    pillarTopic: 'Business Operations & Digital Economics',
    clusters: ['Digital Strategy', 'Operations & Pricing', 'Market Infrastructure'],
    faqs: [
      {
        question: 'Does EIRVAN Business publish individualized investment advice?',
        answer:
          'No. Business and economics guides are informational and analytical only and do not constitute licensed financial or legal advice.'
      },
      {
        question: 'What topics are prioritized in Business coverage?',
        answer:
          'Decision frameworks, total cost of ownership analyses, merchant infrastructure, and evidence-backed operational explainers.'
      }
    ]
  },
  {
    id: 'cat-lifestyle',
    slug: 'lifestyle',
    name: 'Lifestyle',
    shortLabel: 'Lifestyle',
    order: 2,
    kicker: 'Wellbeing · Daily Habits · Evidence',
    headline: 'Mindfulness, Daily Habits & Evidence-Based Wellbeing',
    description:
      'Practical, research-informed explainers on mindfulness, spirituality, sleep habits, mental wellbeing, and intentional daily routines grounded in cited studies.',
    metaTitle: 'Lifestyle Guides: Mindfulness, Wellbeing & Daily Habits',
    metaDescription:
      'Evidence-informed lifestyle guides examining mindfulness practices, mental wellbeing research, sustainable habits, and practical daily routines.',
    pillarTopic: 'Evidence-Informed Wellbeing & Intentional Living',
    clusters: ['Mindfulness & Reflection', 'Wellbeing Research', 'Daily Routines'],
    faqs: [
      {
        question: 'How does EIRVAN approach health and wellbeing topics?',
        answer:
          'We summarize peer-reviewed public health, psychology, and clinical findings clearly, note limitations, and direct readers to qualified professionals for medical questions.'
      },
      {
        question: 'Are Lifestyle articles medical advice?',
        answer:
          'No. Educational wellbeing guides summarize general evidence and never substitute for professional medical or psychological care.'
      }
    ]
  },
  {
    id: 'cat-education',
    slug: 'education',
    name: 'Education',
    shortLabel: 'Education',
    order: 3,
    kicker: 'Exams · Accreditation · Study Tools',
    headline: 'Exam Scoring Tools, Study Guides & Online Learning',
    description:
      'Practical guides, official score calculators, accreditation checklists, and funding pathways for IELTS test-takers and online learners.',
    metaTitle: 'Education Guides, IELTS Calculators & Accredited Online Learning',
    metaDescription:
      'Practical education guides and interactive tools covering IELTS band score calculation, UK online course accreditation, funding options, and study planning.',
    pillarTopic: 'Exam Tools, Accredited Learning & Study Systems',
    clusters: ['IELTS Scoring & Prep', 'UK Online Courses', 'Study Planning'],
    faqs: [
      {
        question: 'What tools and guides are in EIRVAN Education?',
        answer:
          'Official-style score estimation tools, country requirement breakdowns, course accreditation checklists, and structured study guides.'
      },
      {
        question: 'How are exam requirements and course rules checked?',
        answer:
          'Education dispatches reference official testing body rubrics, government accreditation registries, and published institutional admissions pages.'
      }
    ]
  },
  {
    id: 'cat-news',
    slug: 'news',
    name: 'News',
    shortLabel: 'News',
    order: 4,
    kicker: 'Policy · Platforms · Industry Updates',
    headline: 'Technology, Education & Standards Updates',
    description:
      'Timely analytical briefings on technology platform changes, testing and accreditation policy updates, regulatory developments, and digital standards.',
    metaTitle: 'News Briefings: Technology, Education Policy & Digital Standards',
    metaDescription:
      'Clear analytical reporting on technology platform shifts, education standards, regulatory developments, and primary institutional announcements.',
    pillarTopic: 'Platform Policy, Standards & Regulatory Updates',
    clusters: ['Tech & Platform Shifts', 'Education & Policy', 'Industry Standards'],
    faqs: [
      {
        question: 'How is News structured on EIRVAN?',
        answer:
          'News briefings focus on verifiable institutional announcements, policy shifts, and primary documents rather than speculative rumor.'
      },
      {
        question: 'How are factual updates or corrections handled?',
        answer:
          'Updates are dated transparently inside the article and governed by our published Corrections Policy.'
      }
    ]
  }
];

export const CATEGORY_HUBS: CategoryHubConfig[] = DEFAULT_CATEGORY_HUBS.map(hub => ({
  ...hub,
  clusters: [...hub.clusters],
  faqs: hub.faqs.map(f => ({ ...f }))
}));

export const LEGACY_CATEGORY_ALIASES: Record<string, string> = {
  'technology & ai': 'Technology',
  'technology-ai': 'Technology',
  'technology': 'Technology',
  'tech': 'Technology',
  'global markets & finance': 'Business',
  'global-markets-finance': 'Business',
  'business': 'Business',
  'finance': 'Business',
  'markets': 'Business',
  'biotech & longevity': 'Lifestyle',
  'biotech-longevity': 'Lifestyle',
  'lifestyle': 'Lifestyle',
  'health': 'Lifestyle',
  'productivity & mindset': 'Education',
  'productivity-mindset': 'Education',
  'future of work': 'Education',
  'future-of-work': 'Education',
  'education': 'Education',
  'news': 'News'
};

export function slugifyCategorySlug(input: string): string {
  return (input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 100);
}

export function sanitizeCategoryHub(
  raw: Partial<CategoryHubConfig>,
  fallbackOrder = 0
): CategoryHubConfig | null {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 100) : '';
  const slug = slugifyCategorySlug(typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug : name);
  if (!name || !slug) return null;

  const rawId = typeof raw.id === 'string' ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '-') : '';
  const id = (rawId || `cat-${slug}`).slice(0, 128);
  const shortLabel = (typeof raw.shortLabel === 'string' && raw.shortLabel.trim() ? raw.shortLabel.trim() : name).slice(0, 60);
  const headline = (typeof raw.headline === 'string' && raw.headline.trim() ? raw.headline.trim() : `${name} Briefings & Research`).slice(0, 300);

  const rawClusters = Array.isArray(raw.clusters) ? raw.clusters : [];
  const clusterSet = new Set<string>();
  const clusters: string[] = [];
  for (const cl of rawClusters) {
    if (typeof cl === 'string') {
      const clean = cl.trim().slice(0, 100);
      if (clean && !clusterSet.has(clean.toLowerCase())) {
        clusterSet.add(clean.toLowerCase());
        clusters.push(clean);
      }
    }
    if (clusters.length >= 30) break;
  }
  if (clusters.length === 0) {
    clusters.push('General Coverage');
  }

  const rawFaqs = Array.isArray(raw.faqs) ? raw.faqs : [];
  const faqs = rawFaqs
    .filter(
      (f): f is { question: string; answer: string } =>
        Boolean(f) &&
        typeof f.question === 'string' &&
        typeof f.answer === 'string' &&
        f.question.trim().length > 0 &&
        f.answer.trim().length > 0
    )
    .slice(0, 20)
    .map(f => ({
      question: f.question.trim().slice(0, 300),
      answer: f.answer.trim().slice(0, 1500)
    }));

  const orderNum =
    typeof raw.order === 'number' && Number.isFinite(raw.order) && raw.order >= 0 && raw.order <= 1000
      ? Math.floor(raw.order)
      : fallbackOrder;

  return {
    id,
    slug,
    name,
    shortLabel,
    kicker: (typeof raw.kicker === 'string' ? raw.kicker.trim() : `${name} Desk`).slice(0, 200),
    headline,
    description: (
      typeof raw.description === 'string'
        ? raw.description.trim()
        : `Editorial dispatches and primary-sourced analysis in ${name}.`
    ).slice(0, 1000),
    metaTitle: (
      typeof raw.metaTitle === 'string' && raw.metaTitle.trim()
        ? raw.metaTitle.trim()
        : `${name}: ${headline}`
    ).slice(0, 300),
    metaDescription: (
      typeof raw.metaDescription === 'string' && raw.metaDescription.trim()
        ? raw.metaDescription.trim()
        : typeof raw.description === 'string' && raw.description.trim()
          ? raw.description.trim()
          : `Primary-sourced reporting and analysis from the EIRVAN ${name} desk.`
    ).slice(0, 1000),
    pillarTopic: (
      typeof raw.pillarTopic === 'string' && raw.pillarTopic.trim()
        ? raw.pillarTopic.trim()
        : name
    ).slice(0, 200),
    clusters,
    faqs,
    order: orderNum,
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
      ? { updatedAt: raw.updatedAt.trim().slice(0, 64) }
      : {})
  };
}

export function setActiveCategoryHubs(hubs: CategoryHubConfig[]): CategoryHubConfig[] {
  const sanitized: CategoryHubConfig[] = [];
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();

  hubs.forEach((raw, idx) => {
    const clean = sanitizeCategoryHub(raw, idx);
    if (clean && !seenIds.has(clean.id) && !seenSlugs.has(clean.slug)) {
      seenIds.add(clean.id);
      seenSlugs.add(clean.slug);
      sanitized.push(clean);
    }
  });

  const next =
    sanitized.length > 0
      ? sanitized.sort(
          (a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name)
        )
      : DEFAULT_CATEGORY_HUBS.map(hub => ({
          ...hub,
          clusters: [...hub.clusters],
          faqs: hub.faqs.map(f => ({ ...f }))
        }));

  CATEGORY_HUBS.splice(0, CATEGORY_HUBS.length, ...next);
  return CATEGORY_HUBS;
}

export function getActiveCategoryHubs(): CategoryHubConfig[] {
  return CATEGORY_HUBS;
}

export function normalizeCategoryName(input?: string): string {
  const fallback = CATEGORY_HUBS[0]?.name || 'Technology';
  if (!input || !input.trim()) return fallback;
  const trimmed = input.trim();
  const key = trimmed.toLowerCase();
  const direct = CATEGORY_HUBS.find(
    c =>
      c.name.toLowerCase() === key ||
      c.slug.toLowerCase() === key ||
      c.shortLabel.toLowerCase() === key
  );
  if (direct) return direct.name;

  const alias = LEGACY_CATEGORY_ALIASES[key];
  if (alias) {
    const aliasHub = CATEGORY_HUBS.find(c => c.name.toLowerCase() === alias.toLowerCase());
    return aliasHub ? aliasHub.name : alias;
  }
  return trimmed.slice(0, 100);
}

export function findCategoryHubBySlugInList(
  slug?: string,
  hubs: CategoryHubConfig[] = CATEGORY_HUBS
): CategoryHubConfig | undefined {
  if (!slug) return undefined;
  const clean = slug.trim().toLowerCase();
  const direct = hubs.find(
    c => c.slug.toLowerCase() === clean || c.name.toLowerCase() === clean
  );
  if (direct) return direct;

  const mappedName = LEGACY_CATEGORY_ALIASES[clean];
  if (mappedName) {
    return hubs.find(c => c.name.toLowerCase() === mappedName.toLowerCase());
  }
  return undefined;
}

export function getCategoryHubBySlug(slug?: string): CategoryHubConfig | undefined {
  return findCategoryHubBySlugInList(slug, CATEGORY_HUBS);
}

export function findCategoryHubForArticle(
  name?: string,
  hubs: CategoryHubConfig[] = CATEGORY_HUBS
): CategoryHubConfig | undefined {
  if (!name || !name.trim()) return undefined;
  const clean = name.trim().toLowerCase();
  const slugified = slugifyCategorySlug(name);
  const direct = hubs.find(
    c =>
      c.name.toLowerCase() === clean ||
      c.slug.toLowerCase() === clean ||
      c.slug.toLowerCase() === slugified ||
      c.shortLabel.toLowerCase() === clean
  );
  if (direct) return direct;

  const mappedName = LEGACY_CATEGORY_ALIASES[clean] || LEGACY_CATEGORY_ALIASES[slugified];
  if (mappedName) {
    return hubs.find(c => c.name.toLowerCase() === mappedName.toLowerCase());
  }
  return undefined;
}

export function getCategoryHubByName(
  name?: string,
  hubs: CategoryHubConfig[] = CATEGORY_HUBS
): CategoryHubConfig {
  return (
    findCategoryHubForArticle(name, hubs) ||
    hubs[0] ||
    CATEGORY_HUBS[0]
  );
}

