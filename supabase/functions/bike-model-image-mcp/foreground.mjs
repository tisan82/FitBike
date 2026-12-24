// Conservative, non-generative preprocessing. No removal of enclosed white regions.
export function prepareForeground(input,w,h,mode,region) {
  if (!(input instanceof Uint8Array)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>4000000||input.length!==w*h*4) throw Error("SOURCE_DIMENSIONS_UNSAFE");
  const n=w*h, rgba=new Uint8Array(input), warnings=[];
  let removed=0, excluded=0;
  if(region!==undefined){
    const {x,y,width,height}=region;
    if(![x,y,width,height].every(Number.isSafeInteger)||x<0||y<0||width<1||height<1||x+width>w||y+height>h) throw Error("INVALID_FOREGROUND_REGION");
    // The operator specifies a vehicle-containing rectangle, not an automatic logo mask.
    // Reject foreground touching its inner perimeter, preventing accidental cutting.
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)if((i===x||i===x+width-1||j===y||j===y+height-1)&&rgba[(j*w+i)*4+3]>0)throw Error("FOREGROUND_REGION_TOUCHES_CONTENT");
    for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(i<x||i>=x+width||j<y||j>=y+height){const p=(j*w+i)*4;if(rgba[p+3])excluded++;rgba.fill(0,p,p+4);}
    if(!excluded)throw Error("FOREGROUND_REGION_NO_EFFECT");
    warnings.push("OPERATOR_REGION_REVIEW_REQUIRED");
  }
  let transparent=0, opaque=0;
  for(let i=3;i<rgba.length;i+=4){if(rgba[i]===0)transparent++;if(rgba[i]===255)opaque++;}
  let method="PRESERVE_ALPHA";
  if(mode==="REMOVE_BACKGROUND"&&transparent===0){
    if(opaque!==n)throw Error("BACKGROUND_ALPHA_AMBIGUOUS");
    if(region!==undefined)throw Error("FOREGROUND_REGION_REQUIRES_ALPHA");
    const corners=[0,w-1,(h-1)*w,n-1];
    const bg=[0,1,2].map(c=>Math.round(corners.reduce((s,i)=>s+rgba[i*4+c],0)/4));
    const distance=i=>Math.max(...bg.map((v,c)=>Math.abs(rgba[i*4+c]-v)));
    if(corners.some(i=>distance(i)>8))throw Error("BACKGROUND_NOT_UNIFORM");
    let border=0,matching=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x===0||x===w-1||y===0||y===h-1){border++;if(distance(y*w+x)<=12)matching++;}
    if(matching/border<0.98)throw Error("BACKGROUND_BORDER_AMBIGUOUS");
    const seen=new Uint8Array(n), queue=new Int32Array(n);let head=0,tail=0;
    const add=i=>{if(!seen[i]&&distance(i)<=12){seen[i]=1;queue[tail++]=i;}};
    for(let x=0;x<w;x++){add(x);add((h-1)*w+x);}for(let y=0;y<h;y++){add(y*w);add(y*w+w-1);}
    while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);if(x)add(i-1);if(x+1<w)add(i+1);if(y)add(i-w);if(y+1<h)add(i+w);}
    removed=tail;if(removed/n<0.05||removed/n>0.95)throw Error("BACKGROUND_MASK_AREA_UNSAFE");
    for(let i=0;i<n;i++)if(seen[i])rgba.fill(0,i*4,i*4+4);
    method="BORDER_CONNECTED_COLOR";
    warnings.push("BACKGROUND_MASK_REVIEW_REQUIRED","ENCLOSED_BACKGROUND_NOT_REMOVED");
  }
  if(mode!=="PRESERVE_ALPHA"&&mode!=="REMOVE_BACKGROUND")throw Error("INVALID_BACKGROUND_MODE");
  // Every retained RGBA pixel must be identical to the decoded source.
  for(let i=0;i<n;i++)if(rgba[i*4+3])for(let c=0;c<4;c++)if(rgba[i*4+c]!==input[i*4+c])throw Error("FOREGROUND_PIXEL_CHANGED");
  return {rgba,method,removed,excluded,warnings};
}
