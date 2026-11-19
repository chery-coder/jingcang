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
const directory=await mkdtemp(path.join(tmpdir(),'jc-apk-ui-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--no-sandbox',
 '--remote-allow-origins=*','--remote-debugging-port=19672','--window-size=1450,1000',
 '--user-data-dir='+path.join(directory,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let target;
 for(let i=0;i<55;i++){
  try{target=(await fetch('http://127.0.0.1:19672/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(target)break}catch{}
  await sleep(150);
 }
 assert.ok(target,'Browser debug page missing');
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let serial=0;const callbacks=new Map();
 ws.addEventListener('message',event=>{const msg=JSON.parse(event.data);if(callbacks.has(msg.id)){callbacks.get(msg.id)(msg);callbacks.delete(msg.id)}});
 const cdp=(method,params={})=>new Promise(resolve=>{const id=++serial;callbacks.set(id,resolve);ws.send(JSON.stringify({id,method,params}))});
 const js=async(expression)=>{
  const result=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.result?.exceptionDetails)throw Error(JSON.stringify(result.result.exceptionDetails));
  return result.result?.result?.value;
 };
 for(let i=0;i<55;i++){if(await js('Boolean(document.querySelector("#root"))'))break;await sleep(150);}
 assert.equal(await js("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()"),200);
 await js("location.assign('/mobile')");
 let selected=false;
 for(let i=0;i<60;i++){
  selected=await js("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('会话管理'));if(!b)return false;b.click();return true})()");
  if(selected)break;await sleep(150);
 }
 assert.ok(selected,'Sessions tab missing');
 let connected=false;
 for(let i=0;i<60;i++){
  connected=await js("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('连接画面'));if(!b)return false;b.click();return true})()");
  if(connected)break;await sleep(150);
 }
 assert.ok(connected,'Existing READY session unavailable');
 let initial;
 for(let i=0;i<55;i++){
  initial=JSON.parse(await js("JSON.stringify((()=>{const u=document.querySelector('.mobile-apk-uploader');if(!u)return null;const b=u.querySelector('.mobile-apk-install');return {input:Boolean(u.querySelector('input[type=file]')),nativeVisible:Boolean(document.querySelector('.mobile-apk-upload')),label:u.querySelector('.mobile-apk-droptext strong')?.textContent,installDisabled:b?.disabled,target:u.querySelector('.mobile-apk-footer span')?.textContent,selected:Boolean(u.querySelector('.mobile-apk-selected'))}})())"));
  if(initial)break;await sleep(170);
 }
 assert.ok(initial,'APK upload component not rendered');
 assert.ok(initial.input&&!initial.nativeVisible);
 assert.match(initial.label,/选择或拖入 APK/);
 assert.equal(initial.installDisabled,true);
 assert.equal(initial.selected,false);
 console.log('APK_EMPTY_STATE=PASS '+JSON.stringify(initial));
 await js("(()=>{window.__installCalls=0;const old=window.fetch.bind(window);window.fetch=(url,init)=>{const value=typeof url==='string'?url:url?.url||'';if(value.endsWith('/install')){window.__installCalls++;return Promise.resolve(new Response(JSON.stringify({success:true,data:{}}),{status:200,headers:{'content-type':'application/json'}}))}return old(url,init)};return true})()");
 const drop=(name,size)=>js("(()=>{const u=document.querySelector('.mobile-apk-uploader'),dt=new DataTransfer();dt.items.add(new File([new Uint8Array("+size+")],"+JSON.stringify(name)+",{type:'application/octet-stream'}));u.dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:dt}));u.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true})()");
 await drop('not-an-apk.zip',512);
 await sleep(200);
 const invalid=JSON.parse(await js("JSON.stringify({error:document.querySelector('.mobile-apk-validation')?.textContent,selected:Boolean(document.querySelector('.mobile-apk-selected')),calls:window.__installCalls})"));
 assert.ok(invalid.error?.includes('.apk')&&!invalid.selected);
 assert.equal(invalid.calls,0);
 console.log('APK_INVALID_DRAG=PASS');
 await drop('jingcang-demo-test.apk',1024*2);
 await sleep(180);
 const pending=JSON.parse(await js("JSON.stringify({name:document.querySelector('.mobile-apk-file-info strong')?.textContent,size:document.querySelector('.mobile-apk-file-info small')?.textContent,disabled:document.querySelector('.mobile-apk-install')?.disabled,error:document.querySelector('.mobile-apk-validation')?.textContent,calls:window.__installCalls})"));
 assert.equal(pending.name,'jingcang-demo-test.apk');
 assert.match(pending.size,/2.0 KB/);
 assert.equal(pending.disabled,false);
 assert.equal(pending.calls,0,'File selection must not immediately install APK');
 assert.ok(!pending.error,'No validation warning should be visible');
 console.log('APK_SELECTED_STATE=PASS '+JSON.stringify(pending));
 await js("document.querySelector('.mobile-apk-install').click()");
 let after;
 for(let i=0;i<35;i++){
  after=JSON.parse(await js("JSON.stringify({calls:window.__installCalls,installed:Boolean(document.querySelector('.mobile-apk-installed')),disabled:document.querySelector('.mobile-apk-install')?.disabled})"));
  if(after.installed)break;await sleep(150);
 }
 assert.equal(after.calls,1);
 assert.equal(after.installed,true);
 assert.equal(after.disabled,true);
 console.log('APK_EXPLICIT_INSTALL_MOCK=PASS');
 await js("document.querySelector('.mobile-apk-remove').click()");
 const removed=JSON.parse(await js("JSON.stringify({file:document.querySelector('.mobile-apk-selected'),disabled:document.querySelector('.mobile-apk-install')?.disabled})"));
 assert.equal(removed.file,null);
 assert.equal(removed.disabled,true);
 console.log('APK_CLEAR_FILE=PASS');
 await js("(()=>{const f=new File([new Uint8Array(1024)],'selected-via-file-dialog.apk',{type:'application/vnd.android.package-archive'}),dt=new DataTransfer(),input=document.querySelector('.mobile-apk-input');dt.items.add(f);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
 await sleep(160);
 const picker=JSON.parse(await js("JSON.stringify({name:document.querySelector('.mobile-apk-file-info strong')?.textContent,calls:window.__installCalls,keyboardFocus:document.querySelector('.mobile-apk-dropzone')?.tabIndex})"));
 assert.equal(picker.name,'selected-via-file-dialog.apk');
 assert.equal(picker.calls,1,'Picking another file must not auto-install');
 assert.equal(picker.keyboardFocus,0,'File picker needs keyboard focus');
 console.log('APK_FILE_PICKER_ONCHANGE=PASS');
 await js("document.querySelector('.mobile-apk-remove').click()");
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await sleep(400);
 const mobile=JSON.parse(await js("JSON.stringify((()=>{const u=document.querySelector('.mobile-apk-uploader'),z=document.querySelector('.mobile-apk-dropzone'),b=document.querySelector('.mobile-apk-install');if(!u||!z||!b)return null;const r=u.getBoundingClientRect(),a=z.getBoundingClientRect(),c=b.getBoundingClientRect();return {uWidth:r.width,zoneWidth:a.width,buttonWidth:c.width,targetVisible:Boolean(u.querySelector('.mobile-apk-footer')),horizontalOverflow:a.width>r.width+2,buttonFullWidth:Math.abs(c.width-r.width)<4}})())"));
 assert.ok(mobile&&!mobile.horizontalOverflow&&mobile.buttonFullWidth,'Mobile upload layout overflows or footer button not full width');
 console.log('APK_MOBILE_LAYOUT=PASS '+JSON.stringify(mobile));
 console.log('APK_UPLOAD_UI=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(directory,{recursive:true,force:true}).catch(()=>{});
}
