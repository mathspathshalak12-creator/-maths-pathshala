import { collection, doc, getDocs, getDocFromServer, runTransaction, serverTimestamp, updateDoc }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { examKey } from './spark-keys.mjs';

const element = (tag,text,cls) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const action = (text,handler,cls='spark-test-button') => {
  const button = element('button',text,cls);
  button.type = 'button';
  button.addEventListener('click',handler);
  return button;
};

export function mountSparkTests({ db, auth, examId = null, attemptPage = null }) {
  let owner, active, timer, url, busy = false;
  let tests = [], scoreRows = [];
  const root = () => document.getElementById('cloud-exam-portal');
  const clearTimer = () => { clearInterval(timer); timer = undefined; };
  function reset() {
    clearTimer();
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    owner = active = undefined;
    tests = [];
    scoreRows = [];
    root()?.replaceChildren();
  }
  const paperRef = id => doc(db,'sparkTests',id);
  const ownAttempt = (id,uid) => doc(paperRef(id),'attempts',uid);
  const isCurrent = uid => owner?.uid === uid && auth.currentUser?.uid === uid;

  function list() {
    if (active || busy || !root()) return;
    if (examId) {
      const test = tests.find(item => item.id === examId);
      if (!test) { root().replaceChildren(element('p','This test is not assigned to your account.','cloud-exam-form')); return; }
      if (test.attempt?.submittedAt) {
        const card = element('section',null,'cloud-exam-form');
        card.append(element('h3','Test submitted'),element('p',test.title),element('p',
          typeof test.attempt.score==='number' ? 'Score: '+test.attempt.score+' / '+test.maxScore : 'Your answers are recorded. Result pending.'));
        const link = element('a','Return to Dashboard','spark-test-button');
        link.href='../';
        card.append(link); root().replaceChildren(card); return;
      }
      if (!test.live) { root().replaceChildren(element('p','This test is closed.','cloud-exam-form')); return; }
      if (test.attempt) void resume(test,test.attempt);
      else unlock(test);
      return;
    }
    const box = element('div',null,'spark-tests');
    for (const test of tests) {
      const row = element('article',null,'mp-test-card');
      const description = element('div',null,'mp-test-card-info');
      description.append(element('h3',test.title));
      const attempt = test.attempt;
      if (attempt?.submittedAt) {
        description.append(element('p',typeof attempt.score==='number'
          ? 'Score: '+attempt.score+' / '+test.maxScore : 'Submitted · Result pending'));
      } else if (test.live) {
        description.append(element('p',test.durationMinutes+' min · '+(test.kind==='pdf'?'PDF paper':'Question paper')));
        if (attemptPage) {
          const link = element('a',attempt ? 'Resume Test' : 'Attempt Test','spark-test-button');
          const destination = new URL(attemptPage,location.href);
          destination.searchParams.set('test',test.id);
          link.href = destination.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          row.append(description,link);
        } else {
          row.append(description,action(attempt ? 'Resume Test' : 'Attempt Test',() => {
            if (attempt) void resume(test,attempt);
            else unlock(test);
          }));
        }
        box.append(row);
        continue;
      } else {
        continue;
      }
      row.append(description);
      box.append(row);
    }
    const legacy = document.getElementById('mp-test-list');
    if (legacy?.textContent.trim() === 'No Test Assigned') legacy.hidden = box.childElementCount>0;
    root().replaceChildren(box);
  }

  async function refresh() {
    const user = auth.currentUser;
    if (!user?.email) { reset(); return []; }
    if (owner?.uid !== user.uid) { reset(); owner = user; }
    try {
      const catalog = collection(db,'sparkCatalog',user.email.toLowerCase(),'tests');
      const entries = examId ? [await getDocFromServer(doc(catalog,examId))].filter(item=>item.exists()) : (await getDocs(catalog)).docs;
      if (!isCurrent(user.uid)) return [];
      const rows = await Promise.all(entries.map(async item => {
        const attempt = await getDocFromServer(ownAttempt(item.id,user.uid));
        return { id:item.id, ...item.data(), attempt:attempt.data() };
      }));
      if (!isCurrent(user.uid)) return [];
      tests = rows;
      scoreRows = rows.filter(item=>item.attempt?.submittedAt && typeof item.attempt.score==='number').map(item=>({
        testId:item.id,name:item.title,score:item.attempt.score,max:item.maxScore,
        date:item.attempt.submittedAt.toDate().toISOString().slice(0,10),
      }));
      list();
      return scoreRows;
    } catch(error) {
      if (examId && isCurrent(user.uid)) root()?.replaceChildren(element('p','Could not load this test. Check your connection and reload this page.','cloud-exam-form'));
      if (error.code !== 'permission-denied') console.warn('Assigned test refresh:',error);
      return scoreRows;
    }
  }

  function unlock(test) {
    if (!owner || !root()) return;
    const uid = owner.uid;
    const token = {};
    active = token;
    const form = element('form',null,'cloud-exam-form');
    const label = element('label','Test password');
    const password = element('input');
    password.type = 'password';
    password.required = true;
    password.maxLength = 64;
    label.append(password);
    const message = element('p');
    message.setAttribute('role','status');
    const button = element('button','Unlock','spark-test-button');
    button.type = 'submit';
    form.append(element('h3',test.title),label,button,action('Back',() => { if (examId) location.assign('../'); else { active = undefined; list(); } }),message);
    form.addEventListener('submit',async event => {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      try {
        const key = await examKey(test.id,password.value);
        const snapshot = await getDocFromServer(doc(paperRef(test.id),'keys',key));
        if (!snapshot.exists()) throw new Error('Incorrect test password.');
        if (!isCurrent(uid) || active !== token) return;
        instructions(test,key,snapshot.data());
      } catch(error) {
        message.textContent = error.code==='permission-denied' ? 'This test is unavailable.' : error.message;
      } finally { button.disabled = false; }
    });
    root().replaceChildren(form);
    password.focus();
  }

  function instructions(test,key,meta) {
    const box = element('section',null,'cloud-exam-form');
    box.append(element('h3',test.title),element('p',meta.durationMinutes+' minutes. The timer starts when you select Next.'));
    box.append(element('p',meta.instructions || 'Read each question carefully and submit before the timer ends.','spark-instructions'));
    const message = element('p'); message.setAttribute('role','status');
    const next = action('Next · Start Test',async () => {
      next.disabled = true;
      const user = owner;
      const ref = ownAttempt(test.id,user.uid);
      try {
        await runTransaction(db,async tx => {
          const old = await tx.get(ref);
          if (!old.exists()) tx.set(ref,{key,startedAt:serverTimestamp(),studentId:user.email.toLowerCase()});
        });
        const snapshot = await getDocFromServer(ref);
        if (!isCurrent(user.uid)) return;
        await resume(test,snapshot.data());
      } catch(error) { message.textContent=error.message || 'Could not start the test.'; }
      finally { next.disabled = false; }
    });
    box.append(next,message);
    root()?.replaceChildren(box);
  }

  async function resume(test,attempt) {
    if (busy || !attempt?.startedAt || !owner || !root()) return;
    const uid=owner.uid;
    if (attempt.submittedAt) { active=undefined;void refresh();return; }
    busy=true;
    const key='spark-exam:'+uid+':'+test.id;
    const deadline=attempt.startedAt.toMillis()+test.durationMinutes*60000;
    const run = { deadline,test,key,answers:{},writtenResponse:'',uid };
    try { Object.assign(run,JSON.parse(sessionStorage.getItem(key)||'{}')); } catch {}
    const loading=element('p','Loading paper…','mp-test-empty');
    root().replaceChildren(loading);
    active=run;
    try {
      if (Date.now()<deadline) {
        const keyDoc=await getDocFromServer(doc(paperRef(test.id),'keys',attempt.key));
        if (!keyDoc.exists()) throw new Error('This test is unavailable.');
        const meta=keyDoc.data();
        if (test.kind==='pdf') {
          const chunks=await Promise.all(Array.from({length:meta.pdfChunks},(_,i)=>
            getDocFromServer(doc(paperRef(test.id),'paper','pdf-'+i))));
          run.pdf=chunks.map(part=>Uint8Array.from(atob(part.data().base64),x=>x.charCodeAt(0)));
        } else {
          const questions=await getDocFromServer(doc(paperRef(test.id),'paper','questions'));
          run.questions=questions.data()?.questions||[];
        }
      }
      if (isCurrent(uid) && active===run) renderAttempt(run);
    } catch(error) {
      if (!isCurrent(uid) || active!==run) return;
      active=undefined;
      loading.textContent=error.message || 'Could not open the paper.';
      root()?.append(action('Back to tests',()=>void refresh()));
    } finally { busy=false; }
  }

  function renderAttempt(run) {
    const form=element('form',null,'cloud-exam-form');
    const clock=element('strong',null,'spark-timer');
    const status=element('p');status.setAttribute('role','status');
    const submit=element('button','Submit Test','spark-test-button');
    submit.type='submit';
    const fields=element('fieldset',null,'spark-attempt-fields');
    const header=element('div',null,'spark-attempt-header');
    const heading=element('h3',run.test.title);
    header.append(heading,clock);
    form.append(header,fields);
    const groups = [];
    const questionNav = element('nav',null,'spark-question-nav');
    questionNav.setAttribute('aria-label','Question navigator');
    const questionButtons = [];
    let selected = 0;
    const questionCount = (run.questions || []).length;
    const controls = element('div',null,'spark-attempt-actions');
    const previous = action('Previous',()=>showQuestion(selected-1));
    const next = action('Next',()=>showQuestion(selected+1));
    const progress = element('span',null,'spark-question-count');
    function showQuestion(index) {
      if (index < 0 || index >= questionCount) return;
      selected = index;
      groups.forEach((group,i)=>{group.hidden=i!==selected;});
      questionButtons.forEach((button,i)=>{
        if(i===selected) button.setAttribute('aria-current','step');
        else button.removeAttribute('aria-current');
      });
      progress.textContent = 'Question '+(selected+1)+' of '+questionCount;
      previous.disabled = selected === 0;
      next.disabled = selected === questionCount-1;
    }
    function markAnswered(i,id) {
      const value=run.answers[id];
      questionButtons[i]?.classList.toggle('spark-answered',Boolean(value?.selectedOptionId||value?.textAnswer?.trim()));
    }
    function save() {
      try { sessionStorage.setItem(run.key,JSON.stringify({ answers:run.answers,writtenResponse:run.writtenResponse })); } catch {}
    }
    if (run.pdf) {
      if (url) URL.revokeObjectURL(url);
      url=URL.createObjectURL(new Blob(run.pdf,{type:'application/pdf'}));
      const view=element('a','Open question paper PDF','spark-test-button');
      view.href=url;view.target='_blank';view.rel='noopener noreferrer';
      const iframe=element('iframe',null,'spark-pdf');
      iframe.title='PDF question paper';iframe.src=url;
      iframe.setAttribute('sandbox','allow-downloads'); 
      fields.append(view,iframe);
      const label=element('label','Write your answers with question numbers');
      const input=element('textarea');
      input.maxLength=14000;
      input.value=run.writtenResponse;
      input.addEventListener('input',()=>{run.writtenResponse=input.value;save();});
      label.append(input);fields.append(label);
    }
    for (const [i,q] of (run.questions||[]).entries()) {
      const group=element('fieldset',null,'cloud-exam-question');
      group.append(element('legend',(i+1)+'. '+q.prompt+' ('+q.marks+' marks)'));
      const store=data=>{run.answers[q.id]=data;save();markAnswered(i,q.id);};
      if (q.type==='mcq') {
        for (const option of q.options) {
          const label=element('label');
          const input=element('input');input.type='radio';input.name=q.id;
          input.checked=run.answers[q.id]?.selectedOptionId===option.id;
          input.addEventListener('change',()=>store({selectedOptionId:option.id}));
          label.append(input,document.createTextNode(option.text));group.append(label);
        }
      } else {
        const input=element('input');input.type='text';input.maxLength=500;
        input.setAttribute('aria-label','Answer to question '+(i+1));
        input.value=run.answers[q.id]?.textAnswer||'';
        input.addEventListener('input',()=>store({textAnswer:input.value}));group.append(input);
      }
      groups.push(group);
      const jump=action(String(i+1),()=>showQuestion(i),'spark-question-jump');
      jump.setAttribute('aria-label','Question '+(i+1));
      questionButtons.push(jump);
      markAnswered(i,q.id);
      questionNav.append(jump);
      fields.append(group);
    }
    async function send() {
      if (run.sending || active!==run) return;
      run.sending=true;submit.disabled=true;fields.disabled=true;clearTimer();
      status.textContent='Submitting…';
      try {
        await updateDoc(ownAttempt(run.test.id,run.uid),{ submittedAt:serverTimestamp(),
          answers:run.answers,writtenResponse:run.writtenResponse });
        if (active!==run) return;
        try {sessionStorage.removeItem(run.key);} catch {}
        if (url) URL.revokeObjectURL(url);
        url=undefined;active=undefined;
        await refresh();
      } catch(error) {
        if (active!==run) return;
        run.sending=false;submit.disabled=false;fields.disabled=Date.now()>=run.deadline;
        status.textContent=error.code==='permission-denied'?'The test window closed or this attempt was already submitted.':error.message;
        if (!fields.disabled) timer=setInterval(tick,250);
      }
    }
    function tick() {
      const seconds=Math.max(0,Math.ceil((run.deadline-Date.now())/1000));
      clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' remaining';
      if (!seconds) void send();
    }
    if (examId && questionCount) {
      form.insertBefore(questionNav,fields);
      controls.append(previous,progress,next);
      form.append(controls);
      showQuestion(0);
    }
    form.append(submit,status);
    form.addEventListener('submit',event=>{event.preventDefault();if (confirm('Submit your answers?')) void send();});
    root()?.replaceChildren(form);
    clearTimer();timer=setInterval(tick,250);tick();
  }

  return { refresh,reset };
}
