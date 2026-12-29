function whatsappNumber(value) {
  const input = String(value ?? '').trim();
  if (!/^[+\d][\d ()-]*$/.test(input)) return '';
  const digits = input.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return '91' + digits;
  if (/^0[6-9]\d{9}$/.test(digits)) return '91' + digits.slice(1);
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  return input.startsWith('+') && /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
}

export function parentResult(paper, profile, id, submitted, absent, offline) {
  const name = profile?.name || id;
  const phone = whatsappNumber(profile?.parentPhone);
  const lines = ['Dear Parent/Guardian,', '', 'Student: ' + name, 'Exam: ' + paper.title];
  const date = paper.startsAt?.toDate?.();
  if (date) lines.push('Exam date: ' + date.toLocaleDateString('en-GB', {timeZone: 'Asia/Kolkata'}));
  let summary;
  if (submitted && Number.isFinite(submitted.score) && Number.isFinite(paper.maxScore)) {
    summary = submitted.score + '/' + paper.maxScore;
    lines.push('Status: Appeared', 'Marks: ' + summary);
    if (paper.maxScore > 0) lines.push('Percentage: ' + Number((100 * submitted.score / paper.maxScore).toFixed(2)) + '%');
    if (submitted.rank > 0) lines.push('Batch rank: ' + submitted.rank + (submitted.rankSize ? ' of ' + submitted.rankSize : ''));
    lines.push('', 'You can review the answer sheet in the Student Test Centre.');
  } else if (!submitted && Number.isFinite(offline?.score) && Number.isFinite(paper.maxScore)) {
    summary=offline.score+'/'+paper.maxScore+' (Hard copy)';
    lines.push('Status: Appeared (hard copy)','Marks: '+offline.score+'/'+paper.maxScore);
    if(paper.maxScore>0)lines.push('Percentage: '+Number((100*offline.score/paper.maxScore).toFixed(2))+'%');
    if(offline.rank>0)lines.push('Rank: '+offline.rank+(offline.rankSize?' of '+offline.rankSize:''));
    lines.push('Marks recorded by the teacher.');
  } else if (!submitted && absent?.score === 0) {
    summary = 'Absent';
    lines.push('Status: Absent', 'No submission was recorded for this exam.');
    if (Number.isFinite(paper.maxScore)) lines.push('Maximum marks: ' + paper.maxScore);
  } else {
    return {id, name, summary: 'Published result unavailable'};
  }
  lines.push('', 'Maths Pathshala');
  const message = lines.join('\n');
  return {id, name, summary, message, url: phone && 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message)};
}

export function makeParentPanel(React, {collection, doc, getDocsFromServer, getDocFromServer}) {
  const h = React.createElement;
  return function ParentPanel({db, paper, busy, initiallyOpen = false}) {
    const [open, setOpen] = React.useState(initiallyOpen);
    const [rows, setRows] = React.useState(null);
    const [error, setError] = React.useState(false);
    React.useEffect(() => {
      if (!open) return;
      let active = true;
      async function load() {
        const attempts = await getDocsFromServer(collection(db, 'sparkTests', paper.id, 'attempts'));
        const submitted = new Map(attempts.docs.map(item => item.data()).filter(item => item.submittedAt).map(item => [item.studentId, item]));
        const ids = [...new Set(paper.recipientIds || [])];
        const results = [];
        for (let i = 0; active && i < ids.length; i += 12) {
          const chunk = await Promise.all(ids.slice(i, i + 12).map(async id => {
            const attempt = submitted.get(id);
            const [profile, catalog] = await Promise.all([
              getDocFromServer(doc(db, 'students', id)),
              attempt ? null : getDocFromServer(doc(db, 'sparkCatalog', id, 'tests', paper.id))
            ]);
            return parentResult(paper, profile.data(), id, attempt, catalog?.data()?.absentResult, catalog?.data()?.offlineResult);
          }));
          results.push(...chunk);
        }
        if (active) setRows(results);
      }
      setRows(null);
      setError(false);
      load().catch(() => { if (active) setError(true); });
      return () => { active = false; };
    }, [open, db, paper.id, paper.resultsReleasedAt]);
    return h('section', {className: 'border rounded p-3 space-y-2'},
      h('button', {type: 'button', className: 'font-bold underline', 'aria-expanded': open, disabled: busy,
        onClick: () => { setRows(null); setOpen(!open); }}, 'Parent Result Messages'),
      open && (error ? h('p', {role: 'alert'}, 'Could not load results. Close and reopen this panel to retry.')
        : rows === null ? h('p', {role: 'status'}, 'Loading published results…')
        : rows.length === 0 ? h('p', null, 'No assigned students found.')
        : rows.map(row => h('div', {key: row.id, className: 'border rounded p-3 space-y-2'},
          h('strong', null, row.name + ' · ' + row.summary),
          row.message && h('details', null, h('summary', null, 'Preview English message'),
            h('p', {style: {whiteSpace: 'pre-line'}}, row.message)),
          row.url && !busy ? h('a', {className: 'font-bold underline', href: row.url, target: '_blank', rel: 'noopener noreferrer'}, 'WhatsApp Parent')
            : row.message && !row.url && h('p', null, 'Add a valid parent WhatsApp number in the student profile.')
        )))
    );
  };
}

export function makeParentDirectory(React, firestore) {
  const h = React.createElement;
  const Panel = makeParentPanel(React, firestore);
  return function ParentDirectory({db}) {
    const [papers, setPapers] = React.useState(null);
    const [error, setError] = React.useState(false);
    const [selected, select] = React.useState('');
    React.useEffect(() => {
      let active = true;
      firestore.getDocsFromServer(firestore.collection(db, 'sparkTests')).then(snapshot => {
        const released = snapshot.docs.map(item => ({...item.data(), id: item.id}))
          .filter(item => item.resultsReleasedAt)
          .sort((a, b) => (b.resultsReleasedAt.toMillis?.() || 0) - (a.resultsReleasedAt.toMillis?.() || 0));
        if (active) {
          setPapers(released);
          select(released[0]?.id || '');
        }
      }).catch(() => { if (active) setError(true); });
      return () => { active = false; };
    }, [db]);
    const paper = papers?.find(item => item.id === selected);
    return h('main', {className: 'mx-auto max-w-3xl p-5 space-y-3'},
      h('a', {href: './', className: 'underline'}, '← Test Panel'),
      h('h1', {className: 'text-2xl font-bold'}, 'Parent Result Messages'),
      error ? h('p', {role: 'alert'}, 'Could not load published results. ', h('a', {href: '?view=parent-results', className: 'underline'}, 'Retry'))
        : papers === null ? h('p', {role: 'status'}, 'Loading exams…')
        : !papers.length ? h('p', null, 'No exam results have been published yet.')
        : h('label', null, 'Published exam ', h('select', {value: selected, onChange: event => select(event.target.value)},
          papers.map(item => h('option', {key: item.id, value: item.id}, item.title)))),
      paper && h(Panel, {key: paper.id, db, paper, initiallyOpen: true})
    );
  };
}
