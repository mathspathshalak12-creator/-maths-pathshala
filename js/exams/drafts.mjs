import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { doc, getDoc, getFirestore, runTransaction } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const app = initializeApp({
  apiKey:'AIzaSyB3fzWzwiTxHJi1M3OQI3hgZJpi6lq-eww',
  authDomain:'maths-pathshala.firebaseapp.com',
  projectId:'maths-pathshala',
  appId:'1:848136078985:web:385a3d6602550de113e858',
}, 'MathsPathshalaAdmin');
const auth = getAuth(app);
const db = getFirestore(app);
const draftsRef = doc(db,'siteSettings','parikshaDrafts');
const root = document.getElementById('root');
const maxBytes = 700000;

function node(tag, text) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  return element;
}
function button(text, action, secondary = false) {
  const element = node('button',text);
  element.type = 'button';
  if (secondary) element.className = 'draft-secondary';
  element.addEventListener('click',action);
  return element;
}
function field(parent, name, element) {
  const label = node('label',name);
  label.append(element);
  parent.append(label);
  return element;
}
function input(value = '', type = 'text') {
  const element = node('input');
  element.type = type;
  element.value = value;
  return element;
}
function area(value = '') {
  const element = node('textarea');
  element.value = value;
  return element;
}
function shell() {
  root.innerHTML = '<main class="exam-drafts"><header><a href="../admin.html">← Admin</a><h1>Test Paper Builder</h1><p>Create MCQ or one-word questions and save private drafts. Online publishing is unavailable on this setup.</p></header></main>';
  return root.firstElementChild;
}
function questionFields(parent, question) {
  const block = node('fieldset');
  block.append(node('legend',question.type === 'mcq' ? 'Multiple choice' : 'One-word answer'));
  const prompt = field(block,'Question',area(question.prompt));
  prompt.required = true;
  prompt.maxLength = 2000;
  const marks = field(block,'Marks',input(question.marks,'number'));
  marks.required = true;
  marks.min = '1';
  marks.max = '100';
  const options = [];
  let correct;
  let accepted;
  if (question.type === 'mcq') {
    const grid = node('div');
    grid.className = 'draft-grid';
    for (let i = 0; i < 4; i++) {
      const option = field(grid,'Option '+(i+1),input(question.options?.[i]?.text));
      option.required = true;
      option.maxLength = 500;
      options.push(option);
    }
    block.append(grid);
    correct = node('select');
    for (let i = 0; i < 4; i++) {
      const option = node('option','Option '+(i+1));
      option.value = String(i);
      correct.append(option);
    }
    correct.value = question.correctOptionId || '0';
    field(block,'Correct option',correct);
  } else {
    accepted = field(block,'Accepted answers, separated by commas',input(question.acceptedAnswers?.join(', ')));
    accepted.required = true;
    accepted.maxLength = 500;
  }
  block.append(button('Remove question',() => block.remove(),true));
  parent.append(block);
  return () => {
    if (!block.isConnected) return null;
    const result = { id:question.id, type:question.type, prompt:prompt.value.trim(), marks:Number(marks.value) };
    if (!result.prompt) throw new Error('Enter the text for every question.');
    if (correct) {
      result.options = options.map((item,i) => ({ id:String(i), text:item.value.trim() }));
      if (result.options.some(option => !option.text)) throw new Error('Complete all four choices.');
      result.correctOptionId = correct.value;
    } else {
      result.acceptedAnswers = accepted.value.split(',').map(answer => answer.trim()).filter(Boolean);
      if (!result.acceptedAnswers.length) throw new Error('Enter an accepted answer.');
    }
    return result;
  };
}
function editPaper(main, paper, refresh) {
  const form = node('form');
  const status = node('p');
  status.setAttribute('role','status');
  form.append(node('h2',paper ? 'Edit draft' : 'New paper'));
  const grid = node('div');
  grid.className = 'draft-grid';
  const title = field(grid,'Paper title',input(paper?.title));
  title.required = true;
  title.maxLength = 120;
  const subject = field(grid,'Subject',input(paper?.subject || 'Mathematics'));
  subject.required = true;
  subject.maxLength = 70;
  const grade = field(grid,'Class',input(paper?.className));
  grade.maxLength = 30;
  const duration = field(grid,'Duration in minutes',input(paper?.durationMinutes || 30,'number'));
  duration.min = '1';
  duration.max = '240';
  duration.required = true;
  form.append(grid);
  const instructions = field(form,'Instructions',area(paper?.instructions));
  instructions.maxLength = 2000;
  const questions = node('div');
  const rows = (paper?.questions || []).map(question => questionFields(questions,question));
  const add = type => {
    if (questions.childElementCount >= 100) { status.textContent = 'A draft supports up to 100 questions.'; return; }
    rows.push(questionFields(questions,{ id:crypto.randomUUID(), type, prompt:'', marks:1 }));
  };
  form.append(questions);
  const actions = node('div');
  actions.className = 'draft-actions';
  const save = node('button','Save Draft');
  save.type = 'submit';
  actions.append(button('Add MCQ',() => add('mcq'),true),button('Add One-word Question',() => add('one_word'),true),save,button('Back to drafts',refresh,true));
  form.append(actions,status);
  main.querySelector('section')?.remove();
  main.append(form);
  form.addEventListener('submit',async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      const content = rows.map(read => read()).filter(Boolean);
      if (!content.length || !title.value.trim() || !subject.value.trim()) throw new Error('Enter a title, subject and at least one question.');
      const id = paper?.id || crypto.randomUUID();
      const now = new Date().toISOString();
      const item = { id, code:paper?.code || id.slice(0,8).toUpperCase(), title:title.value.trim(), subject:subject.value.trim(),
        className:grade.value.trim(), durationMinutes:Number(duration.value), instructions:instructions.value.trim(),
        questions:content, status:'draft', passPercentage:40, showResultToStudent:true, showCorrectAnswersToStudent:false,
        listedPublicly:false, allowMultipleAttempts:false, createdAt:paper?.createdAt || now, updatedAt:now };
      await runTransaction(db,async transaction => {
        const snapshot = await transaction.get(draftsRef);
        const previous = snapshot.data()?.papers || [];
        const next = [item,...previous.filter(entry => entry.id !== id)];
        if (new TextEncoder().encode(JSON.stringify(next)).length > maxBytes) throw new Error('The shared draft collection is full.');
        transaction.set(draftsRef,{papers:next});
      });
      await refresh('Draft saved.');
    } catch (error) { status.textContent = error.message || 'Could not save the draft.'; }
    finally { save.disabled = false; }
  });
}
let generation = 0;
onAuthStateChanged(auth,async user => {
  const session = ++generation;
  const main = shell();
  if (user?.email?.toLowerCase() !== 'mathspathshala.k12@gmail.com') {
    main.append(node('p','Sign in once through Admin, then return here.'));
    const link = node('a','Go to Admin Sign In');
    link.href = '../admin.html';
    main.append(link);
    return;
  }
  async function refresh(notice = '') {
    main.querySelector('form')?.remove();
    main.querySelector('section')?.remove();
    const list = node('section');
    const status = node('p',notice || 'Loading drafts…');
    status.setAttribute('role','status');
    list.append(status,button('Create Paper',() => editPaper(main,null,refresh)));
    main.append(list);
    try {
      const snapshot = await getDoc(draftsRef);
      if (session !== generation || !list.isConnected) return;
      const papers = snapshot.data()?.papers || [];
      status.textContent = notice || (papers.length ? 'Saved drafts' : 'No drafts yet');
      for (const paper of papers) {
        const row = node('article');
        row.append(node('h2',paper.title),node('p',paper.subject+' · '+paper.questions.length+' questions'),
          button('Edit Draft',() => editPaper(main,paper,refresh),true));
        list.append(row);
      }
    } catch (error) { status.textContent = 'Could not load drafts. Check admin sign-in and Firestore rules.'; }
  }
  await refresh();
});
