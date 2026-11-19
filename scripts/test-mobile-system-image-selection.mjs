import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import path from 'node:path';
const exec=promisify(execFile),root='http://127.0.0.1:28088',port=19581;
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const work=await mkdtemp(path.join(tmpdir(),'jc-image-selection-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
 '--no-sandbox','--remote-allow-origins=*','--remote-debugging-port='+port,
 '--user-data-dir='+path.join(work,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<65;i++){
  try{page=(await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json())).find(x=>x.type==='page'&&x.url.includes(':28088'));if(page)break}catch{}
  await sleep(150);
 }
 assert.ok(page,'Headless Chrome unavailable');
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 const jobs=new Map();let seq=0;
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(event.data),resolve=jobs.get(msg.id);
  if(resolve){jobs.delete(msg.id);resolve(msg);}
 });
 async function evaluate(expression){
  const id=++seq;
  const promise=new Promise(resolve=>jobs.set(id,resolve));
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
  const response=await promise;
  if(response.result?.exceptionDetails)throw Error(JSON.stringify(response.result.exceptionDetails));
  return response.result?.result?.value;
 }
 async function until(expression,label,tries=55){
  for(let i=0;i<tries;i++){
   if(await evaluate(expression))return;
   await sleep(180);
  }
  throw Error('Timed out: '+label);
 }
 await until("!!document.querySelector('#root')",'App root');
 const loginStatus=await evaluate("(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()");
 assert.equal(loginStatus,200,'Login failed');
 await evaluate("location.assign('/mobile')");
 await until("!![...document.querySelectorAll('.mobile-tab')].find(b=>b.textContent?.includes('运行环境'))",'Environment tab');
 const installed=await evaluate("(()=>{window.__mockDownloadState={status:'downloading',packageId:'system-images;android-36;google_apis;x86_64',progress:12,message:'正在下载'};window.__mockDownloadReads=0;window.__mockDownloadPosts=0;const previous=window.fetch.bind(window);window.fetch=(input,init)=>{const url=typeof input==='string'?input:input?.url||'';if(url==='/api/v1/mobile/system-images/download'){if(init?.method==='POST'){window.__mockDownloadPosts++;return Promise.resolve(new Response('{}',{status:409}))}window.__mockDownloadReads++;return Promise.resolve(new Response(JSON.stringify({success:true,data:{download:window.__mockDownloadState}}),{status:200,headers:{'Content-Type':'application/json'}}));}return previous(input,init)};[...document.querySelectorAll('.mobile-tab')].find(b=>b.textContent?.includes('运行环境')).click();return true})()");
 assert.equal(installed,true);
 await until("!!document.querySelector('.mobile-sdk-progress')&&document.querySelector('.mobile-sdk-progress')?.textContent?.includes('12%')",'Selected Android 16 progress');
 let state=JSON.parse(await evaluate("JSON.stringify({image:document.querySelector('.mobile-sdk-selection code')?.textContent,progress:document.querySelector('.mobile-sdk-progress')?.textContent,background:document.querySelector('.mobile-sdk-background-download')?.textContent||null,action:document.querySelector('.mobile-sdk-actions button')?.textContent,disabled:document.querySelector('.mobile-sdk-actions button')?.disabled})"));
 assert.equal(state.image,'system-images;android-36;google_apis;x86_64');
 assert.ok(state.progress.includes('12%'));assert.equal(state.background,null);if(state.action?.includes('下载'))assert.equal(state.disabled,true);
 console.log('SELECTED_ANDROID16_PROGRESS=PASS',JSON.stringify(state));
 await evaluate("([...document.querySelectorAll('.mobile-sdk-versions button')].find(b=>b.textContent?.includes('Android 15'))).click()");
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent?.includes('android-35')",'Android 15 chosen');
 state=JSON.parse(await evaluate("JSON.stringify({image:document.querySelector('.mobile-sdk-selection code')?.textContent,progress:document.querySelector('.mobile-sdk-progress')?.textContent||null,background:document.querySelector('.mobile-sdk-background-download')?.textContent||null,action:document.querySelector('.mobile-sdk-actions button')?.textContent,disabled:document.querySelector('.mobile-sdk-actions button')?.disabled})"));
 assert.equal(state.progress,null,'Wrong download progress shown under another image');
 assert.ok(state.background?.includes('Android 16')&&state.background?.includes('12%'));
 if(state.action?.includes('下载')){assert.equal(state.disabled,true,'Concurrent download should be disabled');assert.ok(state.action?.includes('其他镜像下载中'));}
 console.log('OTHER_VERSION_NO_MISLEADING_PROGRESS=PASS',JSON.stringify(state));
 await evaluate("([...document.querySelectorAll('.mobile-sdk-versions button')].find(b=>b.textContent?.includes('Android 9 '))).click()");
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent?.includes('android-28')",'Available Android 9 version chosen');
 state=JSON.parse(await evaluate("JSON.stringify({installed:document.querySelector('.mobile-sdk-state')?.textContent,action:document.querySelector('.mobile-sdk-actions button')?.textContent,disabled:document.querySelector('.mobile-sdk-actions button')?.disabled,progress:!!document.querySelector('.mobile-sdk-progress')})"));
 assert.ok(state.installed?.includes('可下载'),'Expected Android 9 to remain uninstalled');
 assert.ok(state.action?.includes('其他镜像下载中'),'Concurrent image action should explain unavailable state');
 assert.equal(state.disabled,true,'Uninstalled image cannot queue another download while a job is active');
 assert.equal(state.progress,false,'Old job progress must not be attributed to Android 9');
 console.log('CONCURRENT_DOWNLOAD_UI_GUARD=PASS',JSON.stringify(state));
 await evaluate("document.querySelector('.mobile-sdk-background-download button')?.click()");
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent==='system-images;android-36;google_apis;x86_64'",'Return to downloading image');
 assert.equal(await evaluate("!!document.querySelector('.mobile-sdk-progress')&&document.querySelector('.mobile-sdk-background-download')===null"),true);
 console.log('RETURN_TO_DOWNLOAD_TASK=PASS');
 const play=await evaluate("(()=>{const b=[...document.querySelectorAll('.mobile-sdk-options button')].find(b=>b.textContent?.trim()==='Google Play');if(!b)return false;b.click();return true})()");
 assert.ok(play,'Google Play option absent');
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent?.includes('google_apis_playstore')",'Switch flavor');
 assert.equal(await evaluate("document.querySelector('.mobile-sdk-progress')===null&&!!document.querySelector('.mobile-sdk-background-download')"),true);
 console.log('DIFFERENT_FLAVOR_NO_MISLEADING_PROGRESS=PASS');
 await evaluate("([...document.querySelectorAll('.mobile-sdk-versions button')].find(b=>b.textContent?.includes('Android 15'))).click()");
 await until("document.querySelector('.mobile-sdk-selection code')?.textContent?.includes('android-35')",'Switch for failed test');
 await evaluate("(()=>{window.__mockDownloadState={status:'failed',packageId:'system-images;android-36;google_apis;x86_64',progress:12,message:'模拟下载失败（仅测试）'};return true})()");
 await until("!document.querySelector('.mobile-sdk-background-download')&&!document.querySelector('.mobile-sdk-actions button')?.disabled",'Failed job clears global lock',40);
 assert.equal(await evaluate("document.querySelector('.mobile-sdk-panel')?.textContent?.includes('模拟下载失败')"),false,'Other selection should not show failure belonging to another image');
 assert.equal(await evaluate('window.__mockDownloadPosts'),0);
 console.log('FAILED_JOB_SCOPED_TO_ORIGINAL_VERSION=PASS');
 await evaluate("([...document.querySelectorAll('.mobile-sdk-versions button')].find(b=>b.textContent?.includes('Android 16'))).click()");
 await until("document.querySelector('.mobile-sdk-panel')?.textContent?.includes('模拟下载失败')",'Original image shows error');
 console.log('ORIGINAL_VERSION_FAILURE_FEEDBACK=PASS');
 console.log('ANDROID_IMAGE_TASK_SCOPING_E2E=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
