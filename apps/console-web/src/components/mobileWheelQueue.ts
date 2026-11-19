type GestureSend<T>=(gesture:T)=>Promise<unknown>|void;

/**
 * Android input swipe holds the finger until the command completes.
 * Parallel commands would drag from different coordinates and cause scroll snap-back.
 * At most one command may be in flight; only the latest queued wheel step survives.
 */
export class MobileWheelQueue<T> {
 private running=false;
 private pending:T|null=null;
 private disposed=false;
 private readonly send:GestureSend<T>;
 private readonly settleMs:number;
 constructor(send:GestureSend<T>,settleMs=90){this.send=send;this.settleMs=settleMs;}
 push(gesture:T){
  if(this.disposed)return;
  this.pending=gesture;
  if(!this.running)void this.flush();
 }
 private async flush(){
  this.running=true;
  try{
   while(this.pending!==null&&!this.disposed){
    const gesture=this.pending;
    this.pending=null;
    try{await Promise.resolve(this.send(gesture))}catch{/* Caller reports gesture failure. */}
    if(this.settleMs>0)await new Promise<void>(resolve=>setTimeout(resolve,this.settleMs));
   }
  }finally{this.running=false}
 }
 dispose(){this.disposed=true;this.pending=null}
}
