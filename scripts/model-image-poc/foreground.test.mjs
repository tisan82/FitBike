import test from "node:test";
import {prepareForeground} from "../../supabase/functions/bike-model-image-mcp/foreground.mjs";

const fixture=(w,h,bg=[255,255,255,255])=>{const a=new Uint8Array(w*h*4);for(let i=0;i<w*h;i++)a.set(bg,i*4);return a;};
const rect=(a,w,x,y,bw,bh,color)=>{for(let j=y;j<y+bh;j++)for(let i=x;i<x+bw;i++)a.set(color,(j*w+i)*4);};
const check=(v,msg)=>{if(!v)throw Error(msg);};
const reject=(fn,code)=>{let actual="";try{fn()}catch(e){actual=e.message;}check(actual===code,actual+" expected "+code);};
const run=()=>{
let a=fixture(100,80);rect(a,100,20,20,60,40,[30,40,50,255]);rect(a,100,35,30,15,10,[255,255,255,255]);let r=prepareForeground(a,100,80,"REMOVE_BACKGROUND");check(r.removed===5600,"mask area");check(r.rgba[(35*100+40)*4+3]===255,"white component preserved");check(a[3]===255,"original mutated");check(r.rgba[3]===0,"border retained");
a=fixture(100,80,[0,0,0,0]);rect(a,100,20,30,60,40,[30,40,50,255]);rect(a,100,2,2,10,10,[255,130,0,255]);r=prepareForeground(a,100,80,"PRESERVE_ALPHA",{x:15,y:25,width:70,height:50});check(r.excluded===100,"badge area");check(r.rgba[(40*100+40)*4+3]===255,"bike changed");reject(()=>prepareForeground(a,100,80,"PRESERVE_ALPHA",{x:25,y:25,width:60,height:50}),"FOREGROUND_REGION_TOUCHES_CONTENT");
a=fixture(100,80);a.set([0,0,0,255],0);reject(()=>prepareForeground(a,100,80,"REMOVE_BACKGROUND"),"BACKGROUND_NOT_UNIFORM");reject(()=>prepareForeground(fixture(100,80),100,80,"REMOVE_BACKGROUND"),"BACKGROUND_MASK_AREA_UNSAFE");reject(()=>prepareForeground(new Uint8Array(4),100,80,"REMOVE_BACKGROUND"),"SOURCE_DIMENSIONS_UNSAFE");
return 8;
};
test("V2 conservative masks and rejection cases",()=>run());
