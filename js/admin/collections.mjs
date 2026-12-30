import { isMonth, todayInIndia } from '../student/billing.mjs?v=manual-month';

import {buildAccountsMonth,filterAccounts,monthFeePatch} from './accounts-overview.mjs?v=1';

export function mountCollections({ db, api, refreshStudents, getStudents, canRead=()=>true }) {
  const { collection, doc, getDoc, getDocsFromServer, runTransaction, deleteField } = api;
  const container = document.getElementById('collections-rows');
  const monthInput = document.getElementById('collections-month');
  const message = document.getElementById('collections-message');
  const totals = document.getElementById('collections-totals');
  const dueOnly = document.getElementById('collections-due-only');
  const search = document.getElementById('collections-search');
  const statusFilter=document.getElementById('collections-status'),batchFilter=document.getElementById('collections-batch'),amounts=document.getElementById('collections-amounts'),metricsHost=document.getElementById('collections-metrics'),progressHost=document.getElementById('collections-progress'),count=document.getElementById('collections-count');
  let cachedFinances, amountsVisible=false, activeEditor=null, loading=null;
  const node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
  function reset(){generation++;cachedFinances=null;loading=null;amountsVisible=false;activeEditor=null;amounts.textContent='Show amounts';amounts.setAttribute('aria-pressed','false');container.replaceChildren();metricsHost.replaceChildren();progressHost.replaceChildren();totals.textContent='Waiting for verified fee records.';count.textContent='';message.textContent='';}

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
      ['Paid for billing month',amountText(m.paidAmountKnown?m.paidAmount:null),m.paid+' paid · '+m.paidAmountKnown+' amounts recorded','good'],
      ['Due for billing month',amountText(m.dueAmountKnown?m.dueAmount:null),m.due+' due · '+m.dueAmountKnown+' amounts known','due'],
      ['Cash received in month',amountText(m.cashRecords?m.cashCollected:null),m.cashRecords+' dated payment records','neutral']
    ];
    for(const [label,value,detail,tone] of cards){const el=node('div','','acct-metric');el.dataset.tone=tone;el.append(node('span',label),node('strong',value),node('small',detail));metricsHost.append(el);}
    const marked=m.paid+m.due,percent=marked?Math.round(100*m.paid/marked):null;
    progressHost.replaceChildren(node('p',percent===null?'No paid/due status recorded for this month.':'Paid status: '+m.paid+' of '+marked+' marked students ('+percent+'%) · '+m.other+' not set / not yet due'));
    if(marked){const bar=node('progress');bar.max=marked;bar.value=m.paid;bar.setAttribute('aria-label','Students marked paid');progressHost.append(bar);}
    totals.textContent='Totals cover the whole verified roster, not the filtered list. Missing amounts are excluded; cash received uses actual payment dates, not billing month.';
  }
  function refreshBatchOptions(rows){
    const previous=batchFilter.value,groups=new Map(rows.map(r=>[r.batchKey,r.batchLabel]));
    batchFilter.replaceChildren(new Option('All batches',''),...[...groups].sort((a,b)=>a[1].localeCompare(b[1],undefined,{numeric:true})).map(([key,label])=>new Option(label,key)));
    if(groups.has(previous))batchFilter.value=previous;
  }
  async function render(useCache = false) {
    const ticket=++generation,month=monthInput.value;
    if(!canRead()){reset();return;}
    if(!isMonth(month)){container.textContent='Choose a valid billing month.';metricsHost.replaceChildren();progressHost.replaceChildren();return;}
    activeEditor=null;
    try {
      if(!useCache)cachedFinances=null;
      if(!cachedFinances){
        metricsHost.replaceChildren();progressHost.replaceChildren();totals.textContent='Checking private fee records…';container.textContent='Loading fee records…';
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
      displayMetrics(model.metrics);refreshBatchOptions(model.rows);
      const rows=filterAccounts(model.rows,{search:search.value,status:dueOnly.checked?'Due':statusFilter.value,batch:batchFilter.value});
      count.textContent=rows.length+' of '+model.rows.length+' students';
      const elements=rows.map(r=>{
        const {id,data,finance,plan,status,monthRecord,history}=r;
        const row=node('article','','collections-row');
        const main=node('div','','acct-row-main'),name=node('div','','acct-name');
        name.append(node('strong',data.name||id),node('small',r.batchLabel+' · '+(data.studentStatus||'Active')));
        const amountLabel=node('div','','acct-amount');
        amountLabel.append(node('small','Month amount'),node('strong',amountText(r.expected)));
        const badge=node('span',status==='Not set'?'Not set / not yet due':status,'acct-status');badge.dataset.status=status;
        const toggle=node('button','Manage fee','btn btn-secondary btn-small acct-edit');toggle.type='button';toggle.setAttribute('aria-expanded','false');
        const panel=node('div','','acct-editor');panel.hidden=true;
        toggle.addEventListener('click',()=>{
          if(!canRead()||busy)return;
          if(!panel.hidden){panel.hidden=true;toggle.setAttribute('aria-expanded','false');panel.replaceChildren();activeEditor=null;return;}
          if(activeEditor){activeEditor.panel.hidden=true;activeEditor.toggle.setAttribute('aria-expanded','false');activeEditor.panel.replaceChildren();}
          activeEditor={panel,toggle};panel.hidden=false;toggle.setAttribute('aria-expanded','true');drawEditor(panel,r,month,today);
        });
        main.append(name,amountLabel,badge,toggle);row.append(main,panel);return row;
      });
      container.replaceChildren(...elements);
      if(!rows.length)container.textContent='No students match this view.';
    }catch(error){
      if(ticket===generation){cachedFinances=null;metricsHost.replaceChildren();progressHost.replaceChildren();count.textContent='';totals.textContent='Private fee amounts unavailable.';container.textContent='Could not load private fee records. Refresh or check Firestore access.';}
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
        const date = input('date', 'Payment date', monthRecord?.date || today);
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
        const dateLabel = label('Date received',date);
        function syncDate() {
          dateLabel.hidden = statusSelect.value !== 'Paid';
          dateLabel.style.display = dateLabel.hidden ? 'none' : '';
        }
        statusSelect.addEventListener('change',syncDate);
        syncDate();
        fields.append(label('Amount (₹)',recordAmount),label('Status',statusSelect),dateLabel);
        editor.append(fields,button('Save Month',async () => {
          const savedStatus = statusSelect.value;
          const enteredAmount = Number(recordAmount.value);
          const paidOn = date.value;
          const values={amount:enteredAmount,status:savedStatus,date:paidOn};
          monthFeePatch(data,finance,month,values,todayInIndia());
          if(status==='Paid'&&savedStatus==='Due'&&!confirm('Change this paid month to Due? This corrects the current month record.'))return false;
          await updateStudent(id,(current,previous)=>monthFeePatch(current,previous,month,values,todayInIndia()));
        }));
        editor.open=true;row.append(editor);

        const historyItems = [...history.map(item => ({ label:item?.date || item?.isoDate, amount:item?.amount })),
          ...Object.entries(finance.payments || {}).filter(([key]) => !Object.hasOwn(finance.monthRecords || {}, key))
            .map(([key,item]) => ({ label:showMonth(key),amount:item.amount })),
          ...Object.entries(finance.monthRecords || {}).map(([key,item]) => ({ label:showMonth(key)+' · '+(item.status||'Unmarked'),amount:item.amount }))];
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
  monthInput.addEventListener('change', () => render(true));
  dueOnly.addEventListener('change',()=>{statusFilter.value=dueOnly.checked?'Due':'';render(true);});
  statusFilter.addEventListener('change',()=>{dueOnly.checked=statusFilter.value==='Due';render(true);});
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
