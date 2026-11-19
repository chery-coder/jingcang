import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile),port=19495;
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const work=await mkdtemp(path.join(tmpdir(),'jc-sdk-license-ui-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
 '--no-sandbox','--remote-allow-origins=*','--remote-debugging-port='+port,
 '--user-data-dir='+path.join(work,'profile'),'http://127.0.0.1:28088/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try{
 let page;
 for(let i=0;i<70;i++){
  try{page=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}
  await sleep(150);
 }
 assert.ok(page,'Chrome debugger not reachable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let seq=0;const awaiting=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(awaiting.has(m.id)){awaiting.get(m.id)(m);awaiting.delete(m.id);}});
 async function evaluate(expression){
  const id=++seq,done=new Promise(resolve=>awaiting.set(id,resolve));
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
  const value=await done;
  if(value.result?.exceptionDetails)throw Error(JSON.stringify(value.result.exceptionDetails));
  return value.result?.result?.value;
 }
 async function until(expression,label,tries=220){
  for(let i=0;i<tries;i++){if(await evaluate(expression))return;await sleep(200);}
  throw Error('Timeout: '+label);
 }
 await until("!!document.querySelector('#root')",'App root');
 const login=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await evaluate("location.assign('/mobile')");
 await until("[...document.querySelectorAll('.mobile-tab')].some(x=>x.textContent?.includes('运行环境'))",'Environment');
 await evaluate("([...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes('运行环境'))).click()");
 await until("document.querySelectorAll('.mobile-sdk-versions button').length>10",'Image catalog');
 await evaluate("([...document.querySelectorAll('.mobile-sdk-versions button')].find(x=>x.textContent?.includes('Android 9 ')||x.textContent?.includes('Android 9 API'))).click()");
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent?.includes('android-28')",'Android 9');
 await evaluate("([...document.querySelectorAll('.mobile-sdk-choices .mobile-sdk-options button')].find(x=>x.textContent?.includes('AOSP')))?.click()");
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent==='system-images;android-28;default;x86_64'",'AOSP x86_64',55);
 const before=JSON.parse(await evaluate("JSON.stringify({panel:!!document.querySelector('.mobile-sdk-license-panel'),consent:!!document.querySelector('.mobile-sdk-license-approval'),source:document.querySelector('.mobile-sdk-selection code')?.textContent,button:document.querySelector('.mobile-sdk-license-panel .btn-secondary')?.textContent})"));
 assert.ok(before.panel);
 assert.equal(before.consent,false,'Do not show acceptance before checking');
 console.log('LICENSE_UI_CHECK_BUTTON=PASS '+JSON.stringify(before));
 await evaluate("document.querySelector('.mobile-sdk-license-panel .btn-secondary').click()");
 await until("document.querySelector('.mobile-sdk-license-needed')?.textContent?.includes('7 项')",'7 pending SDK licenses',600);
 const checked=JSON.parse(await evaluate("JSON.stringify({message:document.querySelector('.mobile-sdk-license-needed')?.textContent,terms:document.querySelector('.mobile-sdk-license-approval a')?.href,checkbox:document.querySelector('.mobile-sdk-license-approval input[type=checkbox]')?.checked,disabled:document.querySelector('.mobile-sdk-license-approval button')?.disabled})"));
 assert.ok(checked.message.includes('7 项'));
 assert.ok(checked.terms.startsWith('https://developer.android.com/studio/terms'));
 assert.equal(checked.checkbox,false);
 assert.equal(checked.disabled,true);
 console.log('LICENSE_UI_CONSENT_REQUIRED=PASS '+JSON.stringify(checked));
 const gated=JSON.parse(await evaluate("JSON.stringify({disabled:document.querySelector('.mobile-sdk-actions button')?.disabled,text:document.querySelector('.mobile-sdk-actions button')?.textContent})"));
 assert.equal(gated.disabled,true);
 assert.ok(gated.text.includes('请先完成 SDK 授权'));
 console.log('LICENSE_UI_BLOCKS_UNAUTHORIZED_DOWNLOAD=PASS');
 await evaluate("document.querySelector('.mobile-sdk-license-approval input[type=checkbox]').click()");
 assert.equal(await evaluate("document.querySelector('.mobile-sdk-license-approval button')?.disabled"),false);
 await evaluate("document.querySelector('.mobile-sdk-license-approval input[type=checkbox]').click()");
 assert.equal(await evaluate("document.querySelector('.mobile-sdk-license-approval button')?.disabled"),true);
 console.log('LICENSE_UI_CHECKBOX_TOGGLES_CONFIRMATION=PASS');
 console.log('LICENSE_UI_NO_ACCEPTANCE_PERFORMED=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
