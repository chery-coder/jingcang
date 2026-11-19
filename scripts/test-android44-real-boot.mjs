import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root='http://127.0.0.1:28088';
const id='JingCang_Test_API19_x86';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const auth=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})});
assert.equal(auth.status,200);
const cookie=auth.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
const request=async(route,method='GET')=>{
 const response=await fetch(root+route,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:method==='POST'?'{}':undefined,signal:AbortSignal.timeout(40000)});
 const text=await response.text();let data;
 try{data=JSON.parse(text)}catch{throw Error('Non-JSON response HTTP '+response.status+' '+text.slice(0,100))}
 return {status:response.status,data};
};
const before=execFileSync('adb',['devices'],{encoding:'utf8'});
const oldSerials=[...before.matchAll(/^(emulator-\d{4,5})\s+device/gm)].map(x=>x[1]);
console.log('PREEXISTING_DEVICES='+oldSerials.join(','));
assert.ok(oldSerials.length>=2,'Expected existing simulators');
let serial=null;let started=false;
try{
 const capacity=await request('/api/v1/mobile/profiles');
 assert.ok(capacity.data.data.capacity.allowed,'Resource capacity did not authorize test');
 const result=await request('/api/v1/mobile/profiles/'+id+'/start','POST');
 console.log('ANDROID44_START_HTTP='+result.status+' '+JSON.stringify(result.data));
 assert.equal(result.status,202);
 serial=result.data.data?.serial;
 assert.match(serial||'',/^emulator-\d{4,5}$/);
 assert.ok(!oldSerials.includes(serial),'Cannot start on existing emulator serial');
 started=true;
 let ready=false;
 for(let i=0;i<60;i++){
  await new Promise(resolve=>setTimeout(resolve,2500));
  const p=await request('/api/v1/mobile/profiles');
  const profile=p.data.data?.profiles?.find(x=>x.id===id);
  const state=profile?.lifecycle?.status||'absent';
  if(i%6===0||['ready','failed','timeout'].includes(state))console.log('ANDROID44_BOOT_PROGRESS='+state+' SERIAL='+profile?.lifecycle?.serial+' STEP='+i);
  if(state==='ready'){
   const version=execFileSync('adb',['-s',serial,'shell','getprop','ro.build.version.release'],{encoding:'utf8',timeout:15000}).trim();
   const api=execFileSync('adb',['-s',serial,'shell','getprop','ro.build.version.sdk'],{encoding:'utf8',timeout:15000}).trim();
   console.log('ANDROID44_BOOT_VERSION='+version+' API='+api);
   assert.equal(api,'19');
   assert.match(version,/^4\.4/);
   console.log('ANDROID44_REAL_BOOT=PASS');
   ready=true;break;
  }
  if(state==='failed'||state==='timeout')throw Error('Android 4.4 emulator failed '+JSON.stringify(profile.lifecycle));
 }
 if(!ready)throw Error('Android 4.4 did not finish boot in time');
}finally{
 if(started&&serial){
  const end=await request('/api/v1/mobile/profiles/'+id+'/stop','POST');
  console.log('ANDROID44_STOP_HTTP='+end.status+' '+JSON.stringify(end.data));
  if(end.status!==200)console.error('ANDROID44_STOP_NEEDS_CHECK');
  await new Promise(resolve=>setTimeout(resolve,4000));
 }
 const after=execFileSync('adb',['devices'],{encoding:'utf8'});
 const lost=oldSerials.filter(s=>!new RegExp('^'+s+'\\s+device','m').test(after));
 if(lost.length)throw Error('Previously online emulators changed: '+lost.join(','));
 console.log('PREEXISTING_DEVICES_PRESERVED=PASS');
}
