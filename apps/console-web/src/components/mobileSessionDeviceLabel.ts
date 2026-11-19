export type SessionLabelDevice={id:string;nodeId?:string;osVersion?:string};
export type SessionLabelProfile={apiLevel:number|null;lifecycle?:{serial?:string}|null};
export type SessionLabelSession={device_id:string;node_id?:string};
const apiVersions:Record<number,string>={17:'4.2',18:'4.3',19:'4.4',21:'5.0',24:'7.0',27:'8.1',34:'14'};
export function mobileSessionDeviceLabel(session:SessionLabelSession,devices:SessionLabelDevice[],profiles:SessionLabelProfile[]=[]){
 const device=devices.find(d=>d.id===session.device_id&&(!session.node_id||!d.nodeId||session.node_id===d.nodeId));
 const raw=typeof device?.osVersion==='string'?device.osVersion.trim():'';
 const release=raw&&!['unknown','null',''].includes(raw.toLowerCase())?raw.replace(/^Android\s*/i,''):null;
 const profile=profiles.find(p=>p.lifecycle?.serial===session.device_id);
 const fallback=profile?.apiLevel!=null?apiVersions[profile.apiLevel]:null;
 return session.device_id+' · '+(release?'Android '+release:fallback?'Android '+fallback:'Android 版本待检测');
}
