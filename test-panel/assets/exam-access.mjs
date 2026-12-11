export function createExamAccess(React, {doc, collection, getDocsFromServer, getDocFromServer, runTransaction}) {
  const h = React.createElement;
  return function ExamAccess({db, paper}) {
    const [id, select] = React.useState('');
    const [state, setState] = React.useState(null);
    const [status, setStatus] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const roster = paper.recipientIds || [];
    const assignment = student => doc(db, 'sparkCatalog', student, 'tests', paper.id);
    React.useEffect(() => {
      let current = true;
      setState(null);
      setStatus('');
      if (id) getDocFromServer(assignment(id)).then(snap => {
        if (current && snap.exists()) setState({id, blocked: snap.data().examBlocked === true});
        else if (current) setStatus('Assignment unavailable.');
      }).catch(() => { if (current) setStatus('Could not load access. Select the student again.'); });
      return () => { current = false; };
    }, [id, db, paper.id]);

    async function change() {
      if (!state || state.id !== id || busy) return;
      const block = !state.blocked;
      setBusy(true);
      setStatus('');
      try {
        const attempts = await getDocsFromServer(collection(db, 'sparkTests', paper.id, 'attempts'));
        const attempt = attempts.docs.find(item => item.data().studentId === id);
        await runTransaction(db, async tx => {
          const test = await tx.get(doc(db, 'sparkTests', paper.id));
          const record = await tx.get(assignment(id));
          const entry = attempt && await tx.get(attempt.ref);
          if (!test.data()?.live || test.data()?.endsAt?.toMillis() <= Date.now()) throw Error('This exam has closed.');
          if (entry?.data()?.submittedAt) throw Error('Already submitted. The result is preserved.');
          if (!record.exists()) throw Error('Assignment unavailable.');
          tx.update(assignment(id), {examBlocked: block});
        });
        setState({id, blocked: block});
        setStatus(block ? 'Blocked for this exam.' : 'Access restored for this exam.');
      } catch (error) { setStatus(error.message || 'Could not update access. Please retry.'); }
      finally { setBusy(false); }
    }

    return h('section', {className: 'border rounded bg-white p-3 space-y-2'},
      h('h2', {className: 'font-bold'}, 'Student exam access'),
      h('label', null, 'Assigned student ', h('select', {value: id, disabled: busy, onChange: event => select(event.target.value)},
        h('option', {value: ''}, 'Choose a student'), roster.map(student => h('option', {key: student, value: student}, student)))),
      state?.id === id && h('button', {type: 'button', disabled: busy, className: 'underline font-bold', onClick: change},
        state.blocked ? 'Unblock for this exam' : 'Block for this exam'),
      h('p', {role: 'status'}, status)
    );
  };
}
