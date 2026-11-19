import test from 'node:test';
import assert from 'node:assert/strict';
import {captureAndroidScreenshot,isLegacyAndroid} from './mobile-screenshot-capture.mjs';
const adb='D:/Program Files/platform-tools/adb.exe';
test('classifies pre-Lollipop Android for binary screenshot fallback',()=>{
 assert.equal(isLegacyAndroid('4.4.2'),true);
 assert.equal(isLegacyAndroid('Android 4.4.2'),true);
 assert.equal(isLegacyAndroid('5.0'),false);
 assert.equal(isLegacyAndroid('14'),false);
 assert.equal(isLegacyAndroid('unknown'),false);
});
test('Android 4.4 emulator screenshot uses clean binary file/pull fallback',async()=>{
 const png=await captureAndroidScreenshot(adb,'emulator-5588',{legacy:true});
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.ok(png.length>1000);
 const w=png.readUInt32BE(16),h=png.readUInt32BE(20);
 assert.ok(w>300&&h>500);
 console.log('ANDROID44_SCREENSHOT=PASS '+w+'x'+h+' BYTES='+png.length);
});
test('modern emulator continues to use adb exec-out when a modern device is online',async(t)=>{
 const {execFileSync}=await import('node:child_process');
 const devices=execFileSync(adb,['devices'],{encoding:'utf8'});
 const modern=['emulator-5580','emulator-5582','emulator-5554'].find(id=>new RegExp('^'+id+'\\\\s+device','m').test(devices));
 if(!modern){t.skip('No modern emulator is currently running');return;}
 const png=await captureAndroidScreenshot(adb,modern);
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 console.log('MODERN_SCREENSHOT=PASS SERIAL='+modern+' BYTES='+png.length);
});
test('reject invalid serial before invoking adb',async()=>{
 await assert.rejects(()=>captureAndroidScreenshot(adb,'emulator-5588;bad',{legacy:true}),/INVALID_DEVICE/);
});
