export function measureRgba(rgba, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || rgba.length !== width * height * 4) {
    throw new Error("RGBA_PIXEL_EXTRACTION_FAILED");
  }
  let minCoreX = width, minCoreY = height, maxCoreX = -1, maxCoreY = -1;
  let minFullX = width, minFullY = height, maxFullX = -1, maxFullY = -1;
  let transparent = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const alpha = rgba[(y * width + x) * 4 + 3];
    if (alpha === 0) transparent++;
    if (alpha >= 1) { minFullX = Math.min(minFullX, x); minFullY = Math.min(minFullY, y); maxFullX = Math.max(maxFullX, x); maxFullY = Math.max(maxFullY, y); }
    if (alpha >= 32) { minCoreX = Math.min(minCoreX, x); minCoreY = Math.min(minCoreY, y); maxCoreX = Math.max(maxCoreX, x); maxCoreY = Math.max(maxCoreY, y); }
  }
  if (maxFullX < 0) throw new Error("ALL_PIXELS_TRANSPARENT");
  if (transparent === 0) throw new Error("BACKGROUND_REMOVAL_REQUIRED");
  if (maxCoreX < 0) throw new Error("CORE_BBOX_EMPTY");
  return {
    alphaChannel: "PRESENT",
    transparentPixelRatio: transparent / (width * height),
    coreBoundingBox: { x: minCoreX, y: minCoreY, width: maxCoreX - minCoreX + 1, height: maxCoreY - minCoreY + 1 },
    fullAlphaBoundingBox: { x: minFullX, y: minFullY, width: maxFullX - minFullX + 1, height: maxFullY - minFullY + 1 },
  };
}

export function computeLayout(source, core, full) {
  const scale = Math.min(1, 356 / core.width, 235 / core.height, 544 / full.width, 251 / full.height);
  const resizedWidth = Math.max(1, Math.round(source.width * scale));
  const resizedHeight = Math.max(1, Math.round(source.height * scale));
  let x = Math.round(278 - (core.x + core.width / 2) * scale);
  let y = Math.round(247 - (core.y + core.height) * scale);
  const fullLeft = () => x + full.x * scale;
  const fullTop = () => y + full.y * scale;
  if (fullLeft() < 0) x -= Math.floor(fullLeft());
  if (fullLeft() + full.width * scale > 556) x -= Math.ceil(fullLeft() + full.width * scale - 556);
  if (fullTop() < 0) y -= Math.floor(fullTop());
  if (fullTop() + full.height * scale > 263) y -= Math.ceil(fullTop() + full.height * scale - 263);
  return { scale, resizedWidth, resizedHeight, offsetX: x, offsetY: y };
}
