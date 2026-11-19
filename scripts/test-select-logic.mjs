import test from 'node:test';
import assert from 'node:assert/strict';
import {
 filterItems,findSelected,firstEnabled,lastEnabled,stepEnabled,pageEnabled,
 initialActive,typeAheadIndex,groupSections,computePlacement
} from '../apps/console-web/src/components/selectLogic.ts';

const item=(value,label,extra={})=>({value,label,text:label,...extra});

test('filterItems matches case-insensitively and requires every token',()=>{
 const items=[item('a','Android 14 · API 34 · x86_64'),item('b','Android 13 · API 33 · arm64'),item('c','Pixel 8')];
 assert.equal(filterItems(items,'').length,3);
 assert.equal(filterItems(items,'   ').length,3);
 assert.deepEqual(filterItems(items,'android 14').map(i=>i.value),['a']);
 assert.deepEqual(filterItems(items,'ARM64 api').map(i=>i.value),['b']);
 assert.deepEqual(filterItems(items,'pixel android'),[]);
});

test('findSelected uses identity so 0, "" and "0" stay distinct',()=>{
 const items=[item(0,'zero'),item('','empty'),item('0','string zero')];
 assert.equal(findSelected(items,0),0);
 assert.equal(findSelected(items,''),1);
 assert.equal(findSelected(items,'0'),2);
 assert.equal(findSelected(items,undefined),-1);
 assert.equal(findSelected(items,null),-1);
});

test('step / first / last skip disabled items and never wrap',()=>{
 const items=[{disabled:true},{},{disabled:true},{},{disabled:true}];
 assert.equal(firstEnabled(items),1);
 assert.equal(lastEnabled(items),3);
 assert.equal(stepEnabled(items,-1,1),1);
 assert.equal(stepEnabled(items,1,1),3);
 assert.equal(stepEnabled(items,3,1),3);
 assert.equal(stepEnabled(items,3,-1),1);
 assert.equal(stepEnabled(items,1,-1),1);
 assert.equal(stepEnabled(items,-1,-1),3);
 assert.equal(firstEnabled([{disabled:true}]),-1);
 assert.equal(lastEnabled([]),-1);
 assert.equal(stepEnabled([],-1,1),-1);
});

test('pageEnabled jumps by page size and snaps to an enabled item',()=>{
 const items=Array.from({length:20},(_,i)=>({disabled:i===8||i===19}));
 assert.equal(pageEnabled(items,0,1,8),7);
 assert.equal(pageEnabled(items,0,1,5),5);
 assert.equal(pageEnabled(items,10,1,100),18);
 assert.equal(pageEnabled(items,10,-1,100),0);
 assert.equal(pageEnabled(items,-1,1,3),2);
 assert.equal(pageEnabled(items,-1,-1,3),17);
 assert.equal(pageEnabled([],0,1,8),-1);
});

test('initialActive prefers an enabled selected item',()=>{
 const items=[item('a','A',{disabled:true}),item('b','B'),item('c','C',{disabled:true})];
 assert.equal(initialActive(items,'b'),1);
 assert.equal(initialActive(items,'c'),1);
 assert.equal(initialActive(items,'zzz'),1);
 assert.equal(initialActive([item('a','A',{disabled:true})],'a'),-1);
});

test('typeAheadIndex cycles on repeated keys and prefix-matches on longer buffers',()=>{
 const items=[item(1,'Apple'),item(2,'Avocado'),item(3,'Banana'),item(4,'Blueberry',{disabled:true}),item(5,'Blackberry')];
 assert.equal(typeAheadIndex(items,-1,'a'),0);
 assert.equal(typeAheadIndex(items,0,'a'),1);
 assert.equal(typeAheadIndex(items,1,'a'),0);
 assert.equal(typeAheadIndex(items,0,'aa'),1);
 assert.equal(typeAheadIndex(items,-1,'b'),2);
 assert.equal(typeAheadIndex(items,2,'b'),4);
 assert.equal(typeAheadIndex(items,2,'bl'),4);
 assert.equal(typeAheadIndex(items,0,'av'),1);
 assert.equal(typeAheadIndex(items,0,'zz'),-1);
 assert.equal(typeAheadIndex(items,0,''),-1);
 assert.equal(typeAheadIndex([],0,'a'),-1);
});

test('groupSections keeps order and original indexes, merging only adjacent runs',()=>{
 const items=[{group:'A'},{group:'A'},{group:undefined},{group:'B'},{group:'A'}];
 const sections=groupSections(items);
 assert.deepEqual(sections.map(s=>[s.group,s.items.map(i=>i.index)]),[['A',[0,1]],[undefined,[2]],['B',[3]],['A',[4]]]);
 assert.deepEqual(groupSections([]),[]);
 assert.equal(groupSections([{group:''}])[0].group,undefined);
});

test('computePlacement opens below when there is room',()=>{
 const p=computePlacement({top:100,bottom:140,left:20,width:300},{width:1000,height:800});
 assert.deepEqual(p,{placement:'bottom',left:20,width:300,maxHeight:320,top:144});
});

test('computePlacement flips above when cramped below and shrinks to fit',()=>{
 const p=computePlacement({top:700,bottom:740,left:20,width:300},{width:1000,height:800});
 assert.deepEqual(p,{placement:'top',left:20,width:300,maxHeight:320,bottom:104});
 const small=computePlacement({top:200,bottom:240,left:20,width:300},{width:1000,height:300});
 assert.equal(small.placement,'top');
 assert.equal(small.maxHeight,188);
});

test('computePlacement keeps the popup inside the viewport horizontally',()=>{
 const narrow=computePlacement({top:0,bottom:40,left:5,width:400},{width:300,height:800});
 assert.equal(narrow.width,284);
 assert.equal(narrow.left,8);
 const right=computePlacement({top:0,bottom:40,left:900,width:200},{width:1000,height:800});
 assert.equal(right.left,792);
});
