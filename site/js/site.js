(function(){
'use strict';
document.documentElement.classList.add('js');
var $=function(s,c){return(c||document).querySelector(s)},$$=function(s,c){return[].slice.call((c||document).querySelectorAll(s))};
var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
// nav
var nav=$('#nav'),burger=$('#burger'),menu=$('#menu');
function onScroll(){nav.classList.toggle('solid',scrollY>40)}
addEventListener('scroll',onScroll,{passive:true});onScroll();
burger.addEventListener('click',function(){var o=menu.classList.toggle('open');burger.setAttribute('aria-expanded',o)});
$$('#menu a').forEach(function(a){a.addEventListener('click',function(){menu.classList.remove('open');burger.setAttribute('aria-expanded',false)})});
// reveal
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{threshold:.12,rootMargin:'0px 0px -6% 0px'});
$$('.reveal').forEach(function(el,i){el.style.transitionDelay=(i%4)*70+'ms';io.observe(el)});
var lad=$('.ladder');if(lad){new IntersectionObserver(function(es,o){if(es[0].isIntersecting){lad.classList.add('in');o.disconnect()}},{threshold:.3}).observe(lad)}
// tilt on photos (pointer devices only)
if(!reduce&&matchMedia('(hover:hover)').matches){$$('.tilt').forEach(function(el){el.addEventListener('pointermove',function(e){var r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;el.style.transform='perspective(900px) rotateY('+x*6+'deg) rotateX('+-y*6+'deg)'});el.addEventListener('pointerleave',function(){el.style.transform=''})})}
// hero video slot: only used when data-video is set
var hv=$('#heroVideo');if(hv&&hv.dataset.video&&!reduce){hv.src=hv.dataset.video;hv.addEventListener('canplay',function(){hv.classList.add('on');hv.play().catch(function(){})},{once:true})}
// dealer idles: three clips, 0.8s crossfade on two stacked videos; always muted
(function(){
  var box=$('.dealer-video');if(!box)return;
  var vids=$$('video',box);
  var clips=(box.getAttribute('data-clips')||'').split(',').map(function(s){return s.trim()}).filter(Boolean);
  if(vids.length<2||!clips.length)return;
  var i=0,front=0,fading=false,onscreen=false,FADE=800;
  function el(k){return vids[k]}
  function keepMuted(){vids.forEach(function(v){v.muted=true})}
  function setSrc(v,idx){
    var s=clips[idx%clips.length];
    if(v.getAttribute('data-clip')!==s){v.setAttribute('data-clip',s);v.src=s}
  }
  function playFront(){if(!onscreen||reduce)return;keepMuted();el(front).play().catch(function(){})}
  function stopAll(){vids.forEach(function(v){v.pause()})}
  function crossfade(){
    if(fading||!onscreen)return;
    fading=true;
    var out=front, inn=1-front, ni=(i+1)%clips.length;
    setSrc(el(inn),ni);
    try{el(inn).currentTime=0}catch(e){}
    keepMuted();
    var started=false;
    var start=function(){
      if(started)return;started=true;
      el(inn).muted=true;
      el(inn).play().catch(function(){});
      el(inn).classList.add('is-on');
      el(out).classList.remove('is-on');
      setTimeout(function(){
        el(out).pause();
        front=inn;i=ni;fading=false;
        setSrc(el(1-front),(i+1)%clips.length);
      },FADE);
    };
    if(el(inn).readyState>=2)start();
    else{el(inn).addEventListener('canplay',start,{once:true});setTimeout(start,1200)}
  }
  function onTime(v){
    if(v!==el(front)||fading||!v.duration||!isFinite(v.duration))return;
    if(v.currentTime>=v.duration-FADE/1000-0.05)crossfade();
  }
  setSrc(el(0),0);setSrc(el(1),1);keepMuted();
  vids.forEach(function(v){
    v.addEventListener('timeupdate',function(){onTime(v)});
    v.addEventListener('ended',function(){if(v===el(front)&&!fading)crossfade()});
  });
  if(!reduce)new IntersectionObserver(function(es){es.forEach(function(e){onscreen=e.isIntersecting;onscreen?playFront():stopAll()})},{threshold:.2}).observe(box);
})();


// hero slider
(function(){
  var root=$('#top'),wrap=$('#slides');if(!root||!wrap)return;
  var S=$$('.slide',wrap),dots=$('#dots'),pb=$('#pause'),bar=$('#prog'),n=S.length,i=0,DUR=7000,t0=0,acc=0,raf=0,hold=false,user=reduce;
  S.forEach(function(s,k){var b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-label','Slide '+(k+1)+' of '+n);b.addEventListener('click',function(){go(k,true)});dots.appendChild(b)});
  var D=$$('button',dots);
  function go(k,fromUser){i=(k+n)%n;S.forEach(function(s,j){var on=j===i;s.classList.toggle('is-on',on);s.setAttribute('aria-hidden',!on);if(on)s.removeAttribute('inert');else s.setAttribute('inert','')});D.forEach(function(b,j){b.setAttribute('aria-selected',j===i);b.tabIndex=j===i?0:-1});acc=0;t0=performance.now();if(bar)bar.style.width='0'}
  function paused(){return user||hold||document.hidden}
  function tick(now){if(!paused()){acc+=now-t0;if(bar)bar.style.width=Math.min(100,acc/DUR*100)+'%';if(acc>=DUR)go(i+1)}t0=now;raf=requestAnimationFrame(tick)}
  function setUser(p){user=p;pb.setAttribute('aria-pressed',p);pb.setAttribute('aria-label',p?'Play slideshow':'Pause slideshow')}
  pb.addEventListener('click',function(){setUser(!user)});
  $('#prev').addEventListener('click',function(){go(i-1,true)});$('#next').addEventListener('click',function(){go(i+1,true)});
  root.addEventListener('mouseenter',function(){hold=true});root.addEventListener('mouseleave',function(){hold=false});
  root.addEventListener('focusin',function(){hold=true});root.addEventListener('focusout',function(e){if(!root.contains(e.relatedTarget))hold=false});
  root.addEventListener('keydown',function(e){if(e.target.matches('input,textarea'))return;if(e.key==='ArrowLeft'){go(i-1,true);if(e.target.closest('#dots'))D[i].focus()}else if(e.key==='ArrowRight'){go(i+1,true);if(e.target.closest('#dots'))D[i].focus()}});
  var sx=null,sy=0;wrap.addEventListener('pointerdown',function(e){if(e.pointerType==='mouse')return;sx=e.clientX;sy=e.clientY});
  wrap.addEventListener('pointerup',function(e){if(sx===null)return;var dx=e.clientX-sx,dy=e.clientY-sy;sx=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy))go(i+(dx<0?1:-1),true)});
  wrap.addEventListener('pointercancel',function(){sx=null});
  if(reduce)setUser(true);go(0);raf=requestAnimationFrame(function(n){t0=n;tick(n)});
})();
// count-up stats
var cs=$$('[data-count]');if(cs.length){var cio=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;cio.unobserve(e.target);var el=e.target,end=+el.dataset.count;if(reduce){el.textContent=end;return}var st=performance.now();(function f(now){var p=Math.min(1,(now-st)/1200);el.textContent=Math.round(end*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(f)})(st)})},{threshold:.5});cs.forEach(function(c){cio.observe(c)})}
// game clip lightbox: TV clip + phone controller recording when one exists
var lb=$('#lightbox'),lv=$('#lbVideo'),lt=$('#lbTitle'),lp=$('#lbPhone'),lw=$('#lbPhoneWrap');
var PHONE={lanes:1,gp:1,shoot:1,saloon:1,felt:1,cards:1,trivia:1};
if(lb&&lv){
  var last=null;
  function stopVid(v){if(!v)return;v.pause();v.removeAttribute('src');v.removeAttribute('poster');v.load()}
  function closeLb(){stopVid(lv);stopVid(lp);if(lw){lw.hidden=true;lw.classList.remove('is-landscape')}if(lb.open)lb.close()}
  $$('.g-play').forEach(function(b){b.addEventListener('click',function(){
    var c=b.dataset.clip;last=b;var h=b.closest('.game').querySelector('h3');lt.textContent=h?h.textContent:'';
    lv.poster='vid/games/'+c+'.webp';lv.src='vid/games/'+c+'.mp4';
    if(lp&&lw&&PHONE[c]){
      lw.hidden=false;lw.classList.toggle('is-landscape',c==='gp');
      lp.muted=true;lp.poster='vid/games/'+c+'-phone.webp';lp.src='vid/games/'+c+'-phone.mp4';
      if(!reduce)lp.play().catch(function(){})
    }else if(lw){lw.hidden=true;lw.classList.remove('is-landscape');stopVid(lp)}
    if(lb.showModal)lb.showModal();else lb.setAttribute('open','');
    if(!reduce)lv.play().catch(function(){})
  })});
  $('#lbClose').addEventListener('click',closeLb);
  lb.addEventListener('close',function(){stopVid(lv);stopVid(lp);if(last)last.focus()});
  lb.addEventListener('click',function(e){if(e.target===lb)closeLb()});
}
// commercial: muted autoplay, unmute/mute toggle
(function(){
  var v=$('#adVideo'),btn=$('#adSnd');if(!v||!btn)return;
  v.muted=true;
  function label(){
    btn.setAttribute('aria-pressed', !v.muted);
    btn.setAttribute('aria-label', v.muted?'Unmute the commercial':'Mute the commercial');
    var s=btn.querySelector('span');if(s)s.textContent=v.muted?'Unmute':'Mute';
  }
  btn.addEventListener('click',function(){v.muted=!v.muted;if(v.paused)v.play().catch(function(){});label()});
  if(!reduce)v.play().catch(function(){});
})();
// UTM / source tracking, kept for the session
var P=new URLSearchParams(location.search),KEYS=['utm_source','utm_medium','utm_campaign'],src={};
try{var saved=JSON.parse(sessionStorage.getItem('gc_src')||'{}');KEYS.forEach(function(k){src[k]=P.get(k)||saved[k]||''});src.referrer=saved.referrer||document.referrer||'';sessionStorage.setItem('gc_src',JSON.stringify(src))}catch(e){KEYS.forEach(function(k){src[k]=P.get(k)||''});src.referrer=document.referrer||''}
// forms. LIVE=true posts to /api/lead, which the site worker forwards to the back office.
var LIVE=true;
$$('form[data-form]').forEach(function(f){
  KEYS.concat(['referrer']).forEach(function(k){var i=f.elements[k];if(i)i.value=src[k]||''});
  if(f.elements.page)f.elements.page.value=f.dataset.form;
  f.addEventListener('submit',function(e){
    e.preventDefault();var st=$('.status',f);
    if(!f.checkValidity()){f.reportValidity();return}
    if(f.elements.company&&f.elements.company.value)return;
    if(!LIVE){st.textContent='Signups aren\'t open on this copy.';return}
    var d={form:f.dataset.form};new FormData(f).forEach(function(v,k){d[k]=v});
    st.textContent='Sending…';
    fetch('/api/lead',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d)}).then(function(r){if(!r.ok)throw 0;f.reset();st.textContent='You\u2019re on the list. We\u2019ll be in touch.'}).catch(function(){st.textContent='Something went wrong. Please try again.'});
  });
});
})();
