export function createExtendExam(React, {doc, collection, getDocsFromServer, runTransaction, Timestamp}) {
  const h = React.createElement;
  return function ExtendExam({db, paper, onChanged}) {
    const [minutes, setMinutes] = React.useState('10');
    const [busy, setBusy] = React.useState(false);
    const [message, setMessage] = React.useState('');
    async function extend() {
      const extra = Number(minutes);
      if (busy || !Number.isSafeInteger(extra) || extra < 1) return;
      setBusy(true);
      try {
        const ref = doc(db, 'sparkTests', paper.id);
        const keys = await getDocsFromServer(collection(ref, 'keys'));
        const update = await runTransaction(db, async tx => {
          const current = (await tx.get(ref)).data();
          const end = current?.endsAt?.toMillis();
          if (!current?.live || current.deleting || current.startsAt?.toMillis() > Date.now() || !(end > Date.now())) throw Error('This exam is no longer live.');
          if (end !== paper.endsAt.toMillis()) throw Error('The schedule changed. Reopen Published Tests to see the latest end time.');
          if (!Array.isArray(current.recipientIds) || !keys.docs.length) throw Error('Could not verify the exam assignments and password settings.');
          const durationMinutes = current.durationMinutes + extra;
          const endsAt = Timestamp.fromMillis(end + extra * 60000);
          const schedule = {durationMinutes, endsAt};
          tx.update(ref, schedule);
          for (const id of new Set(current.recipientIds)) tx.update(doc(db, 'sparkCatalog', id, 'tests', paper.id), schedule);
          for (const key of keys.docs) tx.update(key.ref, {durationMinutes});
          return schedule;
        });
        onChanged(update);
        setMessage('Added ' + extra + ' minutes.');
      } catch (error) { setMessage(error.message || 'Could not extend the exam.'); }
      finally { setBusy(false); }
    }
    const endTime = new Intl.DateTimeFormat('en-IN', {hour:'numeric', minute:'2-digit', timeZone:'Asia/Kolkata'}).format(paper.endsAt.toMillis());
    return h('section', {className:'border rounded p-3 space-y-2'},
      h('strong', null, 'Extend live exam time'),
      h('p', null, 'Current end time: ' + endTime + ' IST'),
      h('label', null, 'Extra minutes ', h('input', {type:'number', min:1, step:1, value:minutes, disabled:busy,
        className:'border rounded p-1', onChange:event=>setMinutes(event.target.value)})),
      h('button', {type:'button', className:'underline font-bold', disabled:busy || !Number.isSafeInteger(Number(minutes)) || Number(minutes)<1, onClick:extend}, 'Add time'),
      h('p', {role:'status'}, message)
    );
  };
}
