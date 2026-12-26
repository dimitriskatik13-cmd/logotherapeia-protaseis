import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULTS,loadSettings,saveSettings} from '../src/settings.js';

const memory=(start={})=>{const data={...start};return {data,getItem:k=>k in data?data[k]:null,setItem:(k,v)=>{data[k]=String(v);}};};

test('χωρίς αποθηκευμένες ρυθμίσεις ισχύουν οι αρχικές',()=>{
  assert.deepEqual(loadSettings(memory()),{model:true,labels:true,colors:true,motion:true});
});
test('ό,τι κλείνει ο θεραπευτής μένει κλειστό στο επόμενο άνοιγμα',()=>{
  const store=memory();saveSettings(store,{model:false,labels:true,colors:false,motion:true});
  assert.deepEqual(loadSettings(store),{model:false,labels:true,colors:false,motion:true});
});
test('χαλασμένα ή ξένα δεδομένα δεν αλλάζουν τις αρχικές ρυθμίσεις',()=>{
  for(const bad of ['{','null','[]','"x"','{"model":"όχι","labels":0,"άλλο":false}'])
    assert.deepEqual(loadSettings(memory({'synoida-protasi-settings':bad})),DEFAULTS,bad);
});
test('χωρίς διαθέσιμη αποθήκη η άσκηση συνεχίζει κανονικά',()=>{
  const blocked=()=>{throw new Error('SecurityError');};
  assert.deepEqual(loadSettings({getItem:blocked}),DEFAULTS);assert.deepEqual(loadSettings(null),DEFAULTS);
  assert.doesNotThrow(()=>{saveSettings({setItem:blocked},DEFAULTS);saveSettings(null,DEFAULTS);});
});
