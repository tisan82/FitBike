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

 // Area averaging in premultiplied alpha, with direct placement on a fixed canvas.
export function renderCanvas(rgba, width, height) {
  const source = measureRgba(rgba, width, height);
  const full = source.fullAlphaBoundingBox, core = source.coreBoundingBox;
  const scale = Math.min(1, 355 / core.width, 234 / core.height, 543 / full.width, 250 / full.height);
  const w = Math.max(1, Math.floor(full.width * scale));
  const h = Math.max(1, Math.floor(full.height * scale));
  const sx = full.width / w, sy = full.height / h;
  const resized = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l=x*sx, r=(x+1)*sx, t=y*sy, b=(y+1)*sy;
    let a=0, red=0, green=0, blue=0;
    for (let yy=Math.floor(t); yy<Math.min(full.height,Math.ceil(b)); yy++) {
      const wy=Math.min(b,yy+1)-Math.max(t,yy);
      for (let xx=Math.floor(l); xx<Math.min(full.width,Math.ceil(r)); xx++) {
        const weight=wy*(Math.min(r,xx+1)-Math.max(l,xx));
        const p=((full.y+yy)*width+full.x+xx)*4;
        const aw=rgba[p+3]*weight;
        a+=aw; red+=rgba[p]*aw; green+=rgba[p+1]*aw; blue+=rgba[p+2]*aw;
      }
    }
    const p=(y*w+x)*4;
    resized[p+3]=Math.round(a/(sx*sy));
    if (a>0 && resized[p+3]>0) {
      resized[p]=Math.round(red/a); resized[p+1]=Math.round(green/a); resized[p+2]=Math.round(blue/a);
    }
  }
  // Measure the scaled image within a transparent padded buffer, even if the crop is opaque.
  const padded=new Uint8Array((w+2)*(h+2)*4);
  for(let y=0;y<h;y++) padded.set(resized.subarray(y*w*4,(y+1)*w*4),((y+1)*(w+2)+1)*4);
  const m=measureRgba(padded,w+2,h+2);
  const c=m.coreBoundingBox;
  const x=Math.max(6,Math.min(550-w,Math.round(278-(c.x-1+c.width/2))));
  const y=Math.max(6,Math.min(257-h,247-(c.y-1+c.height)));
  const canvas=new Uint8Array(556*263*4);
  for(let yy=0;yy<h;yy++) canvas.set(resized.subarray(yy*w*4,(yy+1)*w*4),((y+yy)*556+x)*4);
  const metrics=measureRgba(canvas,556,263);
  const f=metrics.fullAlphaBoundingBox, q=metrics.coreBoundingBox;
  if(f.x<6||f.y<6||f.x+f.width>550||f.y+f.height>257||q.width>356||q.height>235) throw Error("OUTPUT_VALIDATION_FAILED_BOUNDS");
  return {canvas,metrics,source,scale,offsetX:x,offsetY:y};
}
