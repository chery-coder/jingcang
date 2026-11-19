import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const url='http://127.0.0.1:28088',env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password);
const path='/api/v1/mobile/oem';
async function call(endpoint,cookie,method='GET',body){
 const response=await fetch(url+path+endpoint,{
  method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},
  body:body===undefined?undefined:JSON.stringify(body)
 });
 return {status:response.status,body:await response.json()};
}
const guest=await call('/skins');
assert.equal(guest.status,401);
const guestCreate=await call('/avds/create',null,'POST',{modelId:'galaxy-a55',imageId:'system-images;android-35;default;x86_64'});
assert.equal(guestCreate.status,401);
console.log('VENDOR_SKIN_AUTH_REQUIRED=PASS');
const login=await fetch(url+'/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})});
assert.equal(login.status,200);
const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
const skins=await call('/skins',cookie);
assert.equal(skins.status,200);
const models=skins.body.data?.models;
assert.equal(models?.length,4);
assert.ok(models.every(x=>x.sourceUrl.startsWith('https://developer.samsung.com/')));
console.log('VERIFIED_SAMSUNG_MODELS=PASS '+JSON.stringify(models.map(m=>({id:m.id,installed:m.installed}))));
const invalid=await call('/avds/create',cookie,'POST',{modelId:'invalid-galaxy',imageId:'system-images;android-35;default;x86_64'});
assert.equal(invalid.status,400);
const invalidZip=await call('/skins/import',cookie,'POST',{modelId:'galaxy-a55',base64:'Tm90IGEgWklQ'});
assert.equal(invalidZip.status,400);
console.log('OEM_SKIN_INVALID_ARCHIVE_REJECTED=PASS');
const a55=models.find(x=>x.id==='galaxy-a55');
if(!a55.installed){
 const noSkin=await call('/avds/create',cookie,'POST',{modelId:'galaxy-a55',imageId:'system-images;android-35;default;x86_64'});
 assert.equal(noSkin.status,409);
 assert.equal(noSkin.body.error?.error,'GALAXY_SKIN_NOT_IMPORTED');
 console.log('OEM_SKIN_REQUIRED_BEFORE_AVD=PASS');
}
const oemCatalog=await fetch(url+'/api/v1/mobile/oem-catalog',{headers:{Cookie:cookie}});
assert.equal(oemCatalog.status,200);
const data=await oemCatalog.json();
assert.ok(data.data.manufacturers.length>=10);
console.log('OEM_MANUFACTURER_CATALOG=PASS '+data.data.manufacturers.length);
console.log('OEM_BACKEND_END_TO_END=PASS');
