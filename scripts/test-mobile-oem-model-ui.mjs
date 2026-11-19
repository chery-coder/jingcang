import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile),port=19535,server='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const temp=await mkdtemp(path.join(tmpdir(),'jingcang-model-resources-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
 '--no-sandbox','--remote-allow-origins=*','--remote-debugging-port='+port,
 '--user-data-dir='+path.join(temp,'profile'),server+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try{
 let page;
 for(let i=0;i<80;i++){
  try{page=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}
  await sleep(150);
 }
 assert.ok(page,'Chrome DevTools unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}});
 async function evaluate(expression){
  const id=++seq,done=new Promise(resolve=>pending.set(id,resolve));
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
  const msg=await done;
  if(msg.result?.exceptionDetails)throw Error(JSON.stringify(msg.result.exceptionDetails));
  return msg.result?.result?.value;
 }
 async function until(expression,label,tries=90){
  for(let i=0;i<tries;i++){if(await evaluate(expression))return;await sleep(180);}
  throw Error('Timeout '+label);
 }
 async function selectBrand(brand){
  const changed=await evaluate("(()=>{const el=document.querySelector('.mobile-oem-fields select');if(!el||![...el.options].some(o=>o.value==="+JSON.stringify(brand)+"))return false;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,"+JSON.stringify(brand)+");el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
  assert.equal(changed,true,'Cannot select brand '+brand);
  await until("document.querySelector('.mobile-oem-fields select')?.value==="+JSON.stringify(brand),'select brand '+brand);
 }
 async function searchModel(query){
  const changed=await evaluate("(()=>{const el=document.querySelector('.mobile-oem-block-label input');if(!el)return false;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,"+JSON.stringify(query)+");el.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
  assert.equal(changed,true,'Model search missing');
  await until("document.querySelector('.mobile-oem-block-label input')?.value==="+JSON.stringify(query),'model search '+query);
 }
 async function chooseModel(name){
  await until("[...document.querySelectorAll('.mobile-oem-model-item strong')].some(x=>x.textContent?.trim()==="+JSON.stringify(name)+")",'model result '+name,110);
  const clicked=await evaluate("(()=>{const el=[...document.querySelectorAll('.mobile-oem-model-item')].find(x=>x.querySelector('strong')?.textContent?.trim()==="+JSON.stringify(name)+");if(!el)return false;el.click();return true;})()");
  assert.equal(clicked,true,'Model cannot be selected '+name);
  await until("document.querySelector('.mobile-oem-model-resources h3')?.textContent?.includes("+JSON.stringify(name)+")",'model resource card '+name);
 }
 await until("!!document.querySelector('#root')",'React app');
 const login=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await evaluate("location.assign('/mobile')");
 await until("[...document.querySelectorAll('.mobile-tab')].some(x=>x.textContent?.includes('厂商机型'))",'OEM tab');
 await evaluate("([...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes('厂商机型'))).click()");
 await until("document.querySelectorAll('.mobile-oem-goal').length===4",'OEM task navigation');
 await evaluate("document.querySelectorAll('.mobile-oem-goal')[2].click()");
 await until("document.querySelector('.mobile-oem-fields select')?.value==='samsung'",'Samsung selected');
 await until("document.querySelectorAll('.mobile-oem-model-item').length>0",'Samsung model results');
 assert.equal(await evaluate("document.body.innerText.includes('荣耀 100 标准版 · MAA-AN00')"),false,'Global Honor fixed card remains');
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-model-resources')"),false,'No model selected, no model resource card expected');
 console.log('NO_GLOBAL_HONOR100_FIXED_CARD=PASS');
 await chooseModel('Galaxy S25 Ultra');
 await until("document.querySelector('.mobile-oem-model-resources')?.textContent?.includes('暂无此型号已核验的官方固件')",'Samsung empty verified resources');
 let state=JSON.parse(await evaluate("JSON.stringify({body:document.querySelector('.mobile-oem-model-resources')?.textContent,links:[...document.querySelectorAll('.mobile-oem-resource-links a')].map(a=>a.href)})"));
 assert.ok(!state.body.includes('MAA-AN00')&&!state.body.includes('10.0.0.170'));
 assert.ok(state.links.some(x=>x.startsWith('https://www.samsung.com/')));
 console.log('SAMSUNG_UNKNOWN_FIRMWARE_EMPTY_STATE=PASS');
 await selectBrand('honor');
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-model-resources')"),false,'Samsung information remained after switching manufacturer');
 await searchModel('100');
 await chooseModel('HONOR 100');
 await until("document.querySelector('.mobile-oem-model-resources .mobile-oem-verified-versions')?.textContent?.includes('10.0.0.170')",'Honor 100 verified OTA records',120);
 state=JSON.parse(await evaluate("JSON.stringify({body:document.querySelector('.mobile-oem-model-resources')?.textContent,urls:[...document.querySelectorAll('.mobile-oem-verified-versions a')].map(a=>a.href),tool:document.querySelector('.mobile-oem-model-resources')?.textContent?.includes('荣耀手机助理')})"));
 assert.ok(state.body.includes('10.0.0.170'));
 assert.ok(state.body.includes('荣耀手机助理'));
 assert.ok(state.urls.length>=3);
 assert.ok(state.urls.every(x=>x.startsWith('https://club.honor.com/')));
 console.log('HONOR100_VERIFIED_RESOURCE_DISPLAY=PASS '+state.urls.length);
 await chooseModel('HONOR 100 Pro');
 await until("document.querySelector('.mobile-oem-model-resources')?.textContent?.includes('暂无此型号已核验的官方固件')",'Honor 100 Pro no verified firmware');
 const proState=await evaluate("document.querySelector('.mobile-oem-model-resources')?.textContent||''");
 assert.ok(!proState.includes('10.0.0.170')&&!proState.includes('MAA-AN00')&&!proState.includes('荣耀手机助理'),'Honor 100 standard metadata must never render for Pro');
 console.log('HONOR100_PRO_HAS_NO_STANDARD_ROM_DATA=PASS');
 await selectBrand('xiaomi');
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-model-resources')"),false,'Honor data leaked after switching to Xiaomi');
 await chooseModel('Xiaomi 15');
 await until("document.querySelector('.mobile-oem-model-resources')?.textContent?.includes('暂无此型号已核验的官方固件')",'Xiaomi empty resources');
 assert.equal(await evaluate("document.querySelector('.mobile-oem-model-resources')?.textContent?.includes('荣耀手机助理')"),false);
 console.log('MODEL_SWITCH_CLEARS_PREVIOUS_HONOR_DATA=PASS');
 await selectBrand('google');
 await chooseModel('Pixel 9');
 await until("document.querySelector('.mobile-oem-model-resources .mobile-oem-detail')!==null",'Pixel model resource response');
 state=JSON.parse(await evaluate("JSON.stringify({body:document.querySelector('.mobile-oem-model-resources')?.textContent,urls:[...document.querySelectorAll('.mobile-oem-verified-versions a')].map(a=>a.href)})"));
 assert.ok(!state.body.includes('MAA-AN00')&&!state.body.includes('荣耀手机助理'));
 assert.ok(state.body.includes('Google 官方 OTA')||state.body.includes('暂无此型号已核验的官方固件'));
 console.log('GOOGLE_PIXEL_MODEL_RESOURCE_SCOPE=PASS '+state.urls.length);
 console.log('OEM_MODEL_RESOURCES_BROWSER_E2E=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(temp,{recursive:true,force:true}).catch(()=>{});
}
