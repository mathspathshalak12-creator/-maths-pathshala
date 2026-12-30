import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {paymentDate,scheduledDueDate,displayDate,ledgerPatch} from '../js/admin/fee-ledger.mjs';
import {buildAccountsMonth,monthFeePatch} from '../js/admin/accounts-overview.mjs';
import {receiptEntries,monthlyReportRows,expenseSummary} from '../js/admin/accounts-reports.mjs';
const month='2026-12',today='2026-12-30';
test('date aliases, invalid dates, future dates and conflicts never invent receipt date',()=>{
 assert.equal(paymentDate({date:'20 December 2026',isoDate:'2026-12-20'},today),'2026-12-20');
 assert.equal(paymentDate({date:'2026-12-20'},today),'2026-12-20');
 assert.equal(paymentDate({date:'2026-12-20',isoDate:'2026-12-21'},today),null);
 assert.equal(paymentDate({date:'2026-12-31'},today),null);
 assert.equal(paymentDate({date:'2026-02-30'},today),null);
 assert.equal(paymentDate({},today),null);
 assert.equal(displayDate('2026-12-20'),'20 Dec 2026');
 assert.equal(scheduledDueDate({startMonth:'2026-01',dueDay:31},'2026-02'),'2026-02-28');
});
test('actual receipt dates appear in register, receipts and monthly report and not as false future income',()=>{
 const students=[{id:'a',data:{name:'Sample',billing:{startMonth:month,dueDay:5,monthStatuses:{[month]:'Paid'}}}},{id:'b',data:{billing:{monthStatuses:{[month]:'Paid'}}}}];
 const finances=new Map([['a',{monthRecords:{[month]:{status:'Paid',amount:1500,date:'20 Dec 2026',isoDate:'2026-12-20'}},legacyPayments:[{date:'2026-12-31',amount:100},{date:'2026-12-99',amount:500}]}],['b',{monthRecords:{[month]:{status:'Paid',amount:500}}}]]);
 const model=buildAccountsMonth(students,finances,month,today);
 assert.equal(model.rows[0].latestPaymentDate,'2026-12-20');assert.equal(model.rows[0].dueDate,'2026-12-05');assert.equal(model.rows[1].latestPaymentDate,null);
 assert.equal(model.metrics.cashCollected,1500);assert.equal(receiptEntries(model.rows[0],month,today)[0].date,'2026-12-20');assert.equal(receiptEntries(model.rows[1],month,today).length,0);
 const rows=monthlyReportRows(model,expenseSummary(null,month),month);assert.ok(rows.some(r=>r.includes('2026-12-20')&&r.includes('2026-12-05')));
});
test('canonical legacy date survives ledger migration, latest partial payment visible, and missing dates require correction',()=>{
 const s={billing:{monthStatuses:{[month]:'Paid'}}},f={monthRecords:{[month]:{status:'Paid',amount:1000,date:'5 December',isoDate:'2026-12-05'}}};
 const a=ledgerPatch(s,f,month,{type:'configure',charge:2000,discount:0,reason:'Fee correction'},today);
 const sf={...s,...a.student},ff={...f,...a.finance};
 const p=ledgerPatch(sf,ff,month,{type:'payment',id:'second',amount:500,date:'2026-12-20',method:'UPI'},today);
 const model=buildAccountsMonth([{id:'a',data:{...sf,...p.student}}],new Map([['a',{...ff,...p.finance}]]),month,today);
 assert.deepEqual(model.rows[0].paymentDates,['2026-12-05','2026-12-20']);assert.equal(model.rows[0].latestPaymentDate,'2026-12-20');
 assert.equal(model.rows[0].status,'Partial');
 assert.throws(()=>monthFeePatch(s,f,month,{amount:1000,status:'Paid',date:''},today));
});
test('register date fields show saved date and never default existing paid record to today',()=>{
 const s=readFileSync(new URL('../js/admin/collections.mjs',import.meta.url),'utf8');
 assert.match(s,/paymentDate\(monthRecord,today\)\|\|\(status==='Paid'\?'':today\)/);
 assert.match(s,/Last received:/);assert.match(s,/Payment date not recorded/);assert.match(s,/Actual payment received date/);
});
