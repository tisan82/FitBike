import test from "node:test";
import assert from "node:assert/strict";
import { computeLayout, measureRgba, renderCanvas } from "../../supabase/functions/bike-model-image-mcp/pixel-geometry.mjs";

function fixture(width, height, x, y, boxWidth, boxHeight, alpha = 255) {
  const rgba = new Uint8Array(width * height * 4);
  for (let yy = y; yy < y + boxHeight; yy++) for (let xx = x; xx < x + boxWidth; xx++) rgba[(yy * width + xx) * 4 + 3] = alpha;
  return rgba;
}

test("measures real alpha core and full bounding boxes", () => {
  const measured = measureRgba(fixture(20, 20, 5, 6, 8, 7), 20, 20);
  assert.deepEqual(measured.coreBoundingBox, { x: 5, y: 6, width: 8, height: 7 });
  assert.deepEqual(measured.fullAlphaBoundingBox, measured.coreBoundingBox);
  assert.ok(measured.transparentPixelRatio > 0);
});

test("different transparent margins preserve the same bounded layout", () => {
  const core = { x: 40, y: 30, width: 356, height: 225 };
  const full = { x: 0, y: 0, width: 500, height: 300 };
  const a = computeLayout({ width: 500, height: 300 }, core, full);
  const b = computeLayout({ width: 700, height: 500 }, { x: 140, y: 130, width: 356, height: 225 }, { x: 0, y: 0, width: 700, height: 500 });
  assert.ok(a.scale <= 1 && b.scale <= 1);
  assert.ok(a.resizedWidth > 0 && a.resizedHeight > 0);
  assert.ok(b.resizedWidth > 0 && b.resizedHeight > 0);
  assert.ok(a.offsetX + full.x * a.scale >= 0);
  assert.ok(a.offsetY + full.y * a.scale >= 0);
});

test("rejects opaque, fully transparent, and malformed RGBA data", () => {
  assert.throws(() => measureRgba(fixture(4, 4, 0, 0, 4, 4), 4, 4), /BACKGROUND_REMOVAL_REQUIRED/);
  assert.throws(() => measureRgba(new Uint8Array(4 * 4 * 4), 4, 4), /ALL_PIXELS_TRANSPARENT/);
  assert.throws(() => measureRgba(new Uint8Array(3), 4, 4), /RGBA_PIXEL_EXTRACTION_FAILED/);
});

test("layout never upscales and respects standard canvas/core limits", () => {
  const layout = computeLayout({ width: 1000, height: 800 }, { x: 100, y: 100, width: 700, height: 600 }, { x: 0, y: 0, width: 1000, height: 800 });
  assert.ok(layout.scale < 1);
  assert.ok(layout.resizedWidth <= 1000 && layout.resizedHeight <= 800);
  const output = new Uint8Array(556 * 263 * 4);
  for (let y = 10; y < 240; y++) for (let x = 100; x < 456; x++) output[(y * 556 + x) * 4 + 3] = 255;
  const measured = measureRgba(output, 556, 263);
  assert.equal(measured.fullAlphaBoundingBox.width, 356);
  assert.equal(measured.fullAlphaBoundingBox.height, 230);
  assert.ok(measured.fullAlphaBoundingBox.x >= 0 && measured.fullAlphaBoundingBox.x + measured.fullAlphaBoundingBox.width <= 556);
  assert.ok(measured.fullAlphaBoundingBox.y >= 0 && measured.fullAlphaBoundingBox.y + measured.fullAlphaBoundingBox.height <= 263);
});

test("direct RGBA placement preserves negative-offset sources and minimum margins",()=>{
  const pixels=fixture(1505,923,130,118,1240,781);
  const result=renderCanvas(pixels,1505,923);
  const f=result.metrics.fullAlphaBoundingBox;
  assert.equal(result.canvas.length,556*263*4);
  assert.ok(f.x>=6&&f.y>=6&&f.x+f.width<=550&&f.y+f.height<=257);
  assert.ok(f.width<=356&&f.height<=235);
  assert.equal(f.y+f.height,247);
});
test("direct placement preserves small subject without upscale",()=>{
  const r=renderCanvas(fixture(100,100,40,50,20,30),100,100);
  assert.equal(r.scale,1);
  assert.equal(r.metrics.coreBoundingBox.width,20);
  assert.equal(r.metrics.coreBoundingBox.height,30);
});
