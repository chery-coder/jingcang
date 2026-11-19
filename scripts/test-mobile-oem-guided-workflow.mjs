import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile),port=19645,url='http://127.0.0.1:28088/mobile';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const work=await mkdtemp(path.join(tmpdir(),'jc-oem-guided-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
 '--no-sandbox','--remote-allow-origins=*','--remote-debugging-port='+port,
 '--user-data-dir='+path.join(work,'profile'),url
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try{
 let page;
 for(let i=0;i<100;i++){
  try{page=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break;}catch{}
  await sleep(170);
 }
 assert.ok(page,'Chrome debugging unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const pending=new Map();
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}});
 async function evaluate(expression){
  const id=++seq,done=new Promise(resolve=>pending.set(id,resolve));
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
  const msg=await done;
  if(msg.result?.exceptionDetails)throw Error(JSON.stringify(msg.result.exceptionDetails));
  return msg.result?.result?.value;
 }
 async function until(expr,label,tries=100){
  for(let i=0;i<tries;i++){if(await evaluate(expr))return;await sleep(200);}
  throw Error('Timeout '+label);
 }
 const pick=async index=>{
  await evaluate("document.querySelectorAll('.mobile-oem-goal')["+index+"].click()");
  await until("document.querySelectorAll('.mobile-oem-goal[aria-pressed=true]').length===1&&document.querySelectorAll('.mobile-oem-goal')["+index+"].getAttribute('aria-pressed')==='true'",'selection '+index);
 };
 await until("!!document.querySelector('#root')",'React');
 const login=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(login,200);
 await evaluate("location.assign('/mobile')");
 await until("document.querySelectorAll('.mobile-tab').length>=5",'Mobile page');
 await evaluate("([...document.querySelectorAll('.mobile-tab')].find(x=>x.textContent.includes('厂商机型'))).click()");
 await until("document.querySelectorAll('.mobile-oem-goal').length===4",'OEM task chooser');
 assert.equal(await evaluate("document.querySelectorAll('.mobile-oem-goal[aria-pressed=true]').length"),1);
 assert.equal(await evaluate("document.querySelector('.mobile-oem-goal[aria-pressed=true]')?.textContent?.includes('Pixel')"),true);
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-quickstart')"),true);
 assert.equal(await evaluate("!!document.querySelector('.mobile-galaxy-panel')||!!document.querySelector('.mobile-oem-model-results')||!!document.querySelector('.mobile-oem-browser-detect')"),false);
 await until("document.querySelector('.mobile-oem-quickstart-field select option')?.value?.startsWith('system-images;')",'Installed Android catalog');
 const installed=JSON.parse(await evaluate("JSON.stringify({options:[...document.querySelectorAll('.mobile-oem-quickstart-field select option')].map(x=>({name:x.textContent,id:x.value})),actions:[...document.querySelectorAll('.mobile-oem-quickstart-actions button')].map(x=>({label:x.textContent,disabled:x.disabled}))})"));
 assert.ok(installed.options.every(x=>!x.id.includes('arm64')));
 assert.ok(installed.actions.length===3);
 assert.ok(installed.actions[0].label.includes('Pixel')||installed.actions[0].label.includes('设备池'));
 console.log('DEFAULT_PIXEL_EMULATOR_GUIDED_FLOW=PASS '+JSON.stringify({count:installed.options.length,actions:installed.actions}));
 await pick(1);
 await until("!!document.querySelector('.mobile-galaxy-panel')",'Galaxy panel');
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-quickstart')||!!document.querySelector('.mobile-oem-model-results')"),false);
 assert.ok(await evaluate("document.querySelectorAll('.mobile-galaxy-vendor').length>=5"));
 console.log('GALAXY_SKIN_WORKFLOW_SEPARATE=PASS');
 await pick(2);
 await until("!!document.querySelector('.mobile-oem-model-results')",'Firmware panel');
 assert.equal(await evaluate("!!document.querySelector('.mobile-galaxy-panel')||!!document.querySelector('.mobile-oem-browser-detect')||!!document.querySelector('.mobile-oem-quickstart')"),false);
 await until("document.querySelectorAll('.mobile-oem-model-item').length>0",'Firmware models');
 console.log('TRUE_DEVICE_FIRMWARE_DIRECTORY_SEPARATE=PASS');
 await pick(3);
 await until("!!document.querySelector('.mobile-oem-browser-detect')",'Browser test panel');
 assert.equal(await evaluate("!!document.querySelector('.mobile-oem-model-results')||!!document.querySelector('.mobile-galaxy-panel')"),false);
 const align=JSON.parse(await evaluate("JSON.stringify((()=>{const btn=document.querySelector('.mobile-oem-browser-detect');const svg=btn?.querySelector('svg');const text=[...btn.childNodes].find(n=>n.nodeType===3);if(!btn||!svg||!text)return null;const range=document.createRange();range.selectNode(text);const a=svg.getBoundingClientRect(),b=range.getBoundingClientRect();const css=getComputedStyle(btn);return {display:css.display,alignItems:css.alignItems,gap:css.gap,delta:Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2),disabled:btn.disabled};})())"));
 assert.ok(align,'Browser button or icon missing');
 assert.equal(align.display,'inline-flex');
 assert.equal(align.alignItems,'center');
 assert.ok(align.delta<3,'Browser detection icon is vertically misaligned');
 console.log('BROWSER_TEST_ICON_TEXT_ALIGNMENT=PASS '+JSON.stringify(align));
 await pick(0);
 await until("!!document.querySelector('.mobile-oem-quickstart')",'Return Pixel');
 // Intercept the two writes: verify the real UI request sequence without creating an AVD.
 const installedImage=await evaluate("document.querySelector('.mobile-oem-quickstart-field select')?.value");
 assert.ok(installedImage?.startsWith('system-images;'));
 await evaluate(await readFile(new URL('./test-mobile-oem-create-mock.js',import.meta.url),'utf8'));
 await evaluate("([...document.querySelectorAll('.mobile-header-actions button')].find(x=>x.textContent?.includes('刷新数据'))).click()");
 await until("[...document.querySelectorAll('.mobile-oem-quickstart-actions button')].some(x=>x.textContent?.includes('创建并启动 Pixel AVD'))",'Pixel AVD mock creation state');
 await evaluate("document.querySelector('.mobile-oem-quickstart-actions .btn-primary').click()");
 await until("window.__oemWriteRequests?.length===2&&document.querySelector('.mobile-oem-quickstart .mobile-oem-status')?.textContent?.includes('已向 Windows Agent')",'AVD create + start call chain');
 const requests=JSON.parse(await evaluate("JSON.stringify(window.__oemWriteRequests)"));
 assert.equal(requests[0].url,'/api/v1/mobile/profiles/create');
 assert.equal(requests[0].body.imageId,installedImage);
 assert.equal(requests[0].body.apiLevel,Number(installedImage.split(';')[1].slice('android-'.length)));
 assert.ok(requests[1].url.endsWith('/start'));
 assert.ok(requests[1].url.includes('JingCang_Test_API'+requests[0].body.apiLevel));
 console.log('PIXEL_AVD_CREATE_START_REQUEST_CHAIN=PASS '+JSON.stringify(requests));
 await evaluate("window.fetch=window.__savedFetch;delete window.__savedFetch;delete window.__oemWriteRequests");
 await evaluate("([...document.querySelectorAll('.mobile-oem-quickstart-actions button')].find(b=>b.textContent.includes('镜像下载'))).click()");
 await until("[...document.querySelectorAll('.mobile-tab.active')].some(x=>x.textContent.includes('运行环境'))",'Download navigation');
 assert.ok(await evaluate("!!document.querySelector('.mobile-sdk-panel')"));
 console.log('PIXEL_IMAGE_DOWNLOAD_NAVIGATION=PASS');
 console.log('OEM_GUIDED_WORKFLOW_BROWSER_E2E=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
