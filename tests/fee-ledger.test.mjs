import test from 'node:test';
import assert from 'node:assert/strict';
import {ledgerPatch,ledgerTotals,paise} from '../js/admin/fee-ledger.mjs';
import {buildAccountsMonth,filterAccounts,monthFeePatch} from '../js/admin/accounts-overview.mjs';
import {monthlyBillingRecords} from '../js/student/billing.mjs';
const month='2026-12',today='2026-12-30';
const initial={billing:{startMonth:month,dueDay:5,monthStatuses:{'2026-11':'Paid'}}};
const apply=(student,finance,action)=>{const p=ledgerPatch(student,finance,month,action,today);return [{...student,...p.student},{...finance,...p.finance}];};
const config={type:'configure',charge:'2000',discount:'200',reason:'Scholarship'};
const payment=(id,amount,date='2026-12-20')=>({type:'payment',id,amount,date,method:'UPI'});
test('discount and multiple payments yield exact balance, private amounts and Paid only at settlement',()=>{
 let [s,f]=apply(initial,{},config);
 assert.equal(ledgerTotals(f.ledgers[month]).balance,180000);
 [s,f]=apply(s,f,payment('p1','500.25'));
 let t=ledgerTotals(f.ledgers[month]);assert.equal(t.status,'Partial');assert.equal(t.balance,129975);
 assert.equal(monthlyBillingRecords(s,today).find(x=>x.monthKey===month).status,'Due');
 assert.equal(s.billing.monthStatuses['2026-11'],'Paid');
 assert.ok(!JSON.stringify(s).includes('500'));
 const {rows,metrics}=buildAccountsMonth([{id:'x',data:s}],new Map([['x',f]]),month,today);
 assert.equal(metrics.paidAmount,500.25);assert.equal(metrics.dueAmount,1299.75);assert.equal(metrics.expected,1800);assert.equal(metrics.discounts,200);assert.equal(metrics.cashCollected,500.25);assert.equal(metrics.partial,1);
 assert.equal(filterAccounts(rows,{status:'Outstanding'}).length,1);assert.equal(filterAccounts(rows,{status:'Partial'}).length,1);
 [s,f]=apply(s,f,payment('p2','1299.75'));
 assert.equal(ledgerTotals(f.ledgers[month]).status,'Paid');
 assert.equal(s.billing.monthStatuses[month],'Paid');
 assert.equal(f.ledgers[month].entries.length,2);
});
test('preserves legacy paid payment and counts it once in cash-date totals',()=>{
 const s={billing:{monthStatuses:{[month]:'Paid'}}},f={monthRecords:{[month]:{status:'Paid',amount:1000,date:'2026-11-30'}},payments:{[month]:{amount:1000,date:'2026-12-01'}}};
 let [next,finance]=apply(s,f,{type:'configure',charge:1500,discount:100,reason:'Corrected fee'});
 assert.deepEqual(finance.monthRecords,f.monthRecords);
 assert.equal(ledgerTotals(finance.ledgers[month]).balance,40000);
 assert.equal(buildAccountsMonth([{id:'x',data:next}],new Map([['x',finance]]),'2026-11',today).metrics.cashCollected,1000);
 assert.equal(buildAccountsMonth([{id:'x',data:next}],new Map([['x',finance]]),month,today).metrics.cashCollected,0);
 assert.throws(()=>apply(s,{},config),/disagree/);
 assert.throws(()=>monthFeePatch(next,finance,month,{amount:1500,status:'Paid',date:today},today),/ledger/);
});
test('blocks overpayment, bad dates, invalid fees, duplicate payment and destructive adjustments',()=>{
 let [s,f]=apply(initial,{},config);
 [s,f]=apply(s,f,payment('p1','500'));
 const dup=ledgerPatch(s,f,month,payment('p1','500'),today);assert.deepEqual(dup,{finance:{},student:{}});
 for(const a of [payment('p2','1300.01'),payment('p2','-1'),payment('p2','1.005'),payment('p2','20','2026-12-31'),payment('p2','20','2026-02-30'),{type:'configure',charge:1000,discount:600,reason:'bad'},{type:'configure',charge:2000,discount:1000,reason:''}])assert.throws(()=>apply(s,f,a));
 assert.throws(()=>paise(''));assert.throws(()=>paise('1e3'));
});
test('full discount is settled without making up a cash payment',()=>{
 const [s,f]=apply(initial,{}, {type:'configure',charge:1000,discount:1000,reason:'Full scholarship'});
 assert.equal(s.billing.monthStatuses[month],'Paid');assert.equal(ledgerTotals(f.ledgers[month]).paid,0);
 assert.equal(buildAccountsMonth([{id:'x',data:s}],new Map([['x',f]]),month,today).metrics.cashCollected,0);
});
