import test from 'node:test';
import assert from 'node:assert/strict';
import {MobileWheelQueue} from '../apps/console-web/src/components/mobileWheelQueue.ts';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('continuous wheel inputs never overlap Android swipe actions',async()=>{
 const commands=[];
 let active=0,maxActive=0;
 const q=new MobileWheelQueue(async value=>{
  active++;maxActive=Math.max(active,maxActive);
  commands.push(value);
  await delay(60);
  active--;
 },10);
 for(let i=0;i<12;i++){q.push(i+1);await delay(7)}
 await delay(200);
 q.dispose();
 assert.equal(maxActive,1);
 assert.ok(commands.length>=2,'Wheel should continue scrolling');
 assert.ok(commands.length<12,'Wheel backlog should coalesce');
 assert.equal(commands.at(-1),12,'Last wheel direction/step is preserved');
 console.log('WHEEL_SERIAL_ACTIONS='+commands.length);
});

test('queue overwrites stale opposite wheel directions',async()=>{
 const received=[];
 const q=new MobileWheelQueue(async value=>{received.push(value);await delay(35)},0);
 q.push('down-start');
 q.push('down-stale');
 q.push('up-latest');
 await delay(100);
 assert.deepEqual(received,['down-start','up-latest']);
 q.dispose();
});

test('disposed queue drops queued gestures without interrupting already running action',async()=>{
 const received=[];
 const q=new MobileWheelQueue(async v=>{received.push(v);await delay(40)},0);
 q.push(1);q.push(2);q.dispose();
 await delay(70);
 assert.deepEqual(received,[1]);
});

test('failed swipe allows subsequent wheel command to continue',async()=>{
 const received=[];
 const q=new MobileWheelQueue(async v=>{received.push(v);if(v===1){await delay(10);throw Error('lost ADB response')}},0);
 q.push(1);q.push(2);
 await delay(50);
 assert.deepEqual(received,[1,2]);
 q.dispose();
});
