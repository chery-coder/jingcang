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
assert.ok(password,'No dev auth configured');
const work=await mkdtemp(path.join(tmpdir(),'jc-env-verify-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
 '--no-sandbox','--remote-allow-origins=*','--remote-debugging-port=19463',
 '--user-data-dir='+path.join(work,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=(ms)=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<50;i++){
  try{const pages=await fetch('http://127.0.0.1:19463/json/list').then(r=>r.json());page=pages.find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}
  await sleep(150);
 }
 assert.ok(page,'Chrome debug page unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 const jobs=new Map();let seq=0;
 ws.addEventListener('message',e=>{const msg=JSON.parse(e.data);if(!jobs.has(msg.id))return;const resolve=jobs.get(msg.id);jobs.delete(msg.id);resolve(msg);});
 const evaluate=async expression=>{
  const id=++seq;
  const answer=new Promise(resolve=>{jobs.set(id,resolve)});
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
  const result=await answer;
  if(result.result?.exceptionDetails)throw Error(result.result.exceptionDetails.text);
  return result.result?.result?.value;
 };
 let loaded=false;
 for(let i=0;i<50;i++){
  loaded=Boolean(await evaluate("document.title.includes('JingCang')||document.querySelector('#root')"));
  if(loaded)break;
  await sleep(150);
 }
 const status=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(status,200,'Browser login failed');
 await evaluate("location.assign('/mobile')");
 let clicked=false;
 for(let i=0;i<60;i++){
  clicked=await evaluate("(()=>{const t=[...document.querySelectorAll('.mobile-tab')].find(b=>b.textContent?.includes('运行环境'));if(!t)return false;t.click();return true})()");
  if(clicked)break;await sleep(200);
 }
 assert.ok(clicked,'Environment tab did not render');
 let ready=false;
 for(let i=0;i<60;i++){
  ready=await evaluate("document.querySelectorAll('.mobile-sdk-chip').length>=8");
  if(ready)break;
  await sleep(250);
 }
 assert.ok(ready,'Custom official Android version selector missing');
 const versions=await evaluate("document.querySelectorAll('.mobile-sdk-versions button').length");
 console.log('ANDROID_VERSION_CHOICES='+versions);
 const picked=await evaluate("(()=>{const b=[...document.querySelectorAll('.mobile-sdk-versions button')].find(x=>x.textContent?.includes('Android 14'));if(!b)return false;b.click();return true})()");
 assert.ok(picked,'Android 14 option not shown');
 let selected;
 for(let i=0;i<15;i++){
  selected=await evaluate("document.querySelector('.mobile-sdk-selection code')?.textContent||''");
  if(selected.includes('android-34;google_apis;x86_64'))break;
  await sleep(200);
 }
 assert.equal(selected,'system-images;android-34;google_apis;x86_64');
 // Catalog and local installed inventory are fetched separately; wait for both before asserting.
 for(let i=0;i<45;i++){
  if(await evaluate("document.querySelector('.mobile-sdk-state')?.textContent?.includes('已安装')"))break;
  await sleep(180);
 }
 const state=JSON.parse(await evaluate("JSON.stringify({installed:document.querySelector('.mobile-sdk-state')?.textContent,action:document.querySelector('.mobile-sdk-actions button')?.textContent,disabled:document.querySelector('.mobile-sdk-actions button')?.disabled,visible:document.querySelector('.mobile-sdk-panel')?.getBoundingClientRect().height>80})"));
 console.log('IMAGE_UI='+JSON.stringify(state));
 assert.ok(state.installed?.includes('已安装'));
 assert.ok(state.action?.includes('创建')||state.action?.includes('启动'));
 assert.equal(state.disabled,false);
 assert.equal(state.visible,true);
 console.log('CUSTOM_ANDROID_IMAGES_UI=PASS');
 let deleteReady=false;
 for(let i=0;i<65;i++){deleteReady=await evaluate("document.querySelectorAll('.mobile-env-image-card .mobile-env-button-danger').length>0");if(deleteReady)break;await sleep(180)}
 assert.ok(deleteReady,'Installed Android image inventory did not load');
 const deleteButtons=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-env-image-card .mobile-env-button-danger')].map(button=>({text:button.textContent,disabled:button.disabled})))"));
 console.log('IMAGE_UNINSTALL_BUTTON_SNAPSHOT='+JSON.stringify(deleteButtons));
 assert.ok(deleteButtons.length>0&&deleteButtons.every(button=>button.text.includes('删除镜像')));
 assert.ok(deleteButtons.some(button=>button.disabled),'AVD-referenced images should block deletion');
 assert.ok(deleteButtons.some(button=>!button.disabled),'Unused images should allow deletion');
 console.log('IMAGE_UNINSTALL_BUTTONS=PASS TOTAL='+deleteButtons.length+' BLOCKED='+deleteButtons.filter(b=>b.disabled).length);
 const imageTitles=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-env-image-card')].map(card=>({title:card.querySelector('h3')?.textContent,api:card.querySelector('.mobile-env-api')?.textContent})))"));
 const versionNames={17:'Android 4.2',18:'Android 4.3',19:'Android 4.4',21:'Android 5.0',22:'Android 5.1',23:'Android 6.0',24:'Android 7.0',25:'Android 7.1',26:'Android 8.0',27:'Android 8.1',28:'Android 9',29:'Android 10',30:'Android 11',31:'Android 12',32:'Android 12L',33:'Android 13',34:'Android 14',35:'Android 15',36:'Android 16'};
 for(const item of imageTitles){const level=Number(/API\s+(\d+)/.exec(item.api)?.[1]);assert.equal(item.title,versionNames[level],`API ${level} must show the Android release instead of an API label`);}
 assert.ok(imageTitles.some(x=>x.title==='Android 16')&&imageTitles.some(x=>x.title==='Android 15')&&imageTitles.some(x=>x.title==='Android 11'));
 console.log('INSTALLED_IMAGE_VERSION_LABELS=PASS '+JSON.stringify(imageTitles));
 const imageFlavors=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-env-image-card')].map(card=>({title:card.querySelector('h3')?.textContent,items:[...card.querySelectorAll('.mobile-env-meta>span')].map(item=>item.textContent.trim())})))"));
 assert.ok(imageFlavors.every(item=>item.items.length===1),'Each image card should display the system image flavor only once');
 assert.ok(imageFlavors.every(item=>['AOSP','Google APIs','Google Play'].includes(item.items[0])),'Do not expose raw SDK flavor values');
 assert.ok(imageFlavors.some(item=>item.title==='Android 15'&&item.items[0]==='AOSP'),'Android 15 AOSP must be labeled correctly');
 assert.ok(imageTitles.some(item=>item.title==='Android 4.2'&&/API\s+17/.test(item.api||'')),'Official Android 4.2 API 17 image missing from JingCang inventory');
 assert.ok(imageFlavors.some(item=>item.title==='Android 4.2'&&item.items[0]==='Google APIs'),'Google legacy API 17 system image metadata must be displayed correctly');
 console.log('ANDROID42_OFFICIAL_IMAGE_IN_JINGCANG=PASS');
 console.log('INSTALLED_IMAGE_FLAVOR_LABELS=PASS '+JSON.stringify(imageFlavors));
 const selectedAndroid42=await evaluate("(()=>{const chip=[...document.querySelectorAll('.mobile-sdk-versions button')].find(button=>button.textContent?.includes('Android 4.2'));if(!chip)return false;chip.click();return true})()");
 assert.equal(selectedAndroid42,true,'Android 4.2 API 17 must appear in version selector');
 for(let i=0;i<30;i++){if(await evaluate("document.querySelector('.mobile-sdk-selection code')?.textContent==='system-images;android-17;default;x86'"))break;await sleep(160);}
 assert.equal(await evaluate("document.querySelector('.mobile-sdk-selection code')?.textContent"),'system-images;android-17;default;x86');
 assert.ok(await evaluate("document.querySelector('.mobile-sdk-state')?.textContent?.includes('已安装')"));
 assert.ok(await evaluate("document.querySelector('.mobile-sdk-selection strong')?.textContent?.includes('Google APIs')"));
 console.log('ANDROID42_SELECTED_INSTALLED_CATALOG=PASS');
 const creationState=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-env-image-card')].map(card=>({title:card.querySelector('h3')?.textContent,api:card.querySelector('.mobile-env-api')?.textContent,flavor:card.querySelector('.mobile-env-meta')?.textContent?.trim(),create:card.querySelector('.mobile-env-image-actions .mobile-env-button-primary')?.textContent?.trim(),createDisabled:card.querySelector('.mobile-env-image-actions .mobile-env-button-primary')?.disabled,unsupported:!!card.querySelector('.mobile-env-action-hint')})))"));
 const android15Aosp=creationState.find(card=>card.title==='Android 15'&&card.flavor==='AOSP');
 assert.ok(android15Aosp,'Android 15 AOSP image not installed');
 assert.equal(android15Aosp.unsupported,false,'Installed Android 15 AOSP must support AVD creation');
 assert.ok(android15Aosp.create?.includes('创建测试 AVD')||android15Aosp.create?.includes('测试 AVD 已创建'));
 assert.equal(creationState.filter(card=>card.api?.includes('x86')&&card.unsupported).length,0,'Installed x86/x86_64 images must not be blocked by API whitelist');
 console.log('ANDROID15_AOSP_AUTO_CREATE_AVAILABLE=PASS '+JSON.stringify(android15Aosp));
 const resizeId=++seq;
 const resized=new Promise(resolve=>jobs.set(resizeId,resolve));
 ws.send(JSON.stringify({id:resizeId,method:'Emulation.setDeviceMetricsOverride',params:{width:1600,height:1000,deviceScaleFactor:1,mobile:false}}));
 const resizeResponse=await resized;
 assert.equal(resizeResponse.error,undefined,'Unable to apply desktop viewport');
 await sleep(250);
 const cardLayout=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-env-image-card')].map(card=>{const box=card.getBoundingClientRect(),actions=card.querySelector('.mobile-env-image-actions'),warning=card.querySelector('.mobile-env-image-linked'),buttons=[...actions.querySelectorAll('button,.mobile-env-action-hint')];return {top:Math.round(box.top),actionY:actions.getBoundingClientRect().top,buttonsY:buttons.map(b=>b.getBoundingClientRect().top),warningBottom:warning?.getBoundingClientRect().bottom??null};}))"));
 const layoutRows=new Map();
 for(const card of cardLayout){const row=layoutRows.get(card.top)||[];row.push(card);layoutRows.set(card.top,row);assert.ok(card.warningBottom===null||card.warningBottom<card.actionY,'AVD usage message must appear before the buttons');}
 for(const row of layoutRows.values()){if(row.length<2)continue;for(const coordinate of ['actionY']){const values=row.map(card=>card[coordinate]);assert.ok(Math.max(...values)-Math.min(...values)<=1,'Image action buttons must align within each grid row');}for(let i=0;i<2;i++){const values=row.map(card=>card.buttonsY[i]);assert.ok(Math.max(...values)-Math.min(...values)<=1,'Action button '+i+' not aligned');}}
 console.log('INSTALLED_IMAGE_BUTTON_ALIGNMENT=PASS ROWS='+layoutRows.size);
 await evaluate("([...document.querySelectorAll('.mobile-env-image-card .mobile-env-button-danger')].find(button=>!button.disabled)).click()");
 let confirmation=false;
 for(let i=0;i<25;i++){confirmation=await evaluate("document.querySelector('[role=alertdialog]')?.textContent?.includes('确认卸载镜像')||false");if(confirmation)break;await sleep(150)}
 assert.ok(confirmation,'Uninstall requires a second confirmation');
 await evaluate("document.querySelector('[role=alertdialog] .confirm-dialog-actions .btn-secondary')?.click()");
 assert.equal(await evaluate("document.querySelector('[role=alertdialog]')===null"),true,'Cancel must close uninstall dialog');
 console.log('IMAGE_UNINSTALL_CONFIRM_CANCEL=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
