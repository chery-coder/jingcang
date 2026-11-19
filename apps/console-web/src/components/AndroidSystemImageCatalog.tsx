import {useEffect,useMemo,useState} from 'react';
import './android-system-images.css';
import {CheckCircle2,Download,HardDrive,LoaderCircle,Play,RefreshCw,AlertCircle} from 'lucide-react';

export type CatalogImage={id:string;apiLevel:number;flavor:string;abi:string};
export type LocalImage={apiLevel:number;flavor:string;abi:string;installed:boolean};
export type ImageProfile={id:string;systemImage:string;lifecycle?:{status:string;serial:string}|null};
type DownloadState={status:string;packageId:string|null;progress:number|null;message:string};
type LicenseState={status:string;pending:number|null;total:number|null;message:string};
type Props={installed:LocalImage[];profiles:ImageProfile[];onChanged:()=>Promise<void>};
const androidVersion=(n:number)=>({17:'4.2',18:'4.3',19:'4.4',21:'5.0',22:'5.1',23:'6.0',24:'7.0',25:'7.1',26:'8.0',27:'8.1',28:'9',29:'10',30:'11',31:'12',32:'12L',33:'13',34:'14',35:'15',36:'16'} as Record<number,string>)[n]||'API '+n;
const flavorName=(v:string,api?:number)=>api===17&&v==='default'?'Google APIs（旧版 default 包）':v==='google_apis_playstore'?'Google Play':v==='google_apis'?'Google APIs':'AOSP';
async function request<T>(url:string,init?:RequestInit):Promise<T>{
 const r=await fetch(url,init);
 const body=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(body.error?.message||body.error?.code||body.error?.error||'HTTP '+r.status);
 return body.data as T;
}
export function AndroidSystemImageCatalog({installed,profiles,onChanged}:Props){
 const [catalog,setCatalog]=useState<CatalogImage[]>([]);
 const [directInstalled,setDirectInstalled]=useState<LocalImage[]>([]);
 const [selectedApi,setSelectedApi]=useState<number|null>(null);
 const [selectedFlavor,setSelectedFlavor]=useState('google_apis');
 const [selectedAbi,setSelectedAbi]=useState('x86_64');
 const [catalogLoading,setCatalogLoading]=useState(false);
 const [busy,setBusy]=useState(false);
 const [state,setState]=useState<DownloadState|null>(null);
 const [licenses,setLicenses]=useState<LicenseState|null>(null);
 const [licenseBusy,setLicenseBusy]=useState(false);
 const [licenseConsent,setLicenseConsent]=useState(false);
 const [feedback,setFeedback]=useState<{error:boolean;text:string;packageId?:string}|null>(null);
 const localInstalled=useMemo(()=>{const values=new Map<string,LocalImage>();for(const i of [...installed,...directInstalled])values.set(`${i.apiLevel}:${i.flavor}:${i.abi}`,i);return [...values.values()];},[installed,directInstalled]);
 const installedCatalog=useMemo(()=>localInstalled.map(i=>({id:`system-images;android-${i.apiLevel};${i.flavor};${i.abi}`,...i})),[localInstalled]);
 const images=useMemo(()=>{
  const merged=new Map<string,CatalogImage>(installedCatalog.map(i=>[i.id,i]));
  for(const i of catalog)merged.set(i.id,i);
  return [...merged.values()].sort((a,b)=>b.apiLevel-a.apiLevel||a.flavor.localeCompare(b.flavor)||a.abi.localeCompare(b.abi));
 },[installedCatalog,catalog]);
 const apis=[...new Set(images.map(i=>i.apiLevel))].sort((a,b)=>b-a);
 const api=selectedApi!==null&&apis.includes(selectedApi)?selectedApi:apis[0];
 const flavors=[...new Set(images.filter(i=>i.apiLevel===api).map(i=>i.flavor))].sort();
 const flavor=flavors.includes(selectedFlavor)?selectedFlavor:flavors[0];
 const abis=[...new Set(images.filter(i=>i.apiLevel===api&&i.flavor===flavor).map(i=>i.abi))];
 const abi=abis.includes(selectedAbi)?selectedAbi:abis[0];
 const image=images.find(i=>i.apiLevel===api&&i.flavor===flavor&&i.abi===abi);
 const alreadyInstalled=localInstalled.some(i=>i.apiLevel===api&&i.flavor===flavor&&i.abi===abi&&i.installed);
 const avdName=image?`JingCang_Test_API${api}_${flavor}_${abi}`:'';
 const existingProfile=profiles.find(p=>p.id===avdName);
 const activeDownload=['downloading','queued','verifying'].includes(state?.status||'');
 const selectedDownloading=activeDownload&&!!image&&state?.packageId===image.id;
 const otherDownloading=activeDownload&&!!state?.packageId&&state.packageId!==image?.id;
 const backgroundTarget=otherDownloading?state?.packageId?.match(/^system-images;android-(\d+);(default|google_apis|google_apis_playstore);(x86|x86_64|arm64-v8a)$/):null;
 const backgroundLabel=backgroundTarget?'Android '+androidVersion(Number(backgroundTarget[1]))+' · '+flavorName(backgroundTarget[2],Number(backgroundTarget[1]))+' · '+backgroundTarget[3]:state?.packageId||'其他镜像';
 const incompatible=abi==='arm64-v8a';
 async function loadCatalog(force=false){
  setCatalogLoading(true);setFeedback(null);
  try{
   const data=await request<{images:CatalogImage[]}>(`/api/v1/mobile/system-images/catalog${force?'?refresh=1':''}`);
   setCatalog(data.images||[]);
   if(data.images?.length)setFeedback({error:false,text:'已读取 Android 官方 SDK 镜像目录'});
  }catch(error){setFeedback({error:true,text:'官方目录获取失败：'+String(error)+'；仍可使用已安装镜像'});}
  finally{setCatalogLoading(false);}
 }
 // Parent inventory is authoritative after image uninstall; discard stale local installation cache.
 useEffect(()=>{setDirectInstalled(installed);},[installed]);
 useEffect(()=>{let live=true;void request<{images:LocalImage[]}>('/api/v1/mobile/system-images').then(data=>{if(live)setDirectInstalled(data.images||[]);}).catch(()=>{});void loadCatalog();return ()=>{live=false};},[]);
 useEffect(()=>{
  let mounted=true;
  const update=async()=>{
   try{
    const data=await request<{download:DownloadState}>('/api/v1/mobile/system-images/download');
    if(!mounted)return;
    setState(current=>{
     const next=data.download;
     if(current?.status!=='installed'&&next.status==='installed'){
      void onChanged();void request<{images:LocalImage[]}>('/api/v1/mobile/system-images').then(data=>setDirectInstalled(data.images||[])).catch(()=>{});setFeedback({error:false,text:'系统镜像安装完成，可以创建并启动模拟器',packageId:next.packageId||undefined});
     }else if(current?.status!=='failed'&&next.status==='failed')setFeedback({error:true,text:next.message,packageId:next.packageId||undefined});
     return next;
    });
   }catch{/* Agent may be starting; catalog remains usable. */}
  };
  void update();const interval=setInterval(()=>void update(),2500);
  return ()=>{mounted=false;clearInterval(interval)};
 },[onChanged]);
 async function checkLicenses(){
  if(licenseBusy)return;
  setLicenseBusy(true);
  try{const data=await request<{licenses:LicenseState}>('/api/v1/mobile/system-images/licenses');setLicenses(data.licenses);}
  catch(error){setLicenses({status:'failed',pending:null,total:null,message:'SDK 许可检查失败：'+String(error)});}
  finally{setLicenseBusy(false);}
 }
 async function acceptLicenses(){
  if(licenseBusy||!licenseConsent)return;
  setLicenseBusy(true);
  try{
   const data=await request<{licenses:LicenseState}>('/api/v1/mobile/system-images/licenses/accept',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({acceptedTerms:true})
   });
   setLicenses(data.licenses);setLicenseConsent(false);
  }catch(error){setLicenses({status:'failed',pending:null,total:null,message:'SDK 许可授权失败：'+String(error)});}
  finally{setLicenseBusy(false);}
 }
 async function download(){
  if(!image||busy||licenseBusy||activeDownload)return;
  const packageId=image.id;
  setBusy(true);setFeedback(null);
  try{
   const data=await request<{download:DownloadState}>('/api/v1/mobile/system-images/download',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packageId})
   });
   setState(data.download);setFeedback({error:false,text:'已提交后台下载任务；切换版本不会中断下载',packageId});
  }catch(error){setFeedback({error:true,text:'下载失败：'+String(error),packageId});}
  finally{setBusy(false);}
 }
 async function createAndStart(){
  if(!image||busy)return;
  const packageId=image.id;
  setBusy(true);setFeedback(null);
  try{
   let target=existingProfile?.id;
   if(!target){
    const result=await request<{id:string}>('/api/v1/mobile/profiles/create',{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiLevel:api,imageId:image.id})
    });
    target=result.id;
    await onChanged();
   }
   if(!target)throw Error('AVD 未创建成功');
   const result=await request<{status:string}>('/api/v1/mobile/profiles/'+encodeURIComponent(target)+'/start',{method:'POST'});
   setFeedback({error:false,text:'模拟器已提交启动（'+(result.status||'starting')+'），请在下方查看实际启动状态',packageId});
   await onChanged();
  }catch(error){setFeedback({error:true,text:'创建或启动失败：'+String(error),packageId});}
  finally{setBusy(false);}
 }
 return <section className="card mobile-panel mobile-sdk-panel">
  <div className="mobile-section-heading"><div><h2><HardDrive size={19}/> 自定义 Android 系统镜像</h2><p>从 Android 官方 SDK 仓库选择版本、Google 服务类型和 CPU 架构，下载后创建并启动独立 AVD</p></div>
   <button type="button" className="btn-secondary mobile-sdk-refresh" disabled={catalogLoading} onClick={()=>void loadCatalog(true)}><RefreshCw size={15}/>{catalogLoading?'正在查询…':'刷新官方目录'}</button>
  </div>
  {otherDownloading&&<div className="mobile-sdk-background-download" role="status">
   <span><LoaderCircle size={15}/> 后台正在下载 {backgroundLabel}{state?.progress!=null?" · "+state.progress+"%":""}，当前版本不受影响。</span>
   {backgroundTarget&&<button type="button" className="btn-secondary" onClick={()=>{setSelectedApi(Number(backgroundTarget[1]));setSelectedFlavor(backgroundTarget[2]);setSelectedAbi(backgroundTarget[3]);}}>查看任务</button>}
  </div>}
  <div className="mobile-sdk-caption">Android 版本 / API Level</div>
  <div className="mobile-sdk-versions" role="group" aria-label="选择 Android 版本">
   {apis.map(n=><button type="button" key={n} className={'mobile-sdk-chip '+(api===n?'active':'')} onClick={()=>{const installedChoice=localInstalled.find(i=>i.apiLevel===n&&i.installed);setSelectedApi(n);setSelectedFlavor(installedChoice?.flavor||'google_apis');setSelectedAbi(installedChoice?.abi||'x86_64');}}>Android {androidVersion(n)} <small>API {n}</small></button>)}
  </div>
  <div className="mobile-sdk-choices">
   <div><div className="mobile-sdk-caption">系统镜像类型</div><div className="mobile-sdk-options">{flavors.map(f=><button type="button" key={f} className={'mobile-sdk-chip '+(flavor===f?'active':'')} onClick={()=>{setSelectedFlavor(f);setSelectedAbi('x86_64');}}>{flavorName(f,api)}</button>)}</div></div>
   <div><div className="mobile-sdk-caption">CPU 架构</div><div className="mobile-sdk-options">{abis.map(a=><button type="button" key={a} className={'mobile-sdk-chip '+(abi===a?'active':'')} onClick={()=>setSelectedAbi(a)}>{a}</button>)}</div></div>
  </div>
  {image?<div className="mobile-sdk-selection"><div><strong>Android {androidVersion(api)} · API {api} · {flavorName(flavor,api)} · {abi}</strong><code>{image.id}</code></div>
   <span className={'mobile-sdk-state '+(alreadyInstalled?'ready':'')}>{alreadyInstalled?<><CheckCircle2 size={15}/> 已安装</>:<>{selectedDownloading?<><LoaderCircle size={15}/> 下载中</>:<><Download size={15}/> 可下载</>}</>}</span></div>:<p>未找到此版本的官方镜像。</p>}
  {incompatible&&<p className="mobile-sdk-warning"><AlertCircle size={15}/> 当前 Windows x86_64 节点不支持运行 ARM64 模拟器，请选择 x86 或 x86_64 镜像。</p>}
  {selectedDownloading&&<div className="mobile-sdk-progress" role="status"><LoaderCircle size={16}/> 正在下载 {state?.packageId} · {state?.progress!==null?state?.progress+'%':'检查官方仓库'}<div className="mobile-sdk-track"><span style={{width:(state?.progress||2)+'%'}}/></div></div>}
  {feedback&&(!feedback.packageId||feedback.packageId===image?.id)&&<p className={feedback.error?'mobile-sdk-warning':'mobile-sdk-success'} role={feedback.error?'alert':'status'}>{feedback.text}</p>}
  {!alreadyInstalled&&<div className="mobile-sdk-license-panel">
   <div className="mobile-sdk-license-head"><div><strong>Android SDK 许可状态</strong><p>SDK Manager 必须在 Windows 主机上接受对应协议，才能下载系统镜像。</p></div>
    <button className="btn-secondary" type="button" disabled={licenseBusy||activeDownload} onClick={()=>void checkLicenses()}><RefreshCw size={15}/>{licenseBusy?'正在处理…':'检查 SDK 授权'}</button>
   </div>
   {licenses&&<p className={licenses.status==='required'||licenses.status==='failed'?'mobile-sdk-license-needed':'mobile-sdk-license-ok'} role="status">{licenses.message}</p>}
   {licenses?.status==='required'&&<div className="mobile-sdk-license-approval">
    <p>请先阅读 <a href="https://developer.android.com/studio/terms" target="_blank" rel="noopener noreferrer">Android SDK 官方许可条款</a>。部分 SDK 组件还具有独立条款，可在主机通过 <code>sdkmanager --licenses</code> 查看。</p>
    <label><input type="checkbox" checked={licenseConsent} onChange={e=>setLicenseConsent(e.target.checked)}/> 我已阅读相关许可并明确授权 Windows 主机接受本次检测到的全部待处理 Android SDK 许可。</label>
    <button type="button" className="btn-secondary" disabled={!licenseConsent||licenseBusy} onClick={()=>void acceptLicenses()}><CheckCircle2 size={15}/> 接受待处理 SDK 许可</button>
   </div>}
  </div>}
  <div className="mobile-sdk-actions">
   {!alreadyInstalled?<button type="button" className="mobile-env-button mobile-env-button-primary" disabled={!image||busy||licenseBusy||licenses?.status==='required'||activeDownload||incompatible} onClick={()=>void download()}><Download size={16}/> {selectedDownloading?'正在下载…':otherDownloading?'其他镜像下载中':licenses?.status==='required'?'请先完成 SDK 授权':'下载所选系统镜像'}</button>:
   <button type="button" className="mobile-env-button mobile-env-button-primary" disabled={busy||incompatible||!!existingProfile?.lifecycle&&['ready','starting','external'].includes(existingProfile.lifecycle.status)} onClick={()=>void createAndStart()}><Play size={16}/> {existingProfile?'启动已有 AVD':'创建并启动 AVD'}</button>}
  </div>
 </section>;
}
