import { ImageMagick, initializeImageMagick, MagickFormat } from "npm:@imagemagick/magick-wasm@0.0.42";
import { renderCanvas, measureRgba } from "./pixel-geometry.mjs";
const wasm = await Deno.readFile(new URL("magick.wasm", import.meta.resolve("npm:@imagemagick/magick-wasm@0.0.42")));
await initializeImageMagick(wasm);

export type ProcessingResult = {
  bytes: Uint8Array; width: number; height: number; sourceWidth: number; sourceHeight: number; alphaChannel: "PRESENT" | "NONE" | "UNOBSERVED";
  transparentPixelRatio: number; sourceBoundingBox: Record<string, number>; sourceFullAlphaBoundingBox: Record<string, number>;
  processedBoundingBox: Record<string, number>; fullAlphaBoundingBox: Record<string, number>;
  resizeScale: number; placementOffset: { x: number; y: number }; warnings: string[];
};

export async function processModelImage(bytes: Uint8Array, backgroundMode: "PRESERVE_ALPHA" | "REMOVE_BACKGROUND" = "PRESERVE_ALPHA"): Promise<ProcessingResult> {
  const decodedSource = ImageMagick.read(bytes, image => {
    const sourceWidth = image.width, sourceHeight = image.height;
    if (sourceWidth < 1 || sourceHeight < 1 || sourceWidth > 12000 || sourceHeight > 12000) throw Error("SOURCE_DIMENSIONS_UNSAFE");
    const rgbaFormat = (MagickFormat as unknown as Record<string, unknown>).Rgba as MagickFormat | undefined;
    if (!rgbaFormat) throw Error("RGBA_PIXEL_EXTRACTION_FAILED");
    const rgba = image.write(rgbaFormat, data => Uint8Array.from(data));
    return {rgba, sourceWidth, sourceHeight};
  });
    const {rgba, sourceWidth, sourceHeight} = decodedSource;
    const warnings: string[] = [];
    const rgbaFormat = MagickFormat.Rgba;
    const sourceMetrics = measureRgba(rgba, sourceWidth, sourceHeight);
    if (backgroundMode === "REMOVE_BACKGROUND" && sourceMetrics.transparentPixelRatio <= 0) throw Error("BACKGROUND_REMOVAL_REQUIRED");
    const layout = renderCanvas(rgba, sourceWidth, sourceHeight);
    const output = await encodePng(layout.canvas, 556, 263);
    const measuredOutput = ImageMagick.read(output, decoded => {
      const outRgba = decoded.write(rgbaFormat, data => Uint8Array.from(data));
      return { width: decoded.width, height: decoded.height, ...measureRgba(outRgba, decoded.width, decoded.height) };
    });
    if (measuredOutput.width !== 556 || measuredOutput.height !== 263) throw Error("OUTPUT_VALIDATION_FAILED_DIMENSIONS");
    if (measuredOutput.fullAlphaBoundingBox.x < 0 || measuredOutput.fullAlphaBoundingBox.y < 0 || measuredOutput.fullAlphaBoundingBox.x + measuredOutput.fullAlphaBoundingBox.width > 556 || measuredOutput.fullAlphaBoundingBox.y + measuredOutput.fullAlphaBoundingBox.height > 263) throw Error("OUTPUT_VALIDATION_FAILED_CLIPPING");
    if (measuredOutput.coreBoundingBox.width > 356 || measuredOutput.coreBoundingBox.height > 235) throw Error("OUTPUT_VALIDATION_FAILED_CORE_BOUNDS");
    if (JSON.stringify(measuredOutput.fullAlphaBoundingBox) !== JSON.stringify(layout.metrics.fullAlphaBoundingBox) || JSON.stringify(measuredOutput.coreBoundingBox) !== JSON.stringify(layout.metrics.coreBoundingBox)) throw Error("OUTPUT_PIXEL_ROUNDTRIP_MISMATCH");
    if (output.length > 160000) warnings.push("SIZE_WARNING");
    return { bytes: output, width: measuredOutput.width, height: measuredOutput.height, sourceWidth, sourceHeight, alphaChannel: measuredOutput.alphaChannel, transparentPixelRatio: measuredOutput.transparentPixelRatio, sourceBoundingBox: sourceMetrics.coreBoundingBox, sourceFullAlphaBoundingBox: sourceMetrics.fullAlphaBoundingBox, processedBoundingBox: measuredOutput.coreBoundingBox, fullAlphaBoundingBox: measuredOutput.fullAlphaBoundingBox, resizeScale: layout.scale, placementOffset: { x: layout.offsetX, y: layout.offsetY }, warnings };
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out=new Uint8Array(data.length+12), dv=new DataView(out.buffer);
  dv.setUint32(0,data.length);
  out.set(new TextEncoder().encode(type),4); out.set(data,8);
  let crc=0xffffffff;
  for(let i=4;i<out.length-4;i++){crc^=out[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  dv.setUint32(out.length-4,(crc^0xffffffff)>>>0);
  return out;
}
async function encodePng(rgba: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const stride=width*4, scan=new Uint8Array((stride+1)*height);
  for(let y=0;y<height;y++){
    const row=y*(stride+1); scan[row]=1;
    for(let x=0;x<stride;x++)scan[row+1+x]=(rgba[y*stride+x]-(x>=4?rgba[y*stride+x-4]:0))&255;
  }
  const compressed=new Uint8Array(await new Response(new Blob([scan]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const header=new Uint8Array(13), dv=new DataView(header.buffer);
  dv.setUint32(0,width);dv.setUint32(4,height);header[8]=8;header[9]=6;
  const parts=[new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk("IHDR",header),pngChunk("IDAT",compressed),pngChunk("IEND",new Uint8Array(0))];
  const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let off=0;for(const p of parts){out.set(p,off);off+=p.length;}return out;
}
