type ErrorPayload={error?:string|{code?:string;message?:string;error?:string;capacity?:CapacityInfo};capacity?:CapacityInfo};
export type CapacityInfo={
 allowed:boolean;code?:string|null;runningCount:number;managedCount:number;
 maxTotal:number;maxManaged:number;freeGb:number;reserveGb:number;requiredGb:number;
};
const description:Record<string,string>={
 MAX_MANAGED_EMULATORS:'当前 Agent 托管模拟器数量已达到旧版限制，请刷新页面后重试',
 MANAGED_EMULATOR_CAPACITY_REACHED:'Agent 可托管的模拟器数量已达到配置上限',
 EMULATOR_CAPACITY_REACHED:'本机正在运行的模拟器数量已达到上限',
 INSUFFICIENT_HOST_MEMORY:'本机可用内存不足，暂不建议启动更多模拟器',
 NO_FREE_EMULATOR_PORT:'没有可用的 Android 模拟器端口',
 AVD_ALREADY_RUNNING:'该模拟器已经在运行',
 AVD_ALREADY_EXISTS:'此版本与镜像类型的测试 AVD 已存在，请在下方模拟器列表中管理',
 HOST_ARCH_UNSUPPORTED:'当前计算机不支持该系统镜像的 CPU 架构',
 TEMPLATE_UNAVAILABLE:'未找到可用的本地 Pixel 设备模板，无法自动创建 AVD',
 ALREADY_MANAGED:'该模拟器已被 Agent 管理',
 DEVICE_BUSY:'设备存在活动测试会话，不能停止',
 LIFECYCLE_BUSY:'模拟器正在启动或停止，请稍后重试',
 AGENT_OFFLINE:'Android Agent 暂时不可用，请检查服务状态',
 NOT_MANAGED_BY_AGENT:'该模拟器由外部进程启动，不能直接停止',
 MANAGED_DEVICE_MISMATCH:'设备身份校验失败，已拒绝操作',
 AVD_NOT_FOUND:'找不到所选模拟器配置',
 IMAGE_IN_USE:'该系统镜像仍被一个或多个 AVD 引用，请先删除对应的模拟器配置',
 IMAGE_NOT_INSTALLED:'该系统镜像未安装或已被删除，请刷新本机镜像列表',
 IMAGE_REMOVE_FAILED:'系统镜像卸载失败，请检查本机 Android SDK Manager 和 Agent 日志',
 IMAGE_REMOVE_INCOMPLETE:'SDK Manager 未完全移除镜像文件，已拒绝报告删除成功',
 DOWNLOAD_BUSY:'当前有镜像下载或卸载任务，请等待任务完成',
 INVALID_OFFICIAL_IMAGE:'镜像标识无效，请刷新目录后重新选择',
 MAX_MANAGED_EMULATORS_LEGACY:'模拟器托管容量已满'
};
export function explainMobileError(code:string,capacity?:CapacityInfo){
 let message=description[code]||code||'操作失败';
 if(capacity&&['EMULATOR_CAPACITY_REACHED','MANAGED_EMULATOR_CAPACITY_REACHED'].includes(code)){
  message+='（本机已运行 '+capacity.runningCount+'/'+capacity.maxTotal+' 台，Agent 托管 '+capacity.managedCount+'/'+capacity.maxManaged+' 台）';
 }
 if(capacity&&code==='INSUFFICIENT_HOST_MEMORY'){
  message+='（可用 '+capacity.freeGb+' GB，启动需保留至少 '+(capacity.reserveGb+capacity.requiredGb)+' GB）';
 }
 return message;
}
export async function parseMobileApiResponse<T=any>(response:Response):Promise<T>{
 const contentType=response.headers.get('content-type')||'';
 let data:any=null;
 if(contentType.includes('application/json')){
  try{data=await response.json()}catch{throw Error('服务返回的数据不完整，请稍后重试（HTTP '+response.status+'）');}
 }else{
  // Nginx and HTTP proxies may return HTML error pages during API restart or 502/504.
  // Do not leak raw HTML or expose JSON parse exceptions to the user.
  await response.body?.cancel().catch(()=>{});
  if(!response.ok)throw Error('移动平台接口暂时不可用（HTTP '+response.status+'），请检查 Control API / 网关后重试');
  throw Error('服务返回了非 JSON 内容，请检查接口路由配置（HTTP '+response.status+'）');
 }
 if(!response.ok||data?.success===false){
  const err:ErrorPayload=data||{};
  const code=typeof err.error==='string'?err.error:err.error?.code||err.error?.error||'';
  const capacity=err.capacity|| (typeof err.error==='object'?err.error.capacity:undefined);
  const serverMessage=typeof err.error==='object' ? err.error.message : undefined;
  throw Error(serverMessage||explainMobileError(code,capacity)||(response.status+''));
 }
 return data as T;
}
