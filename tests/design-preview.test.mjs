import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../js/design-preview.js',import.meta.url),'utf8');
function fixture(href,surface='website'){
 const nodes=[],buttons=[],links=[],tabs=[],panels=new Map();
 function element(tag){
   return {tag,dataset:{},children:[],attrs:{},listeners:{},hidden:false,tabIndex:0,
    append(...els){this.children.push(...els);for(const n of els)nodes.push(n);},
    prepend(...els){this.children.unshift(...els);for(const n of els)nodes.push(n);},
    addEventListener(type,cb){this.listeners[type]=cb;},
    setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},focus(){this.focused=true;}
   };
 }
 if(surface==='studio'){
  for(const theme of ['light','dark']){const b=element('button');b.dataset.mpThemeChoice=theme;buttons.push(b);}
  for(const key of ['public','admin','student']){const b=element('button');b.dataset.mpSample=key;b.setAttribute('aria-controls','sample-'+key);tabs.push(b);panels.set('sample-'+key,element('section'));}
  const link=element('a');link.dataset.mpPreviewLink='true';link.href='https://example.test/mp/index.html?design=3';links.push(link);
 }
 const root={dataset:{}},head=element('head'),body=element('body');
 const document={documentElement:root,head,body,currentScript:{src:'https://example.test/mp/js/design-preview.js?v=1',dataset:{surface}},readyState:'complete',baseURI:href,
   querySelector(){return surface==='studio'?{}:null;},
   querySelectorAll(selector){if(selector==='[data-mp-theme-choice]')return [...buttons,...nodes.filter(n=>n.dataset.mpThemeChoice)];if(selector==='a[data-mp-preview-link]')return [...links,...nodes.filter(n=>n.dataset.mpPreviewLink)];if(selector==='[data-mp-sample]')return tabs;return [];},
   getElementById:id=>panels.get(id),createElement:element
 };
 const window={location:{href},history:{state:null,replaceState(_a,_b,url){window.location.href=url;}}};
 vm.runInNewContext(src,{document,window,URL});
 return {root,head,body,nodes,buttons,links,tabs,panels,window};
}
test('normal public, admin and admission requests do not load preview CSS or mount UI',()=>{
 for(const surface of ['website','admin','admission']){const f=fixture('https://example.test/mp/index.html',surface);assert.deepEqual(f.root.dataset,{});assert.equal(f.head.children.length,0);assert.equal(f.body.children.length,0);}
});
test('preview query loads only design CSS, creates toolbar and preserves other URL parameters',()=>{
 const f=fixture('https://example.test/mp/admission.html?service=online&design=3&theme=dark#step','admission');
 assert.equal(f.root.dataset.mpTheme,'dark');assert.equal(f.head.children[0].href,'https://example.test/mp/css/design-v3.css?v=1');
 const dark=f.nodes.find(n=>n.dataset.mpThemeChoice==='dark'),light=f.nodes.find(n=>n.dataset.mpThemeChoice==='light');
 assert.equal(dark.attrs['aria-pressed'],'true');light.listeners.click();
 assert.equal(f.root.dataset.mpTheme,'light');assert.match(f.window.location.href,/service=online/);assert.match(f.window.location.href,/#step$/);
 const exit=f.nodes.find(n=>n.textContent==='Exit preview');assert.equal(exit.href,'https://example.test/mp/admission.html?service=online#step');
});
test('gallery tabs, keyboard navigation and appearance work without any Firebase data',()=>{
 const f=fixture('https://example.test/mp/design-preview.html','studio');
 assert.equal(f.panels.get('sample-public').hidden,false);assert.equal(f.panels.get('sample-admin').hidden,true);
 f.tabs[1].listeners.click();assert.equal(f.panels.get('sample-admin').hidden,false);assert.equal(f.panels.get('sample-public').hidden,true);
 f.tabs[1].listeners.keydown({key:'ArrowRight',preventDefault(){}});assert.equal(f.panels.get('sample-student').hidden,false);assert.equal(f.tabs[2].focused,true);
 f.buttons[1].listeners.click();assert.equal(f.root.dataset.mpTheme,'dark');assert.match(f.links[0].href,/theme=dark/);
});
test('entry points opt in through deferred script only and the gallery has three matching targets',()=>{
 for(const [name,surface] of [['index.html','website'],['admin.html','admin'],['admission.html','admission']]){
  const s=readFileSync(new URL('../'+name,import.meta.url),'utf8');
  assert.ok(s.includes('<script defer src="js/design-preview.js?v=1" data-surface="'+surface+'"></script>'));
  assert.doesNotMatch(s,/<html[^>]+data-mp-design=/);
 }
 const gallery=readFileSync(new URL('../design-preview.html',import.meta.url),'utf8');
 for(const key of ['public','admin','student']){assert.match(gallery,new RegExp('aria-controls="sample-'+key+'"'));assert.match(gallery,new RegExp('id="sample-'+key+'"'));}
});
