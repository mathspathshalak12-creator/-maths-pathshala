import {areas,forms,live,available} from '../website.mjs?v=3';
const groups=[
 ['Homepage content',['text','links','phone','action']],
 ['Section visibility',['hidden']],
 ['Services',['items']],
 ['Launch Studio',['launches']],
 ['Forms & test links',['forms','customForms']],
 ['Section order',['order']],
 ['Announcements & activities',['notice','blocks']]
];
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
export function changedGroups(published,draft){
 const key=value=>JSON.stringify(canonical(value));
 return groups.filter(([,keys])=>keys.some(k=>key(published[k])!==key(draft[k]))).map(([label])=>label);
}
export function cmsSummary(config,now=Date.now()){
 const services=config.items||[],custom=config.customForms||[],blocks=config.blocks||[];
 const formIds=[...Object.keys(forms),...custom.map(f=>f.id)];
 return {services:services.filter(s=>live(s,now)).length,serviceTotal:services.length,
  forms:formIds.filter(id=>available(config,id,now)).length,formTotal:formIds.length,
  activities:blocks.filter(b=>live(b,now)).length,activityTotal:blocks.length,
  hidden:Object.keys(areas).filter(id=>id!=='navigation'&&config.hidden?.[id]).length};
}
export function previewWidth(size){return size==='tablet'?768:size==='mobile'?390:1280;}
export function fieldMatches(query,label,value,original=''){
 const term=String(query||'').trim().toLowerCase();
 return !term||[label,value,original].some(v=>String(v??'').toLowerCase().includes(term));
}
// The sandboxed preview has no executable public scripts. Set the same released
// design flags and render a static view of the existing geometry model.
export function preparePublicPreview(doc){
 doc.documentElement.dataset.mpDesign='3';doc.documentElement.dataset.mpSurface='website';
 doc.documentElement.dataset.mpTheme='light';doc.documentElement.dataset.mpHomepage='2';
 const css=doc.createElement('link');css.rel='stylesheet';css.href='css/homepage-v3.css?v=2';doc.head.append(css);
 const holder=doc.querySelector('#hero .mp-hero-visual');
 if(!holder||holder.querySelector('.mp3-model'))return;
 const figure=doc.createElement('figure');figure.className='mp3-model';figure.setAttribute('data-site-generated','');
 const canvas=doc.createElement('canvas');canvas.setAttribute('aria-hidden','true');
 const caption=doc.createElement('figcaption'),name=doc.createElement('span'),detail=doc.createElement('small');
 name.textContent='Mathematics in motion';detail.textContent='3D geometry · A torus';caption.append(name,detail);figure.append(canvas,caption);holder.prepend(figure);
}
export function drawPreviewModel(doc){
 const canvas=doc.querySelector('.mp3-model canvas'),ctx=canvas?.getContext('2d');if(!ctx)return;
 // Fixed intrinsic ratio; CSS scales the still with the public hero.
 canvas.width=640;canvas.height=330;
 const width=640,height=330,scale=height*.205,cx=width*.5,cy=height*.5,a=.5,tilt=.63+Math.sin(a*.8)*.28;
 const ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(tilt),sb=Math.sin(tilt),TAU=2*Math.PI,U=32,V=16;
 function project(u,v){
  const r=1.35+.53*Math.cos(v),x=r*Math.cos(u),y=.53*Math.sin(v),z=r*Math.sin(u);
  const rx=x*ca-z*sa,rz=x*sa+z*ca,ry=y*cb-rz*sb,depth=y*sb+rz*cb,p=5/(5-depth);
  return {x:cx+rx*scale*p,y:cy+ry*scale*p,z:depth};
 }
 const points=Array.from({length:U},(_,i)=>Array.from({length:V},(_,j)=>project(i*TAU/U,j*TAU/V))),faces=[];
 for(let i=0;i<U;i++)for(let j=0;j<V;j++){const p=[points[i][j],points[(i+1)%U][j],points[(i+1)%U][(j+1)%V],points[i][(j+1)%V]];faces.push({p,z:p.reduce((s,q)=>s+q.z,0)/4,j});}
 faces.sort((a,b)=>a.z-b.z);ctx.lineJoin='round';
 for(const {p,z,j} of faces){
  const light=Math.max(0,Math.min(1,(z+2)/4));ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);for(let k=1;k<4;k++)ctx.lineTo(p[k].x,p[k].y);ctx.closePath();
  ctx.fillStyle=j<8?'hsl('+(39+light*9)+',70%,'+(20+light*34)+'%)':'hsl(215,62%,'+(18+light*27)+'%)';
  ctx.strokeStyle=j<8?'rgba(255,222,137,'+(.18+light*.68)+')':'rgba(151,197,255,'+(.18+light*.48)+')';ctx.lineWidth=.7;ctx.fill();ctx.stroke();
 }
}
