import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {analyticsStudents,summarizeAnalytics,sixMonths,createAnalyticsState} from '../js/admin/visual-analytics.mjs';
const students=[
 {id:'private',data:{name:'Private',class:'10',batchName:'A',attendance:{log:[{date:'2026-12-01',status:'Present'},{date:'2026-12-02',status:'Absent'},{date:'2026-12-03',status:'No Class'},{date:'2026-12-01',status:'Absent'}]},testScores:[{date:'2026-12-01',score:8,max:10,testId:'1'},{date:'2026-11-01',score:25,max:50},{date:'2026-12-01',score:0,max:10,testId:'1'}]}},
 {data:{class:'10',batchName:'A',attendance:{log:['01','02','03','04'].map((d,i)=>({date:'2026-12-'+d,status:i===3?'Absent':'Present'}))},testScores:[{date:'2026-12-01',score:0,max:10}]}},
 {data:{class:'9',batchName:'B',attendance:{log:[{date:'2026-12-01',status:'No Class'}]},testScores:[]}},
 {data:{class:'9',batchName:'B',attendance:{log:[{date:'2026-12-01',status:'Present'}]},testScores:[{date:'2026-12-02',score:-1,max:10}]}}
];
test('monthly attendance excludes off-days, duplicates and missing records; 75% is not low',()=>{
 const result=summarizeAnalytics(analyticsStudents(students),'2026-12');
 assert.equal(result.total,4);assert.equal(result.recorded,3);assert.equal(result.attendance,75);
 assert.deepEqual(result.groups.map(g=>g.count),[1,1,1,1]);assert.equal(result.low,1);
 assert.equal(result.present,5);assert.equal(result.absent,2);
});
test('class and batch filters, scores and cross-year month range',()=>{
 const r=summarizeAnalytics(analyticsStudents(students),'2026-12',{className:'10',batch:'A'});
 assert.equal(r.total,2);assert.equal(r.attendance,62.5);assert.equal(r.tests.average,40);assert.equal(r.tests.count,2);
 assert.equal(r.trend[4].average,50);assert.equal(r.trend[0].average,null);
 assert.deepEqual(sixMonths('2026-02'),['2025-09','2025-10','2025-11','2025-12','2026-01','2026-02']);
 assert.equal(summarizeAnalytics(analyticsStudents(students),'2026-13'),null);
 assert.equal(summarizeAnalytics(analyticsStudents(students),'2026-12',{className:'none'}).attendance,null);
});
test('fresh snapshots and logout invalidate older loads and retain no identifying fields',()=>{
 const s=createAnalyticsState(),t=s.begin(),u=s.begin();
 assert.equal(s.setStudents(t,students),false);assert.equal(s.setStudents(u,students),true);
 assert.equal(s.status,'ready');assert.equal(JSON.stringify(s.students).includes('Private'),false);
 assert.equal(JSON.stringify(s.students).includes('private'),false);
 s.clear();assert.equal(s.setStudents(u,students),false);assert.equal(s.students.length,0);
 const v=s.begin();assert.equal(s.fail(v),true);assert.equal(s.status,'error');
});
test('admin wiring, scoped styles, existing route retained',()=>{
 const html=readFileSync(new URL('../admin.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../css/admin-v3.css',import.meta.url),'utf8');
 for(const id of ['mp-analytics-month','mp-analytics-class','mp-analytics-batch','mp-analytics-content','mp-analytics-report'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 assert.match(html,/publishAnalytics\(allStudentsCache\)/);assert.match(html,/adminAnalytics\.clear\(\);/);
 assert.match(html,/href="#monthly-att-report" id="mp-analytics-report" data-admin-route/);
 assert.match(css,/@media\(max-width:520px\)/);
});
