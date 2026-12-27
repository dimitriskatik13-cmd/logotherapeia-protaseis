// Το δεύτερο πάτημα ενός διπλού δεν μετρά: ούτε ξανά στο ίδιο κουμπί, ούτε σε ό,τι φάνηκε από κάτω.
// Διπλό είναι μόνο στο ίδιο σημείο· ένα γρήγορο πάτημα αλλού περνά πάντα.
// Ο χρόνος μετρά από την ενέργεια και δεν ανανεώνεται, ώστε κανένα κουμπί να μη μένει κλειδωμένο.
export function tapGuard({root,ms=400,near=40,now=()=>performance.now()}){
  let until=-Infinity,last=null,spot=null;
  root.addEventListener('click',e=>{
    // detail 0: πάτημα από πληκτρολόγιο ή βοήθημα, δεν είναι ποτέ διπλό.
    if(e.detail===0){last=null;return;}
    if(spot&&now()<until&&Math.hypot(e.clientX-spot.x,e.clientY-spot.y)<near){e.preventDefault();e.stopImmediatePropagation();return;}
    last={x:e.clientX,y:e.clientY};
  },{capture:true});
  return ()=>{spot=last;until=now()+ms;};
}
// Όλη η στήλη μετρά ως πλαίσιο, και ο τίτλος της από πάνω: το δάχτυλο κρύβει το πού ακριβώς αφήνει.
const slotAt=(x,y)=>document.elementFromPoint(x,y)?.closest('.slot')?.querySelector('[data-slot]');
export function bindDrag({root,canDrag,cardFor,place,nudge=()=>{},feedback,cancelHold}){
  let drag=null,suppressUntil=0,frame=null,returning=null;
  const cleanup=()=>{if(frame!==null)cancelAnimationFrame(frame);frame=null;drag?.ghost?.remove();returning?.remove();returning=null;const old=drag;drag=null;
    if(old?.source.hasPointerCapture?.(old.id))old.source.releasePointerCapture(old.id);
    document.querySelectorAll('.drop.hovered').forEach(el=>el.classList.remove('hovered'));
  };
  // Η κάρτα γυρίζει ορατά στη θέση της αντί να εξαφανιστεί κάτω από το δάχτυλο.
  const flyBack=(ghost,source,done)=>{
    if(!ghost.animate||matchMedia('(prefers-reduced-motion: reduce)').matches){done();return;}
    const r=source.getBoundingClientRect();document.body.append(ghost);returning=ghost;
    ghost.animate([{},{left:r.left+r.width/2+'px',top:r.top+r.height/2+'px'}],{duration:240,easing:'ease-out',fill:'forwards'});
    setTimeout(()=>{if(returning!==ghost)return;returning=null;ghost.remove();done();},240);
  };
  root.addEventListener('pointerdown',e=>{
    // A fresh press is a new intentional interaction, not the trailing drag click.
    suppressUntil=0;
    if(drag&&e.isPrimary)cleanup();
    const source=e.target.closest('[data-card]');
    // Το σύρσιμο ξεκινά και όταν ακουμπά ήδη άλλο χέρι στην οθόνη· μόνο ένα σύρσιμο τη φορά.
    if(!source||source.disabled||e.button>0||drag?.moved||!canDrag())return;
    cleanup();cancelHold();drag={key:source.dataset.card,id:e.pointerId,source,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,ghost:null};
    source.setPointerCapture?.(e.pointerId);
  });
  root.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    drag.x=e.clientX;drag.y=e.clientY;
    if(!drag.moved && Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>8){
      drag.moved=true;const card=cardFor(drag.key);drag.ghost=document.createElement('img');drag.ghost.className='ghost';drag.ghost.src=card.image;drag.ghost.alt='';drag.ghost.draggable=false;document.body.append(drag.ghost);
    }
    if(!drag.moved)return;e.preventDefault();
    if(frame===null)frame=requestAnimationFrame(()=>{frame=null;if(!drag)return;
      drag.ghost.style.left=drag.x+'px';drag.ghost.style.top=drag.y+'px';
      const slot=slotAt(drag.x,drag.y);
      document.querySelectorAll('.drop.hovered').forEach(el=>el.classList.remove('hovered'));slot?.classList.add('hovered');
    });
  },{passive:false});
  root.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;const {key,moved,ghost,source}=drag;
    const target=slotAt(e.clientX,e.clientY);cleanup();
    if(moved){e.preventDefault();suppressUntil=performance.now()+400;
      if(!target){feedback('Άφησε την κάρτα μέσα σε ένα πλαίσιο.');flyBack(ghost,source,()=>{});}
      else if(place(key,target.dataset.slot)===false)flyBack(ghost,source,()=>nudge(key));}
  });
  // Μόνο το δάχτυλο που σέρνει τελειώνει το σύρσιμο, όχι ένα δεύτερο που σηκώνεται.
  for(const name of ['pointercancel','lostpointercapture'])root.addEventListener(name,e=>{if(drag?.id===e.pointerId)cleanup();});
  root.addEventListener('click',e=>{if(performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
  root.addEventListener('contextmenu',e=>{if(e.target.closest('button,img'))e.preventDefault();});
  window.addEventListener('blur',cleanup);return cleanup;
}
