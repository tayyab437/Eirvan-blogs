import { AuthorProfile, AuthorSocialLinks } from '../types/author';

export const DEFAULT_AUTHORS: AuthorProfile[] = [
  {
    id: 'auth-001',
    slug: 'evelyn-vance',
    name: 'Dr. Evelyn Vance',
    role: 'Principal Hardware Architect & Research Fellow',
    department: 'Technology Desk',
    institution: 'EIRVAN Computing & Silicon Desk',
    avatar: '/images/authors/evelyn-vance-400.webp',
    bio: 'Dr. Evelyn Vance leads hardware and semiconductor architecture investigations at EIRVAN. With over 15 years in silicon topology design, mixed-signal ASIC fabrication, and photonic interconnect engineering, she focuses on physical compute efficiency and edge inference architectures.',
    shortBio: 'Covers neuromorphic silicon, optical interconnects, and sub-milliwatt edge compute hardware.',
    location: 'Zurich · Cambridge',
    expertise: ['Neuromorphic Silicon', 'Co-Packaged Optics', 'Wafer Lithography', 'Edge Computing'],
    education: 'Ph.D. in Applied Physics & VLSI Systems, ETH Zurich',
    socialLinks: {
      twitter: 'https://x.com/eirvan',
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/author/evelyn-vance'
    },
    verified: true,
    order: 0
  },
  {
    id: 'auth-002',
    slug: 'marcus-sterling',
    name: 'Marcus Sterling',
    role: 'Senior Markets & Microstructure Analyst',
    department: 'Business & Markets Desk',
    institution: 'EIRVAN Quantitative Research Desk',
    avatar: '/images/authors/marcus-sterling-400.webp',
    bio: 'Marcus Sterling analyzes electronic exchange microstructure, deterministic order matching, and institutional liquidity routing. Previously an execution systems analyst covering equity and fixed-income crossing venues, he focuses on transparency and systemic resilience.',
    shortBio: 'Covers market microstructure, FPGA matching engines, and institutional liquidity flows.',
    location: 'London · New York',
    expertise: ['Order Book Microstructure', 'Crossing Networks', 'Settlement Reform', 'Liquidity Analysis'],
    education: 'M.Sc. in Mathematical Finance & Econometrics, University of Oxford',
    socialLinks: {
      twitter: 'https://x.com/eirvan',
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/author/marcus-sterling'
    },
    verified: true,
    order: 1
  },
  {
    id: 'auth-003',
    slug: 'clara-thorne',
    name: 'Dr. Clara Thorne',
    role: 'Cognitive Neuroscientist & Learning Systems Editor',
    department: 'Education Desk',
    institution: 'EIRVAN Learning & Cognition Desk',
    avatar: '/images/authors/clara-thorne-400.webp',
    bio: 'Dr. Clara Thorne researches applied cognitive neuroscience, ultradian rest-activity cycles, and deliberate skill acquisition environments. Her work examines how knowledge workers and technical teams can reduce context-switching residue.',
    shortBio: 'Covers cognitive ergonomics, ultradian focus cycles, and research-backed learning protocols.',
    location: 'San Francisco · Boston',
    expertise: ['Cognitive Endurance', 'Ultradian Rhythms', 'Attention Architecture', 'Deep Work Systems'],
    education: 'Ph.D. in Cognitive Neuroscience, Stanford University',
    socialLinks: {
      twitter: 'https://x.com/eirvan',
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/author/clara-thorne'
    },
    verified: true,
    order: 2
  },
  {
    id: 'auth-004',
    slug: 'aris-thorne',
    name: 'Dr. Aris Thorne',
    role: 'Molecular Biologist & Translational Medicine Editor',
    department: 'Lifestyle & Longevity Desk',
    institution: 'EIRVAN Life Sciences Desk',
    avatar: '/images/authors/aris-thorne-400.webp',
    bio: 'Dr. Aris Thorne evaluates human clinical trials on cellular metabolism, NAD+ biosynthesis, and targeted epigenetic interventions. His reporting distinguishes early laboratory findings from validated human clinical endpoints.',
    shortBio: 'Covers human longevity trials, mitochondrial biology, and epigenetic clock research.',
    location: 'Boston · Stockholm',
    expertise: ['Cellular Senescence', 'Epigenetic Methylation', 'Clinical Trial Design', 'Mitochondrial Biology'],
    education: 'Ph.D. in Molecular & Cellular Biology, Harvard University',
    socialLinks: {
      twitter: 'https://x.com/eirvan',
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/author/aris-thorne'
    },
    verified: true,
    order: 3
  },
  {
    id: 'auth-005',
    slug: 'elena-rostova',
    name: 'Elena Rostova',
    role: 'Senior Systems & Ergonomics Correspondent',
    department: 'Education & News Desk',
    institution: 'EIRVAN Systems & Policy Desk',
    avatar: '/images/authors/elena-rostova-400.webp',
    bio: 'Elena Rostova reports on workplace ergonomics, technical learning architectures, and semiconductor industrial policy. She specializes in translating primary regulatory filings and neuroscience studies into structured field guides.',
    shortBio: 'Covers workplace ergonomics, industrial policy, and sustained technical focus.',
    location: 'Geneva · New York',
    expertise: ['Cognitive Ergonomics', 'Industrial Policy', 'Technical Learning', 'Focus Protocols'],
    education: 'M.Sc. in Human-Computer Interaction, EPFL Lausanne',
    socialLinks: {
      twitter: 'https://x.com/eirvan',
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/author/elena-rostova'
    },
    verified: true,
    order: 4
  },
  {
    id: 'auth-006',
    slug: 'editorial-desk',
    name: 'EIRVAN Editorial Desk',
    role: 'Staff Reporting & Standards Collective',
    department: 'News & Standards Desk',
    institution: 'EIRVAN Publication',
    avatar: '/images/brand/eirvan-icon-192.webp',
    bio: 'The EIRVAN Editorial Desk produces verified multi-author news dispatches, standards briefs, and institutional updates reviewed under our published editorial and corrections policies.',
    shortBio: 'Collaborative staff reporting reviewed under EIRVAN editorial verification standards.',
    location: 'New York · London',
    expertise: ['Infrastructure Policy', 'Market Standards', 'Fact Verification', 'Technical Briefings'],
    education: 'EIRVAN Editorial Charter & Review Board',
    socialLinks: {
      twitter: 'https://x.com/eirvan',
      linkedin: 'https://linkedin.com/company/eirvan',
      website: 'https://eirvan.com/about'
    },
    verified: true,
    order: 5
  }
];

export const AUTHORS: AuthorProfile[] = DEFAULT_AUTHORS.map(author => ({
  ...author,
  expertise: [...author.expertise],
  socialLinks: { ...author.socialLinks }
}));

export const EDITORIAL_DESK_PROFILE: AuthorProfile = DEFAULT_AUTHORS[DEFAULT_AUTHORS.length - 1];

export function slugifyAuthorSlug(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

const ALLOWED_SOCIAL_KEYS: (keyof AuthorSocialLinks)[] = [
  'twitter',
  'linkedin',
  'github',
  'scholar',
  'website'
];

export function sanitizeAuthorProfile(
  raw: Partial<AuthorProfile>,
  fallbackOrder = 0
): AuthorProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 120);
  const slug = slugifyAuthorSlug(raw.slug || name);
  if (!name || !slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return null;
  }

  const rawId = String(raw.id || `auth-${slug}`).trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  const id = rawId.slice(0, 128) || `auth-${slug}`;
  const role = String(raw.role || 'Contributing Analyst').trim().slice(0, 160) || 'Contributing Analyst';
  const department = String(raw.department || 'Editorial Desk').trim().slice(0, 120) || 'Editorial Desk';
  const institution =
    typeof raw.institution === 'string' && raw.institution.trim()
      ? raw.institution.trim().slice(0, 160)
      : undefined;
  const avatar =
    String(raw.avatar || '/images/brand/eirvan-icon-192.webp').trim().slice(0, 1000) ||
    '/images/brand/eirvan-icon-192.webp';
  const shortBio =
    String(raw.shortBio || raw.bio || `${name} contributes primary-sourced reporting to EIRVAN.`)
      .trim()
      .slice(0, 500);
  const bio =
    String(raw.bio || shortBio || `${name} contributes primary-sourced reporting to EIRVAN.`)
      .trim()
      .slice(0, 3000);
  const location = String(raw.location || 'Remote').trim().slice(0, 160);
  const education = String(raw.education || 'EIRVAN Editorial Masthead').trim().slice(0, 300);

  const expertiseList = Array.isArray(raw.expertise)
    ? Array.from(
        new Set(
          raw.expertise
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map(item => item.trim().slice(0, 100))
        )
      ).slice(0, 20)
    : [];
  if (expertiseList.length === 0) {
    expertiseList.push('Primary-Source Reporting');
  }

  const socialLinks: AuthorSocialLinks = {};
  if (raw.socialLinks && typeof raw.socialLinks === 'object') {
    for (const key of ALLOWED_SOCIAL_KEYS) {
      const val = raw.socialLinks[key];
      if (typeof val === 'string' && val.trim()) {
        socialLinks[key] = val.trim().slice(0, 500);
      }
    }
  }

  const featuredArticleSlug =
    typeof raw.featuredArticleSlug === 'string' && raw.featuredArticleSlug.trim()
      ? raw.featuredArticleSlug.trim().slice(0, 256)
      : undefined;

  const order =
    typeof raw.order === 'number' && Number.isFinite(raw.order)
      ? Math.max(0, Math.min(1000, Math.floor(raw.order)))
      : Math.max(0, Math.min(1000, Math.floor(fallbackOrder)));

  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
      ? raw.updatedAt.trim().slice(0, 64)
      : undefined;

  return {
    id,
    slug,
    name,
    role,
    department,
    ...(institution ? { institution } : {}),
    avatar,
    bio,
    shortBio,
    location,
    expertise: expertiseList,
    education,
    socialLinks,
    verified: typeof raw.verified === 'boolean' ? raw.verified : true,
    ...(featuredArticleSlug ? { featuredArticleSlug } : {}),
    order,
    ...(updatedAt ? { updatedAt } : {})
  };
}

export function setActiveAuthors(authors: AuthorProfile[]): AuthorProfile[] {
  const sanitized = (Array.isArray(authors) ? authors : [])
    .map((item, idx) => sanitizeAuthorProfile(item, idx))
    .filter((item): item is AuthorProfile => Boolean(item));

  const next = (sanitized.length > 0 ? sanitized : DEFAULT_AUTHORS)
    .map((item, idx) => ({
      ...item,
      expertise: [...item.expertise],
      socialLinks: { ...item.socialLinks },
      order: typeof item.order === 'number' ? item.order : idx
    }))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name));

  AUTHORS.splice(0, AUTHORS.length, ...next);
  return [...AUTHORS];
}

export function getActiveAuthors(): AuthorProfile[] {
  return [...AUTHORS];
}

function getFallbackAuthor(): AuthorProfile {
  return (
    AUTHORS.find(a => a.slug === 'editorial-desk') ||
    AUTHORS[AUTHORS.length - 1] ||
    EDITORIAL_DESK_PROFILE
  );
}

export function getAuthorBySlug(slug: string): AuthorProfile | undefined {
  if (!slug) return undefined;
  const clean = slug.toLowerCase().replace(/^\/author\//, '').replace(/\/$/, '').trim();
  return AUTHORS.find(a => a.slug === clean || clean.includes(a.slug));
}

export function getAuthorByName(name: string): AuthorProfile {
  const fallback = getFallbackAuthor();
  if (!name) return fallback;
  const normalized = name.toLowerCase().replace(/^(dr\.|mr\.|ms\.|mrs\.)\s*/, '').trim();
  const matched = AUTHORS.find(a => {
    const aNorm = a.name.toLowerCase().replace(/^(dr\.|mr\.|ms\.|mrs\.)\s*/, '').trim();
    return aNorm.includes(normalized) || normalized.includes(aNorm);
  });
  return matched || fallback;
}
