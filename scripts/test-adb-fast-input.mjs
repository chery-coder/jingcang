import test from 'node:test';
import assert from 'node:assert/strict';
import {AdbFastInput} from './adb-fast-input.mjs';
const adb='D:\\Program Files\\platform-tools\\adb.exe';

test('rejects invalid input and injection without connecting',async()=>{
 const fast=new AdbFastInput(adb);
 await assert.rejects(()=>fast.execute('emulator-5580','tap',[1,'2; rm -rf /']),/INVALID_INPUT_ACTION/);
 await assert.rejects(()=>fast.execute('emulator-5554;something','tap',[1,2]),/INVALID_DEVICE/);
 await assert.rejects(()=>fast.execute('emulator-5580','swipe',[10,10,20,20,5000]),/INVALID_SWIPE_DURATION/);
 assert.equal(fast.devices.size,0);
});

test('reuses one ADB shell and serializes rapid input acknowledgements',async()=>{
 const fast=new AdbFastInput(adb,{timeoutMs:9000,idleMs:500});
 try{
  const stamps=[],before=performance.now();
  await Promise.all(Array.from({length:4},async(_,i)=>{
   await fast.execute('emulator-5580','keyevent',[0]);
   stamps.push(i);
  }));
  assert.equal(stamps.length,4);
  assert.equal(fast.devices.size,1);
  console.log('FOUR_SERIALIZED_INPUTS_MS='+Math.round(performance.now()-before));
  await new Promise(resolve=>setTimeout(resolve,850));
  assert.equal(fast.devices.size,0,'Idle ADB shell should be released');
 }finally{fast.close()}
});
