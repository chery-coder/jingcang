import {useEffect,useRef} from 'react';
import type {PointerEvent as ReactPointerEvent,MouseEvent as ReactMouseEvent,KeyboardEvent as ReactKeyboardEvent,ClipboardEvent as ReactClipboardEvent} from 'react';
import {isRemoteText,remoteKeyboardCommand,type RemoteKeyboardCommand} from './mobileKeyboardMapping';
import {MobileWheelQueue} from './mobileWheelQueue';

type Point={x:number;y:number};
type TouchAction={type:'tap';x:number;y:number}|{type:'swipe';x1:number;y1:number;x2:number;y2:number;duration:number}|RemoteKeyboardCommand;
export type TouchCommand=(command:TouchAction)=>void|Promise<unknown>;
type Surface=HTMLCanvasElement|HTMLImageElement;
// Send the first tap immediately. A second click within this window is consumed,
// so a double click still represents exactly one Android tap without 200ms lag.
const DOUBLE_CLICK_MS=200;
const LONG_PRESS_MS=600;
const MOVE_TOLERANCE=10;
function dimensions(el:Surface){
 return el instanceof HTMLCanvasElement?{w:el.width,h:el.height}:{w:el.naturalWidth,h:el.naturalHeight};
}
function point(el:Surface,clientX:number,clientY:number):Point{
 const bounds=el.getBoundingClientRect(),{w,h}=dimensions(el);
 return {x:Math.max(0,Math.min(w-1,Math.round((clientX-bounds.left)/bounds.width*w))),y:Math.max(0,Math.min(h-1,Math.round((clientY-bounds.top)/bounds.height*h)))};
}
function clamp(value:number,max:number){return Math.max(1,Math.min(max-1,Math.round(value)))}
export function useMobileTouch(send:TouchCommand){
 const sendRef=useRef(send);sendRef.current=send;
 const gesture=useRef<{id:number;point:Point;start:number;clientX:number;clientY:number;moved:boolean;longTimer:ReturnType<typeof setTimeout>|null;longTriggered:boolean}|null>(null);
 const click=useRef<{clientX:number;clientY:number;time:number}|null>(null);
 const clearClick=()=>{click.current=null};
 const pendingText=useRef('');
 const inputTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const inputTail=useRef<Promise<unknown>>(Promise.resolve());
 const sendOrdered=(command:TouchAction)=>{
  // Android inputs must be delivered in the same order as user keystrokes.
  const job=inputTail.current.catch(()=>{}).then(()=>sendRef.current(command));
  inputTail.current=job.catch(()=>{});
 };
 const flushText=()=>{
  if(inputTimer.current){clearTimeout(inputTimer.current);inputTimer.current=null;}
  if(pendingText.current){const text=pendingText.current;pendingText.current='';sendOrdered({type:'text',text});}
 };
 const typeText=(text:string)=>{
  if(!isRemoteText(text))return;
  if(pendingText.current.length+text.length>120)flushText();
  pendingText.current+=text;
  if(inputTimer.current)clearTimeout(inputTimer.current);
  // Batch fast typing into one ADB input text call without adding a noticeable pause.
  inputTimer.current=setTimeout(flushText,45);
 };
 const onKeyDown=(event:ReactKeyboardEvent<Surface>)=>{
  const command=remoteKeyboardCommand(event.key,event);
  if(!command)return;
  event.preventDefault();event.stopPropagation();
  if(command.type==='text')typeText(command.text);
  else{flushText();sendOrdered(command);}
 };
 const onPaste=(event:ReactClipboardEvent<Surface>)=>{
  const text=event.clipboardData.getData('text/plain');
  if(!isRemoteText(text))return;
  event.preventDefault();event.stopPropagation();typeText(text);
 };
 const clearGesture=()=>{if(gesture.current?.longTimer)clearTimeout(gesture.current.longTimer);gesture.current=null};
 useEffect(()=>{
  // React wheel listeners can be passive. Capture the native event to suppress outer scrolling.
  const queue=new MobileWheelQueue<TouchAction>(command=>sendRef.current(command));
  const wheel=(e:WheelEvent)=>{
   const target=e.target;
   if(!(target instanceof Element))return;
   const surface=target.closest('.mobile-touch-surface');
   if(!(surface instanceof HTMLCanvasElement||surface instanceof HTMLImageElement))return;
   e.preventDefault();e.stopImmediatePropagation();
   const {w,h}=dimensions(surface);if(w<2||h<2)return;
   const horizontal=e.shiftKey;
   const delta=e.deltaY!==0?e.deltaY:e.deltaX;
   if(!delta)return;
   const axis=horizontal?w:h;
   const pixels=Math.abs(delta)*(e.deltaMode===1?18:e.deltaMode===2?axis:1);
   const distance=Math.max(48,Math.min(pixels*1.1,axis*0.24));
   const direction=Math.sign(delta),x=w/2,y=h/2;
   // Queue a single complete swipe. Do not overlap ADB pointer gestures when scrolling continuously.
   queue.push(horizontal
    ?{type:'swipe',x1:clamp(x+direction*distance/2,w),y1:clamp(y,h),x2:clamp(x-direction*distance/2,w),y2:clamp(y,h),duration:240}
    :{type:'swipe',x1:clamp(x,w),y1:clamp(y+direction*distance/2,h),x2:clamp(x,w),y2:clamp(y-direction*distance/2,h),duration:240});
  };
  document.addEventListener('wheel',wheel,{capture:true,passive:false});
  return ()=>{queue.dispose();document.removeEventListener('wheel',wheel,true);flushText();clearClick();clearGesture()};
 },[]);
 const onPointerDown=(e:ReactPointerEvent<Surface>)=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  e.currentTarget.focus({preventScroll:true});
  if(!dimensions(e.currentTarget).w)return;
  const p=point(e.currentTarget,e.clientX,e.clientY);
  clearGesture();
  const g={id:e.pointerId,point:p,start:Date.now(),clientX:e.clientX,clientY:e.clientY,moved:false,longTimer:null as ReturnType<typeof setTimeout>|null,longTriggered:false};
  g.longTimer=setTimeout(()=>{if(gesture.current===g&&!g.moved){g.longTriggered=true;clearClick()}},LONG_PRESS_MS);
  gesture.current=g;
  e.currentTarget.setPointerCapture(e.pointerId);
 };
 const onPointerMove=(e:ReactPointerEvent<Surface>)=>{
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)>MOVE_TOLERANCE){g.moved=true;if(g.longTimer){clearTimeout(g.longTimer);g.longTimer=null}}
 };
 const onPointerUp=(e:ReactPointerEvent<Surface>)=>{
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  clearGesture();
  const p=point(e.currentTarget,e.clientX,e.clientY),elapsed=Date.now()-g.start;
  const distance=Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY);
  if(g.longTriggered||(!g.moved&&elapsed>=LONG_PRESS_MS)){
   clearClick();
   sendRef.current({type:'swipe',x1:g.point.x,y1:g.point.y,x2:g.point.x,y2:g.point.y,duration:Math.max(650,Math.min(elapsed,2000))});
   return;
  }
  if(g.moved||distance>MOVE_TOLERANCE){
   clearClick();
   if(distance>MOVE_TOLERANCE)sendRef.current({type:'swipe',x1:g.point.x,y1:g.point.y,x2:p.x,y2:p.y,duration:Math.min(2000,Math.max(100,elapsed))});
   return;
  }
  const now=Date.now(),prior=click.current;
  if(prior&&now-prior.time<=DOUBLE_CLICK_MS&&Math.hypot(e.clientX-prior.clientX,e.clientY-prior.clientY)<=24){
   clearClick(); // Second click is consumed; only the first tap was sent.
   return;
  }
  click.current={clientX:e.clientX,clientY:e.clientY,time:now};
  sendOrdered({type:'tap',x:p.x,y:p.y});
 };
 const onPointerCancel=()=>clearGesture();
 const onContextMenu=(e:ReactMouseEvent<Surface>)=>{e.preventDefault();e.stopPropagation();clearClick();clearGesture();sendOrdered({type:'key',key:'BACK'})};
 return {onPointerDown,onPointerMove,onPointerUp,onPointerCancel,onContextMenu,onKeyDown,onPaste,tabIndex:0,'aria-keyshortcuts':'Backspace Delete Enter Escape ArrowUp ArrowDown ArrowLeft ArrowRight'};
}
