const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit', day:'2-digit',
});
export const isMonth = key => typeof key === 'string' && /^[2-9]\d{3}-(0[1-9]|1[0-2])$/.test(key);

export function todayInIndia(now = new Date()) {
  const parts = Object.fromEntries(indiaDate.formatToParts(now).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export function billingStatus(plan, month, existing, today = todayInIndia()) {
  const manual = plan?.monthStatuses?.[month];
  if (manual === 'Paid' || manual === 'Due') return manual;
  const persisted = String(existing?.status || '').trim().toLowerCase();
  if (persisted === 'paid') return 'Paid';
  if (!isMonth(month) || !isMonth(plan?.startMonth) || month < plan.startMonth ||
      !Number.isInteger(plan.dueDay) || plan.dueDay < 1 || plan.dueDay > 31) {
    return ['due', 'overdue', 'unpaid'].includes(persisted) ? 'Due' : '';
  }
  const [year, monthNumber] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const day = String(Math.min(plan.dueDay, last)).padStart(2, '0');
  return today >= month + '-' + day ? 'Due' : '';
}

export function monthlyBillingRecords(data, today = todayInIndia()) {
  const records = new Map();
  for (const row of Array.isArray(data.monthlyFees) ? data.monthlyFees : []) {
    if (isMonth(row?.monthKey)) records.set(row.monthKey, row);
  }
  const billing = data.billing || {};
  for (const [monthKey, paid] of Object.entries(billing.paid || {})) {
    if (isMonth(monthKey) && paid === true) records.set(monthKey, { monthKey, status:'Paid' });
  }
  for (const [monthKey,status] of Object.entries(billing.monthStatuses || {})) {
    if (isMonth(monthKey) && (status === 'Paid' || status === 'Due')) records.set(monthKey, { monthKey, status });
  }
  const latest = today.slice(0, 7);
  if (isMonth(billing.startMonth) && billing.startMonth <= latest) {
    const [year, month] = billing.startMonth.split('-').map(Number);
    for (let counter = year * 12 + month - 1; ; counter++) {
      const monthKey = Math.floor(counter / 12) + '-' + String(counter % 12 + 1).padStart(2,'0');
      if (monthKey > latest) break;
      const status = billingStatus(billing, monthKey, records.get(monthKey), today);
      if (status) records.set(monthKey, { monthKey, status });
      else records.delete(monthKey);
    }
  }
  return [...records.values()];
}
