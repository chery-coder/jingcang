import { CustomSelect } from './CustomSelect';
import {useEffect,useMemo,useState} from 'react';
import {ArrowRight,CheckCircle2,MonitorSmartphone,RefreshCw,Smartphone,Info} from 'lucide-react';
export type SessionDevice={id:string;kind:string;state:string;model?:string;osVersion?:string;booted?:boolean;available?:boolean;leased?:boolean;nodeId?:string};
export type AvdIdentity={id:string;model:string;lifecycle?:{serial?:string;status:string}|null};
type Props={devices:SessionDevice[];profiles:AvdIdentity[];preferred?:string;mode:'pool'|'sessions';busy:boolean;startUrl:string;onUrlChange:(value:string)=>void;onCreate:(id:string,mode:'phone'|'browser',nodeId:string)=>void;onSelected?:(key:string)=>void;onRefresh:()=>void;onEnvironment:()=>void};
export const sessionDeviceKey=(d:Pick<SessionDevice,'nodeId'|'id'>)=>(d.nodeId||'windows-local-dev')+':'+d.id;
export const sessionDeviceReady=(d:SessionDevice)=>d.state==='device'&&d.booted===true&&d.available===true&&!d.leased;
export function sessionDeviceState(d:SessionDevice){
 if(d.leased)return '会话占用中';
 if(sessionDeviceReady(d))return '已就绪 · 可选择';
 if(d.state==='device'&&!d.booted)return '正在启动 Android';
 if(d.state==='offline'||d.state==='disconnected')return '设备离线';
 if(d.booted&&!d.available)return '当前不可分配';
 return '等待设备连接';
}
export function SessionDevicePicker({devices,profiles,preferred,mode,busy,startUrl,onUrlChange,onCreate,onSelected,onRefresh,onEnvironment}:Props){
 const [chosen,setChosen]=useState('');
 const [sessionMode,setSessionMode]=useState<'phone'|'browser'>('phone');
 const [scope,setScope]=useState<'emulators'|'all'>('emulators');
 const items=useMemo(()=>[...devices].sort((a,b)=>Number(b.kind==='android-emulator')-Number(a.kind==='android-emulator')||Number(sessionDeviceReady(b))-Number(sessionDeviceReady(a))||a.id.localeCompare(b.id)),[devices]);
 const visible=items.filter(d=>scope==='all'||d.kind==='android-emulator');
 const selected=visible.find(d=>sessionDeviceKey(d)===chosen);
 useEffect(()=>{if(preferred){setChosen(preferred);setScope('emulators');}},[preferred]);
 useEffect(()=>{setChosen(current=>!current||items.some(d=>sessionDeviceKey(d)===current)?current:'');},[items]);
 const selectable=selected&&sessionDeviceReady(selected);
 const readyCount=visible.filter(sessionDeviceReady).length;
 const avdFor=(d:SessionDevice)=>profiles.find(p=>p.lifecycle?.serial===d.id);
 return <div className="mobile-session-device-picker" aria-label="选择已启动的 Android 设备">
  <div className="mobile-session-picker-bar">
   <div><strong>选择已启动的 Android 设备</strong><p>{mode==='pool'?'从运行环境启动 AVD 后，在这里选择模拟器创建会话。':'也可以直接在会话管理中选择可用模拟器，创建并连接新会话。'}</p></div>
   <div className="mobile-session-picker-controls">
    <button type="button" className={'btn-secondary '+(scope==='emulators'?'is-active':'')} aria-pressed={scope==='emulators'} onClick={()=>setScope('emulators')}>模拟器</button>
    <button type="button" className={'btn-secondary '+(scope==='all'?'is-active':'')} aria-pressed={scope==='all'} onClick={()=>setScope('all')}>全部设备</button>
    <button type="button" className="btn-secondary mobile-refresh" onClick={onRefresh}><RefreshCw size={14}/>刷新设备</button>
   </div>
  </div>
  <p className="mobile-session-picker-summary" role="status">{readyCount>0?'当前有 '+readyCount+' 台设备已就绪，可以选择后创建测试会话。':'暂时没有可分配的'+(scope==='emulators'?'模拟器':'设备')+'。请先在运行环境启动 AVD，并等待开机完成。'}</p>
  {visible.length>0?<div className="mobile-session-picker-grid">
   {visible.map(d=>{
    const key=sessionDeviceKey(d),avd=avdFor(d),ready=sessionDeviceReady(d);
    return <button type="button" key={key} disabled={!ready||busy} aria-pressed={chosen===key} className={'mobile-session-pick '+(chosen===key?'selected':'')} onClick={()=>{setChosen(key);onSelected?.(key);}}>
     <span className="mobile-session-pick-heading">{d.kind==='android-emulator'?<MonitorSmartphone size={18}/>:<Smartphone size={18}/>}<strong>{avd?.id||d.model||d.id}</strong></span>
     <small>{d.id} · Android {d.osVersion||'版本未知'} · {d.nodeId||'windows-local-dev'}</small>
     <span className={'mobile-session-pick-state '+(ready?'is-ready':'')}>{ready?<CheckCircle2 size={14}/>:<Info size={14}/>} {sessionDeviceState(d)}</span>
   </button>;
   })}
  </div>:<div className="mobile-node-empty">没有检测到设备。先在运行环境下载镜像并启动 AVD。</div>}
  <div className="mobile-session-pick-footer">
   <div className="mobile-session-pick-config">
    <label>会话类型<CustomSelect aria-label="会话类型" value={sessionMode} onChange={e=>setSessionMode(e.target.value as 'phone'|'browser')}><option value="phone">完整云手机</option><option value="browser">浏览器模式</option></CustomSelect></label>
    {sessionMode==='browser'&&<label>起始网址<input value={startUrl} type="url" onChange={e=>onUrlChange(e.target.value)} placeholder="https://example.com"/></label>}
   </div>
   <div className="mobile-session-pick-actions">
    <button type="button" className="btn-secondary" onClick={onEnvironment}>前往运行环境</button>
    <button type="button" className="btn-primary" disabled={!selectable||busy} onClick={()=>{if(selected&&sessionDeviceReady(selected))onCreate(selected.id,sessionMode,selected.nodeId||'windows-local-dev');}}><ArrowRight size={15}/>创建并连接会话</button>
   </div>
  </div>
  {selected&&!selectable&&<p className="mobile-oem-muted">所选设备尚未就绪或已被占用，不能分配新会话。请刷新或选择其他设备。</p>}
 </div>;
}
