import { ImageMagick, initializeImageMagick, MagickColor, MagickFormat, MagickGeometry } from "npm:@imagemagick/magick-wasm@0.0.42";
import { computeLayout, measureRgba } from "./pixel-geometry.mjs";
const wasm = await Deno.readFile(new URL("magick.wasm", import.meta.resolve("npm:@imagemagick/magick-wasm@0.0.42")));
await initializeImageMagick(wasm);

export type ProcessingResult = {
  bytes: Uint8Array; width: number; height: number; sourceWidth: number; sourceHeight: number; alphaChannel: "PRESENT" | "NONE" | "UNOBSERVED";
  transparentPixelRatio: number; sourceBoundingBox: Record<string, number>; sourceFullAlphaBoundingBox: Record<string, number>;
  processedBoundingBox: Record<string, number>; fullAlphaBoundingBox: Record<string, number>;
  resizeScale: number; placementOffset: { x: number; y: number }; warnings: string[];
};

export function processModelImage(bytes: Uint8Array, backgroundMode: "PRESERVE_ALPHA" | "REMOVE_BACKGROUND" = "PRESERVE_ALPHA"): ProcessingResult {
  return ImageMagick.read(bytes, image => {
    const sourceWidth = image.width, sourceHeight = image.height;
    if (sourceWidth < 1 || sourceHeight < 1 || sourceWidth > 12000 || sourceHeight > 12000) throw Error("SOURCE_DIMENSIONS_UNSAFE");
    const warnings: string[] = [];
    const rgbaFormat = (MagickFormat as unknown as Record<string, unknown>).Rgba as MagickFormat | undefined;
    if (!rgbaFormat) throw Error("RGBA_PIXEL_EXTRACTION_FAILED");
    const rgba = image.write(rgbaFormat, data => Uint8Array.from(data));
    const sourceMetrics = measureRgba(rgba, sourceWidth, sourceHeight);
    if (backgroundMode === "REMOVE_BACKGROUND" && sourceMetrics.transparentPixelRatio <= 0) throw Error("BACKGROUND_REMOVAL_REQUIRED");
    const layout = computeLayout({ width: sourceWidth, height: sourceHeight }, sourceMetrics.coreBoundingBox, sourceMetrics.fullAlphaBoundingBox);
    image.backgroundColor = new MagickColor("transparent");
    image.resize(layout.resizedWidth, layout.resizedHeight);
    image.extent(new MagickGeometry(556, 263, layout.offsetX, layout.offsetY));
    const output = image.write(MagickFormat.Png, data => Uint8Array.from(data));
    const measuredOutput = ImageMagick.read(output, decoded => {
      const outRgba = decoded.write(rgbaFormat, data => Uint8Array.from(data));
      return { width: decoded.width, height: decoded.height, ...measureRgba(outRgba, decoded.width, decoded.height) };
    });
    if (measuredOutput.width !== 556 || measuredOutput.height !== 263) throw Error("OUTPUT_VALIDATION_FAILED_DIMENSIONS");
    if (measuredOutput.fullAlphaBoundingBox.x < 0 || measuredOutput.fullAlphaBoundingBox.y < 0 || measuredOutput.fullAlphaBoundingBox.x + measuredOutput.fullAlphaBoundingBox.width > 556 || measuredOutput.fullAlphaBoundingBox.y + measuredOutput.fullAlphaBoundingBox.height > 263) throw Error("OUTPUT_VALIDATION_FAILED_CLIPPING");
    if (measuredOutput.coreBoundingBox.width > 356 || measuredOutput.coreBoundingBox.height > 235) throw Error("OUTPUT_VALIDATION_FAILED_CORE_BOUNDS");
    if (output.length > 160000) warnings.push("SIZE_WARNING");
    return { bytes: output, width: measuredOutput.width, height: measuredOutput.height, sourceWidth, sourceHeight, alphaChannel: measuredOutput.alphaChannel, transparentPixelRatio: measuredOutput.transparentPixelRatio, sourceBoundingBox: sourceMetrics.coreBoundingBox, sourceFullAlphaBoundingBox: sourceMetrics.fullAlphaBoundingBox, processedBoundingBox: measuredOutput.coreBoundingBox, fullAlphaBoundingBox: measuredOutput.fullAlphaBoundingBox, resizeScale: layout.scale, placementOffset: { x: layout.offsetX, y: layout.offsetY }, warnings };
  });
}
