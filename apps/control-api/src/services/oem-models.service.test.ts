import test from 'node:test';
import assert from 'node:assert/strict';
import {modelStats,searchModels,searchBrands,allOtaReleases,getOtaVersions,isTrustedOfficialReleaseUrl} from './oem-models.service.js';

test('official Google Play catalog contains large searchable inventory',()=>{
 const stats=modelStats();
 assert.ok(stats.models>30000,JSON.stringify(stats));
 assert.ok(stats.brands>1000);
 assert.ok(searchModels('samsung','Galaxy',1,10).total>50);
 assert.ok(searchModels('apple','iPhone',1,50).total>=6);
 assert.ok(searchModels('google','Pixel',1,10).items.some(x=>x.name.startsWith('Pixel')));
 assert.ok(searchBrands('samsung',20).items.some(x=>/samsung/i.test(x.name)));
});
test('Pixel OTA release manifests contain real builds with SHA-256',()=>{
 assert.ok(allOtaReleases().length>1000);
 const pixel=getOtaVersions('Pixel 11');
 assert.ok(pixel.total>=2);
 assert.ok(pixel.items.every(x=>/^[a-f0-9]{64}$/.test(x.sha256)));
});
test('firmware downloader rejects SSRF and untrusted source paths',()=>{
 assert.equal(isTrustedOfficialReleaseUrl('http://127.0.0.1:80/dl/android/aosp/pixel.zip'),false);
 assert.equal(isTrustedOfficialReleaseUrl('https://dl.google.com.evil.tld/dl/android/aosp/pixel.zip'),false);
 assert.equal(isTrustedOfficialReleaseUrl('https://dl.google.com/private/foo.zip'),false);
 assert.equal(isTrustedOfficialReleaseUrl('file:///etc/passwd'),false);
 assert.equal(isTrustedOfficialReleaseUrl('https://googledownloads.cn/dl/android/aosp/cubs-ota-test.zip'),true);
});

test('group repeated Xiaomi display names while preserving actual device SKU variants',()=>{
 const xiaomi=searchModels('xiaomi','HM 1SC',1,30);
 assert.equal(xiaomi.total,1);
 assert.equal(xiaomi.items.length,1);
 const model=xiaomi.items[0];
 assert.equal(model.name,'HM 1SC');
 assert.equal(new Set(model.variants.map(v=>v.model)).size,4);
 assert.deepEqual(model.variants.map(v=>v.model).sort(),['HM 1AC','HM 1S','HM 1SC','HM 1SW']);
 assert.ok(model.variants.every(v=>v.device==='armani'));
 const page=searchModels('xiaomi','',1,100);
 assert.equal(new Set(page.items.map(x=>x.id)).size,page.items.length);
 assert.ok(page.items.every(x=>x.variants.length>0));
});
test('curated flagship models retain first-page priority when merged with Google Play records',()=>{
 const samsung=searchModels('samsung','',1,30);
 assert.ok(samsung.items.some(item=>item.name==='Galaxy S25 Ultra'),'Featured Galaxy model was pushed off first page');
 const xiaomi=searchModels('xiaomi','',1,30);
 assert.ok(xiaomi.items.some(item=>item.name==='Xiaomi 15 Ultra'));
});
test('variants are brand scoped and search by hardware model code works',()=>{
 const variant=searchModels('xiaomi','HM 1SW',1,30);
 assert.equal(variant.total,1);
 assert.equal(variant.items[0].name,'HM 1SC');
 assert.ok(variant.items[0].variants.some(v=>v.model==='HM 1SW'));
 assert.equal(searchModels('honor','HM 1SW',1,30).total,0);
 const honor=searchModels('honor','HONOR 100',1,30);
 assert.ok(honor.items.find(x=>x.name==='HONOR 100')?.variants.some(v=>v.model==='MAA-AN00'));
});
