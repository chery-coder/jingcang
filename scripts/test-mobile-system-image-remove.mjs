import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {AndroidImageDownloads,profileUsesSystemImage} from './mobile-system-image-downloads.mjs';

const imageId='system-images;android-30;google_apis;x86_64';
const dependencies=[
 {id:'running-avd',systemImage:'system-images\\android-30\\google_apis\\x86_64\\'},
 {id:'stopped-avd',systemImage:'C:\\Android\\Sdk\\system-images\\android-30\\google_apis\\x86_64\\'}
];

test('镜像引用识别同时支持 Windows 和绝对路径，其他镜像不应误判',()=>{
 for(const profile of dependencies)assert.equal(profileUsesSystemImage(profile,imageId),true);
 assert.equal(profileUsesSystemImage({systemImage:'system-images/android-30/google_apis_playstore/x86_64'},imageId),false);
 assert.equal(profileUsesSystemImage({systemImage:'system-images/android-31/google_apis/x86_64'},imageId),false);
 assert.equal(profileUsesSystemImage({systemImage:'system-images/android-30/google_apis/x86_64_extra'},imageId),false);
});
test('被运行或停止的 AVD 引用的镜像都不得卸载',async()=>{
 let executed=0;
 const image=new AndroidImageDownloads({execImpl:async()=>{executed++;return {stdout:''}}});
 image.installed=async()=>true;
 for(const profile of dependencies){
  await assert.rejects(image.remove(imageId,{profiles:[profile]}),err=>err.message==='IMAGE_IN_USE'&&err.usedBy.includes(profile.id));
 }
 assert.equal(executed,0);
});
test('下载中的镜像不能卸载，卸载中不能发起新的下载',async()=>{
 const image=new AndroidImageDownloads();
 image.state.status='downloading';
 await assert.rejects(image.remove(imageId),/DOWNLOAD_BUSY/);
 image.state.status='removing';
 await assert.rejects(image.start(imageId),/DOWNLOAD_BUSY/);
});
test('官方 SDK Manager 卸载后必须确认镜像文件已不存在',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'jingcang-image-remove-'));
 const file=path.join(root,'system-images','android-30','google_apis','x86_64','system.img');
 try{
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,'isolated fixture');
  let invoked=0;
  const image=new AndroidImageDownloads({sdkRoot:root,execImpl:async(bin,args)=>{
   invoked++;
   assert.ok(args.join(' ').includes('--uninstall'));
   assert.ok(args.join(' ').includes(imageId));
   await rm(file);
   return {stdout:'Uninstalled'};
  }});
  const result=await image.remove(imageId);
  assert.equal(invoked,1);
  assert.equal(result.status,'removed');
  assert.equal(await image.installed(imageId),false);
  assert.equal((await stat(file).catch(()=>null)),null);
  await assert.rejects(image.remove(imageId),/IMAGE_NOT_INSTALLED/);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('SDK 卸载没有移除 system.img 时报告失败',async()=>{
 const image=new AndroidImageDownloads({execImpl:async()=>({stdout:'uninstall completed'})});
 image.installed=async()=>true;
 await assert.rejects(image.remove(imageId),/IMAGE_REMOVE_INCOMPLETE/);
 assert.equal(image.snapshot().status,'remove_failed');
});
test('不可信包名无法进入卸载命令',async()=>{
 const image=new AndroidImageDownloads({execImpl:async()=>{throw Error('UNEXPECTED_EXEC')}});
 await assert.rejects(image.remove(imageId+' & exit 0'),/INVALID_OFFICIAL_IMAGE/);
});
