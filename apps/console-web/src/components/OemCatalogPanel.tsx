import { CustomSelect } from './CustomSelect';
import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Smartphone, Globe2, Download, Search, ChevronLeft, ChevronRight } from 'lucide-react';

type Manufacturer = {
 id:string;name:string;osFamily:string;browser:string;browserPackages:string[];
 models:string[];sourceUrl:string;sourceLabel:string;
 sourceType:'factory-images'|'vendor-updater'|'firmware-portal'|'support';installation:string;
};
type ModelVariant={device:string;model:string;source:'google-play'|'curated'};
type Model={id:string;brand:string;name:string;device:string;model:string;source:'google-play'|'curated';variants:ModelVariant[]};
type Brand={name:string;count:number};
type Release={id:string;model:string;codeName:string;version:string;filename:string;sha256:string;runtime:string};
type Job={id:string;filename:string;model:string;version:string;state:string;bytes:number;totalBytes:number|null;error:string|null};
type DetectedBrowser={packageName:string;name:string;version?:string|null};
type DetectedDevice={manufacturer:string;model:string;osVersion:string;browsers:DetectedBrowser[]};
type Props={sessionId:string|null;preferredBrand?:string;mode?:'firmware'|'browser'};
type ModelResource={
 brand:string;model:string;status:'official_ota_records'|'official_ota_available'|'no_verified_firmware';
 hardwareModel:string|null;firmwareDownloadReady:boolean;
 officialVersions:{version:string;date:string|null;source:string}[];
 tools:{name:string;version:string;available:boolean;type:string;downloadUrl:string|null}[];
 support:{url:string;label:string;type:string};note:string;
};
const sourceLabels:Record<Manufacturer['sourceType'],string>={
 'factory-images':'官方工厂镜像目录',
 'vendor-updater':'官方升级 / 修复工具',
 'firmware-portal':'官方固件 / 更新入口',
 support:'官方系统支持信息'
};
const statusText:Record<string,string>={queued:'排队中',downloading:'下载中',verifying:'SHA-256 校验中',complete:'下载并校验完成',failed:'下载失败',cancelled:'已取消'};
const activeStates=['queued','downloading','verifying'];
function percent(job:Job){return job.totalBytes?Math.min(100,Math.floor(job.bytes/job.totalBytes*100)):null}
function fmtBytes(n:number){return n>=1024**3?(n/1024**3).toFixed(2)+' GB':n>=1024**2?(n/1024**2).toFixed(1)+' MB':(n/1024).toFixed(0)+' KB'}
export function OemCatalogPanel({sessionId,preferredBrand,mode='firmware'}:Props){
 const [manufacturers,setManufacturers]=useState<Manufacturer[]>([]);
 const [brandId,setBrandId]=useState(preferredBrand||'honor');
 const [customBrand,setCustomBrand]=useState('');
 const [brandSearch,setBrandSearch]=useState('');
 const [brands,setBrands]=useState<Brand[]>([]);
 const [brandCount,setBrandCount]=useState(0);
 const [modelSearch,setModelSearch]=useState('');
 const [models,setModels]=useState<Model[]>([]);
 const [modelCount,setModelCount]=useState(0);
 const [modelPage,setModelPage]=useState(1);
 const [selectedModel,setSelectedModel]=useState('');
 const [selectedModelKey,setSelectedModelKey]=useState('');
 const [selectedVariants,setSelectedVariants]=useState<ModelVariant[]>([]);
 const [selectedVariantIndex,setSelectedVariantIndex]=useState(0);
 const [selectedModelRecord,setSelectedModelRecord]=useState<Model|null>(null);
 const [modelResource,setModelResource]=useState<ModelResource|null>(null);
 const [resourceLoading,setResourceLoading]=useState(false);
 const [resourceError,setResourceError]=useState('');
 const [releases,setReleases]=useState<Release[]>([]);
 const [releaseCount,setReleaseCount]=useState(0);
 const [releasePage,setReleasePage]=useState(1);
 const [releaseId,setReleaseId]=useState('');
 const [accepted,setAccepted]=useState(false);
 const [jobs,setJobs]=useState<Job[]>([]);
 const [busy,setBusy]=useState(false);
 const [checking,setChecking]=useState(false);
 const [detected,setDetected]=useState<DetectedDevice|null>(null);
 const [browserPkg,setBrowserPkg]=useState('');
 const [url,setUrl]=useState('https://example.com');
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const selected=manufacturers.find(m=>m.id===brandId);
 const queryBrand=customBrand||brandId;
 const releaseEnabled=brandId==='google'&&!customBrand;
 useEffect(()=>{
  const abort=new AbortController();
  setModelResource(null);setResourceError('');
  if(!selectedModel){setResourceLoading(false);return ()=>abort.abort();}
  setResourceLoading(true);
  const params=new URLSearchParams({brand:queryBrand,model:selectedModel});
  if(selectedModelRecord?.model)params.set('sku',selectedModelRecord.model);
  void fetch('/api/v1/mobile/firmware/model-resources?'+params,{signal:abort.signal})
   .then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()})
   .then(r=>{if(!abort.signal.aborted){
    if(!r.success)throw Error(r.error?.code||'查询失败');
    setModelResource(r.data);
   }})
   .catch(e=>{if(!abort.signal.aborted)setResourceError('机型资源查询失败：'+String(e))})
   .finally(()=>{if(!abort.signal.aborted)setResourceLoading(false)});
  return ()=>abort.abort();
 },[queryBrand,selectedModel,selectedModelRecord?.model]);
 useEffect(()=>{
  const abort=new AbortController();
  void fetch('/api/v1/mobile/oem-catalog',{signal:abort.signal})
   .then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()})
   .then(json=>{if(!abort.signal.aborted)setManufacturers(json.data?.manufacturers||[])})
   .catch(e=>{if(!abort.signal.aborted)setError('厂商目录加载失败：'+String(e))});
  return ()=>abort.abort();
 },[]);
 useEffect(()=>{
  const abort=new AbortController();
  const timer=setTimeout(()=>{
   void fetch('/api/v1/mobile/oem-brands?q='+encodeURIComponent(brandSearch),{signal:abort.signal})
    .then(r=>r.json()).then(result=>{if(!abort.signal.aborted&&result.success){
      setBrands(result.data.items||[]);setBrandCount(result.data.total||0);
    }});
  },200);
  return ()=>{clearTimeout(timer);abort.abort()};
 },[brandSearch]);
 useEffect(()=>{
  const abort=new AbortController();
  const timer=setTimeout(()=>{
   const params=new URLSearchParams({brand:queryBrand,q:modelSearch,page:String(modelPage),limit:'30'});
   void fetch('/api/v1/mobile/oem-models?'+params,{signal:abort.signal})
    .then(r=>r.json()).then(result=>{if(!abort.signal.aborted&&result.success){
     setModels(result.data.items||[]);setModelCount(result.data.total||0);
    }}).catch(e=>{if(!abort.signal.aborted)setError('机型目录查询失败：'+String(e))});
  },180);
  return ()=>{clearTimeout(timer);abort.abort()};
 },[queryBrand,modelSearch,modelPage]);
 useEffect(()=>{
  setReleases([]);setReleaseCount(0);setReleaseId('');
  if(!releaseEnabled||!selectedModel)return;
  const abort=new AbortController();
  const params=new URLSearchParams({model:selectedModel,page:String(releasePage)});
  void fetch('/api/v1/mobile/firmware/releases?'+params,{signal:abort.signal})
   .then(r=>r.json()).then(result=>{if(!abort.signal.aborted&&result.success){
     setReleases(result.data.items||[]);setReleaseCount(result.data.total||0);
   }}).catch(e=>{if(!abort.signal.aborted)setError('固件版本加载失败：'+String(e))});
  return ()=>abort.abort();
 },[selectedModel,releaseEnabled,releasePage]);
 useEffect(()=>{
  let disposed=false;
  const refresh=async()=>{
   try{const r=await fetch('/api/v1/mobile/firmware/downloads');
    const j=await r.json();if(!disposed&&j.success)setJobs(j.data.jobs||[])}
   catch{/* visible previous state remains */}
  };
  void refresh();
  const timer=setInterval(()=>void refresh(),2500);
  return ()=>{disposed=true;clearInterval(timer)};
 },[]);
 function chooseModel(model:Model){
  const first=model.variants[0]||{device:model.device,model:model.model,source:model.source};
  setSelectedModel(model.name);setSelectedModelKey(model.id);
  setSelectedVariants(model.variants);setSelectedVariantIndex(0);
  setSelectedModelRecord({...model,...first});setReleasePage(1);setAccepted(false);setReleaseId('');
 }
 function changeVariant(index:number){
  const variant=selectedVariants[index];if(!variant||!selectedModelRecord)return;
  setSelectedVariantIndex(index);setSelectedModelRecord({...selectedModelRecord,...variant});
  setAccepted(false);setReleaseId('');
 }
 function changeBrand(id:string,custom=''){
  setBrandId(id);setCustomBrand(custom);setSelectedModel('');setSelectedModelKey('');setSelectedVariants([]);setSelectedVariantIndex(0);setSelectedModelRecord(null);setModelSearch('');
  setModelPage(1);setReleasePage(1);setAccepted(false);setReleases([]);setError('');setMessage('');
 }
 useEffect(()=>{
  if(preferredBrand)changeBrand(preferredBrand);
 },[preferredBrand]);
 async function downloadRelease(){
  if(!releaseId||!accepted||busy)return;
  setBusy(true);setError('');setMessage('');
  try{
   const response=await fetch('/api/v1/mobile/firmware/downloads',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({releaseId,acceptedTerms:true})
   });
   const result=await response.json();
   if(!response.ok)throw Error(result.error?.code||'无法创建固件下载任务');
   const job=result.data as Job;
   setJobs(prev=>[job,...prev.filter(j=>j.id!==job.id)]);
   setMessage('已提交官方固件下载任务；下载完成后自动校验 SHA-256。不会刷写设备或导入 Android 模拟器。');
  }catch(e){setError('固件下载失败：'+String(e))}
  finally{setBusy(false)}
 }
 async function cancelDownload(id:string){
  try{
   const r=await fetch('/api/v1/mobile/firmware/downloads/'+encodeURIComponent(id)+'/cancel',{method:'POST'});
   const result=await r.json();
   if(!r.ok)throw Error(result.error?.code||'取消失败');
   setJobs(prev=>prev.map(j=>j.id===id?result.data:j));
  }catch(e){setError(String(e))}
 }
 useEffect(()=>{setDetected(null);setBrowserPkg('');setMessage('')},[sessionId]);
 async function detectBrowsers(){
  if(!sessionId)return;
  setChecking(true);setError('');setMessage('');
  try{
   const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(sessionId)+'/browsers');
   const result=await response.json();
   if(!response.ok)throw Error(result.error?.code||'无法读取设备浏览器');
   const device=result.data as DetectedDevice;
   setDetected(device);setBrowserPkg(device.browsers[0]?.packageName||'');
   setMessage('已从当前设备读取真实安装的软件包；这不是模拟的厂商浏览器。');
  }catch(e){setDetected(null);setError('浏览器检测失败：'+String(e))}
  finally{setChecking(false)}
 }
 async function openInBrowser(){
  if(!sessionId||!browserPkg||busy)return;
  let parsed:URL;
  try{parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error('INVALID_URL')}
  catch{setError('请输入有效的 HTTP/HTTPS 网址');return}
  setBusy(true);setError('');setMessage('');
  try{
   const r=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(sessionId)+'/actions',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:'navigate',url:parsed.href,browserPackage:browserPkg})
   });
   const json=await r.json();
   if(!r.ok)throw Error(json.error?.code||'打开失败');
   setMessage('已向设备下发浏览器打开命令；请在设备画面确认网页是否正常加载。');
  }catch(e){setError('原生浏览器启动失败：'+String(e))}
  finally{setBusy(false)}
 }
 return <div className={"mobile-oem-layout mobile-oem-layout-single"}>
  {mode==='firmware'&&<section className="card mobile-panel">
   <div className="mobile-section-heading"><div><h2><Smartphone size={19}/> 全量设备机型 / 系统固件</h2><p>同步 Google Play 已认证 Android 设备目录；按品牌、型号和版本搜索。下载任务由 JingCang 服务端执行。</p></div></div>
   <p className="mobile-oem-warning">厂商真机固件通常绑定芯片、Bootloader、地区及系统版本，不能直接当作 Android Emulator 镜像。下载不等于刷机；平台不会自动刷写或重置真机。</p>
   <div className="mobile-oem-fields">
    <label>常见厂商
     <CustomSelect value={customBrand?'other':brandId} onChange={e=>changeBrand(e.target.value==='other'?'':e.target.value)}>
      {manufacturers.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      {customBrand&&<option value="other">{customBrand}</option>}
     </CustomSelect>
    </label>
    <label>检索其他厂商（含小众品牌）
     <input placeholder="输入厂商英文名称" value={brandSearch} onChange={e=>setBrandSearch(e.target.value)} />
    </label>
   </div>
   {brandSearch&&<div className="mobile-oem-brand-search"><small>匹配 {brandCount} 个厂商（显示前 {brands.length} 个）</small>
    <div className="mobile-oem-brands">{brands.map(b=><button key={b.name} className="mobile-oem-brand-btn" type="button" onClick={()=>{changeBrand('',b.name);setBrandSearch('')}}>{b.name} <small>{b.count}</small></button>)}</div>
   </div>}
   <div className="mobile-oem-model-header"><strong>{customBrand||selected?.name||'所有厂商'} · 收录 {modelCount} 条机型记录</strong><span>设备目录不代表所有机型均有公开固件下载</span></div>
   <label className="mobile-oem-block-label">型号名称 / 设备代号检索
    <input value={modelSearch} placeholder="例如：Pixel 9 / SM-S928 / 2407..." onChange={e=>{setModelSearch(e.target.value);setSelectedModel('');setSelectedModelKey('');setSelectedVariants([]);setSelectedVariantIndex(0);setSelectedModelRecord(null);setModelPage(1)}} />
   </label>
   <div className="mobile-oem-model-results">
    {models.map(m=><button key={m.id} type="button" aria-pressed={selectedModelKey===m.id} className={'mobile-oem-model-item '+(selectedModelKey===m.id?'selected':'')}
      onClick={()=>chooseModel(m)}>
      <strong>{m.name}</strong><small>{m.brand} · {m.variants.length>1?m.variants.length+' 个硬件型号变体':(m.model||m.device||'型号资料')+(m.model&&m.device?' · '+m.device:'')} · {m.source==='google-play'?'Google Play 目录':'补充资料'}</small>
     </button>)}
    {models.length===0&&<p className="mobile-oem-muted">未找到匹配机型。部分未获 Google Play 认证的中国大陆机型需要厂商目录补充。</p>}
   </div>
   <div className="mobile-oem-pagination"><button className="btn-secondary" disabled={modelPage<=1} onClick={()=>{setModelPage(p=>p-1);setSelectedModel('');setSelectedModelKey('');setSelectedVariants([]);setSelectedModelRecord(null);}}><ChevronLeft size={14}/> 上一页</button><span>第 {modelPage} / {Math.max(1,Math.ceil(modelCount/30))} 页</span><button className="btn-secondary" disabled={modelPage>=Math.ceil(modelCount/30)} onClick={()=>{setModelPage(p=>p+1);setSelectedModel('');setSelectedModelKey('');setSelectedVariants([]);setSelectedModelRecord(null);}}>下一页 <ChevronRight size={14}/></button></div>
   {selectedModel&&selectedVariants.length>1&&<label className="mobile-oem-variant-select">选择具体设备型号 / SKU
    <CustomSelect aria-label="选择具体设备型号 / SKU" value={selectedVariantIndex} onChange={e=>changeVariant(Number(e.target.value))}>
     {selectedVariants.map((variant,index)=><option key={[variant.model,variant.device,index].join(':')} value={index}>{variant.model||'型号未注明'}{variant.device?' · '+variant.device:''} · {variant.source==='google-play'?'Google Play 目录':'补充资料'}</option>)}
    </CustomSelect>
    <small>同名机型已合并展示。不同设备代号仍保留为独立变体，查询固件前请核对真实设备型号。</small>
   </label>}
   {selectedModel&&<section className="mobile-oem-model-resources" aria-label="所选机型的官方资源">
    <h3>官方固件与工具 · {selectedModel}{selectedModelRecord?.model?' · '+selectedModelRecord.model:''}</h3>
    {resourceLoading?<p className="mobile-oem-muted" role="status">正在查询该型号的已核验资源…</p>
    :resourceError?<p className="mobile-error" role="alert">{resourceError}</p>
    :modelResource&&modelResource.brand===queryBrand&&modelResource.model===selectedModel?<div className="mobile-oem-detail">
     <div><strong>核验状态</strong><span>{modelResource.status==='no_verified_firmware'?'暂无此型号已核验的官方固件文件或版本记录':modelResource.status==='official_ota_available'?'Google 官方 OTA 清单已收录':'已核验历史官方 OTA 发布记录（无完整 ROM 直链）'}</span></div>
     {modelResource.hardwareModel&&<div><strong>适用机型</strong><span>{modelResource.model} · {modelResource.hardwareModel}（严格区分其他 SKU）</span></div>}
     <div><strong>下载状态</strong><span>{modelResource.firmwareDownloadReady?'有已核验的 Google 官方 OTA 文件，请在下方选择具体版本':'当前无已核验的完整固件直链，不提供直接 ROM 下载'}</span></div>
     {modelResource.officialVersions.length>0&&<div><strong>已核验版本</strong><span className="mobile-oem-verified-versions">{modelResource.officialVersions.map(record=><a key={record.version} href={record.source} target="_blank" rel="noopener noreferrer">{record.version}{record.date?'（'+record.date+'）':''} <ExternalLink size={12}/></a>)}</span></div>}
     {modelResource.tools.map(tool=><div key={tool.name+tool.version}><strong>官方工具</strong><span>{tool.name} {tool.version} · {tool.available?'本地文件已通过校验；仅为电脑端工具，不是手机 ROM':'本机尚无已校验安装程序'}</span></div>)}
     <div><strong>资料说明</strong><span>{modelResource.note}</span></div>
     <div className="mobile-oem-resource-links">
      <a className="btn-secondary" href={modelResource.support.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/> {modelResource.support.label}</a>
      {modelResource.tools.filter(t=>t.available&&t.downloadUrl).map(tool=><a key={tool.name} className="btn-secondary" href={tool.downloadUrl!}><Download size={14}/> 获取{tool.name}（管理员）</a>)}
     </div>
    </div>:null}
   </section>}
   {selected&&<div className="mobile-oem-detail" style={{marginTop:16}}>
    <div><strong>系统系列</strong><span>{selected.osFamily}</span></div>
    <div><strong>原生浏览器</strong><span>{selected.browser}</span></div>
    <div><strong>选中型号</strong><span>{selectedModel?(selectedModel+(selectedModelRecord?.model?' · '+selectedModelRecord.model:'')):'请先选择具体型号'}</span></div>
    <p>{selected.installation}</p>
   </div>}
   <div className="mobile-oem-downloads">
    <h3><Download size={17}/> 官方固件下载</h3>
    {releaseEnabled&&selectedModel?<>
     <p className="mobile-oem-muted">{selectedModel} · 已发现 {releaseCount} 个 Google 官方完整 OTA 版本（含历史版本和地区差异）。仅供匹配的 Pixel/Nexus 真机使用。</p>
     {releaseCount>0?<><label className="mobile-oem-block-label">选择具体系统版本
      <CustomSelect value={releaseId} onChange={e=>{setReleaseId(e.target.value);setAccepted(false)}}>
       <option value="">请选择版本（下载前核对 Build / 地区）</option>
       {releases.map(r=><option key={r.id} value={r.id}>{r.version} · {r.codeName}</option>)}
      </CustomSelect></label>
      <div className="mobile-oem-pagination"><button className="btn-secondary" disabled={releasePage<=1} onClick={()=>setReleasePage(p=>p-1)}><ChevronLeft size={14}/> 较新版本</button><span>第 {releasePage} / {Math.max(1,Math.ceil(releaseCount/40))} 页</span><button className="btn-secondary" disabled={releasePage>=Math.ceil(releaseCount/40)} onClick={()=>setReleasePage(p=>p+1)}>较早版本 <ChevronRight size={14}/></button></div>
      <label className="mobile-oem-terms"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> 我已阅读 Google 官方固件使用条款，确认该文件仅用于获准使用的匹配设备，不会擅自再分发。</label>
      <button className="btn-primary" disabled={!releaseId||!accepted||busy} type="button" onClick={()=>void downloadRelease()}><Download size={15}/>{busy?'正在创建下载…':'下载到 JingCang 服务器并校验'}</button>
     </>:<p className="mobile-oem-muted">该型号没有匹配的官方 Pixel OTA 记录；请检查完整型号名或选择其他型号。</p>}
    </>:<p className="mobile-oem-muted">{selectedModel?'当前品牌尚无已核验的官方文件直链，不能安全地启动固件下载。':'先选择型号。'} 现阶段支持 Google Pixel/Nexus 官方 OTA 直链下载；其他厂商需要精确 SKU/地区版本源后才能开启。</p>}
    <div className="mobile-oem-jobs"><h4>下载任务</h4>
     {jobs.map(j=><div key={j.id} className="mobile-oem-job">
      <strong>{j.model} · {j.version}</strong><small>{j.filename}</small>
      <span>{statusText[j.state]||j.state} · {fmtBytes(j.bytes)}{j.totalBytes?' / '+fmtBytes(j.totalBytes):''} {percent(j)!==null?'('+percent(j)+'%)':''}</span>
      {percent(j)!==null&&<progress max={100} value={percent(j)||0}/>}
      {j.error&&<span className="mobile-error">{j.error}</span>}
      {activeStates.includes(j.state)&&<button className="btn-secondary" onClick={()=>void cancelDownload(j.id)}>取消任务</button>}
      {j.state==='complete'&&<a className="btn-secondary" href={'/api/v1/mobile/firmware/downloads/'+encodeURIComponent(j.id)+'/file'}>下载已校验的 ZIP 文件</a>}
     </div>)}
     {!jobs.length&&<p className="mobile-oem-muted">尚无下载任务。</p>}
    </div>
   </div>
  </section>}
  {mode==='browser'&&<section className="card mobile-panel">
   <div className="mobile-section-heading"><div><h2><Globe2 size={19}/> 原生浏览器兼容性测试</h2><p>检测实际接入设备安装的浏览器，并指定浏览器访问测试网址。</p></div></div>
   <p className="mobile-oem-muted">完整厂商系统测试需要匹配真机。ROM 下载完成不会自动导入 Android Emulator 或修改设备。</p>
   <button type="button" className="btn-secondary mobile-oem-browser-detect" disabled={!sessionId||checking} onClick={()=>void detectBrowsers()}><RefreshCw size={15}/>{checking?'正在检测…':'检测当前会话已安装浏览器'}</button>
   {!sessionId&&<p>请先在「设备池」中启动并选中一个设备会话。</p>}
   {detected&&<div className="mobile-oem-detail" style={{marginTop:12}}>
    <p><strong>实际设备：</strong>{detected.manufacturer} / {detected.model} · Android {detected.osVersion}</p>
    {detected.browsers.length?<><label className="mobile-oem-block-label">选择设备浏览器
      <CustomSelect value={browserPkg} onChange={e=>setBrowserPkg(e.target.value)}>{detected.browsers.map(b=><option key={b.packageName} value={b.packageName}>{b.name} {b.version?'('+b.version+')':''} · {b.packageName}</option>)}</CustomSelect>
     </label>
     <label className="mobile-oem-block-label">测试网址<input type="url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://example.com"/></label>
     <button className="btn-primary" type="button" disabled={!browserPkg||busy} onClick={()=>void openInBrowser()}>{busy?'启动中…':'使用该浏览器打开网页'}</button>
    </>:<p>当前设备未检测到已知的浏览器包。</p>}
   </div>}
   {message&&<p role="status" className="mobile-oem-status">{message}</p>}
   {error&&<p role="alert" className="mobile-error">{error}</p>}
  </section>}
 </div>
}
