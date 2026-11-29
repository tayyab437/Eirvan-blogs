import { CategoryHubConfig } from '../types/blog';

export const DEFAULT_CATEGORY_HUBS: CategoryHubConfig[] = [
  {
    id: 'cat-tech',
    slug: 'technology',
    name: 'Technology',
    shortLabel: 'Technology',
    order: 0,
    kicker: 'Deep Computing · Silicon · Photonics',
    headline: 'Hardware Physics & Frontier Computing',
    description:
      'Investigative technical briefings examining neuromorphic architectures, co-packaged optical interconnects, wafer lithography, and sub-milliwatt edge intelligence.',
    metaTitle: 'Technology Research & Hardware Architecture Analysis',
    metaDescription:
      'In-depth analysis of neuromorphic silicon, co-packaged photonics, datacenter power architectures, and reproducible hardware benchmarks.',
    pillarTopic: 'Post-von Neumann Hardware & Optical Computing',
    clusters: ['Neuromorphic Silicon', 'Silicon Photonics', 'Edge Inference'],
    faqs: [
      {
        question: 'What defines EIRVAN Technology coverage?',
        answer:
          'We focus on foundry-level physics, architecture trade-offs, energy per operation, and production validation timelines rather than consumer launch press releases.'
      },
      {
        question: 'How are semiconductor performance claims verified?',
        answer:
          'Every dispatch cross-references primary peer-reviewed conference papers (ISSCC, IEDM), IEEE proceedings, and published thermal or interconnect benchmarks.'
      }
    ]
  },
  {
    id: 'cat-business',
    slug: 'business',
    name: 'Business',
    shortLabel: 'Business',
    order: 1,
    kicker: 'Quantitative Markets · Capital · Microstructure',
    headline: 'Capital Allocation & Market Infrastructure',
    description:
      'Analytical coverage of algorithmic execution, off-exchange crossing networks, FPGA order matching, institutional liquidity, and sovereign capital allocation.',
    metaTitle: 'Business Strategy, Quantitative Markets & Liquidity Analysis',
    metaDescription:
      'Research on algorithmic market microstructure, institutional dark pools, cross-venue liquidity execution, and sovereign balance-sheet strategy.',
    pillarTopic: 'Market Microstructure & Institutional Capital',
    clusters: ['Algorithmic Execution', 'Dark Pool Liquidity', 'Sovereign Allocation'],
    faqs: [
      {
        question: 'Does EIRVAN Business publish investment recommendations?',
        answer:
          'No. All quantitative markets and institutional capital analyses are published strictly for educational and structural understanding, never as individualized financial advice.'
      },
      {
        question: 'What primary sources underpin EIRVAN financial reporting?',
        answer:
          'Analyses draw upon exchange microstructure disclosures, FINRA ATS transparency reports, SEC filings, and peer-reviewed econometrics literature.'
      }
    ]
  },
  {
    id: 'cat-lifestyle',
    slug: 'lifestyle',
    name: 'Lifestyle',
    shortLabel: 'Lifestyle',
    order: 2,
    kicker: 'Longevity Science · Preventive Medicine · Biology',
    headline: 'Preventive Health & Biological Longevity',
    description:
      'Evidence-led reporting on human clinical trials, mitochondrial coenzymes, epigenetic methylation, and sleep-circadian alignment grounded in registered trials.',
    metaTitle: 'Lifestyle, Preventive Biology & Longevity Clinical Trials',
    metaDescription:
      'Evidence-based analyses of NAD+ human clinical trials, epigenetic methylation research, vascular health markers, and preventive longevity protocols.',
    pillarTopic: 'Translational Longevity & Preventive Physiology',
    clusters: ['Clinical Trial Syntheses', 'Epigenetic Reprogramming', 'Vascular Health'],
    faqs: [
      {
        question: 'How does EIRVAN evaluate longevity and health studies?',
        answer:
          'We explicitly separate early rodent or in-vitro hypotheses from randomized, double-blind, placebo-controlled human trials and registered clinical endpoints.'
      },
      {
        question: 'Are articles in Lifestyle intended as medical guidance?',
        answer:
          'No. Every health and biotechnology synthesis includes explicit non-medical-advice disclosures encouraging consultation with qualified physicians.'
      }
    ]
  },
  {
    id: 'cat-education',
    slug: 'education',
    name: 'Education',
    shortLabel: 'Education',
    order: 3,
    kicker: 'Cognitive Science · Deep Work · Learning Systems',
    headline: 'Cognitive Ergonomics & Deliberate Mastery',
    description:
      'Research-backed methodologies on attention conservation, ultradian sprint architecture, mesolimbic motivation calibration, and technical skill acquisition.',
    metaTitle: 'Education, Cognitive Neuroscience & Deep Work Playbooks',
    metaDescription:
      'Practical guides grounded in cognitive neuroscience covering 90-minute ultradian cycles, attention residue elimination, and deep work ergonomics.',
    pillarTopic: 'Applied Cognitive Neuroscience & Learning Architecture',
    clusters: ['Ultradian Cycles', 'Attention Residue', 'Motivation Calibration'],
    faqs: [
      {
        question: 'What topics belong in EIRVAN Education?',
        answer:
          'Deep work protocols, cognitive psychology research, deliberate skill acquisition frameworks, and environmental ergonomics for technical learners.'
      },
      {
        question: 'How long are EIRVAN methodology guides?',
        answer:
          'Each guide is structured with clear step-by-step protocols, scientific study citations, and actionable rest-recovery ratios rather than productivity platitudes.'
      }
    ]
  },
  {
    id: 'cat-news',
    slug: 'news',
    name: 'News',
    shortLabel: 'News',
    order: 4,
    kicker: 'Briefings · Standards · Regulatory Dispatches',
    headline: 'Policy, Foundry & Infrastructure Dispatches',
    description:
      'Timely news reporting on global semiconductor capacity expansions, market settlement reforms, AI safety governance, and scientific institutional milestones.',
    metaTitle: 'News Dispatches: Semiconductors, Policy & Market Infrastructure',
    metaDescription:
      'Verified reporting on semiconductor manufacturing expansions, global market T+1 settlement architecture, and regulatory milestones.',
    pillarTopic: 'Global Infrastructure, Standards & Regulatory Shifts',
    clusters: ['Foundry Policy', 'Settlement Reform', 'Standards Updates'],
    faqs: [
      {
        question: 'How is News distinguished from long-form analysis on EIRVAN?',
        answer:
          'News dispatches report time-sensitive policy, industry capacity, and regulatory shifts with NewsArticle structured data and primary agency or corporate filings.'
      },
      {
        question: 'How does EIRVAN handle updates or corrections to breaking news?',
        answer:
          'Every factual update is stamped with an updated publication date and logged transparently under our Corrections Policy.'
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
  if (!input) return fallback;
  const key = input.trim().toLowerCase();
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
    if (aliasHub) return aliasHub.name;
  }
  return fallback;
}

export function getCategoryHubBySlug(slug?: string): CategoryHubConfig | undefined {
  if (!slug) return undefined;
  const clean = slug.trim().toLowerCase();
  const direct = CATEGORY_HUBS.find(
    c => c.slug.toLowerCase() === clean || c.name.toLowerCase() === clean
  );
  if (direct) return direct;

  const mappedName = LEGACY_CATEGORY_ALIASES[clean];
  if (mappedName) {
    return CATEGORY_HUBS.find(c => c.name.toLowerCase() === mappedName.toLowerCase());
  }
  return undefined;
}

export function getCategoryHubByName(name?: string): CategoryHubConfig {
  const normalized = normalizeCategoryName(name);
  return (
    CATEGORY_HUBS.find(c => c.name.toLowerCase() === normalized.toLowerCase()) ||
    CATEGORY_HUBS[0]
  );
}
