import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile),port=19543,server='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const temp=await mkdtemp(path.join(tmpdir(),'jc-oem-variants-'));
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
 assert.ok(page,'Browser CDP unavailable');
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
 async function until(expression,label,tries=100){
  for(let i=0;i<tries;i++){if(await evaluate(expression))return;await sleep(170);}
  throw Error('Timeout '+label);
 }
 await until("!!document.querySelector('#root')",'React app');
 const login=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await evaluate("location.assign('/mobile')");
 await until("[...document.querySelectorAll('.mobile-tab')].some(x=>x.textContent?.includes('厂商机型'))",'OEM tab');
 await evaluate("([...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes('厂商机型'))).click()");
 await until("document.querySelectorAll('.mobile-oem-goal').length===4",'OEM task navigation');
 await evaluate("document.querySelectorAll('.mobile-oem-goal')[2].click()");
 await until("document.querySelector('.mobile-oem-fields select')?.value==='samsung'",'Samsung brand');
 await evaluate("(()=>{const el=document.querySelector('.mobile-oem-fields select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,'xiaomi');el.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until("document.querySelector('.mobile-oem-fields select')?.value==='xiaomi'&&document.querySelectorAll('.mobile-oem-model-item').length>=15",'Xiaomi data');
 const firstPage=JSON.parse(await evaluate("JSON.stringify({count:document.querySelectorAll('.mobile-oem-model-item').length,names:[...document.querySelectorAll('.mobile-oem-model-item strong')].map(n=>n.textContent),selected:document.querySelectorAll('.mobile-oem-model-item.selected').length})"));
 assert.equal(firstPage.names.length,new Set(firstPage.names.map(n=>n.toLowerCase())).size,'Duplicate Xiaomi public model names remain on same page');
 assert.equal(firstPage.selected,0,'No model should be initially selected');
 await evaluate("document.querySelectorAll('.mobile-oem-model-item')[8].click()");
 assert.equal(await evaluate("document.querySelectorAll('.mobile-oem-model-item.selected').length"),1,'Click selected multiple rows');
 assert.equal(await evaluate("document.querySelectorAll('.mobile-oem-model-item[aria-pressed=true]').length"),1);
 console.log('XIAOMI_PAGE_UNIQUE_NAMES_AND_SINGLE_SELECTION=PASS COUNT='+firstPage.count);
 const search=await evaluate("(()=>{const el=document.querySelector('.mobile-oem-block-label input');if(!el)return false;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'HM 1SC');el.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 assert.equal(search,true);
 await until("document.querySelector('.mobile-oem-block-label input')?.value==='HM 1SC'&&document.querySelectorAll('.mobile-oem-model-item').length===1&&document.querySelector('.mobile-oem-model-header')?.textContent?.includes('收录 1 条')",'HM 1SC grouped search',140);
 const item=JSON.parse(await evaluate("JSON.stringify({name:document.querySelector('.mobile-oem-model-item strong')?.textContent,details:document.querySelector('.mobile-oem-model-item small')?.textContent,selected:document.querySelectorAll('.mobile-oem-model-item.selected').length})"));
 assert.equal(item.name,'HM 1SC');
 assert.ok(item.details.includes('4 个硬件型号变体'));
 assert.equal(item.selected,0);
 await evaluate("document.querySelector('.mobile-oem-model-item').click()");
 assert.equal(await evaluate("document.querySelectorAll('.mobile-oem-model-item.selected').length"),1);
 const variants=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-oem-variant-select select option')].map(x=>x.textContent))"));
 assert.deepEqual(variants.map(x=>x.split(' · ')[0]).sort(),['HM 1AC','HM 1S','HM 1SC','HM 1SW'].sort());
 assert.equal(await evaluate("document.querySelector('.mobile-oem-model-resources h3')?.textContent?.includes('HM 1AC')"),true);
 const selected=await evaluate("(()=>{const el=document.querySelector('.mobile-oem-variant-select select');const o=[...el.options].findIndex(x=>x.textContent.startsWith('HM 1SW'));if(o<0)return false;el.value=String(o);el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
 assert.equal(selected,true);
 await until("document.querySelector('.mobile-oem-model-resources h3')?.textContent?.includes('HM 1SW')",'selected SKU HM 1SW');
 assert.equal(await evaluate("document.querySelectorAll('.mobile-oem-model-item.selected').length"),1);
 await until("document.querySelector('.mobile-oem-model-resources .mobile-oem-detail')!==null",'matched API resources');
 const info=JSON.parse(await evaluate("JSON.stringify({heading:document.querySelector('.mobile-oem-model-resources h3')?.textContent,sku:document.querySelector('.mobile-oem-detail')?.textContent,variants:[...document.querySelectorAll('.mobile-oem-variant-select select option')].map(x=>x.textContent),count:document.querySelectorAll('.mobile-oem-model-item').length})"));
 assert.equal(info.count,1);
 console.log('HM1SC_DEDUP_AND_4_SKU_VARIANTS=PASS '+JSON.stringify(info));
 console.log('OEM_DUPLICATE_AND_SELECTION_BROWSER_E2E=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(temp,{recursive:true,force:true}).catch(()=>{});
}
