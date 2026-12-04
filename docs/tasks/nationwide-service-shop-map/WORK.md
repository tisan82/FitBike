# Nationwide Service Shop Map V2

## PM

- Decision or change: Build the nationwide `/shops` explorer and additive `/api/v1/service-shops` contracts without activating Production data.
- Evidence or owning file: User V2 request; `docs/01_product/SERVICE.md`; `docs/02_framework/{API,SCREEN,SEO_GEO,DATABASE}.md`.
- Files/data affected: Service-shop UI, public API/service/repository, review-only migration SQL, owning documentation.
- Acceptance status: Public eligibility is `is_active = true` and status `VERIFIED` or `DISCOVERED`; current inactive discovered rows remain unpublished.
- Risk/blocker: Nationwide Production coverage remains unavailable until separately reviewed rows are activated after SQL/PR review.
- Next action: Implement and verify with fixtures/local boundaries only.

## DESIGN

- Decision or change: Desktop uses a collapsible 360–400px independent panel plus map; mobile uses map/list modes and a three-state bottom sheet.
- Evidence or owning file: User V2 sections 5–7 and `docs/02_framework/SCREEN.md`.
- Files/data affected: `/shops` feature components and metadata/copy.
- Acceptance status: Shared state, 44px controls, safe-area/dynamic viewport, map failure and location denial fallbacks required.
- Risk/blocker: Naver SDK behavior needs browser verification with configured client ID.
- Next action: Keep map/list accessible without inferred routes, reviews, ratings, or unverified services.

## DEV

- Decision or change: Replaced full client payload with paged `/api/v1/service-shops` and `/regions`; completed Naver map reuse/resize, bounds re-search, POST nearby, hierarchical regions, desktop panel, mobile map/list and three-height sheet. Public DTO excludes ratings/reviews and only includes VERIFIED service mappings.
- Evidence or owning file: `src/services/service-shop.service.ts`; `supabase/migrations/20261201090000_nationwide_service_shop_map.sql`.
- Files/data affected: `/shops`, service-shop feature/API/service, review-only migration and framework documentation.
- Acceptance status: Target ESLint, TypeScript, boundary tests and diff check pass; migration is intentionally not applied to Production.
- Risk/blocker: The live database must review/apply the migration before the new RPC endpoints can return nationwide data. Naver map SDK rendering remains a browser/configuration validation item.
- Next action: Apply the reviewed migration in an isolated environment, then run live API and Naver-map browser checks before merge.

### Region and nearby follow-up

- Decision or change: Customer region controls stop at `시·도 → 시·군·구`; stored lower-level columns remain available internally but are not exposed until nationwide normalization is verified. Nearby POST falls back to RLS-protected public rows with server-side bounding-box and Haversine filtering when the new RPC is not installed.
- Evidence or owning file: Read-only Production check returned 19 public rows, 1 `sido_name`, 12 `sigungu_name`, 0 `subdistrict_name`, and 15 `dong_name`; inactive nationwide rows were not queried. Local migration-free API check returned 14 shops within 10km of central Seoul, all with `distanceKm`.
- Files/data affected: `ServiceShopExplorer.tsx`, `service-shop.service.ts`, service-shop boundary tests.
- Acceptance status: Target ESLint, TypeScript, 4 boundary tests, diff check, regions API, and nearby POST PASS.
- Risk/blocker: The fallback reads at most 1,000 bounding-box candidates; the reviewed RPC remains required before nationwide activation.

## QA

- Decision or change: Reviewed request validation, privacy transport, RLS/RPC permissions, public projection, responsive states and runtime fallback.
- Evidence or owning file: User V2 section 15.
- Files/data affected: Targeted API/UI tests, lint, type/build, desktop/mobile browser checks.
- Acceptance status: `git diff --check`, targeted ESLint, `tsc --noEmit`, and 2 service-shop boundary tests PASS. Local `/shops` returns HTTP 200 with nationwide heading, visit-confirmation guidance and mobile list action.
- Risk/blocker: Production build compiles and passes TypeScript but fails during unrelated `/battery-products/poweroad` prerender because its Supabase fetch fails. Native browser automation was unavailable, so 1440×900 and 390×844 pixel checks remain unverified. Migration SQL was statically reviewed but not executed by policy. Push/PR is blocked because HTTPS credentials for `tisan82` are unavailable and the active GitHub/SSH account `fitbike82` lacks write permission to `tisan82/FitBike`.
- Next action: Preview QA with Naver client ID and applied review migration; verify deployed policy names before applying the new public policy.

## V3 region category integration

- Reused: Existing nationwide map, marker/list sync, desktop panel, mobile map/list and sheet, POST nearby, bounds search, pagination, and public visibility rules.
- Added: Operational region-category popup, root/child totals, optional third-depth chips, five recent selections with deletion, and category-aware search. Nearby and bounds explicitly clear the selected category; text search retains it.
- DB status: The deployed base migration `20261202020631_fitbike_service_region_category_v1.sql` is not present locally and was not reconstructed or reapplied. Review-only `20261202090000_service_shop_category_search.sql` adds the category filter to SQL and remains unapplied.
- Safety: Category RPC failure does not fall back to unfiltered nationwide results. The new RPC is `SECURITY INVOKER`, validates active category IDs, preserves public eligibility, and revokes PUBLIC execution.
- Validation: Target ESLint, `tsc --noEmit`, five boundary tests, and `git diff --check` pass. The Production build was not repeated because the unchanged V2 build already reached compile/type generation and failed only on the unrelated `/battery-products/poweroad` Supabase prerender fetch.
- Remaining: Apply the reviewed category-search migration in an approved environment, then run Preview browser checks with the Naver client ID. Production data activation remains out of scope.

## Production RPC reconciliation (2026-12-02)

- Supersedes earlier migration/authentication/fallback blockers above. PR #101 includes the original deployed category migration; authentication and initial Preview checks succeeded at 6778e0b.
- Production applied `20261202052919_fitbike_service_shop_search_rpc_v1_v2_read_only` (MD5 ba6542c81ac4630f047c2de13b1581a8). V1 delegates to V2. The two unapplied review drafts are superseded and removed from the migration directory. No RLS or shop/service rows changed: 7,266 total, 19 public, 7,247 inactive, 23 services.
- Anon verification: 362 category counts match, V1/V2 nationwide 19, nearby 10 km 14, pagination overlap 0, invalid requests rejected. All lookup RPC errors now fail closed rather than falling back to a capped 1,000-row sample. Browser/Preview and nationwide activation remain separate gates. The exact applied migration contains historical snapshot assertions; do not rerun it against a changed data set.

## Mobile UI and lookup stabilization V1.1

- Initial state is `IDLE`: no automatic shop API request, markers, result count, or location prompt.
- Mobile uses a 240–280px map followed by controls and one document-flow result list; the Bottom Sheet, map/list switch, fixed mobile controls, and duplicate DOM IDs were removed. Desktop panel behavior remains.
- Shop lookup has explicit REGION/NEARBY/BOUNDS modes, request cancellation, latest-response protection, page reset, duplicate-ID prevention, and guarded load-more behavior. Nearby reuses an in-memory coordinate only and continues using POST.
- Region options and third-depth requests are cancellable. The region selector uses a body Portal with scroll lock, Escape/cancel/close, focus restoration, loading/error states, and recent selections inside the dialog.
- Search UI and `/shops` search-focused metadata were removed without changing the existing backend search contract, RPCs, RLS, or Production data.
- Validation: changed-file ESLint, `tsc --noEmit`, seven service-shop boundary tests, `git diff --check`, and one Production build pass. Browser access host was unavailable, so 360/390/430px visual verification remains pending Preview.

## Lookup performance and page stability V1.2

- Region categories now preload once through `scope=all`, use a shared client memory/in-flight cache, and carry a 24-hour public server-cache contract. The legacy parent RPC contract remains available. Counts are omitted until an efficient one-request aggregate is reviewed; missing counts are not rendered as zero.
- Map markers are diffed by `serviceShopId`; unchanged markers and listeners survive pagination and selection changes. The 100-marker cap, current viewport on load-more, SDK fallback, and explicit bounds search remain intact. ResizeObserver work is size-gated and animation-frame limited.
- Duplicate in-flight pagination is blocked, result IDs remain deduplicated, cards are memoized, map rendering has a recoverable boundary, and clipboard failures are handled without unhandled promises. Phone numbers render below the address only when present.
- Validation: targeted ESLint, `tsc --noEmit`, and 12 service-shop boundary tests pass. Runtime browser Performance/Memory/Network evidence remains unavailable, so the commercial mobile page-crash root cause is not claimed as confirmed.

## Map recovery and card UX V1.3

- Root cause: the map integration treated the opaque listener returned by `naver.maps.Event.addListener()` as if it exposed `remove()`. Cleanup now uses official `Event.removeListener()`, map disposal uses `destroy()`, and SDK/map readiness plus retry generations are tracked independently.
- Focus policy: delayed SDK initialization and retry replay the retained focus condition without another shop request. REGION uses first-page result `fitBounds`, NEARBY fits a radius around the customer coordinate, BOUNDS and load-more preserve the viewport, and card selection centers the selected shop. Programmatic movement and resize suppress the next idle notification.
- Card UI: removed FO distance and three large action buttons. Phone is a `tel:` link with an independent 44px copy-icon target; a 44px chevron opens the existing Naver map URL. Clipboard feedback remains.
- Region counts: no reviewed all-category aggregate RPC exists in the repository, so the V1.2 category cache remains unchanged and counts remain optional/unrendered. No SQL, migration, RPC, RLS, or Production data change was made.
- Validation: targeted ESLint, `tsc --noEmit`, and 14 service-shop boundary tests pass. A real Naver SDK browser session is still required to validate rendering, focus and recovery visually.

## Region category counts and migration reconciliation V1.4

- Production already contains `get_service_region_category_counts_v1()` as a `STABLE SECURITY INVOKER` RPC with PUBLIC revoked and anon/authenticated execution granted. This task does not apply, repair, or rerun database migrations.
- The exact Production migration sources were recovered from migration history and synchronized locally: `20261202060355_fitbike_publish_imported_service_shops_20261202.sql` (MD5 `a6e84dc2e741746370073f1aaef3d470`) and `20261203085450_fitbike_service_region_category_counts_v1.sql` (MD5 `f162eac3ff366dbe9c837a017352f1ed`).
- Region counts use a separate 10-minute API and a shared client memory/in-flight cache that starts on the first picker open. Failure hides counts without blocking category selection; zero remains visible. Nationwide is summed only from a complete active 1Depth set.
- Counts render for nationwide, root, root-total, child, and third-depth choices. Recent choices remain capped at five and omit the current selection from the rendered section.

## Service shop UX V1.5

- Added a shared `ToastProvider` through the existing app provider tree. Service-shop phone-copy success/failure uses one 2-second, `aria-live` Toast and no longer changes card height or scroll position.
- The service-shop card keeps name/address selection and Naver chevron behavior, adds MapPin/Phone visual cues, renders phone as text, removes `tel:` navigation, and keeps the copy button at a 44px target with propagation stopped.
- Synchronized the exact deployed phone-priority migration `20261204021520_fitbike_service_shop_phone_priority_v1.sql` (MD5 `9a916ec06f8e638f520279e68ad34a27`). No DB execution, repair, reset, push, or data mutation was performed.
