import { CustomSelect } from './CustomSelect';
import {useMemo,useState} from 'react';
import {ArrowRight,CheckCircle2,HardDrive,Info,LoaderCircle,MonitorSmartphone,Play,RefreshCw} from 'lucide-react';
import {parseMobileApiResponse} from './mobileApiResponse';

type Image={apiLevel:number;flavor:string;abi:string;installed:boolean};
type Profile={id:string;apiLevel:number|null;systemImage:string;managed?:boolean;lifecycle?:{status:string;serial:string}|null};
type Props={images:Image[];profiles:Profile[];onRefresh:()=>Promise<unknown>;onEnvironment:()=>void;onDevices:()=>void};
const packageId=(image:Image)=>'system-images;android-'+image.apiLevel+';'+image.flavor+';'+image.abi;
const flavorName=(flavor:string,api?:number)=>api===17&&flavor==='default'?'Google APIs':({default:'AOSP',google_apis:'Google APIs',google_apis_playstore:'Google Play'} as Record<string,string>)[flavor]||flavor||'AOSP';
const androidName=(api:number)=>({17:'4.2',18:'4.3',19:'4.4',21:'5.0',22:'5.1',23:'6.0',24:'7.0',25:'7.1',26:'8.0',27:'8.1',28:'9',29:'10',30:'11',31:'12',32:'12L',33:'13',34:'14',35:'15',36:'16'} as Record<number,string>)[api]||'API '+api;
const identifier=(image:Image)=>'JingCang_Test_API'+image.apiLevel+'_'+(image.flavor||'default')+'_'+(image.abi||'x86_64');
const legacyIdentifier=(image:Image)=>'JingCang_Test_API'+image.apiLevel+'_'+(image.abi||'x86_64');
const exactImage=(image:Image,profile:Profile)=>{
 const path=(profile.systemImage||'').replaceAll('\\','/').replace(/\/+$/,'').toLowerCase();
 const part='system-images/android-'+image.apiLevel+'/'+(image.flavor||'default')+'/'+(image.abi||'x86_64');
 return Boolean(path)&&(path===part||path.endsWith('/'+part));
};
export function OemEmulatorQuickStart({images,profiles,onRefresh,onEnvironment,onDevices}:Props){
 const installed=useMemo(()=>images.filter(i=>i.installed&&i.apiLevel>=17&&['x86','x86_64'].includes(i.abi)&&['default','google_apis','google_apis_playstore'].includes(i.flavor))
  .sort((a,b)=>b.apiLevel-a.apiLevel||(a.abi==='x86_64'?0:1)-(b.abi==='x86_64'?0:1)||a.flavor.localeCompare(b.flavor)),[images]);
 const [choice,setChoice]=useState('');
 const [busy,setBusy]=useState('');
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const image=installed.find(i=>packageId(i)===choice)||installed[0];
 const profile=image?profiles.find(p=>(p.id===identifier(image)||p.id===legacyIdentifier(image))&&exactImage(image,p)):null;
 const running=Boolean(profile&&['ready','external','starting'].includes(profile.lifecycle?.status||''));
 const primaryText=!image?'前往运行环境下载官方镜像':running?'进入设备池连接画面':profile?'启动已创建的 Pixel AVD':'创建并启动 Pixel AVD';
 async function start(){
  if(!image||busy||running){if(running)onDevices();return;}
  setMessage('');setError('');
  let avdId=profile?.id||identifier(image);
  let created=false;
  try{
   if(!profile){
    setBusy('正在创建 AVD');
    const response=await fetch('/api/v1/mobile/profiles/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiLevel:image.apiLevel,imageId:packageId(image)})});
    const data=await parseMobileApiResponse<{data:{id:string}}>(response);
    avdId=data.data.id;
    created=true;
    await onRefresh();
   }
   setBusy('正在启动模拟器');
   const startResponse=await fetch('/api/v1/mobile/profiles/'+encodeURIComponent(avdId)+'/start',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   await parseMobileApiResponse(startResponse);
   await onRefresh();
   setMessage('已向 Windows Agent 提交 '+avdId+' 启动任务。请进入「设备池」，等待设备就绪后连接画面。');
  }catch(e){
   setError((created?'AVD 已创建，但启动未完成：':'模拟器操作失败：')+(e instanceof Error?e.message:String(e)));
   await onRefresh().catch(()=>{});
  }finally{setBusy('');}
 }
 return <section className="card mobile-panel mobile-oem-quickstart" aria-label="Pixel 模拟器快速开始">
  <div className="mobile-section-heading"><div><h2><MonitorSmartphone size={19}/> Pixel 模拟器快速开始</h2><p>使用 Android SDK 官方镜像，创建基于 Pixel 设备模板的模拟器并启动。</p></div><button type="button" className="btn-secondary mobile-refresh" disabled={Boolean(busy)} onClick={()=>void onRefresh()}><RefreshCw size={15}/> 刷新状态</button></div>
  <div className="mobile-oem-run-steps" aria-label="模拟器使用步骤"><span><strong>1</strong> 选择 Android 镜像</span><ArrowRight size={16}/><span><strong>2</strong> 创建并启动 AVD</span><ArrowRight size={16}/><span><strong>3</strong> 设备池连接与测试</span></div>
  <label className="mobile-oem-quickstart-field">已安装的官方 Android 镜像
   <CustomSelect value={image?packageId(image):''} disabled={!installed.length||Boolean(busy)} onChange={e=>{setChoice(e.target.value);setMessage('');setError('')}}>
    {installed.map(i=><option key={packageId(i)} value={packageId(i)}>Android {androidName(i.apiLevel)} · API {i.apiLevel} · {flavorName(i.flavor,i.apiLevel)} · {i.abi}</option>)}
    {!installed.length&&<option value="">暂无兼容的已安装镜像</option>}
   </CustomSelect>
  </label>
  <div className="mobile-oem-run-status">
   <HardDrive size={17}/>
   <div>{image?<><strong>Android {androidName(image.apiLevel)} · {flavorName(image.flavor,image.apiLevel)} · {image.abi}</strong><p>{running?'模拟器已启动或正在启动；可以去设备池查看。':profile?'对应 Pixel AVD 已创建，点击即可提交启动。':'系统镜像已安装，可以创建 Pixel AVD。'}</p></>:<><strong>尚未检测到可运行的官方 Android 镜像</strong><p>请先进入运行环境，选择 Android 版本下载 x86 / x86_64 官方系统镜像。</p></>}</div>
  </div>
  <div className="mobile-oem-quickstart-actions">
   <button type="button" className="btn-primary" disabled={Boolean(busy)} onClick={()=>image?void start():onEnvironment()}>{busy?<LoaderCircle size={15} className="mobile-spin"/>:running?<Play size={15}/>:<MonitorSmartphone size={15}/>}{busy||primaryText}</button>
   <button type="button" className="btn-secondary" onClick={onEnvironment}><HardDrive size={15}/> 镜像下载与 AVD 管理</button>
   <button type="button" className="btn-secondary" onClick={onDevices}><ArrowRight size={15}/> 去设备池</button>
  </div>
  {message&&<p className="mobile-oem-status" role="status"><CheckCircle2 size={15}/> {message}</p>}
  {error&&<p className="mobile-error" role="alert">{error}</p>}
  <p className="mobile-oem-quickstart-note"><Info size={15}/> 此流程可启动标准 Android/Google 系统，但不能将三星 One UI、小米 HyperOS、华为 HarmonyOS 等真机 ROM 当作 Pixel 模拟器镜像运行。</p>
 </section>;
}
