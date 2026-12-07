import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { encodePng } from "../../supabase/functions/bike-model-image-mcp/png-encoder.mjs";
import { renderCanvas } from "../../supabase/functions/bike-model-image-mcp/pixel-geometry.mjs";

function crc32(bytes) {
  let n=0xffffffff;
  for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}
  return (n^0xffffffff)>>>0;
}
test("PNG encoder preserves every RGBA byte through zlib roundtrip", async () => {
  const input=new Uint8Array(100*100*4);
  for(let y=20;y<80;y++)for(let x=20;x<80;x++){
    const i=(y*100+x)*4;
    input.set([x,y,127,x===20?63:255],i);
  }
  const {canvas}=renderCanvas(input,100,100);
  const png=Buffer.from(await encodePng(canvas,556,263));
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  let off=8; const idat=[]; const types=[];
  while(off<png.length){
    const len=png.readUInt32BE(off), type=png.toString("ascii",off+4,off+8), data=png.subarray(off+8,off+8+len);
    assert.equal(png.readUInt32BE(off+8+len),crc32(png.subarray(off+4,off+8+len)));
    types.push(type);
    if(type==="IHDR"){assert.equal(data.readUInt32BE(0),556);assert.equal(data.readUInt32BE(4),263);assert.equal(data[8],8);assert.equal(data[9],6);}
    if(type==="IDAT")idat.push(data);
    off+=len+12;
  }
  assert.deepEqual(types,["IHDR","IDAT","IEND"]);
  const raw=inflateSync(Buffer.concat(idat)); const stride=556*4;
  assert.equal(raw.length,(stride+1)*263);
  const decoded=new Uint8Array(canvas.length);
  for(let y=0;y<263;y++){
    assert.equal(raw[y*(stride+1)],1);
    for(let x=0;x<stride;x++){
      const p=y*stride+x;
      decoded[p]=(raw[y*(stride+1)+1+x]+(x>=4?decoded[p-4]:0))&255;
    }
  }
  assert.deepEqual(decoded,canvas);
});
test("PNG encoder rejects invalid dimensions and length",async()=>{
  await assert.rejects(encodePng(new Uint8Array(4),556,263),/INVALID_PNG_RGBA/);
  await assert.rejects(encodePng(new Uint8Array(4),0,1),/INVALID_PNG_RGBA/);
});
