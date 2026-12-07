import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.117.2";
import { downloadSource, sourceUrl, verifySourceSignature } from "./source.ts";
import { probeRaster } from "./inspection.ts";
import { processModelImage } from "./processing.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const bucket = "bike-model-staging";
const endpoint = `${url}/functions/v1/bike-model-image-mcp`;
const authorizationServer = `${url}/auth/v1`;
const resourceMetadata = `${endpoint}/oauth-protected-resource`;
const authorizationMetadata = `${url}/.well-known/oauth-authorization-server/auth/v1`;
const oauthSecurity = [{ type: "oauth2", scopes: ["email"] }];
const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const sha = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
const id = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
const json = (body: unknown, status = 200, extraHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...extraHeaders } });
const text = (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 4096;
const digest = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
const encode = (bytes: Uint8Array) => { let value = ""; const chunk = 0x8000; for (let i = 0; i < bytes.length; i += chunk) value += String.fromCharCode(...bytes.subarray(i, i + chunk)); return btoa(value); };
const mimeExt = (mime: string) => ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[mime];
type Args = Record<string, unknown>;
type Receipt = { operation_id: string; input_signature: string; storage_path: string; source_sha256: string; stored_sha256: string; mime_type: string; byte_size: number; width: number; height: number; decode_status: "PASS"; storage_readback_status: "PASS"; source_page_url: string; source_image_url: string; source_owner: string; model_id: number; model_year_id: number; candidate_no: number };
type ProcessingReceipt = Record<string, unknown> & { operation_id: string; input_signature: string; processed_storage_path: string; processed_sha256: string; source_sha256: string };

async function auth(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new Error("AUTHENTICATION_REQUIRED");
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new Error("INVALID_ACCESS_TOKEN");
  const allowed = (Deno.env.get("BIKE_MODEL_IMAGE_MCP_OPERATOR_EMAILS") ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!allowed.length) throw new Error("OPERATOR_CONFIGURATION_REQUIRED");
  if (!data.user.email_confirmed_at || !allowed.includes((data.user.email ?? "").toLowerCase())) throw new Error("OPERATOR_ACCESS_DENIED");
}

function validateCommon(a: Args) {
  if (!uuid(a.operation_id) || !id(a.bike_model_id) || !id(a.bike_model_year_id) || !text(a.source_page_url) || !text(a.source_image_url) || !text(a.source_owner) || !sha(a.expected_source_sha256) || !Number.isSafeInteger(a.candidate_no) || (a.candidate_no as number) < 1 || (a.candidate_no as number) > 99) throw new Error("INVALID_ARGUMENTS");
}

async function modelContext(modelId: number, yearId: number) {
  const [{ data: model, error: modelError }, { data: year, error: yearError }] = await Promise.all([
    sb.from("02_bike_model").select("bike_model_id,brand_id,is_active,model_image_url").eq("bike_model_id", modelId).maybeSingle(),
    sb.from("03_bike_model_year").select("bike_model_year_id,bike_model_id,is_active").eq("bike_model_year_id", yearId).maybeSingle(),
  ]);
  const { data: brand, error: brandError } = model ? await sb.from("01_brand").select("brand_id,is_active").eq("brand_id", model.brand_id).maybeSingle() : { data: null, error: null };
  if (modelError || yearError || brandError || !model || !year || !brand || model.is_active !== true || brand.is_active !== true || year.is_active !== true || Number(year.bike_model_id) !== modelId || Number(model.brand_id) !== Number(brand.brand_id)) throw new Error("MODEL_YEAR_NOT_FOUND_OR_MISMATCH");
  if (typeof model.model_image_url === "string" && model.model_image_url.trim()) throw new Error("MODEL_IMAGE_ALREADY_REGISTERED");
  return { model, year };
}

async function readReceipt(operationId: string) {
  const result = await sb.storage.from(bucket).download(`receipts/${operationId}.json`);
  if (result.error) {
    if (String(result.error.statusCode) === "404" || /not found|does not exist/i.test(result.error.message)) return null;
    throw new Error("RECEIPT_STORAGE_READ_FAILED");
  }
  if (!result.data) throw new Error("RECEIPT_STORAGE_READ_FAILED");
  return JSON.parse(await result.data.text()) as Receipt & { input_signature: string };
}

async function readStored(path: string) {
  const result = await sb.storage.from(bucket).download(path);
  if (result.error) {
    if (String(result.error.statusCode) === "404" || /not found|does not exist/i.test(result.error.message)) return null;
    throw new Error("STORAGE_OBJECT_READ_FAILED");
  }
  if (!result.data) throw new Error("STORAGE_OBJECT_READ_FAILED");
  return new Uint8Array(await result.data.arrayBuffer());
}

async function validateReceipt(receipt: Receipt) {
  if (!uuid(receipt.operation_id) || !text(receipt.storage_path) || !sha(receipt.source_sha256) || !sha(receipt.stored_sha256) || receipt.source_sha256 !== receipt.stored_sha256) throw new Error("RECEIPT_INVALID");
  const bytes = await readStored(receipt.storage_path);
  if (!bytes) throw new Error("RECEIPT_ORIGINAL_MISSING");
  const actual = await digest(bytes);
  if (actual !== receipt.stored_sha256 || actual !== receipt.source_sha256) throw new Error("RECEIPT_ORIGINAL_MISMATCH");
  return receipt;
}

async function saveSource(a: Args) {
  validateCommon(a);
  const operationId = a.operation_id as string;
  const normalized = { operation_id: operationId, bike_model_id: Number(a.bike_model_id), bike_model_year_id: Number(a.bike_model_year_id), source_page_url: sourceUrl(a.source_page_url).href, source_image_url: sourceUrl(a.source_image_url).href, source_owner: String(a.source_owner).trim(), expected_source_sha256: String(a.expected_source_sha256).toLowerCase(), candidate_no: Number(a.candidate_no) };
  const inputSignature = JSON.stringify(normalized);
  const previous = await readReceipt(operationId);
  if (previous) { if (previous.input_signature !== inputSignature) throw new Error("OPERATION_INPUT_CONFLICT"); return validateReceipt(previous); }
  await modelContext(a.bike_model_id as number, a.bike_model_year_id as number);
  const { data: existingImages, error: existingImageError } = await sb.from("10_bike_model_year_image").select("image_id").eq("bike_model_id", a.bike_model_id as number).eq("bike_model_year_id", a.bike_model_year_id as number).eq("is_active", true).limit(1);
  if (existingImageError) throw new Error("EXISTING_IMAGE_CHECK_FAILED");
  if (existingImages?.length) throw new Error("MODEL_IMAGE_ALREADY_REGISTERED");
  const downloaded = await downloadSource(a.source_image_url);
  const mime = downloaded.mime.split(";", 1)[0].toLowerCase();
  const ext = mimeExt(mime);
  if (!ext || downloaded.bytes.length > 8 * 1024 * 1024) throw new Error("IMAGE_TYPE_OR_SIZE_INVALID");
  verifySourceSignature(downloaded.bytes, mime);
  const sourceSha = await digest(downloaded.bytes);
  if (sourceSha !== String(a.expected_source_sha256).toLowerCase()) throw new Error("SOURCE_SHA256_MISMATCH");
  const raster = probeRaster(downloaded.bytes);
  const path = `model-${a.bike_model_id}/year-${a.bike_model_year_id}/candidate-${a.candidate_no}/original.${ext}`;
  let storedBytes = await readStored(path);
  if (storedBytes) {
    if (await digest(storedBytes) !== sourceSha) throw new Error("STORAGE_PATH_CONFLICT");
  } else {
    const upload = await sb.storage.from(bucket).upload(path, downloaded.bytes, { contentType: mime, upsert: false });
    if (upload.error) {
      storedBytes = await readStored(path);
      if (!storedBytes) throw new Error("STORAGE_UPLOAD_OUTCOME_UNKNOWN");
      if (await digest(storedBytes) !== sourceSha) throw new Error("STORAGE_PATH_CONFLICT");
    } else {
      storedBytes = await readStored(path);
      if (!storedBytes) throw new Error("STORAGE_READBACK_FAILED");
    }
  }
  const storedSha = await digest(storedBytes);
  if (storedSha !== sourceSha) throw new Error("STORAGE_SHA256_MISMATCH");
  const receipt: Receipt = { operation_id: operationId, input_signature: inputSignature, storage_path: path, source_sha256: sourceSha, stored_sha256: storedSha, mime_type: mime, byte_size: downloaded.bytes.length, width: raster.width, height: raster.height, decode_status: "PASS", storage_readback_status: "PASS", source_page_url: String(a.source_page_url), source_image_url: downloaded.finalUrl, source_owner: String(a.source_owner).trim(), model_id: a.bike_model_id as number, model_year_id: a.bike_model_year_id as number, candidate_no: a.candidate_no as number };
  const receiptUpload = await sb.storage.from(bucket).upload(`receipts/${operationId}.json`, new TextEncoder().encode(JSON.stringify(receipt)), { contentType: "application/json", upsert: false });
  if (receiptUpload.error) {
    const recovered = await readReceipt(operationId);
    if (recovered) { if (recovered.input_signature !== inputSignature) throw new Error("OPERATION_INPUT_CONFLICT"); return validateReceipt(recovered); }
    throw new Error("RECEIPT_WRITE_OUTCOME_UNKNOWN");
  }
  return receipt;
}

async function inspectImage(a: Args) {
  if (!uuid(a.operation_id) || !sha(a.expected_sha256) || !["PREVIEW", "ORIGINAL", "METADATA"].includes(String(a.view)) || ![undefined, "SOURCE", "PROCESSED"].includes(a.image_target as string | undefined)) throw new Error("INVALID_ARGUMENTS");
  const sourceReceipt = await readReceipt(a.operation_id as string);
  if (!sourceReceipt || sourceReceipt.operation_id !== a.operation_id) throw new Error("RECEIPT_OR_SHA256_MISMATCH");
  await validateReceipt(sourceReceipt);
  let receipt: Receipt & Record<string, unknown> = sourceReceipt;
  if (a.image_target === "PROCESSED") {
    if (a.profile !== "FITBIKE_MODEL_MAIN_V1" || !["V1", "V2"].includes(String(a.processing_version))) throw new Error("PROCESSING_PROFILE_REQUIRED");
    const processingPath = `model-${sourceReceipt.model_id}/year-${sourceReceipt.model_year_id}/candidate-${sourceReceipt.candidate_no}/processed/FITBIKE_MODEL_MAIN_V1/${a.processing_version}/processing-receipt.json`;
    const processingBytes = await readStored(processingPath); if (!processingBytes) throw new Error("PROCESSING_RECEIPT_NOT_FOUND");
    receipt = JSON.parse(new TextDecoder().decode(processingBytes));
    if (receipt.operation_id !== sourceReceipt.operation_id || receipt.source_sha256 !== sourceReceipt.source_sha256 || receipt.profile !== "FITBIKE_MODEL_MAIN_V1" || receipt.processing_version !== a.processing_version || receipt.processed_storage_path !== processingPath.replace(/processing-receipt\.json$/, "processed.png") || !sha(receipt.processed_sha256 as string)) throw new Error("PROCESSING_RECEIPT_INVALID");
    if (String(a.expected_sha256).toLowerCase() !== String(receipt.processed_sha256).toLowerCase()) throw new Error("RECEIPT_OR_SHA256_MISMATCH");
    const output = await readStored(String(receipt.processed_storage_path)); if (!output || await digest(output) !== receipt.processed_sha256) throw new Error("PROCESSED_READBACK_MISMATCH");
  } else if (String(a.expected_sha256).toLowerCase() !== sourceReceipt.source_sha256) throw new Error("RECEIPT_OR_SHA256_MISMATCH");
  const result = await sb.storage.from(bucket).download(a.image_target === "PROCESSED" ? String(receipt.processed_storage_path) : receipt.storage_path);
  if (result.error || !result.data) throw new Error("STORAGE_READ_FAILED");
  const bytes = new Uint8Array(await result.data.arrayBuffer());
  const expectedStoredSha = a.image_target === "PROCESSED" ? String(receipt.processed_sha256) : receipt.stored_sha256;
  if (await digest(bytes) !== expectedStoredSha) throw new Error("STORAGE_SHA256_MISMATCH");
  const raster = probeRaster(bytes);
  const metadata = { operation_id: receipt.operation_id, image_target: a.image_target === "PROCESSED" ? "PROCESSED" : "SOURCE", storage_path: a.image_target === "PROCESSED" ? receipt.processed_storage_path : receipt.storage_path, source_sha256: sourceReceipt.source_sha256, stored_sha256: a.image_target === "PROCESSED" ? receipt.processed_sha256 : receipt.stored_sha256, mime_type: receipt.mime_type, byte_size: bytes.length, width: raster.width, height: raster.height, alpha_channel: raster.alphaChannel, decode_status: "PASS" };
  if (a.view === "METADATA") return metadata;
  const image = a.view === "PREVIEW" ? raster.preview : bytes;
  if (image.length > (a.view === "PREVIEW" ? 1048576 : 4194304)) throw new Error("MCP_IMAGE_RESPONSE_TOO_LARGE");
  return { ...metadata, image: { type: "image", mimeType: a.view === "PREVIEW" ? "image/png" : String(receipt.mime_type), data: encode(image) } };
}

async function processImage(a: Args) {
  if (!uuid(a.operation_id) || !sha(a.expected_source_sha256) || a.profile !== "FITBIKE_MODEL_MAIN_V1" || !["V1", "V2"].includes(String(a.processing_version)) || (a.background_mode !== undefined && !["PRESERVE_ALPHA", "REMOVE_BACKGROUND"].includes(String(a.background_mode)))) throw new Error("INVALID_PROCESSING_ARGUMENTS");
  const sourceReceipt = await readReceipt(a.operation_id as string);
  if (!sourceReceipt || sourceReceipt.source_sha256 !== String(a.expected_source_sha256).toLowerCase()) throw new Error("SOURCE_RECEIPT_OR_SHA256_MISMATCH");
  await validateReceipt(sourceReceipt);
  await modelContext(sourceReceipt.model_id, sourceReceipt.model_year_id);
  if (sourceReceipt.operation_id !== a.operation_id) throw Error("SOURCE_RECEIPT_OR_SHA256_MISMATCH");
  const rawRegion = a.foreground_region as Record<string, unknown> | undefined;
  if (rawRegion !== undefined && (a.processing_version !== "V2" || !rawRegion || typeof rawRegion !== "object" || Object.keys(rawRegion).sort().join(",") !== "height,width,x,y" || ![rawRegion.x,rawRegion.y,rawRegion.width,rawRegion.height].every(Number.isSafeInteger))) throw Error("INVALID_FOREGROUND_REGION");
  const region = rawRegion === undefined ? undefined : {x:Number(rawRegion.x),y:Number(rawRegion.y),width:Number(rawRegion.width),height:Number(rawRegion.height)};
  const mode = (a.background_mode as "PRESERVE_ALPHA" | "REMOVE_BACKGROUND" | undefined) ?? "PRESERVE_ALPHA";
  const processedPath = `model-${sourceReceipt.model_id}/year-${sourceReceipt.model_year_id}/candidate-${sourceReceipt.candidate_no}/processed/FITBIKE_MODEL_MAIN_V1/${a.processing_version}/processed.png`;
  const inputSignature = JSON.stringify({ operation_id: sourceReceipt.operation_id, expected_source_sha256: sourceReceipt.source_sha256, profile: "FITBIKE_MODEL_MAIN_V1", processing_version: a.processing_version, background_mode: mode, ...(region ? {foreground_region:region} : {}) });
  const receiptPath = processedPath.replace(/processed\.png$/, "processing-receipt.json");
  const existing = await readStored(receiptPath);
  if (existing) { const previous = JSON.parse(new TextDecoder().decode(existing)) as ProcessingReceipt; if (previous.input_signature !== inputSignature) throw new Error("PROCESSING_INPUT_CONFLICT"); if (previous.operation_id !== sourceReceipt.operation_id || previous.source_sha256 !== sourceReceipt.source_sha256 || previous.processed_storage_path !== processedPath || previous.profile !== "FITBIKE_MODEL_MAIN_V1" || previous.processing_version !== a.processing_version || !sha(previous.processed_sha256)) throw new Error("PROCESSING_RECEIPT_INVALID"); const output = await readStored(processedPath); if (!output || await digest(output) !== previous.processed_sha256) throw new Error("PROCESSED_READBACK_MISMATCH"); return previous; }
  const sourceBytes = await readStored(sourceReceipt.storage_path); if (!sourceBytes) throw new Error("SOURCE_ORIGINAL_MISSING");
  if (await digest(sourceBytes) !== sourceReceipt.source_sha256) throw Error("SOURCE_SHA256_MISMATCH");
  const result = await processModelImage(sourceBytes, mode, a.processing_version as "V1" | "V2", region);
  const processedSha = await digest(result.bytes);
  const existingOutput = await readStored(processedPath);
  if (existingOutput && await digest(existingOutput) !== processedSha) throw new Error("PROCESSED_PATH_CONFLICT");
  if (!existingOutput) { const upload = await sb.storage.from(bucket).upload(processedPath, result.bytes, { contentType: "image/png", upsert: false }); if (upload.error) throw new Error("PROCESSED_UPLOAD_OUTCOME_UNKNOWN"); }
  const readback = await readStored(processedPath); if (!readback || await digest(readback) !== processedSha) throw new Error("PROCESSED_READBACK_MISMATCH");
  const receipt: ProcessingReceipt = { operation_id: sourceReceipt.operation_id, bike_model_id: sourceReceipt.model_id, bike_model_year_id: sourceReceipt.model_year_id, candidate_no: sourceReceipt.candidate_no, processing_version: a.processing_version, profile: "FITBIKE_MODEL_MAIN_V1", background_mode: mode, ...(region ? {foreground_region:region} : {}), ...(result.preprocessing ? {preprocessing:result.preprocessing} : {}), input_signature: inputSignature, source_storage_path: sourceReceipt.storage_path, source_sha256: sourceReceipt.source_sha256, processed_storage_path: processedPath, processed_sha256: processedSha, source_width: result.sourceWidth, source_height: result.sourceHeight, processed_width: result.width, processed_height: result.height, processed_byte_size: readback.length, mime_type: "image/png", alpha_channel: result.alphaChannel, transparent_pixel_ratio: result.transparentPixelRatio, source_bounding_box: result.sourceBoundingBox, source_full_alpha_bounding_box: result.sourceFullAlphaBoundingBox, processed_bounding_box: result.processedBoundingBox, full_alpha_bounding_box: result.fullAlphaBoundingBox, resize_scale: result.resizeScale, placement_offset: result.placementOffset, decode_status: "PASS", storage_readback_status: "PASS", receipt_readback_status: "PASS", size_status: result.bytes.length <= 160000 ? "PASS" : "SIZE_WARNING", technical_qa_status: "PASS", semantic_qa_status: "REVIEW_REQUIRED", warnings: result.warnings, processed_at: new Date().toISOString() };
  const receiptBytes = new TextEncoder().encode(JSON.stringify(receipt)); const receiptUpload = await sb.storage.from(bucket).upload(receiptPath, receiptBytes, { contentType: "application/json", upsert: false }); if (receiptUpload.error) throw new Error("PROCESSING_RECEIPT_WRITE_OUTCOME_UNKNOWN");
  const receiptReadback = await readStored(receiptPath); if (!receiptReadback) throw new Error("PROCESSING_RECEIPT_READBACK_MISMATCH");
  const receiptCheck = JSON.parse(new TextDecoder().decode(receiptReadback)) as ProcessingReceipt; if (receiptCheck.input_signature !== inputSignature || receiptCheck.processed_sha256 !== processedSha) throw new Error("PROCESSING_RECEIPT_READBACK_MISMATCH");
  return receipt;
}

Deno.serve(async (req) => {
  let activeRequestId: string | number | null = null;
  try {
    const requestUrl = new URL(req.url);
    if (req.method === "GET" && (requestUrl.pathname.endsWith("/.well-known/oauth-protected-resource") || requestUrl.pathname.endsWith("/oauth-protected-resource"))) {
      return json({ resource: endpoint, authorization_servers: [authorizationServer], bearer_methods_supported: ["header"], scopes_supported: ["email"] });
    }
    if (req.method === "GET" && requestUrl.pathname.endsWith("/.well-known/oauth-authorization-server")) {
      // Supabase Auth is the authorization server; do not synthesize its discovery document.
      return new Response(null, { status: 302, headers: { location: authorizationMetadata, "cache-control": "no-store" } });
    }
    await auth(req);
    if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    const body = await req.json() as { jsonrpc?: string; id?: string | number; method?: string; params?: { name?: string; arguments?: Args } };
    activeRequestId = body.id ?? null;
    if (body.jsonrpc !== "2.0") return json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC" } }, 400);
    if (body.method === "initialize") return json({ jsonrpc: "2.0", id: body.id ?? null, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "FitBike_Model_Image", version: "0.6.0" } } });
    if (body.method === "notifications/initialized") return new Response(null, { status: 204 });
    if (body.method === "tools/list") return json({ jsonrpc: "2.0", id: body.id ?? null, result: { tools: [{ name: "save_source_image", description: "Download, verify and preserve one authorized model source image in private staging storage.", securitySchemes: oauthSecurity, _meta: { securitySchemes: oauthSecurity }, inputSchema: { type: "object", properties: { operation_id: { type: "string" }, bike_model_id: { type: "integer" }, bike_model_year_id: { type: "integer" }, source_page_url: { type: "string", format: "uri" }, source_image_url: { type: "string", format: "uri" }, source_owner: { type: "string" }, expected_source_sha256: { type: "string", pattern: "^[a-f0-9]{64}$" }, candidate_no: { type: "integer", minimum: 1, maximum: 99 } }, required: ["operation_id", "bike_model_id", "bike_model_year_id", "source_page_url", "source_image_url", "source_owner", "expected_source_sha256", "candidate_no"], additionalProperties: false } }, { name: "inspect_model_image", description: "Read back one saved model image and return metadata or an actual image content block.", securitySchemes: oauthSecurity, _meta: { securitySchemes: oauthSecurity }, inputSchema: { type: "object", properties: { operation_id: { type: "string" }, expected_sha256: { type: "string", pattern: "^[a-f0-9]{64}$" }, view: { type: "string", enum: ["PREVIEW", "ORIGINAL", "METADATA"] }, image_target: { type: "string", enum: ["SOURCE", "PROCESSED"] }, profile: { type: "string", enum: ["FITBIKE_MODEL_MAIN_V1"] }, processing_version: { type: "string", enum: ["V1", "V2"] } }, required: ["operation_id", "expected_sha256", "view"], additionalProperties: false } }, { name: "process_model_image", description: "Process one verified model source into the FITBIKE_MODEL_MAIN_V1 PNG profile and return a processing receipt.", securitySchemes: oauthSecurity, _meta: { securitySchemes: oauthSecurity }, inputSchema: { type: "object", properties: { operation_id: { type: "string" }, expected_source_sha256: { type: "string", pattern: "^[a-f0-9]{64}$" }, profile: { type: "string", const: "FITBIKE_MODEL_MAIN_V1" }, processing_version: { type: "string", enum: ["V1", "V2"] }, foreground_region: { type: "object", properties: { x: {type:"integer",minimum:0}, y:{type:"integer",minimum:0}, width:{type:"integer",minimum:1}, height:{type:"integer",minimum:1} }, required:["x","y","width","height"], additionalProperties:false }, background_mode: { type: "string", enum: ["PRESERVE_ALPHA", "REMOVE_BACKGROUND"] } }, required: ["operation_id", "expected_source_sha256", "profile", "processing_version"], additionalProperties: false } }] } });
    if (body.method !== "tools/call") return json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32601, message: "Method not found" } }, 404);
    const name = body.params?.name, args = body.params?.arguments ?? {};
    const result = name === "save_source_image" ? await saveSource(args) : name === "inspect_model_image" ? await inspectImage(args) : name === "process_model_image" ? await processImage(args) : (() => { throw new Error("UNKNOWN_TOOL"); })();
    const payload = result as Record<string, unknown>;
    const image = payload.image as { type: "image"; mimeType: string; data: string } | undefined;
    const metadata = { ...payload };
    delete metadata.image;
    const content: Array<{ type: string; text?: string; mimeType?: string; data?: string }> = [{ type: "text", text: JSON.stringify(metadata) }];
    if (image) content.push(image);
    return json({ jsonrpc: "2.0", id: body.id ?? null, result: { content } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "MCP_OPERATION_FAILED";
    const status = message === "AUTHENTICATION_REQUIRED" || message === "INVALID_ACCESS_TOKEN" ? 401 : message === "OPERATOR_ACCESS_DENIED" ? 403 : message === "OPERATOR_CONFIGURATION_REQUIRED" ? 503 : 200;
    const mutationOutcome = /OUTCOME_UNKNOWN|PATH_CONFLICT|SHA256_MISMATCH|READ_FAILED|UPLOAD_FAILED/.test(message) ? "UNKNOWN" : "NOT_ATTEMPTED";
    const headers = status === 401 ? { "www-authenticate": `Bearer resource_metadata="${resourceMetadata}"` } : undefined;
    if (status !== 200) return json({ error: message }, status, headers);
    return json({ jsonrpc: "2.0", id: activeRequestId, result: { isError: true, content: [{ type: "text", text: JSON.stringify({ code: message, mutationOutcome }) }] } }, status, headers);
  }
});
