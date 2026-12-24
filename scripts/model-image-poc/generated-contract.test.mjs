import assert from "node:assert/strict";
import test from "node:test";
import {targetKey,candidatePath,validateFinalMetrics,verifyImmutable,batchLimit} from "../../supabase/functions/bike-model-image-mcp/generated-contract.mjs";
const metrics={alphaChannel:"PRESENT",transparentPixelRatio:.6,fullAlphaBoundingBox:{x:100,y:10,width:356,height:235},coreBoundingBox:{x:100,y:10,width:356,height:235}};
test("generated paths are fenced by integer model/year/candidate",()=>{assert.equal(candidatePath(1,2,3),"generated/model-1/year-2/candidate-3");assert.throws(()=>targetKey("../",2));assert.throws(()=>candidatePath(1,2,100));});
test("final image validation never transforms",()=>{assert.equal(validateFinalMetrics(556,263,metrics,150000),"PASS");assert.equal(validateFinalMetrics(556,263,metrics,160001),"SIZE_WARNING");assert.throws(()=>validateFinalMetrics(1024,768,metrics,100));assert.throws(()=>validateFinalMetrics(556,263,{...metrics,transparentPixelRatio:0},100));assert.throws(()=>validateFinalMetrics(556,263,{...metrics,fullAlphaBoundingBox:{x:0,y:10,width:356,height:235}},100));});
test("immutable writes and bounded batch",()=>{assert.doesNotThrow(()=>verifyImmutable("a","a"));assert.throws(()=>verifyImmutable("a","b"));assert.equal(batchLimit(Array(20).fill({})).length,20);assert.throws(()=>batchLimit([]));assert.throws(()=>batchLimit(Array(21)));});
