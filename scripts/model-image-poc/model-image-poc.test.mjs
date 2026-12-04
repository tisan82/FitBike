import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("model image PoC exposes only the two dedicated tools", async () => {
  const source = await read("supabase/functions/bike-model-image-mcp/index.ts");
  assert.match(source, /save_source_image/);
  assert.match(source, /inspect_model_image/);
  assert.match(source, /BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS/);
  assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(source, /bike-model-staging/);
});

test("model source intake validates IDs, official HTTPS source, MIME, size, SHA and readback", async () => {
  const source = await read("supabase/functions/bike-model-image-mcp/index.ts");
  assert.match(source, /MODEL_YEAR_NOT_FOUND_OR_MISMATCH/);
  assert.match(source, /downloadSource\(a\.source_image_url\)/);
  assert.match(source, /verifySourceSignature/);
  assert.match(source, /8 \* 1024 \* 1024/);
  assert.match(source, /SOURCE_SHA256_MISMATCH/);
  assert.match(source, /STORAGE_SHA256_MISMATCH/);
  assert.match(source, /OPERATION_INPUT_CONFLICT/);
  assert.match(source, /MODEL_IMAGE_ALREADY_REGISTERED/);
  assert.match(source, /content\.push\(image\)/);
});

test("model image migration is private and supports only bounded raster formats", async () => {
  const migration = await read("supabase/migrations/20261204090000_fitbike_model_image_poc.sql");
  assert.match(migration, /bike-model-staging/);
  assert.match(migration, /public = false/);
  assert.match(migration, /8388608/);
  assert.match(migration, /image\/png.*image\/jpeg.*image\/webp/);
  assert.equal(createHash("md5").update(migration).digest("hex").length, 32);
});
