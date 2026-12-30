import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {monthlyProgress,monthKeys,homeworkCompletion,displayedPercent,mountVisualProgress} from '../js/student/visual-progress.mjs';
const log=[{date:'2026-12-01',status:'Present'},{date:'2026-12-02',status:'Present'},{date:'2026-12-03',status:'Present'},{date:'2026-12-04',status:'Absent'},{date:'2026-12-05',status:'No Class'},{date:'2026-12-01',status:'Absent'}];
const scores=[{date:'2026-12-01',score:8,max:10,testId:'a'},{date:'2026-12-01',score:3,max:10,testId:'a'},{date:'2026-12-02',score:-1,max:10,testId:'b'},{date:'2026-11-01',score:0,max:5,testId:'c'}];
test('month ranges and historical progress use shared record logic',()=>{
 assert.deepEqual(monthKeys('2026-02',3),['2025-12','2026-01','2026-02']);
 assert.deepEqual(monthKeys('2026-13'),[]);
 const rows=monthlyProgress(log,scores,'2026-12');
 assert.equal(rows.length,6);assert.equal(rows[0].attendance,null);assert.equal(rows[0].score,null);
 assert.equal(rows[4].score,0);assert.equal(rows[4].attendance,null);
 assert.deepEqual(rows[5],{month:'2026-12',attendance:75,present:3,classes:4,low:false,score:35,tests:2});
 assert.equal(displayedPercent(74.99),'<75%');assert.equal(displayedPercent(null),'No data');
});
test('homework progress distinguishes unavailable, empty, zero and complete',()=>{
 assert.equal(homeworkCompletion(null),null);assert.equal(homeworkCompletion({open:0,done:0}).percent,null);
 assert.deepEqual(homeworkCompletion({open:3,done:1}),{done:1,total:4,percent:25});
 assert.equal(homeworkCompletion({open:0,done:4}).percent,100);
 assert.equal(homeworkCompletion({open:4,done:0}).percent,0);
});
class FakeNode{
 constructor(){this.children=[];this.style={};this.listeners={};this.value='6';}
 append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
 setAttribute(){}addEventListener(name,fn){this.listeners[name]=fn;}
}
test('visual range redraws, homework updates and logout clears all previously rendered records',()=>{
 const ids=Object.fromEntries(['mp-v4-range','mp-v4-monthly-plot','mp-v4-homework-progress'].map(id=>['#'+id,new FakeNode()]));
 const root={querySelector:id=>ids[id],ownerDocument:{createElement:()=>new FakeNode()}};
 const ui=mountVisualProgress(root),range=ids['#mp-v4-range'],plot=ids['#mp-v4-monthly-plot'],hw=ids['#mp-v4-homework-progress'];
 ui.setRecords(log,scores,'2026-12');assert.equal(plot.children.length,6);
 range.value='3';range.listeners.change();assert.equal(plot.children.length,3);
 ui.setHomework({open:3,done:1});assert.equal(hw.children.length,2);
 ui.clear();assert.equal(plot.children.length,1);assert.equal(hw.children.length,0);assert.equal(range.value,'6');
});
test('student-only integration preserves route and uses existing records, tablet navigation included',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../css/student-v3.css',import.meta.url),'utf8');
 const mod=readFileSync(new URL('../js/student/visual-progress.mjs',import.meta.url),'utf8');
 assert.match(html,/id="mp-v4-monthly" data-portal-home/);assert.match(html,/visualProgress\.setRecords\(log,scores,currentMonthKey\)/);
 assert.match(html,/portal\.reset\(\);portalRead\.reset\(\);portalRefresh\.reset\(\);visualProgress\.clear/);
 assert.match(html,/visualProgress\.setHomework\(null\)/);assert.match(css,/@media\(max-width:760px\)/);
 assert.match(css,/\.mp-dash-mobile-nav\{position:fixed!important/);
 assert.doesNotMatch(mod,/\b(?:fetch|getDocs|setDoc|localStorage|sessionStorage)\b\s*\(/);
 assert.match(html,/suggestedMax: 100/);
});
