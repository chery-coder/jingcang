import { CustomSelect } from './CustomSelect';
import {useEffect,useMemo,useState} from 'react';
import {CheckCircle2,Download,ExternalLink,HardDrive,Info,LoaderCircle,MonitorSmartphone,RefreshCw,Smartphone} from 'lucide-react';

type Image={apiLevel:number;flavor:string;abi:string;installed:boolean};
type Profile={id:string};
type SkinModel={id:string;name:string;installed:boolean;width:number;height:number;density:number;sourceUrl:string;kind:string;os:string};
type Props={images:Image[];profiles:Profile[];onChanged:()=>Promise<unknown>;selectedVendor:string;onVendorChange:(vendor:string)=>void};
const source='https://developer.samsung.com/galaxy-emulator-skin';
const vendors=[
 {id:'samsung',name:'Samsung Galaxy',desc:'官方 Android Emulator Skin（非 One UI ROM）',url:source,state:'skin'},
 {id:'huawei',name:'Huawei HarmonyOS',desc:'使用 DevEco Studio 独立模拟器，不能装入 Android AVD',url:'https://developer.huawei.com/consumer/en/deveco-studio/',state:'external'},
 {id:'xiaomi',name:'Xiaomi / REDMI / POCO',desc:'暂无可验证的公开 HyperOS 通用模拟器镜像',url:'https://www.mi.com/global/support/hyperos/',state:'unsupported'},
 {id:'oppo',name:'OPPO / OnePlus',desc:'暂无可验证的公开 ColorOS 通用模拟器镜像',url:'https://support.oppo.com/en/',state:'unsupported'},
 {id:'vivo',name:'vivo / iQOO',desc:'暂无可验证的公开 OriginOS 通用模拟器镜像',url:'https://www.vivo.com/en/support/',state:'unsupported'}
] as const;
const vendorHelp:Record<string,{title:string;body:string;action:string;note:string}>={
 huawei:{title:'HarmonyOS 模拟器：使用 DevEco Studio',body:'华为 HarmonyOS 使用独立开发工具链，不能直接导入 JingCang 的 Android SDK AVD。请通过华为官方 DevEco Studio 安装和管理模拟器。',action:'打开 DevEco Studio 官方下载',note:'当前 Windows Android Agent 尚未接入 DevEco 模拟器的安装和启动流程；本页面不会将普通 Android 镜像标注为 HarmonyOS。'},
 xiaomi:{title:'Xiaomi / REDMI / POCO · HyperOS 资源',body:'目前没有经过验证的公开 HyperOS 通用 Android Emulator 镜像。你仍可以查询厂商机型、官方系统资料和匹配设备的固件信息。',action:'查看 HyperOS 官方资源',note:'手机 ROM 或 OTA 升级包通常只能用于匹配真机，不能直接作为 Android AVD 系统镜像运行。'},
 oppo:{title:'OPPO / OnePlus · ColorOS 资源',body:'目前没有经过验证的公开 ColorOS 通用 Android Emulator 镜像。你可以继续查看 OPPO 官方支持、机型目录和已有的厂商信息。',action:'查看 OPPO 官方支持',note:'OnePlus 根据地区使用 OxygenOS / ColorOS。厂商固件下载并不等于可运行的模拟器镜像。'},
 vivo:{title:'vivo / iQOO · OriginOS 资源',body:'目前没有经过验证的公开 OriginOS 通用 Android Emulator 镜像。可查询 vivo、iQOO 机型信息及其官方更新渠道。',action:'查看 vivo 官方支持',note:'没有经过验证的模拟器系统镜像时，不提供不可用的创建/下载按钮。'}
};
const nameOf=(flavor:string)=>({default:'AOSP',google_apis:'Google APIs',google_apis_playstore:'Google Play'} as Record<string,string>)[flavor]||flavor;
const imageId=(image:Image)=>'system-images;android-'+image.apiLevel+';'+image.flavor+';'+image.abi;
const maxFileBytes=20*1024*1024;
const translate:Record<string,string>={
 GALAXY_SKIN_NOT_IMPORTED:'请先从三星官网下载对应型号皮肤 ZIP，并在这里导入。',
 UNKNOWN_GALAXY_MODEL:'未识别的 Galaxy 机型',
 SKIN_ALREADY_IMPORTED:'此机型皮肤已导入；无需重复上传。',
 SKIN_LAYOUT_REQUIRED:'压缩包缺少 Android Emulator 的 layout 文件。',
 SKIN_ASSETS_REQUIRED:'压缩包没有可用的 Galaxy 模拟器皮肤文件。',
 INVALID_SKIN_ARCHIVE:'文件不是有效的 ZIP 皮肤压缩包，或超过 20 MB。',
 UNSAFE_SKIN_ENTRY:'ZIP 存在不安全路径或符号链接，已拒绝导入。',
 UNSUPPORTED_SKIN_CONTENT:'ZIP 内包含不支持的文件，已拒绝导入。',
 IMAGE_NOT_INSTALLED:'所选 Android 系统镜像已不存在，请刷新运行环境。',
 AVD_ALREADY_EXISTS:'对应 Galaxy AVD 已存在，请在运行环境中管理。',
 TEMPLATE_UNAVAILABLE:'本机缺少 Pixel_2 模板，无法创建 Android AVD。',
 AGENT_OFFLINE:'Windows Android Agent 不可用，请检查连接。',
 LIFECYCLE_BUSY:'本机正在执行另一项模拟器操作，请稍后重试。',
 EMULATOR_CAPACITY_REACHED:'模拟器数量达到本机资源上限。AVD 已创建，可以稍后从运行环境启动。',
 INSUFFICIENT_HOST_MEMORY:'本机内存不足。AVD 已创建，请稍后启动。'
};
async function api<T>(url:string,init?:RequestInit):Promise<T>{
 const response=await fetch(url,init);
 const json=await response.json().catch(()=>null);
 if(!response.ok){const code=json?.error?.code||json?.error?.error||json?.error||'HTTP '+response.status;throw Error(translate[code]||String(code));}
 return json?.data as T;
}
async function zipBase64(file:File){
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onerror=()=>reject(Error('无法读取上传的 ZIP'));
  reader.onload=()=>{const str=String(reader.result||'');const pos=str.indexOf(',');pos<0?reject(Error('读取结果无效')):resolve(str.slice(pos+1));};
  reader.readAsDataURL(file);
 });
}
export function GalaxySkinPanel({images,profiles,onChanged,selectedVendor,onVendorChange}:Props){
 const [models,setModels]=useState<SkinModel[]>([]);
 const [modelId,setModelId]=useState('galaxy-s25-ultra');
 const [selectedImage,setSelectedImage]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [loading,setLoading]=useState(false);
 const activeVendor=vendors.find(v=>v.id===selectedVendor)||vendors[0];
 const help=vendorHelp[activeVendor.id];
 const model=models.find(m=>m.id===modelId);
 const imagesAvailable=useMemo(()=>images.filter(x=>x.installed&&['x86','x86_64'].includes(x.abi)&&['default','google_apis','google_apis_playstore'].includes(x.flavor)),[images]);
 const target=imagesAvailable.find(i=>imageId(i)===selectedImage)||imagesAvailable[0];
 const avdName=target?'JingCang_Samsung_'+modelId+'_API'+target.apiLevel+'_'+target.flavor+'_'+target.abi:'';
 const avdCreated=profiles.some(profile=>profile.id===avdName);
 async function reload(){
  setLoading(true);
  try{const data=await api<{models:SkinModel[]}>('/api/v1/mobile/oem/skins');setModels(data.models);}
  catch(e){setError(String(e));}
  finally{setLoading(false);}
 }
 useEffect(()=>{void reload();},[]);
 async function installSkin(){
  if(!file||busy)return;
  if(!file.name.toLowerCase().endsWith('.zip')||file.size>maxFileBytes||file.size<100){setError('请选择三星官网下载的不超过 20 MB 的 ZIP 皮肤文件');return;}
  setBusy('import');setError('');setMessage('');
  try{
   const base64=await zipBase64(file);
   await api('/api/v1/mobile/oem/skins/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({modelId,base64})});
   setFile(null);
   await reload();
   setMessage('Galaxy 外观皮肤已导入并校验，可以选择已安装 Android 镜像创建 AVD。');
  }catch(e){setError(e instanceof Error?e.message:String(e));}
  finally{setBusy('');}
 }
 async function create(){
  if(!target||!model?.installed||busy||avdCreated)return;
  setBusy('create');setError('');setMessage('');
  try{
   const data=await api<{result:{id:string}}>('/api/v1/mobile/oem/avds/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({modelId,imageId:imageId(target)})});
   await onChanged();
   try{
    const response=await fetch('/api/v1/mobile/profiles/'+encodeURIComponent(data.result.id)+'/start',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    const result=await response.json().catch(()=>null);
    if(!response.ok)throw Error(translate[result?.error?.code||result?.error?.error]||result?.error?.code||'启动失败');
    setMessage('已创建 Galaxy 外观 AVD 并提交启动（'+data.result.id+'），请在「运行环境」确认实际开机状态。系统仍为 '+nameOf(target.flavor)+' Android，非 One UI。');
   }catch(e){
    setMessage('已成功创建 Galaxy 外观 AVD（'+data.result.id+'），但未能启动：'+String(e)+'。请稍后从「运行环境」启动。');
   }
   await onChanged();
  }catch(e){setError(e instanceof Error?e.message:String(e));}
  finally{setBusy('');}
 }
 return <section className="card mobile-panel mobile-galaxy-panel">
  <div className="mobile-section-heading">
   <div><h2><MonitorSmartphone size={19}/> 厂商模拟器资源</h2><p>先确认厂商提供的可运行资源类型，再下载或导入。真正的厂商 ROM 与模拟器外观皮肤是不同资源。</p></div>
   <button type="button" className="btn-secondary mobile-refresh" disabled={loading||!!busy} onClick={()=>void reload()}><RefreshCw size={15}/> 刷新状态</button>
  </div>
  <div className="mobile-galaxy-vendors" role="group" aria-label="选择厂商">
   {vendors.map(v=><article key={v.id} className={'mobile-galaxy-vendor '+(selectedVendor===v.id?'selected':'')}>
    <button type="button" className="mobile-galaxy-vendor-select" aria-pressed={selectedVendor===v.id} onClick={()=>{onVendorChange(v.id);setError('');setMessage('');}}>
     <strong>{v.name}</strong>
     <span>{v.desc}</span>
    </button>
    <a href={v.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13}/> 官方资源</a>
   </article>)}
  </div>
  {selectedVendor==='samsung'&&<p className="mobile-oem-warning"><Info size={15}/> 三星 Galaxy Skin 仅模拟手机外观和屏幕尺寸，使用独立下载的 Android SDK 系统镜像，<strong>不包含三星 One UI 系统、专有功能或原生 Samsung Internet</strong>。三星官方 ZIP 下载可能需要登录 Samsung Developer 账号。</p>}
  {selectedVendor==='samsung'&&<div className="mobile-galaxy-steps">
   <div className="mobile-galaxy-fields">
    <label>Galaxy 型号
     <CustomSelect value={modelId} onChange={e=>{setModelId(e.target.value);setFile(null);setMessage('');setError('');}}>
      {(models.length?models:[{id:'galaxy-s25-ultra',name:'Galaxy S25 Ultra',installed:false}]).map(m=><option key={m.id} value={m.id}>{m.name}{m.installed?' · 已导入':''}</option>)}
     </CustomSelect>
    </label>
    <label>Android 系统镜像
     <CustomSelect value={target?imageId(target):''} onChange={e=>setSelectedImage(e.target.value)}>
      {imagesAvailable.map(i=><option key={imageId(i)} value={imageId(i)}>Android API {i.apiLevel} · {nameOf(i.flavor)} · {i.abi}</option>)}
     </CustomSelect>
    </label>
   </div>
   <div className="mobile-galaxy-workflow">
    <div><strong>1. 获取官方 Galaxy Skin</strong><p>从三星开发者网站选择相同型号并下载 ZIP。官方登录流程需要在浏览器中完成。</p><a href={source} className="btn-secondary" target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/> 前往官方皮肤目录</a></div>
    <div><strong>2. 导入 ZIP</strong><p>{model?.installed?<><CheckCircle2 size={14}/> 该型号外观皮肤已校验安装。</>:'导入三星提供的原始 ZIP 文件，平台检查 ZIP 内容和路径安全。'}</p><input type="file" accept=".zip,application/zip" disabled={!!busy||model?.installed} onChange={e=>setFile(e.target.files?.[0]||null)}/><button type="button" className="btn-secondary" disabled={!file||!!busy||model?.installed} onClick={()=>void installSkin()}><Download size={14}/>{busy==='import'?'正在校验安装…':'导入并安装皮肤'}</button></div>
    <div><strong>3. 创建并启动 AVD</strong><p>{model?.installed?avdCreated?'对应模拟器已经创建，可以在运行环境中启动和管理。':'使用已安装的 Android 官方镜像创建独立 Galaxy 外观模拟器。':'导入皮肤后才允许创建模拟器。'}</p><button type="button" className="btn-primary" disabled={!model?.installed||!target||!!busy||avdCreated} onClick={()=>void create()}><Smartphone size={14}/>{avdCreated?'AVD 已创建':busy==='create'?'正在创建…':'创建并启动 Galaxy AVD'}</button></div>
   </div>
  </div>}
  {selectedVendor!=='samsung'&&help&&<div className="mobile-galaxy-alternative" role="region" aria-label={activeVendor.name+' 资源说明'}>
   <div><h3>{help.title}</h3><p>{help.body}</p><p className="mobile-oem-muted"><Info size={14}/> {help.note}</p></div>
   <a className="btn-secondary" href={activeVendor.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/> {help.action}</a>
  </div>}
  {selectedVendor==='samsung'&&busy&&<p className="mobile-oem-muted" role="status"><LoaderCircle size={14}/> 操作执行中，请勿关闭页面。</p>}
  {selectedVendor==='samsung'&&message&&<p className="mobile-oem-status" role="status">{message}</p>}
  {selectedVendor==='samsung'&&error&&<p className="mobile-error" role="alert">{error}</p>}
  {selectedVendor==='samsung'&&<p className="mobile-oem-muted"><HardDrive size={14}/> 三星 Galaxy AVD 的运行状态、设备占用与资源限额由「运行环境」统一管理；Galaxy Skin 只改变设备外观，不提供三星 One UI 系统。</p>}
 </section>;
}
