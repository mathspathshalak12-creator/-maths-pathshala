/* Maths Pathshala 3.0 / Phase 2. Opt-in public homepage presentation only. */
(() => {
  'use strict';
  const script = document.currentScript;
  const mode = new URL(location.href).searchParams.get('design');
  if (mode !== '3' && (mode === 'legacy' || script?.dataset?.publicRelease !== 'true')) return;
  const visual = document.querySelector('#hero .mp-hero-visual');
  if (!visual || visual.querySelector('.mp3-model')) return;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  const model = document.createElement('figure');
  model.className = 'mp3-model'; model.setAttribute('data-site-generated','');
  canvas.setAttribute('aria-hidden','true');
  const caption = document.createElement('figcaption');
  const name = document.createElement('span'); name.textContent = 'Mathematics in motion';
  const formula = document.createElement('small'); formula.textContent = '3D geometry · A torus';
  caption.append(name, formula);
  const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'mp3-motion';
  model.append(canvas,caption,toggle);
  const css = document.createElement('link'); css.rel='stylesheet';
  css.href = new URL('../css/homepage-v3.css?v=2',script.src).href;
  // Do not switch layout unless its stylesheet loads successfully.
  css.addEventListener('load', () => {
    visual.prepend(model); document.documentElement.dataset.mpHomepage = '2';
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const narrow=matchMedia("(max-width: 760px), (pointer: coarse)");
    const autoMotion=()=>!preference.matches&&!narrow.matches&&!globalThis.navigator?.connection?.saveData&&"IntersectionObserver" in window;
    let running = autoMotion(), inView = true, frame = 0, last = 0, angle = .5;
    let width=0,height=0;
    function resize() {
      const box=canvas.getBoundingClientRect();
      if(!box.width||!box.height) return;
      width=box.width; height=box.height;
      const dpr=Math.min(devicePixelRatio||1,narrow.matches?1.5:2);
      canvas.width=Math.round(width*dpr); canvas.height=Math.round(height*dpr);
      context.setTransform(dpr,0,0,dpr,0,0); draw();
    }
    const TAU=2*Math.PI,U=narrow.matches?24:32,V=narrow.matches?12:16;
    function draw() {
      if(!width||!height) return;
      context.clearRect(0,0,width,height);
      const scale=Math.min(width,height)*.205, cx=width*.5,cy=height*.5;
      const a=angle,ca=Math.cos(a),sa=Math.sin(a),tilt=.63+Math.sin(a*.8)*.28,cb=Math.cos(tilt),sb=Math.sin(tilt);
      function project(u,v){
        const r=1.35+.53*Math.cos(v),x=r*Math.cos(u),y=.53*Math.sin(v),z=r*Math.sin(u);
        const rx=x*ca-z*sa,rz=x*sa+z*ca;
        const ry=y*cb-rz*sb,depth=y*sb+rz*cb, p=5/(5-depth);
        return {x:cx+rx*scale*p,y:cy+ry*scale*p,z:depth};
      }
      const points=Array.from({length:U},(_,i)=>Array.from({length:V},(_,j)=>project(i*TAU/U,j*TAU/V)));
      const faces=[];
      for(let i=0;i<U;i++)for(let j=0;j<V;j++){
        const p=[points[i][j],points[(i+1)%U][j],points[(i+1)%U][(j+1)%V],points[i][(j+1)%V]];
        faces.push({p,z:p.reduce((s,q)=>s+q.z,0)/4,j});
      }
      faces.sort((a,b)=>a.z-b.z);
      context.lineJoin='round';
      for(const {p,z,j} of faces){
        const light=Math.max(0,Math.min(1,(z+2)/4));
        context.beginPath();context.moveTo(p[0].x,p[0].y);for(let k=1;k<4;k++)context.lineTo(p[k].x,p[k].y);context.closePath();
        context.fillStyle=j<V/2?`hsla(${39+light*9},70%,${20+light*34}%,.94)`:`hsla(215,62%,${18+light*27}%,.95)`;
        context.strokeStyle=j<V/2?`rgba(255,222,137,${.18+light*.68})`:`rgba(151,197,255,${.18+light*.48})`;
        context.lineWidth=.7;context.fill();context.stroke();
      }
    }
    function canRun(){return running&&inView&&!document.hidden&&!document.body.classList.contains('student-logged-in');}
    function animate(now){
      frame=0;
      if(!canRun())return;
      if(!last||now-last>=(narrow.matches?50:33)){angle+=(last?Math.min(now-last,70):0)*.00038;last=now;draw();}
      frame=requestAnimationFrame(animate);
    }
    function sync(){
      toggle.textContent=running?'Pause motion':'Play motion';
      toggle.setAttribute('aria-pressed',String(!running));
      if(canRun()&&!frame){last=0;frame=requestAnimationFrame(animate);}
      if(!canRun()&&frame){cancelAnimationFrame(frame);frame=0;}
    }
    toggle.addEventListener('click',()=>{running=!running;sync();});
    preference.addEventListener?.('change',()=>{running=autoMotion();sync();});
    document.addEventListener('visibilitychange',sync);
    if('ResizeObserver' in window)new ResizeObserver(resize).observe(canvas); else window.addEventListener('resize',resize);
    if('IntersectionObserver' in window){
      new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;sync();}).observe(model);
      // Gentle entry accent only. Content is never hidden while awaiting an observer.
      const observer=new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('mp3-entered');observer.unobserve(entry.target);}
      },{threshold:.12});
      document.querySelectorAll('#main-site .section-head, #main-site .prog-card').forEach(el=>observer.observe(el));
    }
    new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class']});
    resize();sync();
  },{once:true});
  document.head.append(css);
})();
