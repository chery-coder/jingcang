import test from 'node:test';
import assert from 'node:assert/strict';
import {emulatorCapacity} from './mobile-emulator-capacity.mjs';
import {loadManagedAvds,saveManagedAvds} from './mobile-managed-avds.mjs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
const gb=1024**3;
test('five emulators no longer hit the former hard cap of two managed instances',()=>{
 const status=emulatorCapacity({runningCount:5,managedCount:2,freeBytes:10*gb,totalBytes:64*gb});
 assert.equal(status.allowed,true);
 assert.equal(status.maxTotal,8);
 assert.equal(status.maxManaged,6);
});
test('total running devices are included, even if a restarted agent no longer tracks them',()=>{
 const status=emulatorCapacity({runningCount:8,managedCount:1,freeBytes:40*gb,totalBytes:64*gb});
 assert.equal(status.allowed,false);assert.equal(status.code,'EMULATOR_CAPACITY_REACHED');
});
test('configured managed capacity is respected',()=>{
 const status=emulatorCapacity({runningCount:6,managedCount:6,freeBytes:40*gb,totalBytes:64*gb});
 assert.equal(status.allowed,false);assert.equal(status.code,'MANAGED_EMULATOR_CAPACITY_REACHED');
});
test('prevents startup when host memory reserve would be exhausted',()=>{
 const status=emulatorCapacity({runningCount:3,managedCount:1,freeBytes:5*gb,totalBytes:64*gb});
 assert.equal(status.allowed,false);assert.equal(status.code,'INSUFFICIENT_HOST_MEMORY');
});
test('managed ownership survives a service restart and ignores forged identifiers',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'jc-managed-'));
 const file=path.join(dir,'managed.json');
 try{
  await saveManagedAvds(new Map([['JingCang_Test_API27_x86',{serial:'emulator-5582',startedAt:100,status:'ready'}],['bad;name',{serial:'emulator-5590',startedAt:200,status:'ready'}]]),file);
  assert.deepEqual(await loadManagedAvds(file),[{name:'JingCang_Test_API27_x86',serial:'emulator-5582',startedAt:100}]);
 }finally{await rm(dir,{recursive:true,force:true})}
});
