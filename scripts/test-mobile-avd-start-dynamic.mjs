import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

const root='http://127.0.0.1:28088';
const env=await fs.readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password,'Local development authentication unavailable');
const auth=await fetch(root+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})});
assert.equal(auth.status,200);
const cookies=auth.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
const request=async(endpoint,method='GET')=>{
 const response=await fetch(root+endpoint,{method,headers:{Cookie:cookies,'Content-Type':'application/json'},body:method==='POST'?'{}':undefined,signal:AbortSignal.timeout(30000)});
 const payload=await response.json();
 return {status:response.status,data:payload};
};
const before=await request('/api/v1/mobile/profiles');
assert.equal(before.status,200);
const target='JingCang_Test_API27_x86';
const profile=before.data.data.profiles.find(p=>p.id===target);
assert.ok(profile,'Test AVD does not exist');
assert.equal(profile.lifecycle,null,'Refuse to start an already-running AVD');
const previous=execFileSync('adb',['devices'],{encoding:'utf8'});
assert.match(previous,/emulator-5554\s+device/);
assert.match(previous,/emulator-5580\s+device/);
let serial=null;
try{
 const started=await request('/api/v1/mobile/profiles/'+target+'/start','POST');
 console.log('START_HTTP='+started.status+' RESPONSE='+JSON.stringify(started.data));
 assert.equal(started.status,202,'New emulator start was rejected');
 serial=started.data.data?.serial;
 assert.match(serial||'',/^emulator-(?:55[8-9][2468]|56[01][02468])$/);
 assert.notEqual(serial,'emulator-5580');
 console.log('PORT_CONFLICT_FIXED=PASS SERIAL='+serial);
 let ready=false;
 for(let i=0;i<48;i++){
  await new Promise(resolve=>setTimeout(resolve,2500));
  const profiles=await request('/api/v1/mobile/profiles');
  const live=profiles.data.data?.profiles?.find(p=>p.id===target);
  if(i%6===0)console.log('BOOT_PROGRESS='+JSON.stringify(live?.lifecycle));
  if(live?.lifecycle?.status==='ready'){
   ready=true;console.log('NEW_AVD_READY=PASS SERIAL='+live.lifecycle.serial);
   break;
  }
  if(['failed','timeout'].includes(live?.lifecycle?.status))throw Error('AVD start failed: '+JSON.stringify(live.lifecycle));
 }
 if(!ready)throw Error('AVD did not become ready within 120s');
}finally{
 if(serial){
  const stop=await request('/api/v1/mobile/profiles/'+target+'/stop','POST');
  console.log('TEST_AVD_STOP_HTTP='+stop.status+' DATA='+JSON.stringify(stop.data));
  assert.equal(stop.status,200,'Could not stop test emulator');
  await new Promise(resolve=>setTimeout(resolve,4500));
 }
 const after=execFileSync('adb',['devices'],{encoding:'utf8'});
 assert.match(after,/emulator-5554\s+device/);
 assert.match(after,/emulator-5580\s+device/);
 console.log('PREEXISTING_AVDS_UNCHANGED=PASS');
}
