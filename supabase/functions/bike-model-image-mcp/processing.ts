import { ImageMagick, initializeImageMagick, MagickFormat } from "npm:@imagemagick/magick-wasm@0.0.42";
import { renderCanvas, measureRgba } from "./pixel-geometry.mjs";
import { encodePng } from "./png-encoder.mjs";
import { prepareForeground } from "./foreground.mjs";
const wasm = await Deno.readFile(new URL("magick.wasm", import.meta.resolve("npm:@imagemagick/magick-wasm@0.0.42")));
await initializeImageMagick(wasm);

export type ProcessingResult = {
  bytes: Uint8Array; width: number; height: number; sourceWidth: number; sourceHeight: number; alphaChannel: "PRESENT" | "NONE" | "UNOBSERVED";
  transparentPixelRatio: number; sourceBoundingBox: Record<string, number>; sourceFullAlphaBoundingBox: Record<string, number>;
  processedBoundingBox: Record<string, number>; fullAlphaBoundingBox: Record<string, number>;
  resizeScale: number; placementOffset: { x: number; y: number }; warnings: string[]; preprocessing?: { method: string; removed: number; excluded: number };
};

export async function processModelImage(bytes: Uint8Array, backgroundMode: "PRESERVE_ALPHA" | "REMOVE_BACKGROUND" = "PRESERVE_ALPHA", version: "V1" | "V2" = "V1", region?: {x:number;y:number;width:number;height:number}): Promise<ProcessingResult> {
  const decodedSource = ImageMagick.read(bytes, image => {
    const sourceWidth = image.width, sourceHeight = image.height;
    if (sourceWidth < 1 || sourceHeight < 1 || sourceWidth > 12000 || sourceHeight > 12000 || sourceWidth * sourceHeight > 4000000) throw Error("SOURCE_DIMENSIONS_UNSAFE");
    const rgbaFormat = (MagickFormat as unknown as Record<string, unknown>).Rgba as MagickFormat | undefined;
    if (!rgbaFormat) throw Error("RGBA_PIXEL_EXTRACTION_FAILED");
    const rgba = image.write(rgbaFormat, data => Uint8Array.from(data));
    return {rgba, sourceWidth, sourceHeight};
  });
    const {sourceWidth, sourceHeight} = decodedSource;
    const prep = version === "V2" ? prepareForeground(decodedSource.rgba, sourceWidth, sourceHeight, backgroundMode, region) : undefined;
    const rgba = prep?.rgba ?? decodedSource.rgba;
    const warnings: string[] = prep?.warnings ?? [];
    const rgbaFormat = MagickFormat.Rgba;
    const sourceMetrics = measureRgba(rgba, sourceWidth, sourceHeight);
    if (backgroundMode === "REMOVE_BACKGROUND" && sourceMetrics.transparentPixelRatio <= 0) throw Error("BACKGROUND_REMOVAL_REQUIRED");
    const layout = renderCanvas(rgba, sourceWidth, sourceHeight);
    const output = await encodePng(layout.canvas, 556, 263);
    const measuredOutput = ImageMagick.read(output, decoded => {
      const outRgba = decoded.write(rgbaFormat, data => Uint8Array.from(data));
      if (outRgba.length !== layout.canvas.length) throw Error("OUTPUT_PIXEL_ROUNDTRIP_MISMATCH");
      for (let i = 0; i < outRgba.length; i += 4) {
        if (outRgba[i+3] !== layout.canvas[i+3] || (outRgba[i+3] > 0 && (outRgba[i] !== layout.canvas[i] || outRgba[i+1] !== layout.canvas[i+1] || outRgba[i+2] !== layout.canvas[i+2]))) throw Error("OUTPUT_PIXEL_ROUNDTRIP_MISMATCH");
      }
      return { width: decoded.width, height: decoded.height, ...measureRgba(outRgba, decoded.width, decoded.height) };
    });
    if (measuredOutput.width !== 556 || measuredOutput.height !== 263) throw Error("OUTPUT_VALIDATION_FAILED_DIMENSIONS");
    if (measuredOutput.fullAlphaBoundingBox.x < 0 || measuredOutput.fullAlphaBoundingBox.y < 0 || measuredOutput.fullAlphaBoundingBox.x + measuredOutput.fullAlphaBoundingBox.width > 556 || measuredOutput.fullAlphaBoundingBox.y + measuredOutput.fullAlphaBoundingBox.height > 263) throw Error("OUTPUT_VALIDATION_FAILED_CLIPPING");
    if (measuredOutput.coreBoundingBox.width > 356 || measuredOutput.coreBoundingBox.height > 235) throw Error("OUTPUT_VALIDATION_FAILED_CORE_BOUNDS");
    if (JSON.stringify(measuredOutput.fullAlphaBoundingBox) !== JSON.stringify(layout.metrics.fullAlphaBoundingBox) || JSON.stringify(measuredOutput.coreBoundingBox) !== JSON.stringify(layout.metrics.coreBoundingBox)) throw Error("OUTPUT_PIXEL_ROUNDTRIP_MISMATCH");
    if (output.length > 160000) warnings.push("SIZE_WARNING");
    return { bytes: output, width: measuredOutput.width, height: measuredOutput.height, sourceWidth, sourceHeight, alphaChannel: measuredOutput.alphaChannel, transparentPixelRatio: measuredOutput.transparentPixelRatio, sourceBoundingBox: sourceMetrics.coreBoundingBox, sourceFullAlphaBoundingBox: sourceMetrics.fullAlphaBoundingBox, processedBoundingBox: measuredOutput.coreBoundingBox, fullAlphaBoundingBox: measuredOutput.fullAlphaBoundingBox, resizeScale: layout.scale, placementOffset: { x: layout.offsetX, y: layout.offsetY }, warnings, ...(prep ? { preprocessing: { method: prep.method, removed: prep.removed, excluded: prep.excluded } } : {}) };
}
