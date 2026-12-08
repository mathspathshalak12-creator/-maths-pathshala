import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}

export function createExamPortal({ app, auth, changed }) {
  const functions = getFunctions(app,'asia-south1');
  const listExams = httpsCallable(functions,'mpExamStudent',{ timeout:8000 });
  const sendAttempt = httpsCallable(functions,'mpExamStudent',{ timeout:25000 });
  const client = async (action, data = {}) => {
    const call = action === 'list' ? listExams : sendAttempt;
    return (await call({ action, ...data })).data;
  };
  let history = [];
  let owner;
  let active = null;
  let timer;
  let listTask;
  let unlocking = false;
  let failed = false;

  const root = () => document.getElementById('cloud-exam-portal');
  const clearClock = () => { clearInterval(timer); timer = undefined; };
  const addButton = (text, handler) => {
    const button = element('button',text,'mp-test-start');
    button.type = 'button';
    button.addEventListener('click',handler);
    return button;
  };

  function reset() {
    clearClock();
    history = [];
    owner = undefined;
    active = null;
    listTask = undefined;
    unlocking = false;
    failed = false;
    root()?.replaceChildren();
  }

  function scoreRows() {
    return history.filter(item => item.score).map(item => item.score);
  }

  function render() {
    const container = root();
    if (!container || active || unlocking) return;
    const list = element('div',null,'mp-test-list');
    list.setAttribute('aria-label','Live tests and results');
    if (failed) list.append(element('p','Could not refresh live tests. Please tap Refresh to try again.','mp-test-empty'));
    if (!history.length && !failed) list.append(element('p','No Test Assigned','mp-test-empty'));
    for (const item of history) {
      const card = element('article',null,'mp-test-card');
      const info = element('div',null,'mp-test-card-info');
      info.append(element('h3',item.title));
      if (item.state === 'submitted') {
        const status = item.score
          ? item.score.score + ' / ' + item.score.max + ' · ' + item.score.percentage + '% · ' +
            (item.rank ? 'Batch rank ' + item.rank + ' of ' + item.size : 'Rank Pending')
          : (item.resultHidden ? 'Submitted · Ask your teacher for the result' : 'Submitted · Result pending');
        info.append(element('p',status));
        card.append(info);
        if (item.score) {
          card.append(addButton('View Result',() => document.querySelector(
            '.mp-dash-side-links [data-dash-target="panel-performance"]')?.click()));
        }
      } else {
        info.append(element('p',item.subject + ' · ' + item.durationMinutes + ' min'));
        card.append(info,addButton(item.state === 'started' ? 'Resume Test' : 'Attempt Test',() => {
          if (item.state === 'started') void start(item);
          else passwordForm(item);
        }));
      }
      list.append(card);
    }
    container.replaceChildren(list);
  }

  async function sync() {
    const uid = auth.currentUser?.uid;
    if (!uid) { reset(); return []; }
    if (owner !== uid) { reset(); owner = uid; }
    if (listTask) return listTask;
    const task = (async () => {
      try {
        const list = await client('list');
        if (owner !== uid || auth.currentUser?.uid !== uid) return [];
        history = list;
        failed = false;
      } catch {
        if (owner === uid) failed = true;
      }
      if (owner !== uid) return [];
      render();
      return history;
    })();
    listTask = task;
    try { return await task; }
    finally { if (listTask === task) listTask = undefined; }
  }

  function passwordForm(item) {
    const container = root();
    if (!container) return;
    unlocking = true;
    const form = element('form',null,'cloud-exam-form');
    const label = element('label','Test password');
    const input = element('input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.required = true;
    input.maxLength = 80;
    label.append(input);
    const message = element('p');
    message.setAttribute('role','status');
    const button = element('button','Unlock Test','mp-test-start');
    button.type = 'submit';
    const cancel = addButton('Cancel',() => { unlocking = false; render(); });
    form.append(element('h3',item.title),label,button,cancel,message);
    form.addEventListener('submit',async event => {
      event.preventDefault();
      button.disabled = cancel.disabled = true;
      try { await start(item,input.value,true); }
      catch (error) { message.textContent = error.message || 'Could not start the test.'; }
      finally { button.disabled = cancel.disabled = false; }
    });
    container.replaceChildren(form);
    input.focus();
  }

  async function start(item,password = '',fromForm = false) {
    if (active || (unlocking && !fromForm)) return;
    unlocking = true;
    const uid = auth.currentUser?.uid;
    try {
      const attempt = await client('start',{ id:item.id,password });
      if (auth.currentUser?.uid !== uid || owner !== uid) return;
      unlocking = false;
      if (attempt.submitted) { await sync(); return; }
      const key = 'mp-exam:' + uid + ':' + item.id;
      let answers = {};
      try { answers = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch {}
      active = { ...attempt,key,answers,localEnd:performance.now()+Math.max(0,attempt.deadline-attempt.serverNow) };
      drawAttempt();
    } catch (error) {
      if (auth.currentUser?.uid !== uid) return;
      if (fromForm) throw error;
      unlocking = false;
      render();
      root()?.append(element('p',error.message || 'Could not resume the test.','mp-test-empty'));
    }
  }

  function drawAttempt() {
    const attempt = active;
    const container = root();
    if (!attempt || !container) return;
    const form = element('form',null,'cloud-exam-form');
    const clock = element('strong',null,'cloud-exam-clock');
    const message = element('p');
    message.setAttribute('role','status');
    const finish = element('button','Submit Test','mp-test-start');
    finish.type = 'submit';
    form.append(element('h3',attempt.paper.title),clock);
    if (attempt.paper.instructions) form.append(element('p',attempt.paper.instructions));

    function save(id,value) {
      attempt.answers[id] = value;
      try { sessionStorage.setItem(attempt.key,JSON.stringify(attempt.answers)); } catch {}
    }

    for (const [index,q] of attempt.paper.questions.entries()) {
      const block = element('fieldset',null,'cloud-exam-question');
      block.append(element('legend',(index+1)+'. '+q.prompt+' ('+q.marks+' marks)'));
      if (q.type === 'mcq') {
        for (const option of q.options) {
          const label = element('label');
          const input = element('input');
          input.type = 'radio';
          input.name = q.id;
          input.checked = attempt.answers[q.id]?.selectedOptionId === option.id;
          input.addEventListener('change',() => save(q.id,{ selectedOptionId:option.id }));
          label.append(input,document.createTextNode(option.text));
          block.append(label);
        }
      } else {
        const input = element('input');
        input.type = 'text';
        input.maxLength = 500;
        input.setAttribute('aria-label','Answer to question '+(index+1));
        input.value = attempt.answers[q.id]?.textAnswer || '';
        input.addEventListener('input',() => save(q.id,{ textAnswer:input.value }));
        block.append(input);
      }
      form.append(block);
    }

    async function submit() {
      if (active !== attempt || attempt.submitting) return;
      attempt.submitting = true;
      finish.disabled = true;
      message.textContent = 'Submitting…';
      clearClock();
      try {
        await client('submit',{ id:attempt.paper.id,answers:attempt.answers });
        if (active !== attempt) return;
        try { sessionStorage.removeItem(attempt.key); } catch {}
        active = null;
        container.replaceChildren(element('p','Test submitted. Loading result…','mp-test-empty'));
        await sync();
        changed();
      } catch (error) {
        if (active !== attempt) return;
        attempt.submitting = false;
        finish.disabled = false;
        message.textContent = error.message || 'Submission could not be confirmed. Try again.';
        if (performance.now() < attempt.localEnd) timer = setInterval(tick,250);
      }
    }

    function tick() {
      const seconds = Math.max(0,Math.ceil((attempt.localEnd-performance.now())/1000));
      clock.textContent = Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' remaining';
      if (!seconds) {
        for (const field of form.querySelectorAll('fieldset')) field.disabled = true;
        void submit();
      }
    }

    form.append(finish,message);
    form.addEventListener('submit',event => {
      event.preventDefault();
      if (performance.now() >= attempt.localEnd || confirm('Submit your answers now?')) void submit();
    });
    container.replaceChildren(form);
    clearClock();
    timer = setInterval(tick,250);
    tick();
  }

  return { sync, reset, scoreRows };
}
