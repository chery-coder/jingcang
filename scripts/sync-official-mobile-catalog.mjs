import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const resourceDir=path.join(repo,'apps','control-api','resources');
await fs.mkdir(resourceDir,{recursive:true});
const csvUrl='https://storage.googleapis.com/play_public/supported_devices.csv';
const otaUrl='https://developers.google.cn/android/ota?hl=en';
async function getText(url){
 const res=await fetch(url,{signal:AbortSignal.timeout(120000),headers:{'User-Agent':'JingCang-Metadata-Sync/1.0'}});
 if(!res.ok)throw Error(url+' returned '+res.status);
 const body=new Uint8Array(await res.arrayBuffer());
 return body[0]===255&&body[1]===254 ? new TextDecoder('utf-16le').decode(body) : new TextDecoder('utf-8').decode(body);
}
const csv=(await getText(csvUrl)).replace(/^\uFEFF/,'');
if(!csv.startsWith('Retail Branding,Marketing Name,Device,Model'))throw Error('Unsupported official device CSV format: '+JSON.stringify(csv.slice(0,200)));
await fs.writeFile(path.join(resourceDir,'supported_devices.csv'),csv);
console.log('OFFICIAL_DEVICE_CSV_BYTES='+Buffer.byteLength(csv));
const html=await getText(otaUrl);
const headingRe=/<h2\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi;
const headings=[...html.matchAll(headingRe)];
const releases=[];
const rowRe=/<tr\b[^>]*>\s*<td>\s*([\s\S]*?)<\/td>\s*<td>\s*<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>\s*<\/td>\s*<td>\s*([a-f0-9]{64})\s*<\/td>[\s\S]*?<\/tr>/gi;
for(let i=0;i<headings.length;i++){
 const match=headings[i];
 const title=match[2].replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').trim();
 const found=/for (Pixel\s+[A-Za-z0-9 ()+.-]+)/i.exec(title);
 if(!found)continue;
 const section=html.slice(match.index+match[0].length,headings[i+1]?.index??html.length);
 for(const row of section.matchAll(rowRe)){
  const fullUrl=new URL(row[2].replace(/&amp;/g,'&'));
  if(fullUrl.protocol!=='https:'||!['googledownloads.cn','dl.google.com'].includes(fullUrl.hostname)||!fullUrl.pathname.startsWith('/dl/android/aosp/'))continue;
  const filename=decodeURIComponent(fullUrl.pathname.split('/').pop()||'');
  if(!/^[a-z0-9_.-]+\.zip$/i.test(filename))continue;
  releases.push({
   id:row[3].toLowerCase(),manufacturerId:'google',
   model:found[1].trim(),codeName:match[1],
   version:row[1].replace(/<[^>]+>/g,'').trim().slice(0,130),
   filename,sha256:row[3].toLowerCase(),
   url:fullUrl.href,sourceUrl:otaUrl,type:'pixel-ota',runtime:'physical-device-only'
  });
 }
}
if(releases.length<100)throw Error('OTA page structure changed; parsed only '+releases.length+' releases');
await fs.writeFile(path.join(resourceDir,'pixel-ota-releases.json'),JSON.stringify({
 source:otaUrl,syncedAt:new Date().toISOString(),
 releases
}));
console.log('PIXEL_OTA_RELEASE_COUNT='+releases.length);
console.log('PIXEL_MODELS='+new Set(releases.map(x=>x.model)).size);
console.log('SAMPLE='+JSON.stringify(releases.at(-1)));
