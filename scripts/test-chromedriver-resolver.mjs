import test from 'node:test';
import assert from 'node:assert/strict';
import {chromeVersionFromPackageDump,resolveDriverForVersion,resolveChromeDriver} from './chromedriver-resolver.mjs';
test('dumpsys version parser extracts versionName',()=>{
 assert.equal(chromeVersionFromPackageDump('Package [com.android.chrome]:\n versionName=113.0.5672.136\n versionCode=1'), '113.0.5672.136');
 assert.equal(chromeVersionFromPackageDump('versionName=unknown'),null);
});
test('matching driver 113 is present and Chrome 51 is not reported as ready',()=>{
 const compatible=resolveDriverForVersion('113.0.5672.136');
 assert.equal(compatible.major,113);
 assert.match(compatible.driver||'',/chromedriver-113/);
 const old=resolveDriverForVersion('51.0.2704.90');
 assert.equal(old.major,51);
 assert.equal(old.driver,null);
});
test('ChromeDriver chooses Android 14 emulator installed Chrome version',()=>{
 const selected=resolveChromeDriver('emulator-5554');
 assert.equal(selected.chromeVersion,'113.0.5672.136');
 assert.equal(selected.major,113);
 assert.ok(selected.driver);
});
test('invalid device id is rejected',()=>{
 assert.throws(()=>resolveChromeDriver('emulator-5554;whoami'),/INVALID_DEVICE/);
});
