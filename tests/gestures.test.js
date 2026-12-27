import test from 'node:test';
import assert from 'node:assert/strict';
import {bindDrag,tapGuard} from '../src/gestures.js';

// Μικρό ψεύτικο περιβάλλον: μόνο ό,τι χρειάζεται το σύρσιμο.
function setup(){
  const handlers={},placed=[];
  const root={addEventListener:(name,fn)=>{(handlers[name]||=[]).push(fn);}};
  // Κάτω από το δάχτυλο βρίσκεται ο τίτλος της στήλης· το πλαίσιο είναι μέσα στην ίδια στήλη.
  const slot={closest:name=>name==='.slot'?{querySelector:()=>({dataset:{slot:'subject'},classList:{add(){}}})}:null};
  globalThis.window={addEventListener(){}};
  globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
  globalThis.document={querySelectorAll:()=>[],elementFromPoint:()=>slot,body:{append(){}},createElement:()=>({style:{},remove(){}})};
  bindDrag({root,canDrag:()=>true,cardFor:key=>({key,image:'x'}),place:(key,target)=>{placed.push([key,target]);return true;},feedback(){},cancelHold(){}});
  const card=key=>{const el={dataset:{card:key},disabled:false};el.closest=()=>el;return el;};
  const empty={closest:()=>null};
  const fire=(name,pointerId,isPrimary,x=0,target=empty)=>handlers[name].forEach(fn=>fn({pointerId,isPrimary,button:0,clientX:x,clientY:0,target,preventDefault(){},stopImmediatePropagation(){}}));
  return {fire,card,placed};
}

test('κάρτα που αφήνεται στον τίτλο πάνω από το πλαίσιο μπαίνει στο πλαίσιο',()=>{
  const {fire,card,placed}=setup();
  fire('pointerdown',1,true,0,card('subject'));fire('pointermove',1,true,50);fire('pointerup',1,true,50);
  assert.deepEqual(placed,[['subject','subject']]);
});
test('το σύρσιμο δουλεύει ενώ ακουμπά ήδη άλλο χέρι στην οθόνη',()=>{
  const {fire,card,placed}=setup();
  fire('pointerdown',1,true);
  fire('pointerdown',2,false,0,card('subject'));fire('pointermove',2,false,50);fire('pointerup',2,false,50);
  assert.deepEqual(placed,[['subject','subject']]);
});
test('δεύτερο δάχτυλο που σηκώνεται ή ακυρώνεται δεν κόβει το σύρσιμο',()=>{
  for(const end of ['lostpointercapture','pointercancel']){
    const {fire,card,placed}=setup();
    fire('pointerdown',1,true,0,card('subject'));fire('pointermove',1,true,50);
    fire('pointerdown',2,false);fire(end,2,false);
    fire('pointerup',1,true,60);
    assert.deepEqual(placed,[['subject','subject']],end);
  }
});
test('δεύτερο δάχτυλο σε άλλη κάρτα δεν παίρνει το σύρσιμο που ήδη κινείται',()=>{
  const {fire,card,placed}=setup();
  fire('pointerdown',1,true,0,card('subject'));fire('pointermove',1,true,50);
  fire('pointerdown',2,false,0,card('verb'));fire('pointerup',1,true,60);
  assert.deepEqual(placed,[['subject','subject']]);
});
test('ακύρωση του ίδιου δαχτύλου σταματά το σύρσιμο χωρίς τοποθέτηση',()=>{
  const {fire,card,placed}=setup();
  fire('pointerdown',1,true,0,card('subject'));fire('pointermove',1,true,50);
  fire('pointercancel',1,true);fire('pointerup',1,true,60);
  assert.deepEqual(placed,[]);
});
function guard(){
  let click,time=0;const quiet=tapGuard({root:{addEventListener:(_,fn)=>{click=fn;}},now:()=>time});
  return {quiet,tap(at,x=100,detail=1){time=at;let stopped=false;click({detail,clientX:x,clientY:100,preventDefault(){},stopImmediatePropagation(){stopped=true;}});return !stopped;}};
}
test('το δεύτερο πάτημα ενός διπλού δεν μετρά και δεν κλειδώνει το κουμπί',()=>{
  const {quiet,tap}=guard();
  assert.equal(tap(0),true);
  quiet();
  assert.deepEqual([110,220,330,399].map(at=>tap(at,110)),[false,false,false,false]);
  // Τα αγνοημένα πατήματα δεν παρατείνουν την αναμονή.
  assert.equal(tap(401),true);
  quiet();assert.equal(tap(450,100,0),true,'πληκτρολόγιο');
});
test('γρήγορο πάτημα σε άλλο κουμπί δεν χάνεται ποτέ',()=>{
  for(const gap of [90,150,250,350]){
    const {quiet,tap}=guard();
    tap(0);quiet();assert.equal(tap(gap,160),true,String(gap));
  }
});
