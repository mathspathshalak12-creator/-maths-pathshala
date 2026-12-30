// Receipts and reports derive only from verified private records. No network sending.
import {isMonth} from '../student/billing.mjs?v=manual-month';
import {ledgerTotals,paise} from './fee-ledger.mjs?v=1';
export const EXPENSE_CATEGORIES=['Rent','Utilities','Teaching material','Printing','Marketing','Staff','Maintenance','Other'];
export const EXPENSE_MODES=['Cash','UPI','Bank transfer','Other'];
export const expenseDocId=month=>{if(!isMonth(month))throw Error('Invalid accounting month.');return 'accounts-expenses-'+month;};
const own=(o,k)=>Object.hasOwn(o||{},k);
export const validDate=(date,today='9999-12-31')=>/^\d{4}-\d{2}-\d{2}$/.test(date||'')&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date&&date<=today;
const monthLabel=month=>new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
const rupees=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n);
function positive(value){try{const n=paise(value);return n>0?n:null;}catch{return null;}}
export function expenseSummary(data,month){
 expenseDocId(month);
 if(data==null)return {entries:[],total:0,count:0,voidCount:0};
 if(data.kind!=='maths-pathshala-expenses-v1'||data.month!==month||!Array.isArray(data.entries))throw Error('Expense record format invalid. No changes made.');
 const ids=new Set();let total=0,count=0,voidCount=0;
 for(const e of data.entries){
  if(!e.id||ids.has(e.id)||!Number.isSafeInteger(e.amount)||e.amount<=0||!validDate(e.date)||!e.date.startsWith(month+'-')||!EXPENSE_CATEGORIES.includes(e.category)||!EXPENSE_MODES.includes(e.method)||typeof e.description!=='string')throw Error('Invalid expense entry.');
  ids.add(e.id);
  if(e.voided){if(!e.voided.reason||!validDate(e.voided.date))throw Error('Invalid expense correction.');voidCount++;}
  else {total+=e.amount;count++;}
 }
 if(!Number.isSafeInteger(total))throw Error('Expense total out of range.');
 return {entries:data.entries,total,count,voidCount};
}
export function expensePatch(data,month,action,today){
 const current=expenseSummary(data,month);
 let entries=current.entries;
 if(action.type==='add'){
  const amount=paise(action.amount),description=String(action.description||'').trim().slice(0,160);
  if(amount<=0||!action.id||!description||!EXPENSE_CATEGORIES.includes(action.category)||!EXPENSE_MODES.includes(action.method)||!validDate(action.date,today)||!action.date.startsWith(month+'-'))throw Error('Enter an amount, description, category, mode and valid date in this month.');
  const entry={id:action.id,amount,date:action.date,description,category:action.category,method:action.method};
  const previous=entries.find(e=>e.id===entry.id);
  if(previous){if(!Object.entries(entry).every(([k,v])=>previous[k]===v))throw Error('Expense ID already recorded. Refresh before retrying.');return data;}
  entries=[...entries,entry];
 }else if(action.type==='void'){
  const reason=String(action.reason||'').trim().slice(0,160);
  if(!reason||!entries.some(e=>e.id===action.id&&!e.voided))throw Error('Select an active expense and enter a correction reason.');
  entries=entries.map(e=>e.id===action.id?{...e,voided:{date:today,reason}}:e);
 }else throw Error('Unknown expense action.');
 return {kind:'maths-pathshala-expenses-v1',month,entries};
}
// Existing monthly payment sources are mutually exclusive; ledger migration is not a new payment.
export function receiptEntries(row,month,today){
 if(!isMonth(month))return [];
 const finance=row.finance||{},ledger=finance.ledgers?.[month];
 if(ledger){ledgerTotals(ledger);return ledger.entries.filter(e=>validDate(e.date,today)).map(e=>({...e,source:e.id.startsWith('legacy-')?'monthly':'ledger'}));}
 const p=finance.monthRecords?.[month]||finance.payments?.[month];
 const paid=p&&(p.status==='Paid'||(!own(finance.monthRecords,month)&&own(finance.payments,month)));
 const amount=positive(p?.amount),date=p?.date||p?.isoDate;
 return row.status==='Paid'&&paid&&amount!==null&&validDate(date,today)?[{id:'legacy-'+month,source:'monthly',amount,date,method:'Not recorded'}]:[];
}
export async function receiptRef(studentId,month,entry){
 const raw=JSON.stringify([studentId,month,entry.id]);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
 return 'MP-'+month.replace('-','')+'-'+Array.from(new Uint8Array(bytes).slice(0,10),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
}
export function parentPhone(raw){
 const p=String(raw||'').trim();
 if(!/^(?:\+|00)?[\d\s()\-]+$/.test(p))return null;
 const digits=p.replace(/\D/g,'');
 const local=digits.length===10?digits:digits.length===12&&digits.startsWith('91')?digits.slice(2):digits.length===14&&digits.startsWith('0091')?digits.slice(4):null;
 return local&&/^[6-9]\d{9}$/.test(local)?'91'+local:null;
}
export function feeReminder(row,month){
 const phone=parentPhone(row.data?.parentPhone);
 if(!phone||!['Due','Partial'].includes(row.status)||!isMonth(month))return null;
 const name=String(row.data?.name||'your child').trim();
 const balance=row.balance;
 if(balance!==null&&(!Number.isFinite(balance)||balance<=0))return null;
 const amount=balance===null?'The outstanding amount can be confirmed with the office.':'Outstanding fee: '+rupees(balance)+'.';
 return {phone,text:'Dear Parent/Guardian, this is a friendly reminder from Maths Pathshala regarding '+name+'’s '+monthLabel(month)+' tuition fee. '+amount+' Please contact us if you have already paid or need assistance. Thank you. — Maths Pathshala'};
}
export const whatsappDraft=(phone,text)=>/^91[6-9]\d{9}$/.test(phone)&&String(text).trim()?'https://wa.me/'+phone+'?text='+encodeURIComponent(String(text)):null;
export function statement(metrics,expenses){
 if(!expenses)return null;
 const received=metrics.cashCollected,spent=expenses.total/100;
 return {received,spent,net:Math.round((received-spent)*100)/100,knownIncomeRecords:metrics.cashRecords,expenseCount:expenses.count};
}
// Quote every CSV field; stop spreadsheet formula injection in user-authored cells.
export function csv(rows){
 return '\uFEFF'+rows.map(row=>row.map(value=>{
  let s=value==null?'':String(value);
  if(typeof value!=='number'&&/^[\s]*[=+\-@\t\r\n]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
 }).join(',')).join('\r\n');
}
export function monthlyReportRows(model,expenses,month){
 const m=model.metrics,s=statement(m,expenses);
 if(!s)throw Error('Expense data not verified.');
 return [['Maths Pathshala — monthly accounts',month],['Net fees expected (known amounts)',m.expected],['Billing-month received (known amounts)',m.paidAmount],['Billing-month outstanding (known amounts)',m.dueAmount],['Discounts',m.discounts||0],['Dated payments received',s.received],['Recorded expenses',s.spent],['Recorded cash-flow difference',s.net],['Note','Known dated payments only; not an audited profit statement. Missing values are excluded.'],[],['Student','Class / batch','Status','Net fee (INR)','Paid amount (INR)','Due balance (INR)'],...model.rows.map(r=>[r.data.name||'Unnamed',r.batchLabel,r.status,r.expected,r.actualPaid,r.balance]),[],['Expense date','Category','Description','Method','Amount (INR)','Status / correction'],...expenses.entries.map(e=>[e.date,e.category,e.description,e.method,e.amount/100,e.voided?'Voided: '+e.voided.reason:'Recorded'])];
}
