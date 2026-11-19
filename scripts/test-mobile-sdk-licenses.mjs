import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {AndroidImageDownloads,parseSdkLicenseStatus} from './mobile-system-image-downloads.mjs';

test('SDK许可状态只信任 SDK Manager 的明确结果',()=>{
 assert.deepEqual(parseSdkLicenseStatus('7 of 8 SDK package licenses not accepted.'),{pending:7,total:8});
 assert.deepEqual(parseSdkLicenseStatus('All SDK package licenses accepted.'),{pending:0,total:null});
 assert.deepEqual(parseSdkLicenseStatus('7 of 8 SDK package licenses not accepted.\nAll SDK package licenses accepted.'),{pending:0,total:null});
 assert.equal(parseSdkLicenseStatus('sdkmanager failed'),null);
});
test('仅检查不会接受协议；只有显式 accept 才向官方 SDK Manager 输入 y',async()=>{
 const inputs=[];
 const spawnImpl=()=>{
  const proc=new EventEmitter();
  proc.stdout=new PassThrough();proc.stderr=new PassThrough();proc.stdin=new PassThrough();
  let answer='';
  proc.stdin.on('data',b=>answer+=b);
  proc.stdin.on('finish',()=>{
   inputs.push(answer);
   process.nextTick(()=>{
    proc.stdout.write(answer.startsWith('y\n')?'All SDK package licenses accepted.':'7 of 8 SDK package licenses not accepted.');
    proc.emit('close',0);
   });
  });
  return proc;
 };
 const manager=new AndroidImageDownloads({spawnImpl});
 const checked=await manager.licenses();
 assert.deepEqual({status:checked.status,pending:checked.pending,total:checked.total},{status:'required',pending:7,total:8});
 assert.equal(inputs.length,1);
 assert.equal(inputs[0],'n\n');
 const accepted=await manager.licenses({accept:true});
 assert.equal(accepted.status,'accepted');
 assert.equal(accepted.pending,0);
 assert.equal(inputs.length,2);
 assert.ok(inputs[1].startsWith('y\ny\n'));
});
test('许可证检查期间禁止镜像并发下载，返回状态不会宣称安装完成',async()=>{
 let proc,resolve;
 const spawnImpl=()=>{
  proc=new EventEmitter();proc.stdout=new PassThrough();proc.stderr=new PassThrough();proc.stdin=new PassThrough();
  resolve=()=>{
   proc.stdout.write('7 of 8 SDK package licenses not accepted.');
   proc.emit('close',0);
  };
  return proc;
 };
 const manager=new AndroidImageDownloads({spawnImpl});
 manager.installed=async()=>false;
 const waiting=manager.licenses();
 await assert.rejects(manager.start('system-images;android-28;default;x86_64'),/DOWNLOAD_BUSY/);
 await assert.rejects(manager.licenses(),/LICENSE_BUSY/);
 resolve();
 assert.equal((await waiting).status,'required');
 assert.notEqual(manager.snapshot().status,'installed');
});
test('许可证状态识别失败时不能报告已接受',async()=>{
 const spawnImpl=()=>{
  const p=new EventEmitter();p.stdout=new PassThrough();p.stderr=new PassThrough();p.stdin=new PassThrough();
  p.stdin.on('finish',()=>process.nextTick(()=>{p.stdout.write('Unknown SDK error');p.emit('close',1)}));
  return p;
 };
 const manager=new AndroidImageDownloads({spawnImpl});
 await assert.rejects(manager.licenses({accept:true}),/LICENSE_STATUS_UNAVAILABLE/);
 assert.equal(manager.licenseSnapshot().status,'failed');
});
