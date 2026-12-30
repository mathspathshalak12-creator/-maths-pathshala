import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildAccountsMonth,filterAccounts,monthFeePatch} from '../js/admin/accounts-overview.mjs';
const month='2026-12',today='2026-12-30';
const students=[
 {id:'a',data:{name:'Student A',class:'10',batchName:'Rankers',billing:{startMonth:'2026-10',dueDay:5,monthStatuses:{'2026-12':'Paid'}}}},
 {id:'b',data:{name:'Student B',class:'10',batchName:'Rankers',billing:{startMonth:'2026-12',dueDay:5}}},
 {id:'c',data:{name:'Student C',class:'12',billing:{monthStatuses:{'2026-12':'Paid'}}}},
 {id:'d',data:{name:'Student D',class:'11'}}
];
const finance=new Map([
 ['a',{amount:2000,monthRecords:{'2026-12':{amount:2000,status:'Paid',date:'2026-11-30'}},payments:{'2026-12':{amount:2000,date:'2026-12-01'},'2026-11':{amount:1800,date:'2026-12-02'}}}],
 ['b',{amount:2500}],['c',{}]
]);
test('billing month amounts and payment-date cash stay separate; unknown amounts not invented',()=>{
 const {rows,metrics}=buildAccountsMonth(students,finance,month,today);
 assert.deepEqual(metrics,{students:4,paid:2,due:1,other:1,expected:4500,expectedKnown:2,paidAmount:2000,paidAmountKnown:1,dueAmount:2500,dueAmountKnown:1,cashCollected:1800,cashRecords:1});
 assert.equal(rows[2].expected,null);assert.equal(rows[2].actualPaid,null);
 assert.deepEqual(filterAccounts(rows,{status:'Due'}).map(x=>x.id),['b']);
 assert.deepEqual(filterAccounts(rows,{batch:rows[0].batchKey,search:'Rankers'}).map(x=>x.id),['b','a']);
});
test('Paid and Due save to the original status-only student schema and keep existing month history',()=>{
 const student={billing:{startMonth:'2026-11',monthStatuses:{'2026-11':'Paid'}}};
 const previous={monthRecords:{'2026-11':{amount:2000,status:'Paid',date:'2026-11-05'}}};
 const patch=monthFeePatch(student,previous,month,{amount:2200,status:'Paid',date:'2026-12-20'},today);
 assert.deepEqual(patch.student.billing.monthStatuses,{'2026-11':'Paid','2026-12':'Paid'});
 assert.equal(patch.finance.monthRecords['2026-11'].amount,2000);
 assert.equal(patch.finance.monthRecords[month].amount,2200);
 assert.ok(!JSON.stringify(patch.student).includes('2200'));
 const due=monthFeePatch(student,previous,month,{amount:2200,status:'Due',date:'2026-12-20'},today);
 assert.equal(due.student.billing.monthStatuses[month],'Due');assert.equal(due.finance.monthRecords[month].date,'');
 assert.throws(()=>monthFeePatch(student,previous,month,{amount:2200,status:'Paid',date:'2026-12-31'},today));
 assert.throws(()=>monthFeePatch(student,previous,month,{amount:0,status:'Due'},today));
});
test('dashboard preserves existing transaction entrypoint and checks server-authoritative private reads',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('admin.html'),/collections.mjs\?v=accounts-dates/);
 assert.match(read('admin.html'),/css\/accounts.css\?v=4/);
 assert.match(read('js/admin/collections.mjs'),/getDocsFromServer\(collection\(db,'studentFinance'\)\)/);
 assert.match(read('js/admin/collections.mjs'),/transaction.update\(studentRef/);
 assert.match(read('js/admin/collections.mjs'),/amountsVisible=false/);
 assert.match(read('admin.html'),/refreshCollections.reset\(\)/);
});
