import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';

export const managedStateFile=path.resolve('data/runtime/android-agent-managed-avds.json');
const validName=name=>typeof name==='string'&&/^[A-Za-z0-9._-]{1,80}$/.test(name);
const validSerial=serial=>typeof serial==='string'&&/^emulator-[0-9]{4,5}$/.test(serial);
export async function loadManagedAvds(file=managedStateFile){
 try{
  const json=JSON.parse(await readFile(file,'utf8'));
  if(!Array.isArray(json))return [];
  return json.filter(x=>validName(x?.name)&&validSerial(x?.serial))
   .map(x=>({name:x.name,serial:x.serial,startedAt:Number(x.startedAt)||Date.now()}));
 }catch{return []}
}
export async function saveManagedAvds(map,file=managedStateFile){
 await mkdir(path.dirname(file),{recursive:true});
 const rows=[...map].filter(([name,entry])=>validName(name)&&validSerial(entry.serial)&&entry.status!=='failed')
  .map(([name,entry])=>({name,serial:entry.serial,startedAt:entry.startedAt}));
 const tmp=file+'.'+process.pid+'.tmp';
 await writeFile(tmp,JSON.stringify(rows,null,2)+'\n',{encoding:'utf8',mode:0o600});
 await rename(tmp,file);
}
