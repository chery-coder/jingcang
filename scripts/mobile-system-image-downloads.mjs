import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';

const exec=promisify(execFile);
export const IMAGE_ID=/^system-images;android-([1-9][0-9]?);(default|google_apis|google_apis_playstore);(x86|x86_64|arm64-v8a)$/;
export function parseSystemImageId(id){
 const m=IMAGE_ID.exec(id||'');
 if(!m||Number(m[1])<17||Number(m[1])>99)return null;
 return {id,apiLevel:Number(m[1]),flavor:m[2],abi:m[3]};
}
// A stopped AVD still depends on its configured system image.
export function profileUsesSystemImage(profile,imageId){
 const image=parseSystemImageId(imageId);
 if(!image||typeof profile?.systemImage!=='string')return false;
 const actual=profile.systemImage.replace(/\\/g,'/').replace(/\/+/g,'/').replace(/\/+$/,'').toLowerCase();
 return actual.endsWith('/system-images/android-'+image.apiLevel+'/'+image.flavor+'/'+image.abi)||
  actual==='system-images/android-'+image.apiLevel+'/'+image.flavor+'/'+image.abi;
}
export function parseSdkImageCatalog(raw){
 const ids=new Set();
 for(const line of raw.split(/\r?\n/)){
  const m=/^\s*(system-images;android-\d+;(?:default|google_apis|google_apis_playstore);(?:x86_64|x86|arm64-v8a))\s*\|/.exec(line);
  if(m&&parseSystemImageId(m[1]))ids.add(m[1]);
 }
 return [...ids].map(parseSystemImageId).sort((a,b)=>b.apiLevel-a.apiLevel||a.flavor.localeCompare(b.flavor)||a.abi.localeCompare(b.abi));
}
export function parseSdkLicenseStatus(output){
 if(/All SDK package licenses accepted\.?/i.test(output||''))return {pending:0,total:null};
 const found=/([0-9]+)\s+of\s+([0-9]+)\s+SDK package licenses? not accepted/i.exec(output||'');
 if(found)return {pending:Number(found[1]),total:Number(found[2])};

 return null;
}
export function androidVersionForApi(api){
 return ({17:'4.2',18:'4.3',19:'4.4',21:'5.0',22:'5.1',23:'6.0',24:'7.0',25:'7.1',26:'8.0',27:'8.1',28:'9',29:'10',30:'11',31:'12',32:'12L',33:'13',34:'14',35:'15',36:'16'})[api]||'API '+api;
}
export function resolveJavaHome(){
 if(process.env.JINGCANG_JAVA_HOME)return process.env.JINGCANG_JAVA_HOME;
 const studioJbr=process.platform==='win32'?'C:\\Program Files\\Android\\Android Studio\\jbr':'/Applications/Android Studio.app/Contents/jbr/Contents/Home';
 if(existsSync(path.join(studioJbr,process.platform==='win32'?'bin/java.exe':'bin/java'))){
  return studioJbr;
 }
 return process.env.JAVA_HOME||studioJbr;
}
export class AndroidImageDownloads{
 constructor({sdkRoot=process.env.ANDROID_HOME||path.join(process.env.LOCALAPPDATA||path.join(homedir(),'AppData','Local'),'Android','Sdk'),javaHome=resolveJavaHome(),spawnImpl=spawn,execImpl=exec}={}){
  this.sdkRoot=sdkRoot;this.javaHome=javaHome;this.spawnImpl=spawnImpl;this.execImpl=execImpl;
  this.command=path.join(sdkRoot,'cmdline-tools','latest','bin',process.platform==='win32'?'sdkmanager.bat':'sdkmanager');
  this.state={status:'idle',packageId:null,progress:null,message:'',updatedAt:null};this.catalogCache=null;
  this.licenseState={status:'unchecked',pending:null,total:null,message:'',updatedAt:null};this.licenseBusy=false;
 }
 env(){return {...process.env,JAVA_HOME:this.javaHome,ANDROID_HOME:this.sdkRoot,ANDROID_SDK_ROOT:this.sdkRoot};}
 async catalog(force=false){
  if(!force&&this.catalogCache&&Date.now()-this.catalogCache.time<15*60000)return this.catalogCache.items;
  const args=process.platform==='win32'?['/d','/s','/c',`""${this.command}" --list --include_obsolete --channel=0"`]:['--list','--include_obsolete','--channel=0'];
  const {stdout}=await this.execImpl(process.platform==='win32'?'cmd.exe':this.command,args,{env:this.env(),windowsHide:true,windowsVerbatimArguments:process.platform==='win32',timeout:90000,maxBuffer:20*1024*1024});
  const items=parseSdkImageCatalog(stdout);
  if(!items.length)throw Error('OFFICIAL_IMAGE_CATALOG_EMPTY');
  this.catalogCache={time:Date.now(),items};
  return items;
 }
 async installed(id){
  const info=parseSystemImageId(id);if(!info)return false;
  return Boolean((await stat(path.join(this.sdkRoot,'system-images','android-'+info.apiLevel,info.flavor,info.abi,'system.img')).catch(()=>null))?.isFile());
 }
 snapshot(){return {...this.state};}
 licenseSnapshot(){return {...this.licenseState};}
 async licenses({accept=false}={}){
  if(this.licenseBusy)throw Error('LICENSE_BUSY');
  if(['queued','downloading','verifying','removing'].includes(this.state.status))throw Error('DOWNLOAD_BUSY');
  this.licenseBusy=true;
  const update=patch=>{this.licenseState={...this.licenseState,...patch,updatedAt:new Date().toISOString()};};
  update({status:accept?'accepting':'checking',message:accept?'正在按你的确认交由 Android SDK Manager 接受许可':'正在检查 Android SDK 许可'});
  try{
   // A license check answers NO and never modifies acceptance.
   // Accepting all is only requested after the administrator explicitly agrees in the UI.
   const commandLine='""'+this.command+'" --licenses"';
   const bin=process.platform==='win32'?'cmd.exe':this.command;
   const args=process.platform==='win32'?['/d','/s','/c',commandLine]:['--licenses'];
   const result=await new Promise((resolve,reject)=>{
    let output='',settled=false;
    let child;
    try{child=this.spawnImpl(bin,args,{env:this.env(),windowsHide:true,windowsVerbatimArguments:process.platform==='win32',stdio:['pipe','pipe','pipe']});}
    catch(error){reject(error);return;}
    const complete=(error,code)=>{
     if(settled)return;settled=true;clearTimeout(timer);
     if(error)reject(error);else resolve({code,output});
    };
    const timer=setTimeout(()=>{child.kill();complete(Error('LICENSE_CHECK_TIMEOUT'));},120000);
    child.stdout?.on('data',chunk=>{output=(output+String(chunk)).slice(-18000);});
    child.stderr?.on('data',chunk=>{output=(output+String(chunk)).slice(-18000);});
    child.on('error',error=>complete(error));
    child.on('close',code=>complete(null,code));
    child.stdin?.on('error',()=>{});
    child.stdin?.end(accept?'y\n'.repeat(64):'n\n');
   });
   const info=parseSdkLicenseStatus(result.output);
   if(result.code!==0||!info)throw Error('LICENSE_STATUS_UNAVAILABLE');
   if(accept&&info.pending!==0)throw Error('LICENSE_ACCEPT_INCOMPLETE');
   update({status:info.pending===0?'accepted':'required',pending:info.pending,total:info.total,
    message:info.pending===0?'所有 Android SDK 许可已接受，可以重新下载镜像':info.pending+' 项 Android SDK 许可尚未接受'});
   return this.licenseSnapshot();
  }catch(error){
   const code=String(error?.message||error).slice(0,120);
   update({status:'failed',message:code});
   throw Error(code);
  }finally{this.licenseBusy=false;}
 }
 async start(id){
  const info=parseSystemImageId(id);
  if(!info)throw Error('INVALID_OFFICIAL_IMAGE');
  if(['queued','downloading','verifying','removing'].includes(this.state.status)||this.licenseBusy)throw Error('DOWNLOAD_BUSY');
  if(await this.installed(id))throw Error('IMAGE_ALREADY_INSTALLED');
  const update=(patch)=>{this.state={...this.state,...patch,updatedAt:new Date().toISOString()};};
  update({status:'queued',packageId:id,progress:0,message:'正在启动 Android SDK Manager'});
  const commandLine=`""${this.command}" "${id}""`;
  const bin=process.platform==='win32'?'cmd.exe':this.command;
  const args=process.platform==='win32'?['/d','/s','/c',commandLine]:[id];
  let child;
  try{child=this.spawnImpl(bin,args,{env:this.env(),windowsHide:true,windowsVerbatimArguments:process.platform==='win32',stdio:['ignore','pipe','pipe']});}
  catch(error){update({status:'failed',message:String(error.message||error)});throw error;}
  update({status:'downloading',message:'正在从 Android 官方 SDK 仓库下载'});
  let trailing='';
  const capture=(chunk)=>{
   const message=(trailing+String(chunk)).replace(/\x1b\[[0-9;]*m/g,'');
   trailing=message.slice(-1200);
   const percents=[...message.matchAll(/(?:^|\s|\[)(\d{1,3})%(?=\s|\]|$)/g)];
   const latest=percents.at(-1);
   if(latest)update({progress:Math.min(99,Number(latest[1]))});
   if(/license.*not accepted|licenses have not been accepted/i.test(message))update({message:'Android SDK 协议尚未接受，请在主机 SDK Manager 中接受授权'});
  };
  child.stdout?.on('data',capture);child.stderr?.on('data',capture);
  child.on('error',error=>update({status:'failed',message:'SDK Manager 启动失败：'+String(error.message||error).slice(0,220)}));
  child.on('close',code=>{void (async()=>{
   if(code===0&&await this.installed(id)){update({status:'installed',progress:100,message:'镜像下载及安装完成'});this.catalogCache=null;}
   else update({status:'failed',message:this.state.message.includes('授权')?this.state.message:'镜像下载失败（退出码 '+code+'），检查网络、磁盘及 SDK 授权'});
  })();});
  return this.snapshot();
 }
 async remove(id,{profiles=[]}={}){
  if(!parseSystemImageId(id))throw Error('INVALID_OFFICIAL_IMAGE');
  if(['queued','downloading','verifying','removing'].includes(this.state.status)||this.licenseBusy)throw Error('DOWNLOAD_BUSY');
  const usedBy=profiles.filter(profile=>profileUsesSystemImage(profile,id)).map(p=>p.id);
  if(usedBy.length)throw Object.assign(Error('IMAGE_IN_USE'),{usedBy});
  if(!await this.installed(id))throw Error('IMAGE_NOT_INSTALLED');
  const update=patch=>{this.state={...this.state,...patch,updatedAt:new Date().toISOString()};};
  update({status:'removing',packageId:id,progress:null,message:'正在使用 Android SDK Manager 卸载镜像'});
  try{
   // Uninstall via the official SDK tool to clean up both image files and package metadata.
   const commandLine='"'+this.command+'" --uninstall "'+id+'"';
   const bin=process.platform==='win32'?'cmd.exe':this.command;
   const args=process.platform==='win32'?['/d','/s','/c','"'+commandLine+'"']:['--uninstall',id];
   await this.execImpl(bin,args,{env:this.env(),windowsHide:true,windowsVerbatimArguments:process.platform==='win32',timeout:120000,maxBuffer:2*1024*1024});
   if(await this.installed(id))throw Error('IMAGE_REMOVE_INCOMPLETE');
   update({status:'removed',message:'镜像卸载完成'});this.catalogCache=null;
   return this.snapshot();
  }catch(error){
   const detail=String(error?.code||error?.message||error).slice(0,160);
   update({status:'remove_failed',message:'镜像卸载失败：'+detail});
   throw Error(detail==='IMAGE_REMOVE_INCOMPLETE'?detail:'IMAGE_REMOVE_FAILED');
  }
 }
}
