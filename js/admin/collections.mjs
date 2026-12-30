import { isMonth, todayInIndia } from '../student/billing.mjs?v=manual-month';

import {buildAccountsMonth,filterAccounts,monthFeePatch} from './accounts-overview.mjs?v=3';

import {ledgerPatch,paymentDate,displayDate} from './fee-ledger.mjs?v=2';

import {mountAccountsExtras,drawStudentExtras} from './accounts-extras.mjs?v=2';

export function mountCollections({ db, api, refreshStudents, getStudents, canRead=()=>true }) {
  const { collection, doc, getDoc, getDocsFromServer, runTransaction, deleteField } = api;
  const container = document.getElementById('collections-rows');
  const monthInput = document.getElementById('collections-month');
  const message = document.getElementById('collections-message');
  const totals = document.getElementById('collections-totals');
  const dueOnly = document.getElementById('collections-due-only');
  const search = document.getElementById('collections-search');
  const statusFilter=document.getElementById('collections-status'),batchFilter=document.getElementById('collections-batch'),amounts=document.getElementById('collections-amounts'),metricsHost=document.getElementById('collections-metrics'),progressHost=document.getElementById('collections-progress'),count=document.getElementById('collections-count');
  const extras=mountAccountsExtras({db,api,canRead,host:document.getElementById('accounts-extras')});
  let cachedFinances, amountsVisible=false, activeEditor=null, loading=null;
  const node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
  function reset(){extras.reset();generation++;cachedFinances=null;loading=null;amountsVisible=false;activeEditor=null;amounts.textContent='Show amounts';amounts.setAttribute('aria-pressed','false');container.replaceChildren();metricsHost.replaceChildren();progressHost.replaceChildren();totals.textContent='Waiting for verified fee records.';count.textContent='';message.textContent='';}

  const rupees = new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR' });
  monthInput.value = todayInIndia().slice(0, 7);
  let busy = false;
  let generation = 0;

  async function operation(action) {
    if (busy || !canRead()) return;
    busy = true;
    message.textContent = '';
    try {
      const result=await action();
      if(result===false||!canRead())return;
      message.textContent = 'Saved.';
      cachedFinances=null;
      await refreshStudents();
    } catch (error) {
      message.textContent = error.message || 'Could not complete the request.';
    } finally {
      busy = false;
    }
  }

  function updateStudent(id, callback) {
    const studentRef = doc(db, 'students', id);
    const financeRef = doc(db, 'studentFinance', id);
    return runTransaction(db, async transaction => {
      const student = await transaction.get(studentRef);
      const finance = await transaction.get(financeRef);
      if(!canRead())throw Error('Admin session or roster changed. Refresh first.');
      if (!student.exists()) throw new Error('Student record is unavailable.');
      const data = student.data();
      const privateData = finance.data() || {};
      const legacyPayments = Array.isArray(data.feeHistory) ? data.feeHistory : [];
      const history = [...(privateData.legacyPayments || []), ...legacyPayments];
      const changes = callback(data, privateData);
      transaction.set(financeRef, { ...changes.finance, legacyPayments:history }, { merge:true });
      transaction.update(studentRef, { ...changes.student, feeHistory:deleteField() });
    });
  }

  function input(type, label, value) {
    const element = document.createElement('input');
    element.type = type;
    element.setAttribute('aria-label', label);
    element.title = label;
    element.value = value ?? '';
    return element;
  }

  function button(label, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'btn btn-small';
    element.textContent = label;
    element.addEventListener('click', async()=>{if(busy)return;element.disabled=true;try{await operation(action);}finally{element.disabled=false;}});
    return element;
  }

  function label(text, control) {
    const element = document.createElement('label');
    element.textContent = text;
    element.append(control);
    return element;
  }

  function details(label) {
    const element = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = label;
    element.append(summary);
    return element;
  }

  const monthName = new Intl.DateTimeFormat('en-IN', { month:'long', year:'numeric', timeZone:'UTC' });
  const showMonth = key => isMonth(key) ? monthName.format(new Date(key + '-01T00:00:00Z')) : key;

  function amountText(value){return !amountsVisible?'••••':value===null?'—':rupees.format(value);}
  function displayMetrics(m){
    metricsHost.replaceChildren();
    const cards=[
      ['Expected fees',amountText(m.expectedKnown?m.expected:null),m.expectedKnown+' / '+m.students+' amounts known','neutral'],
      ['Received for billing month',amountText(m.paidAmountKnown?m.paidAmount:null),m.paid+' settled · '+(m.partial||0)+' partial · '+m.paidAmountKnown+' amounts recorded','good'],
      ['Due for billing month',amountText(m.dueAmountKnown?m.dueAmount:null),m.due+' outstanding (includes partial) · '+m.dueAmountKnown+' balances known','due'],
      ['Payments received in month',amountText(m.cashRecords?m.cashCollected:null),m.cashRecords+' dated payment records','neutral'],
      ['Discounts',amountText(m.discounts??0),'Included in net expected fees','neutral']
    ];
    for(const [label,value,detail,tone] of cards){const el=node('div','','acct-metric');el.dataset.tone=tone;el.append(node('span',label),node('strong',value),node('small',detail));metricsHost.append(el);}
    const marked=m.paid+m.due,percent=marked?Math.round(100*m.paid/marked):null;
    progressHost.replaceChildren(node('p',percent===null?'No paid/due status recorded for this month.':'Paid status: '+m.paid+' of '+marked+' marked students ('+percent+'%) · '+m.other+' not set / not yet due'));
    if(marked){const bar=node('progress');bar.max=marked;bar.value=m.paid;bar.setAttribute('aria-label','Students marked paid');progressHost.append(bar);}
    totals.textContent='Net expected fees include ledger discounts. Totals cover the whole verified roster, not the filtered list. Missing amounts are excluded; payments received use actual payment dates, not billing month.';
  }
  function refreshBatchOptions(rows){
    const previous=batchFilter.value,groups=new Map(rows.map(r=>[r.batchKey,r.batchLabel]));
    batchFilter.replaceChildren(new Option('All batches',''),...[...groups].sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true})).map(([key,label])=>new Option(label,key)));
    if(groups.has(previous))batchFilter.value=previous;
  }
  async function render(useCache = false) {
    const ticket=++generation,month=monthInput.value;
    if(!canRead()){reset();return;}
    if(!isMonth(month)){extras.reset();container.textContent='Choose a valid billing month.';metricsHost.replaceChildren();progressHost.replaceChildren();return;}
    activeEditor=null;
    try {
      if(!useCache)cachedFinances=null;
      if(!cachedFinances){
        extras.reset();metricsHost.replaceChildren();progressHost.replaceChildren();totals.textContent='Checking private fee records…';container.textContent='Loading fee records…';
        if(!loading){
          const pending=getDocsFromServer(collection(db,'studentFinance')).then(snapshot=>{
            if(snapshot.metadata?.fromCache||snapshot.metadata?.hasPendingWrites)throw Error('Private fee records are not verified.');
            return new Map(snapshot.docs.map(item=>[item.id,item.data()]));
          });
          loading=pending;
          void pending.finally(()=>{if(loading===pending)loading=null;}).catch(()=>{});
        }
        const fresh=await loading;
        if(ticket!==generation||!canRead())return;
        cachedFinances=fresh;
      }
      const today=todayInIndia(),model=buildAccountsMonth(getStudents(),cachedFinances,month,today);
      displayMetrics(model.metrics);refreshBatchOptions(model.rows);void extras.render(model,month,amountsVisible,!useCache);
      const rows=filterAccounts(model.rows,{search:search.value,status:dueOnly.checked?'Outstanding':statusFilter.value,batch:batchFilter.value});
      count.textContent=rows.length+' of '+model.rows.length+' students';
      const elements=rows.map(r=>{
        const {id,data,finance,plan,status,monthRecord,history}=r;
        const row=node('article','','collections-row');
        const main=node('div','','acct-row-main'),name=node('div','','acct-name');
        name.append(node('strong',data.name||id),node('small',r.batchLabel+' · '+(data.studentStatus||'Active')));
        const amountLabel=node('div','','acct-amount');
        amountLabel.append(node('small',r.ledger?'Net fee / balance':'Month amount'),node('strong',amountText(r.expected)));if(r.ledger)amountLabel.append(node('small','Remaining: '+amountText(r.balance)));
        const badge=node('span',status==='Not set'?'Not set / not yet due':status,'acct-status');badge.dataset.status=status;
        const dateInfo=node('div','','acct-date-info');dateInfo.append(badge);
        if(r.latestPaymentDate)dateInfo.append(node('small',(r.paymentDates.length>1?'Last received: ':'Received: ')+displayDate(r.latestPaymentDate)));
        else if(status==='Paid')dateInfo.append(node('small',r.ledgerSummary?.net===0?'Settled by discount':'Payment date not recorded'));
        if(r.dueDate&&status!=='Paid')dateInfo.append(node('small','Scheduled due: '+displayDate(r.dueDate)));
        const toggle=node('button','Manage fee','btn btn-secondary btn-small acct-edit');toggle.type='button';toggle.setAttribute('aria-expanded','false');
        const panel=node('div','','acct-editor');panel.hidden=true;
        toggle.addEventListener('click',()=>{
          if(!canRead()||busy)return;
          if(!panel.hidden){panel.hidden=true;toggle.setAttribute('aria-expanded','false');panel.replaceChildren();activeEditor=null;return;}
          if(activeEditor){activeEditor.panel.hidden=true;activeEditor.toggle.setAttribute('aria-expanded','false');activeEditor.panel.replaceChildren();}
          activeEditor={panel,toggle};panel.hidden=false;toggle.setAttribute('aria-expanded','true');drawEditor(panel,r,month,today);
        });
        main.append(name,amountLabel,dateInfo,toggle);row.append(main,panel);return row;
      });
      container.replaceChildren(...elements);
      if(!rows.length)container.textContent='No students match this view.';
    }catch(error){
      if(ticket===generation){extras.reset();cachedFinances=null;metricsHost.replaceChildren();progressHost.replaceChildren();count.textContent='';totals.textContent='Private fee amounts unavailable.';container.textContent='Could not load private fee records. Refresh or check Firestore access.';}
    }
  }
  function drawEditor(row,r,month,today){
    const {id,data,finance,plan,status,monthRecord,history}=r;
        const planPanel = details(plan.startMonth ? 'Edit monthly plan' : 'Set monthly plan (optional)');
        const amount = input('number', 'Monthly amount in rupees', finance.amount);
        amount.min = '1';
        amount.step = '0.01';
        const day = input('number', 'Monthly due day', plan.dueDay);
        day.min = '1';
        day.max = '31';
        const start = input('month', 'Billing start month', plan.startMonth || today.slice(0, 7));
        const planFields = document.createElement('div');
        planFields.className = 'fee-card-fields';
        planFields.append(label('Monthly fee (₹)', amount), label('Due day (1–31)', day), label('Start month', start));
        const save = button('Save Monthly Plan', async () => {
          const fee = Number(amount.value);
          const dueDay = Number(day.value);
          const startMonth = start.value;
          if (!Number.isFinite(fee) || fee <= 0 || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31 || !isMonth(startMonth)) {
            throw new Error('Enter a positive monthly amount, a due day from 1 to 31 and a start month.');
          }
          await updateStudent(id, current => ({
            finance:{ amount:fee },
            student:{ billing:{ ...(current.billing || {}), dueDay, startMonth } },
          }));
        });
        planPanel.append(planFields,save);


        const editor = details('Set or edit this month');
        const recordAmount = input('number', 'Month amount in rupees', monthRecord?.amount ??
          (plan.startMonth && month >= plan.startMonth ? finance.amount : ''));
        recordAmount.min = '0.01';
        recordAmount.step = '0.01';
        const date = input('date', 'Payment date', paymentDate(monthRecord,today)||(status==='Paid'?'':today));
        date.max = today;
        const statusSelect = document.createElement('select');
        statusSelect.setAttribute('aria-label','Month status');
        for (const [value,text] of [['','Choose status'],['Paid','Paid'],['Due','Unpaid / Due']]) {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = text;
          statusSelect.append(option);
        }
        statusSelect.value = ['Paid','Due'].includes(status)?status:'';
        const fields = document.createElement('div');
        fields.className = 'fee-card-fields';
        const dateLabel = label('Actual payment received date',date);
        const dateNote=node('p','Select the day the fee was actually received, not the billing month. If an older Paid record has no verified date, enter its real date before saving.','acct-note');
        function syncDate() {
          dateLabel.hidden = statusSelect.value !== 'Paid';
          dateLabel.style.display = dateLabel.hidden ? 'none' : '';
        }
        statusSelect.addEventListener('change',syncDate);
        syncDate();
        fields.append(label('Amount (₹)',recordAmount),label('Status',statusSelect),dateLabel);
        editor.append(fields,dateNote,button('Save Month',async () => {
          const savedStatus = statusSelect.value;
          const enteredAmount = Number(recordAmount.value);
          const paidOn = date.value;
          const values={amount:enteredAmount,status:savedStatus,date:paidOn};
          monthFeePatch(data,finance,month,values,todayInIndia());
          if(status==='Paid'&&savedStatus==='Due'&&!confirm('Change this paid month to Due? This corrects the current month record.'))return false;
          await updateStudent(id,(current,previous)=>monthFeePatch(current,previous,month,values,todayInIndia()));
        }));
        editor.open=true;if(!r.ledger)row.append(editor);
        drawLedger(row,r,month,today);
        drawStudentExtras(row,r,month,today,canRead);

        const historyItems = [...history.map(item => ({ label:displayDate(paymentDate(item,today))+' · Unallocated legacy payment', amount:item?.amount })),
          ...Object.entries(finance.payments || {}).filter(([key]) => !Object.hasOwn(finance.monthRecords || {}, key)&&!Object.hasOwn(finance.ledgers||{},key))
            .map(([key,item]) => ({ label:showMonth(key)+' · Received: '+displayDate(paymentDate(item,today)),amount:item.amount })),
          ...Object.entries(finance.monthRecords || {}).filter(([key])=>!Object.hasOwn(finance.ledgers||{},key)).map(([key,item]) => ({ label:showMonth(key)+' · '+(item.status||'Unmarked')+(item.status==='Paid'?' · Received: '+displayDate(paymentDate(item,today)):''),amount:item.amount })),...Object.entries(finance.ledgers||{}).flatMap(([key,l])=>l.entries.map(e=>({label:showMonth(key)+' · Received: '+displayDate(paymentDate(e,today))+' · '+e.method,amount:e.amount/100})))];
        const historyPanel = details('Previous records');
        if (historyItems.length) {
          const list = document.createElement('ul');
          for (const item of historyItems) {
            if (!Number.isFinite(Number(item.amount))) continue;
            const entry = document.createElement('li');
            entry.textContent = (item.label || 'Date unavailable') + ' · ' + rupees.format(Number(item.amount));
            list.append(entry);
          }
          historyPanel.append(list);
        } else {
          const empty = document.createElement('p');
          empty.textContent = 'No previous amounts recorded.';
          historyPanel.append(empty);
        }
        row.append(historyPanel,planPanel);
  }
  function drawLedger(row,r,month,today){
    const {id,ledger,ledgerSummary:t}=r;
    const panel=details(ledger?'Fee ledger · '+showMonth(month):'Enable partial payments / discount');
    panel.open=!!ledger;
    if(t){
      const summary=node('div','','acct-ledger-summary');
      for(const [title,value] of [['Gross fee',t.gross],['Discount',t.discount],['Net fee',t.net],['Received',t.paid],['Balance',t.balance]]){
        const cell=node('div');cell.append(node('small',title),node('strong',rupees.format(value/100)));summary.append(cell);
      }
      panel.append(summary,node('p',t.status==='Partial'?'Student portal shows Due until the remaining fee is settled.':t.balance===0?'Month settled.':'Payment outstanding.','acct-note'));
    }else panel.append(node('p','Optional: enable a ledger for this month to track instalments and discounts. Existing verified Paid records are carried forward; original records are retained.','acct-note'));
    const configure=details(ledger?'Edit fee or discount':'Set fee and discount');configure.open=!ledger;
    const charge=input('number','Gross monthly fee',ledger?ledger.charge/100:r.expected??'');
    charge.min='0.01';charge.step='0.01';
    const discount=input('number','Discount in rupees',ledger?ledger.discount/100:0);discount.min='0';discount.step='0.01';
    const reason=input('text','Reason for fee or discount change','');reason.maxLength=160;
    const fields=node('div','','fee-card-fields');fields.append(label('Gross fee (₹)',charge),label('Discount (₹)',discount),label('Reason for adjustment',reason));
    configure.append(fields,button(ledger?'Save adjustment':'Enable ledger',async()=>{
      const action={type:'configure',charge:charge.value,discount:discount.value,reason:reason.value};
      ledgerPatch(r.data,r.finance,month,action,todayInIndia());
      if(!confirm('Save fee and discount for '+showMonth(month)+'? Existing payments will be preserved.'))return false;
      await updateStudent(id,(current,previous)=>ledgerPatch(current,previous,month,action,todayInIndia()));
    }));
    panel.append(configure);
    if(t&&t.balance>0){
      const payment=details('Record payment');payment.open=true;
      const amount=input('number','Payment received in rupees','');amount.min='0.01';amount.max=String(t.balance/100);amount.step='0.01';
      const date=input('date','Payment date',today);date.max=today;
      const method=node('select');method.setAttribute('aria-label','Payment method');for(const value of ['Cash','UPI','Bank transfer','Other'])method.append(new Option(value,value));
      const note=input('text','Optional payment note','');note.maxLength=160;
      const payFields=node('div','','fee-card-fields');payFields.append(label('Amount received (₹)',amount),label('Date received',date),label('Method',method),label('Note / reference (optional)',note));
      const payId=crypto.randomUUID();
      payment.append(payFields,node('p','Use the actual date the money was received. The fee is allocated to '+showMonth(month)+'.','acct-note'),button('Record payment',async()=>{
        const action={type:'payment',id:payId,amount:amount.value,date:date.value,method:method.value,note:note.value};
        ledgerPatch(r.data,r.finance,month,action,todayInIndia());
        if(!confirm('Record money actually received? '+rupees.format(Number(amount.value))))return false;
        await updateStudent(id,(current,previous)=>ledgerPatch(current,previous,month,action,todayInIndia()));
      }));
      const fill=node('button','Fill remaining balance','btn btn-secondary btn-small');fill.type='button';fill.addEventListener('click',()=>{amount.value=String(t.balance/100);});payment.append(fill);
      panel.append(payment);
    }
    if(ledger){
      const log=details('Payment history ('+ledger.entries.length+')');log.open=true;
      const list=node('ul','','acct-ledger-log');
      for(const e of [...ledger.entries].reverse())list.append(node('li',displayDate(e.date)+' · '+e.method+' · '+rupees.format(e.amount/100)+(e.note?' · '+e.note:'')));
      log.append(ledger.entries.length?list:node('p','No payments recorded.'));panel.append(log);
      const audit=details('Fee adjustment history');
      const entries=node('ul','','acct-ledger-log');
      for(const e of [...ledger.adjustments].reverse())entries.append(node('li',e.date+' · Fee '+rupees.format(e.charge/100)+' · Discount '+rupees.format(e.discount/100)+' · '+e.reason));
      audit.append(entries);panel.append(audit);
    }
    row.append(panel);
  }
  monthInput.addEventListener('change', () => render(true));
  dueOnly.addEventListener('change',()=>{statusFilter.value=dueOnly.checked?'Outstanding':'';render(true);});
  statusFilter.addEventListener('change',()=>{dueOnly.checked=statusFilter.value==='Outstanding';render(true);});
  batchFilter.addEventListener('change',()=>render(true));
  search.addEventListener('input',()=>render(true));
  amounts.addEventListener('click',()=>{amountsVisible=!amountsVisible;amounts.textContent=amountsVisible?'Hide amounts':'Show amounts';amounts.setAttribute('aria-pressed',String(amountsVisible));render(true);});
  document.getElementById('collections-clear').addEventListener('click',()=>{search.value='';statusFilter.value='';batchFilter.value='';dueOnly.checked=false;render(true);});
  document.getElementById('collections-refresh').addEventListener('click',()=>{if(!busy)void refreshStudents();});
  document.getElementById('collections-migrate').addEventListener('click', () => {
   if(!canRead()||!confirm('Move legacy payment history into private admin records? Existing monthly records will not be removed.'))return;
   return operation(async () => {
    for (const { id } of getStudents()) {
      const snapshot = await getDoc(doc(db, 'students', id));
      if (snapshot.exists() && Object.hasOwn(snapshot.data(), 'feeHistory')) {
        await updateStudent(id, () => ({ finance:{}, student:{} }));
      }
    }
   });
  });
  render.reset=reset;
  return render;
}
