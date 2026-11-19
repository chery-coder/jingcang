import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {tmpdir} from 'node:os';
const exec=promisify(execFile);
const root='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const work=await mkdtemp(path.join(tmpdir(),'jc-toast-test-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--disable-extensions','--no-sandbox',
 '--remote-allow-origins=*','--remote-debugging-port=19712','--window-size=1400,950',
 '--user-data-dir='+path.join(work,'profile'),root+'/mobile'
],{windowsHide:true,stdio:'ignore'});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let page;
 for(let i=0;i<70;i++){
  try{page=(await fetch('http://127.0.0.1:19712/json/list').then(r=>r.json())).find(p=>p.type==='page'&&p.url.includes(':28088'));if(page)break;}catch{}
  await wait(150);
 }
 assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let seq=0;const jobs=new Map();
 ws.addEventListener('message',event=>{const m=JSON.parse(event.data),fn=jobs.get(m.id);if(fn){jobs.delete(m.id);fn(m)}});
 const js=expression=>new Promise(resolve=>{
  const id=++seq;jobs.set(id,resolve);
  ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
 }).then(x=>{if(x.result?.exceptionDetails)throw Error(x.result.exceptionDetails.text);return x.result?.result?.value});
 const until=async(expression,count=65)=>{
  for(let i=0;i<count;i++){if(await js(expression))return true;await wait(180);}
  return false;
 };
 assert.ok(await until('Boolean(document.querySelector("#root"))'));
 const auth="(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:"+JSON.stringify(password)+"})});return r.status})()";
 assert.equal(await js(auth),200);
 await js("location.assign('/mobile')");
 assert.ok(await until("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('会话管理'));if(!b)return false;b.click();return true})()"));
 assert.ok(await until("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('连接画面'));if(!b)return false;b.click();return true})()"));
 await js("(()=>{window.__mockApps='ok';const original=window.fetch.bind(window);window.fetch=(url,opts)=>{const u=typeof url==='string'?url:url?.url||'';if(/\\/api\\/v1\\/mobile\\/sessions\\/[^/]+\\/apps$/.test(u)){const bad=window.__mockApps==='error';return Promise.resolve(new Response(JSON.stringify(bad?{success:false,error:{message:'模拟失败'}}:{success:true,data:{packages:[]}}),{status:bad?503:200,headers:{'Content-Type':'application/json'}}))}return original(url,opts)}})()");
 const refresh="(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent?.includes('刷新 App'));if(!b)return false;b.click();return true})()";
 assert.equal(await js(refresh),true);
 assert.ok(await until("document.querySelector('.mobile-notice-success')?.textContent?.includes('已加载')"));
 console.log('MOBILE_SUCCESS_VISIBLE=PASS');
 await wait(3900);
 assert.equal(await js("Boolean(document.querySelector('.mobile-notice'))"),false,'Success toast stayed visible beyond 3.5s');
 console.log('MOBILE_SUCCESS_AUTODISMISS=PASS');
 await js("window.__mockApps='error'");
 assert.equal(await js(refresh),true);
 assert.ok(await until("document.querySelector('.mobile-notice-error')?.textContent?.includes('模拟失败')"));
 await wait(4000);
 assert.equal(await js("Boolean(document.querySelector('.mobile-notice-error'))"),true,'Error toast disappeared before readable timeout');
 console.log('MOBILE_ERROR_REMAINS_READABLE=PASS');
 await wait(4400);
 assert.equal(await js("Boolean(document.querySelector('.mobile-notice'))"),false,'Error toast did not disappear');
 assert.equal(await js("Boolean(document.querySelector('.mobile-error'))"),false,'Error toast reappeared as permanent banner');
 console.log('MOBILE_ERROR_AUTODISMISS_NO_STICKY_BANNER=PASS');
 await js("window.__mockApps='ok'");
 await js(refresh);
 assert.ok(await until("Boolean(document.querySelector('.mobile-notice-success'))"));
 await wait(1600);
 await js(refresh);
 await wait(2300);
 assert.equal(await js("Boolean(document.querySelector('.mobile-notice-success'))"),true,'Older notification timer cleared newer message');
 console.log('MOBILE_NEW_TOAST_SURVIVES_OLD_TIMEOUT=PASS');
 await js("document.querySelector('.mobile-notice button[aria-label=\"关闭提示\"]').click()");
 assert.equal(await js("Boolean(document.querySelector('.mobile-notice'))"),false);
 console.log('MOBILE_MANUAL_CLOSE=PASS');
 await js("location.assign('/admin')");
 assert.ok(await until("Boolean([...document.querySelectorAll('button')].find(b=>b.textContent?.includes('手动执行会话与产物清理')))",100));
 await js("(()=>{window.__cleanupMode='ok';const original=window.fetch.bind(window);window.fetch=(url,opts)=>{const u=typeof url==='string'?url:url?.url||'';if(u==='/api/v1/admin/cleanup'&&opts?.method==='POST'){const bad=window.__cleanupMode==='error';return Promise.resolve(new Response(JSON.stringify(bad?{success:false,error:{message:'模拟管理错误'}}:{success:true,data:{expiredCount:0,idleTerminatedCount:0,cleanedArtifacts:0}}),{status:bad?500:200,headers:{'Content-Type':'application/json'}}))}return original(url,opts)}})()");
 const cleanup="(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent?.includes('手动执行会话与产物清理'));if(!b)return false;b.click();return true})()";
 assert.equal(await js(cleanup),true);
 assert.ok(await until("Boolean([...document.querySelectorAll('span')].find(s=>s.textContent?.includes('清理完成！')))"));
 console.log('ADMIN_SUCCESS_VISIBLE=PASS');
 await wait(3900);
 assert.equal(await js("Boolean([...document.querySelectorAll('span')].find(s=>s.textContent?.includes('清理完成！')))"),false);
 console.log('ADMIN_SUCCESS_AUTODISMISS=PASS');
 await js("window.__cleanupMode='error'");
 assert.equal(await js(cleanup),true);
 assert.ok(await until("Boolean([...document.querySelectorAll('span')].find(s=>s.textContent?.includes('模拟管理错误')))"));
 await wait(8500);
 assert.equal(await js("Boolean([...document.querySelectorAll('span')].find(s=>s.textContent?.includes('模拟管理错误')))"),false);
 console.log('ADMIN_ERROR_AUTODISMISS=PASS');
 console.log('TOAST_AUTODISMISS_BROWSER_E2E=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
