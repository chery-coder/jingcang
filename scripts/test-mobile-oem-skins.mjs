import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {mkdtemp,mkdir,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {GalaxySkinStore,GALAXY_MODELS,readGalaxySkinArchive,MAX_GALAXY_ARCHIVE} from './mobile-oem-skins.mjs';
function crc32(bytes){
 let n=0xffffffff;
 for(const x of bytes){n^=x;for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1;}
 return (n^0xffffffff)>>>0;
}
function zip(files){
 const local=[],central=[];
 let offset=0;
 for(const [name,raw] of Object.entries(files)){
  const data=Buffer.isBuffer(raw)?raw:Buffer.from(raw),filename=Buffer.from(name);
  const hdr=Buffer.alloc(30);hdr.writeUInt32LE(0x04034b50,0);hdr.writeUInt16LE(20,4);hdr.writeUInt32LE(crc32(data),14);
  hdr.writeUInt32LE(data.length,18);hdr.writeUInt32LE(data.length,22);hdr.writeUInt16LE(filename.length,26);
  local.push(hdr,filename,data);
  const dir=Buffer.alloc(46);dir.writeUInt32LE(0x02014b50,0);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);
  dir.writeUInt32LE(crc32(data),16);dir.writeUInt32LE(data.length,20);dir.writeUInt32LE(data.length,24);
  dir.writeUInt16LE(filename.length,28);dir.writeUInt32LE(offset,42);
  central.push(dir,filename);offset+=hdr.length+filename.length+data.length;
 }
 const localBytes=Buffer.concat(local),centralBytes=Buffer.concat(central),tail=Buffer.alloc(22);
 tail.writeUInt32LE(0x06054b50,0);tail.writeUInt16LE(Object.keys(files).length,8);tail.writeUInt16LE(Object.keys(files).length,10);
 tail.writeUInt32LE(centralBytes.length,12);tail.writeUInt32LE(localBytes.length,16);
 return Buffer.concat([localBytes,centralBytes,tail]);
}
const sample=()=>zip({'Samsung-S25-Ultra/layout':'parts { portrait { background { image body.png } } }','Samsung-S25-Ultra/body.png':Buffer.from('89504e470d0a1a0a','hex')});
test('官方 Galaxy skin 模型与性质明确',()=>{
 assert.equal(GALAXY_MODELS.length,4);
 assert.equal(new Set(GALAXY_MODELS.map(x=>x.id)).size,4);
});
test('读取合法皮肤 ZIP，保留 layout 和静态资源',()=>{
 const files=readGalaxySkinArchive(sample());
 assert.deepEqual(files.map(x=>x.path),['layout','body.png']);
});
test('拒绝 ZIP 路径穿越与冒充 Android ROM',()=>{
 assert.throws(()=>readGalaxySkinArchive(zip({'../../evil.txt':'bad','Galaxy/layout':'hi'})),/UNSAFE_SKIN_ENTRY/);
 assert.throws(()=>readGalaxySkinArchive(zip({'Galaxy/system.img':'bad','Galaxy/layout':'hi'})),/UNSUPPORTED_SKIN_CONTENT/);
 assert.throws(()=>readGalaxySkinArchive(zip({'Galaxy/foo.png':'data'})),/SKIN_LAYOUT_REQUIRED/);
 assert.throws(()=>readGalaxySkinArchive(Buffer.alloc(50)),/INVALID_SKIN_ARCHIVE/);
 assert.throws(()=>readGalaxySkinArchive(Buffer.alloc(MAX_GALAXY_ARCHIVE+1)),/INVALID_SKIN_ARCHIVE/);
 const tampered=sample();tampered[60]^=1;
 assert.throws(()=>readGalaxySkinArchive(tampered),/INVALID_SKIN_ARCHIVE/);
});
test('皮肤可导入，本机不存在 Android 系统镜像时不得创建 AVD',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'jc-galaxy-'));
 try{
  const store=new GalaxySkinStore({root:path.join(root,'skins'),avdRoot:path.join(root,'avd'),sdkRoot:path.join(root,'sdk')});
  assert.equal((await store.list()).some(x=>x.installed),false);
  const result=await store.import('galaxy-s25-ultra',sample().toString('base64'));
  assert.equal(result.installed,true);
  assert.equal(await store.installed('galaxy-s25-ultra'),true);
  await assert.rejects(store.import('galaxy-s25-ultra',sample().toString('base64')),/SKIN_ALREADY_IMPORTED/);
  await assert.rejects(store.createAvd('galaxy-s25-ultra','system-images;android-35;default;x86_64'),/IMAGE_NOT_INSTALLED/);
  assert.equal((await store.list()).find(x=>x.id==='galaxy-s25-ultra').installed,true);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('Samsung skin AVD 使用真正的 Android 系统镜像，创建后支持安全管理',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'jc-galaxy-avd-'));
 try{
  const sdk=path.join(root,'sdk'),avd=path.join(root,'avd'),store=new GalaxySkinStore({root:path.join(root,'skins'),avdRoot:avd,sdkRoot:sdk});
  await store.import('galaxy-a55',sample().toString('base64'));
  const system=path.join(sdk,'system-images','android-35','default','x86_64');
  await mkdir(system,{recursive:true});await writeFile(path.join(system,'system.img'),'fixture');
  await mkdir(path.join(avd,'Pixel_2.avd'),{recursive:true});
  await writeFile(path.join(avd,'Pixel_2.avd','config.ini'),'image.sysdir.1=system-images\\android-27\\google_apis_playstore\\x86\\\nhw.lcd.width=1080\nPlayStore.enabled=true\n');
  const record=await store.createAvd('galaxy-a55','system-images;android-35;default;x86_64');
  assert.ok(record.id.startsWith('JingCang_Samsung_galaxy-a55_API35_default_x86_64'));
  assert.equal(record.vendorOs,false);
  const conf=await readFile(path.join(avd,record.id+'.avd','config.ini'),'utf8');
  assert.match(conf,/target=android-35/);assert.match(conf,/tag.id=default/);
  assert.match(conf,/skin.path=/);assert.match(conf,/PlayStore.enabled=false/);
  assert.match(conf,/hw.lcd.width=1080/);
  assert.ok((await stat(path.join(avd,record.id+'.avd','.jingcang-mobile-managed'))).isFile());
  await assert.rejects(store.createAvd('galaxy-a55','system-images;android-35;default;x86_64'),/AVD_ALREADY_EXISTS/);
 }finally{await rm(root,{recursive:true,force:true})}
});
