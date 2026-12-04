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
- OAuth connection metadata is exposed before authentication at `<FUNCTION_URL>/.well-known/oauth-protected-resource` and `<FUNCTION_URL>/.well-known/oauth-authorization-server`; unauthenticated tool requests return `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource"`. The advertised authorization server is `<SUPABASE_URL>/auth/v1`, with PKCE S256, authorization-code and refresh-token discovery. ChatGPT must be configured with the function URL, the Supabase OAuth client/redirect settings, and the operator's confirmed email in `BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS`; access tokens still pass server-side Supabase verification and the allowlist. Metadata is public, while both tools remain authenticated.
- The migration is a draft only. It defines a private `bike-model-staging` bucket and is not applied, pushed, reset, or deployed.

## Validation

The targeted boundary and mock runtime tests check tool isolation, authentication/Storage fencing, model-year validation, source integrity checks, idempotency, partial-save recovery, conflict handling, image content blocks, and bucket limits. Live authenticated MCP, Storage, deployment, and ChatGPT image-block E2E remain unverified by design.
