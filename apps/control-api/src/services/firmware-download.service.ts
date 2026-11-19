import fs from 'node:fs';
import {Readable} from 'node:stream';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {findOtaRelease,isTrustedOfficialReleaseUrl} from './oem-models.service.js';

export type DownloadJob = {
 id:string;releaseId:string;filename:string;model:string;version:string;sha256:string;
 state:'queued'|'downloading'|'verifying'|'complete'|'failed'|'cancelled';
 bytes:number;totalBytes:number|null;error:string|null;createdAt:string;finishedAt?:string;
};
const maxFirmwareBytes=6*1024*1024*1024; // physical-device OTA only
const location=process.env.JINGCANG_FIRMWARE_STORE ||
 path.resolve(process.env.JINGCANG_ROOT||process.cwd(),'data','artifacts','firmware');
type InternalJob={public:DownloadJob;abort:AbortController;filePath:string};
const jobs=new Map<string,InternalJob>();
try{
 fs.mkdirSync(location,{recursive:true});
 for(const name of fs.readdirSync(location)){
  if(!/^fw-[a-f0-9-]{36}-[A-Za-z0-9_.-]+\.zip\.json$/.test(name))continue;
  const parsed=JSON.parse(fs.readFileSync(path.join(location,name),'utf8')) as DownloadJob;
  if(!/^fw-[a-f0-9-]{36}$/.test(parsed.id)||!/^[a-z0-9_.-]+\.zip$/i.test(parsed.filename))continue;
  const filePath=path.join(location,parsed.id+'-'+parsed.filename);
  if(parsed.state==='complete'&&!fs.existsSync(filePath))continue;
  if(['queued','downloading','verifying'].includes(parsed.state)){
   parsed.state='failed';parsed.error='服务器重启导致下载中断，请重新发起下载';
  }
  jobs.set(parsed.id,{public:parsed,abort:new AbortController(),filePath});
 }
}catch{/* Firmware storage may not be mounted until the service starts. */}
function visible(j:InternalJob):DownloadJob{return {...j.public}}
function safeRedirect(response:Response,current:string){
 if(![301,302,303,307,308].includes(response.status))return null;
 const target=new URL(response.headers.get('location')||'',current).href;
 if(!isTrustedOfficialReleaseUrl(target))throw Error('下载被重定向到未授权域名');
 return target;
}
async function run(j:InternalJob){
 const data=j.public;
 const tmp=j.filePath+'.part';
 let f: fsp.FileHandle|undefined;
 try{
  await fsp.mkdir(location,{recursive:true});
  const disk=await fsp.statfs(location);
  if(Number(disk.bavail)*Number(disk.bsize)<1024*1024*1024)throw Error('固件目录剩余空间不足 1 GiB');
  const release=findOtaRelease(data.releaseId);
  if(!release)throw Error('固件清单版本不存在');
  data.state='downloading';
  let url=release.url;
  let response:Response|undefined;
  for(let i=0;i<4;i++){
   if(!isTrustedOfficialReleaseUrl(url))throw Error('无效的官方固件地址');
   response=await fetch(url,{redirect:'manual',signal:j.abort.signal,
    headers:{'User-Agent':'JingCang-Firmware-Downloader/1.0','Accept':'application/octet-stream,application/zip,*/*'}});
   const redirect=safeRedirect(response,url);
   if(redirect){await response.body?.cancel();url=redirect;continue}
   break;
  }
  if(!response||!response.ok||!response.body)throw Error('官方固件源响应异常：HTTP '+(response?.status||'none'));
  const declared=Number(response.headers.get('content-length'));
  if(declared>maxFirmwareBytes)throw Error('固件超出 6 GiB 安全限制');
  const freeBytes=Number(disk.bavail)*Number(disk.bsize);
  if(declared>0&&declared+512*1024*1024>freeBytes)throw Error('磁盘剩余空间不足以保存固件及校验缓存');
  data.totalBytes=declared>0?declared:null;
  const hash=createHash('sha256');
  f=await fsp.open(tmp,'wx');
  for await(const chunk of Readable.fromWeb(response.body as any)){
   if(j.abort.signal.aborted)throw Error('CANCELLED');
   data.bytes+=chunk.byteLength;
   if(data.bytes>maxFirmwareBytes)throw Error('固件超出 6 GiB 安全限制');
   hash.update(chunk);
   await f.writeFile(chunk);
  }
  await f.sync();await f.close();f=undefined;
  if(data.totalBytes!==null&&data.bytes!==data.totalBytes)throw Error('下载文件大小与服务器响应不符');
  data.state='verifying';
  if(hash.digest('hex')!==data.sha256)throw Error('SHA-256 校验失败，已删除下载文件');
  await fsp.rename(tmp,j.filePath);
  data.state='complete';
 }catch(e){
  data.state=j.abort.signal.aborted?'cancelled':'failed';
  data.error=e instanceof Error?e.message:String(e);
 }finally{
  await f?.close().catch(()=>{});
  if(data.state!=='complete')await fsp.rm(tmp,{force:true}).catch(()=>{});
  data.finishedAt=new Date().toISOString();
  await fsp.mkdir(location,{recursive:true}).catch(()=>{});
  await fsp.writeFile(j.filePath+'.json',JSON.stringify(data)).catch(()=>{});
 }
}
export function createFirmwareDownload(releaseId:string){
 const release=findOtaRelease(releaseId);
 if(!release)throw Error('RELEASE_NOT_FOUND');
 const running=[...jobs.values()].find(j=>['queued','downloading','verifying'].includes(j.public.state));
 if(running)throw Error('DOWNLOAD_IN_PROGRESS');
 const previous=[...jobs.values()].find(j=>j.public.releaseId===releaseId&&j.public.state==='complete');
 if(previous)return visible(previous);
 if(jobs.size>=60){
  for(const [key,job] of jobs){if(['complete','failed','cancelled'].includes(job.public.state)){jobs.delete(key);if(jobs.size<50)break}}
 }
 const id='fw-'+randomUUID(),filename=release.filename;
 const item:InternalJob={
  public:{id,releaseId,filename,model:release.model,version:release.version,sha256:release.sha256,
   state:'queued',bytes:0,totalBytes:null,error:null,createdAt:new Date().toISOString()},
  abort:new AbortController(),filePath:path.join(location,id+'-'+filename)
 };
 jobs.set(id,item);
 void run(item);
 return visible(item);
}
export function getFirmwareDownload(id:string){const j=jobs.get(id);return j?visible(j):null}
export function listFirmwareDownloads(){
 return [...jobs.values()].map(visible).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,60);
}
export function cancelFirmwareDownload(id:string){
 const j=jobs.get(id);
 if(!j)return null;
 if(['queued','downloading','verifying'].includes(j.public.state)){j.abort.abort();j.public.state='cancelled'}
 return visible(j);
}
export function completedFirmwareFile(id:string){
 const j=jobs.get(id);
 if(!j||j.public.state!=='complete'||!fs.existsSync(j.filePath))return null;
 return {filePath:j.filePath,filename:j.public.filename};
}
