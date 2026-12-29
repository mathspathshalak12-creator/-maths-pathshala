import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../js/public-release.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../css/public-contrast.css',import.meta.url),'utf8');
function run(query='',loggedIn=false){
 let callback,watched=false;
 const root={dataset:{}},body={classList:{contains:s=>s==='student-logged-in'&&loggedIn}};
 class MutationObserver {constructor(cb){callback=cb}observe(el,options){assert.equal(el,body);assert.equal(options.attributeFilter[0],'class');watched=true;}}
 vm.runInNewContext(src,{URL,location:{href:'https://example.test/'+query},document:{documentElement:root,body},MutationObserver});
 return {root,watched,login(){loggedIn=true;callback?.()},logout(){loggedIn=false;callback?.()}};
}
test('default public design is active without query and does not insert preview controls',()=>{const f=run();assert.deepEqual(f.root.dataset,{mpDesign:'3',mpSurface:'website',mpTheme:'light'});assert.ok(f.watched);assert.doesNotMatch(src,/createElement|history\./)});
test('existing student styling restored on login, public styling restored on logout',()=>{const f=run();f.login();assert.deepEqual(f.root.dataset,{});f.logout();assert.equal(f.root.dataset.mpDesign,'3');const g=run('',true);assert.deepEqual(g.root.dataset,{});g.logout();assert.equal(g.root.dataset.mpDesign,'3');});
test('explicit preview and emergency legacy routes untouched by release script',()=>{for(const q of ['?design=3&theme=dark','?design=legacy']){const f=run(q);assert.deepEqual(f.root.dataset,{});assert.equal(f.watched,false)}});
test('contrast styling is scoped to signed-out public surface; it does not unhide configured modules',()=>{assert.doesNotMatch(css,/\bdisplay\s*:/);assert.doesNotMatch(css,/\[data-site-off\]\s*\{/);for(const rule of css.replace(/\/\*[\s\S]*?\*\//g,'').split('}')){if(rule.includes('{')&&!rule.trim().startsWith('@media'))assert.match(rule,/body:not\(\.student-logged-in\)/);}});
function luminance(hex){const c=hex.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722}
test('explicit text/background pairs meet 4.5:1 contrast',()=>{for(const [fg,bg] of [['14243d','f5f7fb'],['435670','ffffff'],['76500a','f8edd2'],['ffffff','203955'],['dce7f6','12243d'],['f1d17a','263b54'],['ffffff','172d49'],['14243d','f1d17a'],['234775','e5edf9']]){const a=luminance(fg),b=luminance(bg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,fg+' on '+bg)}});
