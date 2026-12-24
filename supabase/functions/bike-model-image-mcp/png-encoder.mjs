function pngChunk(type, data) {
  const out=new Uint8Array(data.length+12), dv=new DataView(out.buffer);
  dv.setUint32(0,data.length);
  out.set(new TextEncoder().encode(type),4); out.set(data,8);
  let crc=0xffffffff;
  for(let i=4;i<out.length-4;i++){crc^=out[i];for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  dv.setUint32(out.length-4,(crc^0xffffffff)>>>0);
  return out;
}
export async function encodePng(rgba, width, height) {
  if (!(rgba instanceof Uint8Array) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 556 || height > 263 || rgba.length !== width*height*4) throw Error("INVALID_PNG_RGBA");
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
