import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {expenseDocId,expensePatch,expenseSummary,receiptEntries,receiptRef,feeReminder,parentPhone,whatsappDraft,statement,monthlyReportRows,csv} from '../js/admin/accounts-reports.mjs';
import {buildAccountsMonth} from '../js/admin/accounts-overview.mjs';
import {ledgerPatch} from '../js/admin/fee-ledger.mjs';
const month='2026-12',today='2026-12-30';
const action={type:'add',id:'one',amount:'450.25',date:'2026-12-15',category:'Printing',method:'Cash',description:'Practice sheets'};
test('expense document is month-scoped and not public; expenses are validated, idempotent and voided with history',()=>{
 assert.equal(expenseDocId(month),'accounts-expenses-2026-12');assert.throws(()=>expenseDocId('public'));
 let data=expensePatch(null,month,action,today);assert.equal(expenseSummary(data,month).total,45025);
 assert.deepEqual(expensePatch(data,month,action,today),data);
 assert.throws(()=>expensePatch(data,month,{...action,amount:'451'},today));
 for(const changes of [{amount:'0'},{amount:'-1'},{date:'2026-11-30'},{date:'2026-12-31'},{category:'invalid'},{description:''}])assert.throws(()=>expensePatch(data,month,{...action,id:'two',...changes},today));
 data=expensePatch(data,month,{type:'void',id:'one',reason:'Duplicate entry'},today);
 const s=expenseSummary(data,month);assert.equal(s.total,0);assert.equal(s.entries.length,1);assert.equal(s.voidCount,1);assert.equal(s.entries[0].voided.reason,'Duplicate entry');
 assert.throws(()=>expensePatch(data,month,{type:'void',id:'one',reason:'Again'},today));assert.throws(()=>expenseSummary({kind:'other'},month));
});
test('dated payments only produce receipt, stable references survive ledger conversion; discounts do not manufacture receipts',async()=>{
 if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
 const row={id:'sample@example.invalid',status:'Paid',finance:{monthRecords:{[month]:{amount:1000,status:'Paid',date:'2026-12-12'}}}};
 const entry=receiptEntries(row,month,today)[0];assert.equal(entry.amount,100000);assert.equal(entry.method,'Not recorded');
 const ref=await receiptRef(row.id,month,entry);assert.match(ref,/^MP-202612-[A-F0-9]{20}$/);assert.ok(!ref.includes('@'));
 const p=ledgerPatch({billing:{monthStatuses:{[month]:'Paid'}}},row.finance,month,{type:'configure',charge:1000,discount:0,reason:''},today);
 const e2=receiptEntries({...row,finance:{...row.finance,...p.finance}},month,today)[0];assert.equal(await receiptRef(row.id,month,e2),ref);
 assert.equal(receiptEntries({...row,finance:{}},month,today).length,0);
 assert.equal(receiptEntries({...row,status:'Due'},month,today).length,0);
 assert.equal(receiptEntries({...row,finance:{monthRecords:{[month]:{amount:1000,status:'Paid',date:'2026-12-31'}}}},month,today).length,0);
});
test('reminder validates parent contact, includes outstanding only, and opens editable draft',()=>{
 const row={data:{name:'Sample',parentPhone:'+91 98765 43210'},status:'Partial',balance:800};
 const draft=feeReminder(row,month);assert.equal(draft.phone,'919876543210');assert.match(draft.text,/800/);
 assert.equal(feeReminder({...row,status:'Paid'},month),null);
 assert.equal(feeReminder({...row,data:{name:'Sample',parentPhone:'9876543210;123'}},month),null);
 assert.equal(parentPhone('0091 9876543210'),'919876543210');
 assert.equal(parentPhone('1234567890'),null);
 assert.equal(new URL(whatsappDraft(draft.phone,draft.text)).searchParams.get('text'),draft.text);
});
test('report separates billing period and dated money, expenses and cash-flow; safe CSV',()=>{
 const students=[{id:'x',data:{name:'=bad()',class:'10',billing:{monthStatuses:{[month]:'Paid'}}}}];
 const finance=new Map([['x',{monthRecords:{[month]:{status:'Paid',amount:1000,date:'2026-11-30'}}}]]);
 const model=buildAccountsMonth(students,finance,month,today),expenses=expenseSummary(expensePatch(null,month,action,today),month);
 const s=statement(model.metrics,expenses);assert.equal(s.received,0);assert.equal(s.spent,450.25);assert.equal(s.net,-450.25);assert.equal(model.metrics.paidAmount,1000);
 const report=csv(monthlyReportRows(model,expenses,month));assert.ok(report.includes("'=bad()"));assert.ok(report.includes('"-450.25"'));assert.ok(report.includes('not an audited profit statement'));
 assert.equal(statement(model.metrics,null),null);
});
test('admin integrates private server reads, auth reset, and manual receipt and reminder actions',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('js/admin/accounts-extras.mjs'),/getDocFromServer\(doc\(db,'stats',expenseDocId\(month\)\)\)/);
 assert.match(read('js/admin/accounts-extras.mjs'),/runTransaction/);
 assert.match(read('js/admin/accounts-extras.mjs'),/Nothing is sent automatically/);
 assert.match(read('js/admin/collections.mjs'),/function reset\(\)\{extras.reset\(\)/);
 assert.match(read('admin.html'),/id="accounts-extras"/);
});
