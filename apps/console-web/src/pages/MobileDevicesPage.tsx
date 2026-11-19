import React, { useCallback, useEffect, useRef, useState } from 'react';
import {H264Canvas} from '../components/H264Canvas';
import {MobileApkUploader} from '../components/MobileApkUploader';
import {MobileEnvironmentInventory} from '../components/MobileEnvironmentInventory';
import {AndroidSystemImageCatalog} from '../components/AndroidSystemImageCatalog';
import {OemCatalogPanel} from '../components/OemCatalogPanel';
import {GalaxySkinPanel} from '../components/GalaxySkinPanel';
import {OemEmulatorQuickStart} from '../components/OemEmulatorQuickStart';
import {SessionDevicePicker} from '../components/SessionDevicePicker';
import {mobileSessionDeviceLabel} from '../components/mobileSessionDeviceLabel';
import {useAutoDismissNotice} from '../components/useAutoDismissNotice';
import {parseMobileApiResponse,type CapacityInfo} from '../components/mobileApiResponse';
import {MobileNodeDirectory,type MobileNodeView} from '../components/MobileNodeDirectory';
import {useMobileTouch,type TouchCommand} from '../components/useMobileTouch';
import {ConfirmDialog} from '../components/ConfirmDialog';
import {CheckCircle2, AlertCircle, LoaderCircle, X, Video, Image, Archive, Package, Square, ArrowLeft, Home, RotateCcw, RotateCw, Send, ExternalLink, Keyboard} from 'lucide-react';
import '../mobile-page.css';
import { Smartphone, MonitorSmartphone, Server, Activity, RefreshCw, Layers3, Settings2, Play, Wifi } from 'lucide-react';
type Device = {id:string;kind:string;state:string;model?:string;osVersion?:string;booted?:boolean;available?:boolean;leased?:boolean;nodeId?:string};
type Session = {id:string;device_id:string;mode:string;status:string;node_id?:string};
type Capability = {id:string;apiLevel:number|null;abi:string;chromeInstalled:boolean;chromeVersion?:string|null;chromedriverReady?:boolean;driverError?:string|null;securityPatch:string;appiumStatus:string};
type SystemImage = {apiLevel:number;flavor:string;abi:string;installed:boolean;usedBy?:string[]};
type Profile = {id:string;model:string;apiLevel:number|null;systemImage:string;managed?:boolean;lifecycle?:{status:string;serial:string}|null};
type RemoteDevice = {nodeId:string;id:string;kind:string;state:string;booted:boolean;online:boolean;routable?:boolean;available?:boolean;leased?:boolean};
type MobileArtifact = {id:string;sessionId:string;deviceId:string;type:string;sizeBytes:number;sha256:string|null;createdAt:string};
const formatNodeSeenAt=(value:string|null|undefined)=>{
 if(!value)return '暂无记录';
 const date=new Date(value);
 if(Number.isNaN(date.getTime()))return '时间无效';
 return new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(date);
};
export const MobileDevicesPage: React.FC = () => {
 const [tab,setTab]=useState<'devices'|'nodes'|'environment'|'oem'|'sessions'>('environment');
 const [preferredDevice,setPreferredDevice]=useState('');
 const [selectedOemVendor,setSelectedOemVendor]=useState('samsung');
 const [oemWorkflow,setOemWorkflow]=useState<'emulator'|'skin'|'firmware'|'browser'>('emulator');
 const [devices,setDevices]=useState<Device[]>([]);
 const [profiles,setProfiles]=useState<Profile[]>([]);
 const [emulatorCapacity,setEmulatorCapacity]=useState<CapacityInfo|null>(null);
 const [images,setImages]=useState<SystemImage[]>([]);
 const [capabilities,setCapabilities]=useState<Capability[]>([]);
 const [appiumReady,setAppiumReady]=useState(false);
 const [sessions,setSessions]=useState<Session[]>([]);
 const leasedSerials=sessions.filter(s=>['READY','ALLOCATING','BOOTING'].includes(s.status)).map(s=>s.device_id);
 const availableSerials=devices.filter(d=>d.kind==='android-emulator'&&d.available&&d.booted&&d.state==='device'&&!d.leased).map(d=>d.id);
 const bootingAvd=profiles.some(p=>p.lifecycle?.status==='starting'||p.lifecycle?.status==='stopping');
 const [status,setStatus]=useState('loading');
 const displaySessionDevice=(session:Session)=>mobileSessionDeviceLabel(session,devices,profiles);
 const [agentHealth,setAgentHealth]=useState<{nodeId:string;uptimeSeconds:number;managedEmulatorCount:number;automationInProgress:number}|null>(null);
 const [agentNodes,setAgentNodes]=useState<MobileNodeView[]>([]);
 const [hiddenOfflineCount,setHiddenOfflineCount]=useState(0);
 const [remoteDevices,setRemoteDevices]=useState<RemoteDevice[]>([]);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState<{kind:'success'|'error'|'info';message:string}|null>(null);
 const [pendingAction,setPendingAction]=useState<{title:string;description:string;confirmLabel:string;tone:'danger'|'warning'|'primary';run:()=>Promise<void>}|null>(null);
 const [busyAction,setBusyAction]=useState('');
 useAutoDismissNotice(notice,setNotice,Boolean(busyAction)&&notice?.kind==='info');
 const notify=(kind:'success'|'error'|'info',message:string)=>{
  setNotice({kind,message});
  // Transient operation failures belong to the dismissable toast, not the persistent diagnostics banner.
  setError('');
 };
 async function runAction(label:string,operation:()=>Promise<void>){
  if(busyAction)return;
  setBusyAction(label);
  setNotice({kind:'info',message:label+'…'});
  try{await operation();notify('success',label+'成功');}
  catch(e){notify('error',label+'失败：'+(e instanceof Error?e.message:String(e)));}
  finally{setBusyAction('');}
 }
 const ask=(title:string,description:string,confirmLabel:string,run:()=>Promise<void>,tone:'danger'|'warning'|'primary'='warning')=>setPendingAction({title,description,confirmLabel,run,tone});

 const [selected,setSelected]=useState<Session|null>(null);
 const [shot,setShot]=useState('');
 const [streaming,setStreaming]=useState(false);
 const [h264,setH264]=useState(false);
 const [h264Epoch,setH264Epoch]=useState(0);
 const [h264Issue,setH264Issue]=useState('');
 const [h264RetryCount,setH264RetryCount]=useState(0);
 const h264Attempts=useRef(0);
 const h264RetryTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const h264StableTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [streamEpoch,setStreamEpoch]=useState(0);
 const [startUrl,setStartUrl]=useState('https://example.com');
 const [typed,setTyped]=useState('');
 const [apps,setApps]=useState<string[]>([]);
 const [installing,setInstalling]=useState(false);
  const [automating,setAutomating]=useState(false);
  const [automationResult,setAutomationResult]=useState('');
  const [artifacts,setArtifacts]=useState<MobileArtifact[]>([]);
  const [archiving,setArchiving]=useState(false);
 const touch=useMobileTouch((command:Parameters<TouchCommand>[0])=>action(command));
 const clearH264Timers=()=>{
  if(h264RetryTimer.current)clearTimeout(h264RetryTimer.current);
  if(h264StableTimer.current)clearTimeout(h264StableTimer.current);
  h264RetryTimer.current=null;h264StableTimer.current=null;
 };
 const webCodecsAvailable=typeof window!=='undefined'&&window.isSecureContext&&typeof window.VideoDecoder!=='undefined';
 const startH264=()=>{
  if(!webCodecsAvailable){startMJPEG();return;}
  clearH264Timers();h264Attempts.current=0;setH264RetryCount(0);setH264Issue('');
  setH264Epoch(x=>x+1);setH264(true);setStreaming(false);
 };
 const startMJPEG=()=>{
  clearH264Timers();setH264Issue('');setH264(false);setStreaming(true);setStreamEpoch(x=>x+1);
 };
 const legacyDevice=(deviceId:string)=>{
  const osVersion=devices.find(d=>d.id===deviceId)?.osVersion||'';
  return /^4\./.test(osVersion);
 };
 const startPreferredVideo=(deviceId:string)=>{
  if(legacyDevice(deviceId)||!webCodecsAvailable)startMJPEG();else startH264();
 };
 const legacySelected=Boolean(selected&&legacyDevice(selected.device_id));
 useEffect(()=>{if(legacySelected&&h264)startMJPEG();},[legacySelected,selected?.device_id]);
 const handleH264Failure=(reason:string)=>{
  if(!webCodecsAvailable||reason.includes('WebCodecs')){startMJPEG();return;}
  clearH264Timers();
  const attempt=++h264Attempts.current;
  setH264RetryCount(attempt);
  setH264Issue(reason);
  if(attempt<=3){
   // Keep the user's H.264 choice. A transient encoder / WebCodecs issue should not switch modes.
   h264RetryTimer.current=setTimeout(()=>{h264RetryTimer.current=null;setH264Epoch(x=>x+1)},Math.min(attempt*1800,5500));
  }
 };
 const handleH264Playing=()=>{
  setH264Issue('');
  if(h264StableTimer.current)clearTimeout(h264StableTimer.current);
  // Reset the retry budget only after an actually stable period of playback.
  h264StableTimer.current=setTimeout(()=>{h264Attempts.current=0;setH264RetryCount(0);h264StableTimer.current=null},20000);
 };
 useEffect(()=>()=>{
  if(h264RetryTimer.current)clearTimeout(h264RetryTimer.current);
  if(h264StableTimer.current)clearTimeout(h264StableTimer.current);
  h264RetryTimer.current=null;h264StableTimer.current=null;
 },[h264,selected?.id]);
 const refresh=useCallback(async()=>{
  try{
   const [r,s,p,c,i,h]=await Promise.all([fetch('/api/v1/mobile/devices'),fetch('/api/v1/mobile/sessions'),fetch('/api/v1/mobile/profiles'),fetch('/api/v1/mobile/capabilities'),fetch('/api/v1/mobile/system-images'),fetch('/api/v1/mobile/agent-health')]);
   const nodesResponse=await fetch('/api/v1/mobile/nodes');
   if(nodesResponse.ok){const nodeData=await nodesResponse.json();setAgentNodes(nodeData.data?.nodes||[]);}
   const inventoryResponse=await fetch('/api/v1/mobile/node-devices');
   if(inventoryResponse.ok){const inventory=await inventoryResponse.json();setRemoteDevices(inventory.data?.devices||[]);setHiddenOfflineCount(Number(inventory.data?.hiddenOfflineCount)||0);}else{setRemoteDevices([]);setHiddenOfflineCount(0);}
   if(h.ok){const data=await h.json();setAgentHealth(data.data||null);}else setAgentHealth(null);
   if(i.ok){const info=await i.json();setImages(info.data?.images||[]);}
   if(c.ok){const data=await c.json();setCapabilities(data.data?.diagnostics||[]);setAppiumReady(Boolean(data.data?.automationReady));}else{setCapabilities([]);setAppiumReady(false);}
   if(p.ok){const profilePayload=await parseMobileApiResponse(p);setProfiles(profilePayload.data?.profiles||[]);setEmulatorCapacity(profilePayload.data?.capacity||null);}else{setEmulatorCapacity(null);}
   if(!r.ok||!s.ok)throw Error('登录已失效或服务不可用');
   const a=await r.json(), b=await s.json();
   setDevices(a.data?.devices||[]);setStatus(a.data?.status||'offline');
   setSessions(b.data||[]);
  }catch(e){setError(String(e));setStatus('offline');}
 },[]);
 const screenshot=useCallback(async(id:string)=>{
  const r=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(id)+'/screenshot');
  if(!r.ok)throw Error('无法从设备获取画面');
  const blob=await r.blob();setShot(old=>{if(old)URL.revokeObjectURL(old);return URL.createObjectURL(blob);});
 },[]);
 useEffect(()=>{void refresh();const i=setInterval(()=>void refresh(),bootingAvd?3500:tab==='environment'||tab==='devices'||tab==='sessions'?6000:10000);return()=>clearInterval(i)},[refresh,tab,bootingAvd]);
 useEffect(()=>{if(!selected||streaming||h264)return;void screenshot(selected.id).catch(e=>setError(String(e)));const i=setInterval(()=>void screenshot(selected.id).catch(()=>{}),1800);return()=>clearInterval(i)},[selected,screenshot,streaming,h264]);
 useEffect(()=>{if(!selected||!streaming)return;const i=setInterval(()=>setStreamEpoch(x=>x+1),90000);return()=>clearInterval(i)},[selected,streaming]);
 useEffect(()=>{
  if(!selected||selected.status!=='READY')return;
  const id=selected.id;
  const keepAlive=async()=>{
   try{
    const r=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(id)+'/heartbeat',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    if(!r.ok){setError('移动设备会话心跳失败，请检查会话是否已结束');if(r.status===409||r.status===404)setSelected(null);}
   }catch{setError('移动设备会话心跳连接中断');}
  };
  const interval=setInterval(()=>void keepAlive(),30000);
  return()=>clearInterval(interval);
 },[selected]);
 function selectStartedAvd(profile:Profile){
  const serial=profile.lifecycle?.serial;
  if(!serial){notify('info','模拟器仍在启动，请稍后刷新并等待设备就绪');return;}
  setPreferredDevice('windows-local-dev:'+serial);
  setTab('devices');
  void refresh();
 }
 async function create(deviceId:string,mode:'phone'|'browser',nodeId?:string){
  await runAction('创建移动会话',async()=>{
   const r=await fetch('/api/v1/mobile/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId,mode,startUrl,nodeId})});
   const json=await r.json();
   if(!r.ok)throw Error(json.error?.message||json.error?.code||'设备占用或无法连接');
   setSelected({id:json.data.id,device_id:deviceId,mode,status:'READY',node_id:nodeId});
   setTab('sessions');setPreferredDevice((nodeId||'windows-local-dev')+':'+deviceId);startPreferredVideo(deviceId);
   await refresh();
  });
 }
 async function action(body:object){
  if(!selected)return;
  try{
   const r=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!r.ok){const data=await r.json().catch(()=>({}));throw Error(data.error?.message||data.error?.code||'设备连接不可用');}
   // Video streams update independently. Do not recreate the stream or insert notifications on every tap.
  }catch(e){notify('error','设备操作失败：'+String(e));}
 }
 async function createAvd(image:SystemImage){
  await runAction('创建测试 AVD',async()=>{
   if(!image.installed||!['x86','x86_64'].includes(image.abi))throw Error('所选系统镜像未安装或与当前主机架构不兼容');
   const imageId='system-images;android-'+image.apiLevel+';'+image.flavor+';'+image.abi;
   const res=await fetch('/api/v1/mobile/profiles/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiLevel:image.apiLevel,imageId})});
   await parseMobileApiResponse(res);
   await refresh();
  });
 }
 async function deleteSystemImage(image:SystemImage){
  await runAction('卸载 Android 系统镜像',async()=>{
   const packageId='system-images;android-'+image.apiLevel+';'+image.flavor+';'+image.abi;
   const response=await fetch('/api/v1/mobile/system-images/remove',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packageId})
   });
   await parseMobileApiResponse(response);
   await refresh();
  });
 }
 async function deleteAvd(id:string){
  await runAction('删除测试 AVD',async()=>{
   const res=await fetch('/api/v1/mobile/profiles/'+encodeURIComponent(id)+'/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   await parseMobileApiResponse(res);
   await refresh();
  });
 }
 async function controlProfile(profile:Profile,operation:'start'|'stop'){
  await runAction(operation==='start'?'启动模拟器':'停止模拟器',async()=>{
   const response=await fetch('/api/v1/mobile/profiles/'+encodeURIComponent(profile.id)+'/'+operation,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
   await parseMobileApiResponse(response);
   await refresh();
  });
 }
 async function runAutomation(){
  if(!selected||automating)return;
  setAutomating(true);setAutomationResult('');setError('');
  try{
    const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/automation',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    const result=await response.json();
    if(!response.ok)throw Error(result.error?.message||result.error?.code||'自动化测试失败');
    setAutomationResult('测试通过 · 页面标题：'+result.data.title+' · 耗时 '+result.data.durationMs+'ms');
    notify('success','Appium 自动化测试通过');
  }catch(e){notify('error','Appium 自动化失败：'+String(e));}
  finally{setAutomating(false);}
 }
  async function loadApps(){
   if(!selected)return;
   try{
    const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/apps');
    const json=await response.json();
    if(!response.ok)throw Error(json.error?.message||json.error?.code||'接口不可用');
    setApps(json.data?.packages||[]);notify('success','已加载 '+(json.data?.packages?.length||0)+' 个第三方 App');
   }catch(e){notify('error','获取 App 列表失败：'+String(e));}
  }
  async function loadArtifacts(id:string){
   try{
    const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(id)+'/screenshots');
    if(!response.ok)throw Error('HTTP '+response.status);
    const json=await response.json();
    setArtifacts(json.data?.artifacts||[]);
    notify('success','截图产物已更新');
   }catch(e){notify('error','刷新产物失败：'+String(e));}
  }
  async function archiveShot(){
   if(!selected||archiving)return;
   setArchiving(true);setError('');
   try{
    const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/screenshots',{method:'POST'});
    const json=await response.json();
    if(!response.ok)throw Error(json.error?.message||'归档失败');
    await loadArtifacts(selected.id);
   }catch(e){notify('error','归档截图失败：'+String(e));}
   finally{setArchiving(false);}
  }
 async function installApk(file:File):Promise<boolean>{
  if(!selected)return false;
  if(!file.name.toLowerCase().endsWith('.apk')||file.size>100*1024*1024||file.size<128){notify('error','仅支持不超过 100 MB 且有效的 APK 安装包');return false;}
  setInstalling(true);setError('');
  try{
   const buffer=await file.arrayBuffer();
   const bytes=new Uint8Array(buffer);let binary='';
   for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/install',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({base64:btoa(binary)})});
   if(!response.ok)throw Error('APK 安装失败，请检查文件格式与 Android 兼容性');
   await loadApps();notify('success','APK 安装完成');
   return true;
  }catch(e){notify('error','安装 APK 失败：'+String(e));return false;}finally{setInstalling(false);}
 }
 async function stop(s:Session){
  await runAction('结束会话',async()=>{
   const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(s.id),{method:'DELETE'});
   if(!response.ok)throw Error('服务端未确认会话结束（HTTP '+response.status+'）');
   if(selected?.id===s.id){setSelected(null);setShot('');setArtifacts([]);}
   await refresh();
  });
 }
 return <main className="mobile-workspace">
  <header className="mobile-page-header">
   <div className="mobile-heading"><div className="mobile-heading-icon"><MonitorSmartphone size={24}/></div><div><div className="mobile-eyebrow">DEVICE CLOUD / 设备云</div><h1>移动设备池</h1><p>统一管理 Android 设备、Agent 节点、自动化环境与远程会话</p></div></div>
   <div className="mobile-header-actions"><span className={'mobile-status '+(status==='online'?'is-online':'is-offline')}><span className="mobile-dot"/>{status==='online'?'Agent 在线':status==='loading'?'检测中':'Agent 离线'}</span><button className="btn-secondary mobile-refresh" onClick={()=>void refresh()}><RefreshCw size={15}/>刷新数据</button></div>
  </header>
  <div className="mobile-kpis">
   <div className="card mobile-kpi"><div className="mobile-kpi-icon"><Smartphone size={21}/></div><div><span>已发现设备</span><strong>{devices.length+remoteDevices.filter(d=>!devices.some(x=>x.id===d.id&&x.nodeId===d.nodeId)).length}</strong><small>Android 模拟器 / 真机</small></div></div>
   <div className="card mobile-kpi"><div className="mobile-kpi-icon"><Wifi size={21}/></div><div><span>可用设备</span><strong>{devices.filter(d=>d.available).length+remoteDevices.filter(d=>d.available&&!devices.some(x=>x.id===d.id&&x.nodeId===d.nodeId)).length}</strong><small>可创建独占会话</small></div></div>
   <div className="card mobile-kpi"><div className="mobile-kpi-icon"><Server size={21}/></div><div><span>在线节点</span><strong>{agentNodes.filter(n=>n.online).length}</strong><small>共 {agentNodes.length} 个登记节点</small></div></div>
   <div className="card mobile-kpi"><div className="mobile-kpi-icon"><Activity size={21}/></div><div><span>活动会话</span><strong>{sessions.filter(s=>s.status==='READY').length}</strong><small>Appium {appiumReady?'已就绪':'未就绪'}</small></div></div>
  </div>
  <nav className="mobile-tabs" aria-label="移动设备管理分类">
   {([{id:'devices',label:'设备池',Icon:Smartphone},{id:'nodes',label:'节点与真机',Icon:Server},{id:'environment',label:'运行环境',Icon:Settings2},{id:'oem',label:'厂商机型 / 虚拟器',Icon:Smartphone},{id:'sessions',label:'会话管理',Icon:Play}] as const).map(t=><button key={t.id} type="button" className={'mobile-tab '+(tab===t.id?'active':'')} aria-current={tab===t.id?'page':undefined} onClick={()=>setTab(t.id)}><t.Icon size={16}/>{t.label}</button>)}
  </nav>
  {(['environment','devices','sessions'] as const).includes(tab as 'environment'|'devices'|'sessions')&&<section className="mobile-device-flow" aria-label="模拟器使用流程">
    {([{id:'environment',step:'1',label:'运行环境',desc:'下载镜像、创建并启动 AVD'},
       {id:'devices',step:'2',label:'设备池',desc:'选择已经开机的模拟器'},
       {id:'sessions',step:'3',label:'会话管理',desc:'连接远程画面并测试'}] as const).map(item=><button key={item.id} type="button" className={'mobile-device-flow-step '+(tab===item.id?'active':'')} aria-current={tab===item.id?'step':undefined} onClick={()=>{setTab(item.id);void refresh()}}>
        <strong>{item.step}</strong><span>{item.label}<small>{item.desc}</small></span>
       </button>)}
    <span className="mobile-device-flow-state">{bootingAvd?'模拟器正在启动，状态将自动刷新':availableSerials.length>0?availableSerials.length+' 台可用模拟器':'暂无已就绪的模拟器'}</span>
   </section>}
  {notice&&<div className={'mobile-notice mobile-notice-'+notice.kind} role={notice.kind==='error'?'alert':'status'}>
   {notice.kind==='success'?<CheckCircle2 size={18}/>:notice.kind==='error'?<AlertCircle size={18}/>:<LoaderCircle size={18}/>}
   <span>{notice.message}</span><button aria-label="关闭提示" onClick={()=>setNotice(null)}><X size={16}/></button>
  </div>}
  {!notice&&error&&<p role="alert" className="mobile-error">{error}</p>}
  {busyAction&&<div className="mobile-operation-progress" role="status"><LoaderCircle size={15} className="mobile-spin"/>{busyAction}进行中，请勿重复操作</div>}
  {tab==='devices'&&<section className="card mobile-panel mobile-device-pool">
   <div className="mobile-section-heading"><div><h2><Smartphone size={19}/> 设备池 · 选择已启动的模拟器</h2><p>这里仅分配已经完成开机的设备；镜像下载与 AVD 启动请到「运行环境」操作。</p></div></div>
   <SessionDevicePicker mode="pool" devices={devices} profiles={profiles} preferred={preferredDevice} onSelected={setPreferredDevice} busy={Boolean(busyAction)} startUrl={startUrl} onUrlChange={setStartUrl} onCreate={(id,mode,nodeId)=>{void create(id,mode,nodeId)}} onRefresh={()=>{void refresh()}} onEnvironment={()=>setTab('environment')}/>
  </section>}
  {tab==='oem'&&<div className="mobile-oem-workspace">
 <section className="card mobile-panel mobile-oem-goal-panel" aria-label="选择厂商测试方式">
  <div className="mobile-section-heading"><div><h2><Smartphone size={19}/> 你想完成什么测试？</h2><p>先选择任务，再按步骤操作。每次只展示对应的工具，避免把固件与模拟器混在一起。</p></div></div>
  <div className="mobile-oem-goals" role="group" aria-label="厂商与模拟器任务">
   {([{id:'emulator',title:'运行 Pixel Android 模拟器',desc:'官方 Android 镜像 → 创建 AVD → 进入设备池',hint:'可直接运行'},
      {id:'skin',title:'模拟厂商手机外观',desc:'三星官方皮肤 ZIP → 导入 → 启动 Android AVD',hint:'仅外观，不是 One UI'},
      {id:'firmware',title:'查询真机固件与机型',desc:'按厂商 / SKU 检索官方版本及真机 OTA',hint:'不能直接运行于 AVD'},
      {id:'browser',title:'在设备上测试原生浏览器',desc:'选择已启动的设备会话 → 检测浏览器 → 打开网址',hint:'需要活动会话'}] as const).map(goal=><button key={goal.id} type="button" className={'mobile-oem-goal '+(oemWorkflow===goal.id?'active':'')} aria-pressed={oemWorkflow===goal.id} onClick={()=>setOemWorkflow(goal.id)}>
     <strong>{goal.title}</strong><span>{goal.desc}</span><small>{goal.hint}</small>
    </button>)}
  </div>
  <p className="mobile-oem-goal-caveat"><AlertCircle size={15}/> 厂商真机 ROM（One UI / HyperOS / ColorOS 等）不能作为 Pixel AVD 镜像启动。使用厂商系统测试时，请连接真机或使用相应官方云真机平台。</p>
 </section>
 {oemWorkflow==='emulator'&&<OemEmulatorQuickStart images={images} profiles={profiles} onRefresh={refresh} onEnvironment={()=>setTab('environment')} onDevices={()=>setTab('devices')}/>} 
 {oemWorkflow==='skin'&&<GalaxySkinPanel images={images} profiles={profiles} onChanged={refresh} selectedVendor={selectedOemVendor} onVendorChange={setSelectedOemVendor}/>} 
 {oemWorkflow==='firmware'&&<OemCatalogPanel mode="firmware" sessionId={selected?.id||null} preferredBrand={selectedOemVendor}/>} 
 {oemWorkflow==='browser'&&<OemCatalogPanel mode="browser" sessionId={selected?.id||null} preferredBrand={selectedOemVendor}/>} 
</div>}
  {tab==='nodes'&&<MobileNodeDirectory
    nodes={agentNodes}
    remoteDevices={remoteDevices}
    localDevices={devices}
    hiddenOfflineCount={hiddenOfflineCount}
    formatLastSeen={formatNodeSeenAt}
    onCreate={(id,mode,nodeId)=>{void create(id,mode,nodeId)}}
  />}
  {tab==='environment'&&<AndroidSystemImageCatalog installed={images} profiles={profiles} onChanged={refresh}/>}
  {tab==='environment'&&<MobileEnvironmentInventory
    images={images}
    profiles={profiles}
    capacity={emulatorCapacity}
    busy={Boolean(busyAction)}
    leasedSerials={leasedSerials}
    availableSerials={availableSerials}
    onSelectDevice={selectStartedAvd}
    onCreate={(image)=>{void createAvd(image)}}
    onStart={(profile)=>ask('启动模拟器','确认启动 '+profile.id+'？','确认启动',()=>controlProfile(profile,'start'))}
    onStop={(profile)=>ask('停止模拟器','确认停止 '+profile.id+'？如果此设备被其他进程或会话使用，可能影响正在运行的测试。','确认停止',()=>controlProfile(profile,'stop'))}
    onDelete={(profile)=>ask('删除测试 AVD','删除 '+profile.id+' 将清除该模拟器及其全部测试数据，且无法恢复。','确认删除',()=>deleteAvd(profile.id),'danger')}
    onDeleteImage={(image)=>ask('卸载 Android 系统镜像','确定从本机 Android SDK 永久卸载 Android API '+image.apiLevel+' · '+image.flavor+' · '+image.abi+' 镜像吗？卸载后对应的系统文件会被删除，需要重新下载才能使用。','确认卸载镜像',()=>deleteSystemImage(image),'danger')}
  />}
  {tab==='environment'&&<details className="card mobile-panel mobile-env-diagnostics">
   <summary><Activity size={18}/> 自动化环境诊断 <small>Appium {appiumReady?'已连接':'未就绪'} · 展开查看设备兼容性</small></summary>
   <p>展示实际检测结果，不代表 Appium 已安装或可以运行测试。</p>
   {capabilities.map(c=><div className="mobile-env-diagnostic-row" key={c.id}><strong>{c.id}</strong> · API {c.apiLevel??'未知'} · {c.abi} · Chrome：{c.chromeVersion||(c.chromeInstalled?'已安装（版本未知）':'未安装')} · ChromeDriver：{c.chromedriverReady?'与设备版本匹配':c.driverError||'未就绪'} · Appium：{appiumReady?'可用（设备需单独验证）':'不可用'}</div>)}
  </details>}
  {tab==='sessions'&&<section className="card mobile-panel mobile-sessions-panel"><div className="mobile-section-heading"><div><h2><Play size={19}/> 会话管理 · 选择设备并连接</h2><p>可从下面直接选择已经启动的模拟器创建会话，也可连接现有会话。</p></div></div>
  <SessionDevicePicker mode="sessions" devices={devices} profiles={profiles} preferred={preferredDevice} onSelected={setPreferredDevice} busy={Boolean(busyAction)} startUrl={startUrl} onUrlChange={setStartUrl} onCreate={(id,mode,nodeId)=>{void create(id,mode,nodeId)}} onRefresh={()=>{void refresh()}} onEnvironment={()=>setTab('environment')}/>
  <div className="mobile-session-existing"><h3>当前活动会话（{sessions.filter(s=>s.status==='READY').length}）</h3>
  {sessions.every(s=>s.status!=='READY')&&<p className="mobile-oem-muted">暂时没有活动会话，可以在上方选择已就绪设备创建。</p>}
  {sessions.filter(s=>s.status==='READY').map(s=><div key={s.id} style={{marginBottom:12,display:'flex',gap:12,alignItems:'center'}}>
   <span>{displaySessionDevice(s)} · {s.mode==='phone'?'完整云手机':'浏览器模式'}</span>
   <button className="btn-secondary" onClick={()=>{setSelected(s);startPreferredVideo(s.device_id);}}>连接画面</button><button className="btn-secondary" onClick={()=>ask('结束移动会话','确定结束 '+s.device_id+' 的会话？远程画面和设备控制将停止。','结束会话',()=>stop(s),'danger')}>结束</button>
  </div>)}
  </div>
  {selected&&sessions.some(s=>s.id===selected.id&&s.status==='READY')&&<section id="mobile-remote-controller" className="mobile-controller">
   <h3>远程控制：{displaySessionDevice(selected)}</h3>
   <p style={{fontSize:12}}>{!webCodecsAvailable?'当前浏览器环境不可使用 WebCodecs，已优先采用 MJPEG；局域网 HTTP 访问请使用 HTTPS 以启用 H.264。':legacySelected?'Android 4.4 使用兼容的 MJPEG 画面采集；此版本不支持当前 H.264 视频通道。':'优先使用 H.264/WebCodecs 低延迟视频；设备编码或浏览器解码不可用时可以使用 MJPEG 或定时截图。'}</p>
   <div className="mobile-control-toolbar" role="toolbar" aria-label="视频与画面工具">
    <div className="mobile-toolbar-group">
     <button className={h264?'mobile-tool-btn active':'mobile-tool-btn'} onClick={startH264} disabled={legacySelected} title={legacySelected?'Android 4.4 不支持当前原生 H.264 视频流，请使用 MJPEG':''}><Video size={16}/> H.264 视频</button>
     <button className={!h264&&streaming?'mobile-tool-btn active':'mobile-tool-btn'} onClick={startMJPEG}><MonitorSmartphone size={16}/> MJPEG</button>
     <button className={!h264&&!streaming?'mobile-tool-btn active':'mobile-tool-btn'} onClick={()=>{clearH264Timers();setH264Issue('');setH264(false);setStreaming(false);}}><Image size={16}/> 定时截图</button>
    </div>
    <div className="mobile-toolbar-group">
     <button className="mobile-tool-btn" disabled={archiving||selected.status!=='READY'} onClick={()=>void archiveShot()}><Archive size={16}/>{archiving?'归档中…':'归档画面'}</button>
     <button className="mobile-tool-btn" onClick={()=>{void loadArtifacts(selected.id);}}><Layers3 size={16}/> 刷新产物</button>
    </div>
   </div>
   {artifacts.length>0&&<div style={{marginTop:10}}><p style={{fontSize:12,marginBottom:6}}>已归档产物（按会话隔离，SHA-256 校验，随保留策略过期清理）：</p>{artifacts.map(a=><div key={a.id} style={{display:'flex',gap:10,alignItems:'center',marginBottom:4}}><code style={{fontSize:12}}>{a.id}</code><span style={{fontSize:12,color:'var(--text-muted)'}}>{new Date(a.createdAt).toLocaleString()} · {(a.sizeBytes/1024).toFixed(1)} KB</span><a className="btn-secondary" style={{padding:'2px 10px',fontSize:12,textDecoration:'none'}} href={'/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/screenshots/'+encodeURIComponent(a.id)}>下载</a></div>)}</div>}
   {selected.mode==='browser'&&<div style={{marginBottom:12}}><button className="btn-secondary" disabled={automating||!appiumReady||!capabilities.some(c=>c.id===selected.device_id&&c.chromedriverReady)} onClick={()=>void runAutomation()}>{automating?'Appium 自动化执行中…':'执行 Chrome 示例自动化'}</button> {automationResult&&<span role="status" style={{color:'#059669'}}>{automationResult}</span>}<p style={{fontSize:12}}>自动运行预设 https://example.com/ 页面标题检查，使用设备的独立 WebDriver 会话。</p></div>}
   {h264&&h264Issue&&<div role="status" className="mobile-h264-reconnect"><AlertCircle size={16}/><span>{h264Issue}。{h264RetryCount<=3?'正在重连 H.264（第 '+h264RetryCount+'/3 次）…':'自动重连已暂停；可重新连接 H.264，或自行选择 MJPEG。'}</span>{h264RetryCount>3&&<button type="button" className="btn-secondary" onClick={startH264}>重新连接 H.264</button>}</div>}
   <p id="mobile-remote-keyboard-hint" className="mobile-remote-keyboard-hint"><Keyboard size={15}/> 点击手机画面后可直接使用键盘输入英文、数字，按 Backspace 删除、Enter 确认；方向键也可操作设备。</p>
   <div className="mobile-video-stage" onWheelCapture={e=>{e.stopPropagation()}}>\n   {h264&&<H264Canvas key={selected.id+':'+h264Epoch} sessionId={selected.id} onEnded={()=>{clearH264Timers();h264RetryTimer.current=setTimeout(()=>{h264RetryTimer.current=null;setH264Epoch(x=>x+1)},350);}} onFailure={handleH264Failure} onPlaying={handleH264Playing} onCommand={(command)=>action(command)}/>}
   {!h264&&(shot||streaming)&&<img src={streaming?'/api/v1/mobile/sessions/'+encodeURIComponent(selected.id)+'/stream?v='+streamEpoch:shot} onError={()=>{if(streaming){setStreaming(false);setError('连续画面连接已断开，已恢复定时截图');}}} alt="Android 设备画面" style={{display:'block',maxWidth:'100%',maxHeight:650,cursor:'pointer',margin:'auto',touchAction:'none'}}
    {...touch} aria-label="Android 设备画面（点击后可用键盘输入）" aria-describedby="mobile-remote-keyboard-hint" className="mobile-touch-surface"/>}\n   </div>
   <div className="mobile-device-command-panel" role="group" aria-label="设备快速操作">
   <div className="mobile-input-bar"><input aria-label="输入英文文本" value={typed} onChange={e=>setTyped(e.target.value)} placeholder="英文/数字输入" maxLength={120}/><button className="btn-primary" onClick={()=>{void action({type:'text',text:typed});setTyped('');}}><Send size={15}/> 发送文本</button></div>
   <div className="mobile-navigation-bar"><button className="mobile-tool-btn" onClick={()=>void action({type:'rotate',orientation:'portrait'})}><RotateCcw size={15}/> 竖屏</button><button className="mobile-tool-btn" onClick={()=>void action({type:'rotate',orientation:'landscape'})}><RotateCw size={15}/> 横屏</button>{(['BACK','HOME','APP_SWITCH'] as const).map(k=><button key={k} className="mobile-tool-btn" onClick={()=>void action({type:'key',key:k})}>{k==='BACK'?<ArrowLeft size={15}/>:k==='HOME'?<Home size={15}/>:<Square size={15}/>} {k==='BACK'?'返回':k==='HOME'?'主页':'多任务'}</button>)}</div>
   </div>
   <div className="mobile-app-panel">
    <div className="mobile-subsection-header"><div><h4><Package size={17}/> 应用管理</h4><p>上传测试 APK，或管理当前设备上的第三方应用</p></div><button className="btn-secondary" onClick={()=>void loadApps()}><RefreshCw size={15}/> 刷新 App</button></div>
    <MobileApkUploader key={selected.id} deviceName={displaySessionDevice(selected)} installing={installing} onInstall={installApk}/>
    <div className="mobile-app-list">{apps.map(pkg=><div className="mobile-app-row" key={pkg}><code title={pkg}>{pkg}</code><div className="mobile-app-actions"><button className="mobile-tool-btn" onClick={()=>void action({type:'launchApp',package:pkg})}><Play size={14}/> 启动</button><button className="mobile-tool-btn" onClick={()=>void action({type:'stopApp',package:pkg})}><Square size={14}/> 停止</button><button className="mobile-tool-btn danger" onClick={()=>ask('卸载应用','卸载 '+pkg+' 将同时删除相关应用数据，确定继续？','确认卸载',async()=>{await action({type:'uninstallApp',package:pkg});await loadApps();},'danger')}><X size={14}/> 卸载</button></div></div>)}</div>
   </div>

  </section>}
  </section>}
  <ConfirmDialog open={Boolean(pendingAction)} title={pendingAction?.title||''} description={pendingAction?.description||''} confirmLabel={pendingAction?.confirmLabel||'确定'} tone={pendingAction?.tone||'warning'} loading={Boolean(busyAction)} onCancel={()=>setPendingAction(null)} onConfirm={async()=>{const job=pendingAction;setPendingAction(null);if(job)await job.run();}}/>
 </main>;
};
