import test from 'node:test';
import assert from 'node:assert/strict';
import {OEM_CATALOG} from './oem-catalog.service.js';

test('OEM catalog contains distinct manufacturers and model choices',()=>{
 assert.ok(OEM_CATALOG.length>=10);
 assert.equal(new Set(OEM_CATALOG.map(v=>v.id)).size,OEM_CATALOG.length);
 for(const manufacturer of OEM_CATALOG){
  assert.ok(manufacturer.models.length>=2,manufacturer.id);
  assert.equal(new Set(manufacturer.models).size,manufacturer.models.length);
  assert.ok(manufacturer.browser.length>0);
  assert.ok(manufacturer.osFamily.length>0);
 }
});
test('OEM source links use manufacturer-controlled HTTPS origins',()=>{
 const owners:Record<string,string[]> = {
  apple:['support.apple.com'],google:['developers.google.com'],samsung:['www.samsung.com'],
  xiaomi:['www.mi.com'],redmi:['www.mi.com'],poco:['www.mi.com'],
  huawei:['consumer.huawei.com'],honor:['www.honor.com'],
  oppo:['support.oppo.com'],oneplus:['service.oneplus.com'],
  vivo:['www.vivo.com'],iqoo:['www.iqoo.com'],
  motorola:['help.motorola.com'],sony:['www.sony.com']
 };
 for(const manufacturer of OEM_CATALOG){
  const url=new URL(manufacturer.sourceUrl);
  assert.equal(url.protocol,'https:');
  assert.ok(owners[manufacturer.id]?.includes(url.hostname),manufacturer.id);
  assert.equal(url.username,'');
  assert.equal(url.password,'');
 }
});
test('catalog does not imply OEM ROMs can boot in Android Emulator',()=>{
 for(const manufacturer of OEM_CATALOG){
  assert.ok(manufacturer.installation.length>15,manufacturer.id);
  assert.ok(!/可直接在模拟器运行|一键导入AVD/.test(manufacturer.installation),manufacturer.id);
 }
});
