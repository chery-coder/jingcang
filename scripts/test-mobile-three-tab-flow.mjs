import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile),port=19656,base='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const work=await mkdtemp(path.join(tmpdir(),'jc-three-tab-flow-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
 '--no-sandbox','--remote-allow-origins=*','--remote-debugging-port='+port,
 '--user-data-dir='+path.join(work,'profile'),base+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<80;i++){
  try{page=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}
  await sleep(150);
 }
 assert.ok(page,'Chrome debugger unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let seq=0;const jobs=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(jobs.has(m.id)){jobs.get(m.id)(m);jobs.delete(m.id);}});
 async function evaluate(expression){
  const id=++seq,done=new Promise(resolve=>jobs.set(id,resolve));
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
  const response=await done;
  if(response.result?.exceptionDetails)throw Error(JSON.stringify(response.result.exceptionDetails));
  return response.result?.result?.value;
 }
 async function until(expression,label,tries=110){
  for(let i=0;i<tries;i++){if(await evaluate(expression))return;await sleep(180);}
  throw Error('Timed out: '+label);
 }
 async function tab(label){
  await evaluate("([...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes("+JSON.stringify(label)+"))).click()");
  await until("document.querySelector('.mobile-tab.active')?.textContent?.includes("+JSON.stringify(label)+")",'Tab '+label);
 }
 await until("document.querySelector('#root')!==null",'App');
 const auth=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(auth,200);
 await evaluate("location.assign('/mobile')");
 await until("document.querySelectorAll('.mobile-tab').length>=5",'Mobile tabs');
 await until("document.querySelector('.mobile-tab.active')?.textContent?.includes('运行环境')",'Environment default');
 assert.equal(await evaluate("document.querySelectorAll('.mobile-device-flow-step').length"),3);
 const diag=await evaluate("JSON.stringify({collapsed:!!document.querySelector('.mobile-env-diagnostics:not([open])'),image:!!document.querySelector('.mobile-sdk-panel')})");
 assert.equal(JSON.parse(diag).collapsed,true);
 await evaluate(await readFile(new URL('./test-mobile-three-tab-mock.js',import.meta.url),'utf8'));
 await evaluate("([...document.querySelectorAll('.mobile-header-actions button')].find(b=>b.textContent.includes('刷新'))).click()");
 await until("[...document.querySelectorAll('.mobile-env-avd-title h3')].some(x=>x.textContent.includes('JingCang_Test_API34_google_apis_x86_64'))",'Mock AVD inventory');
 await until("document.querySelector('.mobile-env-avd-select')!==null",'Ready AVD actionable');
 const avd=JSON.parse(await evaluate("JSON.stringify((()=>{const cards=[...document.querySelectorAll('.mobile-env-avd-card')];const ready=cards.find(x=>x.textContent.includes('JingCang_Test_API34_google_apis_x86_64'));const starting=cards.find(x=>x.textContent.includes('JingCang_Test_API35_default_x86_64'));return {ready:!!ready?.querySelector('.mobile-env-avd-select'),starting:!!starting?.querySelector('.mobile-env-avd-select'),wait:!!starting?.querySelector('.mobile-env-wait-hint')};})())"));
 assert.deepEqual(avd,{ready:true,starting:false,wait:true});
 console.log('ENVIRONMENT_ONLY_READY_AVD_SELECTABLE=PASS');
 await evaluate("(()=>{const card=[...document.querySelectorAll('.mobile-env-avd-card')].find(x=>x.textContent.includes('JingCang_Test_API34_google_apis_x86_64'));card.closest('details').open=true;card.querySelector('.mobile-env-avd-select').click()})()");
 await until("document.querySelector('.mobile-tab.active')?.textContent?.includes('设备池')",'Environment to pool');
 await until("document.querySelector('.mobile-session-pick.selected')?.textContent?.includes('emulator-5598')",'Correct AVD preselected');
 const pool=JSON.parse(await evaluate("JSON.stringify({cards:[...document.querySelectorAll('.mobile-session-pick')].map(x=>({name:x.textContent,disabled:x.disabled,selected:x.getAttribute('aria-pressed')})),action:document.querySelector('.mobile-session-pick-actions .btn-primary')?.disabled})"));
 assert.equal(pool.cards.length,4);
 assert.equal(pool.cards.filter(x=>x.selected==='true').length,1);
 assert.ok(pool.cards.filter(x=>x.disabled).length>=2);
 assert.equal(pool.action,false);
 console.log('ENV_TO_POOL_PRESERVES_SELECTED_AVD=PASS');
 await evaluate("document.querySelector('.mobile-session-picker-controls .mobile-refresh').click()");
 await until("document.querySelector('.mobile-session-pick.selected')?.textContent?.includes('emulator-5598')",'Persistent preference after refresh');
 await tab('会话管理');
 await until("document.querySelector('.mobile-sessions-panel .mobile-session-device-picker')!==null",'Session device picker');
 assert.ok(await evaluate("document.querySelector('.mobile-sessions-panel .mobile-session-pick.selected')?.textContent?.includes('emulator-5598')"));
 console.log('SESSION_MANAGEMENT_DIRECT_DEVICE_PICKER=PASS');
 await evaluate("(()=>{const select=document.querySelector('.mobile-session-pick-config select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'browser');select.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until("document.querySelector('.mobile-session-pick-config input[type=url]')!==null",'Browser mode URL input');
 await evaluate("(()=>{const field=document.querySelector('.mobile-session-pick-config input[type=url]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'https://example.com/verify');field.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await evaluate("document.querySelector('.mobile-session-pick-actions .btn-primary').click()");
 await until("window.__threeTabMock?.calls?.length===1&&document.querySelector('.mobile-session-existing')?.textContent?.includes('emulator-5598')",'Session creation API + active session');
 const api=JSON.parse(await evaluate("JSON.stringify(window.__threeTabMock.calls)"));
 assert.equal(api.length,1);
 assert.deepEqual(api[0].body,{deviceId:'emulator-5598',nodeId:'windows-local-dev',mode:'browser',startUrl:'https://example.com/verify'});
 await until("document.querySelector('.mobile-remote-controller')!==null||document.querySelector('#mobile-remote-controller')!==null",'Remote controller');
 console.log('SESSION_DIRECT_CREATE_AND_VIEWER=PASS '+JSON.stringify(api[0].body));
 await evaluate("document.querySelector('.mobile-session-picker-controls .mobile-refresh').click()");
 await until("[...document.querySelectorAll('.mobile-session-pick')].find(x=>x.textContent.includes('emulator-5598'))?.disabled===true",'Leased simulator disabled');
 assert.equal(await evaluate("document.querySelector('.mobile-session-pick.selected')?.textContent?.includes('emulator-5598')"),true);
 assert.equal(await evaluate("document.querySelector('.mobile-session-pick-actions .btn-primary')?.disabled"),true);
 console.log('LEASED_DEVICE_CANNOT_BE_DOUBLE_ALLOCATED=PASS');
 await evaluate("([...document.querySelectorAll('.mobile-session-pick')].find(x=>x.textContent.includes('emulator-5590'))).click()");
 await until("document.querySelector('.mobile-session-pick.selected')?.textContent?.includes('emulator-5590')",'Select another simulator');
 await evaluate("document.querySelector('.mobile-session-picker-controls .mobile-refresh').click()");
 await until("document.querySelector('.mobile-session-pick.selected')?.textContent?.includes('emulator-5590')",'Keep manual selection after polling');
 console.log('MANUAL_SELECTION_SURVIVES_REFRESH=PASS');
 await tab('设备池');
 await until("document.querySelector('.mobile-device-pool .mobile-session-pick.selected')?.textContent?.includes('emulator-5590')",'Pool selection');
 await evaluate("document.querySelector('.mobile-device-pool .mobile-session-pick-actions .btn-primary').click()");
 await until("window.__threeTabMock?.calls?.length===2",'Pool creates phone session');
 const calls=JSON.parse(await evaluate("JSON.stringify(window.__threeTabMock.calls)"));
 assert.deepEqual(calls[1].body,{deviceId:'emulator-5590',nodeId:'windows-local-dev',mode:'phone',startUrl:'https://example.com/verify'});
 await until("document.querySelector('.mobile-tab.active')?.textContent?.includes('会话管理')",'Pool routed to session viewer');
 console.log('DEVICE_POOL_DIRECT_CREATE_AND_REDIRECT=PASS '+JSON.stringify(calls[1].body));
 console.log('MOBILE_ENV_POOL_SESSION_GUIDED_FLOW=PASS');
}finally{
 try{await evaluate("window.__threeTabMock?.restore?.()")}catch{}
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
