import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMobileApiResponse,explainMobileError} from '../apps/console-web/src/components/mobileApiResponse.ts';
test('Nginx HTML 502 becomes a readable Chinese error instead of a JSON syntax exception',async()=>{
 const response=new Response('<html><h1>502 Bad Gateway</h1></html>',{status:502,headers:{'content-type':'text/html'}});
 await assert.rejects(()=>parseMobileApiResponse(response),error=>/HTTP 502/.test(error.message)&&!/Unexpected token/.test(error.message));
});
test('HTML returned with HTTP 200 is rejected as wrong API route',async()=>{
 const response=new Response('<html>SPA</html>',{status:200,headers:{'content-type':'text/html'}});
 await assert.rejects(()=>parseMobileApiResponse(response),/非 JSON 内容/);
});
test('capacity errors describe the current host limit',async()=>{
 const body={success:false,error:{error:'EMULATOR_CAPACITY_REACHED',capacity:{runningCount:8,maxTotal:8,managedCount:2,maxManaged:6,freeGb:10,requiredGb:2,reserveGb:4}}};
 const response=new Response(JSON.stringify(body),{status:409,headers:{'content-type':'application/json'}});
 await assert.rejects(()=>parseMobileApiResponse(response),/8\/8/);
});
test('normal JSON continues to parse',async()=>{
 const response=new Response('{"success":true,"data":{"serial":"emulator-5588"}}',{status:202,headers:{'content-type':'application/json; charset=utf-8'}});
 assert.equal((await parseMobileApiResponse(response)).data.serial,'emulator-5588');
});
