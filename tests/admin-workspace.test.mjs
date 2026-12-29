import assert from 'node:assert/strict';
import {DEPARTMENTS,resolveAdminRoute,mountAdminWorkspace} from '../js/admin/command-centre.mjs';

for(const [department,config] of Object.entries(DEPARTMENTS)){
  for(const target of config.sections) assert.deepEqual(resolveAdminRoute('#'+target),{department,target});
}
assert.deepEqual(resolveAdminRoute('#monthly-att-report'),{department:'students',target:'attendance-calendar-section'});
assert.deepEqual(resolveAdminRoute('#teacher-note-form'),{department:'academics',target:'students-section'});
assert.deepEqual(resolveAdminRoute('#fees-section'),{department:'accounts',target:'collections-section'});
for(const bad of ['#invalid','#%','#__proto__','#constructor',''])assert.deepEqual(resolveAdminRoute(bad),{department:'overview',target:'command-centre'});

// Lightweight isolated DOM contract test (no live Firebase or browser needed).
class Element {
  constructor(id=''){this.id=id;this.dataset={};this.attrs={};this.children=[];this.hidden=false;this.textContent='';this.events={};this.classList={add:()=>{}};}
  addEventListener(type,fn){this.events[type]=fn;}
  setAttribute(k,v){this.attrs[k]=String(v);} removeAttribute(k){delete this.attrs[k];}
  getAttribute(k){return k==='href'?this.href:this.attrs[k]||null;}
  replaceChildren(...nodes){this.children=nodes;}
  append(...nodes){this.children.push(...nodes);}
  get childElementCount(){return this.children.length;}
  querySelector(){return null;}
  querySelectorAll(){return this.children;}
  scrollIntoView(){this.scrolled=true;}
  closest(){return this.parent;}
}
const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Element(id));return ids.get(id);};
const root=new Element(),main=get('main');
root.querySelector=selector=>selector==='.admin-main'?main:get(selector.slice(1));
for(const [department,entry] of Object.entries(DEPARTMENTS)){
  for(const id of entry.sections)get(id);
  const a=new Element();a.href='#'+entry.sections[0];get('mp-admin-nav').append(a);
}
get('monthly-att-report').parent=get('attendance-calendar-section');
globalThis.document={createElement:()=>new Element()};
globalThis.location={hash:''};
globalThis.history={pushState(_a,_b,hash){location.hash=hash;}};
globalThis.window={addEventListener(){}};
const changes=[];
const workspace=mountAdminWorkspace({root,onDepartment:d=>changes.push(d)});
workspace.activate();
assert.equal(root.dataset.department,'overview');
assert.equal(get('student-directory').hidden,true);
assert.equal(get('command-centre').hidden,false);
workspace.navigate('#monthly-att-report');
assert.equal(root.dataset.department,'students');
assert.equal(get('attendance-calendar-section').hidden,false);
assert.equal(get('monthly-att-report').open,true);
assert.equal(get('command-centre').hidden,true);
const draft=get('student-profile-editor');draft.draft='unsaved test value';
workspace.navigate('#admissions-section');assert.equal(root.dataset.department,'admissions');
workspace.navigate('#student-profile-editor');assert.equal(draft.draft,'unsaved test value');
workspace.metric('mp-stat-enquiries',0);assert.equal(get('mp-stat-enquiries').textContent,'0');
workspace.metric('mp-stat-enquiries',null);assert.equal(get('mp-stat-enquiries').textContent,'—');
workspace.deactivate();
workspace.navigate('#website-controls');assert.equal(root.dataset.department,'students');
assert.deepEqual(changes,['overview','students','admissions','students']);
console.log('All eight department routes, legacy aliases, visibility, retained state and metric assertions passed.');
