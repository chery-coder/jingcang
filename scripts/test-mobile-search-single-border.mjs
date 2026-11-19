import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const exec=promisify(execFile);
const base='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const dir=await mkdtemp(path.join(tmpdir(),'jc-border-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--disable-extensions','--no-sandbox','--remote-allow-origins=*','--remote-debugging-port=19581','--user-data-dir='+path.join(dir,'profile'),base+'/mobile'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let tab;
 for(let i=0;i<60;i++){
  try{tab=(await fetch('http://127.0.0.1:19581/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(tab)break}catch{}
  await sleep(150);
 }
 assert.ok(tab,'browser tab missing');
 ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let sequence=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}});
 const evaluate=expression=>new Promise(resolve=>{
  const id=++sequence;pending.set(id,resolve);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
 }).then(r=>{if(r.result?.exceptionDetails)throw Error(r.result.exceptionDetails.text);return r.result?.result?.value});
 for(let i=0;i<60;i++){if(await evaluate('Boolean(document.querySelector("#root"))'))break;await sleep(150)}
 const login=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await evaluate("location.assign('/mobile')");
 for(let i=0;i<50;i++){
  const clicked=await evaluate("(()=>{const b=[...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes('节点与真机'));if(!b)return false;b.click();return true})()");
  if(clicked)break;await sleep(220);
 }
 let state=null;
 for(let i=0;i<40;i++){
  state=await evaluate("(()=>{const wrapper=document.querySelector('.mobile-directory-search');const input=wrapper?.querySelector('input');if(!input)return null;const a=getComputedStyle(wrapper),b=getComputedStyle(input);return {outer:a.borderTopWidth,inner:b.borderTopWidth,innerBottom:b.borderBottomWidth,innerShadow:b.boxShadow,focusOuter:wrapper.matches(':focus-within'),placeholder:input.placeholder}})()");
  if(state)break;await sleep(160);
 }
 assert.ok(state,'Search component absent');
 console.log('SEARCH_NORMAL='+JSON.stringify(state));
 assert.equal(state.outer,'1px');assert.equal(state.inner,'0px');assert.equal(state.innerBottom,'0px');assert.equal(state.innerShadow,'none');
 const focus=await evaluate("(()=>{const e=document.querySelector('.mobile-directory-search input');e.focus();const wrapper=e.parentElement;return {outer:getComputedStyle(wrapper).borderTopWidth,inner:getComputedStyle(e).borderTopWidth,innerShadow:getComputedStyle(e).boxShadow,focusOuter:wrapper.matches(':focus-within')}})()");
 console.log('SEARCH_FOCUS='+JSON.stringify(focus));
 assert.equal(focus.outer,'1px');assert.equal(focus.inner,'0px');assert.equal(focus.innerShadow,'none');assert.equal(focus.focusOuter,true);
 console.log('SEARCH_SINGLE_BORDER=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(dir,{recursive:true,force:true}).catch(()=>{});
}