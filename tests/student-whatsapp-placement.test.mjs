import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.match(/<script id="student-whatsapp-placement">([\s\S]*?)<\/script>/)[1];
test('actual mobile nav bounds determine WhatsApp placement; menu and logout restore safely',()=>{
 const values=new Map(), changes=[], callbacks={};
 let signedIn=false, fixed=true, rect={top:720,height:60,width:350};
 const more={hidden:true}, nav={getBoundingClientRect:()=>rect};
 const button={style:{setProperty:(key,value,priority)=>values.set(key,[value,priority]),removeProperty:key=>values.delete(key)}};
 const dashboard={querySelector:()=>nav};
 const body={classList:{contains:()=>signedIn}};
 const window={innerHeight:800,addEventListener:(name,cb)=>callbacks[name]=cb,visualViewport:{addEventListener(){}}};
 runInNewContext(script,{document:{body,getElementById:id=>({'float-wa':button,'student-dashboard':dashboard,'portal-more-menu':more}[id])},window,getComputedStyle:()=>({position:fixed?'fixed':'static'}),MutationObserver:class{constructor(fn){this.fn=fn}observe(){changes.push(this.fn)}},ResizeObserver:class{constructor(fn){this.fn=fn}observe(){changes.push(this.fn)}}});
 assert.equal(values.size,0);
 signedIn=true;changes[0]();
 assert.deepEqual(values.get('bottom'),['96px','important']);
 for(const top of [700,660,590]){rect={...rect,top};callbacks.resize();const bottom=parseInt(values.get('bottom')[0]);assert.ok(window.innerHeight-bottom<=top-14);}
 more.hidden=false;changes[2]();assert.deepEqual(values.get('pointer-events'),['none','important']);assert.deepEqual(values.get('visibility'),['hidden','important']);
 more.hidden=true;changes[2]();assert.ok(!values.has('visibility'));assert.ok(!values.has('pointer-events'));
 fixed=false;callbacks.resize();assert.equal(values.size,0);
 fixed=true;callbacks.resize();assert.ok(values.has('bottom'));
 signedIn=false;changes[0]();assert.equal(values.size,0);
});
