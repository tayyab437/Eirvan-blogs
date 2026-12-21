# Runbook A — Static SEO Release to IONOS Web Hosting Plus (Apache 2.4+ & PHP 8.5)

> **Scope Isolation**: This runbook covers **static web & PHP SSR overlay deployment only** (`dist/` → IONOS document root). It does **NOT** execute Firestore security rule changes or ad-metrics migrations (see `RUNBOOK_FIRESTORE_AD_MIGRATION_AND_RULES.md`).

---

## 1. Architecture Confirmation
- **Target Domain**: `https://eirvan.com`
- **Hosting**: IONOS Web Hosting Plus (`Apache 2.4+` + `PHP 8.5`)
- **No Node.js Server in Production**: `server.ts` / `server.js` exist strictly for local preview and **must NEVER be uploaded** to IONOS.
- **No Auto-Rebuild on IONOS**: Admin saves in `/admin` write directly to Cloud Firestore. IONOS does **not** automatically rebuild prebuilt HTML under `dist/`.

## 2. Static Precedence vs Live PHP Behavior
- **Live on every request (PHP 8.5)**:
  - `/sitemap.xml`, `/rss.xml`, `/feed.xml` → `api/feed-dynamic.php`
  - `/tools` → `api/tools-ssr.php`
  - `/store`, `/store/:slug`, `/store/affiliate/:slug` → `api/product-ssr.php`
  - Unbuilt `/articles/<slug>`, `/category/<slug>`, `/author/<slug>` → PHP SSR fallbacks (`article-ssr.php`, `category-ssr.php`, `author-ssr.php`) when no static `<route>/index.html` exists yet.
- **Prebuilt static HTML takes precedence on Apache**:
  - Once `index.html`, `page/*/index.html`, `articles/<slug>/index.html`, `category/<slug>/index.html`, or `author/<slug>/index.html` is uploaded, Apache serves that static file directly until replaced or removed via SFTP.

## 3. Pre-Build Editorial Checklist (Studio & Source Control)
1. Confirm every story intended for public release has:
   - `status === 'published'`
   - `humanReviewed === true` (with valid named editorial approval binding `reviewedRevisionHash`)
   - At least one verified primary citation in `sources`
   - Valid `/articles/<slug>`, `canonicalUrl`, descriptive `imageAlt`, and self-hosted imagery (`/images/articles/...` or `/uploads/media/...`).

## 4. Clean Full Build vs Fast Targeted Update (`--affected`)
Run a clean full build whenever code, styles, or bundles change:
```bash
npm run build
npx tsc --noEmit
npm run verify:seo
npm run validate:release
```

After editing, publishing, or deleting articles in Firestore (when frontend bundle code is unchanged), run targeted SEO regeneration using `.seo-build-cache.json` (kept strictly outside `dist/`):
```bash
npm run build:seo:affected
npm run validate:release
```
Verify from build output:
- Zero source maps (`*.map`), `server.js`, `.seo-build-cache.json`, `.env*`, or `*.rules` inside `dist/`.
- Zero `_headers` / `_redirects` sidecars inside `dist/`.
- Review `[RECONCILE]` output lines to confirm no unintended article conflicts or suppressed drafts leaked.

*(When publishing strictly from already-synced Firestore documents with zero seed overrides allowed, run:)*
```bash
STRICT_FIRESTORE_BUILD=1 CATALOG_PRECEDENCE=remote-authoritative npx tsx scripts/build-static-seo.ts
```

## 5. Safe Overlay Upload to IONOS Web Hosting Plus (SFTP)
1. Connect via SFTP/FTPS to the IONOS directory mapped to `https://eirvan.com`.
2. **Preserve remote-managed files/folders** (do **not** overwrite blindly from a release overlay):
   - `uploads/`
   - `protected-products/`
   - `.well-known/` (verify SSL/ACME verification files stay intact)
   - `.htaccess` (merge intentional rewrite updates explicitly), `.user.ini`, `php.ini`
   - `api/firebase-public-config.json`
3. Upload the updated `dist/` release overlay (`index.html`, `404.html`, `page/`, `articles/`, `category/`, `author/`, `about/`, `editorial-policy/`, `corrections-policy/`, `contact/`, `privacy/`, `terms/`, `advertise/`, `tools/`, `store/`, `assets/`, `images/`, `api/*.php`, `sitemap.xml`, `rss.xml`, `feed.xml`, `robots.txt`, `llms.txt`, `llms-full.txt`, `manifest.webmanifest`, `sw.js`, `workbox-*.js`).
4. Run PHP 8.5 syntax validation on the IONOS host (`php -l`) for all uploaded `api/*.php` and `api/lib/*.php` files.

## 6. Post-Upload Live Apache & SEO Verification
```bash
# Single-hop www + HTTP -> apex HTTPS
curl -ILs -o /dev/null -w "%{http_code} %{url_effective} redirects=%{num_redirects}\n" http://www.eirvan.com/

# Extensionless prerendered article route returns 200 directly with full H1 & body HTML
curl -s https://eirvan.com/articles/quantum-neuromorphic-silicon-breakthrough-edge-computing | grep "<h1"

# Dynamic UTF-8 RSS feed (verify em-dashes and non-ASCII characters are valid UTF-8, not mojibake)
curl -sI https://eirvan.com/rss.xml
curl -s https://eirvan.com/rss.xml | xmllint --noout -

# Store SSR + Author fallback (200 for known author, 404 for unknown author)
curl -sI https://eirvan.com/store
curl -sI https://eirvan.com/author/non-existent-author-probe
```
