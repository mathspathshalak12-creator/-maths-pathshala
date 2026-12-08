const monthFormat = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export function monthlyFeeStatuses(records) {
  if (!Array.isArray(records)) return [];

  const months = new Map();
  for (const record of records) {
    const key = record?.monthKey;
    if (typeof key !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;

    const status = String(record.status ?? '').trim().toLowerCase();
    if (!['paid', 'due', 'overdue', 'unpaid'].includes(status)) continue;

    months.set(key, {
      month: monthFormat.format(new Date(key + '-01T00:00:00Z')),
      status: status === 'paid' ? 'Paid' : 'Due',
    });
  }

  return [...months.keys()].sort().reverse().map(key => months.get(key));
}

export function renderMonthlyFeeStatus(list, records) {
  const document = list.ownerDocument;
  const months = monthlyFeeStatuses(records);

  if (!months.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No monthly fee records yet.';
    list.replaceChildren(empty);
    return;
  }

  list.replaceChildren(...months.map(({ month, status }) => {
    const row = document.createElement('li');
    const label = document.createElement('span');
    const badge = document.createElement('span');
    label.textContent = month;
    badge.className = status === 'Paid' ? 'att-present' : 'att-absent';
    badge.textContent = status;
    row.append(label, badge);
    return row;
  }));
}
