import fs from 'node:fs/promises';
const source=JSON.parse(await fs.readFile('D:/codex/jingcang/apps/control-api/resources/pixel-ota-releases.json','utf8'));
const candidate=source.releases.find(r=>r.model==='Pixel 11'&&r.version.includes('Oct 2026'));
if(!candidate)throw Error('Missing candidate');
const response=await fetch(candidate.url,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(20000)});
console.log('OFFICIAL_FILE_PRECHECK_HTTP='+response.status);
console.log('HOST='+new URL(candidate.url).host+' BYTES='+response.headers.get('content-length'));
console.log('REDIRECT_HOST='+(response.headers.get('location')?new URL(response.headers.get('location'),candidate.url).hostname:'none'));
