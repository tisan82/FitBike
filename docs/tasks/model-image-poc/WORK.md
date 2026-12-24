# Model image MCP PoC V0.1

## Scope

This PoC adds an isolated `bike-model-image-mcp` Edge Function with exactly two tools: `save_source_image` and `inspect_model_image`. It does not modify the existing content visual MCP, Producer/Reviewer flow, model data, existing Storage buckets, or customer UI.

## Security and integrity

- Requests require a confirmed Supabase user and the server-controlled `BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS` allowlist.
- The server uses only the service-role client and derives Storage paths from validated model/year/candidate IDs. Callers cannot submit a Storage path.
- Source acquisition uses an isolated local downloader and raster inspector (no import from the existing content MCP), validates HTTPS/SSRF-safe DNS, PNG/JPEG/WebP signature, caps the original at 8 MiB, decodes pixels, computes SHA-256, and verifies Storage read-back identity.
- `operation_id` is idempotent for the exact same input and rejects conflicting reuse. Receipts are private JSON objects; no original source bytes are transformed or AI-generated.
- Active brand/model/year relationships are checked; `02_bike_model.model_image_url` must be NULL/blank, while `10_bike_model_year_image` remains an auxiliary duplicate check. Existing same-path/same-SHA objects are reused, different-SHA objects are rejected, and receipt uncertainty is reported as `UNKNOWN` rather than `NOT_ATTEMPTED`.
- MCP supports `initialize`, `notifications/initialized`, request IDs, top-level image content blocks, bounded PREVIEW/ORIGINAL payloads, and alpha-channel metadata. Configure a confirmed Supabase operator email in `BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS`, deploy the Edge Function separately, then connect the MCP endpoint with a bearer token for ChatGPT validation.
- OAuth: public resource metadata at `<FUNCTION_URL>/oauth-protected-resource` (also `/.well-known/oauth-protected-resource`); unauthenticated requests receive HTTP 401 with a `WWW-Authenticate` resource_metadata challenge. The authorization server is `<SUPABASE_URL>/auth/v1`; the compatibility authorization-discovery route redirects to the actual Supabase document at `<SUPABASE_URL>/.well-known/oauth-authorization-server/auth/v1` (no locally synthesized endpoints). Deploy this function with gateway `verify_jwt=false` to permit public metadata discovery; the function itself verifies the Supabase user token, confirmed email and dedicated `BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS` allowlist before any tool execution. Unauthorized users receive 403; missing allowlist receives 503. Existing Auth OAuth client/redirect configuration is not changed. Live OAuth/login and image E2E remain unverified.
- The approved PoC migration was applied through the Supabase connector as `20261204094124_fitbike_model_image_poc` (repository filename `20261204090000_fitbike_model_image_poc.sql`). Do not reapply it; reconcile migration history before future CLI pushes. The private bucket already exists.
- V0.5 adds `process_model_image` for the fixed `FITBIKE_MODEL_MAIN_V1`/`V1` profile. It reads only a verified source receipt, writes a separate `processed/.../processed.png` plus processing receipt, read-backs both hashes, emits 556×263 PNG output with `semantic_qa_status=REVIEW_REQUIRED`, and never updates model tables or the source object. `REMOVE_BACKGROUND` is conservative: without existing alpha it returns `BACKGROUND_REMOVAL_REQUIRED`; no AI background-removal API is used.
- V0.5 keeps OAuth metadata public and Tool execution protected by the confirmed-email and operator allowlist checks above. The migration is already applied; no migration is part of V0.5.

## Validation

The targeted boundary and mock runtime tests check tool isolation, authentication/Storage fencing, model-year validation, source integrity checks, idempotency, partial-save recovery, conflict handling, image content blocks, and bucket limits. Live authenticated MCP, Storage, deployment, and ChatGPT image-block E2E remain unverified by design.

## V0.5.2 integration review

- Fixed PROCESSED inspection to validate the processing receipt and `processed_sha256`; SOURCE and PROCESSED now use their respective stored hashes.
- Added operation/profile/source linkage checks for processing receipt reuse and source receipt read-back validation.
- Targeted Node tests, ESLint, TypeScript, and diff checks pass. Deno and Supabase Edge Runtime are not installed locally, so ImageMagick WASM execution, output PNG measurements, Storage, and live MCP E2E remain unverified. No deployment or source-image re-download was performed.

## 2026-12-23 production detail repair

- Root cause: model-year image objects and image rows existed, but the detail summary sent Supabase Storage URLs through the Next image optimizer. The production optimizer request returned HTTP 402, causing the component's `onError` fallback to show the generic "준비중" image.
- Fix: `src/features/model-detail/components/ModelSummary.tsx` now loads a valid Supabase Storage model image unoptimized, while retaining the fallback behavior for missing/failed images.
- Production data: 18 exact-size tire product mappings were added for 10 of the 14 newly applied model-years. Two official SYM battery codes were added as verified standard/product mappings: CRUiSYM 125 `YTX9-BS / 12V 8Ah` and CRUiSYM 300 `GT12A-BS / 12V 10Ah`.
- Integrity rule: no battery code was inferred for rows where only an Ah value or no official code was available; those values remain NULL.
- Validation: changed-file ESLint and `next build` passed. Production API verification must be repeated after the `main` deployment.

### V0.5.3 direct pixel placement
Remove MagickGeometry/extent from processing; area-average premultiplied RGBA, place on fixed transparent canvas, encode PNG with native deflate, validate decoded bounds. Runtime failure reproduced on V0.5.2: negative height is not allowed. Runtime verification pending deployment; no DB migration.

### V0.5.3 regression follow-up
Updated stale MagickFormat.Png source assertion, corrected serverInfo version, separated PNG encoder into a testable module and added CRC/zlib/RGBA roundtrip tests. Added full nontransparent pixel and alpha comparison after ImageMagick decode. Test execution and deployment verification pending; no schema or storage changes.


### V0.6.0 / V2 foreground preprocessing
V1 stored outputs and input signatures remain unchanged. V2 supports conservative border-connected uniform color removal, explicit operator vehicle region for transparent input (requires empty perimeter), retained pixel equality, audit counts and review warnings. No generative processing, no automatic removal of attribution/watermarks, no complex background support. Enclosed background and shadows may remain. 8 synthetic assertions executed in JS; Node/Deno full regression and actual source QA pending. No production deployment or migration.

### V0.7 generated-image intake
Adds isolated private immutable reference manifests, generated PNG fileParams intake, SHA and operation reservation, exact canvas/alpha/bounds checks, pixel readback, per-candidate immutable QA and bounded status queries. No transformation, public publishing, migration or content MCP changes. Provenance and semantic QA are operator attestations. Task enumeration is paginated and not a claim; caller must check candidate status. Same-byte reservation can be recovered only with the same candidate and input. New candidate for rework. Native handoff and deployed runtime remain unverified until tested. Exact PNG sizing may require external deterministic layout before intake; no automatic resize in this version.
