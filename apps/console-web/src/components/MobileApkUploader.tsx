import {useId,useRef,useState} from 'react';
import type {DragEvent,KeyboardEvent} from 'react';
import {CheckCircle2,FileArchive,LoaderCircle,Package,Upload,X} from 'lucide-react';
import {validateApkFile,formatApkSize} from './apkUploadValidation';

type Props={
 deviceName:string;
 installing:boolean;
 onInstall:(file:File)=>Promise<boolean>;
};
export function MobileApkUploader({deviceName,installing,onInstall}:Props){
 const id=useId();
 const input=useRef<HTMLInputElement>(null);
 const [selected,setSelected]=useState<File|null>(null);
 const [issue,setIssue]=useState('');
 const [dragging,setDragging]=useState(false);
 const [completed,setCompleted]=useState(false);
 const dragDepth=useRef(0);
 const choose=(file:File|undefined)=>{
  if(!file||installing)return;
  setSelected(null);setCompleted(false);
  const problem=validateApkFile(file);
  setIssue(problem||'');
  if(!problem)setSelected(file);
 };
 const clear=()=>{
  if(installing)return;
  setSelected(null);setIssue('');setCompleted(false);
  if(input.current)input.current.value='';
 };
 const pickKeyboard=(event:KeyboardEvent<HTMLLabelElement>)=>{
  if((event.key==='Enter'||event.key===' ')&&!installing){
   event.preventDefault();input.current?.click();
  }
 };
 const dragEnter=(event:DragEvent<HTMLElement>)=>{
  event.preventDefault();event.stopPropagation();
  if(installing)return;
  dragDepth.current++;
  setDragging(true);
 };
 const dragLeave=(event:DragEvent<HTMLElement>)=>{
  event.preventDefault();event.stopPropagation();
  if(installing)return;
  dragDepth.current=Math.max(0,dragDepth.current-1);
  if(!dragDepth.current)setDragging(false);
 };
 const dragOver=(event:DragEvent<HTMLElement>)=>{
  event.preventDefault();event.stopPropagation();
  if(!installing)event.dataTransfer.dropEffect='copy';
 };
 const drop=(event:DragEvent<HTMLElement>)=>{
  event.preventDefault();event.stopPropagation();
  dragDepth.current=0;setDragging(false);
  if(installing)return;
  if(event.dataTransfer.files.length>1){
   setSelected(null);setCompleted(false);setIssue('每次只能选择一个 APK 安装包');
   return;
  }
  choose(event.dataTransfer.files[0]);
 };
 const install=async()=>{
  if(!selected||installing)return;
  setIssue('');setCompleted(false);
  const ok=await onInstall(selected);
  if(ok)setCompleted(true);
  else setIssue('安装未完成，请查看页面提示后重试');
 };
 return <div className="mobile-apk-uploader" aria-label="APK 安装包上传区域" onDragEnter={dragEnter} onDragLeave={dragLeave} onDragOver={dragOver} onDrop={drop}>
  <input ref={input} id={id} className="mobile-apk-input" type="file" accept=".apk,application/vnd.android.package-archive" disabled={installing}
   onChange={event=>{choose(event.target.files?.[0]);event.target.value='';}}/>
  <label htmlFor={id} tabIndex={installing?-1:0} onKeyDown={pickKeyboard}
   className={['mobile-apk-dropzone',dragging?'is-dragging':'',installing?'is-disabled':''].filter(Boolean).join(' ')}
   aria-disabled={installing}>
   <span className="mobile-apk-dropicon"><Upload size={22}/></span>
   <span className="mobile-apk-droptext">
    <strong>{dragging?'松开鼠标选择 APK':'选择或拖入 APK 安装包'}</strong>
    <small>支持 .apk 格式，单文件最大 100 MB</small>
   </span>
   <span aria-hidden="true" className="mobile-apk-picker">选择 APK</span>
  </label>
  {selected&&<div className="mobile-apk-selected">
   <span className="mobile-apk-file-icon"><FileArchive size={20}/></span>
   <span className="mobile-apk-file-info"><strong title={selected.name}>{selected.name}</strong><small>{formatApkSize(selected.size)} <span aria-hidden="true">·</span> {completed?'已安装':'等待安装'}</small></span>
   {completed&&<span className="mobile-apk-installed"><CheckCircle2 size={14}/> 已完成</span>}
   {!installing&&<button type="button" className="mobile-apk-remove" aria-label="移除已选择的 APK" title="移除文件" onClick={clear}><X size={17}/></button>}
  </div>}
  {issue&&<p className="mobile-apk-validation" role="alert">{issue}</p>}
  <div className="mobile-apk-footer">
   <span><Package size={14}/> 安装目标：<strong title={deviceName}>{deviceName}</strong></span>
   <button type="button" className="btn-primary mobile-apk-install" disabled={!selected||installing||completed} onClick={()=>void install()}>
    {installing?<><LoaderCircle className="mobile-spin" size={16}/> 安装中…</>:completed?<><CheckCircle2 size={16}/> 安装完成</>:<><Upload size={16}/> 安装到设备</>}
   </button>
  </div>
  {installing&&<p className="mobile-apk-progress" role="status"><LoaderCircle className="mobile-spin" size={15}/> 正在上传并安装，请勿关闭当前页面或重复提交。</p>}
 </div>;
}
