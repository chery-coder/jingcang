import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile}from'node:child_process';import{promisify}from'node:util';
import path from'node:path';import{tmpdir}from'node:os';import assert from'node:assert/strict';
const exec=promisify(execFile),root='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();assert.ok(password);
const dir=await mkdtemp(path.join(tmpdir(),'jc-mjpeg-browser-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--no-sandbox','--remote-allow-origins=*',
 '--remote-debugging-port=19695','--window-size=1480,960','--user-data-dir='+path.join(dir,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));let ws;
try{
 let page;
 for(let i=0;i<65;i++){try{page=(await fetch('http://127.0.0.1:19695/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}await sleep(150);}
 assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let seq=0;const jobs=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data),fn=jobs.get(m.id);if(fn){jobs.delete(m.id);fn(m)}});
 const js=expression=>new Promise(resolve=>{const id=++seq;jobs.set(id,resolve);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}))}).then(x=>{if(x.result?.exceptionDetails)throw Error(x.result.exceptionDetails.text);return x.result?.result?.value});
 for(let i=0;i<50;i++){if(await js('Boolean(document.querySelector("#root"))'))break;await sleep(150);}
 const login=await js("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await js("location.assign('/mobile')");
 for(let i=0;i<70;i++){const hit=await js("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('会话管理'));if(!b)return false;b.click();return true})()");if(hit)break;await sleep(180);}
 for(let i=0;i<65;i++){const hit=await js("(()=>{const s=[...document.querySelectorAll('span')].find(x=>x.textContent?.trim().startsWith('emulator-5588 · Android'));const b=s?.parentElement?.querySelector('button');if(!b)return false;b.click();return true})()");if(hit)break;await sleep(180);}
 let state;
 for(let i=0;i<70;i++){
  state=JSON.parse(await js("JSON.stringify((()=>{const e=document.querySelector('img.mobile-touch-surface');return {size:e?[e.naturalWidth,e.naturalHeight]:[],status:document.querySelector('.mobile-control-toolbar .mobile-tool-btn.active')?.textContent?.trim(),errors:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent?.trim()),hasHelp:Boolean(document.getElementById('mobile-remote-keyboard-hint'))}})())"));
  if(state.size[0]===1080&&state.size[1]===1920)break;await sleep(140);
 }
 console.log('MJPEG_BROWSER_INITIAL='+JSON.stringify(state));
 assert.deepEqual(state.size,[1080,1920]);
 assert.match(state.status||'',/MJPEG/);
 await sleep(6500);
 const later=JSON.parse(await js("JSON.stringify((()=>{const e=document.querySelector('img.mobile-touch-surface');return {size:e?[e.naturalWidth,e.naturalHeight]:[],inDom:Boolean(e),errors:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent?.trim())}})())"));
 assert.deepEqual(later.size,[1080,1920]);
 assert.equal(later.inDom,true);
 console.log('MJPEG_BROWSER_AFTER_6_5_SECONDS='+JSON.stringify(later));
 console.log('ANDROID44_MJPEG_BROWSER_STABLE=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(dir,{recursive:true,force:true}).catch(()=>{});
}
