// Admin-only presentation model. Never write private amounts into student records.
import {billingStatus,isMonth} from '../student/billing.mjs?v=manual-month';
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
  const status=billingStatus(plan,month,record,today)||'Not set';
  const monthRecord=finance.monthRecords?.[month]||finance.payments?.[month]||null;
  const planned=isMonth(plan.startMonth)&&month>=plan.startMonth?money(finance.amount):null;
  const recorded=money(monthRecord?.amount);
  const expected=recorded??planned;
  const actualPaid=status==='Paid'&&monthRecord&&((monthRecord.status==='Paid')||(!own(finance.monthRecords,month)&&own(finance.payments,month)))?recorded:null;
  metrics.students++;
  if(status==='Paid'){metrics.paid++;if(actualPaid!==null){metrics.paidAmount+=actualPaid;metrics.paidAmountKnown++;}}
  else if(status==='Due'){metrics.due++;if(expected!==null){metrics.dueAmount+=expected;metrics.dueAmountKnown++;}}
  else metrics.other++;
  if(expected!==null){metrics.expected+=expected;metrics.expectedKnown++;}
  const history=[...(Array.isArray(finance.legacyPayments)?finance.legacyPayments:[]),...(Array.isArray(data.feeHistory)?data.feeHistory:[])];
  const paymentRecords=Object.entries(finance.payments||{}).filter(([key])=>!own(finance.monthRecords,key)).map(([,item])=>item)
   .concat(Object.values(finance.monthRecords||{}).filter(item=>item?.status==='Paid'));
  for(const item of [...paymentRecords,...history]){
   const d=String(item?.isoDate||item?.date||''),amount=money(item?.amount);
   if(d.startsWith(month+'-')&&amount!==null){metrics.cashCollected+=amount;metrics.cashRecords++;}
  }
  return {id,data,finance,plan,status,monthRecord,expected,actualPaid,history,batchKey:accountBatchKey(data),batchLabel:accountBatchLabel(data)};
 });
 return {rows,metrics};
}
export function filterAccounts(rows,{search='',status='',batch=''}={}){
 const term=String(search).trim().toLowerCase();
 return rows.filter(r=>(!status||r.status===status)&&(!batch||r.batchKey===batch)&&(!term||[r.data.name,r.id,r.data.batchName,r.data.class].some(v=>String(v||'').toLowerCase().includes(term))))
  .sort((a,b)=>({Due:0,Paid:1,'Not set':2}[a.status]??3)-({Due:0,Paid:1,'Not set':2}[b.status]??3)||String(a.data.name||a.id).localeCompare(String(b.data.name||b.id),undefined,{sensitivity:'base'}));
}
// Existing transaction schema; public student record receives the status only.
export function monthFeePatch(student,finance,month,{amount,status,date},today){
 if(!isMonth(month)||!['Paid','Due'].includes(status)||money(amount)===null||Number(amount)<=0)throw Error('Enter the amount and choose Paid or Unpaid / Due.');
 if(status==='Paid'&&(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||date>today))throw Error('Choose a valid payment date up to today.');
 const billing=student.billing||{};
 return {finance:{monthRecords:{...(finance.monthRecords||{}),[month]:{amount:Number(amount),status,date:status==='Paid'?date:''}}},student:{billing:{...billing,monthStatuses:{...(billing.monthStatuses||{}),[month]:status}}}};
}
