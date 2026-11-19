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

 let rows=[];
 for(let i=0;i<55;i++){
  rows=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-device-card')].map(c=>{const rect=e=>{const r=e.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),width:Math.round(r.width),height:Math.round(r.height)}};const buttons=[...c.querySelectorAll('.mobile-device-actions button')];return {title:c.querySelector('h3')?.textContent,card:rect(c),head:rect(c.querySelector('h3')),description:rect(c.querySelector('.mobile-device-description')),state:rect(c.querySelector('.mobile-device-state')),buttons:buttons.map(rect)}}))"));
  if(rows.length>=3)break;
  await sleep(180);
 }
 assert.ok(rows.length>=3,'Need at least 3 device cards');
 const check=(items,label)=>{
  const byRow=new Map();
  for(const card of items){
   assert.equal(card.buttons.length,2);
   assert.ok(Math.abs(card.buttons[0].top-card.buttons[1].top)<=1);
   assert.ok(Math.abs(card.buttons[0].width-card.buttons[1].width)<=2);
   assert.ok(Math.abs(card.buttons[0].height-card.buttons[1].height)<=1);
   const key=card.card.top;
   if(!byRow.has(key))byRow.set(key,[]);
   byRow.get(key).push(card);
  }
  for(const group of byRow.values()){
   for(const key of ['head','description','state']){
    assert.ok(Math.max(...group.map(x=>x[key].top))-Math.min(...group.map(x=>x[key].top))<=1,key+' row misalignment');
   }
   assert.ok(Math.max(...group.map(x=>x.buttons[0].top))-Math.min(...group.map(x=>x.buttons[0].top))<=1,'Action buttons do not align');
  }
  console.log(label+'_ALIGNED=PASS CARDS='+items.length+' ROWS='+byRow.size);
 };
 check(rows,'DESKTOP');
 await sleep(220);
 await new Promise(resolve=>{const id=++seq;jobs.set(id,resolve);ws.send(JSON.stringify({id,method:'Emulation.setDeviceMetricsOverride',params:{width:390,height:844,deviceScaleFactor:1,mobile:true}}))});
 await sleep(420);
 const mobile=JSON.parse(await evaluate("JSON.stringify([...document.querySelectorAll('.mobile-device-card')].map(c=>{const rect=e=>{const r=e.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),width:Math.round(r.width),height:Math.round(r.height)}};const buttons=[...c.querySelectorAll('.mobile-device-actions button')];return {title:c.querySelector('h3')?.textContent,card:rect(c),head:rect(c.querySelector('h3')),description:rect(c.querySelector('.mobile-device-description')),state:rect(c.querySelector('.mobile-device-state')),buttons:buttons.map(rect)}}))"));
 check(mobile,'MOBILE');
 console.log('DEVICE_CARD_ALIGNMENT=PASS');
}finally{
 ws?.close();
 await exec('taskkill',['/PID',String(chrome.pid),'/T','/F'],{windowsHide:true}).catch(()=>{});
 await rm(work,{recursive:true,force:true}).catch(()=>{});
}
