import { Article, SEOAuditResult, SEOCheck } from '../types/blog';
import { validateEditorialApproval } from './editorialApproval';

/**
 * Transparent, Rule-Based Editorial & Technical SEO Quality Assistant.
 * Kept isolated from public entry bundles and imported only by Admin Studio / SERP preview / build tests.
 */
export function auditArticleSEO(
  article: Partial<Article>,
  allArticles: Article[] = []
): SEOAuditResult {
  const checks: SEOCheck[] = [];

  const otherArticles = allArticles.filter(a => a.id !== article.id);
  const title = (article.metaTitle || article.title || '').trim();
  const titleLen = title.length;

  // 1. SEO Title Length & Uniqueness
  const duplicateTitle = otherArticles.find(
    a => (a.metaTitle || a.title || '').trim().toLowerCase() === title.toLowerCase() && title.length > 0
  );
  if (duplicateTitle) {
    checks.push({
      id: 'title-unique',
      label: 'Unique SEO Title',
      status: 'fail',
      description: `Matches existing article "${duplicateTitle.title}". Duplicate titles confuse search crawlers.`,
      recommendation: 'Write a distinct headline and SEO title for this piece.'
    });
  } else if (titleLen >= 35 && titleLen <= 65) {
    checks.push({
      id: 'title-len',
      label: 'SEO Title Length & Uniqueness',
      status: 'pass',
      description: `${titleLen} characters and unique across catalog (recommended: 35–65 chars).`,
      recommendation: 'Clear and concise for search snippet display.'
    });
  } else if (titleLen > 65) {
    checks.push({
      id: 'title-len',
      label: 'SEO Title Length & Uniqueness',
      status: 'warn',
      description: `${titleLen} characters; may truncate on narrower search results.`,
      recommendation: 'Trim SEO title under 65 characters while keeping meaning intact.'
    });
  } else {
    checks.push({
      id: 'title-len',
      label: 'SEO Title Length & Uniqueness',
      status: 'fail',
      description: `${titleLen} characters; too brief to describe subject matter clearly.`,
      recommendation: 'Expand headline/SEO title to 35–65 characters.'
    });
  }

  // 2. Meta Description Length & Uniqueness
  const desc = (article.metaDescription || '').trim();
  const descLen = desc.length;
  const duplicateDesc = otherArticles.find(
    a => (a.metaDescription || '').trim().toLowerCase() === desc.toLowerCase() && desc.length > 0
  );
  if (duplicateDesc) {
    checks.push({
      id: 'desc-unique',
      label: 'Meta Description Uniqueness',
      status: 'fail',
      description: `Meta description duplicates "${duplicateDesc.title}".`,
      recommendation: 'Write an original summary tailored specifically to this article.'
    });
  } else if (descLen >= 115 && descLen <= 160) {
    checks.push({
      id: 'desc-len',
      label: 'Meta Description',
      status: 'pass',
      description: `${descLen} characters and distinct across site (recommended: 115–160 chars).`,
      recommendation: 'Clean summary length.'
    });
  } else if (descLen > 160) {
    checks.push({
      id: 'desc-len',
      label: 'Meta Description',
      status: 'warn',
      description: `${descLen} characters; likely clipped past 160 characters in snippets.`,
      recommendation: 'Condense meta description to ~145–155 characters.'
    });
  } else {
    checks.push({
      id: 'desc-len',
      label: 'Meta Description',
      status: 'fail',
      description: `${descLen} characters; insufficient context for readers inspecting links.`,
      recommendation: 'Add a 115–160 character summary explaining key findings.'
    });
  }

  // 3. Heading Hierarchy (H2/H3 from actual HTML content & headings array)
  const contentHtml = article.contentHtml || '';
  const htmlH2Count = (contentHtml.match(/<h2[\s>]/gi) || []).length;
  const effectiveH2 = Math.max(htmlH2Count, (article.headings || []).filter(h => h.level === 2).length);
  if (effectiveH2 >= 2) {
    checks.push({
      id: 'heading-struct',
      label: 'Heading Hierarchy (H2/H3)',
      status: 'pass',
      description: `${effectiveH2} H2 section headings structure the article cleanly and enable jump links.`,
      recommendation: 'Maintain single H1 per page (title) and logical H2/H3 nesting.'
    });
  } else {
    checks.push({
      id: 'heading-struct',
      label: 'Heading Hierarchy (H2/H3)',
      status: 'fail',
      description: 'Fewer than 2 H2 subheadings found in article HTML.',
      recommendation: 'Break long-form prose into logical sections with <h2> headings.'
    });
  }

  // 4. Image Alt Text & Media Integrity
  const alt = (article.imageAlt || '').trim();
  const hasFeatured = Boolean(article.featuredImage && article.featuredImage.trim().length > 0);
  if (hasFeatured && alt.length >= 15) {
    checks.push({
      id: 'image-alt',
      label: 'Featured Image & Alt Text',
      status: 'pass',
      description: `Featured image configured with descriptive alt text (${alt.length} chars).`,
      recommendation: 'Supports screen readers and image search accessibility.'
    });
  } else {
    checks.push({
      id: 'image-alt',
      label: 'Featured Image & Alt Text',
      status: 'fail',
      description: !hasFeatured ? 'Missing featured image URL.' : 'Missing or overly brief image alt description.',
      recommendation: 'Provide an image path and accurate 15+ character alt description.'
    });
  }

  // 5. Canonical & Slug Formatting
  const slugValid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test((article.slug || '').trim());
  const canonicalValid = Boolean(
    article.canonicalUrl &&
      article.canonicalUrl.startsWith('https://eirvan.com/articles/') &&
      article.slug &&
      article.canonicalUrl.endsWith(article.slug)
  );
  if (slugValid && canonicalValid) {
    checks.push({
      id: 'canonical',
      label: 'Slug & Canonical URL Alignment',
      status: 'pass',
      description: `Clean kebab-case slug matches canonical URL (${article.canonicalUrl}).`,
      recommendation: 'Canonical consistency intact.'
    });
  } else {
    checks.push({
      id: 'canonical',
      label: 'Slug & Canonical URL Alignment',
      status: 'warn',
      description: 'Slug or canonical URL does not match standard https://eirvan.com/articles/<slug>.',
      recommendation: 'Use lowercase kebab-case slug and sync canonicalUrl to match.'
    });
  }

  // 6. Contextual Internal Links & Broken Route Check
  const internalLinkMatches = [...contentHtml.matchAll(/href=["']\/(articles?|category|author|about|editorial-policy)\/([^"']+)["']/gi)];
  const knownSlugs = new Set(allArticles.map(a => a.slug));
  const brokenLinks = internalLinkMatches.filter(m => {
    const type = m[1].toLowerCase();
    const targetSlug = m[2].split('#')[0].replace(/\/+$/, '');
    if (type === 'article') return true; // legacy /article/ path inside content
    if (type === 'articles' && knownSlugs.size > 0) {
      return !knownSlugs.has(targetSlug);
    }
    return false;
  });

  if (brokenLinks.length > 0) {
    checks.push({
      id: 'internal-links',
      label: 'Internal Link Integrity',
      status: 'fail',
      description: `${brokenLinks.length} internal link(s) use legacy /article/ paths or point to unknown slugs.`,
      recommendation: 'Update internal links to valid /articles/<slug> targets.'
    });
  } else if (internalLinkMatches.length >= 1) {
    checks.push({
      id: 'internal-links',
      label: 'Contextual Internal Links',
      status: 'pass',
      description: `${internalLinkMatches.length} valid contextual internal link(s) detected in body copy.`,
      recommendation: 'Connects topic clusters naturally for readers and crawlers.'
    });
  } else {
    checks.push({
      id: 'internal-links',
      label: 'Contextual Internal Links',
      status: 'warn',
      description: 'No contextual internal links found within the body HTML.',
      recommendation: 'Link to at least 1–2 related EIRVAN briefings using /articles/<slug>.'
    });
  }

  // 7. Substantive Depth (Word Count Context — not a magic ranking score)
  const wordCount = contentHtml.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  if (wordCount >= 450) {
    checks.push({
      id: 'depth',
      label: 'Article Depth & Completeness',
      status: 'pass',
      description: `${wordCount} words in body text (~${Math.max(1, Math.ceil(wordCount / 210))} min read).`,
      recommendation: 'Substantive analytical depth without filler.'
    });
  } else if (wordCount >= 250) {
    checks.push({
      id: 'depth',
      label: 'Article Depth & Completeness',
      status: 'warn',
      description: `${wordCount} words. Adequate for brief news updates; consider expanding for evergreen guides.`,
      recommendation: 'Ensure every key reader question is answered thoroughly.'
    });
  } else {
    checks.push({
      id: 'depth',
      label: 'Article Depth & Completeness',
      status: 'fail',
      description: `${wordCount} words. Thin content risks poor reader utility.`,
      recommendation: 'Expand analysis with evidence, examples, or primary sources.'
    });
  }

  // 8. Authorship, Primary Sources & Revision-Bound Editorial Approval Gate
  const hasAuthor = Boolean(article.author?.name && article.author.name.trim().length > 0);
  const sourceCount = (article.sources || []).filter(s => s.title && s.url).length;
  const approvalCheck = validateEditorialApproval(article);

  if (!approvalCheck.valid) {
    checks.push({
      id: 'trust-sources',
      label: 'Authorship, Sources & Human Review',
      status: 'fail',
      description: approvalCheck.reason,
      recommendation:
        'Attach verified primary sources and sign off the current revision as an authorized reviewer before publishing.'
    });
  } else if (hasAuthor && sourceCount >= 1) {
    checks.push({
      id: 'trust-sources',
      label: 'Authorship, Sources & Review',
      status: 'pass',
      description: `Attributed to ${article.author?.name} with ${sourceCount} cited source(s). ${approvalCheck.reason}`,
      recommendation: 'Verified approval matches current revision.'
    });
  } else {
    checks.push({
      id: 'trust-sources',
      label: 'Authorship & Primary Sources',
      status: 'warn',
      description: !hasAuthor ? 'Missing author attribution.' : 'No cited primary sources attached.',
      recommendation: 'Add verified author byline and at least one primary reference citation.'
    });
  }

  const passCount = checks.filter(c => c.status === 'pass').length;
  const warnCount = checks.filter(c => c.status === 'warn').length;
  const totalWeight = checks.length * 10;
  const rawScore = passCount * 10 + warnCount * 5;
  const finalScore = Math.min(100, Math.round((rawScore / totalWeight) * 100));

  let grade: 'A+' | 'A' | 'B' | 'C' | 'D' = 'C';
  if (finalScore >= 95) grade = 'A+';
  else if (finalScore >= 85) grade = 'A';
  else if (finalScore >= 70) grade = 'B';
  else if (finalScore >= 50) grade = 'C';
  else grade = 'D';

  return { score: finalScore, grade, checks };
}
