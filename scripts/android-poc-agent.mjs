import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm, readFile, readdir, stat, mkdir } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import {appiumDiagnostics,runChromeSmoke} from './android-webdriver-automation.mjs';
import {resolveChromeDriver} from './chromedriver-resolver.mjs';
import {startNodeHeartbeat} from './mobile-node-heartbeat.mjs';
import {findFreeEmulatorPort} from './mobile-emulator-ports.mjs';
import {AdbFastInput} from './adb-fast-input.mjs';
import {emulatorCapacity} from './mobile-emulator-capacity.mjs';
import {loadManagedAvds,saveManagedAvds} from './mobile-managed-avds.mjs';
import {captureAndroidScreenshot,isLegacyAndroid} from './mobile-screenshot-capture.mjs';
import {AndroidImageDownloads,parseSystemImageId,profileUsesSystemImage} from './mobile-system-image-downloads.mjs';
import {GalaxySkinStore} from './mobile-oem-skins.mjs';

const exec = promisify(execFile);
const managedAvds = new Map((await loadManagedAvds()).map(({name,serial,startedAt})=>[name,{serial,startedAt,status:'recovered',child:null,error:''}]));
async function persistManagedAvds(){await saveManagedAvds(managedAvds).catch(error=>console.error('Managed AVD state persist failed:',String(error)));}
const STARTUP_TIMEOUT_MS = 120000;
const agentStartedAt = new Date().toISOString();
const agentNodeId = process.env.JINGCANG_ANDROID_NODE_ID || 'windows-local-dev';
let lifecycleBusy = false;
const automationBusy = new Set();
const videoBusy = new Set();
const imageDownloads=new AndroidImageDownloads();
const galaxySkinStore=new GalaxySkinStore();
async function managedStatus(name){
  const entry=managedAvds.get(name);
  if(!entry)return null;
  const online=(await devices()).find(d=>d.id===entry.serial);
  if(entry.status==='stopping'){
    if(!online){managedAvds.delete(name);await persistManagedAvds();return null;}
    return {status:'stopping',serial:entry.serial};
  }
  if(entry.status==='recovered'&&!online){managedAvds.delete(name);await persistManagedAvds();return null;}
  if(online?.booted){
    const actual=(await adbText(['-s',entry.serial,'emu','avd','name']).catch(()=>'' )).split(/\r?\n/)[0].trim();
    if(actual!==name){entry.status='failed';return {status:'failed',serial:entry.serial,errorCode:'MANAGED_DEVICE_MISMATCH'};}
    entry.status='ready';return {status:'ready',serial:entry.serial};
  }
  if(entry.status==='recovered')return {status:'starting',serial:entry.serial};
  if(entry.status==='failed')return {status:'failed',serial:entry.serial,errorCode:'EMULATOR_PROCESS_EXITED'};
  if(Date.now()-entry.startedAt>STARTUP_TIMEOUT_MS){
    entry.status='timeout';return {status:'timeout',serial:entry.serial};
  }
  return {status:entry.status,serial:entry.serial};
}
const host = process.env.JINGCANG_ANDROID_AGENT_HOST || '127.0.0.1';
const token = process.env.JINGCANG_MOBILE_AGENT_TOKEN || '';
const port = Number(process.env.JINGCANG_ANDROID_AGENT_PORT || 19879);
const adb = process.env.JINGCANG_ADB_PATH || 'D:\\Program Files\\platform-tools\\adb.exe';
const emulator = process.env.JINGCANG_EMULATOR_PATH || path.join(process.env.LOCALAPPDATA || path.join(homedir(),'AppData','Local'),'Android','Sdk','emulator','emulator.exe');
const fastInput = new AdbFastInput(adb);
// Cache Android version per device: never enumerate all ADB devices for each video frame.
const deviceReleaseCache=new Map();
async function targetAndroidRelease(serial){
 const current=deviceReleaseCache.get(serial);
 if(current&&Date.now()-current.timestamp<120000)return current.release;
 const release=await adbText(['-s',serial,'shell','getprop','ro.build.version.release'],12000);
 if(!release||release==='unknown')throw Error('DEVICE_VERSION_UNAVAILABLE');
 deviceReleaseCache.set(serial,{release,timestamp:Date.now()});
 return release;
}
async function performInput(serial,kind,values){
 const legacy=isLegacyAndroid(await targetAndroidRelease(serial));
 if(legacy){
  // Android 4.4 rejects adb shell -T. Its regular one-shot shell supports input.
  await adbText(['-s',serial,'shell','input',kind,...values.map(String)],15000);
 }else await fastInput.execute(serial,kind,values);
}
if (host !== '127.0.0.1' && token.length < 32) throw new Error('Remote binding requires strong token');
async function command(args, maxBuffer = 1024 * 1024, timeoutMs = 18000) {
  return exec(adb, args, { timeout: timeoutMs, maxBuffer, windowsHide: true, encoding: 'buffer' });
}
async function adbText(args, timeoutMs = 18000) { return (await command(args, 1024 * 1024, timeoutMs)).stdout.toString('utf8').trim(); }
function validSerial(serial) { return typeof serial === 'string' && /^[a-zA-Z0-9._:-]{1,80}$/.test(serial); }
async function devices() {
  const out = await adbText(['devices','-l']);
  const found = [];
  for (const line of out.split(/\r?\n/).slice(1)) {
    const m = /^(\S+)\s+(device|offline|unauthorized)\b/.exec(line);
    if (!m) continue;
    const [ , id, state ] = m;
    const item = { id, kind: id.startsWith('emulator-')?'android-emulator':'android-real', state };
    if (state === 'device') {
      const props = await Promise.all(['ro.product.model','ro.build.version.release','sys.boot_completed','ro.product.manufacturer','ro.product.device'].map(x=>adbText(['-s',id,'shell','getprop',x]).catch(()=>'unknown')));
      item.model=props[0]; item.osVersion=props[1]; item.booted=props[2]==='1'; item.manufacturer=props[3]; item.deviceCode=props[4];
    }
    found.push(item);
  }
  return found;
}
async function profiles(){
  const {stdout}=await exec(emulator,['-list-avds'],{timeout:15000,windowsHide:true});
  const names=stdout.split(/\r?\n/).map(x=>x.trim()).filter(x=>/^[A-Za-z0-9._-]{1,80}$/.test(x));
  return Promise.all(names.map(async name=>{
    const file=path.join(homedir(),'.android','avd',name+'.avd','config.ini');
    const config=await readFile(file,'utf8').catch(()=>'');
    const image=/^image\.sysdir\.1\s*=\s*(.+)$/m.exec(config)?.[1]?.trim()||'';
    const api=/android-(\d+)/.exec(image)?.[1]||null;
    const model=/^hw\.device\.name\s*=\s*(.+)$/m.exec(config)?.[1]?.trim()||name;
    return {id:name,model,apiLevel:api?Number(api):null,systemImage:image};
  }));
}
async function imageProfileReferences(){
  // Include AVD configurations even when the emulator is stopped or not listed by the SDK.
  const registered=await profiles();
  const all=new Map(registered.map(p=>[p.id,p]));
  const base=path.join(homedir(),'.android','avd');
  const directories=await readdir(base,{withFileTypes:true}).catch(error=>{
    if(error.code==='ENOENT')return [];
    throw error;
  });
  for(const item of directories){
    if(!item.isDirectory()||!item.name.endsWith('.avd'))continue;
    const id=item.name.slice(0,-4);
    const config=await readFile(path.join(base,item.name,'config.ini'),'utf8').catch(error=>{
      if(error.code==='ENOENT')return '';
      throw error;
    });
    const sysdir=/^image\.sysdir\.1\s*=\s*(.+)$/m.exec(config)?.[1]?.trim()||'';
    if(sysdir)all.set(id,{id,systemImage:sysdir});
  }
  return [...all.values()];
}
async function systemImages(){
  const root=path.join(process.env.ANDROID_HOME||path.join(process.env.LOCALAPPDATA||path.join(homedir(),'AppData','Local'),'Android','Sdk'),'system-images');
  const result=[];
  for(const level of await readdir(root,{withFileTypes:true}).catch(()=>[])){
    if(!level.isDirectory()||!/^android-[0-9]+$/.test(level.name))continue;
    for(const flavor of await readdir(path.join(root,level.name),{withFileTypes:true}).catch(()=>[])){
      if(!flavor.isDirectory()||!/^[A-Za-z0-9_-]+$/.test(flavor.name))continue;
      for(const abi of await readdir(path.join(root,level.name,flavor.name),{withFileTypes:true}).catch(()=>[])){
        if(!abi.isDirectory()||!/^[A-Za-z0-9_-]+$/.test(abi.name))continue;
        const dir=path.join(root,level.name,flavor.name,abi.name);
        if((await stat(path.join(dir,'system.img')).catch(()=>null))?.isFile())result.push({apiLevel:Number(level.name.slice(8)),flavor:flavor.name,abi:abi.name,installed:true});
      }
    }
  }
  return result.sort((a,b)=>b.apiLevel-a.apiLevel);
}
function send(res, status, data) {
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(JSON.stringify(data));
}
async function jsonBody(req, limit = 4096) {
  const chunks=[];let total=0;
  for await (const chunk of req) {
    total+=chunk.length;
    if (total>limit) throw Error('Request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks,total).toString('utf8') || '{}');
}
// Explicit browser identifiers; never accept untrusted arbitrary package names for browser launch.
const browserNames = new Map([
 ['com.android.chrome','Chrome'],
 ['com.sec.android.app.sbrowser','Samsung Internet'],
 ['com.android.browser','系统浏览器'],
 ['com.mi.globalbrowser','Mi Browser'],
 ['com.huawei.browser','华为浏览器'],
 ['com.hihonor.browser','荣耀浏览器'],
 ['com.heytap.browser','HeyTap 浏览器'],
 ['com.coloros.browser','ColorOS 浏览器'],
 ['com.vivo.browser','vivo 浏览器'],
 ['org.mozilla.firefox','Firefox'],
 ['com.microsoft.emmx','Microsoft Edge'],
 ['com.opera.browser','Opera']
]);
const allowedKeys = new Set(['HOME','BACK','APP_SWITCH','ENTER','DEL','FORWARD_DEL','TAB','DPAD_UP','DPAD_DOWN','DPAD_LEFT','DPAD_RIGHT']);
const keyCodes = {HOME:'3',BACK:'4',APP_SWITCH:'187',ENTER:'66',DEL:'67',FORWARD_DEL:'112',TAB:'61',DPAD_UP:'19',DPAD_DOWN:'20',DPAD_LEFT:'21',DPAD_RIGHT:'22'};
http.createServer(async(req,res)=>{
  if (!token || req.headers.authorization !== 'Bearer '+token) return send(res,401,{error:'UNAUTHORIZED'});
  const url = new URL(req.url || '/', 'http://localhost');
  if(req.method==='GET' && url.pathname==='/health') return send(res,200,{status:'ok',platform:process.platform,nodeId:agentNodeId,startedAt:agentStartedAt,uptimeSeconds:Math.floor(process.uptime()),managedEmulatorCount:managedAvds.size,automationInProgress:automationBusy.size});
  try {
    if(req.method==='GET' && url.pathname==='/capabilities'){
      const list=await devices();
      const diagnostics=[];
      for(const device of list.filter(x=>x.state==='device')){
        const serial=device.id;
        const props=await Promise.all([
          adbText(['-s',serial,'shell','getprop','ro.build.version.sdk']).catch(()=>'unknown'),
          adbText(['-s',serial,'shell','getprop','ro.product.cpu.abi']).catch(()=>'unknown'),
          adbText(['-s',serial,'shell','pm','path','com.android.chrome']).catch(()=>''),
          adbText(['-s',serial,'shell','getprop','ro.build.version.security_patch']).catch(()=>'unknown')
        ]);
        let chromeVersion=null,chromedriverReady=false,driverError=null;
        if(props[2].includes('package:')){
          try{const detected=resolveChromeDriver(serial);chromeVersion=detected.chromeVersion;chromedriverReady=true;}
          catch(error){driverError=String(error.message||error);}
        }
        diagnostics.push({id:serial,apiLevel:Number(props[0])||null,abi:props[1],chromeInstalled:props[2].includes('package:'),chromeVersion,chromedriverReady,driverError,securityPatch:props[3],appiumStatus:'not-verified'});
      }
      const appium=await appiumDiagnostics();
      return send(res,200,{diagnostics,appiumHostAvailable:appium.available,appiumVersion:appium.version,chromedriverInstalled:appium.chromeDriverInstalled,automationReady:appium.available&&diagnostics.some(d=>d.chromedriverReady),note:'Each device requires a matching ChromeDriver; an installed driver for another device does not imply WebDriver readiness.'});
    }
    if(req.method==='GET' && url.pathname==='/oem/skins')return send(res,200,{models:await galaxySkinStore.list()});
    if(req.method==='POST' && url.pathname==='/oem/skins/import'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
        const body=await jsonBody(req,28*1024*1024);
        try{return send(res,201,{result:await galaxySkinStore.import(body?.modelId,body?.base64)});}
        catch(error){const code=String(error?.message||error);return send(res,code==='SKIN_ALREADY_IMPORTED'?409:400,{error:code.slice(0,110)});}
      }finally{lifecycleBusy=false;}
    }
    if(req.method==='POST' && url.pathname==='/oem/avds/create'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
        const body=await jsonBody(req);
        try{return send(res,201,{result:await galaxySkinStore.createAvd(body?.modelId,body?.imageId)});}
        catch(error){const code=String(error?.message||error);return send(res,['AVD_ALREADY_EXISTS','GALAXY_SKIN_NOT_IMPORTED','IMAGE_NOT_INSTALLED'].includes(code)?409:400,{error:code.slice(0,110)});}
      }finally{lifecycleBusy=false;}
    }
    if(req.method==='GET' && url.pathname==='/system-images'){
      const images=await systemImages();
      const configured=await imageProfileReferences();
      return send(res,200,{images:images.map(i=>{
       const id='system-images;android-'+i.apiLevel+';'+i.flavor+';'+i.abi;
       return {...i,usedBy:configured.filter(p=>profileUsesSystemImage(p,id)).map(p=>p.id)};
      })});
    }
    if(req.method==='GET' && url.pathname==='/system-images/catalog'){
      try{return send(res,200,{images:await imageDownloads.catalog(url.searchParams.get('refresh')==='1')});}
      catch(error){return send(res,503,{error:'OFFICIAL_CATALOG_UNAVAILABLE',message:String(error.message||error).slice(0,220)});}
    }
    if(req.method==='GET' && url.pathname==='/system-images/licenses'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
       try{return send(res,200,{licenses:await imageDownloads.licenses()});}
       catch(error){const code=String(error?.message||error);return send(res,code==='DOWNLOAD_BUSY'||code==='LICENSE_BUSY'?409:503,{error:code.slice(0,120)});}
      }finally{lifecycleBusy=false;}
    }
    if(req.method==='POST' && url.pathname==='/system-images/licenses/accept'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      const body=await jsonBody(req);
      if(body?.acceptedTerms!==true)return send(res,400,{error:'SDK_LICENSE_CONSENT_REQUIRED'});
      lifecycleBusy=true;
      try{
       try{return send(res,200,{licenses:await imageDownloads.licenses({accept:true})});}
       catch(error){const code=String(error?.message||error);return send(res,code==='DOWNLOAD_BUSY'||code==='LICENSE_BUSY'?409:503,{error:code.slice(0,120)});}
      }finally{lifecycleBusy=false;}
    }
    if(req.method==='GET' && url.pathname==='/system-images/download')return send(res,200,{download:imageDownloads.snapshot()});
    if(req.method==='POST' && url.pathname==='/system-images/download'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      const body=await jsonBody(req);
      if(!parseSystemImageId(body?.packageId))return send(res,400,{error:'INVALID_OFFICIAL_IMAGE'});
      try{return send(res,202,{download:await imageDownloads.start(body.packageId)});}
      catch(error){const code=String(error.message||error);return send(res,code==='DOWNLOAD_BUSY'||code==='IMAGE_ALREADY_INSTALLED'?409:503,{error:code.slice(0,120)});}
    }
    if(req.method==='POST' && url.pathname==='/system-images/remove'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
       const body=await jsonBody(req);
       if(!parseSystemImageId(body?.packageId))return send(res,400,{error:'INVALID_OFFICIAL_IMAGE'});
       const configured=await imageProfileReferences();
       try{
        const state=await imageDownloads.remove(body.packageId,{profiles:configured});
        return send(res,200,{removed:true,packageId:body.packageId,download:state});
       }catch(error){
        const code=String(error.message||error);
        const status=['DOWNLOAD_BUSY','IMAGE_IN_USE','IMAGE_NOT_INSTALLED'].includes(code)?409:503;
        return send(res,status,{error:code,usedBy:error.usedBy||[]});
       }
      }finally{lifecycleBusy=false;}
    }
    if(req.method==='GET' && url.pathname==='/devices') return send(res,200,{devices:await devices()});
    if(req.method==='GET' && url.pathname==='/profiles'){
      const current=await profiles();
      const running=new Map();
      for(const device of (await devices()).filter(d=>d.id.startsWith('emulator-'))){
        const name=(await adbText(['-s',device.id,'emu','avd','name']).catch(()=>'' )).split(/\r?\n/)[0].trim();
        if(name)running.set(name,device.id);
      }
      const currentDevices=await devices();
      const capacity=emulatorCapacity({runningCount:currentDevices.filter(d=>d.id.startsWith('emulator-')).length,managedCount:[...managedAvds.values()].filter(v=>!['failed','timeout'].includes(v.status)).length});
      return send(res,200,{capacity,profiles:await Promise.all(current.map(async p=>(
        {...p,managed:managedAvds.has(p.id)&&!['failed','timeout'].includes(managedAvds.get(p.id)?.status),
        lifecycle:await managedStatus(p.id) || (running.has(p.id)?{status:'external',serial:running.get(p.id)}:null)}
      )))});
    }
    if(req.method==='POST' && url.pathname==='/profiles/create'){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
        const body=await jsonBody(req);
        const selected=typeof body.imageId==='string'?parseSystemImageId(body.imageId):null;
        if(!selected||!Number.isInteger(body.apiLevel)||selected.apiLevel!==body.apiLevel)return send(res,400,{error:'INVALID_OFFICIAL_IMAGE'});
        const image=(await systemImages()).find(x=>x.apiLevel===selected.apiLevel&&x.abi===selected.abi&&x.flavor===selected.flavor);
        if(!image)return send(res,409,{error:'IMAGE_NOT_INSTALLED'});
        if(process.arch==='x64'&&image.abi==='arm64-v8a')return send(res,409,{error:'HOST_ARCH_UNSUPPORTED'});
        // Include flavor in AVD name: the same API can coexist as Google APIs, Play Store or AOSP.
        const name='JingCang_Test_API'+body.apiLevel+'_'+image.flavor+'_'+image.abi;
        const avdRoot=path.join(homedir(),'.android','avd');
        const targetDir=path.join(avdRoot,name+'.avd');
        const iniPath=path.join(avdRoot,name+'.ini');
        if((await stat(targetDir).catch(()=>null))||(await stat(iniPath).catch(()=>null)))return send(res,409,{error:'AVD_ALREADY_EXISTS'});
        const templatePath=path.join(avdRoot,'Pixel_2.avd','config.ini');
        const template=await readFile(templatePath,'utf8');
        if(!template.includes('image.sysdir.1='))return send(res,503,{error:'TEMPLATE_UNAVAILABLE'});
        const flavorDisplay={default:'AOSP',google_apis:'Google APIs',google_apis_playstore:'Google Play'}[image.flavor];
        const config=template.split(/\r?\n/).filter(line=>!/^AvdId=|^avd.ini.displayname=|^image.sysdir.1=|^abi.type=|^hw.cpu.arch=|^tag.id=|^tag.ids=|^tag.display=|^tag.displaynames=|^target=|^fastboot\.|^PlayStore.enabled=/.test(line)&&!(body.apiLevel<=19&&/^hw.ramSize=|^hw.cpu.ncore=|^hw.lcd.width=|^hw.lcd.height=|^hw.lcd.density=/.test(line))).join('\n')
          +'\nPlayStore.enabled='+(image.flavor==='google_apis_playstore'?'true':'false')
          +'\nAvdId='+name+'\navd.ini.displayname='+name+'\nabi.type='+image.abi+'\nhw.cpu.arch='+image.abi+'\ntarget=android-'+body.apiLevel+'\ntag.id='+image.flavor+'\ntag.ids='+image.flavor+'\ntag.display='+flavorDisplay+'\ntag.displaynames='+flavorDisplay+'\nimage.sysdir.1=system-images\\android-'+body.apiLevel+'\\'+image.flavor+'\\'+image.abi+'\\\nfastboot.forceColdBoot=yes\n'
          +(body.apiLevel<=19?'\nhw.ramSize=1536\nhw.cpu.ncore=2\nhw.lcd.width=720\nhw.lcd.height=1280\nhw.lcd.density=320\n':'');
        await mkdir(targetDir,{recursive:false});
        try{
          await writeFile(path.join(targetDir,'config.ini'),config,{flag:'wx'});
          await writeFile(path.join(targetDir,'.jingcang-mobile-managed'),'v1\n',{flag:'wx'});
          await writeFile(iniPath,'avd.ini.encoding=UTF-8\npath='+targetDir+'\npath.rel=avd\\'+name+'.avd\ntarget=android-'+body.apiLevel+'\n',{flag:'wx'});
        }catch(error){await rm(targetDir,{recursive:true,force:true});await rm(iniPath,{force:true});throw error;}
        return send(res,201,{success:true,id:name,apiLevel:body.apiLevel});
      }finally{lifecycleBusy=false;}
    }
    const removeProfile=/^\/profiles\/([A-Za-z0-9._-]{1,80})\/delete$/.exec(url.pathname);
    if(req.method==='POST' && removeProfile){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
        const name=removeProfile[1];
        if(!/^JingCang_Test_API[0-9]{2,3}_(?:(?:default|google_apis|google_apis_playstore)_)?(?:x86|x86_64|arm64-v8a)$/.test(name)&&!/^JingCang_Samsung_galaxy-(?:s25-ultra|s24-ultra|a55|z-fold6)_API[0-9]{2}_(?:default|google_apis|google_apis_playstore)_(?:x86|x86_64)$/.test(name))return send(res,400,{error:'INVALID_MANAGED_AVD'});
        const base=path.join(homedir(),'.android','avd');
        const directory=path.join(base,name+'.avd');
        if(!(await stat(path.join(directory,'.jingcang-mobile-managed')).catch(()=>null)))return send(res,403,{error:'NOT_MANAGED_AVD'});
        if(managedAvds.has(name))return send(res,409,{error:'MANAGED_AVD_BUSY'});
        const existing=await devices();
        for(const device of existing.filter(x=>x.id.startsWith('emulator-'))){
          const runningName=await adbText(['-s',device.id,'emu','avd','name']).catch(()=>'');
          if(runningName.split(/\r?\n/)[0].trim()===name)return send(res,409,{error:'AVD_RUNNING'});
        }
        // Refuse deletion if Windows Emulator still holds its instance lock.
        // Remove the lock first: a locked handle fails atomically before touching AVD data.
        try{await rm(path.join(directory,'multiinstance.lock'),{force:true});}
        catch{return send(res,409,{error:'AVD_FILE_LOCKED'});}
        try{await rm(directory,{recursive:true,force:true});}
        catch(error){return send(res,409,{error:'AVD_FILES_BUSY',message:String(error.code||'FILE_BUSY')});}
        await rm(path.join(base,name+'.ini'),{force:true});
        return send(res,200,{success:true,id:name});
      }finally{lifecycleBusy=false;}
    }
    const avdAction=/^\/profiles\/([A-Za-z0-9._-]{1,80})\/(start|stop)$/.exec(url.pathname);
    if(req.method==='POST' && avdAction){
      if(lifecycleBusy)return send(res,409,{error:'LIFECYCLE_BUSY'});
      lifecycleBusy=true;
      try{
      const name=avdAction[1],operation=avdAction[2];
      if(operation==='stop'){
        const entry=managedAvds.get(name);
        if(!entry)return send(res,409,{error:'NOT_MANAGED_BY_AGENT'});
        const online=(await devices()).find(d=>d.id===entry.serial);
        if(online){
          const actual=await adbText(['-s',entry.serial,'emu','avd','name']).catch(()=>'');
          if(actual.split(/\r?\n/)[0].trim()!==name)return send(res,409,{error:'MANAGED_DEVICE_MISMATCH'});
          await adbText(['-s',entry.serial,'emu','kill']);
        }else{entry.child?.kill?.();}
        entry.status='stopping';
        await persistManagedAvds();
        return send(res,200,{success:true,status:'stopping',serial:entry.serial});
      }
      if(managedAvds.get(name)?.status==='failed'){managedAvds.delete(name);await persistManagedAvds();}
      if(managedAvds.has(name))return send(res,409,{error:'ALREADY_MANAGED'});
      const online=(await devices()).filter(x=>x.id.startsWith('emulator-'));
      for(const current of online){const activeName=await adbText(['-s',current.id,'emu','avd','name']).catch(()=>'');if(activeName.split(/\r?\n/)[0].trim()===name)return send(res,409,{error:'AVD_ALREADY_RUNNING'});}
      const list=await profiles();
      if(!list.some(p=>p.id===name))return send(res,404,{error:'AVD_NOT_FOUND'});
      const capacity=emulatorCapacity({runningCount:online.length,managedCount:[...managedAvds.values()].filter(v=>!['failed','timeout'].includes(v.status)).length});
      if(!capacity.allowed)return send(res,409,{error:capacity.code,capacity});
      const occupied=new Set([...online.map(x=>x.id),...[...managedAvds.values()].filter(v=>v.serial&&!['failed','timeout'].includes(v.status)).map(v=>v.serial)]);
      const freePort=await findFreeEmulatorPort([...occupied]);
      if(freePort===null)return send(res,409,{error:'NO_FREE_EMULATOR_PORT'});
      const serial='emulator-'+freePort;
      const extraArgs = (/API(1[7-9]|21)/.test(name)) ? ['-gpu', 'off'] : [];
      const child=spawn(emulator,['-avd',name,'-port',String(freePort),'-no-snapshot-save',...extraArgs],{detached:false,stdio:'ignore',windowsHide:true});
      const entry={child,serial,status:'starting',startedAt:Date.now(),error:''};
      // Emulator GUI launcher may fork QEMU; do not pipe stderr through a headless agent.
      child.on('error',error=>{if(managedAvds.get(name)?.child===child){entry.status='failed';entry.error=String(error.message);}});
      child.on('exit',(code,signal)=>{if(managedAvds.get(name)?.child===child){entry.error=('Launcher exit '+code+' '+(signal||'')+' '+entry.error).slice(-900);/* QEMU may outlive emulator.exe launcher; readiness is checked via ADB. */}});
      managedAvds.set(name,entry);
      await persistManagedAvds();
      return send(res,202,{success:true,status:'starting',serial});
      }finally{lifecycleBusy=false;}
    }
    const match=/^\/devices\/([^/]+)\/(screenshot|h264|action|apps|browsers|install|automation)$/.exec(url.pathname);
    if (!match || !validSerial(match[1])) return send(res,404,{error:'NOT_FOUND'});
    const serial=match[1];
    // Control inputs are latency-critical. ADB itself verifies the device is online;
    // enumerating *every* emulator plus all getprop values before each tap adds seconds.
    // All device routes are authenticated; ADB calls target only the requested serial.
    // Inventory does many getprop calls and must not be on a per-frame hot path.
    let release=null;
    if(req.method==='GET'&&(match[2]==='screenshot'||match[2]==='h264')){
      try{release=await targetAndroidRelease(serial);}
      catch{return send(res,404,{error:'DEVICE_OFFLINE'});}
    }
    if(req.method==='GET' && match[2]==='h264'){
      if(isLegacyAndroid(release))return send(res,422,{error:'H264_UNSUPPORTED_ANDROID_VERSION',message:'Android 4.4 does not support raw H.264 screenrecord output; use MJPEG.'});
      if(videoBusy.has(serial))return send(res,409,{error:'VIDEO_ALREADY_RUNNING'});
      videoBusy.add(serial);
      // Android MediaCodec supplies Annex-B H.264 directly, with no host-side encoder.
      const child=spawn(adb,['-s',serial,'exec-out','screenrecord','--output-format=h264','--bit-rate','4000000','--time-limit','175','-'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
      let closed=false;
      const stop=()=>{if(closed)return;closed=true;videoBusy.delete(serial);child.kill();};
      res.writeHead(200,{'Content-Type':'video/h264','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.on('close',stop);
      child.stdout.on('data',chunk=>{if(!closed&&!res.write(chunk))child.stdout.pause();});
      res.on('drain',()=>child.stdout.resume());
      child.stderr.resume();
      child.on('error',()=>{stop();if(!res.destroyed)res.destroy();});
      child.on('close',()=>{stop();if(!res.writableEnded)res.end();});
      return;
    }
    if(req.method==='POST' && match[2]==='automation'){
      if(automationBusy.has(serial))return send(res,409,{error:'AUTOMATION_ALREADY_RUNNING'});
      automationBusy.add(serial);
      try{return send(res,200,await runChromeSmoke(serial));}
      catch(error){return send(res,503,{success:false,error:'AUTOMATION_FAILED',message:String(error.message||error).slice(0,350)});}
      finally{automationBusy.delete(serial);}
    }
    if(req.method==='GET' && match[2]==='browsers'){
      const packages=(await adbText(['-s',serial,'shell','pm','list','packages'])).split(/\r?\n/)
       .filter(x=>x.startsWith('package:')).map(x=>x.slice(8));
      const installed=new Set(packages);
      const browsers=await Promise.all([...browserNames].filter(([pkg])=>installed.has(pkg))
       .map(async ([packageName,name])=>{
         const details=await adbText(['-s',serial,'shell','dumpsys','package',packageName]).catch(()=>'');
         const version=/versionName=([^\s]+)/.exec(details)?.[1]||null;
         return {packageName,name,version};
       }));
      const manufacturer=await adbText(['-s',serial,'shell','getprop','ro.product.manufacturer']).catch(()=>'unknown');
      const model=await adbText(['-s',serial,'shell','getprop','ro.product.model']).catch(()=>'unknown');
      const osVersion=await adbText(['-s',serial,'shell','getprop','ro.build.version.release']).catch(()=>'unknown');
      return send(res,200,{manufacturer,model,osVersion,browsers,source:'adb-installed-packages'});
    }
    if(req.method==='GET' && match[2]==='apps'){
      const result=await adbText(['-s',serial,'shell','pm','list','packages','-3']);
      const packages=result.split(/\r?\n/).filter(x=>x.startsWith('package:')).map(x=>x.slice(8)).filter(x=>/^[a-zA-Z][a-zA-Z0-9_.]{1,180}$/.test(x));
      return send(res,200,{packages});
    }
    if(req.method==='POST' && match[2]==='install'){
      const body=await jsonBody(req,140*1024*1024);
      if(typeof body.base64!=='string' || body.base64.length>Math.ceil(100*1024*1024/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.base64)) return send(res,400,{error:'INVALID_APK'});
      const bytes=Buffer.from(body.base64,'base64');
      if(bytes.length<128 || bytes.length>100*1024*1024 || bytes.subarray(0,4).toString('hex')!=='504b0304' || !bytes.includes(Buffer.from('AndroidManifest.xml'))) return send(res,400,{error:'INVALID_APK'});
      const directory=await mkdtemp(path.join(tmpdir(),'jc-apk-'));
      try{
        const apk=path.join(directory,'test.apk');
        await writeFile(apk,bytes,{flag:'wx'});
        // APKs near 100 MiB often take longer than ordinary 18-second ADB control commands.
        const result=await adbText(['-s',serial,'install','-r',apk],180000);
        return send(res,200,{success:true,result:result.slice(0,500)});
      }finally{await rm(directory,{recursive:true,force:true});}
    }
    if(req.method==='GET' && match[2]==='screenshot'){
      const png=await captureAndroidScreenshot(adb,serial,{legacy:isLegacyAndroid(release)});
      res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','Content-Length':png.length});
      return res.end(png);
    }
    if(req.method==='POST' && match[2]==='action'){
      if(automationBusy.has(serial))return send(res,409,{error:'AUTOMATION_RUNNING'});
      const body=await jsonBody(req);
      if(body.type==='key' && allowedKeys.has(body.key)){
        await performInput(serial,'keyevent',[Number(keyCodes[body.key])]);
      }else if(body.type==='tap' && Number.isInteger(body.x) && Number.isInteger(body.y) && body.x>=0 && body.x<=10000 && body.y>=0 && body.y<=10000){
        await performInput(serial,'tap',[body.x,body.y]);
      }else if((body.type==='launchApp'||body.type==='stopApp') && typeof body.package==='string' && /^[a-zA-Z][a-zA-Z0-9_.]{1,180}$/.test(body.package)){
        const installed=await adbText(['-s',serial,'shell','pm','path',body.package]);
        if(!installed.includes('package:')) return send(res,404,{error:'PACKAGE_NOT_INSTALLED'});
        if(body.type==='launchApp') await adbText(['-s',serial,'shell','monkey','-p',body.package,'-c','android.intent.category.LAUNCHER','1']);
        else await adbText(['-s',serial,'shell','am','force-stop',body.package]);
      }else if(body.type==='uninstallApp' && typeof body.package==='string' && /^[a-zA-Z][a-zA-Z0-9_.]{1,180}$/.test(body.package)){
        const userPackages=await adbText(['-s',serial,'shell','pm','list','packages','-3']);
        if(!userPackages.split(/\r?\n/).includes('package:'+body.package))return send(res,403,{error:'NOT_THIRD_PARTY_APP'});
        const output=await adbText(['-s',serial,'uninstall',body.package]);
        if(!output.includes('Success'))return send(res,409,{error:'UNINSTALL_FAILED'});
      }else if(body.type==='rotate' && (body.orientation==='portrait'||body.orientation==='landscape')){
        const rotation=body.orientation==='landscape'?'1':'0';
        await adbText(['-s',serial,'shell','settings','put','system','accelerometer_rotation','0']);
        await adbText(['-s',serial,'shell','settings','put','system','user_rotation',rotation]);
      }else if(body.type==='text' && typeof body.text==='string' && body.text.length>0 && body.text.length<=120 && /^[A-Za-z0-9 .@:_/-]+$/.test(body.text)){
        await adbText(['-s',serial,'shell','input','text',body.text.replace(/ /g,'%s')]);
      }else if(body.type==='navigate' && typeof body.url==='string' && body.url.length<=2048 && /^https?:\/\//i.test(body.url)){
        const target=new URL(body.url);
        if(!['http:','https:'].includes(target.protocol) || target.username || target.password) return send(res,400,{error:'INVALID_URL'});
        const browserPackage=body.browserPackage===undefined?'com.android.chrome':body.browserPackage;
        if(typeof browserPackage!=='string'||!browserNames.has(browserPackage))return send(res,400,{error:'UNSUPPORTED_BROWSER'});
        const installed=await adbText(['-s',serial,'shell','pm','path',browserPackage]).catch(()=>'');
        if(!installed.includes('package:'))return send(res,409,{error:'BROWSER_NOT_INSTALLED'});
        await adbText(['-s',serial,'shell','am','start','-a','android.intent.action.VIEW','-d',target.href,'-p',browserPackage]);
      }else if(body.type==='swipe' && [body.x1,body.y1,body.x2,body.y2].every(v=>Number.isInteger(v)&&v>=0&&v<=10000) && Number.isInteger(body.duration) && body.duration>=100 && body.duration<=2000){
        await performInput(serial,'swipe',[body.x1,body.y1,body.x2,body.y2,body.duration]);
      }else return send(res,400,{error:'INVALID_ACTION'});
      return send(res,200,{success:true});
    }
    return send(res,405,{error:'METHOD_NOT_ALLOWED'});
  }catch(error){return send(res,503,{error:'AGENT_ERROR',message:String(error.message||error)});}
}).listen(port,host,()=>{
  console.log('Android Device Agent listening on '+host+':'+port);
  if(process.env.JINGCANG_NODE_CONTROL_URL && process.env.JINGCANG_NODE_CREDENTIAL){
    startNodeHeartbeat({nodeId:agentNodeId,credential:process.env.JINGCANG_NODE_CREDENTIAL,controlUrl:process.env.JINGCANG_NODE_CONTROL_URL,platform:process.platform,startedAt:agentStartedAt,managedCount:()=>managedAvds.size,agentUrl:process.env.JINGCANG_ANDROID_AGENT_PUBLIC_URL || 'http://127.0.0.1:'+port,deviceInventory:async()=>{try{return (await devices()).map(d=>({id:d.id,kind:d.kind,state:d.state,booted:!!d.booted}));}catch{return [];}}});
  }
});
