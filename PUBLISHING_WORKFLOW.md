# EIRVAN Blogs — Editorial Publishing & Static IONOS Deployment Workflow

This publication uses a **Static-First Architecture + PHP 8.5 Live Fallbacks**: Firebase Authentication and Cloud Firestore handle content management in `/admin`, while production traffic at `https://eirvan.com` is served on **IONOS Web Hosting Plus** (`Apache 2.4+` + `PHP 8.5`). No Node.js/Express server runs in production, and IONOS does **not** automatically execute `npm run build` after an admin save.

## Step 1: Author, Review, and Approve Content in Publisher Studio

1. Sign in to `/admin` using an authorized Firebase Admin account.
2. Create or edit stories using the **6 editorial states**:
   - `draft` (excluded from public site, sitemap, RSS)
   - `in_review` (awaiting factual/technical review)
   - `approved` (ready for scheduling or publishing)
   - `scheduled` (staged for upcoming release)
   - `published` (live in static build, RSS, and sitemap unless set to `noindex, follow`)
   - `archived` (retained internally; excluded from feeds/sitemap)
3. Verify the SEO Checklist in Studio:
   - Headline (`H1`), distinct SEO Title (`35–65` chars), Meta Description (`115–160` chars), kebab-case canonical slug (`/articles/<slug>`), `<h2>`/`<h3>` hierarchy, descriptive image `alt` text, at least one primary cited source, internal links, and **Human Editorial Review Completed** when `aiAssisted` is checked.
4. Save to Cloud Firestore.

## Live vs Static Behaviour Immediately After Saving in `/admin`

- **Immediately live via PHP (`api/*.php`)**:
  - `/sitemap.xml` & `/rss.xml` (`/feed.xml`) via `api/feed-dynamic.php`
  - `/tools` via `api/tools-ssr.php`
  - `/store`, `/store/:slug`, `/store/affiliate/:slug` via `api/product-ssr.php`
  - **Brand-new** `/articles/<slug>`, `/category/<slug>`, and `/author/<slug>` URLs that do **not** yet exist as prebuilt HTML directories on IONOS fall back to `api/article-ssr.php`, `api/category-ssr.php`, and `api/author-ssr.php`.
- **Requires Static Regeneration + SFTP Upload**:
  - Under `.htaccess`, prebuilt static HTML files (`index.html`, `page/*/index.html`, existing `articles/<slug>/index.html`, `category/<slug>/index.html`, `author/<slug>/index.html`) take precedence over PHP fallbacks.
  - Therefore, whenever you edit an already-built article, publish a new story that should appear in prebuilt homepage/category HTML, or delete/unpublish a previously built article, run targeted regeneration and upload the updated `dist/` files via SFTP.

## Step 2: Build & Prerender Static Publication Bundle

For fast editorial-only updates after changing/publishing/deleting articles (when frontend TypeScript/CSS code did not change):

```bash
npm run build:seo:affected
```

For full application + complete clean static rebuild (required whenever frontend code or assets change, or when `.seo-build-cache.json` is absent):

```bash
npm run build
```

What the static SEO generator emits into `dist/`:
1. Reads approved published articles from Cloud Firestore's public REST API (merged cleanly via catalog reconciliation).
2. Excludes drafts, `in_review`, `approved`, `scheduled`, `archived`, and `noindex` posts from sitemaps, feeds, and directory archives.
3. Emits full semantic HTML (`<header>`, breadcrumbs, `<h1>`, byline, responsive `<picture>` AVIF/WebP/JPEG tags, full body HTML, primary sources, FAQs, related links, `<head>` canonical/OG/Twitter/JSON-LD, and inline CSS) into:
   - `dist/index.html` and `dist/page/<n>/index.html`
   - `dist/articles/<slug>/index.html`
   - `dist/category/<slug>/index.html` & `dist/category/<slug>/page/<n>/index.html`
   - `dist/author/<slug>/index.html`
   - `dist/tools/index.html`, `dist/store/index.html`, `dist/store/<slug>/index.html`
   - `dist/about/index.html`, `dist/editorial-policy/index.html`, `dist/corrections-policy/index.html`, `dist/contact/index.html`, `dist/privacy/index.html`, `dist/terms/index.html`, `dist/advertise/index.html`, `dist/404.html`
4. Emits fallback `dist/sitemap.xml`, `dist/rss.xml`, `dist/feed.xml`, `dist/robots.txt`, `dist/llms.txt`, `dist/llms-full.txt`, `dist/.well-known/*`, and `dist/.htaccess` (with `.htaccess` routing live XML/tools/store to PHP plus PHP SSR fallbacks for unbuilt articles, categories, and authors).

## Step 3: Verify Build Integrity Before Upload

```bash
npx tsc --noEmit
npm run verify:seo
npm run validate:release
```

## Step 4: Upload Updated `dist/` Overlay to IONOS Web Hosting Plus

1. Connect via SFTP/FTPS to the IONOS document root mapped to `https://eirvan.com`.
2. **Preserve** remote server files/folders: `uploads/`, `protected-products/`, `.well-known/`, `.htaccess` (apply `.htaccess` edits intentionally), `.user.ini`, `php.ini`, and `api/firebase-public-config.json`.
3. Upload the updated `dist/` HTML/assets/PHP overlay (and delete remote `articles/<slug>/index.html` directories if an article was archived or deleted).
4. Verify live HTTP responses (`curl -s https://eirvan.com/articles/<slug> | grep "<h1"`, confirm `/rss.xml` is valid UTF-8 XML without mojibake, and confirm unknown `/author/unknown-slug` returns HTTP `404`).
