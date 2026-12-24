// Immutable generated image intake; no image transformation or public writes.
export const MAX_BATCH = 20;
export function targetKey(model,year) {
  if (![model,year].every(x=>Number.isSafeInteger(x)&&x>0)) throw Error("INVALID_MODEL_IDS");
  return "generated/model-"+model+"/year-"+year;
}
export function candidatePath(model,year,candidate) {
  if (!Number.isSafeInteger(candidate)||candidate<1||candidate>99) throw Error("INVALID_CANDIDATE");
  return targetKey(model,year)+"/candidate-"+candidate;
}
export function validateFinalMetrics(width,height,metrics,size) {
  if(width!==556||height!==263) throw Error("GENERATED_DIMENSIONS_INVALID");
  if(!Number.isSafeInteger(size)||size<1||size>8388608) throw Error("GENERATED_SIZE_INVALID");
  const f=metrics.fullAlphaBoundingBox,c=metrics.coreBoundingBox;
  if(metrics.alphaChannel!=="PRESENT"||metrics.transparentPixelRatio<=0||metrics.transparentPixelRatio>=1||!f||!c) throw Error("GENERATED_ALPHA_INVALID");
  if(f.x<6||f.y<6||f.x+f.width>550||f.y+f.height>257||c.width>356||c.height>235||c.width<1||c.height<1) throw Error("GENERATED_BOUNDS_INVALID");
  return size<=160000?"PASS":"SIZE_WARNING";
}
export function verifyImmutable(existing,expected) {
  if(existing!==expected) throw Error("GENERATED_IMMUTABLE_CONFLICT");
}
export function batchLimit(items) {
  if(!Array.isArray(items)||items.length<1||items.length>MAX_BATCH) throw Error("INVALID_BATCH_SIZE");
  return items;
}
