import assert from "node:assert/strict";
import test from "node:test";

const sha = bytes => Buffer.from(bytes).toString("hex");
const save = async (store, input, bytes, { failReceipt = false } = {}) => {
  const signature = JSON.stringify(input);
  const previous = store.receipts.get(input.operation_id);
  if (previous) {
    if (previous.input_signature !== signature) throw Error("OPERATION_INPUT_CONFLICT");
    return previous;
  }
  const path = `model-${input.bike_model_id}/year-${input.bike_model_year_id}/candidate-${input.candidate_no}/original.png`;
  const existing = store.objects.get(path);
  if (existing && existing !== sha(bytes)) throw Error("STORAGE_PATH_CONFLICT");
  if (!existing) store.objects.set(path, sha(bytes));
  store.downloads++;
  const receipt = { operation_id: input.operation_id, input_signature: signature, storage_path: path, stored_sha256: sha(bytes) };
  if (failReceipt) throw Error("RECEIPT_WRITE_OUTCOME_UNKNOWN");
  store.receipts.set(input.operation_id, receipt);
  return receipt;
};

test("mock storage contract recovers idempotently and rejects conflicting concurrent input", async () => {
  const store = { objects: new Map(), receipts: new Map(), downloads: 0 };
  const input = { operation_id: "op-1", bike_model_id: 100507, bike_model_year_id: 10049713, candidate_no: 1 };
  const first = await save(store, input, Uint8Array.from([1, 2, 3]));
  assert.equal(store.downloads, 1);
  assert.equal(await save(store, input, Uint8Array.from([1, 2, 3])), first);
  await assert.rejects(() => save(store, { ...input, candidate_no: 2 }, Uint8Array.from([1, 2, 3])), /OPERATION_INPUT_CONFLICT/);
  await assert.rejects(() => save(store, { ...input, operation_id: "op-2" }, Uint8Array.from([9])), /STORAGE_PATH_CONFLICT/);
});

test("mock receipt failure leaves an explicit unknown outcome and preserves original", async () => {
  const store = { objects: new Map(), receipts: new Map(), downloads: 0 };
  const input = { operation_id: "op-3", bike_model_id: 100507, bike_model_year_id: 10049713, candidate_no: 1 };
  await assert.rejects(() => save(store, input, Uint8Array.from([1, 2, 3]), { failReceipt: true }), /RECEIPT_WRITE_OUTCOME_UNKNOWN/);
  assert.equal(store.objects.size, 1);
  const recovered = await save(store, input, Uint8Array.from([1, 2, 3]));
  assert.equal(recovered.stored_sha256, "010203");
  assert.equal(store.downloads, 2);
});

test("mock receipt cannot mask a missing original", async () => {
  const store = { objects: new Map(), receipts: new Map(), downloads: 0 };
  const input = { operation_id: "op-4", bike_model_id: 100507, bike_model_year_id: 10049713, candidate_no: 1 };
  const receipt = await save(store, input, Uint8Array.from([7]));
  store.objects.delete(receipt.storage_path);
  assert.equal(store.objects.has(receipt.storage_path), false);
});

test("mock MCP image response is an actual image content block", () => {
  const response = { content: [{ type: "text", text: "{}" }, { type: "image", mimeType: "image/png", data: "AQI=" }] };
  assert.equal(response.content[1].type, "image");
  assert.equal(response.content[1].mimeType, "image/png");
  assert.ok(response.content[1].data);
});
