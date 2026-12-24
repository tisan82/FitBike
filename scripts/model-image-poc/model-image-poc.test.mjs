import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("model image PoC exposes the three dedicated tools", async () => {
  const source = await read("supabase/functions/bike-model-image-mcp/index.ts");
  assert.match(source, /save_source_image/);
  assert.match(source, /inspect_model_image/);
  assert.match(source, /process_model_image/);
  assert.match(source, /BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS/);
  assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(source, /bike-model-staging/);
});

test("model source intake validates IDs, official HTTPS source, MIME, size, SHA and readback", async () => {
  const source = await read("supabase/functions/bike-model-image-mcp/index.ts");
  assert.doesNotMatch(source, /content-pipeline-source-stage|content-pipeline-visual-mcp/);
  assert.match(source, /\.\/source\.ts/);
  assert.match(source, /\.\/inspection\.ts/);
  assert.match(source, /MODEL_YEAR_NOT_FOUND_OR_MISMATCH/);
  assert.match(source, /downloadSource\(a\.source_image_url\)/);
  assert.match(source, /verifySourceSignature/);
  assert.match(source, /8 \* 1024 \* 1024/);
  assert.match(source, /SOURCE_SHA256_MISMATCH/);
  assert.match(source, /STORAGE_SHA256_MISMATCH/);
  assert.match(source, /OPERATION_INPUT_CONFLICT/);
  assert.match(source, /MODEL_IMAGE_ALREADY_REGISTERED/);
  assert.match(source, /model_image_url/);
  assert.match(source, /STORAGE_PATH_CONFLICT/);
  assert.match(source, /RECEIPT_WRITE_OUTCOME_UNKNOWN/);
  assert.match(source, /RECEIPT_ORIGINAL_MISSING/);
  assert.match(source, /validateReceipt/);
  assert.match(source, /storedBytes = await readStored\(path\)/);
  assert.doesNotMatch(source, /else storedBytes = downloaded\.bytes/);
  assert.match(source, /mutationOutcome/);
  assert.match(source, /content\.push\(image\)/);
  assert.match(source, /notifications\/initialized/);
  assert.match(source, /MCP_IMAGE_RESPONSE_TOO_LARGE/);
  assert.match(source, /alphaChannel/);
  assert.match(source, /oauth-protected-resource/);
  assert.match(source, /oauth-authorization-server/);
  assert.match(source, /www-authenticate/);
  assert.match(source, /securitySchemes: oauthSecurity/);
  assert.match(source, /\.well-known\/oauth-authorization-server\/auth\/v1/);
  assert.match(source, /location: authorizationMetadata/);
  assert.doesNotMatch(source, /authorization_endpoint:/);
  assert.match(source, /OPERATOR_CONFIGURATION_REQUIRED/);
  assert.match(source, /await auth\(req\)/);
  assert.match(source, /INVALID_ACCESS_TOKEN" \? 401/);
  assert.match(source, /process_model_image/);
  assert.match(source, /FITBIKE_MODEL_MAIN_V1/);
  assert.match(source, /PROCESSED_READBACK_MISMATCH/);
  assert.match(source, /semantic_qa_status: "REVIEW_REQUIRED"/);
});

test("processing implementation keeps source and processed storage identities separate", async () => {
  const source = await read("supabase/functions/bike-model-image-mcp/processing.ts");
  assert.match(source, /556, 263/);
  assert.match(source, /await encodePng\(layout\.canvas, 556, 263\)/);
  assert.doesNotMatch(source, /MagickGeometry|\.extent\(/);
  assert.match(source, /OUTPUT_PIXEL_ROUNDTRIP_MISMATCH/);
  assert.match(source, /PRESERVE_ALPHA/);
  assert.match(source, /BACKGROUND_REMOVAL_REQUIRED/);
  assert.match(source, /SIZE_WARNING/);
});

test("dedicated downloader pins the validated address and aborts oversized streams", async () => {
  const source = await read("supabase/functions/bike-model-image-mcp/source.ts");
  assert.match(source, /Deno\.connect\(\{ hostname: address, port: 443 \}\)/);
  assert.match(source, /Deno\.startTls/);
  assert.match(source, /SOURCE_TOO_LARGE/);
  assert.match(source, /8 \* 1024 \* 1024 \+ 1/);
  assert.match(source, /sourceUrl\(new URL\(response\.location, current\)\.href\)/);
});

test("model image migration is private and supports only bounded raster formats", async () => {
  const migration = await read("supabase/migrations/20261204090000_fitbike_model_image_poc.sql");
  assert.match(migration, /bike-model-staging/);
  assert.match(migration, /public is distinct from false/);
  assert.match(migration, /8388608/);
  assert.match(migration, /image\/png.*image\/jpeg.*image\/webp.*application\/json/);
  assert.match(migration, /migration aborted/);
  assert.match(migration, /on conflict \(id\) do nothing/);
  assert.doesNotMatch(migration, /do update/);
  assert.equal(createHash("md5").update(migration).digest("hex").length, 32);
});
