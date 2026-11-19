import test from 'node:test';
import assert from 'node:assert/strict';
import {remoteKeyboardCommand,isRemoteText} from '../apps/console-web/src/components/mobileKeyboardMapping.ts';
test('ordinary printable English text enters Android directly',()=>{
 assert.deepEqual(remoteKeyboardCommand('a',{}),{type:'text',text:'a'});
 assert.deepEqual(remoteKeyboardCommand('A',{}),{type:'text',text:'A'});
 assert.deepEqual(remoteKeyboardCommand('1',{}),{type:'text',text:'1'});
 assert.deepEqual(remoteKeyboardCommand(' ',{}),{type:'text',text:' '});
 assert.equal(isRemoteText('Hello 123 test@example.com'),true);
});
test('Backspace, Forward Delete, Enter and Android navigation keycodes',()=>{
 for(const [key,mapped] of Object.entries({Backspace:'DEL',Delete:'FORWARD_DEL',Enter:'ENTER',ArrowUp:'DPAD_UP',ArrowDown:'DPAD_DOWN',ArrowLeft:'DPAD_LEFT',ArrowRight:'DPAD_RIGHT',Escape:'BACK'})){
  assert.deepEqual(remoteKeyboardCommand(key,{}),{type:'key',key:mapped});
 }
});
test('browser shortcuts and IME composition are left untouched',()=>{
 assert.equal(remoteKeyboardCommand('c',{ctrlKey:true}),null);
 assert.equal(remoteKeyboardCommand('v',{metaKey:true}),null);
 assert.equal(remoteKeyboardCommand('F4',{altKey:true}),null);
 assert.equal(remoteKeyboardCommand('Process',{isComposing:true}),null);
 assert.equal(remoteKeyboardCommand('Tab',{}),null);
 assert.equal(remoteKeyboardCommand('中',{}),null);
 assert.equal(remoteKeyboardCommand('!',{}),null);
});
test('input whitelist prevents command injection and overly large pasted text',()=>{
 assert.equal(isRemoteText('semi;colon'),false);
 assert.equal(isRemoteText(''),false);
 assert.equal(isRemoteText('A'.repeat(121)),false);
});
