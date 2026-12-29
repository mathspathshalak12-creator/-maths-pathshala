import assert from 'node:assert/strict';
import {routeForTarget,homeworkView,searchResources,singleFlight} from '../js/student/portal-v2.mjs';
assert.equal(routeForTarget('dash-found-content'),'home');
assert.equal(routeForTarget('mp-test-centre'),'exams');
assert.equal(routeForTarget('panel-upcoming-tests'),'exams');
assert.equal(routeForTarget('student-homework'),'homework');
assert.equal(routeForTarget('panel-study-material'),'resources');
assert.equal(routeForTarget('panel-performance'),'progress');
assert.equal(routeForTarget('panel-daily'),'attendance');
assert.equal(routeForTarget('panel-notices'),'notices');
assert.equal(routeForTarget('panel-fees'),'fees');
assert.equal(routeForTarget('smart-doubts-student'),'doubts');
assert.equal(routeForTarget('review-abc',true),'exams');
assert.equal(routeForTarget('constructor'),null);
const rows=[{id:'a',dueDate:'2026-12-28'},{id:'b',dueDate:'2026-12-29'},{id:'c',dueDate:'2026-12-28'},{id:'d'}];
const student={academicHomework:{c:{status:'done'}}};
const all=homeworkView(rows,student,'2026-12-29','all');
assert.equal(all.open,3);assert.equal(all.overdue,1);assert.equal(all.done,1);
assert.deepEqual(homeworkView(rows,student,'2026-12-29','overdue').rows.map(x=>x.id),['a']);
assert.deepEqual(homeworkView(rows,student,'2026-12-29','done').rows.map(x=>x.id),['c']);
assert.equal(homeworkView(null,student,'2026-12-29').rows.length,0);
const notes=[{title:'Real Numbers',subject:'Mathematics'},{title:'Light',subject:'Physics'},{title:'Carbon',topic:'Chemistry'}];
assert.deepEqual(searchResources(notes,'physics'),[notes[1]]);
assert.deepEqual(searchResources(notes,' chemistry '),[notes[2]]);
assert.deepEqual(searchResources(notes,'invalid'),[]);
const gate=singleFlight();let release,calls=0;
const a=gate.run('one',()=>{calls++;return new Promise(resolve=>release=resolve);});
const b=gate.run('one',()=>{calls++;});
assert.equal(a,b);await Promise.resolve();assert.equal(calls,1);
const c=gate.run('two',()=>{calls++;return 'two';});assert.equal(await c,'two');release('one');assert.equal(await a,'one');assert.equal(calls,2);
gate.reset();assert.equal(await gate.run('one',()=>3),3);
console.log('Portal helpers: 27 assertions passed');

// Minimal DOM fixture verifies section visibility, active navigation and reset without Firebase.
import {mountStudentPortal} from '../js/student/portal-v2.mjs';
function node(id='',dataset={}){
 const classes=new Set(),attrs=new Map();
 return {id,dataset,hidden:false,disabled:false,textContent:'',value:'',classList:{toggle(k,v){if(v)classes.add(k);else classes.delete(k);},contains:k=>classes.has(k)},
 setAttribute(k,v){attrs.set(k,v)},getAttribute:k=>attrs.get(k),removeAttribute:k=>attrs.delete(k),addEventListener(){},contains(){return false;},scrollIntoView(){}};
}
const ids=Object.fromEntries(['portal-more','portal-more-menu','portal-route-title','portal-route-bar','dash-found-content','portal-homework-filter','portal-resource-search','mp-test-centre'].map(id=>[id,node(id)]));
const home=node('home'),grid=node('grid'),panel=node('panel-homework',{portalSection:'homework'}),resources=node('panel-study-material',{portalSection:'resources'}),testPanel=node('panel-upcoming-tests',{portalSection:'exams'}),nav=node('nav',{dashTarget:'student-homework'});
const extraPanels=['progress','attendance','notices','fees','doubts'].map(section=>node('panel-'+section,{portalSection:section}));
const allPanels=[panel,resources,testPanel,...extraPanels];
const root=node('root');
root.querySelector=sel=>sel==='.student-main-grid'?grid:ids[sel.slice(1)]||null;
root.querySelectorAll=sel=>sel==='[data-portal-home]'?[home]:sel==='[data-portal-section]'?allPanels:[nav];
globalThis.document={addEventListener(){}};
const controller=mountStudentPortal(root);
assert.equal(home.classList.contains('mp-portal-inactive'),true);
controller.setReady(true);assert.equal(home.classList.contains('mp-portal-inactive'),false);
assert.equal(grid.classList.contains('mp-portal-inactive'),false);
for(const p of allPanels)assert.equal(p.classList.contains('mp-portal-inactive'),false,'Home must display '+p.id);
assert.equal(ids['mp-test-centre'].classList.contains('mp-portal-inactive'),false);
assert.equal(ids['portal-route-bar'].hidden,true);
controller.go('homework',{scroll:false});assert.equal(panel.classList.contains('mp-portal-inactive'),false);assert.equal(resources.classList.contains('mp-portal-inactive'),true);
assert.equal(nav.getAttribute('aria-current'),'page');
controller.go('exams',{scroll:false});assert.equal(ids['mp-test-centre'].classList.contains('mp-portal-inactive'),false);assert.equal(testPanel.classList.contains('mp-portal-inactive'),false);
for(const section of ['resources','progress','attendance','notices','fees','doubts']){
 controller.go(section,{scroll:false});
 for(const p of allPanels)assert.equal(p.classList.contains('mp-portal-inactive'),p.dataset.portalSection!==section);
 assert.equal(grid.classList.contains('mp-portal-inactive'),section==='doubts');
 assert.equal(ids['mp-test-centre'].classList.contains('mp-portal-inactive'),true);
}
controller.go('home',{scroll:false});
for(const p of allPanels)assert.equal(p.classList.contains('mp-portal-inactive'),false,'Returning home must restore '+p.id);
assert.equal(grid.classList.contains('mp-portal-inactive'),false);
assert.equal(ids['mp-test-centre'].classList.contains('mp-portal-inactive'),false);
controller.reset();
for(const p of allPanels)assert.equal(p.classList.contains('mp-portal-inactive'),true);
assert.equal(ids['mp-test-centre'].classList.contains('mp-portal-inactive'),true);assert.equal(root.dataset.portalReady,'false');assert.equal(nav.disabled,true);
delete globalThis.document;
console.log('Portal DOM fixture: all 9 routes, full Home, return Home and session reset passed');
