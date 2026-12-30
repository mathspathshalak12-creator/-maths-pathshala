// Admin-only presentation model. Never write private amounts into student records.
import {billingStatus,isMonth} from '../student/billing.mjs?v=manual-month';
import {ledgerTotals,paymentDate,scheduledDueDate} from './fee-ledger.mjs?v=2';
const money=value=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
const own=(obj,key)=>Object.hasOwn(obj||{},key);
export const accountBatchKey=data=>JSON.stringify([String(data.class||'').trim(),String(data.batchName||'').trim()]);
export const accountBatchLabel=data=>[data.class?'Class '+String(data.class).replace(/^class\s*/i,''):'Class not set',data.batchName||'No batch'].join(' · ');
export function buildAccountsMonth(students,finances,month,today){
 if(!isMonth(month))throw Error('Choose a valid billing month.');
 const metrics={students:0,paid:0,due:0,other:0,expected:0,expectedKnown:0,paidAmount:0,paidAmountKnown:0,dueAmount:0,dueAmountKnown:0,cashCollected:0,cashRecords:0};
 const rows=students.map(({id,data})=>{
  const finance=finances.get(id)||{}, plan=data.billing||{};
  const record=plan.paid?.[month]===true?{status:'Paid'}:(Array.isArray(data.monthlyFees)?data.monthlyFees.find(row=>row?.monthKey===month):null);
  let status=billingStatus(plan,month,record,today)||'Not set';
  const monthRecord=finance.monthRecords?.[month]||finance.payments?.[month]||null;
  const planned=isMonth(plan.startMonth)&&month>=plan.startMonth?money(finance.amount):null;
  const recorded=money(monthRecord?.amount);
  let expected=recorded??planned;
  const savedPaid=monthRecord&&((monthRecord.status==='Paid')||(!own(finance.monthRecords,month)&&own(finance.payments,month)));
  let actualPaid=status==='Paid'&&savedPaid?recorded:null;
  const ledger=finance.ledgers?.[month]||null;
  const ledgerSummary=ledger?ledgerTotals(ledger):null;
  let balance=status==='Due'?expected:null;
  if(ledgerSummary){
   status=ledgerSummary.status;expected=ledgerSummary.net/100;actualPaid=ledgerSummary.paid/100;balance=ledgerSummary.balance/100;
   metrics.partial=(metrics.partial||0)+(status==='Partial'?1:0);metrics.discounts=(metrics.discounts||0)+ledgerSummary.discount/100;
  }
  metrics.students++;
  if(status==='Paid'){metrics.paid++;if(actualPaid!==null){metrics.paidAmount+=actualPaid;metrics.paidAmountKnown++;}}
  else if(status==='Due'||status==='Partial'){metrics.due++;if(balance!==null){metrics.dueAmount+=balance;metrics.dueAmountKnown++;}if(ledgerSummary&&actualPaid>0){metrics.paidAmount+=actualPaid;metrics.paidAmountKnown++;}}
  else metrics.other++;
  if(expected!==null){metrics.expected+=expected;metrics.expectedKnown++;}
  const history=[...(Array.isArray(finance.legacyPayments)?finance.legacyPayments:[]),...(Array.isArray(data.feeHistory)?data.feeHistory:[])];
  const paymentRecords=Object.entries(finance.payments||{}).filter(([key])=>!own(finance.monthRecords,key)&&!own(finance.ledgers,key)).map(([,item])=>item)
   .concat(Object.entries(finance.monthRecords||{}).filter(([key,item])=>!own(finance.ledgers,key)&&item?.status==='Paid').map(([,item])=>item));
  for(const item of [...paymentRecords,...history,...Object.values(finance.ledgers||{}).flatMap(l=>{ledgerTotals(l);return l.entries.map(e=>({...e,amount:e.amount/100}));})]){
   const d=paymentDate(item,today),amount=money(item?.amount);
   if(d?.startsWith(month+'-')&&amount!==null){metrics.cashCollected+=amount;metrics.cashRecords++;}
  }
  const paymentDates=ledger?ledger.entries.map(e=>paymentDate(e,today)).filter(Boolean).sort():status==='Paid'&&savedPaid?[paymentDate(monthRecord,today)].filter(Boolean):[];
  const latestPaymentDate=paymentDates.at(-1)||null;
  return {id,data,finance,plan,status,monthRecord,expected,actualPaid,balance,ledger,ledgerSummary,history,paymentDates,latestPaymentDate,dueDate:scheduledDueDate(plan,month),batchKey:accountBatchKey(data),batchLabel:accountBatchLabel(data)};
 });
 return {rows,metrics};
}
export function filterAccounts(rows,{search='',status='',batch=''}={}){
 const term=String(search).trim().toLowerCase();
 return rows.filter(r=>(!status||r.status===status||(status==='Outstanding'&&['Due','Partial'].includes(r.status)))&&(!batch||r.batchKey===batch)&&(!term||[r.data.name,r.id,r.data.batchName,r.data.class].some(v=>String(v||'').toLowerCase().includes(term))))
  .sort((a,b)=>({Due:0,Partial:1,Paid:2,'Not set':3}[a.status]??3)-({Due:0,Partial:1,Paid:2,'Not set':3}[b.status]??3)||String(a.data.name||a.id).localeCompare(String(b.data.name||b.id),undefined,{sensitivity:'base'}));
}
// Existing transaction schema; public student record receives the status only.
export function monthFeePatch(student,finance,month,{amount,status,date},today){
 if(own(finance.ledgers,month))throw Error('This month uses the ledger. Use its payment or fee controls.');
 if(!isMonth(month)||!['Paid','Due'].includes(status)||money(amount)===null||Number(amount)<=0)throw Error('Enter the amount and choose Paid or Unpaid / Due.');
 if(status==='Paid'&&(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||date>today))throw Error('Choose a valid payment date up to today.');
 const billing=student.billing||{};
 return {finance:{monthRecords:{...(finance.monthRecords||{}),[month]:{amount:Number(amount),status,date:status==='Paid'?date:''}}},student:{billing:{...billing,monthStatuses:{...(billing.monthStatuses||{}),[month]:status}}}};
}
