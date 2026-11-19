import net from 'node:net';

export async function localPortAvailable(port,host='127.0.0.1'){
 if(!Number.isInteger(port)||port<1024||port>65535)return false;
 return new Promise(resolve=>{
  const server=net.createServer();
  let finished=false;
  const complete=free=>{
   if(finished)return;
   finished=true;
   clearTimeout(timeout);
   if(server.listening)server.close(()=>resolve(free));
   else resolve(free);
  };
  const timeout=setTimeout(()=>complete(false),2000);
  server.once('error',()=>complete(false));
  server.listen({host,port,exclusive:true},()=>complete(true));
 });
}

/** Returns an unused even-numbered Android emulator console port, or null. */
export async function findFreeEmulatorPort(occupiedSerials=[],start=5582,end=5620){
 const taken=new Set(occupiedSerials);
 for(let port=start+(start%2);port<=end-1;port+=2){
  if(taken.has('emulator-'+port))continue;
  // Android Emulator also binds port+1 for ADB, on IPv4 and sometimes IPv6.
  if(!(await localPortAvailable(port))||!(await localPortAvailable(port+1)))continue;
  if(!(await localPortAvailable(port,'::1'))||!(await localPortAvailable(port+1,'::1')))continue;
  return port;
 }
 return null;
}
