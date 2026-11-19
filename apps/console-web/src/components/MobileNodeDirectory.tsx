import {useMemo,useState} from 'react';
import {Server,Wifi,WifiOff,Smartphone,MonitorSmartphone,Radio,Search,History,ChevronDown,Clock3,ShieldCheck,Activity} from 'lucide-react';

export type MobileNodeView={
 node_id:string;platform:string;online:boolean;routable?:boolean;revoked?:boolean;
 last_seen_at:string;managed_count?:number;device_count?:number;
};
export type MobileRemoteDeviceView={
 nodeId:string;id:string;kind:string;state:string;booted:boolean;online:boolean;
 routable?:boolean;available?:boolean;leased?:boolean;
};
type LocalDevice={id:string;nodeId?:string;state:string;booted?:boolean;available?:boolean};
type Props={
 nodes:MobileNodeView[];
 remoteDevices:MobileRemoteDeviceView[];
 localDevices:LocalDevice[];
 hiddenOfflineCount:number;
 formatLastSeen:(time:string|null|undefined)=>string;
 onCreate:(id:string,mode:'phone'|'browser',nodeId:string)=>void;
};
const isMock=(value:string)=>/^mock-(remote|gov|node|cross|test)-/i.test(value);
const sortByState=(a:MobileNodeView,b:MobileNodeView)=>Number(b.online)-Number(a.online)||Date.parse(b.last_seen_at)-Date.parse(a.last_seen_at);
function currentDevices(nodes:MobileNodeView[],items:MobileRemoteDeviceView[]){
 const online=new Set(nodes.filter(x=>x.online&&!x.revoked).map(x=>x.node_id));
 const unique=new Map<string,MobileRemoteDeviceView>();
 for(const d of items){
  if(!d.online||!online.has(d.nodeId))continue;
  const key=d.nodeId+':'+d.id;
  const existing=unique.get(key);
  if(!existing||(!existing.available&&d.available))unique.set(key,d);
 }
 return [...unique.values()].sort((a,b)=>a.nodeId.localeCompare(b.nodeId)||a.id.localeCompare(b.id));
}

export function MobileNodeDirectory({nodes,remoteDevices,localDevices,hiddenOfflineCount,formatLastSeen,onCreate}:Props){
 const [search,setSearch]=useState('');
 const [kind,setKind]=useState<'all'|'android-real'|'android-emulator'>('all');
 const liveNodes=useMemo(()=>nodes.filter(n=>n.online&&!n.revoked).sort(sortByState),[nodes]);
 const historic=useMemo(()=>nodes.filter(n=>!n.online||n.revoked).sort(sortByState),[nodes]);
 const current=useMemo(()=>currentDevices(nodes,remoteDevices),[nodes,remoteDevices]);
 const visible=useMemo(()=>current.filter(d=>
  (kind==='all'||d.kind===kind)&&
  (!search.trim()||[d.id,d.nodeId].some(x=>x.toLowerCase().includes(search.trim().toLowerCase())))
 ),[current,kind,search]);
 const realCount=current.filter(d=>d.kind==='android-real').length;
 const availableCount=current.filter(d=>d.available).length;
 const historicalMocks=historic.filter(n=>isMock(n.node_id));
 return <div className="mobile-node-workspace">
  <section className="card mobile-panel">
   <div className="mobile-section-heading">
    <div><h2><Server size={19}/> Agent 节点</h2><p>按实时心跳显示当前有效节点，离线历史默认折叠，不占用设备目录。</p></div>
   </div>
   <div className="mobile-node-summary">
    <div><span>在线节点</span><strong>{liveNodes.length}</strong></div>
    <div><span>远程设备</span><strong>{current.length}</strong></div>
    <div><span>可分配设备</span><strong>{availableCount}</strong></div>
    <div><span>离线历史节点</span><strong>{historic.length}</strong></div>
   </div>
   {liveNodes.length>0?<div className="mobile-node-card-grid">
    {liveNodes.map(n=>{
     const isLocal=n.node_id==='windows-local-dev';
     const count=isLocal?localDevices.filter(d=>(d.nodeId||'windows-local-dev')===n.node_id).length:current.filter(d=>d.nodeId===n.node_id).length;
     const state=isLocal?'本机 Agent 已连接':n.routable?'在线 · 可调度':'在线 · 未配置调度端点';
     return <article className="mobile-node-card" key={n.node_id}>
      <div className="mobile-node-card-head">
       <span className="mobile-node-card-icon"><Server size={18}/></span>
       <div className="mobile-node-card-title"><strong title={n.node_id}>{n.node_id}</strong><small>{n.platform?.toUpperCase()||'UNKNOWN'}{isMock(n.node_id)?' · 测试节点':''}</small></div>
       <span className={'mobile-node-status '+(isLocal||n.routable?'is-ready':'is-limited')}><span className="mobile-node-status-dot"/>{isLocal?'本机在线':n.routable?'可调度':'待配置'}</span>
      </div>
      <div className="mobile-node-card-info">
       <span><Wifi size={14}/>{state}</span>
       <span><Smartphone size={14}/>报告设备 {count} 台</span>
       <span><Clock3 size={14}/>最近心跳：{formatLastSeen(n.last_seen_at)}</span>
      </div>
     </article>;
    })}
   </div>:<div className="mobile-node-empty"><WifiOff size={21}/><span>当前没有在线 Agent，请检查节点服务与网络连接。</span></div>}
   {historic.length>0&&<details className="mobile-node-history">
    <summary><History size={15}/> 离线历史节点（{historic.length}） <span>含 {historicalMocks.length} 个历史模拟测试节点，默认不参与调度</span><ChevronDown size={16} className="mobile-node-history-arrow"/></summary>
    <div className="mobile-node-history-table">
     {historic.map(n=><div className="mobile-node-history-row" key={n.node_id}>
      <span className="mobile-node-history-name" title={n.node_id}>{n.node_id}{isMock(n.node_id)&&<small>模拟测试</small>}</span>
      <span>{n.platform?.toUpperCase()||'—'}</span>
      <span>{n.revoked?'已撤销':'离线'} · 历史上报 {n.device_count||0} 台</span>
      <span>最后心跳 {formatLastSeen(n.last_seen_at)}</span>
     </div>)}
    </div>
   </details>}
  </section>

  <section className="card mobile-panel">
   <div className="mobile-section-heading">
    <div><h2><Radio size={19}/> 远程节点设备目录</h2><p>只列出在线节点当前上报的设备；使用「节点 ID + 设备 ID」识别设备，不重复显示离线测试快照。</p></div>
    <span className="mobile-directory-count">{current.length} 台有效设备</span>
   </div>
   <div className="mobile-directory-toolbar">
    <div className="mobile-directory-filter-group" role="group" aria-label="设备类型筛选">
     {([{id:'all',title:'全部'},{id:'android-real',title:'Android 真机'},{id:'android-emulator',title:'模拟器'}] as const).map(option=>
       <button type="button" key={option.id} aria-pressed={kind===option.id} className={kind===option.id?'is-active':''} onClick={()=>setKind(option.id)}>
        {option.title}{option.id==='android-real'?<small>{realCount}</small>:option.id==='all'?<small>{current.length}</small>:null}
       </button>)}
    </div>
    <label className="mobile-directory-search"><Search size={15}/><input aria-label="搜索设备序列号或节点 ID" placeholder="搜索设备序列号、节点 ID" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   </div>
   {visible.length>0?<div className="mobile-directory-table">
    {visible.map(d=><article className="mobile-directory-row" key={d.nodeId+':'+d.id}>
      <div className="mobile-directory-device-icon">{d.kind==='android-real'?<Smartphone size={19}/>:<MonitorSmartphone size={19}/>}</div>
      <div className="mobile-directory-identity"><strong title={d.id}>{d.id}</strong><span>{d.kind==='android-real'?'Android 真机':'Android 模拟器'} <span className="mobile-directory-separator">·</span> 节点 {d.nodeId}</span></div>
      <div className={'mobile-directory-state '+(d.available?'is-available':'')}>
       {d.leased?'会话占用':d.available?<><ShieldCheck size={14}/> 可分配</>:d.booted?'设备不可调度':'未就绪'}
      </div>
      <div className="mobile-directory-actions"><button type="button" className="btn-secondary" disabled={!d.available} onClick={()=>onCreate(d.id,'phone',d.nodeId)}>云手机</button><button type="button" className="btn-secondary" disabled={!d.available} onClick={()=>onCreate(d.id,'browser',d.nodeId)}>浏览器</button></div>
     </article>)}
   </div>:<div className="mobile-node-empty">
    <Activity size={21}/><div><strong>{current.length===0?'当前没有在线远程设备':'没有符合筛选条件的设备'}</strong><p>{current.length===0?'远程节点上线并上报设备后，会自动显示在这里。本机模拟器请在「设备池」中使用。':'调整设备类型或搜索条件重试。'}</p></div>
   </div>}
   {hiddenOfflineCount>0&&<p className="mobile-directory-footnote"><History size={14}/> 已自动排除 {hiddenOfflineCount} 条离线设备历史记录（仅供历史排障，不属于当前设备资源）。</p>}
  </section>
 </div>;
}
