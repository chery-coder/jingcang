import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const exec=promisify(execFile),root='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();assert.ok(password);
const login=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})});
assert.equal(login.status,200);
const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
const headers={Cookie:cookie};
const sessionList=await fetch(root+'/api/v1/mobile/sessions',{headers}).then(r=>r.json());
const legacy=sessionList.data?.find(s=>s.status==='READY'&&s.device_id==='emulator-5588');
assert.ok(legacy,'Expected existing Android 4.4 lease; will not replace it');
let modernSession=null;
const catalog=await fetch(root+'/api/v1/mobile/devices',{headers}).then(r=>r.json());
const free=catalog.data?.devices?.find(d=>d.id==='emulator-5580'&&d.available);
if(!free)throw Error('Android 7 device is not available; refuse to use a leased device');
const created=await fetch(root+'/api/v1/mobile/sessions',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({deviceId:free.id,nodeId:free.nodeId,mode:'phone'})});
assert.equal(created.status,201);
modernSession=(await created.json()).data.id;
const work=await mkdtemp(path.join(tmpdir(),'jc-visual-latency-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--disable-extensions','--no-sandbox','--remote-allow-origins=*','--remote-debugging-port=19665','--window-size=1400,1000','--user-data-dir='+path.join(work,'profile'),root+'/mobile'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<55;i++){
  try{page=(await fetch('http://127.0.0.1:19665/json/list').then(r=>r.json())).find(p=>p.type==='page'&&p.url.includes(':28088'));if(page)break}catch{}
  await sleep(170);
 }
 assert.ok(page,'Chrome unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let seq=0;const jobs=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data),resolve=jobs.get(m.id);if(resolve){jobs.delete(m.id);resolve(m)}});
 const cdp=(method,params={})=>new Promise(resolve=>{const id=++seq;jobs.set(id,resolve);ws.send(JSON.stringify({id,method,params}))});
 const js=async expr=>{const msg=await cdp('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});if(msg.result?.exceptionDetails)throw Error(msg.result.exceptionDetails.text);return msg.result?.result?.value};
 for(let i=0;i<45;i++){if(await js('Boolean(document.querySelector("#root"))'))break;await sleep(150)}
 assert.equal(await js("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()"),200);
 await js("location.assign('/mobile')");
 for(let i=0;i<50;i++){if(await js("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('会话管理'));if(!b)return false;b.click();return true})()"))break;await sleep(180)}
 async function choose(serial){
  for(let i=0;i<55;i++){
   const found=await js("(()=>{const s=[...document.querySelectorAll('span')].find(x=>x.textContent?.trim().startsWith("+JSON.stringify(serial+" · Android")+"));const b=s?.parentElement?.querySelector('button');if(!b)return false;b.click();return true})()");
   if(found)return;
   await sleep(200);
  }
  throw Error('Session row missing '+serial);
 }
 async function readySurface(expectedMode){
  for(let i=0;i<75;i++){
   const details=JSON.parse(await js("JSON.stringify((()=>{const img=document.querySelector('img.mobile-touch-surface'),c=document.querySelector('canvas.mobile-touch-surface');return{mode:document.querySelector('.mobile-control-toolbar .mobile-tool-btn.active')?.textContent?.trim()||'',img:img?{width:img.naturalWidth,height:img.naturalHeight,complete:img.complete}:null,canvas:c?{width:c.width,height:c.height}:null,disabledH264:[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('H.264 视频'))?.disabled||false,notice:document.querySelector('.mobile-h264-reconnect')?.textContent||null}})())"));
   if(details.mode.includes(expectedMode)&&((expectedMode==='MJPEG'&&details.img?.width>100)||(expectedMode==='H.264'&&details.canvas?.width>300&&details.canvas?.height>200)))return details;
   await sleep(210);
  }
  throw Error('Expected '+expectedMode+' video did not display');
 }
 async function testClick(mode){
  await js("(()=>{window.__tapTest=[];const orig=window.fetch.bind(window);if(!window.__oldFetch){window.__oldFetch=orig}window.fetch=(u,options)=>{const path=typeof u==='string'?u:u?.url||'';if(path.endsWith('/actions')){const cmd=JSON.parse(options?.body||'{}');if(cmd.type==='tap'){window.__tapTest.push({at:performance.now(),x:cmd.x,y:cmd.y});return Promise.resolve(new Response(JSON.stringify({success:true}),{status:200,headers:{'content-type':'application/json'}}))}}return window.__oldFetch(u,options)}})()");
  await js("(()=>{document.querySelector('.mobile-touch-surface').scrollIntoView({block:'center',behavior:'instant'})})()");
  await sleep(620);
  const point=JSON.parse(await js("JSON.stringify((()=>{const r=document.querySelector('.mobile-touch-surface').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})())"));
  assert.ok(point.y>0&&point.y<1000,'Surface not visible');
  const tap=async()=>{
   await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y});
   await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y});
   await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y});
  };
  await tap();
  await sleep(65);
  assert.equal(await js('window.__tapTest.length'),1,'Single tap must dispatch immediately');
  await tap();
  await sleep(75);
  assert.equal(await js('window.__tapTest.length'),1,'Double-click should produce exactly one tap');
  await sleep(240);
  await tap();
  await sleep(65);
  assert.equal(await js('window.__tapTest.length'),2,'Later single click must still fire');
  console.log(mode+'_IMMEDIATE_TAP_AND_DOUBLECLICK=PASS');
 }
 await choose('emulator-5588');
 const old=await readySurface('MJPEG');
 console.log('ANDROID44_MJPEG_VISIBLE='+JSON.stringify(old));
 assert.equal(old.disabledH264,true,'Android 4.4 must not advertise unsupported H.264');
 await testClick('MJPEG');
 await choose('emulator-5580');
 const modern=await readySurface('H.264');
 console.log('ANDROID7_H264_VISIBLE='+JSON.stringify(modern));
 await testClick('H264');
 console.log('BOTH_MODES_TOUCH_INPUT=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 if(modernSession){
  const response=await fetch(root+'/api/v1/mobile/sessions/'+encodeURIComponent(modernSession),{method:'DELETE',headers}).catch(()=>null);
  console.log('TEMP_SESSION_RELEASE_HTTP='+response?.status);
 }
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}