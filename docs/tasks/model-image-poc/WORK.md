# Model image MCP PoC V0.1

## Scope

This PoC adds an isolated `bike-model-image-mcp` Edge Function with exactly two tools: `save_source_image` and `inspect_model_image`. It does not modify the existing content visual MCP, Producer/Reviewer flow, model data, existing Storage buckets, or customer UI.

## Security and integrity

- Requests require a confirmed Supabase user and the server-controlled `BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS` allowlist.
- The server uses only the service-role client and derives Storage paths from validated model/year/candidate IDs. Callers cannot submit a Storage path.
- Source acquisition reuses the existing SSRF-safe HTTPS downloader, validates PNG/JPEG/WebP signature, caps the original at 8 MiB, decodes pixels, computes SHA-256, and verifies Storage read-back identity.
- `operation_id` is idempotent for the exact same input and rejects conflicting reuse. Receipts are private JSON objects; no original source bytes are transformed or AI-generated.
- The migration is a draft only. It defines a private `bike-model-staging` bucket and is not applied, pushed, reset, or deployed.

## Validation

The targeted boundary test checks tool isolation, authentication/Storage fencing, model-year validation, source integrity checks, idempotency, and bucket limits. Live authenticated MCP, Storage, and ChatGPT image-block E2E remain unverified by design.
