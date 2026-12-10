# EIRVAN Security Specification (Firestore Rules & Media Library)

## 1. Data Invariants
1. **Default Deny Safety Net**: Unmatched Firestore paths deny all reads and writes (`match /{document=**} { allow read, write: if false; }`).
2. **Articles Isolation (`/articles/{articleId}`)**: Public readers may only `get` or `list` documents where `status == 'published'` and may only perform `+1` increments on `views`. Unapproved/draft/in_review/scheduled/archived articles are readable/writable solely by verified administrators (`email_verified == true`). Private `editorialNotes` are prohibited on `/articles` and isolated in `/articlePrivate`.
3. **Private Collections (`/articlePrivate`, `/adMetrics`, `/adMetricsArchive`, `/analytics`)**: Strictly Admin-only for `get`, `list`, `create`, `update`, and `delete`. `isValidId()` applies ONLY to single-document operations (`get`, `create`, `update`, `delete`) and NEVER to collection-level `list` queries so Admin collection listeners (`collection(db, 'adMetrics')`) evaluate cleanly.
4. **Public Ad Slots (`/adSlots/{slotId}`)**: Public single-doc `get` permitted strictly when conforming to the 12-field `PublicAdSlot` schema with zero private/legacy metrics fields. Collection `list` and all writes are Admin-only.
5. **Media Library (`/media/{mediaId}`)**: Stores bounded metadata records (`id`, `name`, `url`, `mediaType`, `mimeType`, `sizeBytes`, optional `alt`/`width`/`height`, `createdAt`, `uploadedByUid`, `uploadedByEmail`) — never raw binary/base64 payloads. Strictly Admin-only for `get`, `list`, `create`, `update`, `delete`. Upload identity (`uploadedByUid`, `uploadedByEmail`) must match the verified authenticated caller on `create` and remain immutable on `update`, which permits changing only `name` and `alt`.
6. **Categories & Topic Clusters (`/categories/{categoryId}`)**: Public editorial taxonomy readable by all visitors (`get`, `list`) for navigation, category hubs, and static SEO builds. All mutations (`create`, `update`, `delete`) are restricted strictly to verified Admins with strict schema, slug regex, bounded `clusters` (1–30), and bounded `faqs` (0–20) checks.
7. **Editorial Masthead Authors (`/authors/{authorId}`)**: Public contributor profiles readable by all visitors (`get`, `list`) for About/Masthead, Author Dossier pages, Story Composer, and static SEO builds. All mutations (`create`, `update`, `delete`) are restricted strictly to verified Admins with strict schema, slug regex, bounded `expertise` (1–20), and allowlisted `socialLinks` checks.
8. **Admin Whitelist (`/admins/{adminId}`)**: Admin-only read; all client writes strictly prohibited.
9. **Interactive Article Tools (`/articles/{articleId}.tools`)**: Optional bounded list (`<= 10` items) of `ArticleInteractiveTool` maps authored/modified strictly by verified Admins, with bounded `html` (`<= 40KB`), `css` (`<= 30KB`), `js` (`<= 40KB`), strict placement enum, and mandatory `tools` tracking inside `hasSubstantiveArticleChanges()` and revision-hash editorial approval. Tool code executes exclusively inside `<iframe sandbox="allow-scripts">` (no `allow-same-origin`, no parent DOM/cookie/storage access).
10. **Digital Products Public Catalog (`/digitalProducts/{productId}`)**: Published listings (`status == 'published'`) are readable publicly; draft listings remain strictly Admin-only. Public docs allowlist ONLY safe display/format metadata (`files` items contain `id`, `fileName`, `label`, `format`, `mimeType`, `sizeBytes`, `isSample`, `isPrimary`, `uploadedAt` — zero protected server disk keys or URLs). Non-admin updates are blocked except strict `+1` integer increment on `downloadCount` for published products.
11. **Digital Products Private Storage Manifest (`/digitalProductPrivate/{productId}`)**: Strictly Admin-only for all reads and writes; stores protected server `storageKey` and `sha256` file digests isolated from public queries.
12. **Digital Product Orders (`/digitalProductOrders/{orderId}`)**: Verified buyers may read only their own orders (`customerUid == request.auth.uid`) and create only `pending` orders tied to a published product with matching identity. Promoting an order to `paid` or modifying settlement fields is strictly Admin-only (or verified payment gateway backend).

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. Anonymous `LIST /adMetrics` -> Denied.
2. Ordinary verified non-admin user `LIST /adMetrics` -> Denied.
3. Unverified-email admin `LIST /adMetrics` -> Denied.
4. Anonymous `GET /articlePrivate/art-001` or `LIST /articlePrivate` -> Denied.
5. Ordinary user `GET /articles/art-draft` or `LIST /articles` without `status == 'published'` -> Denied.
6. Admin `CREATE /articles/art-pub` with `status == 'published'` and missing/forged `approval` -> Denied.
7. Admin `CREATE /media/bad..id` (path-traversal ID) -> Denied by `isValidId()`.
8. Admin `CREATE /media/m1` with forged `uploadedByUid` != `request.auth.uid` -> Denied.
9. Admin `CREATE /media/m1` with unapproved `mediaType: "executable"` or oversized `name` (>200 chars) or shadow field `isPublicAdmin: true` -> Denied.
10. Admin `UPDATE /media/m1` attempting to mutate `url`, `uploadedByUid`, or `createdAt` -> Denied by immutability & `affectedKeys().hasOnly(['name', 'alt'])`.
11. Unauthenticated or ordinary verified user `GET /media/m1`, `LIST /media`, `CREATE /media/m2`, or `DELETE /media/m1` -> Denied.
12. Unauthenticated or ordinary user `CREATE/UPDATE/DELETE /categories/*` or `/authors/*`; or Admin creating invalid slug, empty `clusters: []`, empty `expertise: []`, or shadow field -> Denied.
13. Any user (including admin) `WRITE /admins/new_uid` or `WRITE /unknown_collection/doc` -> Denied.
14. Ordinary user `UPDATE /articles/art-pub` injecting `tools` or Admin writing invalid/oversized `tools` (`> 10` items, invalid `position`, shadow key, or stale `approval` on published `tools` edit) -> Denied.
15. Unauthenticated/ordinary user `GET /digitalProducts/prod-draft`, `GET/LIST /digitalProductPrivate/*`, creating a `paid` order directly in `/digitalProductOrders/*`, or promoting own order to `paid` -> Denied.

