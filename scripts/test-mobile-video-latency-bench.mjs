import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
const auth=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:'admin',password})});
assert.equal(auth.status,200);
const headers={Cookie:auth.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
const sessions=await fetch(root+'/api/v1/mobile/sessions',{headers}).then(r=>r.json());
const android44=sessions.data.find(x=>x.status==='READY'&&x.device_id==='emulator-5588');
assert.ok(android44);
const devices=await fetch(root+'/api/v1/mobile/devices',{headers}).then(r=>r.json());
const free=devices.data.devices.find(x=>x.id==='emulator-5580'&&x.available);
assert.ok(free,'Test Android 7 is busy');
const created=await fetch(root+'/api/v1/mobile/sessions',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({deviceId:free.id,nodeId:free.nodeId,mode:'phone'})});
assert.equal(created.status,201);
const tmp=(await created.json()).data.id;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const stats=vals=>({min:Math.min(...vals),median:[...vals].sort((a,b)=>a-b)[Math.floor(vals.length/2)],average:Math.round(vals.reduce((a,b)=>a+b,0)/vals.length),max:Math.max(...vals)});
async function measure(session,label){
 const base=root+'/api/v1/mobile/sessions/'+encodeURIComponent(session);
 const images=[];
 for(let i=0;i<5;i++){
  const t=performance.now();const r=await fetch(base+'/screenshot',{headers,signal:AbortSignal.timeout(12000)});
  const body=Buffer.from(await r.arrayBuffer());
  assert.equal(r.status,200,label+' screenshot status');
  assert.equal(body.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  images.push(Math.round(performance.now()-t));
 }
 console.log(label+'_SCREENSHOT_HTTP_MS='+JSON.stringify(images)+' STATS='+JSON.stringify(stats(images)));
 const taps=[];
 for(let i=0;i<5;i++){
  const t=performance.now();const r=await fetch(base+'/actions',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({type:'tap',x:1,y:1}),signal:AbortSignal.timeout(12000)});
  assert.equal(r.status,200,label+' tap status');
  taps.push(Math.round(performance.now()-t));
 }
 console.log(label+'_TAP_HTTP_MS='+JSON.stringify(taps)+' STATS='+JSON.stringify(stats(taps)));
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
 const frameTimes=[];let buffer=Buffer.alloc(0);
 try{
  const res=await fetch(base+'/stream',{headers,signal:controller.signal});
  assert.equal(res.status,200);
  for await(const chunk of res.body){
   buffer=Buffer.concat([buffer,Buffer.from(chunk)]);
   while(true){
    const hd=buffer.indexOf('\r\n\r\n');if(hd<0)break;
    const head=buffer.subarray(0,hd).toString('latin1');
    const length=/Content-Length:\s*(\d+)/i.exec(head);
    if(!length)throw Error(label+' invalid MJPEG header: '+head.slice(0,100));
    const n=Number(length[1]),end=hd+4+n+2;
    if(buffer.length<end)break;
    const img=buffer.subarray(hd+4,hd+4+n);
    assert.equal(img.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    frameTimes.push(Math.round(performance.now()));
    buffer=buffer.subarray(end);
    if(frameTimes.length>=6)break;
   }
   if(frameTimes.length>=6)break;
  }
 }finally{clearTimeout(timeout);controller.abort()}
 assert.ok(frameTimes.length>=4,label+' MJPEG frames missing');
 const gaps=frameTimes.slice(1).map((time,i)=>time-frameTimes[i]);
 console.log(label+'_MJPEG_FRAME_GAPS_MS='+JSON.stringify(gaps)+' STATS='+JSON.stringify(stats(gaps)));
}
try{
 await measure(android44.id,'ANDROID44');
 await measure(tmp,'ANDROID7');
 console.log('MOBILE_VIDEO_CLICK_RTT_BENCH=PASS');
}finally{
 const deleted=await fetch(root+'/api/v1/mobile/sessions/'+encodeURIComponent(tmp),{method:'DELETE',headers}).catch(()=>null);
 console.log('TEMP_ANDROID7_SESSION_RELEASE='+deleted?.status);
}
