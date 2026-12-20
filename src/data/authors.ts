import { AuthorProfile, AuthorSocialLinks } from '../types/author';

export const DEFAULT_AUTHORS: AuthorProfile[] = [
  {
    id: 'auth-001',
    slug: 'evelyn-vance',
    name: 'Evelyn Vance',
    role: 'Technology & Infrastructure Contributor',
    department: 'Technology Desk',
    institution: 'EIRVAN Technology Desk',
    avatar: '/images/authors/evelyn-vance-400.webp',
    bio: 'Evelyn Vance contributes practical analysis on hosting architecture, cloud reliability, developer workflows, and computing hardware for the EIRVAN Technology desk.',
    shortBio: 'Covers hosting infrastructure, software systems, and computing architecture.',
    location: 'London',
    expertise: ['Web Infrastructure', 'Cloud Systems', 'Software Architecture', 'Hardware'],
    education: 'EIRVAN Technology Desk',
    socialLinks: {
      website: 'https://eirvan.com/author/evelyn-vance'
    },
    verified: true,
    order: 0
  },
  {
    id: 'auth-002',
    slug: 'marcus-sterling',
    name: 'Marcus Sterling',
    role: 'Business & Operations Contributor',
    department: 'Business Desk',
    institution: 'EIRVAN Business Desk',
    avatar: '/images/authors/marcus-sterling-400.webp',
    bio: 'Marcus Sterling covers business strategy, digital commerce operations, pricing models, and market structure explainers for EIRVAN Business.',
    shortBio: 'Covers digital business strategy, operations, and market infrastructure.',
    location: 'London',
    expertise: ['Business Operations', 'Digital Strategy', 'Pricing Models', 'Market Analysis'],
    education: 'EIRVAN Business Desk',
    socialLinks: {
      website: 'https://eirvan.com/author/marcus-sterling'
    },
    verified: true,
    order: 1
  },
  {
    id: 'auth-003',
    slug: 'clara-thorne',
    name: 'Clara Thorne',
    role: 'Education & Learning Systems Contributor',
    department: 'Education Desk',
    institution: 'EIRVAN Education Desk',
    avatar: '/images/authors/clara-thorne-400.webp',
    bio: 'Clara Thorne writes study planning guides, assessment explainers, and accredited online learning resources for the EIRVAN Education desk.',
    shortBio: 'Covers exam frameworks, accredited online learning, and structured study guides.',
    location: 'Cambridge',
    expertise: ['Study Frameworks', 'Language Testing', 'Accredited Learning', 'Focus Systems'],
    education: 'EIRVAN Education Desk',
    socialLinks: {
      website: 'https://eirvan.com/author/clara-thorne'
    },
    verified: true,
    order: 2
  },
  {
    id: 'auth-004',
    slug: 'aris-thorne',
    name: 'Aris Thorne',
    role: 'Lifestyle & Wellbeing Contributor',
    department: 'Lifestyle Desk',
    institution: 'EIRVAN Lifestyle Desk',
    avatar: '/images/authors/aris-thorne-400.webp',
    bio: 'Aris Thorne covers evidence-informed habits, mindfulness practices, sleep routines, and mental wellbeing explainers for EIRVAN Lifestyle.',
    shortBio: 'Covers mindfulness research, daily habits, and evidence-informed wellbeing.',
    location: 'Boston',
    expertise: ['Mindfulness Practices', 'Wellbeing Evidence', 'Sleep & Recovery', 'Daily Routines'],
    education: 'EIRVAN Lifestyle Desk',
    socialLinks: {
      website: 'https://eirvan.com/author/aris-thorne'
    },
    verified: true,
    order: 3
  },
  {
    id: 'auth-005',
    slug: 'elena-rostova',
    name: 'Elena Rostova',
    role: 'Policy & Systems Contributor',
    department: 'News & Education Desk',
    institution: 'EIRVAN Policy & Standards Desk',
    avatar: '/images/authors/elena-rostova-400.webp',
    bio: 'Elena Rostova contributes briefings on digital policy, online education standards, and workplace systems across the EIRVAN News and Education desks.',
    shortBio: 'Covers platform policy, education standards, and operational systems.',
    location: 'Geneva',
    expertise: ['Digital Policy', 'Education Standards', 'Work Systems', 'Briefings'],
    education: 'EIRVAN Editorial Masthead',
    socialLinks: {
      website: 'https://eirvan.com/author/elena-rostova'
    },
    verified: true,
    order: 4
  },
  {
    id: 'auth-006',
    slug: 'editorial-desk',
    name: 'EIRVAN Editorial Desk',
    role: 'Staff Reporting & Editorial Standards Collective',
    department: 'All Five Desks',
    institution: 'EIRVAN Publication',
    avatar: '/images/brand/eirvan-icon-192.webp',
    bio: 'The EIRVAN Editorial Desk produces, updates, and fact-checks our core practical guides, interactive calculators, and analytical explainers under published editorial and corrections standards.',
    shortBio: 'Collective editorial team producing and reviewing EIRVAN guides, tools, and explainers.',
    location: 'International',
    expertise: ['Editorial Verification', 'Practical Guides', 'Analytical Explainers', 'Interactive Tools'],
    education: 'EIRVAN Editorial Charter & Review Standards',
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
