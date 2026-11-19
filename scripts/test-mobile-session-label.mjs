import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileSessionDeviceLabel} from '../apps/console-web/src/components/mobileSessionDeviceLabel.ts';
test('live Android 4.4.2 device has explicit Android version in session directory',()=>{
 assert.equal(mobileSessionDeviceLabel({device_id:'emulator-5588',node_id:'windows-local-dev'},[{id:'emulator-5588',nodeId:'windows-local-dev',osVersion:'4.4.2'}]),'emulator-5588 · Android 4.4.2');
});
test('Android 14 device version shown without duplication',()=>{
 assert.equal(mobileSessionDeviceLabel({device_id:'emulator-5554'},[{id:'emulator-5554',osVersion:'Android 14'}]),'emulator-5554 · Android 14');
});
test('uses matching AVD API as fallback while device info refreshes',()=>{
 assert.equal(mobileSessionDeviceLabel({device_id:'emulator-5588'},[],[{apiLevel:19,lifecycle:{serial:'emulator-5588'}}]),'emulator-5588 · Android 4.4');
});
test('does not invent versions for unavailable remote devices',()=>{
 assert.equal(mobileSessionDeviceLabel({device_id:'remote-1'},[]),'remote-1 · Android 版本待检测');
});
test('node matching prevents cross-node device collision',()=>{
 assert.equal(mobileSessionDeviceLabel({device_id:'emulator-5591',node_id:'node-a'},[{id:'emulator-5591',nodeId:'node-b',osVersion:'14'}]),'emulator-5591 · Android 版本待检测');
});
