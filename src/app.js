import {SentenceEngine,Board,shuffle,sentenceText} from './engine.js?v=20261226-2';
import {Reward,HOLD_MS} from './reward.js?v=20260906-3';
import {GreekSpeech} from './speech.js?v=20261227-2';
import {ImageLoader} from './images.js?v=20260906-3';
import {bindDrag,tapGuard} from './gestures.js?v=20261227-2';
import {PicturePreview} from './picture-preview.js?v=20260928-1';
import {DEFAULTS,loadSettings,saveSettings} from './settings.js?v=20261227-1';

const $=id=>document.getElementById(id);
// Οι κάρτες δείχνουν τη μικρή έκδοση (320 px). Η μεγέθυνση κρατά το αρχικό αρχείο από το content.json.
const small=url=>url.replace('assets/pictures/','assets/pictures-320/');
const preloadCards=cards=>loader.preload(cards.map(c=>({image:small(c.image)})));
const roles={subject:{label:'ΠΟΙΟΣ',color:'#8DC63F'},verb:{label:'ΤΙ ΚΑΝΕΙ',color:'#00AEEF'},object:{label:'ΤΙ',color:'#F7941D'},place:{label:'ΠΟΥ',color:'#ED1C24'},reason:{label:'ΓΙΑΤΙ',color:'#58595B'},time:{label:'ΠΟΤΕ',color:'#8E5FB0'}};
const timeLabels={none:'Χωρίς',today:'Σήμερα',yesterday:'Χθες',tomorrow:'Αύριο',random:'Τυχαίο'};
const state={mode:5,timeSetting:'none',time:'none',row:null,playing:false,busy:false,order:[],upcoming:null};
const board=new Board(),loader=new ImageLoader();
let engine,request=0,layer=null,cleanupDrag=()=>{},previousFocus=null;
let drawerBackground=[];
let placed={slot:null,time:-Infinity};
const quiet=tapGuard({root:document});
// Με αργή σύνδεση τα κουμπιά δεν περιμένουν όλες τις εικόνες· όσες λείπουν μπαίνουν στις κάρτες μόλις έρθουν.
const WAIT_MS=2500;
const soon=images=>{let timer;return Promise.race([images,new Promise(done=>{timer=setTimeout(done,WAIT_MS,null);})]).finally(()=>clearTimeout(timer));};
const missing=results=>Boolean(results?.some(r=>r.status==='rejected'));
// Εικόνα που δεν ήρθε ούτε αργότερα: το μήνυμα βγαίνει μόνο αν φαίνεται ακόμη η ίδια πρόταση.
const reportLate=(images,ticket,message)=>images.then(results=>{if(missing(results)&&ticket===request&&state.playing&&!locked())feedback(message);});
const picturePreview=new PicturePreview({show:({src,text,status,retry,busy})=>{
  $('picture-large').src=src;$('picture-large').alt=text;
  $('picture-status').textContent=status;$('retry-picture').hidden=!retry;
  $('picture-large').setAttribute('aria-busy',String(busy));
  $('picture-dialog').classList.toggle('picture-feedback',Boolean(status));
}});
const qa=new URLSearchParams(location.search).has('qa');
function timing(name,start=0){if(qa)document.documentElement.dataset[name]=String(Math.round((performance.now()-start)*10)/10);}
function feedback(message){$('feedback').textContent=message;}
let resultFitFrame=null;
function fitResult(){
  const text=$('result');if(!state.playing||!text.clientWidth)return;
  text.classList.remove('wrap');text.style.fontSize='';
  const width=text.clientWidth,base=parseFloat(getComputedStyle(text).fontSize);
  if(text.scrollWidth>width&&matchMedia('(min-width:740px)').matches){
    // Δίπλα στα κουμπιά: ευανάγνωστο μέγεθος σε δύο γραμμές (τρεις σε όρθια οθόνη) αντί για μία πολύ μικρή.
    const room=matchMedia('(orientation:portrait)').matches?74:49;text.classList.add('wrap');
    for(let size=19;size>=14;size--){text.style.fontSize=size+'px';if(text.offsetHeight<=room)break;}
    return;
  }
  if(text.scrollWidth>width){
    let size=Math.max(14,Math.floor(base*(width-4)/text.scrollWidth*10)/10);
    text.style.fontSize=size+'px';
    // Leave a little room for per-glyph rounding in different browsers/fonts.
    for(let n=0;n<6&&text.scrollWidth>width&&size>14;n++){
      size=Math.max(14,size-.2);text.style.fontSize=size+'px';
    }
    if(text.scrollWidth>width)text.classList.add('wrap');
  }
}
function scheduleResultFit(){cancelAnimationFrame(resultFitFrame);resultFitFrame=requestAnimationFrame(fitResult);}
// Κύματα στο κουμπί που πατήθηκε, μόνο όσο ακούγεται η φωνή.
let voiceButton=null;
const speech=new GreekSpeech(window,{feedback,status:text=>$('voice-status').textContent=text,
  talking:on=>{document.querySelectorAll('.btn.talking').forEach(b=>b.classList.remove('talking'));if(on)voiceButton?.classList.add('talking');}});
const say=(button,text)=>{voiceButton=button;speech.speak(text);};
const reward=new Reward({ready:()=>state.playing&&!state.busy&&board.complete&&!document.hidden,
  onHold:()=>$('complete').classList.add('holding'),onCancelHold:()=>$('complete').classList.remove('holding'),
  onCelebrate:()=>{cleanupDrag();speech.stop();panel(false);$('play-screen').classList.add('is-celebrating');
    document.querySelectorAll('#play-screen button:not(#home)').forEach(b=>b.disabled=true);feedback('🌟 Μπράβο! Πάμε στην επόμενη πρόταση.');celebrate();},
  onReset:()=>{layer?.remove();layer=null;$('play-screen').classList.remove('is-celebrating');},
  onNext:()=>nextSentence()
});
const locked=()=>state.busy||reward.phase==='celebrating';

function image(card){const img=new Image();img.src=small(card.image);img.alt='';img.draggable=false;img.decoding='async';if(card.key==='time')img.className='time-image';return img;}
function label(card){const el=document.createElement('span');el.className='label';el.textContent=card.text;return el;}
function renderMenu(){
  document.querySelectorAll('[data-mode]').forEach(b=>{const active=+b.dataset.mode===state.mode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  document.querySelectorAll('[data-time]').forEach(b=>{const active=b.dataset.time===state.timeSetting;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
}
function render({focus=null}={}){
  if(!state.row){for(const id of ['restart','listen','listen-partial','settings','complete'])$(id).disabled=true;return;}
  const slots=document.createDocumentFragment(),tray=document.createDocumentFragment();
  for(const [i,c] of board.cards.entries()){
    const role=roles[c.key],wrap=document.createElement('div');wrap.className='slot';wrap.style.setProperty('--role',role.color);wrap.style.setProperty('--i',i);
    const title=document.createElement('div');title.className='role';const dot=document.createElement('span');dot.className='role-dot';dot.setAttribute('aria-hidden','true');title.append(dot,document.createTextNode(role.label));
    const filled=board.filled.has(c.key),drop=document.createElement('button');drop.className='drop'+(filled?' filled':'')+(board.selected?' ready':'')+(board.help===c.key?' help':'');drop.dataset.slot=c.key;
    drop.setAttribute('aria-label',filled?'Αφαίρεση: '+c.text:'Θέση '+role.label);drop.disabled=locked();
    if(filled)drop.append(image(c),label(c));else {const number=document.createElement('span');number.className='slot-number';number.textContent=i+1;number.setAttribute('aria-hidden','true');drop.append(number);}
    const other=document.createElement('button');other.className='alternate';other.dataset.alternate=c.key;other.textContent='🎲';other.setAttribute('aria-label','Άλλο: '+role.label);
    const available=c.key==='time'?state.timeSetting==='random':engine.alternatives(state.mode,state.row,c.key).length>0;
    other.disabled=locked();other.hidden=!available;other.title='Άλλο: άλλαξε μόνο αυτό το κομμάτι';
    wrap.append(title,drop,other);
    if(filled){const zoom=document.createElement('button');zoom.className='zoom';zoom.textContent='⌕';zoom.dataset.zoom=c.key;zoom.setAttribute('aria-label','Μεγέθυνση: '+c.text);zoom.disabled=locked();wrap.append(zoom);}
    slots.append(wrap);
  }
  for(const key of state.order){
    const c=board.cards.find(c=>c.key===key);if(!c)continue;
    const card=document.createElement('button');card.className='card'+(board.selected===key?' selected':'')+(board.filled.has(key)?' placed':'');card.dataset.card=key;card.style.setProperty('--role',roles[key].color);card.setAttribute('aria-label','Κάρτα: '+c.text);card.setAttribute('aria-pressed',String(board.selected===key));card.disabled=locked()||board.filled.has(key);card.append(image(c),label(c));tray.append(card);
  }
  $('slots').replaceChildren(slots);$('tray').replaceChildren(tray);
  for(const row of [$('slots'),$('tray')])row.style.setProperty('--count',board.cards.length);
  $('play-screen').dataset.count=board.cards.length;
  $('play-description').textContent=`${state.mode} κομμάτια${state.time==='none'?'':' · '+timeLabels[state.time]}`;
  $('play-screen').dataset.sentenceId=state.row.id;
  const showModel=$('show-model').checked;
  const built=board.cards.map(c=>board.filled.has(c.key)?c.text:'—').join(' ')+(board.complete?'.':'');
  $('result-label').textContent=showModel?'Πλήρης πρόταση':'Η πρότασή σου';$('result').textContent=showModel?sentenceText(board.cards):built;$('built').textContent=built;$('built').hidden=!showModel;
  scheduleResultFit();
  $('complete').disabled=locked()||!board.complete;
  for(const id of ['restart','listen','listen-partial','settings'])$(id).disabled=locked();
  $('listen-partial').disabled=locked()||board.filled.size===0;
  if(focus)document.querySelector(focus)?.focus({preventScroll:true});
}
function reserveNext(){
  if(!engine)return;
  const row=engine.next(state.mode,state.row?.id),time=engine.chooseTime(state.timeSetting);
  const cards=engine.cards(row,state.mode,time);
  state.upcoming={row,time,cards,mode:state.mode,setting:state.timeSetting,promise:preloadCards(cards)};
}
async function nextSentence(){
  const started=performance.now();
  reward.cancel();cleanupDrag();speech.stop();closePicture();
  const ticket=++request;state.busy=true;board.selected=null;
  if(!state.upcoming||state.upcoming.mode!==state.mode||state.upcoming.setting!==state.timeSetting||state.upcoming.row.id===state.row?.id)reserveNext();
  const next=state.upcoming;state.upcoming=null;
  render();feedback('');
  const results=await soon(next.promise),failed='Μια εικόνα δεν φορτώθηκε. Έλεγξε τη σύνδεση ή πάτησε «Νέα πρόταση».';
  if(ticket!==request||!state.playing)return;
  state.row=next.row;state.time=next.time;state.busy=false;board.reset(next.cards);state.order=shuffle(next.cards.map(c=>c.key));render();
  timing('transitionMs',started);
  feedback(missing(results)?failed:'');if(!results)reportLate(next.promise,ticket,failed);
  // Η επόμενη πρόταση ετοιμάζεται αφού έρθουν οι εικόνες αυτής που φαίνεται.
  next.promise.then(()=>{if(state.playing&&!state.upcoming)reserveNext();});
}
async function alternate(key){
  if(locked())return;reward.cancelHold();cleanupDrag();speech.stop();closePicture();quiet();
  let row=state.row,time=state.time;
  if(key==='time'){
    if(state.timeSetting!=='random')return;time=engine.chooseTime('random',time);
  }else{
    row=engine.chooseAlternative(state.mode,row,key);
    if(!row){feedback('Δεν υπάρχει άλλη επιλογή με τα ίδια υπόλοιπα στοιχεία.');return;}
  }
  const cards=engine.cards(row,state.mode,time),ticket=++request;state.busy=true;render();
  const images=preloadCards(cards),results=await soon(images),failed='Μια εικόνα δεν φορτώθηκε. Έλεγξε τη σύνδεση.';if(ticket!==request||!state.playing)return;
  state.busy=false;state.row=row;state.time=time;board.update(cards);render({focus:`[data-alternate="${key}"]`});
  feedback(missing(results)?failed:'Άλλαξε το '+roles[key].label+'.');if(!results)reportLate(images,ticket,failed);
}
// Καινούργιο στοιχείο κύλισης σε κάθε οθόνη: ξεκινά πάντα από την κορυφή, χωρίς κατάλοιπο της προηγούμενης κύλισης.
function freshScreen(){
  const old=document.querySelector('.screen'),screen=old.cloneNode(false);
  screen.append(...old.childNodes);old.replaceWith(screen);quiet();
}
function showHome(){
  request++;reward.cancel();cleanupDrag();speech.stop();closePicture();state.busy=false;state.playing=false;panel(false);
  $('play-screen').hidden=true;$('home-screen').hidden=false;document.body.classList.remove('play');renderMenu();freshScreen();$('start').focus({preventScroll:true});
}
function showPlay(){if(!engine)return;state.playing=true;$('home-screen').hidden=true;$('play-screen').hidden=false;document.body.classList.add('play');freshScreen();nextSentence();}
function place(key,target){
  if(locked())return;reward.cancelHold();
  if(!board.place(key,target)){
    document.querySelectorAll('.drop').forEach(el=>el.classList.toggle('help',el.dataset.slot===board.help));
    feedback(board.help===key?'Βάλε την κάρτα στο πλαίσιο που φωτίζεται.':'Δοκίμασε στο σωστό πλαίσιο.');return false;
  }
  placed={slot:target,time:performance.now()};
  render({focus:board.complete?'#complete':`[data-slot="${target}"]`});
  feedback(board.complete?'Μπράβο! Κράτησε το «Σωστό!» για 1 δευτερόλεπτο.':'Ωραία, συνέχισε.');
  return true;
}
// Λάθος θέση: η κάρτα κουνιέται απαλά, εκεί που κοιτά το παιδί.
function nudge(key){
  const card=document.querySelector(`.card[data-card="${key}"]`);if(!card)return;
  card.classList.remove('nudge');void card.offsetWidth;card.classList.add('nudge');
}
function panel(open){
  reward.cancelHold();
  const wasOpen=!$('settings-panel').hidden;if(open!==wasOpen)quiet();
  if(open&&!wasOpen){
    cleanupDrag();
    drawerBackground=[$('home-screen'),$('play-screen'),document.querySelector('header'),document.querySelector('footer')].filter(Boolean).map(el=>({el,inert:el.inert,aria:el.getAttribute('aria-hidden')}));
    $('settings-panel').hidden=false;$('settings-backdrop').hidden=false;
    $('show-model').focus();
    for(const item of drawerBackground){item.el.inert=true;item.el.setAttribute('aria-hidden','true');}
  }else if(!open&&wasOpen){
    for(const {el,inert,aria} of drawerBackground){el.inert=inert;if(aria===null)el.removeAttribute('aria-hidden');else el.setAttribute('aria-hidden',aria);}
    drawerBackground=[];$('settings-panel').hidden=true;$('settings-backdrop').hidden=true;
    if(state.playing&&!$('settings').disabled)$('settings').focus({preventScroll:true});
  }
  document.body.classList.toggle('drawer-open',open);$('settings').setAttribute('aria-expanded',String(open));
}
function drawerFocusables(){return [...$('settings-panel').querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length);}
// The focus trap also protects browsers without native inert support.
document.addEventListener('focusin',e=>{
  if(!$('settings-panel').hidden&&!$('settings-panel').contains(e.target))$('show-model').focus();
});
document.addEventListener('keydown',e=>{
  if($('settings-panel').hidden)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();panel(false);return;}
  if(e.key!=='Tab')return;
  const items=drawerFocusables(),first=items[0],last=items[items.length-1];
  if(!items.length)return;
  if(e.shiftKey&&(document.activeElement===first||!$('settings-panel').contains(document.activeElement))){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&(document.activeElement===last||!$('settings-panel').contains(document.activeElement))){e.preventDefault();first.focus();}
},true);
document.addEventListener('click',e=>{
  if(!$('settings-panel').hidden&&!$('settings-panel').contains(e.target)&&e.target!==$('settings-backdrop')){e.preventDefault();e.stopImmediatePropagation();}
},true);
function openPicture(key){
  const c=board.cards.find(c=>c.key===key);if(!c)return;reward.cancelHold();cleanupDrag();speech.stop();quiet();previousFocus=document.activeElement;
  $('picture-title').textContent=c.text;
  picturePreview.open({large:c.image,small:small(c.image),text:c.text});
  if($('picture-dialog').showModal)$('picture-dialog').showModal();else $('picture-dialog').setAttribute('open','');
}
function closePicture(){
  picturePreview.close();const dialog=$('picture-dialog');if(!dialog.open)return;quiet();
  if(dialog.close)dialog.close();else dialog.removeAttribute('open');
  previousFocus?.isConnected&&previousFocus.focus({preventScroll:true});
}
// Η επιβράβευση μπαίνει στον χώρο που άδειασε από τις κάρτες, ώστε η πρόταση να μένει ολόκληρη ορατή.
function celebrate(){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,colors=['#8DC63F','#00AEEF','#F7941D','#ED1C24'];
  const tray=$('tray').getBoundingClientRect(),clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  layer=document.createElement('div');layer.className='success-celebration'+(reduced?' reduced':'');layer.setAttribute('aria-hidden','true');
  layer.style.setProperty('--y',Math.round(clamp(tray.top+tray.height/2,90,innerHeight-90))+'px');
  layer.innerHTML='<div class="success-emblem"><span class="success-check"><svg viewBox="0 0 24 24"><path d="m5.5 12.5 4.3 4.3L18.5 8"/></svg></span><strong></strong></div>';
  [...'Μπράβο!'].forEach((letter,i)=>{const el=document.createElement('span');el.textContent=letter;el.style.color=colors[i%4];el.style.setProperty('--i',i);layer.querySelector('strong').append(el);});
  document.body.append(layer);
  // Κομφετί από τις δύο κάτω γωνίες, μόνο στα πλάγια της λέξης και κάτω από την πρόταση.
  const side=Math.max(24,(tray.width-layer.querySelector('.success-emblem').offsetWidth)/2-50),rise=clamp(tray.height,150,300);
  if(!reduced)for(let i=0;i<40;i++){
    const right=i%2,step=(i*7)%20,piece=document.createElement('i'),bit=document.createElement('b');
    piece.style.left=(right?tray.right-24:tray.left+24)+'px';piece.style.top=clamp(tray.bottom-8,120,innerHeight-16)+'px';
    piece.style.setProperty('--dx',(right?-1:1)*Math.round(step/19*side)+'px');
    bit.className=i%3===0?'round':i%5===0?'big':'';bit.style.background=colors[((i>>1)+(i>>3))%4];
    bit.style.setProperty('--up',-Math.round(rise*(.45+((i*11)%20)*.03))+'px');bit.style.setProperty('--turn',(right?-1:1)*(200+i*17)+'deg');
    piece.style.setProperty('--delay',120+(i%8)*28+'ms');piece.append(bit);layer.prepend(piece);
  }
}

cleanupDrag=bindDrag({root:document,canDrag:()=>state.playing&&!locked(),cardFor:key=>{const c=board.cards.find(c=>c.key===key);return c&&{...c,image:small(c.image)};},place,nudge,feedback,cancelHold:()=>reward.cancelHold()});
document.addEventListener('click',event=>{
  const b=event.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.mode){state.mode=+b.dataset.mode;state.upcoming=null;renderMenu();return;}
  if(b.dataset.time){state.timeSetting=b.dataset.time;state.upcoming=null;renderMenu();return;}
  if(locked()&&b.id!=='home')return;
  // quiet(): το δεύτερο πάτημα ενός διπλού δεν ξεδιαλέγει την κάρτα και δεν μετρά δεύτερο λάθος.
  if(b.dataset.card){reward.cancelHold();board.select(b.dataset.card);quiet();render({focus:`[data-card="${b.dataset.card}"]`});feedback(board.selected?'Πάτησε τώρα το σωστό πλαίσιο.':'');}
  if(b.dataset.slot){
    const slot=b.dataset.slot,key=board.selected;reward.cancelHold();
    if(key){if(place(key,slot)===false){nudge(key);quiet();}}
    // Το δεύτερο πάτημα ενός διπλού δεν βγάζει την κάρτα που μόλις μπήκε.
    else if(board.filled.has(slot)&&!(slot===placed.slot&&performance.now()-placed.time<500)){board.remove(slot);render({focus:`[data-card="${slot}"]`});feedback('Η κάρτα επέστρεψε.');}
  }
  if(b.dataset.alternate)alternate(b.dataset.alternate);
  if(b.dataset.zoom)openPicture(b.dataset.zoom);
});
$('start').onclick=showPlay;$('home').onclick=showHome;$('restart').onclick=()=>{quiet();const b=$('restart');b.classList.remove('spin');void b.offsetWidth;b.classList.add('spin');nextSentence();};
$('listen').onclick=()=>say($('listen'),sentenceText(board.cards));$('listen-partial').onclick=()=>say($('listen-partial'),board.partial);
$('settings').onclick=()=>panel($('settings-panel').hidden);const closeDrawer=()=>{panel(false);$('settings').focus();};$('close-settings').onclick=closeDrawer;$('close-settings-x').onclick=closeDrawer;$('settings-backdrop').onclick=closeDrawer;$('test-voice').onclick=()=>say(null,'Το αγόρι τρώει το μήλο στο σπίτι.');
const storage=(()=>{try{return window.localStorage;}catch{return null;}})();
const switches={model:$('show-model'),labels:$('show-labels'),colors:$('show-colors'),motion:$('show-motion')};
function applySettings(){
  document.body.classList.toggle('hide-labels',!switches.labels.checked);
  document.body.classList.toggle('plain-cards',!switches.colors.checked);
  document.body.classList.toggle('still',!switches.motion.checked);
  $('reset-settings').disabled=Object.entries(switches).every(([key,el])=>el.checked===DEFAULTS[key]);
}
function showSettings(values){for(const [key,on] of Object.entries(values))switches[key].checked=on;applySettings();}
function changeSettings(){
  saveSettings(storage,Object.fromEntries(Object.entries(switches).map(([key,el])=>[key,el.checked])));applySettings();
  reward.cancelHold();if(state.playing)render();
}
showSettings(loadSettings(storage));
for(const input of Object.values(switches))input.onchange=changeSettings;
$('reset-settings').onclick=()=>{showSettings(DEFAULTS);changeSettings();$('show-model').focus();};
$('close-picture').onclick=closePicture;
$('retry-picture').onclick=()=>{picturePreview.retry();$('close-picture').focus({preventScroll:true});};
$('picture-dialog').addEventListener('close',()=>{if(!$('picture-dialog').open)picturePreview.close();});
$('picture-dialog').addEventListener('click',e=>{if(e.target===$('picture-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closePicture();}});
// Το κουμπί μικραίνει στο πάτημα: μικρό περιθώριο, για να μη χάνεται το κράτημα στην άκρη του.
const HOLD_SLACK=12;
const correct=$('complete');correct.style.setProperty('--hold-duration',HOLD_MS+'ms');
correct.addEventListener('pointerdown',e=>{if(e.button>0||reward.input)return;try{correct.setPointerCapture(e.pointerId);}catch{/* παλιός browser */}reward.start({kind:'pointer',id:e.pointerId});});
const endPointer=e=>{if(reward.input?.kind==='pointer'&&reward.input.id===e.pointerId)reward.cancelHold();};
for(const name of ['pointerup','pointercancel','pointerleave','lostpointercapture'])correct.addEventListener(name,endPointer);
document.addEventListener('pointerup',endPointer);document.addEventListener('pointercancel',endPointer);
document.addEventListener('pointermove',e=>{if(reward.input?.kind!=='pointer'||reward.input.id!==e.pointerId)return;const r=correct.getBoundingClientRect();if(e.clientX<r.left-HOLD_SLACK||e.clientX>r.right+HOLD_SLACK||e.clientY<r.top-HOLD_SLACK||e.clientY>r.bottom+HOLD_SLACK)reward.cancelHold();});
correct.addEventListener('keydown',e=>{if(!['Enter',' '].includes(e.key))return;e.preventDefault();if(!e.repeat)reward.start({kind:'keyboard',key:e.key});});
correct.addEventListener('keyup',e=>{if(!['Enter',' '].includes(e.key))return;e.preventDefault();if(reward.input?.key===e.key)reward.cancelHold();});
// Το Safari αφαιρεί την εστίαση με το πάτημα του ποντικιού· το blur ακυρώνει μόνο κράτημα με πλήκτρο.
correct.addEventListener('blur',()=>{if(reward.input?.kind==='keyboard')reward.cancelHold();});correct.addEventListener('click',e=>e.preventDefault());
window.addEventListener('blur',()=>{reward.cancelHold();cleanupDrag();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){const celebrating=reward.phase==='celebrating';reward.cancel();speech.stop();cleanupDrag();if(celebrating&&state.playing){render();feedback('Η πρόταση είναι έτοιμη. Κράτησε το «Σωστό!» για να συνεχίσεις.');}}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){reward.cancelHold();cleanupDrag();board.selected=null;closePicture();panel(false);if(state.playing&&!locked())render();}});
$('slots').addEventListener('error',imageFailure,true);$('tray').addEventListener('error',imageFailure,true);
function imageFailure(e){if(e.target instanceof HTMLImageElement){e.target.alt='Η εικόνα δεν φορτώθηκε';feedback('Μια εικόνα δεν φορτώθηκε. Έλεγξε τη σύνδεση ή πάτησε «Νέα πρόταση».');}}
// Το Safari δείχνει το πάτημα (:active) μόνο όταν υπάρχει ακροατής αφής.
document.addEventListener('touchstart',()=>{},{passive:true});
renderMenu();
window.addEventListener('resize',()=>{scheduleResultFit();});
document.fonts?.ready.then(scheduleResultFit);
// Δύο δάχτυλα μεγέθυναν ολόκληρη τη σελίδα στο iPad. Βλ. και touch-action στο styles/app.css.
document.addEventListener('gesturestart',e=>e.preventDefault());
document.addEventListener('dragstart',e=>e.preventDefault());
try{
  const response=await fetch('data/content.json?v=20260906-3');if(!response.ok)throw new Error('Content unavailable');
  engine=new SentenceEngine(await response.json());reserveNext();$('start').disabled=false;window.synoidaStartup.ready();timing('readyMs');
}catch(error){console.error(error);window.synoidaStartup.fail('Δεν φορτώθηκαν οι προτάσεις. Έλεγξε τη σύνδεση και ανανέωσε τη σελίδα.');}
