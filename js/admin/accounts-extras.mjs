import {todayInIndia} from '../student/billing.mjs?v=manual-month';
import {EXPENSE_CATEGORIES,EXPENSE_MODES,expenseDocId,expenseSummary,expensePatch,receiptEntries,receiptRef,feeReminder,whatsappDraft,statement,csv,monthlyReportRows} from './accounts-reports.mjs?v=2';
import {displayDate} from './fee-ledger.mjs?v=2';
const fmt=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n);
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn)=>{const b=el('button',text,'btn btn-secondary btn-small');b.type='button';b.addEventListener('click',fn);return b;};
const label=(text,field)=>{const l=el('label',text);l.append(field);return l;};
const field=(type,value='')=>{const input=el('input');input.type=type;input.value=value;return input;};
const select=values=>{const n=el('select');for(const v of values)n.append(new Option(v,v));return n;};
const monthName=month=>new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
function downloadCSV(name,rows){
 const url=URL.createObjectURL(new Blob([csv(rows)],{type:'text/csv;charset=utf-8'}));
 const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function printDocument(title,sections){
 const win=window.open('','_blank');
 if(!win){alert('Allow pop-ups to open the printable document.');return;}
 win.opener=null;
 const d=win.document;d.title=title;
 const style=d.createElement('style');style.textContent='*{box-sizing:border-box}body{font:15px Arial,sans-serif;color:#162e51;margin:0;background:#f0f4f8}main{max-width:800px;margin:32px auto;background:white;padding:35px;border:1px solid #cdd9e7;border-top:7px solid #1d3c65;border-radius:10px}h1{font-size:28px;margin:0 0 5px}h2{font-size:19px;color:#365474;margin:25px 0 12px}p{line-height:1.5;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;border-bottom:1px solid #dbe3ec;padding:9px 5px;overflow-wrap:anywhere}button{padding:10px 18px;background:#1d3c65;color:#fff;border:0;border-radius:6px;cursor:pointer}small{color:#53647b}@media print{body{background:#fff}main{margin:0;max-width:none;border:none;padding:0}button{display:none}tr{break-inside:avoid}thead{display:table-header-group}}';
 d.head.append(style);
 const make=(tag,text='')=>{const n=d.createElement(tag);n.textContent=text;return n;};
 const main=make('main');const print=make('button','Print / Save as PDF');print.addEventListener('click',()=>win.print());main.append(print,make('h1','Maths Pathshala'),make('h2',title));
 for(const section of sections){
  if(section.title)main.append(make('h2',section.title));
  if(section.text)main.append(make('p',section.text));
  if(section.rows){
   const table=make('table');
   if(section.headers){const h=make('thead'),tr=make('tr');for(const value of section.headers)tr.append(make('th',value));h.append(tr);table.append(h);}
   const body=make('tbody');for(const row of section.rows){const tr=make('tr');for(const value of row)tr.append(make('td',value==null?'—':String(value)));body.append(tr);}table.append(body);main.append(table);
  }
 }
 d.body.replaceChildren(main);
}
export function drawStudentExtras(host,row,month,today,canRead){
 const receipt=el('details');receipt.append(el('summary','Fee receipts'));
 const entries=receiptEntries(row,month,today);
 if(!entries.length)receipt.append(el('p','No verified dated payment for this billing month. A Paid flag alone does not create a receipt.','acct-note'));
 else for(const entry of entries){
  const r=el('div','','acct-extra-line');
  r.append(el('span',displayDate(entry.date)+' · '+fmt(entry.amount/100)+' · '+entry.method));
  // Precompute reference before enabling button: keep popup creation synchronous with click.
  const b=button('Print / PDF receipt',()=>{if(!canRead()||!b.dataset.ref)return;printDocument('Fee payment receipt',[
   {rows:[['Receipt reference',b.dataset.ref],['Student',row.data.name||'Student'],['Class / batch',row.batchLabel],['Billing month',monthName(month)],['Payment received',displayDate(entry.date)],['Payment method',entry.method],['Amount received',fmt(entry.amount/100)]]},
   {text:'Acknowledgement of this recorded payment only. This is not a statement of full settlement. Generated from the current admin payment record.'}
  ]);});b.disabled=true;
  receiptRef(row.id,month,entry).then(ref=>{if(canRead()){b.dataset.ref=ref;b.disabled=false;}}).catch(()=>{b.textContent='Receipt reference unavailable';});
  r.append(b);receipt.append(r);
 }
 host.append(receipt);
 const reminder=feeReminder(row,month);
 if(['Due','Partial'].includes(row.status)){
  const section=el('details');section.append(el('summary','Parent WhatsApp reminder'));
  if(!reminder)section.append(el('p','A valid saved Indian parent mobile number and outstanding fee status are required. Update the parent contact in Student Profile.','acct-note'));
  else {
   const text=el('textarea');text.rows=4;text.value=reminder.text;text.setAttribute('aria-label','Review reminder message');
   section.append(el('p','Review recipient +'+reminder.phone+' and message before opening WhatsApp. Nothing is sent automatically.','acct-note'),text,button('Open WhatsApp draft',()=>{
    if(!canRead())return;const href=whatsappDraft(reminder.phone,text.value);
    if(href&&confirm('Open a draft for the saved parent number +'+reminder.phone+'?'))window.open(href,'_blank','noopener,noreferrer');
   }));
  }host.append(section);
 }
}
export function mountAccountsExtras({db,api,canRead,host}){
 const {doc,getDocFromServer,runTransaction}=api;
 let version=0,cache=new Map(),pending=new Map(),busy=false,current=null,expanded=false,notice='';
 function reset(){version++;cache.clear();pending.clear();current=null;expanded=false;notice='';host.replaceChildren();}
 async function load(month){
  if(cache.has(month))return cache.get(month);
  if(!pending.has(month)){
   const req=getDocFromServer(doc(db,'stats',expenseDocId(month))).then(s=>{
    if(s.metadata?.fromCache||s.metadata?.hasPendingWrites)throw Error('Expenses not verified.');
    return expenseSummary(s.exists()?s.data():null,month);
   });
   pending.set(month,req);void req.finally(()=>{if(pending.get(month)===req)pending.delete(month);}).catch(()=>{});
  }return pending.get(month);
 }
 async function render(model,month,visible,refresh=false){
  if(!canRead()){reset();return;}
  const ticket=++version;if(current?.month!==month){expanded=false;notice='';}current={model,month,visible};if(refresh)cache.delete(month);
  host.replaceChildren(el('p','Checking expense register…','acct-note'));
  try{
   const expenses=await load(month);
   if(ticket!==version||!canRead())return;
   cache.set(month,expenses);draw(model,month,visible,expenses);
  }catch(e){if(ticket===version&&canRead())host.replaceChildren(el('p','Expense register unavailable. Fee records are unaffected. Refresh records and check admin access.','acct-note'),button('Retry expenses',()=>render(model,month,visible,true)));}
 }
 async function write(month,action,error,b){
  if(busy||!canRead()||current?.month!==month)return;
  busy=true;b.disabled=true;error.textContent='';
  try{
   await runTransaction(db,async tx=>{
    const ref=doc(db,'stats',expenseDocId(month)),snap=await tx.get(ref);
    if(!canRead()||current?.month!==month)throw Error('Session or month changed. Try again.');
    const data=snap.exists()?snap.data():null;
    tx.set(ref,expensePatch(data,month,action,todayInIndia()));
   });
   cache.delete(month);pending.delete(month);notice=action.type==='void'?'Expense corrected. History retained.':'Expense saved.';expanded=true;
   if(canRead()&&current?.month===month)await render(current.model,month,current.visible,true);
  }catch(e){if(canRead())error.textContent=e.message||'Expense was not saved.';}
  finally{busy=false;b.disabled=false;}
 }
 function draw(model,month,visible,expenses){
  const summary=statement(model.metrics,expenses),section=el('details');section.className='acct-extra-panel';section.open=expanded;section.addEventListener('toggle',()=>{if(section.isConnected)expanded=section.open;});
  section.append(el('summary','Expenses & monthly accounts report'));if(notice){const status=el('p',notice,'acct-note');status.setAttribute('role','status');section.append(status);}
  const tiles=el('div','','acct-ledger-summary');
  for(const [name,amount] of [['Dated payments received',summary.received],['Recorded expenses',summary.spent],['Recorded cash-flow difference',summary.net]]){
   const cell=el('div');cell.append(el('small',name),el('strong',visible?fmt(amount):'••••'));tiles.append(cell);
  }
  section.append(tiles,el('p','Whole verified roster · '+summary.knownIncomeRecords+' dated payment records and '+summary.expenseCount+' active expense entries. Missing or unallocated amounts may be excluded. Cash-flow difference is not audited profit.','acct-note'));
  const exportBar=el('div','','acct-extra-line');
  exportBar.append(button('Download monthly CSV',()=>{if(canRead()&&current?.month===month&&confirm('Download private monthly accounts for '+monthName(month)+'?'))downloadCSV('Maths-Pathshala-Accounts-'+month+'.csv',monthlyReportRows(model,expenses,month));}),button('Print / PDF report',()=>{if(!canRead()||current?.month!==month)return;
   const r=monthlyReportRows(model,expenses,month);const i=r.findIndex(x=>x[0]==='Student'),j=r.findIndex(x=>x[0]==='Expense date');
   printDocument('Monthly accounts — '+monthName(month),[{title:'Overview (INR)',rows:r.slice(1,i).filter(x=>x.length)},{title:'Student fee register (INR)',headers:r[i],rows:r.slice(i+1,j).filter(x=>x.length)},{title:'Expense register (INR)',headers:r[j],rows:r.slice(j+1)}]);
  }));section.append(exportBar);
  const form=el('details');form.append(el('summary','Record expense'));
  const date=field('date',todayInIndia().startsWith(month+'-')?todayInIndia():month+'-01');date.min=month+'-01';date.max=todayInIndia();
  const amount=field('number');amount.min='0.01';amount.step='0.01';
  const category=select(EXPENSE_CATEGORIES),method=select(EXPENSE_MODES),description=field('text');description.maxLength=160;
  const fields=el('div','','fee-card-fields');fields.append(label('Expense date',date),label('Amount (₹)',amount),label('Category',category),label('Payment mode',method),label('Description / purpose',description));
  const error=el('p','','acct-note');error.setAttribute('role','status');
  const id=crypto.randomUUID();
  const save=button('Save expense',()=>{if(!confirm('Record this expense for '+monthName(month)+'?'))return;write(month,{type:'add',id,date:date.value,amount:amount.value,category:category.value,method:method.value,description:description.value},error,save);});
  form.append(fields,save,error);section.append(form);
  const list=el('details');list.append(el('summary','Expense register ('+expenses.count+' active · '+expenses.voidCount+' corrected)'));
  if(!expenses.entries.length)list.append(el('p','No expenses recorded for this month.','acct-note'));
  for(const e of [...expenses.entries].sort((a,b)=>b.date.localeCompare(a.date))){
   const row=el('div','','acct-extra-line');const info=el('div');info.append(el('strong',e.description),el('small',e.date+' · '+e.category+' · '+e.method+' · '+(visible?fmt(e.amount/100):'••••')+(e.voided?' · Corrected: '+e.voided.reason:'')));
   row.append(info);
   if(!e.voided){const correction=el('div');const status=el('p','','acct-note');const b=button('Correct / void',()=>{if(!canRead())return;const reason=prompt('Reason for voiding this expense (history is retained):');if(reason?.trim())write(month,{type:'void',id:e.id,reason},status,b);});correction.append(b,status);row.append(correction);}
   list.append(row);
  }section.append(list);host.replaceChildren(section);
 }
 return {render,reset};
}
