import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const exec=promisify(execFile),root='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const directory=await mkdtemp(path.join(tmpdir(),'jc-remote-keyboard-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--no-sandbox','--remote-allow-origins=*',
 '--remote-debugging-port=19681','--window-size=1450,1000','--user-data-dir='+path.join(directory,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<55;i++){
  try{page=(await fetch('http://127.0.0.1:19681/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break}catch{}
  await sleep(150);
 }
 assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let serial=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data),cb=pending.get(m.id);if(cb){pending.delete(m.id);cb(m)}});
 const cdp=(method,params={})=>new Promise(resolve=>{const id=++serial;pending.set(id,resolve);ws.send(JSON.stringify({id,method,params}))});
 const js=async expr=>{
  const msg=await cdp('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});
  if(msg.result?.exceptionDetails)throw Error(JSON.stringify(msg.result.exceptionDetails));
  return msg.result?.result?.value;
 };
 for(let i=0;i<55;i++){if(await js('Boolean(document.querySelector("#root"))'))break;await sleep(150)}
 const auth="(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()";
 assert.equal(await js(auth),200);
 await js("location.assign('/mobile')");
 for(let i=0;i<55;i++){
  const found=await js("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('会话管理'));if(!b)return false;b.click();return true})()");
  if(found)break;await sleep(140);
 }
 await js("(()=>{window.__commands=[];const original=window.fetch.bind(window);window.fetch=(url,options)=>{const u=typeof url==='string'?url:url?.url||'';if(u.endsWith('/actions')){window.__commands.push(JSON.parse(options?.body||'{}'));return Promise.resolve(new Response(JSON.stringify({success:true}),{status:200,headers:{'content-type':'application/json'}}))}return original(url,options)};return true})()");
 const key=async(name,code,v,text)=>{
  const base={key:name,code,windowsVirtualKeyCode:v,nativeVirtualKeyCode:v};
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',...base,...(text?{text,unmodifiedText:text}:{})});
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',...base});
 };
 async function testMode(device,tag){
  for(let i=0;i<55;i++){
   const found=await js("(()=>{const s=[...document.querySelectorAll('span')].find(x=>x.textContent?.trim().startsWith("+JSON.stringify(device+' · Android')+"));const b=s?.parentElement?.querySelector('button');if(!b)return false;b.click();return true})()");
   if(found)break;
   await sleep(160);
  }
  let state;
  for(let i=0;i<75;i++){
   state=JSON.parse(await js("JSON.stringify((()=>{const e=document.querySelector('.mobile-touch-surface');if(!e)return null;return {tag:e.tagName,tabIndex:e.tabIndex,width:e instanceof HTMLImageElement?e.naturalWidth:e.width}})())"));
   if(state?.tag===tag&&state.width>300)break;
   await sleep(160);
  }
  assert.equal(state?.tag,tag,'Expected remote display type');
  assert.equal(state.tabIndex,0);
  await js("document.querySelector('.mobile-touch-surface').scrollIntoView({block:'center',behavior:'instant'})");
  await sleep(420);
  const point=JSON.parse(await js("JSON.stringify((()=>{const r=document.querySelector('.mobile-touch-surface').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})())"));
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y});
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y});
  assert.equal(await js("document.activeElement===document.querySelector('.mobile-touch-surface')"),true,'Canvas/image did not receive focus');
  const initial=await js('window.__commands.length');
  await key('h','KeyH',72,'h');
  await key('i','KeyI',73,'i');
  await key('Backspace','Backspace',8);
  await key('Delete','Delete',46);
  await key('Enter','Enter',13);
  await key('ArrowLeft','ArrowLeft',37);
  await sleep(450);
  const commands=JSON.parse(await js("JSON.stringify(window.__commands.slice("+initial+"))"));
  console.log(device+'_REMOTE_KEYS='+JSON.stringify(commands));
  assert.deepEqual(commands.filter(x=>x.type==='text').map(x=>x.text),['hi']);
  assert.deepEqual(commands.filter(x=>x.type==='key').map(x=>x.key),['DEL','FORWARD_DEL','ENTER','DPAD_LEFT']);
  const count=await js('window.__commands.length');
  await js("document.querySelector('.mobile-touch-surface').dispatchEvent(new KeyboardEvent('keydown',{key:'c',code:'KeyC',ctrlKey:true,bubbles:true,cancelable:true}))");
  await sleep(80);
  assert.equal(await js('window.__commands.length'),count,'Browser Ctrl shortcut incorrectly intercepted');
  console.log(device+'_KEYBOARD_UI=PASS '+tag);
 }
 await testMode('emulator-5588','IMG');
 await testMode('emulator-5582','CANVAS');
 console.log('MJPEG_H264_REMOTE_KEYBOARD=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(directory,{recursive:true,force:true}).catch(()=>{});
}