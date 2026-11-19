export type RemoteKeyboardCommand=
 |{type:'key';key:'BACK'|'ENTER'|'DEL'|'FORWARD_DEL'|'TAB'|'DPAD_UP'|'DPAD_DOWN'|'DPAD_LEFT'|'DPAD_RIGHT'}
 |{type:'text';text:string};

type RemoteKey=Extract<RemoteKeyboardCommand,{type:'key'}>['key'];
const specials:Record<string,RemoteKey|undefined>={
 Backspace:'DEL',Delete:'FORWARD_DEL',Enter:'ENTER',
 ArrowUp:'DPAD_UP',ArrowDown:'DPAD_DOWN',ArrowLeft:'DPAD_LEFT',ArrowRight:'DPAD_RIGHT',
 Escape:'BACK'
};
export const isRemoteText=(text:string)=>text.length>0&&text.length<=120&&/^[A-Za-z0-9 .@:_/-]+$/.test(text);
export function remoteKeyboardCommand(
 key:string,modifiers:{ctrlKey?:boolean;metaKey?:boolean;altKey?:boolean;isComposing?:boolean;repeat?:boolean}
):RemoteKeyboardCommand|null{
 if(modifiers.ctrlKey||modifiers.metaKey||modifiers.altKey||modifiers.isComposing||key==='Process'||key==='Dead')return null;
 const special=specials[key];
 if(special)return {type:'key',key:special};
 return key.length===1&&isRemoteText(key)?{type:'text',text:key}:null;
}
