import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {AndroidImageDownloads,parseSdkImageCatalog,parseSystemImageId,androidVersionForApi} from './mobile-system-image-downloads.mjs';

test('官方目录按 Android 版本、镜像类型和架构解析且去重',()=>{
 const raw='Available Packages:\n  system-images;android-35;google_apis;x86_64 | 5 | Google APIs\n  system-images;android-35;google_apis;x86_64 | 5 | Google APIs\n  system-images;android-29;default;x86 | 8 | AOSP\n  system-images;android-34;google_apis_playstore;arm64-v8a | 1 | Google Play\n';
 const items=parseSdkImageCatalog(raw);
 assert.deepEqual(items.map(i=>i.id),['system-images;android-35;google_apis;x86_64','system-images;android-34;google_apis_playstore;arm64-v8a','system-images;android-29;default;x86']);
 assert.equal(androidVersionForApi(34),'14');
});
test('仅允许正式 SDK system-image 包路径，拒绝命令注入和非法版本',()=>{
 for(const value of ['system-images;android-34;google_apis;x86_64 && echo hacked','../system-images;android-34;google_apis;x86_64','system-images;android-34;google_apis;x86_64;evil','system-images;android-16;default;x86','system-images;android-100;default;x86']){
  assert.equal(parseSystemImageId(value),null,value);
 }
 assert.equal(parseSystemImageId('system-images;android-34;google_apis;x86_64')?.apiLevel,34);
});
test('Google 官方历史 Android 4.2 API 17 x86 镜像可识别，且目录请求包含过时包',async()=>{
 const key='system-images;android-17;default;x86';
 assert.equal(parseSystemImageId(key)?.apiLevel,17);
 assert.equal(parseSystemImageId('system-images;android-18;default;x86')?.apiLevel,18);
 assert.equal(androidVersionForApi(17),'4.2');
 assert.equal(androidVersionForApi(18),'4.3');
 const out='system-images;android-17;default;x86 | 7 | Intel x86 Atom System Image\n';
 assert.equal(parseSdkImageCatalog(out)[0].id,key);
 let args=[];
 const manager=new AndroidImageDownloads({execImpl:async (_cmd,received)=>{args=received;return {stdout:out}}});
 assert.equal((await manager.catalog()).length,1);
 assert.ok(JSON.stringify(args).includes('--include_obsolete'),'Legacy API 17 must be requested from SDK Manager obsolete catalog');
});
test('目录返回官方包并缓存，避免频繁网络查询',async()=>{
 let calls=0;
 const manager=new AndroidImageDownloads({execImpl:async()=>{calls++;return {stdout:'  system-images;android-34;google_apis;x86_64 | 3 | Android 14\n'}}});
 assert.equal((await manager.catalog()).length,1);
 assert.equal((await manager.catalog()).length,1);
 assert.equal(calls,1);
});
test('下载任务拒绝并发任务，进度完成须检验 system.img',async()=>{
 let proc;
 const spawnImpl=()=>{
  proc=new EventEmitter();proc.stdout=new PassThrough();proc.stderr=new PassThrough();return proc;
 };
 const manager=new AndroidImageDownloads({spawnImpl});
 manager.installed=async()=>false;
 const first=await manager.start('system-images;android-34;google_apis;x86_64');
 assert.equal(first.status,'downloading');
 await assert.rejects(manager.start('system-images;android-35;google_apis;x86_64'),/DOWNLOAD_BUSY/);
 proc.stdout.write('  28% Downloading');proc.emit('close',0);
 await new Promise(resolve=>setTimeout(resolve,30));
 assert.equal(manager.snapshot().status,'failed','下载进程退出码为零但缺少镜像文件时必须失败');
 assert.notEqual(manager.snapshot().status,'installed');
});
