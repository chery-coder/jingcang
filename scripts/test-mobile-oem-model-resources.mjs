import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const base='http://127.0.0.1:28088';
const env=await readFile('D:/codex/jingcang/.env','utf8');
const password=/^JINGCANG_ADMIN_INITIAL_PASSWORD=(.+)$/m.exec(env)?.[1]?.trim();
assert.ok(password,'Local admin credential unavailable');
const route='/api/v1/mobile/firmware/model-resources';
async function fetchModel(brand,model,sku='',cookie=''){
 const query=new URLSearchParams({brand,model});
 if(sku)query.set('sku',sku);
 const response=await fetch(base+route+'?'+query,{headers:cookie?{Cookie:cookie}:{}});
 return {status:response.status,json:await response.json()};
}
const unauth=await fetchModel('honor','HONOR 100');
assert.equal(unauth.status,401);
console.log('MODEL_RESOURCES_REQUIRES_AUTH=PASS');
const login=await fetch(base+'/api/v1/auth/login',{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password})
});
assert.equal(login.status,200);
const cookie=login.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
const honor=await fetchModel('honor','HONOR 100','MAA-AN00',cookie);
assert.equal(honor.status,200,JSON.stringify(honor.json));
const good=honor.json.data;
assert.equal(good.brand,'honor');
assert.equal(good.model,'HONOR 100');
assert.equal(good.hardwareModel,'MAA-AN00');
assert.equal(good.status,'official_ota_records');
assert.equal(good.firmwareDownloadReady,false);
assert.ok(good.officialVersions.length>=3);
assert.ok(good.officialVersions.every(x=>/^https:\/\/(?:club|www)\.honor\.com\//.test(x.source)));
assert.ok(good.tools.every(x=>x.type==='windows-assistant'&&(!x.downloadUrl||x.available)));
console.log('HONOR100_EXACT_RECORDS=PASS RELEASES='+good.officialVersions.length+' SUITE_AVAILABLE='+good.tools[0].available);
for(const [brand,model,sku] of [
 ['honor','HONOR 100 Pro','MAA-AN10'],
 ['honor','HONOR 100','MAA-AN10'],
 ['samsung','Galaxy S25 Ultra',''],
 ['xiaomi','Xiaomi 15 Ultra',''],
 ['huawei','Mate 60',''],
 ['oppo','Find X8 Pro',''],
 ['vivo','X200 Pro','']
]){
 const result=await fetchModel(brand,model,sku,cookie);
 assert.equal(result.status,200,JSON.stringify(result.json));
 const data=result.json.data;
 assert.equal(data.brand,brand);
 assert.equal(data.model,model);
 assert.equal(data.status,'no_verified_firmware',brand+' '+model+' received wrong curated firmware');
 assert.deepEqual(data.officialVersions,[]);
 assert.deepEqual(data.tools,[]);
 assert.equal(data.firmwareDownloadReady,false);
 assert.ok(data.support.url.startsWith('https://'));
 assert.ok(!JSON.stringify(data).includes('MAA-AN00'),'HONOR 100 records leaked to '+brand+' '+model);
 console.log('UNVERIFIED_MODEL_EMPTY_STATE=PASS '+brand+' '+model);
}
const pixel=await fetchModel('google','Pixel 9','',cookie);
assert.equal(pixel.status,200);
assert.equal(pixel.json.data.brand,'google');
assert.equal(pixel.json.data.model,'Pixel 9');
if(pixel.json.data.status==='official_ota_available'){
 assert.ok(pixel.json.data.firmwareDownloadReady);
 assert.ok(pixel.json.data.officialVersions.length>0);
 assert.ok(pixel.json.data.officialVersions.every(x=>x.source.startsWith('https://')));
 console.log('GOOGLE_VERIFIED_OTA_METADATA=PASS '+pixel.json.data.officialVersions.length);
}else{
 assert.equal(pixel.json.data.status,'no_verified_firmware');
 console.log('GOOGLE_PIXEL9_NO_MATCHING_OTA_DATA=PASS');
}
const invalid=await fetchModel('honor','','',cookie);
assert.equal(invalid.status,400);
const unknown=await fetchModel('not-a-brand','test','',cookie);
assert.equal(unknown.status,404);
const legacy=await fetch(base+'/api/v1/mobile/firmware/honor100-priority',{headers:{Cookie:cookie}});
assert.equal(legacy.status,200);
assert.equal((await legacy.json()).data.hardwareModel,'MAA-AN00');
console.log('LEGACY_HONOR100_DATA_RETAINED=PASS');
console.log('OEM_MODEL_SCOPING_API_E2E=PASS');
