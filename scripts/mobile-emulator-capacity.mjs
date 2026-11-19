import {freemem,totalmem} from 'node:os';

export function emulatorCapacity({
 runningCount=0,managedCount=0,
 freeBytes=freemem(),totalBytes=totalmem(),
 maxTotal=Number(process.env.JINGCANG_MAX_LOCAL_EMULATORS||8),
 maxManaged=Number(process.env.JINGCANG_MAX_MANAGED_EMULATORS||6),
 reserveGb=Number(process.env.JINGCANG_EMULATOR_MEMORY_RESERVE_GB||4),
 requiredGb=Number(process.env.JINGCANG_EMULATOR_NEW_MEMORY_GB||2)
}={}){
 const integer=(value,fallback)=>Number.isSafeInteger(value)&&value>=1&&value<=32?value:fallback;
 maxTotal=integer(maxTotal,8);
 maxManaged=Math.min(maxTotal,integer(maxManaged,6));
 reserveGb=Number.isFinite(reserveGb)?Math.min(32,Math.max(1,reserveGb)):4;
 requiredGb=Number.isFinite(requiredGb)?Math.min(16,Math.max(1,requiredGb)):2;
 const freeGb=freeBytes/(1024**3);
 const totalGb=totalBytes/(1024**3);
 const details={runningCount,managedCount,maxTotal,maxManaged,freeGb:Number(freeGb.toFixed(1)),totalGb:Number(totalGb.toFixed(1)),requiredGb,reserveGb};
 if(runningCount>=maxTotal)return {...details,allowed:false,code:'EMULATOR_CAPACITY_REACHED'};
 if(managedCount>=maxManaged)return {...details,allowed:false,code:'MANAGED_EMULATOR_CAPACITY_REACHED'};
 if(freeGb<reserveGb+requiredGb)return {...details,allowed:false,code:'INSUFFICIENT_HOST_MEMORY'};
 return {...details,allowed:true,code:null};
}
