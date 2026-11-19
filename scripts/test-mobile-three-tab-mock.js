(()=>{
 const realFetch=window.fetch.bind(window);
 const mock={calls:[],sessions:[],devices:[
  {id:'emulator-5598',kind:'android-emulator',state:'device',booted:true,available:true,leased:false,nodeId:'windows-local-dev',model:'Pixel_2',osVersion:'14'},
  {id:'emulator-5596',kind:'android-emulator',state:'device',booted:false,available:false,leased:false,nodeId:'windows-local-dev',model:'Pixel_2',osVersion:'15'},
  {id:'emulator-5594',kind:'android-emulator',state:'device',booted:true,available:false,leased:true,nodeId:'windows-local-dev',model:'Pixel_2',osVersion:'11'},
  {id:'emulator-5590',kind:'android-emulator',state:'device',booted:true,available:true,leased:false,nodeId:'windows-local-dev',model:'Pixel_2',osVersion:'9'}
 ],profiles:[
  {id:'JingCang_Test_API34_google_apis_x86_64',model:'Pixel_2',apiLevel:34,systemImage:'system-images\\android-34\\google_apis\\x86_64\\',managed:true,lifecycle:{status:'ready',serial:'emulator-5598'}},
  {id:'JingCang_Test_API35_default_x86_64',model:'Pixel_2',apiLevel:35,systemImage:'system-images\\android-35\\default\\x86_64\\',managed:true,lifecycle:{status:'starting',serial:'emulator-5596'}},
  {id:'JingCang_Test_API29_google_apis_x86_64',model:'Pixel_2',apiLevel:29,systemImage:'system-images\\android-29\\google_apis\\x86_64\\',managed:true,lifecycle:{status:'external',serial:'emulator-5590'}}
 ]};
 mock.restore=()=>{window.fetch=realFetch};
 window.__threeTabMock=mock;
 const respond=(data,status=200)=>Promise.resolve(new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}}));
 window.fetch=(input,init={})=>{
  const url=String(input),method=(init?.method||'GET').toUpperCase();
  if(url==='/api/v1/mobile/devices'&&method==='GET')return respond({success:true,data:{status:'online',devices:mock.devices}});
  if(url==='/api/v1/mobile/profiles'&&method==='GET')return respond({success:true,data:{profiles:mock.profiles,capacity:{allowed:true,code:null,runningCount:3,managedCount:2,maxTotal:5,maxManaged:5,freeGb:16,reserveGb:2,requiredGb:3}}});
  if(url==='/api/v1/mobile/sessions'&&method==='GET')return respond({success:true,data:mock.sessions});
  if(url==='/api/v1/mobile/sessions'&&method==='POST'){
   const body=JSON.parse(init.body);
   mock.calls.push({url,method,body});
   const device=mock.devices.find(d=>d.id===body.deviceId&&d.nodeId===body.nodeId);
   if(!device||!device.available||device.leased||!device.booted)return respond({success:false,error:{code:'DEVICE_UNAVAILABLE'}},409);
   device.leased=true;device.available=false;
   const session={id:'test-guided-'+mock.sessions.length,device_id:body.deviceId,node_id:body.nodeId,mode:body.mode,status:'READY'};
   mock.sessions.push(session);
   return respond({success:true,data:{id:session.id,deviceId:body.deviceId,nodeId:body.nodeId,mode:body.mode,status:'READY'}},201);
  }
  if(url.startsWith('/api/v1/mobile/sessions/test-guided-')&&url.endsWith('/heartbeat'))return respond({success:true,data:{status:'READY'}});
  if(url.startsWith('/api/v1/mobile/sessions/test-guided-')&&url.endsWith('/screenshot'))return Promise.resolve(new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{status:200,headers:{'Content-Type':'image/png'}}));
  if(url.startsWith('/api/v1/mobile/profiles/')&&url.endsWith('/start')&&method==='POST'){
   mock.calls.push({url,method});return respond({success:true,data:{status:'starting'}});
  }
  return realFetch(input,init);
 };
})()