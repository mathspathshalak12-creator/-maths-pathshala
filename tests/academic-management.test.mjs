import assert from 'node:assert/strict';
import {batchKey,activeStudent,parseSyllabus,syllabusText,syllabusStats,homeworkRecipient,homeworkMark,homeworkSummary,homeworkState,safeStudyUrl} from '../js/academic-management.mjs';
const c=parseSyllabus('Mathematics | Real Numbers | completed\nPhysics | Light | in-progress\nPolynomials | not-started');
assert.equal(c[0].subject,'Mathematics');
assert.equal(c[2].name,'Polynomials');
assert.equal(syllabusStats(c).percent,33);
assert.equal(syllabusStats([]).percent,null);
assert.equal(syllabusStats(c).progress,1);
assert.deepEqual(parseSyllabus(syllabusText(c)),c);
assert.throws(()=>parseSyllabus('A | completed\na | completed'));
assert.throws(()=>parseSyllabus('A | incorrect'));
assert.throws(()=>parseSyllabus(''));
assert.equal(parseSyllabus('Polynomials')[0].status,'not-started');
assert.equal(batchKey({class:'Class 10th',batchName:' Rankers  A '}),batchKey({class:'10',batchName:'rankers a'}));
assert.equal(activeStudent({studentStatus:'Inactive'}),false);
const h={id:'h1',recipientEmails:['one@example.test','two@example.test','three@example.test','left@example.test','other@example.test'],targetClass:'10',targetBatch:'Rankers',dueDate:'2026-12-28'};
const rows=[
{id:'one@example.test',data:{class:'10',batchName:'Rankers',academicHomework:{h1:{status:'done'}}}},
{id:'two@example.test',data:{class:'10',batchName:'Rankers',academicHomework:{h1:{status:'not-done'}}}},
{id:'three@example.test',data:{class:'10',batchName:'Rankers'}},
{id:'left@example.test',data:{class:'10',batchName:'Rankers',studentStatus:'Inactive'}},
{id:'other@example.test',data:{class:'9',batchName:'Rankers'}},
{id:'unassigned@example.test',data:{class:'10',batchName:'Rankers'}}
];
assert.equal(homeworkSummary(h,rows).total,3);
assert.equal(homeworkSummary(h,rows).done,1);
assert.equal(homeworkSummary(h,rows).notDone,1);
assert.equal(homeworkSummary(h,rows).unmarked,1);
assert.equal(homeworkRecipient(h,rows[3].id,rows[3].data),false);
assert.equal(homeworkRecipient(h,rows[4].id,rows[4].data),false);
assert.equal(homeworkRecipient(h,rows[5].id,rows[5].data),false);
assert.equal(homeworkMark(rows[2].data,'h1'),'unmarked');
assert.equal(homeworkState(h,rows[0].data,'2026-12-29'),'Done');
assert.equal(homeworkState(h,rows[1].data,'2026-12-29'),'Not done');
assert.equal(homeworkState(h,rows[2].data,'2026-12-29'),'Overdue · not verified');
assert.equal(homeworkState(h,rows[2].data,'2026-12-28'),'Not verified');
const base='https://example.test/site/index.html';
assert.equal(safeStudyUrl('notes/class10.pdf',base),'https://example.test/site/notes/class10.pdf');
assert.equal(safeStudyUrl('https://example.test/a.pdf',base),'https://example.test/a.pdf');
assert.equal(safeStudyUrl('notes/../admin.html',base),'');
assert.equal(safeStudyUrl('javascript:alert(1)',base),'');
assert.equal(safeStudyUrl('//other.test/x',base),'');
assert.equal(safeStudyUrl('https://user:pwd@example.test/x',base),'');
console.log('Academic management: 30 assertions passed');
