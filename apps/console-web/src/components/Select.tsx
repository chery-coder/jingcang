import {Fragment,isValidElement,useCallback,useEffect,useId,useMemo,useRef,useState} from 'react';
import type {CSSProperties,KeyboardEvent,ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown,Search} from 'lucide-react';
import {computePlacement,filterItems,findSelected,firstEnabled,groupSections,initialActive,lastEnabled,pageEnabled,stepEnabled,typeAheadIndex} from './selectLogic';
import type {Placement,SelectValue} from './selectLogic';
import './select.css';

export type {SelectValue};

export type SelectOption<V extends SelectValue=SelectValue>={
 value:V;
 /** Row content. Also used for search / type-ahead when it is plain text. */
 label:ReactNode;
 /** Secondary muted line under the label (searchable too). */
 description?:ReactNode;
 /** Shown in the closed trigger instead of `label` (e.g. a shorter form). */
 triggerLabel?:ReactNode;
 /** Overrides the text used for search matching. */
 searchText?:string;
 disabled?:boolean;
 /** Consecutive options with the same group are rendered under one heading. */
 group?:string;
};

export type SelectProps<V extends SelectValue=SelectValue>={
 value:V|''|null|undefined;
 options:SelectOption<V>[];
 onChange:(value:V,option:SelectOption<V>)=>void;
 placeholder?:string;
 disabled?:boolean;
 /** Defaults to true when there are more than 10 options. */
 searchable?:boolean;
 searchPlaceholder?:string;
 emptyText?:string;
 id?:string;
 className?:string;
 ariaLabel?:string;
 ariaLabelledBy?:string;
 title?:string;
 style?:CSSProperties;
 size?:'md'|'sm';
};

type Item<V extends SelectValue>={value:V;label:string;text:string;disabled?:boolean;group?:string;opt:SelectOption<V>};

const PAGE_SIZE=8;

function nodeText(node:ReactNode):string{
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(nodeText).join('');
 if(isValidElement(node))return nodeText((node.props as {children?:ReactNode}).children);
 return '';
}

const isPrintable=(e:KeyboardEvent<HTMLElement>)=>e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey;

export function Select<V extends SelectValue=SelectValue>({
 value,options,onChange,placeholder='请选择',disabled=false,searchable,searchPlaceholder='搜索…',emptyText='无匹配选项',
 id,className,ariaLabel,ariaLabelledBy,title,size='md'
}:SelectProps<V>){
 const uid=useId();
 const listId=uid+'-list';
 const optionId=(index:number)=>uid+'-opt-'+index;

 const items=useMemo<Item<V>[]>(()=>options.map(opt=>{
  const label=nodeText(opt.label);
  return {
   value:opt.value,label,disabled:opt.disabled,group:opt.group,opt,
   text:opt.searchText??[label,nodeText(opt.description),String(opt.value)].join(' ')
  };
 }),[options]);
 const canSearch=searchable??items.length>10;

 const [open,setOpen]=useState(false);
 const [query,setQuery]=useState('');
 const [active,setActive]=useState(-1);
 const [pos,setPos]=useState<Placement|null>(null);
 const triggerRef=useRef<HTMLButtonElement>(null);
 const popupRef=useRef<HTMLDivElement>(null);
 const listRef=useRef<HTMLDivElement>(null);
 const searchRef=useRef<HTMLInputElement>(null);
 const typeAhead=useRef<{buffer:string;timer:number}>({buffer:'',timer:0});

 const visible=useMemo(()=>filterItems(items,query),[items,query]);
 const sections=useMemo(()=>groupSections(visible),[visible]);
 const selected=items[findSelected(items,value)] as Item<V>|undefined;

 const closeMenu=useCallback((refocus=false)=>{
  setOpen(false);
  setQuery('');
  window.clearTimeout(typeAhead.current.timer);
  typeAhead.current.buffer='';
  if(refocus)triggerRef.current?.focus({preventScroll:true});
 },[]);
 const reposition=useCallback(()=>{
  const el=triggerRef.current;
  if(!el)return;
  const rect=el.getBoundingClientRect();
  if(rect.bottom<0||rect.top>window.innerHeight){closeMenu();return;}
  setPos(computePlacement(rect,{width:window.innerWidth,height:window.innerHeight}));
 },[closeMenu]);
 const feedTypeAhead=(list:Item<V>[],from:number,ch:string)=>{
  const state=typeAhead.current;
  state.buffer+=ch;
  window.clearTimeout(state.timer);
  state.timer=window.setTimeout(()=>{state.buffer='';},700);
  return typeAheadIndex(list,from,state.buffer);
 };

 const openMenu=(seed='')=>{
  if(disabled||open||!triggerRef.current)return;
  const base=canSearch?filterItems(items,seed):items;
  let next=initialActive(base,value);
  if(!canSearch&&seed){const hit=feedTypeAhead(items,next,seed);if(hit>=0)next=hit;}
  setQuery(canSearch?seed:'');
  setActive(canSearch&&seed?firstEnabled(base):next);
  reposition();
  setOpen(true);
 };
 const choose=(index:number)=>{
  const item=visible[index];
  if(!item||item.disabled)return;
  onChange(item.value,item.opt);
  closeMenu(true);
 };

 const onKeyDown=(e:KeyboardEvent<HTMLElement>)=>{
  if(disabled||e.nativeEvent.isComposing)return;
  const key=e.key;
  if(!open){
   if(key==='ArrowDown'||key==='ArrowUp'||key==='Enter'||key===' '){e.preventDefault();openMenu();}
   else if(isPrintable(e)){e.preventDefault();openMenu(key);}
   return;
  }
  switch(key){
   case 'ArrowDown':e.preventDefault();setActive(a=>stepEnabled(visible,a,1));break;
   case 'ArrowUp':e.preventDefault();setActive(a=>stepEnabled(visible,a,-1));break;
   case 'PageDown':e.preventDefault();setActive(a=>pageEnabled(visible,a,1,PAGE_SIZE));break;
   case 'PageUp':e.preventDefault();setActive(a=>pageEnabled(visible,a,-1,PAGE_SIZE));break;
   case 'Home':if(!canSearch){e.preventDefault();setActive(firstEnabled(visible));}break;
   case 'End':if(!canSearch){e.preventDefault();setActive(lastEnabled(visible));}break;
   case 'Enter':e.preventDefault();choose(active);break;
   case ' ':if(!canSearch){e.preventDefault();choose(active);}break;
   case 'Escape':e.preventDefault();e.stopPropagation();closeMenu(true);break;
   case 'Tab':closeMenu(true);break;
   default:
    if(!canSearch&&isPrintable(e)){
     e.preventDefault();
     const hit=feedTypeAhead(visible,active,key);
     if(hit>=0)setActive(hit);
    }
  }
 };

 const onSearchChange=(text:string)=>{
  const next=filterItems(items,text);
  setQuery(text);
  setActive(text.trim()?firstEnabled(next):initialActive(next,value));
 };

 // Outside pointer closes; scrolling/resizing keeps the popup glued to the trigger.
 useEffect(()=>{
  if(!open)return;
  const onPointerDown=(e:PointerEvent)=>{
   const target=e.target as Node|null;
   if(target&&(popupRef.current?.contains(target)||triggerRef.current?.contains(target)))return;
   closeMenu();
  };
  const onReflow=(e:Event)=>{
   if(e.target instanceof Node&&popupRef.current?.contains(e.target))return;
   reposition();
  };
  document.addEventListener('pointerdown',onPointerDown,true);
  window.addEventListener('resize',onReflow);
  window.addEventListener('scroll',onReflow,true);
  return()=>{
   document.removeEventListener('pointerdown',onPointerDown,true);
   window.removeEventListener('resize',onReflow);
   window.removeEventListener('scroll',onReflow,true);
  };
 },[open,closeMenu,reposition]);

 useEffect(()=>{if(open&&canSearch)searchRef.current?.focus({preventScroll:true});},[open,canSearch]);
 useEffect(()=>{if(disabled&&open)closeMenu();},[disabled,open,closeMenu]);
 useEffect(()=>()=>window.clearTimeout(typeAhead.current.timer),[]);
 // Options can arrive asynchronously while the menu is open.
 useEffect(()=>{
  if(open&&(active<0||active>=visible.length||visible[active]?.disabled))setActive(firstEnabled(visible));
 },[open,visible,active]);
 useEffect(()=>{
  if(!open||active<0)return;
  const box=listRef.current;
  const el=document.getElementById(optionId(active));
  if(!box||!el)return;
  if(active===0)box.scrollTop=0;
  else if(el.offsetTop<box.scrollTop)box.scrollTop=el.offsetTop;
  else if(el.offsetTop+el.offsetHeight>box.scrollTop+box.clientHeight)box.scrollTop=el.offsetTop+el.offsetHeight-box.clientHeight;
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[open,active,visible]);

 const renderItem=(item:Item<V>,index:number)=>{
  const isSelected=Object.is(item.value,value);
  return <div
   key={index}
   id={optionId(index)}
   role="option"
   aria-selected={isSelected}
   aria-disabled={item.disabled||undefined}
   className="jc-select__option"
   data-active={index===active||undefined}
   data-selected={isSelected||undefined}
   data-disabled={item.disabled||undefined}
   onMouseMove={item.disabled||index===active?undefined:()=>setActive(index)}
   onClick={item.disabled?undefined:()=>choose(index)}
  >
   <span className="jc-select__option-body">
    <span className="jc-select__option-label">{item.opt.label}</span>
    {item.opt.description!=null&&<span className="jc-select__option-desc">{item.opt.description}</span>}
   </span>
   {isSelected&&<Check className="jc-select__check" size={15} aria-hidden="true"/>}
  </div>;
 };

 const popup=open&&pos?createPortal(
  <div
   ref={popupRef}
   className="jc-select__popup"
   data-placement={pos.placement}
   style={{left:pos.left,width:pos.width,top:pos.top,bottom:pos.bottom,maxHeight:pos.maxHeight}}
   // Keep focus where it is; only the search box may take it.
   onMouseDown={e=>{if(e.target!==searchRef.current)e.preventDefault();}}
  >
   {canSearch&&<div className="jc-select__search">
    <Search size={14} aria-hidden="true"/>
    <input
     ref={searchRef}
     type="text"
     className="jc-select__search-input"
     role="combobox"
     aria-expanded="true"
     aria-autocomplete="list"
     aria-controls={listId}
     aria-activedescendant={active>=0?optionId(active):undefined}
     aria-label={searchPlaceholder}
     placeholder={searchPlaceholder}
     autoComplete="off"
     spellCheck={false}
     value={query}
     onChange={e=>onSearchChange(e.target.value)}
     onKeyDown={onKeyDown}
    />
   </div>}
   <div ref={listRef} id={listId} role="listbox" aria-label={ariaLabel} className="jc-select__list">
    {visible.length===0
     ?<div className="jc-select__empty" role="presentation">{emptyText}</div>
     :sections.map((section,si)=>{
      const rows=section.items.map(({item,index})=>renderItem(item,index));
      return section.group
       ?<div key={'g'+si} role="group" aria-labelledby={uid+'-g'+si} className="jc-select__group">
         <div id={uid+'-g'+si} className="jc-select__group-label" role="presentation">{section.group}</div>
         {rows}
        </div>
       :<Fragment key={'o'+si}>{rows}</Fragment>;
     })}
   </div>
  </div>,
  document.body
 ):null;

 return <div className={'jc-select'+(className?' '+className:'')} data-size={size} data-open={open||undefined}>
  <button
   ref={triggerRef}
   type="button"
   id={id}
   className="jc-select__trigger"
   role="combobox"
   aria-haspopup="listbox"
   aria-expanded={open}
   aria-controls={open?listId:undefined}
   aria-activedescendant={open&&!canSearch&&active>=0?optionId(active):undefined}
   aria-label={ariaLabel}
   aria-labelledby={ariaLabelledBy}
   title={title??selected?.label}
   disabled={disabled}
   onClick={()=>{if(open)closeMenu();else openMenu();}}
   onKeyDown={onKeyDown}
  >
   <span className={'jc-select__value'+(selected?'':' is-placeholder')}>{selected?(selected.opt.triggerLabel??selected.opt.label):placeholder}</span>
   <ChevronDown className="jc-select__chevron" size={16} aria-hidden="true"/>
  </button>
  {popup}
 </div>;
}
