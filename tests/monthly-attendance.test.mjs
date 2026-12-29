import assert from 'node:assert/strict';
import {attendanceStats,monthlyRows,attendanceCsv,formatPercent,csvCell} from '../js/admin/monthly-attendance.mjs';
const log=[
 {date:'2026-12-01',status:'Present'},{date:'2026-12-02',status:'Absent'},
 {date:'2026-12-03',status:'No Class'},{date:'2026-12-04',status:'Not Recorded'},
 {date:'2026-12-01',status:'Absent'},{date:'2026-11-01',status:'Present'},
 {date:'2025-12-01',status:'Absent'}
];
assert.deepEqual(attendanceStats(log,'2026-12'),{present:1,absent:1,noClass:1,total:2,percent:50,low:true});
assert.equal(attendanceStats(log,'2026-11').percent,100);
assert.equal(attendanceStats(log,'2025-12').percent,0);
assert.equal(attendanceStats(log,'2026-01').percent,null);
assert.equal(attendanceStats([{date:'2026-12-01',status:'No Class'}],'2026-12').percent,null);
assert.equal(attendanceStats(log).total,4);
const make=(id,name,cls,batch,log)=>({id,data:{name,class:cls,batchName:batch,attendance:{log}}});
const students=[make('a','Student A','10','Udaan',log),make('b','Student B','10','Udaan',[]),make('c','Student C','9','Foundation',[{date:'2026-12-01',status:'Present'}]),make('d','=Formula','10','Other',[{date:'2026-12-01',status:'Absent'}])];
assert.deepEqual(monthlyRows(students,'2026-12',{sort:'low'}).map(r=>r.id),['d','a','c','b']);
assert.deepEqual(monthlyRows(students,'2026-12',{className:'10',batch:'Udaan',onlyLow:true}).map(r=>r.id),['a']);
assert.deepEqual(monthlyRows(students,'2026-12',{query:'student c'}).map(r=>r.id),['c']);
assert.equal(formatPercent(null),'No data');
assert.equal(formatPercent(0),'0%');
assert.equal(formatPercent(74.999),'<75%');
assert.equal(formatPercent(75),'75%');
assert.equal(csvCell('=Formula'),'"\'=Formula"');
assert.ok(attendanceCsv(monthlyRows(students,'2026-12')).includes('No data'));
const exactly75=[1,2,3,4].map(n=>({date:'2026-12-0'+n,status:n===4?'Absent':'Present'}));
assert.equal(attendanceStats(exactly75,'2026-12').low,false);
assert.equal(attendanceStats(exactly75,'2026-12').percent,75);
console.log('Monthly attendance regression assertions passed.');
