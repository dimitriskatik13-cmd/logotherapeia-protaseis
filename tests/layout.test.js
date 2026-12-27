import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const css=read('styles/app.css'),html=read('index.html'),app=read('src/app.js');

// Στο Chrome του iPad η σελίδα που κυλούσε η ίδια έμενε κατεβασμένη και κάθε πάτημα έπεφτε χαμηλότερα.
test('η σελίδα δεν κυλά ποτέ η ίδια',()=>{
  assert.match(css,/html\{height:100%;overflow:hidden/);
  assert.match(css,/body\{margin:0;position:fixed;inset:0;overflow:hidden/);
  assert.doesNotMatch(css,/body[^{}]*\{[^}]*min-height:100d?vh/);
  assert.doesNotMatch(app,/window\.scrollTo/);
});
test('κυλά μόνο η .screen, που περιέχει όλη τη σελίδα και γίνεται καινούργια σε κάθε οθόνη',()=>{
  assert.match(css,/\.screen\{[^}]*overflow-y:auto/);
  const inside=html.slice(html.indexOf('<div class="screen">'),html.indexOf('<dialog'));
  for(const part of ['<header','<main','<footer'])assert.ok(inside.includes(part),part);
  for(const name of ['showHome','showPlay']){
    const body=app.slice(app.indexOf('function '+name+'('));
    assert.match(body.slice(0,body.indexOf('\nfunction ',1)),/freshScreen\(\)/,name);
  }
});
test('δύο δάχτυλα δεν μεγεθύνουν τη σελίδα, η κάθετη κύλιση μένει',()=>{
  // Το Safari ξεχνά το touch-action του body μέσα σε κάθε περιοχή που κυλά.
  assert.match(css,/body,\.screen,\.drawer-body,dialog\{touch-action:pan-y\}/);
  assert.match(app,/addEventListener\('gesturestart',e=>e\.preventDefault\(\)\)/);
});
test('το παρατεταμένο πάτημα δεν επιλέγει κείμενο και δεν σηκώνει εικόνες',()=>{
  assert.match(css,/body\{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none\}/);
  assert.match(css,/img\{-webkit-user-drag:none\}/);
});
test('το διπλό πάτημα μετρά μία φορά σε «Νέα πρόταση», «Άλλο», κάρτα και λάθος πλαίσιο',()=>{
  assert.match(app,/\$\('restart'\)\.onclick=\(\)=>\{quiet\(\);/);
  assert.match(app,/async function alternate\(key\)\{\n[^\n]*quiet\(\);\n/);
  assert.match(app,/board\.select\(b\.dataset\.card\);quiet\(\);/);
  assert.match(app,/===false\)\{nudge\(key\);quiet\(\);\}/);
});
test('εικόνες που αργούν δεν κρατούν κλειστά τα κουμπιά',()=>{
  assert.match(app,/WAIT_MS=2500/);
  assert.doesNotMatch(app,/await (next\.promise|preloadCards)/);
});
