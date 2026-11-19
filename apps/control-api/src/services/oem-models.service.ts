import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {OEM_CATALOG} from './oem-catalog.service.js';

type DeviceModel = {brand:string;name:string;device:string;model:string;source:'google-play'|'curated'};
type ModelVariant=Pick<DeviceModel,'device'|'model'|'source'>;
type GroupedModel=DeviceModel & {id:string;variants:ModelVariant[];curatedPriority:boolean};
type Release = {id:string;manufacturerId:string;model:string;codeName:string;version:string;filename:string;sha256:string;url:string;sourceUrl:string;type:string;runtime:string};
const resources=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../resources');
const officialCsv=path.join(resources,'supported_devices.csv');
const releaseManifest=path.join(resources,'pixel-ota-releases.json');
const aliases:Record<string,string[]> = {
 apple:['apple'],google:['google'],samsung:['samsung'],
 xiaomi:['xiaomi','mi'],redmi:['redmi'],poco:['poco'],huawei:['huawei'],
 honor:['honor'],oppo:['oppo'],oneplus:['oneplus','one plus'],vivo:['vivo'],
 iqoo:['iqoo'],motorola:['motorola','moto'],sony:['sony']
};
function parseCsv(text:string):string[][]{
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'&&text[i+1]==='"'){field+='"';i++}
   else if(c==='"')quoted=false;
   else field+=c;
  }else if(c==='"')quoted=true;
  else if(c===','){row.push(field);field=''}
  else if(c==='\n'){
   row.push(field.replace(/\r$/,''));field='';
   if(row.some(x=>x.trim()))rows.push(row);
   row=[];
  }else field+=c;
 }
 if(row.length||field){row.push(field);rows.push(row)}
 return rows;
}
function norm(s:string){return s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()}
let cachedModels:DeviceModel[]|null=null;
export function allModels():DeviceModel[]{
 if(cachedModels)return cachedModels;
 const result:DeviceModel[]=[],known=new Set<string>();
 if(fs.existsSync(officialCsv)){
  const rows=parseCsv(fs.readFileSync(officialCsv,'utf8').replace(/^\uFEFF/,''));
  for(const row of rows.slice(1)){
   const brand=(row[0]||'').trim(),name=(row[1]||row[3]||'').trim();
   const device=(row[2]||'').trim(),model=(row[3]||'').trim();
   if(!brand||!name||brand.length>100||name.length>160)continue;
   const k=[norm(brand),norm(name),norm(device),norm(model)].join('|');
   if(known.has(k))continue;known.add(k);
   result.push({brand,name,device,model,source:'google-play'});
  }
 }
 for(const brand of OEM_CATALOG){
  for(const name of brand.models){
   if(result.some(x=>norm(x.brand)===norm(brand.name)&&norm(x.name)===norm(name)))continue;
   result.push({brand:brand.name,name,device:'',model:'',source:'curated'});
  }
 }
 result.sort((a,b)=>a.brand.localeCompare(b.brand,'en')||a.name.localeCompare(b.name,'en'));
 cachedModels=result;
 return result;
}
export function modelStats(){
 const brands=new Map<string,number>();
 for(const r of allModels())brands.set(r.brand,(brands.get(r.brand)||0)+1);
 return {models:allModels().length,brands:brands.size,source:'Google Play supported devices + curated iOS and OEM examples'};
}
export function searchBrands(query='',limit=80){
 const counts=new Map<string,number>();
 for(const r of allModels())counts.set(r.brand,(counts.get(r.brand)||0)+1);
 const matching=[...counts.entries()].filter(([brand])=>norm(brand).includes(norm(query)))
  .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 return {total:matching.length,items:matching.slice(0,Math.max(1,Math.min(200,limit))).map(([name,count])=>({name,count}))};
}
export function searchModels(brand:string,query:string,page:number,limit:number){
 const allowedAliases=aliases[brand.toLowerCase()];
 const curatedName=OEM_CATALOG.find(x=>x.id===brand.toLowerCase())?.name;
 const selected=[...(allowedAliases||[brand]),...(curatedName?[curatedName]:[])];
 const grouped=new Map<string,GroupedModel>();
 const seenVariants=new Map<string,Set<string>>();
 // A consumer-facing model may have multiple distinct device/SKU codes in Google's source.
 // Show it only once in the directory, but keep every distinct SKU as a selectable variant.
 for(const item of allModels()){
  if(brand&&!selected.some(a=>norm(item.brand)===norm(a)))continue;
  const id=(brand?norm(brand):norm(item.brand))+'|'+norm(item.name);
  let group=grouped.get(id);
  if(!group){
   group={...item,id,variants:[],curatedPriority:item.source==='curated'};
   grouped.set(id,group);seenVariants.set(id,new Set());
  }
  if(item.source==='curated')group.curatedPriority=true;
  if(item.source==='google-play'&&group.source==='curated'){
   group.brand=item.brand;group.device=item.device;group.model=item.model;group.source=item.source;
  }
  const variantKey=norm(item.device)+'|'+norm(item.model);
  if(!seenVariants.get(id)!.has(variantKey)){
   seenVariants.get(id)!.add(variantKey);
   group.variants.push({device:item.device,model:item.model,source:item.source});
  }
 }
 const items=[...grouped.values()].filter(group=>
  !query||[group.name,...group.variants.flatMap(v=>[v.model,v.device])].some(v=>norm(v).includes(norm(query))));
 for(const item of items){
  // A curated name-only placeholder is not an additional hardware variant.
  if(item.variants.length>1&&item.variants.some(v=>v.device||v.model))
   item.variants=item.variants.filter(v=>v.device||v.model);
  item.variants.sort((a,b)=>a.model.localeCompare(b.model,'en')||a.device.localeCompare(b.device,'en'));
  const first=item.variants[0];
  if(first){item.device=first.device;item.model=first.model;item.source=first.source;}
 }
 const p=Math.max(1,Math.floor(page)||1),l=Math.max(1,Math.min(100,Math.floor(limit)||30));
 items.sort((a,b)=>(a.curatedPriority?0:1)-(b.curatedPriority?0:1)||
   ((brand==='google'&&a.name.toLowerCase().startsWith('pixel'))?0:1)-((brand==='google'&&b.name.toLowerCase().startsWith('pixel'))?0:1)||
   a.name.localeCompare(b.name,'en'));
 return {items:items.slice((p-1)*l,p*l),total:items.length,page:p,pageSize:l,pages:Math.ceil(items.length/l)};
}
let otaReleases:Release[]|null=null;
export function allOtaReleases():Release[]{
 if(otaReleases)return otaReleases;
 if(!fs.existsSync(releaseManifest))return [];
 const parsed=JSON.parse(fs.readFileSync(releaseManifest,'utf8')) as {releases:Release[]};
 otaReleases=parsed.releases.filter(r=>
   r.type==='pixel-ota' && /^[a-f0-9]{64}$/.test(r.sha256) &&
   /^[a-z0-9_.-]+\.zip$/i.test(r.filename) &&
   isTrustedOfficialReleaseUrl(r.url));
 return otaReleases;
}
export function isTrustedOfficialReleaseUrl(raw:string):boolean{
 try{
  const u=new URL(raw);
  return u.protocol==='https:'&&['dl.google.com','googledownloads.cn'].includes(u.hostname)&&
    /^\/dl\/android\/aosp\/[A-Za-z0-9_.-]+\.zip$/.test(u.pathname) && !u.username&&!u.password;
 }catch{return false}
}
export function findOtaRelease(id:string){return allOtaReleases().find(r=>r.id===id)}
export function getOtaVersions(model:string,query:string='',page=1,limit=40){
 const matches=allOtaReleases().filter(r=>!model||norm(r.model)===norm(model))
  .filter(r=>!query||norm(r.version).includes(norm(query)))
  .sort((a,b)=>b.version.localeCompare(a.version));
 const p=Math.max(1,Math.floor(page)||1),l=Math.max(1,Math.min(100,Math.floor(limit)||40));
 return {total:matches.length,page:p,pageSize:l,items:matches.slice((p-1)*l,p*l).map(r=>({
  id:r.id,model:r.model,codeName:r.codeName,version:r.version,
  filename:r.filename,sha256:r.sha256,sourceUrl:r.sourceUrl,runtime:r.runtime
 }))};
}
