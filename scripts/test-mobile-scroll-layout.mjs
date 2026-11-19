import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const exec=promisify(execFile);
const root='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const dir=await mkdtemp(path.join(tmpdir(),'jc-scroll-e2e-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--no-sandbox','--remote-allow-origins=*',
 '--remote-debugging-port=19472','--window-size=1400,1000','--user-data-dir='+path.join(dir,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let target;
 for(let i=0;i<50;i++){
  try{const pages=await fetch('http://127.0.0.1:19472/json/list').then(r=>r.json());target=pages.find(p=>p.type==='page'&&p.url.includes(':28088'));if(target)break}catch{}
  await sleep(160);
 }
 assert.ok(target,'Chrome debug page not ready');
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 const pending=new Map();let counter=0;
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(event.data),resolve=pending.get(msg.id);
  if(resolve){pending.delete(msg.id);resolve(msg);}
 });
 const cdp=(method,params={})=>new Promise(resolve=>{
  const id=++counter;pending.set(id,resolve);ws.send(JSON.stringify({id,method,params}));
 });
 const js=async(expression)=>{
  const reply=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(reply.result?.exceptionDetails)throw Error(reply.result.exceptionDetails.text);
  return reply.result?.result?.value;
 };
 let ready=false;
 for(let i=0;i<45;i++){
  ready=await js("Boolean(document.querySelector('#root'))");
  if(ready)break;await sleep(150);
 }
 assert.ok(ready);
 const auth=await js("(async()=>{const response=await fetch('/api/v1/auth/login',{credentials:'include',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return response.status})()");
 assert.equal(auth,200);
 await js("location.assign('/mobile')");
 let selected=false;
 for(let i=0;i<60;i++){
  const ok=await js("(()=>{const b=[...document.querySelectorAll('.mobile-tab')].find(b=>b.textContent?.includes('会话管理'));if(!b)return false;b.click();return true})()");
  if(ok){selected=true;break}
  await sleep(200);
 }
 assert.ok(selected,'Sessions tab missing');
 let connected=false;
 for(let i=0;i<45;i++){
  const ok=await js("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent?.includes('连接画面'));if(!b)return false;b.click();return true})()");
  if(ok){connected=true;break}
  await sleep(200);
 }
 assert.ok(connected,'No usable READY session');
 let stage;
 for(let i=0;i<55;i++){
  const raw=await js("JSON.stringify((()=>{const stage=document.querySelector('.mobile-video-stage'),canvas=document.querySelector('.mobile-touch-surface');const bar=document.querySelector('.mobile-device-command-panel'),app=document.querySelector('.mobile-app-panel');if(!stage||!canvas||!bar||!app)return null;return {canvasWidth:canvas.width||canvas.naturalWidth,canvasHeight:canvas.height||canvas.naturalHeight,stageBottom:stage.getBoundingClientRect().bottom,barTop:bar.getBoundingClientRect().top,appTop:app.getBoundingClientRect().top,domOrder:stage.compareDocumentPosition(bar),controlsBeforeApps:Boolean(bar.compareDocumentPosition(app)&Node.DOCUMENT_POSITION_FOLLOWING)}})())");
  stage=JSON.parse(raw);
  if(stage?.canvasWidth>200&&stage?.canvasHeight>200)break;
  await sleep(250);
 }
 assert.ok(stage?.canvasWidth>200,'Android image did not render');
 assert.equal(stage.controlsBeforeApps,true,'Controls remain below app management');
 assert.ok(stage.barTop>=stage.stageBottom,'Controls overlap phone stage');
 assert.ok(stage.appTop>stage.barTop,'App section is not below controls');
 assert.ok(stage.barTop-stage.stageBottom<45,'Command toolbar should sit directly below phone');
 console.log('BUTTON_LAYOUT=PASS DISTANCE_PX='+Math.round(stage.barTop-stage.stageBottom));
 await js("(()=>{const canvas=document.querySelector('.mobile-touch-surface');canvas.scrollIntoView({block:'center',behavior:'instant'});window.__scrollTest={active:0,max:0,calls:[],wheelEvents:[]};window.addEventListener('wheel',e=>{const t=window.__scrollTest;t.wheelEvents.push({target:e.target?.tagName,inSurface:Boolean(e.target?.closest?.('.mobile-touch-surface')),scrollY:window.scrollY})},{capture:true,passive:true});const original=window.fetch.bind(window);window.fetch=async(url,options)=>{const name=typeof url==='string'?url:url?.url||'';if(name.endsWith('/actions')&&options?.body){let command;try{command=JSON.parse(options.body)}catch{};if(command?.type==='swipe'){const t=window.__scrollTest;t.active++;t.max=Math.max(t.max,t.active);t.calls.push(command);await new Promise(r=>setTimeout(r,175));t.active--;return new Response(JSON.stringify({success:true}),{status:200,headers:{'Content-Type':'application/json'}})}}return original(url,options)};return true})()");
 await sleep(850);
 const pos=JSON.parse(await js("JSON.stringify((()=>{const r=document.querySelector('.mobile-touch-surface').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2,scrollY:window.scrollY,width:r.width,height:r.height}})())"));
 assert.ok(pos.y>0&&pos.y<1000,'Canvas pointer outside browser viewport');
 await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:pos.x,y:pos.y});
 for(let i=0;i<24;i++){
  await cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x:pos.x,y:pos.y,deltaX:0,deltaY:110});
  await sleep(28);
 }
 await sleep(1400);
 const result=JSON.parse(await js("JSON.stringify({active:window.__scrollTest.active,max:window.__scrollTest.max,calls:window.__scrollTest.calls,scrollY:window.scrollY})"));
 console.log('VERTICAL_SCROLL_REQUESTS='+result.calls.length+' MAX_CONCURRENT='+result.max+' DELTA_OUTER='+Math.round(result.scrollY-pos.scrollY));
 console.log('EVENT_DIAGNOSTICS='+await js('JSON.stringify({events:window.__scrollTest.wheelEvents,scrollY:window.scrollY,canvasRect:(()=>{const r=document.querySelector(".mobile-touch-surface").getBoundingClientRect();return {top:r.top,bottom:r.bottom}})()})'));
 assert.ok(result.calls.length>=2,'Wheel action never reached phone');
 assert.ok(result.calls.length<24,'Wheel queue failed to coalesce backlog');
 assert.equal(result.max,1,'Overlapping Android gestures detected');
 assert.ok(result.calls.every(c=>c.y1>c.y2),'Downward wheel created an upward swipe');
 assert.ok(Math.abs(result.scrollY-pos.scrollY)<5,'Parent document scrolled while pointer hovered on phone');
 console.log('CONTINUOUS_WHEEL_NO_OVERLAP=PASS');
 await cdp('Input.dispatchMouseEvent',{type:'mouseWheel',x:pos.x,y:pos.y,deltaX:0,deltaY:120,modifiers:8});
 await sleep(350);
 const horizontal=JSON.parse(await js("JSON.stringify(window.__scrollTest.calls.at(-1))"));
 assert.ok(horizontal.x1>horizontal.x2&&horizontal.y1===horizontal.y2,'Shift wheel should swipe horizontally');
 console.log('SHIFT_HORIZONTAL_WHEEL=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(dir,{force:true,recursive:true}).catch(()=>{});
}
