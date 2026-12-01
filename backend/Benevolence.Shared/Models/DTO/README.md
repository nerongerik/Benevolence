# JSON and public API contracts

B02 defines the shared DTO shapes. B03 exposes the two public read routes below and returns these DTOs rather than entities.

## Current author workflow

The backend implements **independent author CRUD**, owned by Authors. Standalone author creation uses the authenticated author routes below and does not require or create a Wisdom or Submission. Wisdom creation, update, and submission acceptance require an existing `authorId`; the former wisdom-owned upload routes and all `newAuthor` request members are removed.

The current frontend still calls the removed inline-author contract and must be adapted separately. Sending only the obsolete `newAuthor` member leaves the required `authorId` empty and returns `400`; sending it alongside a valid `authorId` cannot create an author because unknown JSON members are not part of these DTOs and every persistence path uses only the existing ID. Public `CreateSubmissionRequest` remains deliberately different: it still permits `proposedAuthorName`, which stores source information but never inserts an Author.

## Wire format

- JSON property names are `camelCase` through ASP.NET Core's `System.Text.Json` defaults.
- GUIDs are lowercase hyphenated strings (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
- Instants are UTC ISO-8601 strings with a `Z` suffix. Persistent instants use `timestamp with time zone`; services must supply UTC `DateTime` values.
- `Language` is numeric: English `0`, Serbian Cyrillic `1`.
- Published localized names, quotes, and present elaborations are two-item arrays: `[english, serbianCyrillic]`. Further-reading entries are ordered plain-text `{ english, serbian }` objects; one value may be `null`, and no language fallback is implied. There is no linked-label or rich-text contract.
- Pagination is `{ items, page, pageSize, totalCount }`. Controllers must require `page >= 1`, bound `pageSize` to `1..100`, and apply a stable ID tie-breaker.

`DailyWisdomResponse` is the public content shape. It includes both translations, public author image URLs, optional contributor signing-name credit, and the actual `Today.Date` selection instant. It has no editor account data, submission email, image storage key, refresh digest, or Consumer field.

`InboxItemResponse` is editor-only and intentionally includes the submission email. `TokenResponse` is an authentication exchange response and must never be logged or placed in a URL. Consumer request/response shapes belong only to an addressed installation preference operation; they must never be embedded in public content responses or exposed through list endpoints.

## B03 public reads

### `GET /api/wisdom/daily`

This route is public and requires no Consumer record or notification permission. `type=religious|universal|everyday` selects the audience row; omitted or empty defaults to `universal`, while unsupported values return 400. The response includes `audience`, the selected wisdom's actual category, and the stored `Today.Date` in `selection.selectedAtUtc`. A missing audience row returns 404. The read never chooses content or mutates recent queues.

The route returns:

- `200 application/json` with `DailyWisdomResponse` when the singleton selection resolves.
- `404 application/problem+json` when no current selection exists.
- `500 application/problem+json` for an unavailable database or another unexpected failure. A database failure is not converted to 404, and exception/provider details are not returned.

The B08 worker, not this GET, owns selection and preserves the literal guard `DateTime.UtcNow <= Today.Date`.

### `GET /api/authors/autocomplete`

Query parameters are `search` (default empty, maximum 200 characters), `page` (default `1`, minimum `1`), and `pageSize` (default `20`, range `1..100`). The response is `PagedResponse<AuthorAutocompleteResponse>`: `{ items, page, pageSize, totalCount }`, where each item contains only `{ id, name }`.

Search trims surrounding whitespace and matches case-insensitive substrings in either the English or Serbian Cyrillic author name. An empty/whitespace search returns an empty page without querying the author table. `%`, `_`, and `\` are escaped and treated as literal characters, not SQL wildcard syntax. PostgreSQL performs filtering, counting, ordering, and limiting; results sort by English name, Serbian name, then ID for a stable tie-breaker.

Invalid bounds or an overlong search return standard `400 application/problem+json` validation details. Database and unexpected failures return the same sanitized 500 shape as the daily route. This route is public autocomplete only and is not editorial CRUD.

B04 does not call autocomplete. Future B06/B11 frontend callers must send the API origin separately from this `/api/authors/autocomplete` path, cancel or ignore stale search/page requests, treat blank input as an empty page, and preserve literal `%`, `_`, and `\` search text through normal URL encoding. They must not reinterpret the bilingual `name` array or use this minimal public shape as an editorial author record.

## B09 public Consumer lifecycle

These routes explicitly allow anonymous access despite the editor-authenticated fallback policy. They are rate-limited per remote address to 60 requests per minute in each API process, and PUT bodies are limited to 16 KiB. There is no Consumer read/list endpoint and no response exposes an installation ID or token.

- `PUT /api/consumers/{installationId}` accepts `SaveConsumerRequest`, including a positive `mutationVersion`; the route and body UUIDs must match and be nonempty. It returns `200 { "isActive": true|false }`, `400` for invalid version/language/reminder/timezone/token/active state, or `409` when the non-null token belongs to another installation.
- `PUT /api/consumers/{installationId}/wisdom-preference` accepts `{ "installationId": "...", "mutationVersion": 2, "preference": "universal" }`. The route/body UUIDs must match, the mutation version must be positive, and `preference` must be exactly `religious`, `everyday`, or `universal`. It returns `200 { "preference": "universal" }` or `400` for invalid input. It can create an inactive Consumer row when registration has not yet been synchronized.
- `DELETE /api/consumers/{installationId}` accepts `{ installationId, mutationVersion }`, is idempotent, and returns `200 { "isActive": false }`. It retains an existing row and preferences, clears its token, and marks it inactive; an unknown installation receives an inactive tombstone so older writes stay stale.

`ReminderMinutes` is one of all 48 values `0..1410` divisible by 30. `TimeZoneId` is a supported IANA identifier of at most 255 characters. A token is null for inactive state or nonblank and at most 4,096 characters for active state. Clients cannot submit `LastSeenAtUtc` or `DeliveryFailureCount`; the server owns both.

The atomic ID-scoped upsert never moves a token from another installation. A repeated update with the same token preserves `DeliveryFailureCount`. A changed token, an inactive update that clears registration, or explicit opt-out resets the counter to zero. B10 increments failures, resets successful sends, and clears only definitive `Unregistered` results through mutations conditioned on both the installation and attempted token.

`WisdomPreference` defaults to `universal` for existing and new Consumers. It selects the matching current wisdom during notification delivery; public Android reads use the current local preference independently of Consumer synchronization. Registration updates and opt-out preserve it. The dedicated preference route participates in the same installation-wide mutation-version sequence as PUT/DELETE: Android persists and increments that one sequence rather than maintaining a second counter.

## Boundary validation

The database enforces structural invariants and basic maxima reflected by EF metadata. API/service work must additionally reject whitespace-only text, malformed email, invalid enum values, non-half-hour reminder values, invalid timezone identifiers, invalid/oversized FCM tokens, duplicate/conflicting author choices, and further-reading pairs with neither language. B03 and feature batches should settle operation-specific request-size/content limits before exposing endpoints; B02 does not invent the deferred category taxonomy or final editorial text limits.

Refresh requests carry the raw token only in a protected JSON body. Persistent `RefreshToken.TokenDigest` is the lowercase SHA-256 hex digest. Rotation must conditionally consume an unexpired, unrevoked row, create one successor in the same family, and save atomically; reuse handling can revoke the indexed family.

## B05 editor authentication

Authentication responses use `Cache-Control: no-store`. Raw passwords, access tokens, refresh tokens, hashes, and complete authentication bodies must not be logged or placed in URLs.

### `POST /api/auth/login`

Anonymous JSON request: `{ "usernameOrEmail": "...", "password": "..." }`. The identifier is trimmed and matched case-insensitively through PostgreSQL `citext` against both username and email. Exactly one matching editor is required; zero, multiple, and password failures all return the same `401 application/problem+json`. Successful login returns `TokenResponse`. Requests are limited to ten attempts per five-minute window per address in each API process.

### `POST /api/auth/refresh`

Anonymous JSON request: `{ "refreshToken": "..." }`. Success consumes the eligible digest row and creates its successor in one transaction, returning a rotated `TokenResponse`. Expired or revoked tokens return the same `401` session response. Reuse of a consumed token revokes its complete refresh family and returns `401`. The raw token never enters PostgreSQL. Requests are limited to thirty attempts per minute per address in each API process.

All session mutations lock the owning `Editors` row before changing token rows. This database-backed ordering covers concurrent rotations, family logout, reuse revocation, new-session insertion, and password maintenance; EF's configured Npgsql execution strategy replays the complete transaction with stable successor IDs/digests. A retry can recognize its already-committed successor without persisting the raw token.

### `POST /api/auth/logout`

Anonymous JSON request with `RefreshRequest`. The operation revokes the token's complete family and returns `204`; an unknown token returns `401`. The browser always clears its own session first. Therefore failed remote revocation is reported separately from successful local logout. Already-issued access JWTs are stateless and remain usable until their 15-minute expiry; logout and password maintenance do not promise immediate JWT invalidation.

### `GET /api/auth/session`

Requires `Authorization: Bearer <accessToken>` and returns `CurrentEditorResponse`: `{ id, username, email, language }`. The endpoint reads the editor from PostgreSQL after JWT middleware validates signature, issuer, audience, and lifetime. It is the B05 protected operation and authority check; client-side JWT decoding and route guards are not authorization.

Access JWTs live for 15 minutes with zero validation clock skew. Refresh tokens contain 64 random bytes encoded as base64url and live for 30 days. Signing material is server configuration only. All future controller operations require authorization through the fallback policy unless deliberately marked anonymous; the two B03 reads, login/refresh/logout, and `/health/live` are explicit anonymous exceptions.

## B06 protected author management

All routes below require a valid editor bearer token. They return DTOs, never EF entities, R2 credentials, object keys, or the monotonic counter. Anonymous requests are rejected by the fallback authorization policy. Public `/api/authors/autocomplete` remains unchanged and is not an editorial list.

### `GET /api/authors`

Query parameters are `search` (trimmed bilingual substring, maximum 200), `usage` (`all`, `used`, or `unused`), `sort` (`nameEnglish` or `nameSerbian`), `direction` (`asc` or `desc`), `page` (at least 1), and `pageSize` (1–100, default 20). PostgreSQL performs filtering, counting, ordering, and pagination. The selected localized name and ID order in the requested direction provide stable ordering.

The response is `PagedResponse<AuthorListItemResponse>`. Each item is `{ id, name, imageUrls, wisdomCount }`; `name` is `[english, serbianCyrillic]`. `%`, `_`, and `\` in search are literal characters.

### Detail and name update

- `GET /api/authors/{id}` returns `{ id, name, images }`, where each ordered image is `{ number, url }`. Storage keys and `LastImageNumber` are not returned.
- `PUT /api/authors/{id}` accepts JSON `{ "name": ["English", "Српски"] }` and returns the detail DTO. Both trimmed names are required and each is at most 200 characters.

### Existing-author images

`POST /api/authors/{id}/image-uploads` accepts JSON `{ "lengths": [123, ...] }` for 1–5 files, each declared at most 10 MiB and at most 25 MiB together. The backend atomically allocates the next numbers and returns a `no-store` ordered array of `{ number, uploadUrl, expiresAtUtc }`. Each URL is a 15-minute bearer credential for one exact server-derived key, signed for `PUT`, `Content-Type: image/png`, and `If-None-Match: *`; it cannot overwrite an existing object. Keys and credentials are not accepted from the caller and signed URLs must not be logged or persisted.

The frontend sends each file directly to its corresponding R2 `uploadUrl` with exactly `Content-Type: image/png` and `If-None-Match: *`, without the editor JWT or any R2 credential. After every PUT succeeds it calls `POST /api/authors/{id}/image-uploads/complete` with `{ "numbers": [5, ...] }`. Finalization derives the keys again, downloads the exact R2 objects through the backend SDK, enforces the actual per-file/combined byte limits, and uses SkiaSharp to require a decodable PNG of 512–6000 pixels per side and at most 24,000,000 pixels before recording metadata. Extensions, MIME headers, declared sizes, and frontend checks are not trusted as content validation.

If a direct PUT fails, the frontend best-effort calls `POST /api/authors/{id}/image-uploads/cancel` with the allocated numbers. Cancel/finalize never accept object keys or URLs and delete only unreferenced objects for those server-allocated numbers. Validation or persistence failure also triggers backend exact-key cleanup. An abandoned browser session can leave an unreferenced uploaded object; there is deliberately no persistent draft or cleanup worker.

`DELETE /api/authors/{id}/images/{number}` removes only the server-derived key `<author-id>/<number>.png`. It never accepts a key or URL. Removing the last image returns `409`. Missing authors/images return `404`. Metadata is removed before the R2 request; when provider deletion cannot be confirmed, the URL is not restored and the route returns `202` with `{ removed: true, cleanupUncertain: true }`. A normal confirmed deletion returns `200` with the same shape and `cleanupUncertain: false`.

Number allocation is one PostgreSQL `UPDATE ... RETURNING`: a counter at 4 allocates 5 even if only 1, 3, and 4 remain. Allocation commits before URL signing, so failure may leave a harmless gap; deletion never lowers the counter. Completion is idempotent when every requested number is already recorded. Row locks serialize metadata additions/removals and make two concurrent last-image removals resolve as one success and one conflict.

### Author deletion

`DELETE /api/authors/{id}` first commits the database deletion. `Today` and pending-Submission foreign keys remain authoritative and produce actionable `409` responses, including races; no R2 object is removed before that decision. After an allowed delete, only valid keys in that author's exact prefix are deleted best-effort. Cleanup failure is logged without undoing the persisted deletion or starting a worker.

### Standalone author creation

1. `POST /api/authors/image-uploads` accepts `{ "name": ["English", "Српски"], "lengths": [123, ...] }`. Both names and the same 1–5 file, 10 MiB per-file, and 25 MiB combined declared limits are required. The response is `no-store` `{ "authorId": "<backend UUIDv7>", "binding": "<opaque value>", "uploads": [{ "number": 1, "uploadUrl": "...", "expiresAtUtc": "..." }] }`.
2. The browser PUTs each file directly to its matching URL with exactly `Content-Type: image/png` and `If-None-Match: *`. Numbers start at 1 and the backend derives every key as `<authorId>/<number>.png`; callers never provide keys or public URLs.
3. `POST /api/authors` accepts `{ "authorId": "...", "name": ["English", "Српски"], "numbers": [1, ...], "binding": "..." }`. The numbers must be the exact contiguous prepared sequence. The backend verifies the HMAC binding, expiry, names, actual byte limits, PNG format, dimensions, and decodability, then persists the Author and returns the existing `{ id, name, images }` detail shape.
4. If the browser abandons or fails the PUT/finalization flow, `POST /api/authors/image-uploads/cancel` accepts only `{ "authorId": "...", "numbers": [1, ...], "binding": "..." }` and returns `true`. A valid expired binding may cancel. Cancellation derives exact keys and deletes them only when PostgreSQL does not reference them.

The opaque binding covers the backend author ID, image count, and 15-minute expiry and is signed with the configured server signing key. Creation and cancellation share the author advisory lock. An identical retry after a committed save returns the stored author, including after binding expiry. Reuse with different names/images returns `409` and never overwrites the row. Invalid/tampered input returns `400`; signing or object-verification unavailability returns `503`. A definite database failure that safely removes unreferenced uploads returns actionable `409` requiring fresh preparation. If the database outcome or reference check is uncertain, cleanup is skipped and the error remains retryable with the same prepared request. There is no draft table, queue, or cleanup worker.

## B07 protected wisdom management

All routes in this section require editor bearer authorization. Content limits are 2,000 characters per quote language, 10,000 per elaboration language, 20 further-reading pairs, and 1,000 characters per populated further-reading language. Elaboration is `null` or a complete bilingual pair. Further reading preserves request order and permits either language to be null/blank, but not both. Categories are exactly `religious`, `everyday`, and `universal`; former virtue-category values are invalid.

- `GET /api/wisdom` accepts `search`, optional `authorId`, `category=all|<category>`, `sort=quoteEnglish|quoteSerbian|authorEnglish|authorSerbian|category`, `direction=asc|desc`, `page`, and `pageSize`. Quote search is a literal bilingual substring. The response is `PagedResponse<WisdomSummaryResponse>`; each item is `{ id, authorId, authorName, quote, category, contributorName, isCurrent }`.
- `GET /api/wisdom/{id}` returns `{ id, authorId, authorName, quote, elaboration, furtherReading, category, contributorName, isCurrent }`.
- `POST /api/wisdom` accepts `SaveWisdomRequest`: `{ id, authorId, quote, elaboration, furtherReading, category }`. `authorId` is a required nonempty existing Author ID. The client retains its UUIDv7 `id` for an identical retry after a lost response; reuse with different content returns `409`.
- `PUT /api/wisdom/{id}` accepts `{ authorId, quote, elaboration, furtherReading, category }`. It cannot accept or rewrite source/contributor provenance.
- `DELETE /api/wisdom/{id}` returns `200`; a current selection returns `409`, including a concurrent selection race. A non-current Recent row cascades. No author or R2 object is deleted.

`POST /api/wisdom/new-author-uploads` and `/cancel` no longer exist. Wisdom creation and update lock/validate the selected Author inside their database transaction so a missing author or concurrent deletion returns controlled `404` behavior rather than leaking a provider exception. They never insert or delete Authors or touch R2. A failed or cancelled wisdom operation therefore cannot remove an independently saved author or its images.

`POST /api/wisdom/force-today` accepts `{ wisdomId, confirmed }` and permits only an actual `universal` wisdom. A target recent in any queue with `confirmed=false` returns `409` without mutation. Confirmation inserts or bumps it in all three queues, applies displaced-current removal and capacity independently, and atomically updates all three Today rows with one instant. `isCurrent` means selected by at least one audience. Category edits that would make a current wisdom ineligible for any referencing audience return 409.

Null elements inside `furtherReading` are malformed and return `400` for both create and update.

### B08 daily-selection boundary

`IDailySelectionRepository.SelectAsync` prepares all three audience decisions under one selection lock and transaction. Each row independently preserves the literal `captured DateTime.UtcNow <= Today.Date` guard. Religious candidates are religious/universal, universal candidates are all categories, and everyday candidates are universal/everyday; only that audience's physical recent table is excluded. Any needed audience with no candidate, an exhausted queue, or capacity not below its candidate population fails the batch without writes or midnight notification.

### B10 notification-delivery boundary

`IWisdomNotificationDelivery.DeliverAsync` receives one captured UTC instant, reads the audience-to-current-selection map once, and keyset-pages active Consumers once. Each due Consumer is mapped from its stored preference (legacy absence defaults to universal); a missing matching Today row is counted and skipped. Timezone handling continues to use standard `BaseUtcOffset` year-round.

Firebase batches contain at most 500 individually localized messages. English sends `Today’s wisdom` / `A new daily wisdom is ready.`; Serbian Cyrillic sends `Данашња мудрост` / `Нова дневна мудрост је спремна.`. Android payloads use package `com.nerongerik.benevolence`, channel `wisdom`, and only `route=wisdom` data. No installation/content/contributor identifier is sent.

The returned summary distinguishes active, due, attempted, successful, unregistered, failed, and invalid-timezone counts. A successful send resets the matching installation/token counter. Only Firebase `Unregistered` clears that same matching token, marks it inactive, and resets its counter. Other per-recipient or request-level failures retain the registration and increment its counter once. All writes match both installation ID and attempted token, so rotation or opt-out wins over a late provider result. Provider cancellation is treated as unknown and applies no fabricated result. Delivery never changes `LastSeenAtUtc` and counters do not schedule retries.

The half-hourly worker reads `Today` but does not modify selection state. It skips UTC `00:00`–`00:29`; Daily owns that slot only after a successful committed three-audience batch. Daily invocation after the window skips delivery rather than catching up. Both workers are finite run-once processes; Railway owns their cron schedules.

## B11 contributions and editorial Inbox

`POST /api/submissions` is explicitly anonymous, limited to a 32 KiB body and ten requests per ten minutes per address. `CreateSubmissionRequest` requires trimmed signing name, valid email, language `0|1`, quote, and exactly one of a nonempty existing `authorId` or `proposedAuthorName`; elaboration is optional. It returns `201 SubmissionCreatedResponse`. There is no public submission read/list route and no Consumer, notification permission, or JWT prerequisite. Persistence creates the Submission and one unread Inbox row for every current editor atomically. Zero editors is valid and produces no fabricated email attempt.

Consumer registration, wisdom-preference PUT, and DELETE bodies carry the same positive persisted `mutationVersion`; DELETE uses `OptOutConsumerRequest`. The server applies only a version newer than the stored value; replaying the same version is an idempotent no-op. An unknown-installation preference PUT or DELETE creates an inactive row, so an older disconnected registration PUT cannot replace it. Apply `07-b11-consumer-mutation-version.sql` and then `09-consumer-wisdom-preference.sql` before deploying this contract to an existing database.

Authenticated Inbox routes derive the editor from the JWT `sub` claim:

- `GET /api/inbox?direction=desc&page=1&pageSize=20` returns only that editor's page, ordered by `Date` and `Id` in the requested direction.
- `GET /api/inbox/{inboxId}` returns only that editor's entry.
- `PUT /api/inbox/read` accepts `{ "inboxEntryIds": [...] }` with 1–100 exact IDs; foreign/missing IDs are ignored rather than exposed or mutated.
- `DELETE /api/inbox/{inboxId}` deletes the underlying pending Submission, cascading every editor's Inbox row.

`POST /api/wisdom/submissions/{submissionId}/accept` accepts `AcceptSubmissionRequest`: `{ wisdomId, authorId, quote, elaboration, furtherReading, category }`. `authorId` must name an existing Author; acceptance neither creates an Author nor cleans up author images. It uses the normal complete bilingual wisdom validation. Contributor name, email, language, and source UUID are derived from the stored Submission; the request cannot supply attribution. Wisdom creation and source deletion commit atomically. The stable client Wisdom UUID and unique source UUID make an identical lost-response retry resolve the existing publication without another email; conflicting reuse returns `409`. A missing/deleted author or deleted/rejected source returns `404` unless the supplied Wisdom UUID resolves its already-accepted source deterministically. A failed acceptance leaves every independently saved Author unchanged.
