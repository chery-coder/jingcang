import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';

// Reuse one non-interactive adb shell per device for latency-sensitive input.
// Only allow whitelisted input actions and integer arguments.
// Never retry ambiguous timeouts: a repeated tap might execute twice.
export class AdbFastInput {
 constructor(adbPath,{timeoutMs=10000,idleMs=120000}={}){
  this.adbPath=adbPath;
  this.timeoutMs=timeoutMs;
  this.idleMs=idleMs;
  this.devices=new Map();
 }
 validate(serial,kind,values){
  if(typeof serial!=='string'||!/^[a-zA-Z0-9._:-]{1,80}$/.test(serial))throw Error('INVALID_DEVICE');
  const counts={tap:2,swipe:5,keyevent:1};
  if(!Object.hasOwn(counts,kind)||!Array.isArray(values)||values.length!==counts[kind]||
     !values.every(value=>Number.isInteger(value)&&value>=0&&value<=10000))throw Error('INVALID_INPUT_ACTION');
  if(kind==='swipe'&&(values[4]<100||values[4]>2000))throw Error('INVALID_SWIPE_DURATION');
  return 'input '+kind+' '+values.join(' ');
 }
 connect(serial){
  const child=spawn(this.adbPath,['-s',serial,'shell','-T'],{
   windowsHide:true,stdio:['pipe','pipe','pipe']
  });
  const entry={child,pending:null,buffer:'',tail:Promise.resolve(),queued:0,idleTimer:null,closed:false};
  const close=(error)=>{
   if(entry.closed)return;
   entry.closed=true;
   if(entry.idleTimer)clearTimeout(entry.idleTimer);
   if(entry.pending){
    clearTimeout(entry.pending.timer);
    const reject=entry.pending.reject;
    entry.pending=null;
    reject(error||Error('ADB_SHELL_CLOSED'));
   }
   if(this.devices.get(serial)===entry)this.devices.delete(serial);
   try{child.kill()}catch{}
  };
  entry.close=close;
  child.stdout.on('data',chunk=>{
   entry.buffer+=chunk.toString('utf8');
   if(entry.buffer.length>32768)entry.buffer=entry.buffer.slice(-16000);
   const pending=entry.pending;
   if(!pending)return;
   const index=entry.buffer.indexOf(pending.marker+':');
   if(index<0)return;
   const suffix=entry.buffer.slice(index+pending.marker.length+1);
   const m=/^(\d+)\r?\n/.exec(suffix);
   if(!m)return;
   entry.buffer=entry.buffer.slice(index+pending.marker.length+1+m[0].length);
   entry.pending=null;
   clearTimeout(pending.timer);
   if(m[1]==='0')pending.resolve();
   else pending.reject(Error('ADB_INPUT_EXIT_'+m[1]));
  });
  child.stderr.on('data',()=>{});
  child.on('error',error=>close(error));
  child.on('exit',()=>close(Error('ADB_SHELL_EXITED')));
  this.devices.set(serial,entry);
  return entry;
 }
 async execute(serial,kind,values){
  const cmd=this.validate(serial,kind,values);
  let entry=this.devices.get(serial);
  if(!entry||entry.closed)entry=this.connect(serial);
  if(entry.queued>=20)throw Error('ADB_INPUT_QUEUE_FULL');
  entry.queued++;
  const task=entry.tail.catch(()=>{}).then(async()=>{
   if(entry.closed)throw Error('ADB_SHELL_CLOSED');
   if(entry.idleTimer){clearTimeout(entry.idleTimer);entry.idleTimer=null}
   await new Promise((resolve,reject)=>{
    const marker='__JC_ACK_'+randomBytes(8).toString('hex');
    const timer=setTimeout(()=>{entry.close(Error('ADB_INPUT_TIMEOUT'))},this.timeoutMs);
    entry.pending={marker,resolve,reject,timer};
    entry.buffer='';
    entry.child.stdin.write(cmd+"; printf '"+marker+":%s\\n' \"$?\"\n",error=>{
     if(error)entry.close(error);
    });
   });
  });
  entry.tail=task.catch(()=>{});
  try{await task}
  finally{
   entry.queued--;
   if(!entry.closed&&entry.queued===0){
    entry.idleTimer=setTimeout(()=>entry.close(),this.idleMs);
    entry.idleTimer.unref?.();
   }
  }
 }
 close(){
  for(const entry of this.devices.values())entry.close();
  this.devices.clear();
 }
}
