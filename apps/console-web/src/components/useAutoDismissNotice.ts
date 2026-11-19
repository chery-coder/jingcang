import {useEffect} from 'react';
import type {Dispatch,SetStateAction} from 'react';

export type NoticeLevel='success'|'error'|'info';

export function noticeLifetimeMs(level:NoticeLevel):number{
 if(level==='success')return 3500;
 if(level==='error')return 8000;
 return 5000;
}

/**
 * Automatically dismiss transient notifications without clearing newer messages.
 * Progress notices may be held while their underlying action remains pending.
 */
export function useAutoDismissNotice<T extends {kind?:NoticeLevel;type?:NoticeLevel}>(
 notice:T|null,
 setNotice:Dispatch<SetStateAction<T|null>>,
 pause=false
):void{
 useEffect(()=>{
  if(!notice||pause)return;
  const lifetime=noticeLifetimeMs(notice.kind??notice.type??'info');
  const timer=window.setTimeout(()=>{
   setNotice(current=>current===notice?null:current);
  },lifetime);
  return ()=>window.clearTimeout(timer);
 },[notice,setNotice,pause]);
}
