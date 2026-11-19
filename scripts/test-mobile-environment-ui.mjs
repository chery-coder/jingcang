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
 let state;
 for(let i=0;i<70;i++){
  state=JSON.parse(await evaluate("JSON.stringify({images:document.querySelectorAll('.mobile-env-image-card').length,avds:document.querySelectorAll('.mobile-env-avd-card').length,hidden:![...document.querySelectorAll('.mobile-tab')].some(b=>b.textContent?.includes('厂商机型')),states:[...document.querySelectorAll('.mobile-env-state')].map(e=>e.textContent?.trim()),buttons:[...document.querySelectorAll('.mobile-env-avd-actions button')].map(b=>({text:b.textContent?.trim(),disabled:b.disabled})),alreadyCreated:[...document.querySelectorAll('.mobile-env-image-card button')].filter(b=>b.disabled&&b.textContent?.includes('已创建')).length,portWarning:document.querySelector('.mobile-env-port-warning')?.textContent,android44Card:[...document.querySelectorAll('.mobile-env-image-card')].some(x=>x.textContent?.includes('Android 4.4')&&x.textContent?.includes('测试 AVD 已创建')),android44Avd:[...document.querySelectorAll('.mobile-env-avd-card')].some(x=>x.textContent?.includes('JingCang_Test_API19_x86')),errors:[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent)})"));
  if(state.images>=5&&state.avds>=8)break;
  await sleep(200);
 }
 console.log('ENVIRONMENT_UI='+JSON.stringify(state));
 assert.ok(state.images>=5,'Installed image cards missing');
 assert.ok(state.avds>=8,'AVD cards missing');
 assert.equal(state.hidden,true,'OEM tab is still visible');
 assert.ok(state.states.every(s=>!/(external|starting|ready|timeout|stopped|failed)/.test(s)),'Raw English lifecycle state remains');
 assert.ok(state.states.includes('外部进程运行'),'External AVD state not translated');
 assert.ok(state.buttons.some(b=>b.text==='启动'),'Start button missing');
 assert.ok(state.buttons.some(b=>b.text==='删除'),'Delete button missing');
 assert.ok(state.alreadyCreated>=4,'Duplicate AVD create buttons should be disabled');
 assert.ok(state.android44Card&&state.android44Avd,'Android 4.4 installed image and created AVD must both appear');
 assert.ok(state.portWarning?.includes('本机正在运行'),'Resource capacity explanation must appear');
 assert.ok(state.buttons.some(b=>b.text==='启动'&&!b.disabled),'Other AVDs should be startable even when emulator-5580 is in use');
 assert.ok(state.buttons.some(b=>b.text==='删除'&&!b.disabled),'Stopped test AVD delete should remain available');
 assert.deepEqual(state.errors,[]);
 const groups=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-env-version-group')].map(g=>({label:g.querySelector('summary')?.textContent?.trim(),open:g.open,names:[...g.querySelectorAll('.mobile-env-avd-title h3')].map(x=>x.textContent?.trim())})))"));
 console.log('AVD_VERSION_GROUPS='+JSON.stringify(groups));
 const android7=groups.find(g=>g.label?.includes('Android 7.0'));
 assert.ok(android7,'Android 7.0 group missing');
 assert.equal(android7.open,false,'Multiple AVDs should be collapsed as one version');
 assert.equal(android7.names.length,2);
 assert.ok(android7.label.includes('2 个独立实例'));
 assert.ok(android7.label.includes('2 个运行中'));
 assert.deepEqual(new Set(android7.names),new Set(['Android_7_0_API24','JingCang_Test_API24_x86']));
 const expanded=JSON.parse(await evaluate("JSON.stringify((()=>{const g=[...document.querySelectorAll('.mobile-env-version-group')].find(x=>x.querySelector('summary')?.textContent?.includes('Android 7.0'));g.open=true;return {open:g.open,visible:g.querySelector('.mobile-env-avd-grid').getBoundingClientRect().height>50,names:[...g.querySelectorAll('.mobile-env-avd-card')].map(x=>x.textContent)}})())"));
 assert.ok(expanded.open&&expanded.visible,'Android 7.0 group cannot expand');
 assert.ok(expanded.names.some(x=>x.includes('emulator-5580')));
 assert.ok(expanded.names.some(x=>x.includes('emulator-5582')));
 console.log('ANDROID7_GROUP_EXPANDS_WITH_BOTH_SERIALS=PASS');
 await sleep(11000);
 const remainsOpen=await evaluate("(()=>[...document.querySelectorAll('.mobile-env-version-group')].find(x=>x.querySelector('summary')?.textContent?.includes('Android 7.0'))?.open)()");
 assert.equal(remainsOpen,true,'Refreshing environment should preserve expanded group');
 console.log('AVD_GROUP_REMAINS_OPEN_AFTER_REFRESH=PASS');
 console.log('MOBILE_ENVIRONMENT_UI=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
