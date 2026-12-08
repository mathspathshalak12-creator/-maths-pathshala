import { billingStatus, isMonth, todayInIndia } from '../student/billing.mjs';

export function mountCollections({ db, api, refreshStudents, getStudents }) {
  const { collection, doc, getDoc, getDocs, runTransaction, deleteField } = api;
  const container = document.getElementById('collections-rows');
  const monthInput = document.getElementById('collections-month');
  const message = document.getElementById('collections-message');
  const totals = document.getElementById('collections-totals');
  const dueOnly = document.getElementById('collections-due-only');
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

  async function render() {
    const ticket = ++generation;
    const month = monthInput.value;
    if (!isMonth(month)) return;
    totals.textContent = '';
    container.textContent = 'Loading fee records…';
    try {
      const snapshot = await getDocs(collection(db, 'studentFinance'));
      if (ticket !== generation) return;
      const finances = new Map(snapshot.docs.map(item => [item.id, item.data()]));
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
        const payment = finance.payments?.[month];
        const history = [...(finance.legacyPayments || []), ...(Array.isArray(data.feeHistory) ? data.feeHistory : [])];
        collected += Number(payment?.amount) || 0;
        collected += history.filter(item => item?.isoDate?.slice(0, 7) === month)
          .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        if (status === 'Due') due++;
        if (dueOnly.checked && status !== 'Due') return null;
        title.textContent = [data.name || id, data.batchName, status || (plan.startMonth ? 'Not due' : 'Set up billing'), payment && rupees.format(payment.amount)].filter(Boolean).join(' · ');
        const amount = input('number', 'Monthly amount in rupees', finance.amount);
        amount.min = '1';
        amount.step = '0.01';
        const day = input('number', 'Monthly due day', plan.dueDay);
        day.min = '1';
        day.max = '31';
        const start = input('month', 'Billing start month', plan.startMonth || today.slice(0, 7));
        const save = button('Save plan', async () => {
          const fee = Number(amount.value);
          const dueDay = Number(day.value);
          const startMonth = start.value;
          if (!Number.isFinite(fee) || fee <= 0 || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31 || !isMonth(startMonth)) {
            throw new Error('Enter a positive amount, a due day from 1 to 31 and a start month.');
          }
          await updateStudent(id, current => ({
            finance:{ amount:fee },
            student:{ billing:{ ...(current.billing || {}), dueDay, startMonth } },
          }));
        });
        const paid = button('Mark Paid', async () => {
          await updateStudent(id, (current, saved) => {
            const billing = current.billing || {};
            if (billing.paid?.[month] || saved.payments?.[month] || current.monthlyFees?.some(row => row?.monthKey === month && row.status === 'Paid')) {
              throw new Error('This month is already marked paid.');
            }
            if (!(saved.amount > 0) || !isMonth(billing.startMonth) || month < billing.startMonth || month > todayInIndia().slice(0, 7)) {
              throw new Error('Select an active billing month and save the fee plan first.');
            }
            return {
              finance:{ payments:{ ...(saved.payments || {}), [month]:{ amount:saved.amount, date:todayInIndia() } } },
              student:{ billing:{ ...billing, paid:{ ...(billing.paid || {}), [month]:true } } },
            };
          });
        });
        paid.disabled = status === 'Paid' || !finance.amount || month > today.slice(0, 7);
        row.append(title, amount, day, start, save, paid);
        const historyItems = [...history.map(item => ({ date:item?.date || item?.isoDate, amount:item?.amount })),
          ...Object.entries(finance.payments || {}).map(([billingMonth, item]) => ({
            date:billingMonth + ' · paid ' + item.date, amount:item.amount,
          }))];
        if (historyItems.length) {
          const details = document.createElement('details');
          details.style.gridColumn = '1 / -1';
          const summary = document.createElement('summary');
          summary.textContent = 'Payment history';
          const list = document.createElement('ul');
          for (const item of historyItems) {
            const entry = document.createElement('li');
            entry.textContent = (item.date || 'Date unavailable') + ' · ' + rupees.format(Number(item.amount) || 0);
            list.append(entry);
          }
          details.append(summary, list);
          row.append(details);
        }
        return row;
      }).filter(Boolean);
      totals.textContent = 'Recorded collections for this month: ' + rupees.format(collected) + ' · Students due: ' + due;
      container.replaceChildren(...rows);
      if (!rows.length) container.textContent = dueOnly.checked ? 'No fees due for this month.' : 'No students yet.';
    } catch (error) {
      if (ticket === generation) container.textContent = 'Could not load private fee records. Check Firestore access.';
    }
  }

  monthInput.addEventListener('change', render);
  dueOnly.addEventListener('change', render);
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
