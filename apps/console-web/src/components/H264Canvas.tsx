import {useEffect,useRef} from 'react';
import {useMobileTouch,type TouchCommand} from './useMobileTouch';

type Props={sessionId:string;onFailure:(reason:string)=>void;onEnded:()=>void;onPlaying?:()=>void;onCommand:TouchCommand};

export function H264Canvas({sessionId,onFailure,onEnded,onPlaying,onCommand}:Props){
 const canvas=useRef<HTMLCanvasElement>(null);
 const failureRef=useRef(onFailure);
 failureRef.current=onFailure;
 const endedRef=useRef(onEnded);
 endedRef.current=onEnded;
 const playingRef=useRef(onPlaying);
 playingRef.current=onPlaying;
 const touch=useMobileTouch(onCommand);
 useEffect(()=>{
  const abort=new AbortController();
  let decoder:VideoDecoder|null=null;
  let idleTimer:ReturnType<typeof setTimeout>|undefined;
  let watchdog:ReturnType<typeof setTimeout>|undefined;
  let failed=false;
  let rendered=false;
  let drawingFrame:VideoFrame|null=null;
  let animationFrame=0;
  let context:CanvasRenderingContext2D|null=null;
  const fail=(reason='H.264 视频流中断')=>{
   if(!abort.signal.aborted&&!failed){
    failed=true;
    abort.abort(); // Release the upstream encoder before attempting a reconnect.
    failureRef.current(reason);
   }
  };
  void (async()=>{
   if(typeof VideoDecoder==='undefined')return fail('浏览器不支持 WebCodecs 视频解码');
   watchdog=setTimeout(()=>fail('H.264 首帧等待超时（18 秒）'),18000);
   decoder=new VideoDecoder({
    output:frame=>{
     // Decode every reference frame, but only paint the newest available frame.
     // Rendering every 1080x1920 frame on the main thread can lag far behind input.
     if(abort.signal.aborted||failed){frame.close();return;}
     if(drawingFrame)drawingFrame.close();
     drawingFrame=frame;
     if(animationFrame)return;
     animationFrame=requestAnimationFrame(()=>{
      animationFrame=0;
      const current=drawingFrame;
      drawingFrame=null;
      if(!current)return;
      try{
       if(abort.signal.aborted||failed)return;
       const el=canvas.current;
       if(el){
        if(el.width!==current.displayWidth)el.width=current.displayWidth;
        if(el.height!==current.displayHeight)el.height=current.displayHeight;
        context ||= el.getContext('2d',{alpha:false,desynchronized:true});
        context?.drawImage(current,0,0,el.width,el.height);
       }
       if(watchdog)clearTimeout(watchdog);
       if(!rendered){rendered=true;playingRef.current?.();}
      }finally{current.close();}
     });
    },
    error:error=>fail('H.264 解码失败：'+String(error?.message||error))
   });
   const response=await fetch('/api/v1/mobile/sessions/'+encodeURIComponent(sessionId)+'/h264',{signal:abort.signal});
   if(!response.ok){
    const body=await response.json().catch(()=>null);
    return fail('H.264 视频接口返回 '+response.status+'（'+(body?.error?.code||'VIDEO_UNAVAILABLE')+'）');
   }
   if(!response.body)return fail('H.264 视频接口未返回数据流');
   const reader=response.body.getReader();
   let bytes=new Uint8Array(0);
   let sps:Uint8Array|null=null,pps:Uint8Array|null=null,pts=0,submitted=0;
   const startCode=(data:Uint8Array,i:number)=>{
    if(data[i]!==0||data[i+1]!==0)return 0;
    return data[i+2]===1?3:data[i+2]===0&&data[i+3]===1?4:0;
   };
   const prefix=(nal:Uint8Array)=>{
    const result=new Uint8Array(nal.length+4);
    result.set([0,0,0,1]);result.set(nal,4);return result;
   };
   const emit=(nal:Uint8Array)=>{
    if(!nal.length)return;
    const type=nal[0]&31;
    if(type===7){
     sps=prefix(nal);
     if(nal.length>=4&&decoder?.state==='unconfigured'){
      const codec='avc1.'+Array.from(nal.subarray(1,4),v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
      try{decoder.configure({codec,optimizeForLatency:true} as VideoDecoderConfig);}catch(error){fail('视频解码器配置失败：'+String(error));}
     }
    }else if(type===8)pps=prefix(nal);
    else if((type===1||type===5)&&decoder?.state==='configured'){
     const key=type===5;
     const units=key&&sps&&pps?[sps,pps,prefix(nal)]:[prefix(nal)];
     const result=new Uint8Array(units.reduce((n,x)=>n+x.length,0));
     let at=0;for(const unit of units){result.set(unit,at);at+=unit.length;}
     try{
      if(decoder.decodeQueueSize<8){decoder.decode(new EncodedVideoChunk({type:key?'key':'delta',timestamp:pts,data:result}));submitted++;}
      pts+=33333;
     }catch(error){fail('视频帧提交失败：'+String(error));}
    }
   };
   const flushLastNal=()=>{
    if(abort.signal.aborted||!bytes.length)return;
    const size=startCode(bytes,0);
    if(size&&bytes.length>size+1){emit(bytes.slice(size));bytes=new Uint8Array(0);}
    // Do NOT call VideoDecoder.flush() on idle: WebCodecs requires a new keyframe
    // after flush, while screenrecord can next produce only a delta frame.
    // The low-latency decoder will present frames without resetting reference state.
   };
   while(!abort.signal.aborted&&!failed){
    const next=await reader.read();
    if(next.done)break;
    if(idleTimer)clearTimeout(idleTimer);
    if(bytes.length+next.value.length>2*1024*1024)return fail('视频数据缓冲超过安全上限');
    const merged=new Uint8Array(bytes.length+next.value.length);
    merged.set(bytes);merged.set(next.value,bytes.length);bytes=merged;
    let start=-1,offset=0;
    for(let i=0;i<bytes.length-4;i++){
     const size=startCode(bytes,i);if(!size)continue;
     if(start<0){start=i+size;continue;}
     emit(bytes.subarray(start,i));
     start=i+size;offset=i;
    }
    if(offset)bytes=bytes.slice(offset);
    // A static Android screen can produce one keyframe with no subsequent NAL.
    // Submit the final access unit after an idle period instead of waiting forever.
    // Input feedback should not wait 700ms for a quiet stream's final NAL.
    idleTimer=setTimeout(flushLastNal,140);
   }
   if(!abort.signal.aborted){
    flushLastNal();
    if(submitted>0)endedRef.current();else fail('视频流已结束，但尚未收到可解码画面');
   }
  })().catch(error=>{if(!abort.signal.aborted)fail('视频连接异常：'+String(error?.message||error));});
  return ()=>{
   abort.abort();
   if(idleTimer)clearTimeout(idleTimer);
   if(watchdog)clearTimeout(watchdog);
   if(animationFrame)cancelAnimationFrame(animationFrame);
   if(drawingFrame){drawingFrame.close();drawingFrame=null;}
   try{decoder?.close()}catch{/* already closed */}
  };
 },[sessionId]);
 return <canvas ref={canvas} {...touch} className="mobile-touch-surface" style={{display:'block',maxWidth:'100%',maxHeight:650,margin:'auto',cursor:'pointer',touchAction:'none'}} aria-label="Android H.264 视频画面（点击后可使用键盘）" aria-describedby="mobile-remote-keyboard-hint"/>;
}
