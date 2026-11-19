import {CheckCircle2, ChevronDown, Clock3, HardDrive, Info, Layers3, MonitorSmartphone, Play, Plus, Square, Trash2} from 'lucide-react';
import {explainMobileError,type CapacityInfo} from './mobileApiResponse';

export type InstalledAndroidImage = {
 apiLevel:number;
 flavor:string;
 abi:string;
 installed:boolean;
 usedBy?:string[];
};
export type AndroidAvdProfile = {
 id:string;
 model:string;
 apiLevel:number|null;
 systemImage:string;
 managed?:boolean;
 lifecycle?:{status:string;serial:string}|null;
};
type Props={
 images:InstalledAndroidImage[];
 profiles:AndroidAvdProfile[];
 capacity:CapacityInfo|null;
 busy:boolean;
 leasedSerials:string[];
 availableSerials:string[];
 onSelectDevice:(profile:AndroidAvdProfile)=>void;
 onCreate:(image:InstalledAndroidImage)=>void;
 onStart:(profile:AndroidAvdProfile)=>void;
 onStop:(profile:AndroidAvdProfile)=>void;
 onDelete:(profile:AndroidAvdProfile)=>void;
 onDeleteImage:(image:InstalledAndroidImage)=>void;
};
const managedAvdName=(image:InstalledAndroidImage)=>`JingCang_Test_API${image.apiLevel}_${image.flavor}_${image.abi}`;
const legacyManagedAvdName=(image:InstalledAndroidImage)=>`JingCang_Test_API${image.apiLevel}_${image.abi}`;
const imagePath=(image:InstalledAndroidImage)=>`system-images/android-${image.apiLevel}/${image.flavor}/${image.abi}`;
const imageMatchesProfile=(image:InstalledAndroidImage,profile:AndroidAvdProfile)=>{
 const path=(profile.systemImage||'').replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();
 return Boolean(path)&&(path===imagePath(image)||path.endsWith('/'+imagePath(image)));
};
const isSystemSupported=(image:InstalledAndroidImage)=>image.installed&&image.apiLevel>=17&&
 ['default','google_apis','google_apis_playstore'].includes(image.flavor)&&['x86','x86_64'].includes(image.abi);
const userManagedAvd=(id:string)=>/^JingCang_Test_API[0-9]{2,3}_(?:(?:default|google_apis|google_apis_playstore)_)?(?:x86|x86_64)$/.test(id)||/^JingCang_Samsung_galaxy-(?:s25-ultra|s24-ultra|a55|z-fold6)_API[0-9]{2}_(?:default|google_apis|google_apis_playstore)_(?:x86|x86_64)$/.test(id);
const lifecycleLabel:Record<string,string>={
 ready:'运行中',
 starting:'启动中',
 stopping:'停止中',
 stopped:'已停止',
 external:'外部进程运行',
 timeout:'启动超时',
 failed:'运行失败',
 error:'运行异常',
 offline:'已离线',
 terminated:'已结束'
};
export function profileStatus(profile:AndroidAvdProfile){
 const code=profile.lifecycle?.status||'';
 if(code==='external'||(code==='ready'&&!profile.managed))return {text:'外部进程运行',tone:'warning' as const};
 if(code==='starting'||code==='stopping')return {text:lifecycleLabel[code],tone:'pending' as const};
 if(code==='ready'||profile.managed)return {text:'运行中',tone:'success' as const};
 if(code==='timeout'||code==='failed'||code==='error')return {text:lifecycleLabel[code],tone:'danger' as const};
 return {text:lifecycleLabel[code]||'未启动',tone:'neutral' as const};
}
const flavorLabel=(flavor?:string,api?:number)=>api===17&&flavor==='default'?'Google APIs':flavor==='default'?'AOSP':flavor==='google_apis_playstore'?'Google Play':flavor==='google_apis'?'Google APIs':(flavor||'').replace(/_/g,' ')||'AOSP';
const androidVersion=(api:number|null)=>({17:'Android 4.2',18:'Android 4.3',19:'Android 4.4',21:'Android 5.0',22:'Android 5.1',23:'Android 6.0',24:'Android 7.0',25:'Android 7.1',26:'Android 8.0',27:'Android 8.1',28:'Android 9',29:'Android 10',30:'Android 11',31:'Android 12',32:'Android 12L',33:'Android 13',34:'Android 14',35:'Android 15',36:'Android 16'} as Record<number,string>)[api||-1]||'Android 版本待识别';

export function MobileEnvironmentInventory({images,profiles,capacity,busy,leasedSerials,availableSerials,onSelectDevice,onCreate,onStart,onStop,onDelete,onDeleteImage}:Props){
 const sortedImages=[...images].sort((a,b)=>b.apiLevel-a.apiLevel||(a.flavor||'').localeCompare(b.flavor||''));
 const sortedProfiles=[...profiles].sort((a,b)=>{
  const ar=profileStatus(a).tone==='success'?0:profileStatus(a).tone==='warning'?1:2;
  const br=profileStatus(b).tone==='success'?0:profileStatus(b).tone==='warning'?1:2;
  return ar-br||String(a.id).localeCompare(String(b.id));
 });
 const running=profiles.filter(p=>profileStatus(p).text==='运行中'||p.lifecycle?.status==='external').length;
 const groupedProfiles=[...new Set(sortedProfiles.map(p=>p.apiLevel??-1))].sort((a,b)=>b-a).map(level=>({
  level,profiles:sortedProfiles.filter(p=>(p.apiLevel??-1)===level)
 }));
 return <div className="mobile-env-workspace">
  <section className="card mobile-panel">
   <div className="mobile-section-heading mobile-env-section-heading">
    <div><h2><HardDrive size={19}/> Android 系统镜像</h2><p>管理本机已安装的 Android 镜像，创建与系统版本匹配的独立测试模拟器。</p></div>
    <span className="mobile-env-count">{sortedImages.length} 个已安装镜像</span>
   </div>
   {sortedImages.length>0?<div className="mobile-env-image-grid">
    {sortedImages.map(i=>{
     const supported=isSystemSupported(i);
     const alreadyCreated=profiles.some(p=>imageMatchesProfile(i,p)&&(p.id===managedAvdName(i)||p.id===legacyManagedAvdName(i)));
     const disabled=busy||!supported||alreadyCreated;
     const packageId='system-images;android-'+i.apiLevel+';'+i.flavor+';'+i.abi;
     const linked=[...new Set([...(i.usedBy||[]),...profiles.filter(p=>{
       const sysdir=(p.systemImage||'').replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();
       const target=('system-images/android-'+i.apiLevel+'/'+(i.flavor||'default')+'/'+(i.abi||'x86_64')).toLowerCase();
       return Boolean(sysdir)&&(sysdir.endsWith('/'+target)||sysdir===target);
     }).map(p=>p.id)])];
     const canRemove=!busy&&linked.length===0;
     return <article className="mobile-env-image-card" key={i.apiLevel+':'+i.flavor+':'+i.abi}>
      <div className="mobile-env-image-top">
       <span className="mobile-env-version-icon"><HardDrive size={20}/></span>
       <span className="mobile-env-version-badge"><CheckCircle2 size={13}/> 已安装</span>
      </div>
      <h3>{androidVersion(i.apiLevel)}</h3>
      <p className="mobile-env-api">API {i.apiLevel} <span aria-hidden="true">·</span> {i.abi}</p>
      <div className="mobile-env-meta">
       <span><Layers3 size={14}/> {flavorLabel(i.flavor,i.apiLevel)}</span>
      </div>
      <div className="mobile-env-image-footer">
       <div className="mobile-env-image-usage">
        {linked.length>0&&<p className="mobile-env-image-linked"><Info size={13}/> 已被 {linked.length} 个 AVD 引用，请先删除相关 AVD。</p>}
       </div>
       <div className="mobile-env-image-actions">
       {supported?<button type="button" className="mobile-env-button mobile-env-button-primary" disabled={disabled} title={alreadyCreated?'对应测试模拟器已存在，可在下方管理':''} onClick={()=>onCreate(i)}>
        {alreadyCreated?<><CheckCircle2 size={15}/> 测试 AVD 已创建</>:<><Plus size={15}/> 创建测试 AVD</>}
       </button>:<div className="mobile-env-action-hint" title="当前 Windows x86_64 主机仅支持 x86 / x86_64 Android 系统镜像"><Info size={14}/> {i.abi==='arm64-v8a'?'当前主机不支持 ARM64':'镜像暂不兼容'}</div>}
        <button type="button" className="mobile-env-button mobile-env-button-danger" disabled={!canRemove} title={linked.length?'镜像被 AVD 引用：'+linked.join('、')+'。请先删除相关 AVD。':'卸载本机 SDK 中的 '+packageId} onClick={()=>onDeleteImage(i)}><Trash2 size={15}/> 删除镜像</button>
       </div>
      </div>
     </article>;
    })}
   </div>:<div className="mobile-node-empty">未检测到已安装系统镜像，请检查本机 Android SDK。</div>}
   <p className="mobile-env-hint"><Info size={14}/> 已安装的 x86 / x86_64 镜像均支持创建独立测试 AVD，ARM64 镜像无法在当前 Windows x64 主机运行。删除镜像前需要先移除引用该镜像的 AVD，并进行二次确认。</p>
  </section>

  <section className="card mobile-panel">
   <div className="mobile-section-heading mobile-env-section-heading">
    <div><h2><Layers3 size={19}/> 本机模拟器配置</h2><p>按 Android 版本归类；同一版本可以有多个独立 AVD，各自保存应用和测试数据。点击版本分组可展开查看。</p></div>
    <span className="mobile-env-count">{profiles.length} 个配置 · {running} 个运行中</span>
   </div>
   <p className="mobile-env-port-warning" role="status"><Info size={15}/>{capacity?<>本机正在运行 {capacity.runningCount}/{capacity.maxTotal} 台模拟器，Agent 托管 {capacity.managedCount}/{capacity.maxManaged} 台，可用内存 {capacity.freeGb} GB。{capacity.allowed?'新模拟器将自动选择空闲端口。':explainMobileError(capacity.code||'',capacity)}</>:'新模拟器会自动选择空闲端口，保留现有活动会话。'}</p>
   {sortedProfiles.length>0?<div className="mobile-env-group-stack">
    {groupedProfiles.map(group=><details className="mobile-env-version-group" key={group.level} open={group.profiles.length===1}>
     <summary className="mobile-env-group-header">
      <div className="mobile-env-group-identity"><MonitorSmartphone size={18}/><strong>{androidVersion(group.level===-1?null:group.level)}</strong><span>API {group.level===-1?'未知':group.level}</span></div>
      <div className="mobile-env-group-summary"><span>{group.profiles.length} 个独立实例</span><span>{group.profiles.filter(p=>profileStatus(p).text==='运行中'||p.lifecycle?.status==='external').length} 个运行中</span><ChevronDown size={17}/></div>
     </summary>
     <div className="mobile-env-avd-grid">
      {group.profiles.map(p=>{
     const status=profileStatus(p);
     const isExternal=p.lifecycle?.status==='external'||(p.lifecycle?.status==='ready'&&!p.managed);
     const isRunning=Boolean(p.managed)&&!isExternal;
     const inTransition=p.lifecycle?.status==='starting'||p.lifecycle?.status==='stopping';
     const canDelete=userManagedAvd(p.id)&&!isExternal&&!isRunning&&!inTransition&&!busy;
     const isLeased=Boolean(p.lifecycle?.serial&&leasedSerials.includes(p.lifecycle.serial));
     const canPick=Boolean(p.lifecycle?.serial&&availableSerials.includes(p.lifecycle.serial));
     const canControl=!busy&&!isExternal&&!inTransition&&(!isRunning||!isLeased)&&Boolean(isRunning||!capacity||capacity.allowed);
     return <article className="mobile-env-avd-card" key={p.id}>
      <div className="mobile-env-avd-heading">
       <span className="mobile-env-avd-icon"><MonitorSmartphone size={19}/></span>
       <div className="mobile-env-avd-title"><h3 title={p.id}>{p.id}</h3><span>{userManagedAvd(p.id)?'JingCang 测试配置':'原有本机配置'} <span aria-hidden="true">·</span> {p.model||'默认设备'}{p.lifecycle?.serial&&<> <span aria-hidden="true">·</span> {p.lifecycle.serial}</>}</span></div>
       <span className={`mobile-env-state mobile-env-state-${status.tone}`}><i aria-hidden="true"/>{status.text}</span>
      </div>
      <div className="mobile-env-avd-meta">
       <span>系统镜像</span>
       <code title={p.systemImage}>{p.systemImage||'未读取到系统镜像路径'}</code>
      </div>
      <div className="mobile-env-avd-bottom">
       <div className="mobile-env-avd-note">{isExternal?'由外部进程启动，暂不可在此停止。':isLeased?'已有测试会话占用，请先结束对应会话':isRunning?'JingCang 已托管运行':inTransition?'正在切换运行状态…':userManagedAvd(p.id)?'JingCang 创建的测试配置':'本机已有配置'}</div>
       <div className="mobile-env-avd-actions">
        {canPick&&<button type="button" className="mobile-env-button mobile-env-button-primary mobile-env-avd-select" onClick={()=>onSelectDevice(p)}><MonitorSmartphone size={15}/>选择此设备</button>}
        {!canPick&&inTransition&&<span className="mobile-env-wait-hint" role="status">等待模拟器开机后可选</span>}
        {isExternal?<button type="button" className="mobile-env-button mobile-env-button-muted" disabled title="外部进程占用，需在启动该进程的位置管理"><Info size={15}/> 外部占用</button>:
         <button type="button" className={`mobile-env-button ${isRunning?'mobile-env-button-muted':'mobile-env-button-primary'}`} disabled={!canControl} title={!isRunning&&capacity&&!capacity.allowed?explainMobileError(capacity.code||'',capacity):''} onClick={()=>isRunning?onStop(p):onStart(p)}>
          {isRunning?<><Square size={15}/> 停止</>:<><Play size={15}/> 启动</>}
         </button>}
        {userManagedAvd(p.id)&&<button type="button" className="mobile-env-button mobile-env-button-danger" disabled={!canDelete} onClick={()=>onDelete(p)} title={!canDelete?'只能删除未运行、未被占用的 JingCang 测试配置':''}><Trash2 size={15}/> 删除</button>}
       </div>
      </div>
     </article>;
      })}
     </div>
    </details>)}
   </div>:<div className="mobile-node-empty">暂无本机模拟器配置。可从上方镜像创建测试 AVD。</div>}
   <p className="mobile-env-hint"><Info size={14}/> 删除只对 JingCang 创建且已停止的测试 AVD 开放，需要再次确认；运行中、外部占用和系统自有配置不可删除。</p>
  </section>
 </div>;
}
