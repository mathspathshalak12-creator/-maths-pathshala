// Private ledger, integer paise. Student documents receive only Paid/Due.
import {isMonth,billingStatus} from '../student/billing.mjs?v=manual-month';
const own=(o,k)=>Object.hasOwn(o||{},k);
export function paise(value){
 if(value===null||value===undefined||String(value).trim()===''||!/^\d+(?:\.\d{1,2})?$/.test(String(value).trim()))throw Error('Enter a non-negative rupee amount with up to two decimals.');
 const n=Math.round(Number(value)*100);
 if(!Number.isSafeInteger(n)||n>1000000000)throw Error('Amount is out of range.');
 return n;
}
export function validDate(date,today='9999-12-31'){return /^\d{4}-\d{2}-\d{2}$/.test(date||'')&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date&&date<=today;}
// Prefer a verified ISO date, never assume the date a record was edited.
export function paymentDate(record,today='9999-12-31'){
 const dates=[record?.isoDate,record?.date].filter(d=>validDate(d,today));
 // Conflicting stored dates should be reviewed, not arbitrarily counted as a payment.
 return new Set(dates).size===1?dates[0]:null;
}
export function scheduledDueDate(plan,month){
 if(!isMonth(month)||!isMonth(plan?.startMonth)||month<plan.startMonth||!Number.isInteger(plan.dueDay)||plan.dueDay<1||plan.dueDay>31)return null;
 const [year,m]=month.split('-').map(Number);
 return month+'-'+String(Math.min(plan.dueDay,new Date(Date.UTC(year,m,0)).getUTCDate())).padStart(2,'0');
}
export function displayDate(date){
 return validDate(date)?new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z')):'Date not recorded';
}
export function ledgerTotals(ledger){
 if(!ledger||ledger.version!==1||!Number.isSafeInteger(ledger.charge)||ledger.charge<=0||!Number.isSafeInteger(ledger.discount)||ledger.discount<0||ledger.discount>ledger.charge||!Array.isArray(ledger.entries)||!Array.isArray(ledger.adjustments))throw Error('Invalid fee ledger. No changes made.');
 const ids=new Set();let paid=0;
 for(const e of ledger.entries){if(!e.id||ids.has(e.id)||!Number.isSafeInteger(e.amount)||e.amount<=0||!validDate(e.date,'9999-12-31'))throw Error('Invalid payment entry. No changes made.');ids.add(e.id);paid+=e.amount;}
 const net=ledger.charge-ledger.discount,balance=net-paid;
 if(!Number.isSafeInteger(paid)||balance<0)throw Error('Ledger payments exceed the net fee. No changes made.');
 return {gross:ledger.charge,discount:ledger.discount,net,paid,balance,status:balance===0?'Paid':paid>0?'Partial':'Due'};
}
function currentStatus(student,month,today){
 const b=student.billing||{};
 const record=b.paid?.[month]===true?{status:'Paid'}:(Array.isArray(student.monthlyFees)?student.monthlyFees.find(x=>x?.monthKey===month):null);
 return billingStatus(b,month,record,today);
}
function baseLedger(student,finance,month,today,charge){
 const record=finance.monthRecords?.[month]||finance.payments?.[month];
 const status=currentStatus(student,month,today);
 const savedPaid=record&&(record.status==='Paid'||(!own(finance.monthRecords,month)&&own(finance.payments,month)));
 let entries=[];
 if(status==='Paid'||savedPaid){
  if(status!=='Paid'||!savedPaid)throw Error('Legacy Paid status and private record disagree. Correct the original month first.');
  const amount=paise(record.amount),date=paymentDate(record,today);
  if(amount<=0||!validDate(date,today))throw Error('The previous payment amount or date is missing. Correct the original month first.');
  if(charge<amount)throw Error('Fee cannot be below the recorded previous payment.');
  entries=[{id:'legacy-'+month,amount,date,method:'Legacy',note:'Existing monthly payment preserved'}];
 }
 return {version:1,charge,discount:0,entries,adjustments:[]};
}
export function ledgerPatch(student,finance,month,action,today){
 if(!isMonth(month))throw Error('Select a valid billing month.');
 const existing=finance.ledgers?.[month];
 let ledger;
 if(action.type==='configure'){
  const charge=paise(action.charge),discount=paise(action.discount);
  if(charge<=0||discount>charge)throw Error('Enter a positive fee and a discount no greater than the fee.');
  const reason=String(action.reason||'').trim().slice(0,160);
  ledger=existing||baseLedger(student,finance,month,today,charge);
  ledgerTotals(ledger);
  if((discount!==ledger.discount||charge!==ledger.charge)&&!reason)throw Error('Enter a reason for changing the fee or discount.');
  const changes=charge!==ledger.charge||discount!==ledger.discount||!existing;
  ledger={...ledger,charge,discount,adjustments:changes?[...ledger.adjustments,{date:today,charge,discount,reason:reason||'Ledger opened'}]:ledger.adjustments};
 }else if(action.type==='payment'){
  if(!existing)throw Error('Set up the fee ledger first.');
  const totals=ledgerTotals(existing),amount=paise(action.amount);
  if(!action.id||typeof action.id!=='string')throw Error('Payment ID required.');
  const prior=existing.entries.find(e=>e.id===action.id);
  if(prior){
   if(prior.amount!==amount||prior.date!==action.date||prior.method!==action.method||prior.note!==String(action.note||'').slice(0,160))throw Error('This payment ID is already saved. Refresh before recording another payment.');
   return {finance:{},student:{}};
  }
  if(amount<=0||amount>totals.balance)throw Error('Payment must be positive and cannot exceed the remaining balance.');
  if(!validDate(action.date,today))throw Error('Choose a valid payment date up to today.');
  if(!['Cash','UPI','Bank transfer','Other'].includes(action.method))throw Error('Select a payment method.');
  ledger={...existing,entries:[...existing.entries,{id:action.id,amount,date:action.date,method:action.method,note:String(action.note||'').slice(0,160)}]};
 }else throw Error('Unknown ledger action.');
 const totals=ledgerTotals(ledger),billing=student.billing||{};
 return {finance:{ledgers:{...(finance.ledgers||{}),[month]:ledger}},student:{billing:{...billing,monthStatuses:{...(billing.monthStatuses||{}),[month]:totals.status==='Paid'?'Paid':'Due'}}}};
}
