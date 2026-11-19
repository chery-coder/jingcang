export const MAX_APK_BYTES=100*1024*1024;
export const MIN_APK_BYTES=128;

export function validateApkFile(file:Pick<File,'name'|'size'>):string|null{
 if(!/\.apk$/i.test(file.name))return '文件格式不正确，请选择 .apk 安装包';
 if(file.size<MIN_APK_BYTES)return 'APK 文件过小，可能不是有效的安装包';
 if(file.size>MAX_APK_BYTES)return 'APK 超过 100 MB，请选择较小的安装包';
 return null;
}
export function formatApkSize(bytes:number):string{
 return bytes>=1024*1024?(bytes/(1024*1024)).toFixed(2)+' MB':(bytes/1024).toFixed(1)+' KB';
}
