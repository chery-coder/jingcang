import {readFile}from'node:fs/promises';import assert from'node:assert/strict';
const root='http://127.0.0.1:28088',env=await readFile('D:/codex/jingcang/.env','utf8');
const pw=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();assert.ok(pw);
const auth=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:pw})});
assert.equal(auth.status,200);
const headers={Cookie:auth.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
const sessions=await fetch(root+'/api/v1/mobile/sessions',{headers}).then(r=>r.json());
const active=sessions.data.find(s=>s.device_id==='emulator-5588'&&s.status==='READY');
assert.ok(active,'An existing READY Android 4.4 session is required; no new session is created');
const base=root+'/api/v1/mobile/sessions/'+encodeURIComponent(active.id);
const stats=xs=>({n:xs.length,min:Math.min(...xs),mean:Math.round(xs.reduce((a,b)=>a+b,0)/xs.length),max:Math.max(...xs)});
const sizes=[],latency=[];
for(let i=0;i<6;i++){
 const t=performance.now(),response=await fetch(base+'/screenshot',{headers,signal:AbortSignal.timeout(12000)});
 assert.equal(response.status,200);
 const data=Buffer.from(await response.arrayBuffer());
 assert.equal(data.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(data.readUInt32BE(16),1080);
 assert.equal(data.readUInt32BE(20),1920);
 sizes.push(data.length);latency.push(Math.round(performance.now()-t));
}
console.log('SCREENSHOT_LATENCY_MS='+JSON.stringify(latency)+' STATS='+JSON.stringify(stats(latency)));
const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);
let chunkBuffer=Buffer.alloc(0),frames=[],bytes=0;
try{
 const res=await fetch(base+'/stream',{headers,signal:c.signal});
 console.log('STREAM_HEADERS='+JSON.stringify({status:res.status,type:res.headers.get('content-type'),accel:res.headers.get('x-accel-buffering')}));
 assert.equal(res.status,200);
 for await(const chunk of res.body){
  chunkBuffer=Buffer.concat([chunkBuffer,Buffer.from(chunk)]);
  bytes+=chunk.length;
  while(true){
   const marker=chunkBuffer.indexOf(Buffer.from('\r\n\r\n'));if(marker<0)break;
   const header=chunkBuffer.subarray(0,marker).toString('latin1'),len=/Content-Length:\s*(\d+)/i.exec(header);
   if(!len)throw Error('Invalid multipart header '+header.slice(0,90));
   const end=marker+4+Number(len[1])+2;if(chunkBuffer.length<end)break;
   const png=chunkBuffer.subarray(marker+4,marker+4+Number(len[1]));
   assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.equal(png.readUInt32BE(16),1080);
   frames.push(performance.now());
   chunkBuffer=chunkBuffer.subarray(end);
   if(frames.length>=13)break;
  }
  if(frames.length>=13)break;
 }
}catch(e){if(frames.length<5)throw e;}
finally{clearTimeout(timer);c.abort()}
assert.ok(frames.length>=8,'Too few MJPEG frames');
const gaps=frames.slice(1).map((at,i)=>Math.round(at-frames[i]));
console.log('MJPEG_FRAME_GAPS_MS='+JSON.stringify(gaps)+' STATS='+JSON.stringify(stats(gaps))+' TRANSFER_BYTES='+bytes);
console.log('ANDROID44_LIVE_VIDEO_STREAM_BENCH=PASS');
