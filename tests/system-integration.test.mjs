import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordDateKey,normalizeAttendanceRecords,attendanceSummary,normalizeScoreRecords,upsertManualScore,mergeAttendanceEdits} from '../js/records-integration.mjs';
import {attendanceStats,monthlyRows,formatPercent} from '../js/admin/monthly-attendance.mjs';
import {matchesAcademicTarget,homeworkRecipient,homeworkSummary,syllabusStats} from '../js/academic-management.mjs';
import {homeworkView,searchResources} from '../js/student/portal-v2.mjs';
import {todayInIndia,monthlyBillingRecords} from '../js/student/billing.mjs';
import {monthlyFeeStatuses} from '../js/student/fee-status.mjs';
import {canOnboard,crmMetrics} from '../js/admin/admission-crm.mjs';
import {planPaper,rankPlan} from '../test-panel/assets/result-planner.mjs';

test('Admin report and Student calendar use one normalized attendance model',()=>{
 const log=[{date:'2026-12-01',status:'Present'},{date:'02/12/2026',status:'Absent'},{date:'3 Dec 2026',status:'Present'},{date:'04-12-2026',status:'No Class',reason:'Holiday'},{date:'1 December 2026',status:'Absent'},{date:'2026-11-30',status:'Present'},{date:'2026-12-32',status:'Absent'},{date:'31/11/2026',status:'Present'}];
 const normalized=normalizeAttendanceRecords(log);
 assert.equal(normalized.length,5);
 const summary=attendanceSummary(normalized,'2026-12');
 assert.deepEqual(summary,attendanceStats(log,'2026-12'));
 assert.deepEqual(summary,{present:2,absent:1,noClass:1,total:3,percent:2/3*100,low:true});
 const [row]=monthlyRows([{id:'dummy',data:{name:'Sample',class:'10',attendance:{log}}}],'2026-12');
 assert.equal(row.percent,summary.percent);assert.equal(formatPercent(row.percent),'66.7%');
 assert.equal(recordDateKey('2024-02-29'),'2024-02-29');
 assert.equal(recordDateKey('2026-02-29'),'');
 assert.equal(recordDateKey('2026-12-31T20:00:00Z'),'2027-01-01');
 assert.equal(todayInIndia(new Date('2026-12-31T20:00:00Z')),'2027-01-01');
});

test('Profile save preserves attendance added from another admin view',()=>{
 const a={date:'2026-12-01',status:'Present'},b={date:'2026-12-02',status:'Absent'},c={date:'2026-12-03',status:'Present'};
 assert.deepEqual(mergeAttendanceEdits([a,b],[a],[a,c]).log.map(x=>x.date),['2026-12-03','2026-12-02','2026-12-01']);
 assert.equal(mergeAttendanceEdits([a,b],[a],[a]).percent,50);
 assert.throws(()=>mergeAttendanceEdits([{...a,status:'Absent'}],[a],[{...a,status:'No Class'}]),/Attendance changed/);
 assert.equal(mergeAttendanceEdits([a,b],[a],[]).log.length,1);
});
test('Homework targeting, teacher verification, syllabus and Student filters agree',()=>{
 const student={class:'Class 10th Standard',batchName:'  Maths   Udaan ',academicHomework:{hw:{status:'done'}},academicSyllabus:[{name:'Algebra',status:'completed'},{name:'Geometry',status:'in-progress'}]};
 const h={id:'hw',title:'Maths',targetClass:'10',targetBatch:'maths udaan',recipientEmails:['sample@example.test'],dueDate:'2026-12-28'};
 assert.equal(matchesAcademicTarget(h,student),true);
 assert.equal(homeworkRecipient(h,'sample@example.test',student),true);
 assert.equal(homeworkRecipient(h,'other@example.test',student),false);
 assert.equal(homeworkRecipient(h,'sample@example.test',{...student,class:'9'}),false);
 assert.equal(homeworkRecipient(h,'sample@example.test',{...student,studentStatus:'Inactive'}),false);
 assert.equal(matchesAcademicTarget({targetBatch:'other'},student),false);
 assert.equal(homeworkSummary(h,[{id:'sample@example.test',data:student}]).done,1);
 assert.equal(homeworkView([h],student,'2026-12-29','done').done,1);
 assert.equal(homeworkView([h],student,'2026-12-29','overdue').rows.length,0);
 assert.equal(syllabusStats(student.academicSyllabus).percent,50);
 assert.equal(searchResources([{title:'Light',subject:'Physics'}],'physics').length,1);
});

test('Hard-copy, absent and published online result records survive manual marks',()=>{
 const p={id:'online-1',title:'Algebra',maxScore:100,recipientIds:['one','two','three'],offlineMarksByStudent:{two:75}};
 const ranked=rankPlan(planPaper(p,[{studentId:'one',score:90,ready:true}]),true);
 assert.deepEqual(ranked.map(x=>[x.kind,x.rank]),[['online',1],['offline',2],['absent',3]]);
 const online={testId:p.id,name:'Algebra',date:'2026-12-29',score:90,max:100,rank:1,size:3,extra:{published:true}};
 const absent={testId:'online-2',name:'Algebra',date:'2026-12-29',score:0,max:100,absent:true};
 const offline={testId:'online-3',name:'Algebra',date:'2026-12-29',score:75,max:100,offline:true};
 const raw=[online,absent,offline,{name:'Algebra',date:'29 Dec 2026',score:50,max:100},{name:'Legacy record',extra:'keep'}];
 const saved=upsertManualScore(raw,{name:'Algebra',date:'29/12/2026',score:80,max:100});
 assert.deepEqual(saved.slice(0,4),[online,absent,offline,raw[4]]);
 assert.equal(saved.length,5);
 const normalized=normalizeScoreRecords(saved);
 assert.equal(normalized.length,4);
 assert.deepEqual(normalized.find(x=>x.testId==='online-1').extra,{published:true});
 assert.equal(normalized.find(x=>x.testId==='online-2').absent,true);
 assert.equal(normalized.find(x=>x.testId==='online-3').offline,true);
 assert.equal(normalized.find(x=>!x.testId).score,80);
 assert.throws(()=>upsertManualScore(raw,{name:'Bad',date:'2026-12-29',score:101,max:100}));
});

test('Fee privacy and admission lifecycle are compatible with student dashboard',()=>{
 const bill={billing:{startMonth:'2026-11',dueDay:10,monthStatuses:{'2026-11':'Paid','2026-12':'Due'}},monthlyFees:[{monthKey:'2026-11',status:'Due',amount:2000}]};
 const statuses=monthlyFeeStatuses(monthlyBillingRecords(bill,'2026-12-29'));
 assert.deepEqual(statuses,[{month:'December 2026',status:'Due'},{month:'November 2026',status:'Paid'}]);
 assert.equal(statuses.some(x=>'amount' in x),false);
 const app={formType:'admission',status:'Selected',crm:{followupDate:'2026-12-29'}};
 assert.equal(canOnboard(app),true);assert.equal(crmMetrics([app],'2026-12-29').dueToday,1);
 assert.equal(canOnboard({...app,status:'Enrolled',crm:{linkedStudentId:'sample@example.test'}}),false);
 assert.equal(canOnboard({...app,formType:'query'}),false);
});

test('Deployed entry points import shared logic and transaction-backed bulk marks',()=>{
 const admin=readFileSync(new URL('../admin.html',import.meta.url),'utf8'),student=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(admin,/records-integration\.mjs\?v=1/);assert.match(student,/records-integration\.mjs\?v=1/);
 assert.match(admin,/return normalizeAttendanceRecords\(v\)/);assert.match(student,/return normalizeAttendanceRecords\(log\)/);
 assert.match(admin,/runTransaction\(db,async tx=>\{\s*const refs=group\.map/);
 assert.match(admin,/testScores:upsertManualScore\(snapshots\[i\]\.data\(\)\.testScores,item\.entry\)/);
 assert.match(student,/homeworkRecipient\(h,email,data\)/);
 assert.match(student,/Promise\.allSettled\(\[cloudExams/);
});
