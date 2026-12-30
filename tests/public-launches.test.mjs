import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newLaunch} from '../js/launch-studio.mjs';
import {settings} from '../js/website.mjs';
import {visibleLaunches,registrationState,centralBlocksLegacy,launchDetailHref,mountPublicLaunches} from '../js/public-launches.mjs';
const now=Date.parse('2027-03-20T09:00+05:30');
const base={...newLaunch('a'),title:'Example launch',summary:'Published description',status:'published',registration:'admission'};
const config=()=>settings({items:[{id:'offline',name:'Offline',enabled:true}],forms:{admission:{enabled:true}},launches:[]});
test('only currently published campaigns display, sorted by priority and safe source availability',()=>{
 const cfg=config();cfg.launches=[base,{...base,id:'higher',priority:10},{...base,id:'draft',status:'draft'},{...base,id:'archived',status:'archived'},{...base,id:'future',start:'2027-03-21T00:00'},{...base,id:'expired',end:'2027-03-20T09:00'},{...base,id:'disabled',sourceType:'service',sourceId:'missing'}];
 assert.deepEqual(visibleLaunches(cfg,now).map(c=>c.id),['higher','a']);
 assert.equal(launchDetailHref('a?x'),'launch.html?id=a%3Fx');
});
test('registration links honor form, linked service and campaign registration dates; legacy popup is deduplicated',()=>{
 const cfg=config(),batch={...base,sourceType:'batch',sourceId:'12',registration:'batch',popup:false};
 assert.match(registrationState(batch,cfg,now).href,/batch=12/);
 assert.equal(registrationState({...batch,registrationEnd:'2027-03-20T09:00'},cfg,now).href,'');
 assert.equal(registrationState({...batch,registrationStart:'2027-03-21T09:00'},cfg,now).label,'Registration coming soon');
 cfg.forms.admission.batchRegistration='off';assert.equal(registrationState(batch,cfg,now).href,'');
 cfg.forms.admission.enabled=false;assert.equal(registrationState(base,cfg,now).href,'');
 assert.equal(centralBlocksLegacy([batch],'12'),true);assert.equal(centralBlocksLegacy([batch],'13'),false);
 assert.equal(centralBlocksLegacy([{...batch,popup:true}],'13'),true);
});
test('public popup opens once, slides navigate, notifications can be read, student login hides all promotions',()=>{
 class Elem{
  constructor(){this.hidden=false;this.children=[];this.dataset={};this.attributes={};this.listeners={};this.isConnected=true;this.open=false;this.classList={contains:()=>false,remove(){}};}
  append(...items){this.children.push(...items);}replaceChildren(...items){this.children=items;}
  setAttribute(k,v){this.attributes[k]=v;}removeAttribute(k){delete this.attributes[k];if(k==='open')this.open=false;}
  addEventListener(k,cb){this.listeners[k]=cb;}fire(k){this.listeners[k]?.({target:this,preventDefault(){}});}
  focus(){}showModal(){this.open=true;}close(){this.open=false;}
 }
 const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Elem());return ids.get(id);};
 for(const id of ['mp-launch-bar','mp-launch-featured','mp-launch-dialog','mp-launch-notices'])get(id).hidden=true;
 const root={getElementById:get,createElement:()=>new Elem(),body:new Elem(),querySelector:()=>null,hidden:false,activeElement:null,addEventListener(){}};
 const prior={sessionStorage:globalThis.sessionStorage,localStorage:globalThis.localStorage,MutationObserver:globalThis.MutationObserver,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout,setInterval:globalThis.setInterval};
 const mem=new Map(),tasks=new Map();let seq=0;
 const store={getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,v)};
 Object.defineProperty(globalThis,'sessionStorage',{value:store,configurable:true,writable:true});
 Object.defineProperty(globalThis,'localStorage',{value:store,configurable:true,writable:true});
 globalThis.MutationObserver=class{observe(){}};
 globalThis.setTimeout=fn=>{tasks.set(++seq,fn);return seq;};globalThis.clearTimeout=id=>tasks.delete(id);globalThis.setInterval=()=>-1;
 try{
  const controller=mountPublicLaunches(root),cfg=config();
  cfg.launches=[{...base,alert:true,notification:true,popup:true,featured:true},{...base,id:'b',title:'Second launch',priority:1,notification:true,popup:true,featured:true}];
  controller.update(cfg);assert.equal(get('mp-launch-dialog').hidden,true);
  controller.setSignedIn(false);assert.equal(get('mp-launch-featured').hidden,false);
  assert.equal(get('mp-launch-notice-count').textContent,'2');
  get('mp-launch-notice-toggle').fire('click');assert.equal(get('mp-launch-notice-count').textContent,'0');
  for(const [id,fn] of [...tasks]){tasks.delete(id);fn();}
  assert.equal(get('mp-launch-dialog').open,true);assert.equal(get('mp-launch-slide-count').textContent,'1 / 2');
  get('mp-launch-next').fire('click');assert.equal(get('mp-launch-slide-count').textContent,'2 / 2');
  get('mp-launch-close').fire('click');assert.equal(get('mp-launch-dialog').hidden,true);
  controller.update({...cfg,launches:[...cfg.launches,{...base,id:'c',title:'Third launch'}]});assert.equal(tasks.size,0);
  controller.setSignedIn(true);assert.equal(get('mp-launch-featured').hidden,true);assert.equal(get('mp-launch-bar').hidden,true);assert.equal(get('mp-launch-dialog').hidden,true);
 }finally{for(const [k,v] of Object.entries(prior))Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
});
test('homepage settings stream renders campaigns and old popup waits for campaign preference',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('index.html'),/if\(serverVerified\)launchPromotions\.update\(config\)/);
 assert.match(read('index.html'),/await launchPromotions\.ready\(\)/);
 assert.match(read('index.html'),/launchPromotions\.blocksLegacyPopup\(launch.id\)/);
 assert.match(read('css/public-launches.css'),/body\.student-logged-in #mp-launch-bar/);
 assert.match(read('launch.html'),/visibleLaunches\(config\)/);
});
