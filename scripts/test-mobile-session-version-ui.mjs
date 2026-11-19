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
const login=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})});
assert.equal(login.status,200);
const headers={Cookie:login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
const inventory=await fetch(root+'/api/v1/mobile/devices',{headers}).then(r=>r.json());
const device=inventory.data?.devices?.find(d=>d.available&&d.booted&&d.state==='device'&&/^\d/.test(d.osVersion||''));
assert.ok(device,'No free Android device available for a temporary UI session');
const started=await fetch(root+'/api/v1/mobile/sessions',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({deviceId:device.id,nodeId:device.nodeId,mode:'phone'})});
assert.equal(started.status,201,'Could not get temporary isolated mobile session');
const temporaryId=(await started.json()).data?.id;
assert.ok(temporaryId);
console.log('TEMP_SESSION_DEVICE='+device.id+' ANDROID_VERSION='+device.osVersion);
const work=await mkdtemp(path.join(tmpdir(),'jc-sessions-version-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--no-sandbox','--remote-allow-origins=*',
 '--remote-debugging-port=19592','--user-data-dir='+path.join(work,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<55;i++){
  try{page=(await fetch('http://127.0.0.1:19592/json/list').then(r=>r.json())).find(t=>t.type==='page'&&t.url.includes(':28088'));if(page)break;}catch{}
  await wait(150);
 }
 assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let idx=0;const pending=new Map();
 ws.addEventListener('message',e=>{const r=JSON.parse(e.data),cb=pending.get(r.id);if(cb){pending.delete(r.id);cb(r)}});
 const js=expression=>new Promise(resolve=>{const id=++idx;pending.set(id,resolve);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}))}).then(v=>{
  if(v.result?.exceptionDetails)throw Error(v.result.exceptionDetails.text);
  return v.result?.result?.value;
 });
 for(let i=0;i<45;i++){if(await js('Boolean(document.querySelector("#root"))'))break;await wait(150)}
 const auth=await js("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(auth,200);
 await js("location.assign('/mobile')");
 let label='';
 for(let i=0;i<80;i++){
  await js("(()=>{const b=[...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes('会话管理'));if(b&&!b.getAttribute('aria-selected'))b.click()})()");
  label=await js("(()=>{const a=[...document.querySelectorAll('span')].find(x=>x.textContent?.trim().startsWith("+JSON.stringify(device.id+" · Android ")+"));return a?.textContent?.trim()||''})()");
  if(label.includes('完整云手机'))break;
  await wait(200);
 }
 console.log('SESSION_UI_LABEL='+label);
 assert.ok(label.includes('Android '+device.osVersion),'Session must show actual device Android version');
 assert.ok(label.includes('完整云手机'),'Session must show mode');
 console.log('SESSION_ANDROID_VERSION_UI=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 const removed=await fetch(root+'/api/v1/mobile/sessions/'+encodeURIComponent(temporaryId),{method:'DELETE',headers}).catch(()=>null);
 console.log('TEMP_SESSION_RELEASE_HTTP='+removed?.status);
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
