import {inflateRawSync} from 'node:zlib';
import {mkdtemp,mkdir,readFile,writeFile,rename,rm,stat} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import path from 'node:path';

export const OEM_SKIN_SOURCE='https://developer.samsung.com/galaxy-emulator-skin';
export const GALAXY_MODELS=Object.freeze([
 {id:'galaxy-s25-ultra',name:'Galaxy S25 Ultra',width:1440,height:3120,density:450},
 {id:'galaxy-s24-ultra',name:'Galaxy S24 Ultra',width:1440,height:3120,density:450},
 {id:'galaxy-a55',name:'Galaxy A55 5G',width:1080,height:2340,density:420},
 {id:'galaxy-z-fold6',name:'Galaxy Z Fold6',width:1856,height:2160,density:420}
]);
export const MAX_GALAXY_ARCHIVE=20*1024*1024;
const MAX_UNPACKED=100*1024*1024;
const allowedFile=/^(?:layout|hardware\.ini|[^/]+\.(?:png|webp|bmp|ini|xml|txt))$/i;
export const galaxyModel=id=>GALAXY_MODELS.find(model=>model.id===id)||null;

function crc32(bytes){
 let value=0xffffffff;
 for(const b of bytes){value^=b;for(let i=0;i<8;i++)value=value&1?(value>>>1)^0xedb88320:value>>>1;}
 return (value^0xffffffff)>>>0;
}
export function readGalaxySkinArchive(archive){
 if(!Buffer.isBuffer(archive)||archive.length<22||archive.length>MAX_GALAXY_ARCHIVE||archive.readUInt32LE(0)!==0x04034b50)throw Error('INVALID_SKIN_ARCHIVE');
 // Parse the central directory: local headers alone cannot enforce compressed size or paths.
 let footer=-1;
 for(let i=archive.length-22;i>=Math.max(0,archive.length-65557);i--){
  if(archive.readUInt32LE(i)===0x06054b50&&i+22+archive.readUInt16LE(i+20)===archive.length){footer=i;break;}
 }
 if(footer<0)throw Error('INVALID_SKIN_ARCHIVE');
 const count=archive.readUInt16LE(footer+10),length=archive.readUInt32LE(footer+12),start=archive.readUInt32LE(footer+16);
 if(!count||count>400||length===0xffffffff||start===0xffffffff||start+length>footer)throw Error('INVALID_SKIN_ARCHIVE');
 let cursor=start,expanded=0;
 const entries=[];
 for(let i=0;i<count;i++){
  if(cursor+46>start+length||archive.readUInt32LE(cursor)!==0x02014b50)throw Error('INVALID_SKIN_ARCHIVE');
  const flags=archive.readUInt16LE(cursor+8),method=archive.readUInt16LE(cursor+10),hash=archive.readUInt32LE(cursor+16);
  const compressed=archive.readUInt32LE(cursor+20),plain=archive.readUInt32LE(cursor+24);
  const nlen=archive.readUInt16LE(cursor+28),elen=archive.readUInt16LE(cursor+30),clen=archive.readUInt16LE(cursor+32);
  const attrs=archive.readUInt32LE(cursor+38),offset=archive.readUInt32LE(cursor+42);
  if(cursor+46+nlen+elen+clen>start+length||flags&1||![0,8].includes(method)||plain===0xffffffff||compressed===0xffffffff)throw Error('INVALID_SKIN_ARCHIVE');
  const name=archive.subarray(cursor+46,cursor+46+nlen).toString('utf8').replaceAll('\\','/');
  cursor+=46+nlen+elen+clen;
  const parts=name.split('/');
  if(!name||name.startsWith('/')||/^[A-Za-z]:/.test(name)||parts.some(part=>part==='..'||part==='.'||part.includes(':')||part.includes('\0'))||name.length>320)throw Error('UNSAFE_SKIN_ENTRY');
  const file=name.endsWith('/')?null:parts.at(-1);
  if(!file||parts.includes('__MACOSX')||file==='.DS_Store')continue;
  // Reject Unix symlinks; never honor archive paths as filesystem permissions.
  if(((attrs>>>16)&0xf000)===0xa000)throw Error('UNSAFE_SKIN_ENTRY');
  if(!allowedFile.test(file)||plain>30*1024*1024)throw Error('UNSUPPORTED_SKIN_CONTENT');
  expanded+=plain;
  if(expanded>MAX_UNPACKED||offset+30>archive.length||archive.readUInt32LE(offset)!==0x04034b50)throw Error('INVALID_SKIN_ARCHIVE');
  const localNameLen=archive.readUInt16LE(offset+26),localExtraLen=archive.readUInt16LE(offset+28);
  const begin=offset+30+localNameLen+localExtraLen;
  if(begin+compressed>start)throw Error('INVALID_SKIN_ARCHIVE');
  const input=archive.subarray(begin,begin+compressed);
  const bytes=method===0?input:inflateRawSync(input,{maxOutputLength:MAX_UNPACKED});
  if(bytes.length!==plain||crc32(bytes)!==hash)throw Error('INVALID_SKIN_ARCHIVE');
  entries.push({name,bytes});
 }
 if(cursor!==start+length)throw Error('INVALID_SKIN_ARCHIVE');
 const layouts=entries.filter(x=>x.name.endsWith('/layout')||x.name==='layout');
 if(layouts.length!==1)throw Error('SKIN_LAYOUT_REQUIRED');
 const prefix=layouts[0].name.slice(0,-'layout'.length);
 const files=entries.filter(e=>e.name.startsWith(prefix)).map(e=>({path:e.name.slice(prefix.length),bytes:e.bytes}));
 if(files.some(e=>!e.path||e.path.startsWith('/')||e.path.includes('..')))throw Error('UNSAFE_SKIN_ENTRY');
 if(files.length<2)throw Error('SKIN_ASSETS_REQUIRED');
 return files;
}
export class GalaxySkinStore{
 constructor({root=path.join(homedir(),'.android','jingcang-oem','samsung-skins'),avdRoot=path.join(homedir(),'.android','avd'),sdkRoot=path.join(process.env.ANDROID_HOME||path.join(process.env.LOCALAPPDATA||'', 'Android','Sdk'))}={}){
  this.root=root;this.avdRoot=avdRoot;this.sdkRoot=sdkRoot;
 }
 skinPath(modelId){if(!galaxyModel(modelId))throw Error('UNKNOWN_GALAXY_MODEL');return path.join(this.root,modelId);}
 async installed(modelId){return (await stat(path.join(this.skinPath(modelId),'layout')).catch(()=>null))?.isFile()||false;}
 async list(){return Promise.all(GALAXY_MODELS.map(async m=>({...m,installed:await this.installed(m.id),sourceUrl:OEM_SKIN_SOURCE,kind:'android-emulator-skin',os:'Stock Android (not One UI)'})));}
 async import(modelId,encoded){
  if(!galaxyModel(modelId))throw Error('UNKNOWN_GALAXY_MODEL');
  if(typeof encoded!=='string'||encoded.length>Math.ceil(MAX_GALAXY_ARCHIVE/3)*4+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('INVALID_SKIN_ARCHIVE');
  const archive=Buffer.from(encoded,'base64');
  if(archive.length>MAX_GALAXY_ARCHIVE)throw Error('INVALID_SKIN_ARCHIVE');
  const files=readGalaxySkinArchive(archive);
  const destination=this.skinPath(modelId);
  if(await stat(destination).catch(()=>null))throw Error('SKIN_ALREADY_IMPORTED');
  await mkdir(this.root,{recursive:true});
  const temporary=await mkdtemp(path.join(this.root,'.import-'));
  try{
   for(const file of files){
    const target=path.join(temporary,...file.path.split('/'));
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,file.bytes,{flag:'wx'});
   }
   await rename(temporary,destination);
  }catch(error){await rm(temporary,{recursive:true,force:true});throw error;}
  return {modelId,files:files.length,installed:true};
 }
 async createAvd(modelId,imageId){
  const model=galaxyModel(modelId);
  if(!model)throw Error('UNKNOWN_GALAXY_MODEL');
  if(!await this.installed(modelId))throw Error('GALAXY_SKIN_NOT_IMPORTED');
  const match=/^system-images;android-(\d{2});(default|google_apis|google_apis_playstore);(x86|x86_64)$/.exec(imageId||'');
  if(!match||Number(match[1])<19)throw Error('INVALID_OFFICIAL_IMAGE');
  const [,api,flavor,abi]=match;
  const system=path.join(this.sdkRoot,'system-images','android-'+api,flavor,abi,'system.img');
  if(!(await stat(system).catch(()=>null))?.isFile())throw Error('IMAGE_NOT_INSTALLED');
  const avdName='JingCang_Samsung_'+model.id+'_API'+api+'_'+flavor+'_'+abi;
  const dir=path.join(this.avdRoot,avdName+'.avd');
  const ini=path.join(this.avdRoot,avdName+'.ini');
  if(await stat(dir).catch(()=>null)||await stat(ini).catch(()=>null))throw Error('AVD_ALREADY_EXISTS');
  const template=await readFile(path.join(this.avdRoot,'Pixel_2.avd','config.ini'),'utf8').catch(()=>{throw Error('TEMPLATE_UNAVAILABLE');});
  if(!template.includes('image.sysdir.1='))throw Error('TEMPLATE_UNAVAILABLE');
  const display={default:'AOSP',google_apis:'Google APIs',google_apis_playstore:'Google Play'}[flavor];
  const skipped=/^(?:AvdId|avd\.ini\.displayname|image\.sysdir\.1|abi\.type|hw\.cpu\.arch|tag\.(?:id|ids|display|displaynames)|target|fastboot\.[^=]*|PlayStore\.enabled|skin\.[^=]*|showDeviceFrame|hw\.lcd\.(?:width|height|density))=/;
  const defaults=template.split(/\r?\n/).filter(line=>!skipped.test(line)).join('\n');
  const config=defaults+'\nAvdId='+avdName+'\navd.ini.displayname=Samsung '+model.name+' (AOSP emulator)\nimage.sysdir.1=system-images\\android-'+api+'\\'+flavor+'\\'+abi+'\\\ntarget=android-'+api+'\nabi.type='+abi+'\nhw.cpu.arch='+abi+'\ntag.id='+flavor+'\ntag.ids='+flavor+'\ntag.display='+display+'\ntag.displaynames='+display+'\nPlayStore.enabled='+(flavor==='google_apis_playstore'?'true':'false')+'\nshowDeviceFrame=yes\nskin.dynamic=no\nskin.path='+this.skinPath(modelId).replaceAll('\\','/')+'\nskin.name='+modelId+'\nhw.lcd.width='+model.width+'\nhw.lcd.height='+model.height+'\nhw.lcd.density='+model.density+'\nfastboot.forceColdBoot=yes\n';
  await mkdir(dir,{recursive:false});
  try{
   await writeFile(path.join(dir,'config.ini'),config,{flag:'wx'});
   await writeFile(path.join(dir,'.jingcang-mobile-managed'),'v1\n',{flag:'wx'});
   await writeFile(ini,'avd.ini.encoding=UTF-8\npath='+dir+'\npath.rel=avd\\'+avdName+'.avd\ntarget=android-'+api+'\n',{flag:'wx'});
  }catch(error){await rm(dir,{recursive:true,force:true});await rm(ini,{force:true});throw error;}
  return {id:avdName,model:model.name,apiLevel:Number(api),imageId,skinPath:this.skinPath(modelId),runtime:'android-emulator-skin',vendorOs:false};
 }
}
