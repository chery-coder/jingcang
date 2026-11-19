import test from 'node:test';
import assert from 'node:assert/strict';
import {validateApkFile,formatApkSize,MAX_APK_BYTES,MIN_APK_BYTES} from '../apps/console-web/src/components/apkUploadValidation.ts';
test('accepts APK extension regardless of casing at size limits',()=>{
 assert.equal(validateApkFile({name:'sample.apk',size:MIN_APK_BYTES}),null);
 assert.equal(validateApkFile({name:'TEST.APK',size:MAX_APK_BYTES}),null);
});
test('rejects a wrong extension and malformed tiny files',()=>{
 assert.match(validateApkFile({name:'sample.zip',size:256}),/\.apk/);
 assert.match(validateApkFile({name:'tiny.apk',size:127}),/过小/);
});
test('enforces the 100 MB maximum without allocating large files',()=>{
 assert.match(validateApkFile({name:'oversize.apk',size:MAX_APK_BYTES+1}),/100 MB/);
});
test('file sizes use consistent human-readable units',()=>{
 assert.equal(formatApkSize(1536),'1.5 KB');
 assert.equal(formatApkSize(2.25*1024*1024),'2.25 MB');
});
