import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
const exec=promisify(execFile);
const PNG=Buffer.from('89504e470d0a1a0a','hex');
const maxBytes=12*1024*1024;
const consoleUnsupportedUntil=new Map();
async function emulatorConsolePng(adb,serial,timeoutMs){
 const folder=await mkdtemp(path.join(tmpdir(),'jc-emulator-frame-'));
 try{
  const file=path.join(folder,'frame.png');
  // Android Emulator console writes directly on the host, bypassing legacy ADB
  // shell screencap + pull. Normalize separators; console rejects \\ paths.
  const destination=file.split(path.sep).join('/');
  const {stdout}=await exec(adb,['-s',serial,'emu','screenrecord','screenshot',destination],{
   windowsHide:true,timeout:timeoutMs,maxBuffer:1024*1024
  });
  if(!/^OK\b/m.test(stdout.trim()))throw Error('EMULATOR_SCREENSHOT_UNSUPPORTED');
  return checkedPng(await readFile(file));
 }finally{
  await rm(folder,{recursive:true,force:true}).catch(()=>{});
 }
}
export function isLegacyAndroid(osVersion){
 const match=/^(\d+)/.exec(String(osVersion||'').replace(/^Android\s*/i,''));
 return !!match&&Number(match[1])<5;
}
function checkedPng(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<24||bytes.length>maxBytes||!bytes.subarray(0,8).equals(PNG))throw Error('INVALID_SCREENSHOT_PNG');
 return bytes;
}
export async function captureAndroidScreenshot(adb,serial,{legacy=false,timeoutMs=16000}={}){
 if(typeof serial!=='string'||!/^[a-zA-Z0-9._:-]{1,80}$/.test(serial))throw Error('INVALID_DEVICE');
 if(!legacy){
  const {stdout}=await exec(adb,['-s',serial,'exec-out','screencap','-p'],{
   timeout:timeoutMs,maxBuffer:maxBytes,windowsHide:true,encoding:'buffer'
  });
  return checkedPng(stdout);
 }
 if(/^emulator-\d{4,5}$/.test(serial)&&process.platform==='win32'&&
     (consoleUnsupportedUntil.get(serial)||0)<Date.now()){
  try{return await emulatorConsolePng(adb,serial,Math.min(timeoutMs,6000));}
  catch(error){
   // Other emulator builds/remote devices may lack the console screenshot API.
   // Back off before reprobing, but never break the working legacy screenshot path.
   consoleUnsupportedUntil.set(serial,Date.now()+120000);
   console.warn('Emulator host capture unavailable, using ADB legacy fallback:',String(error?.message||error));
  }
 }
 // Android 4.4 only supports a PTY-based shell, which corrupts binary PNG stdout
 // via newline conversion. Capture a file on-device, pull binary, then clean both.
 const remote='/data/local/tmp/jcshot_'+randomBytes(8).toString('hex')+'.png';
 const local=await mkdtemp(path.join(tmpdir(),'jingcang-legacy-shot-'));
 try{
  await exec(adb,['-s',serial,'shell','screencap','-p',remote],{timeout:timeoutMs,windowsHide:true});
  await exec(adb,['-s',serial,'pull',remote,path.join(local,'frame.png')],{timeout:timeoutMs,windowsHide:true});
  return checkedPng(await readFile(path.join(local,'frame.png')));
 }finally{
  await exec(adb,['-s',serial,'shell','rm',remote],{timeout:4000,windowsHide:true}).catch(()=>{});
  await rm(local,{recursive:true,force:true}).catch(()=>{});
 }
}
