import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const js=readFileSync(new URL('../js/homepage-v3.js',import.meta.url),'utf8');
function fixture({preview=true,reduced=false,mobile=false,contextAvailable=true,release=false,legacy=false}={}){
  let draws=0,frames=0,cancelled=0;
  const context=new Proxy({}, {get:(o,k)=>o[k]??(()=>{if(k==='fill')draws++;})});
  const make=tag=>({tag,dataset:{},children:[],listeners:{},attrs:{},classList:{contains:()=>false,add(){}},setAttribute(k,v){this.attrs[k]=v;},append(...els){this.children.push(...els)},prepend(...els){this.children.unshift(...els)},addEventListener(k,cb){this.listeners[k]=cb},querySelector(){return null},getContext(){return contextAvailable?context:null},getBoundingClientRect(){return {width:400,height:280}}});
  const root=make('html'),head=make('head'),body=make('body'),visual=make('div');
  const document={currentScript:{src:'https://example.test/js/homepage-v3.js',dataset:{publicRelease:String(release)}},documentElement:root,head,body,hidden:false,querySelector:()=>visual,querySelectorAll:()=>[],createElement:make,addEventListener(){}};
  const window={ResizeObserver:true,IntersectionObserver:true,addEventListener(){}};
  class ResizeObserver{constructor(cb){this.cb=cb}observe(){this.cb()}}
  class IntersectionObserver{constructor(cb){this.cb=cb}observe(){}}
  class MutationObserver{observe(){}}
  vm.runInNewContext(js,{document,window,location:{href:'https://example.test/'+(preview?'?design=3':legacy?'?design=legacy':'')},URL,matchMedia:q=>({matches:q.includes("pointer")?mobile:reduced,addEventListener(){}}),devicePixelRatio:1,ResizeObserver,IntersectionObserver,MutationObserver,requestAnimationFrame:()=>++frames,cancelAnimationFrame:()=>cancelled++});
  return {root,head,visual,get draws(){return draws},get frames(){return frames},get cancelled(){return cancelled}};
}
test('unreleased homepage is unchanged and no design assets are fetched',()=>{const f=fixture({preview:false});assert.equal(f.head.children.length,0);assert.equal(f.visual.children.length,0);});
test('canvas unavailable leaves existing layout intact',()=>{const f=fixture({contextAvailable:false});assert.equal(f.head.children.length,0);});
test('layout only activates after stylesheet loads, then geometry and motion controls work',()=>{
 const f=fixture();assert.equal(f.root.dataset.mpHomepage,undefined);assert.equal(f.visual.children.length,0);
 f.head.children[0].listeners.load();assert.equal(f.root.dataset.mpHomepage,'2');assert.ok(f.draws>0);assert.equal(f.frames,1);
 const button=f.visual.children[0].children[2];assert.equal(button.textContent,'Pause motion');button.listeners.click();assert.equal(f.cancelled,1);assert.equal(button.textContent,'Play motion');button.listeners.click();assert.equal(f.frames,2);
});
test('reduced-motion preference starts stationary with explicit play option',()=>{const f=fixture({reduced:true});f.head.children[0].listeners.load();assert.ok(f.draws>0);assert.equal(f.frames,0);assert.equal(f.visual.children[0].children[2].textContent,'Play motion');});
test('existing auth and website handlers are retained; new markup is generated only in preview',()=>{const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/<script defer src="js\/homepage-v3.js\?v=4" data-public-release="true"><\/script>/);assert.doesNotMatch(html,/<html[^>]*data-mp-homepage/);for(const id of ['hero-demo','student-login-btn','mobile-menu','main-site','student-dashboard','login-modal','programs'])assert.match(html,new RegExp('id="'+id+'"'));assert.match(js,/data-site-generated/);});

test('public release loads the model without a preview query; legacy override does not',()=>{const f=fixture({preview:false,release:true});assert.equal(f.head.children.length,1);f.head.children[0].listeners.load();assert.equal(f.root.dataset.mpHomepage,'2');const legacy=fixture({preview:false,release:true,legacy:true});assert.equal(legacy.head.children.length,0);});

test("mobile starts with a static lightweight model and can opt in",()=>{const f=fixture({mobile:true});f.head.children[0].listeners.load();assert.ok(f.draws>0);assert.equal(f.frames,0);f.visual.children[0].children[2].listeners.click();assert.equal(f.frames,1);});
