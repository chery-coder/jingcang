import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {findFreeEmulatorPort,localPortAvailable} from './mobile-emulator-ports.mjs';

test('allocates even emulator ports and skips already-known ADB serials',async()=>{
 const candidate=await findFreeEmulatorPort(['emulator-5582'],5582,5588);
 assert.ok(candidate===5584||candidate===5586,'Expected free port 5584 or 5586, got '+candidate);
 assert.equal(candidate%2,0);
});
test('skips a console port occupied by another process',async()=>{
 const server=net.createServer();
 await new Promise((resolve,reject)=>server.once('error',reject).listen(5600,'127.0.0.1',resolve));
 try{
  assert.equal(await localPortAvailable(5600),false);
  const port=await findFreeEmulatorPort([],5600,5606);
  assert.equal(port,5602);
 }finally{await new Promise(resolve=>server.close(resolve))}
});
test('does not fabricate free ports if range is exhausted',async()=>{
 const port=await findFreeEmulatorPort(['emulator-5600','emulator-5602','emulator-5604'],5600,5606);
 assert.equal(port,null);
});
test('current Windows host chooses a safe port without touching running devices',async()=>{
 const chosen=await findFreeEmulatorPort(['emulator-5554','emulator-5580'],5582,5600);
 assert.ok(chosen!==null&&chosen>=5582);
 console.log('NEXT_AVAILABLE_EMULATOR_SERIAL=emulator-'+chosen);
});
