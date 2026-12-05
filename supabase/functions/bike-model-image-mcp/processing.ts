import { ImageMagick, initializeImageMagick, MagickColor, MagickFormat, MagickGeometry } from "npm:@imagemagick/magick-wasm@0.0.42";
const wasm = await Deno.readFile(new URL("magick.wasm", import.meta.resolve("npm:@imagemagick/magick-wasm@0.0.42")));
await initializeImageMagick(wasm);

export type ProcessingResult = {
  bytes: Uint8Array; width: number; height: number; alphaChannel: "PRESENT" | "NONE" | "UNOBSERVED";
  transparentPixelRatio: number | null; sourceBoundingBox: Record<string, number>;
  processedBoundingBox: Record<string, number>; fullAlphaBoundingBox: Record<string, number>;
  resizeScale: number; placementOffset: { x: number; y: number }; warnings: string[];
};

const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

export function processModelImage(bytes: Uint8Array, backgroundMode: "PRESERVE_ALPHA" | "REMOVE_BACKGROUND" = "PRESERVE_ALPHA"): ProcessingResult {
  return ImageMagick.read(bytes, image => {
    const sourceWidth = image.width, sourceHeight = image.height;
    if (sourceWidth < 1 || sourceHeight < 1 || sourceWidth > 12000 || sourceHeight > 12000) throw Error("SOURCE_DIMENSIONS_UNSAFE");
    const alpha = (image as unknown as { hasAlpha?: boolean }).hasAlpha;
    const warnings: string[] = [];
    if (backgroundMode === "REMOVE_BACKGROUND" && alpha !== true) throw Error("BACKGROUND_REMOVAL_REQUIRED");
    const alphaChannel = alpha === true ? "PRESENT" : alpha === false ? "NONE" : "UNOBSERVED";
    let transparentPixelRatio: number | null = null;
    const rgbaFormat = (MagickFormat as unknown as Record<string, unknown>).Rgba as MagickFormat | undefined;
    if (rgbaFormat) {
      const rgba = image.write(rgbaFormat, data => Uint8Array.from(data));
      if (rgba.length >= sourceWidth * sourceHeight * 4) {
        let transparent = 0;
        for (let i = 3; i < sourceWidth * sourceHeight * 4; i += 4) if (rgba[i] === 0) transparent++;
        transparentPixelRatio = transparent / (sourceWidth * sourceHeight);
      }
    } else warnings.push("ALPHA_RATIO_UNOBSERVED");
    if (transparentPixelRatio === null) warnings.push("ALPHA_RATIO_UNOBSERVED");
    const sourceBox = box(0, 0, sourceWidth, sourceHeight);
    const targetWidth = 544, targetHeight = 251;
    const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
    const resizedWidth = Math.max(1, Math.round(sourceWidth * scale));
    const resizedHeight = Math.max(1, Math.round(sourceHeight * scale));
    image.backgroundColor = new MagickColor("transparent");
    image.resize(resizedWidth, resizedHeight);
    image.extent(new MagickGeometry(556, 263, Math.floor((556 - resizedWidth) / 2), Math.floor((263 - resizedHeight) / 2)));
    const output = image.write(MagickFormat.Png, data => Uint8Array.from(data));
    if (output.length > 160000) warnings.push("SIZE_WARNING");
    const processedBox = box(Math.floor((556 - resizedWidth) / 2), Math.floor((263 - resizedHeight) / 2), resizedWidth, resizedHeight);
    return { bytes: output, width: 556, height: 263, alphaChannel, transparentPixelRatio, sourceBoundingBox: sourceBox, processedBoundingBox: processedBox, fullAlphaBoundingBox: sourceBox, resizeScale: scale, placementOffset: { x: processedBox.x, y: processedBox.y }, warnings };
  });
}
