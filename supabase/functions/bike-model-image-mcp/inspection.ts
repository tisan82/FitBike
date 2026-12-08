import { ImageMagick, initializeImageMagick, MagickFormat, MagickGeometry, MagickImage } from "npm:@imagemagick/magick-wasm@0.0.42";
const wasm = await Deno.readFile(new URL("magick.wasm", import.meta.resolve("npm:@imagemagick/magick-wasm@0.0.42")));
await initializeImageMagick(wasm);

export function probeRaster(bytes: Uint8Array) {
  const header = MagickImage.create(); let width = 0; let height = 0;
  try { header.ping(bytes); width = header.width; height = header.height; if (width < 1 || height < 1 || width > 12000 || height > 12000 || width * height > 24000000) throw Error("SOURCE_DIMENSIONS_UNSAFE"); } finally { header.dispose(); }
  return ImageMagick.read(bytes, image => {
    if (image.width !== width || image.height !== height) throw Error("SOURCE_DIMENSIONS_CHANGED");
    const alpha = (image as unknown as { hasAlpha?: boolean }).hasAlpha;
    image.resize(new MagickGeometry(390, 390));
    const preview = image.write(MagickFormat.Png, data => Uint8Array.from(data));
    if (preview.length > 1048576) throw Error("SOURCE_PREVIEW_TOO_LARGE");
    return { width, height, preview, alphaChannel: alpha === true ? "PRESENT" : alpha === false ? "NONE" : "UNOBSERVED" };
  });
}

import { measureRgba } from "./pixel-geometry.mjs";
export function validateGeneratedPng(bytes:Uint8Array) {
  // Reject wrong dimensions before full raster decoding.
  const h=MagickImage.create();
  try { h.ping(bytes);if(h.width!==556||h.height!==263)throw Error("GENERATED_DIMENSIONS_INVALID"); }finally{h.dispose();}
  return ImageMagick.read(bytes,image=>{
    if(image.width!==556||image.height!==263)throw Error("GENERATED_DIMENSIONS_INVALID");
    const rgba=image.write(MagickFormat.Rgba,data=>Uint8Array.from(data));
    return {width:image.width,height:image.height,...measureRgba(rgba,image.width,image.height)};
  });
}
