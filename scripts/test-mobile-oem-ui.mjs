import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
const exec=promisify(execFile),url='http://127.0.0.1:28088/mobile',port=19491;
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const work=await mkdtemp(path.join(tmpdir(),'jc-oem-ui-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--no-sandbox',
 '--remote-allow-origins=*','--remote-debugging-port='+port,
 '--user-data-dir='+path.join(work,'profile'),url
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try{
 let page;
 for(let i=0;i<70;i++){
  try{page=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}
  await sleep(150);
 }
 assert.ok(page,'Chrome debug target unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}});
 async function evaluate(expression){
  const id=++seq,wait=new Promise(r=>pending.set(id,r));
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
  const result=await wait;if(result.result?.exceptionDetails)throw Error(JSON.stringify(result.result.exceptionDetails));
  return result.result?.result?.value;
 }
 async function until(expression,label){
  for(let i=0;i<65;i++){if(await evaluate(expression))return;await sleep(200);}
  throw Error('Timeout '+label);
 }
 await until("!!document.querySelector('#root')",'App root');
 const login=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await evaluate("location.assign('/mobile')");
 await until("[...document.querySelectorAll('.mobile-tab')].some(x=>x.textContent?.includes('厂商机型'))",'OEM tab');
 const tabs=await evaluate("[...document.querySelectorAll('.mobile-tab')].map(x=>x.textContent?.trim()).join('|')");
 console.log('MOBILE_TABS='+tabs);
 await evaluate("([...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent?.includes('厂商机型'))).click()");
 await until("document.querySelectorAll('.mobile-oem-goal').length===4",'OEM task navigation');
 await evaluate("document.querySelectorAll('.mobile-oem-goal')[1].click()");
 await until("document.querySelectorAll('.mobile-galaxy-vendor').length>=5",'vendor sources');
 await until("document.querySelectorAll('.mobile-galaxy-fields select:first-child option').length>=4",'Galaxy variants');
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-model-results')"),false,'Firmware catalog belongs to the firmware task, not the skin task');
 const state=JSON.parse(await evaluate("JSON.stringify({vendorCount:document.querySelectorAll('.mobile-galaxy-vendor').length,models:[...document.querySelectorAll('.mobile-galaxy-fields select:first-child option')].map(x=>x.textContent),officialUrl:document.querySelector('.mobile-galaxy-vendor.selected a')?.href,upload:!!document.querySelector('.mobile-galaxy-workflow input[type=file]'),create:document.querySelector('.mobile-galaxy-workflow .btn-primary')?.textContent,disabled:document.querySelector('.mobile-galaxy-workflow .btn-primary')?.disabled,warning:document.querySelector('.mobile-galaxy-panel .mobile-oem-warning')?.textContent,brandSelect:!!document.querySelector('.mobile-oem-fields select'),modelCount:document.querySelectorAll('.mobile-oem-model-item').length})"));
 assert.ok(state.vendorCount>=5);
 assert.ok(state.models.length>=4);
 assert.ok(state.officialUrl?.startsWith('https://developer.samsung.com/'));
 assert.equal(state.upload,true);
 assert.equal(state.disabled,true,'Cannot create vendor AVD without officially imported skin');
 assert.ok(state.warning.includes('不包含三星 One UI'));
 assert.equal(state.brandSelect,false);
 assert.equal(state.modelCount,0);
 const samsungFooter=await evaluate("document.querySelector('.mobile-galaxy-panel > .mobile-oem-muted')?.textContent?.trim()||''");
 assert.ok(samsungFooter.includes('三星 Galaxy AVD')) ;
 assert.ok(!samsungFooter.includes('HarmonyOS')&&!samsungFooter.includes('DevEco'),'Samsung footer must not contain Huawei-specific guidance');
 console.log('SAMSUNG_FOOTER_VENDOR_SCOPED=PASS '+samsungFooter);
 console.log('OEM_VENDOR_RESTORED_UI=PASS '+JSON.stringify({...state,warning:state.warning?.slice(0,120)}));
 const vendors=[
  {name:'Huawei HarmonyOS',id:'huawei',title:'HarmonyOS 模拟器'},
  {name:'Xiaomi / REDMI / POCO',id:'xiaomi',title:'HyperOS 资源'},
  {name:'OPPO / OnePlus',id:'oppo',title:'ColorOS 资源'},
  {name:'vivo / iQOO',id:'vivo',title:'OriginOS 资源'},
 ];
 const initial=JSON.parse(await evaluate("JSON.stringify({selected:[...document.querySelectorAll('.mobile-galaxy-vendor-select')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.textContent),steps:!!document.querySelector('.mobile-galaxy-steps'),catalog:document.querySelector('.mobile-oem-fields select')?.value})"));
 assert.equal(initial.selected.length,1,'Exactly one selected vendor');
 assert.ok(initial.selected[0].includes('Samsung Galaxy'));
 assert.equal(initial.steps,true);
 assert.equal(initial.catalog,undefined);
 for(const vendor of vendors){
  const clicked=await evaluate("(()=>{const button=[...document.querySelectorAll('.mobile-galaxy-vendor-select')].find(b=>b.textContent?.includes("+JSON.stringify(vendor.name)+"));if(!button)return false;button.click();return true;})()");
  assert.equal(clicked,true,'Missing selectable vendor '+vendor.name);
  await until("(()=>{const active=[...document.querySelectorAll('.mobile-galaxy-vendor-select')].filter(b=>b.getAttribute('aria-pressed')==='true');return active.length===1&&active[0].textContent.includes("+JSON.stringify(vendor.name)+")&&document.querySelector('.mobile-galaxy-alternative h3')?.textContent?.includes("+JSON.stringify(vendor.title)+")})()",'Switch vendor '+vendor.name);
  const snapshot=JSON.parse(await evaluate("JSON.stringify({selected:[...document.querySelectorAll('.mobile-galaxy-vendor-select')].filter(b=>b.getAttribute('aria-pressed')==='true').length,content:document.querySelector('.mobile-galaxy-alternative')?.textContent?.trim(),link:document.querySelector('.mobile-galaxy-alternative a')?.href,samsungOnly:!!document.querySelector('.mobile-galaxy-steps'),brand:document.querySelector('.mobile-oem-fields select')?.value,controls:[...document.querySelectorAll('.mobile-galaxy-vendor-select')].length})"));
  const outline=JSON.parse(await evaluate("JSON.stringify((()=>{const card=document.querySelector('.mobile-galaxy-vendor.selected');if(!card)return null;const style=getComputedStyle(card);return {outlineStyle:style.outlineStyle,outlineWidth:style.outlineWidth,borderColor:style.borderTopColor};})())"));
  assert.equal(outline.outlineStyle,'none','Selected vendor should have only its border, not an extra focus-within outline');
  assert.equal(snapshot.selected,1);
  assert.equal(snapshot.samsungOnly,false,'Samsung workflow should hide for '+vendor.name);
  assert.equal(await evaluate("document.querySelector('.mobile-galaxy-panel > .mobile-oem-muted')===null"),true,'Samsung-only footer must hide for '+vendor.name);
  assert.equal(snapshot.brand,undefined);
  assert.ok(snapshot.link?.startsWith('https://'),'Official resource action missing');
  assert.equal(snapshot.controls,5);
  console.log('OEM_VENDOR_SWITCH_'+vendor.id.toUpperCase()+'=PASS '+JSON.stringify({brand:snapshot.brand,link:snapshot.link}));
 }
 const goBack=await evaluate("(()=>{const button=[...document.querySelectorAll('.mobile-galaxy-vendor-select')].find(b=>b.textContent?.includes('Samsung Galaxy'));button?.click();return !!button;})()");
 assert.equal(goBack,true);
 await until("!!document.querySelector('.mobile-galaxy-steps')&&!document.querySelector('.mobile-galaxy-alternative')",'Return to Samsung');
 assert.equal(await evaluate("[...document.querySelectorAll('.mobile-galaxy-vendor-select')].filter(b=>b.getAttribute('aria-pressed')==='true').length"),1);
 assert.ok(await evaluate("!!document.querySelector('.mobile-galaxy-workflow input[type=file]')"));
 const footerAfterReturn=await evaluate("document.querySelector('.mobile-galaxy-panel > .mobile-oem-muted')?.textContent?.trim()||''");
 assert.ok(footerAfterReturn.includes('三星 Galaxy AVD')&&!footerAfterReturn.includes('HarmonyOS'));
 console.log('OEM_VENDOR_RETURN_TO_SAMSUNG_FOOTER=PASS');
 console.log('OEM_VENDOR_RETURN_TO_SAMSUNG=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
