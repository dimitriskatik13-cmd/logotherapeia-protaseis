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
    const source=e.target.closest('[data-card]');
    if(!source||source.disabled||e.button>0||!e.isPrimary||!canDrag())return;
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
      const slot=document.elementFromPoint(drag.x,drag.y)?.closest('[data-slot]');
      document.querySelectorAll('.drop.hovered').forEach(el=>el.classList.remove('hovered'));slot?.classList.add('hovered');
    });
  },{passive:false});
  root.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;const {key,moved,ghost,source}=drag;
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot]');cleanup();
    if(moved){e.preventDefault();suppressUntil=performance.now()+400;
      if(!target){feedback('Άφησε την κάρτα μέσα σε ένα πλαίσιο.');flyBack(ghost,source,()=>{});}
      else if(place(key,target.dataset.slot)===false)flyBack(ghost,source,()=>nudge(key));}
  });
  root.addEventListener('pointercancel',cleanup);
  root.addEventListener('lostpointercapture',()=>{if(drag)cleanup();});
  root.addEventListener('click',e=>{if(performance.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
  root.addEventListener('contextmenu',e=>{if(e.target.closest('[data-card]'))e.preventDefault();});
  window.addEventListener('blur',cleanup);return cleanup;
}
