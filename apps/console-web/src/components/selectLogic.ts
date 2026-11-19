// Pure helpers for the unified Select component. No React / DOM imports so that
// `node --test` can load this file directly (see scripts/test-select-logic.mjs).
// Keep to erasable TypeScript only (no enums / parameter properties).

export type SelectValue=string|number;

export type Placement={
 placement:'top'|'bottom';
 left:number;
 width:number;
 maxHeight:number;
 top?:number;
 bottom?:number;
};

type Navigable={disabled?:boolean};

/** Case-insensitive, whitespace-separated AND match against `item.text`. */
export function filterItems<T extends {text:string}>(items:T[],query:string):T[]{
 const tokens=query.toLowerCase().split(/\s+/).filter(Boolean);
 if(!tokens.length)return items;
 return items.filter(item=>{
  const haystack=item.text.toLowerCase();
  return tokens.every(token=>haystack.includes(token));
 });
}

/** Index of the item whose value is identical (Object.is) to `value`, or -1. */
export const findSelected=<T extends {value:unknown}>(items:T[],value:unknown):number=>
 items.findIndex(item=>Object.is(item.value,value));

export const firstEnabled=(items:Navigable[]):number=>items.findIndex(item=>!item.disabled);

export function lastEnabled(items:Navigable[]):number{
 for(let i=items.length-1;i>=0;i--)if(!items[i].disabled)return i;
 return -1;
}

/** Move to the next/previous enabled item. No wrap-around (matches native select). */
export function stepEnabled(items:Navigable[],from:number,dir:1|-1):number{
 if(from<0&&dir<0)return lastEnabled(items);
 for(let i=from+dir;i>=0&&i<items.length;i+=dir)if(!items[i].disabled)return i;
 return from;
}

/** PageUp/PageDown: jump `size` items, then snap back toward `from` to an enabled item. */
export function pageEnabled(items:Navigable[],from:number,dir:1|-1,size:number):number{
 const n=items.length;
 if(!n)return -1;
 const origin=from<0?(dir>0?-1:n):from;
 const target=Math.min(n-1,Math.max(0,origin+dir*size));
 for(let i=target;dir>0?i>origin:i<origin;i-=dir)if(!items[i].disabled)return i;
 return from;
}

/** Active row when the menu opens: the selected item if enabled, else the first enabled one. */
export function initialActive<T extends Navigable&{value:unknown}>(items:T[],value:unknown):number{
 const selected=findSelected(items,value);
 return selected>=0&&!items[selected].disabled?selected:firstEnabled(items);
}

/**
 * Type-ahead on option labels. A single character (or the same character repeated)
 * cycles through matches after `from`; a longer buffer matches by prefix from `from`.
 */
export function typeAheadIndex(items:{label:string;disabled?:boolean}[],from:number,buffer:string):number{
 const n=items.length;
 const b=buffer.toLowerCase();
 if(!n||!b)return -1;
 const repeated=b.length>1&&[...b].every(c=>c===b[0]);
 const needle=repeated?b[0]:b;
 const start=b.length===1||repeated?from+1:Math.max(from,0);
 for(let k=0;k<n;k++){
  const i=(((start+k)%n)+n)%n;
  const item=items[i];
  if(!item.disabled&&item.label.trim().toLowerCase().startsWith(needle))return i;
 }
 return -1;
}

/** Split a flat list into runs of consecutive items sharing the same `group`. */
export function groupSections<T extends {group?:string}>(items:T[]):{group?:string;items:{item:T;index:number}[]}[]{
 const sections:{group?:string;items:{item:T;index:number}[]}[]=[];
 items.forEach((item,index)=>{
  const group=item.group||undefined;
  const last=sections[sections.length-1];
  if(last&&last.group===group)last.items.push({item,index});
  else sections.push({group,items:[{item,index}]});
 });
 return sections;
}

/** Fixed-position placement for the popup: below the trigger, flipped above when cramped. */
export function computePlacement(
 rect:{top:number;bottom:number;left:number;width:number},
 viewport:{width:number;height:number},
 opts:{maxHeight?:number;gap?:number;margin?:number}={}
):Placement{
 const maxHeight=opts.maxHeight??320;
 const gap=opts.gap??4;
 const margin=opts.margin??8;
 const width=Math.min(rect.width,viewport.width-margin*2);
 const left=Math.min(Math.max(rect.left,margin),viewport.width-margin-width);
 const below=viewport.height-rect.bottom-gap-margin;
 const above=rect.top-gap-margin;
 const flip=!(below>=Math.min(maxHeight,220))&&above>below;
 const height=Math.max(96,Math.min(maxHeight,flip?above:below));
 return flip
  ?{placement:'top',left,width,maxHeight:height,bottom:viewport.height-rect.top+gap}
  :{placement:'bottom',left,width,maxHeight:height,top:rect.bottom+gap};
}
