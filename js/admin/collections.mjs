import { billingStatus, isMonth, todayInIndia } from '../student/billing.mjs?v=manual-month';

export function mountCollections({ db, api, refreshStudents, getStudents }) {
  const { collection, doc, getDoc, getDocs, runTransaction, deleteField } = api;
  const container = document.getElementById('collections-rows');
  const monthInput = document.getElementById('collections-month');
  const message = document.getElementById('collections-message');
  const totals = document.getElementById('collections-totals');
  const dueOnly = document.getElementById('collections-due-only');
  const search = document.getElementById('collections-search');
  let cachedFinances;
  const rupees = new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR' });
  monthInput.value = todayInIndia().slice(0, 7);
  let busy = false;
  let generation = 0;

  async function operation(action) {
    if (busy) return;
    busy = true;
    message.textContent = '';
    try {
      await action();
      message.textContent = 'Saved.';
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
    element.addEventListener('click', () => operation(action));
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

  async function render(useCache = false) {
    const ticket = ++generation;
    const month = monthInput.value;
    if (!isMonth(month)) return;
    totals.textContent = '';
    container.textContent = 'Loading fee records…';
    try {
      if (!useCache || !cachedFinances) {
        const snapshot = await getDocs(collection(db, 'studentFinance'));
        if (ticket !== generation) return;
        cachedFinances = new Map(snapshot.docs.map(item => [item.id,item.data()]));
      }
      const finances = cachedFinances;
      const term = search.value.trim().toLowerCase();
      const today = todayInIndia();
      let collected = 0;
      let due = 0;
      const rows = getStudents().map(({ id, data }) => {
        const finance = finances.get(id) || {};
        const plan = data.billing || {};
        const record = plan.paid?.[month] ? { status:'Paid' } : data.monthlyFees?.find(row => row?.monthKey === month);
        const status = billingStatus(plan, month, record, today);
        const row = document.createElement('div');
        row.className = 'collections-row';
        const title = document.createElement('strong');
        const monthRecord = finance.monthRecords?.[month] || finance.payments?.[month];
        const payments = Object.entries(finance.payments || {})
          .filter(([key]) => !Object.hasOwn(finance.monthRecords || {}, key))
          .concat(Object.entries(finance.monthRecords || {}).filter(([,item]) => item.status === 'Paid'));
        const history = [...(finance.legacyPayments || []), ...(Array.isArray(data.feeHistory) ? data.feeHistory : [])];
        collected += payments.map(([,item]) => item).filter(item => item?.date?.slice(0, 7) === month)
          .reduce((sum,item) => sum + (Number(item.amount) || 0),0);
        collected += history.filter(item => item?.isoDate?.slice(0, 7) === month)
          .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        if (status === 'Due') due++;
        if ((dueOnly.checked && status !== 'Due') || ![data.name,id,data.batchName].join(' ').toLowerCase().includes(term)) return null;
        title.textContent = [data.name || id, data.batchName].filter(Boolean).join(' · ');
        const monthly = document.createElement('p');
        monthly.textContent = showMonth(month) + ' · ' + (status || (plan.startMonth ? 'Not due' : 'No monthly status recorded'));
        if (monthRecord) monthly.textContent += ' · ' + rupees.format(monthRecord.amount);
        row.append(title, monthly);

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
        statusSelect.value = status;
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
          if (!['Paid','Due'].includes(savedStatus) || !Number.isFinite(enteredAmount) || enteredAmount <= 0) {
            throw new Error('Enter the amount and choose Paid or Unpaid / Due.');
          }
          if (savedStatus === 'Paid' && (!paidOn || paidOn > todayInIndia())) {
            throw new Error('Choose a payment date up to today.');
          }
          await updateStudent(id,(current,previous) => {
            const billing = current.billing || {};
            const saved = { amount:enteredAmount, status:savedStatus, date:savedStatus === 'Paid' ? paidOn : '' };
            return {
              finance:{ monthRecords:{ ...(previous.monthRecords || {}), [month]:saved } },
              student:{ billing:{ ...billing, monthStatuses:{ ...(billing.monthStatuses || {}), [month]:savedStatus } } },
            };
          });
        }));
        row.append(editor);

        const historyItems = [...history.map(item => ({ label:item?.date || item?.isoDate, amount:item?.amount })),
          ...Object.entries(finance.payments || {}).filter(([key]) => !Object.hasOwn(finance.monthRecords || {}, key))
            .map(([key,item]) => ({ label:showMonth(key),amount:item.amount })),
          ...Object.entries(finance.monthRecords || {}).map(([key,item]) => ({ label:showMonth(key),amount:item.amount }))];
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
        return row;
      }).filter(Boolean);
      totals.textContent = 'Recorded collections for this month: ' + rupees.format(collected) + ' · Students due: ' + due;
      container.replaceChildren(...rows);
      if (!rows.length) container.textContent = 'No students match this view.';
    } catch (error) {
      if (ticket === generation) container.textContent = 'Could not load private fee records. Check Firestore access.';
    }
  }

  monthInput.addEventListener('change', () => render(true));
  dueOnly.addEventListener('change', () => render(true));
  search.addEventListener('input', () => render(true));
  document.getElementById('collections-migrate').addEventListener('click', () => operation(async () => {
    for (const { id } of getStudents()) {
      const snapshot = await getDoc(doc(db, 'students', id));
      if (snapshot.exists() && Object.hasOwn(snapshot.data(), 'feeHistory')) {
        await updateStudent(id, () => ({ finance:{}, student:{} }));
      }
    }
  }));
  return render;
}
