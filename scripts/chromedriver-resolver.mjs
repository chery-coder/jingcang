import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';

const driverDir=process.env.JINGCANG_CHROMEDRIVER_DIR || 'D:\\codex\\jingcang-mobile-toolchain';
const adb=process.env.JINGCANG_ADB_PATH || 'D:\\Program Files\\platform-tools\\adb.exe';

export function chromeVersionFromPackageDump(dump=''){
 const m=/^\s*versionName=(\d+)\.([\d.]+)/m.exec(dump);
 return m?m[1]+'.'+m[2]:null;
}
export function resolveDriverForVersion(chromeVersion){
 const major=Number(String(chromeVersion||'').split('.')[0]);
 if(!Number.isSafeInteger(major)||major<1||major>999)return {chromeVersion:chromeVersion||null,major:null,driver:null};
 const override=process.env.JINGCANG_CHROMEDRIVER_PATH;
 const candidate=override||path.join(driverDir,'chromedriver-'+major,'chromedriver.exe');
 // The version check prevents claiming an incompatible manually configured driver is ready.
 if(!existsSync(candidate))return {chromeVersion,major,driver:null};
 try{
  const v=execFileSync(candidate,['--version'],{encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:10000});
  const found=/^ChromeDriver (\d+)\./i.exec(v)?.[1];
  if(Number(found)!==major)return {chromeVersion,major,driver:null};
  return {chromeVersion,major,driver:candidate};
 }catch{return {chromeVersion,major,driver:null};}
}
export function resolveChromeDriver(serial){
 if(!/^[A-Za-z0-9._:-]{1,80}$/.test(serial))throw Error('INVALID_DEVICE');
 let dump;
 try{
  dump=execFileSync(adb,['-s',serial,'shell','dumpsys','package','com.android.chrome'],{
   encoding:'utf8',timeout:16000,maxBuffer:4*1024*1024,windowsHide:true
  });
 }catch{throw Error('CHROME_VERSION_UNAVAILABLE');}
 const version=chromeVersionFromPackageDump(dump);
 if(!version)throw Error('CHROME_NOT_INSTALLED_OR_UNREADABLE');
 const result=resolveDriverForVersion(version);
 if(!result.driver)throw Error('CHROMEDRIVER_MISSING_FOR_CHROME_'+result.major);
 return result;
}
export function availableDrivers(){
 return [51,101,113].filter(v=>existsSync(path.join(driverDir,'chromedriver-'+v,'chromedriver.exe')));
}
