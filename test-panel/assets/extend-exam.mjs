import {breakCredit} from '../../js/exams/control-time.mjs';
import {createExamClock} from '../../js/exams/live-time.mjs?v=1';

export function adjustSchedule(current, delta, now, Timestamp) {
  if(current.breaks?.at(-1)?.until>now||current.stopAll)throw Error('Time adjustments require a running test.');
  const end=current.endsAt.toMillis()+delta*60000;
  const durationMinutes=current.durationMinutes+delta;
  if (!Number.isSafeInteger(delta) || !delta || !Number.isFinite(durationMinutes) || durationMinutes<1)
    throw Error('Keep at least one minute of exam duration.');
  if (delta<0) {
    const earliest=current.startsAt?.toMillis?.();
    if (!Number.isFinite(earliest) || Math.min(end-(current.reserveMs||0),earliest+durationMinutes*60000+breakCredit(current,earliest,now))<now+60000)
      throw Error('Cannot reduce time safely. Leave at least one minute for every active student.');
  }
  return {durationMinutes,endsAt:Timestamp.fromMillis(end)};
}

export function createExtendExam(React, {doc, collection, getDocsFromServer, runTransaction, Timestamp}) {
  const h = React.createElement;
  return function ExtendExam({db, paper, onChanged}) {
    const [minutes, setMinutes] = React.useState('10');
    const [busy, setBusy] = React.useState(false);
    const [message, setMessage] = React.useState('');
    async function extend(reduce=false) {
      const extra = Number(minutes);
      if (busy || !Number.isSafeInteger(extra) || extra < 1) return;
      if (reduce && !window.confirm('Reduce time by '+extra+' minutes for all students assigned to this paper? Their timers will change immediately.')) return;
      setBusy(true);
      try {
        const clock=createExamClock();
        if (!await clock.sync() && reduce) throw Error('Could not verify server time. Please retry.');
        const ref = doc(db, 'sparkTests', paper.id);
        const keys = await getDocsFromServer(collection(ref, 'keys'));
        const update = await runTransaction(db, async tx => {
          const current = (await tx.get(ref)).data();
          const end = current?.endsAt?.toMillis();
          if (!current?.live || current.deleting || current.startsAt?.toMillis() > clock.now() || !(end > clock.now())) throw Error('This exam is no longer live.');
          if (end !== paper.endsAt.toMillis()) throw Error('The schedule changed. Reopen Published Tests to see the latest end time.');
          if (!Array.isArray(current.recipientIds) || !keys.docs.length) throw Error('Could not verify the exam assignments and password settings.');
          const schedule=adjustSchedule(current,reduce ? -extra : extra,clock.now(),Timestamp);
          const {durationMinutes}=schedule;
          tx.update(ref, schedule);
          for (const id of new Set(current.recipientIds)) tx.update(doc(db, 'sparkCatalog', id, 'tests', paper.id), schedule);
          for (const key of keys.docs) tx.update(key.ref, {durationMinutes});
          return schedule;
        });
        onChanged(update);
        setMessage((reduce ? 'Removed ' : 'Added ') + extra + ' minutes.');
      } catch (error) { setMessage(error.message || 'Could not adjust the exam.'); }
      finally { setBusy(false); }
    }
    const endTime = new Intl.DateTimeFormat('en-IN', {hour:'numeric', minute:'2-digit', timeZone:'Asia/Kolkata'}).format(paper.endsAt.toMillis());
    return h('section', {className:'border rounded p-3 space-y-2'},
      h('strong', null, 'Adjust live exam time'),
      h('p', null, 'Current end time: ' + endTime + ' IST'),
      h('label', null, 'Minutes ', h('input', {type:'number', min:1, step:1, value:minutes, disabled:busy,
        className:'border rounded p-1', onChange:event=>setMinutes(event.target.value)})),
      h('button', {type:'button', className:'underline font-bold', disabled:busy || !Number.isSafeInteger(Number(minutes)) || Number(minutes)<1, onClick:()=>extend()}, 'Add time'),
      h('button', {type:'button', className:'underline font-bold text-red-700 ml-3', disabled:busy || !Number.isSafeInteger(Number(minutes)) || Number(minutes)<1, onClick:()=>extend(true)}, 'Reduce time'),
      h('p', {role:'status'}, message)
    );
  };
}
