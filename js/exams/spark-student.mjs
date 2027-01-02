import {frozenAt,questionNow,closingTime,forced} from './control-time.mjs';
import {countdown,cover,attemptSummary,submissionDialog,watchVisibility} from './workspace.mjs?v=room-1';
import {preloadPdf,readPaper,loadPdf,mountPaper,mountOmr} from './pdf-paper.mjs?v=workspace-1';
import {typeset} from './equations.mjs';
import {includesChoice,toggleChoice,orderedQuestions,optionImage,fullPrompt,decimal} from './choices.mjs?v=room-1';
import { createExamClock, deadlineFor } from './live-time.mjs?v=2';
import { learningData, mountLearningCentre } from './learning-centre.mjs?v=unified-paper-8';
import { openAnswerDraft } from './answer-draft.mjs?v=dual-store-3';
import { collection, doc, getDocs, getDocFromServer, onSnapshot, runTransaction, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { examKey } from './spark-keys.mjs';
import { appendReviewBreakdown } from './exam-visuals.mjs?v=2';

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

export async function encodeAnswerCopy(file) {
  if (file.size > 4*1024*1024) throw new Error('Choose a file up to 4 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const head = Array.from(bytes.slice(0,12));
  const ascii = String.fromCharCode(...head);
  const type = ascii.startsWith('%PDF-') ? 'application/pdf'
    : head[0]===255 && head[1]===216 && head[2]===255 ? 'image/jpeg'
    : head.slice(0,8).join(',')==='137,80,78,71,13,10,26,10' ? 'image/png'
    : ascii.startsWith('RIFF') && ascii.slice(8)==='WEBP' ? 'image/webp' : '';
  if (!type) throw new Error('Choose a valid PDF, JPG, PNG or WebP.');
  const extension = { 'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp' }[type];
  const name = (file.name.split('.').slice(0,-1).join('.').replace(/[^a-zA-Z0-9 ._-]/g,'').slice(0,95) || 'answer-copy')+'.'+extension;
  const parts=[];
  for(let start=0;start<bytes.length;start+=480000) {
    const chunk=bytes.subarray(start,start+480000);
    let binary='';
    for(let i=0;i<chunk.length;i+=8192) binary+=String.fromCharCode(...chunk.subarray(i,i+8192));
    parts.push(btoa(binary));
  }
  return { meta:{name,type,parts:parts.length}, parts };
}

export function mountSparkTests({ db, auth, examId = null, attemptPage = null }) {
  const time = createExamClock();
  let owner, active, timer, watchReopen, busy = false;
  let tests = [], scoreRows = [], reviewLoadError = false, refreshTask, centreTab = 'exams';
  const mistakesOnly = new Set();
  const expandedReviews = new Map();
  const reviewPapers = new Map();
  const reviewLoads = new Map();
  const root = () => document.getElementById('cloud-exam-portal');
  const clearTimer = () => { clearInterval(timer); timer = undefined; };
  function retryLoad() {
    if (examId && !active && owner && !busy) void refresh();
  }
  function reset() {
    window.removeEventListener('online',retryLoad);
    clearTimer();
    active?.stopSchedule?.();
    watchReopen?.();watchReopen=undefined;
    owner = active = undefined;
    tests = [];
    scoreRows = [];
    reviewLoadError = false;
    refreshTask = undefined;
    centreTab = 'exams';
    mistakesOnly.clear();
    expandedReviews.clear();
    reviewPapers.clear();
    reviewLoads.clear();
    root()?.replaceChildren();

  }
  const paperRef = id => doc(db,'sparkTests',id);
  const ownAttempt = (id,uid) => doc(paperRef(id),'attempts',uid);
  const isCurrent = uid => owner?.uid === uid && auth.currentUser?.uid === uid;
  const ends = test => test.endsAt?.toMillis?.() ?? Infinity;
  const starts = test => test.startsAt?.toMillis?.() ?? -Infinity;
  const millis = value => { const n = value?.toMillis?.() ?? (typeof value==='number' ? value : Date.parse(value)); return Number.isFinite(n)?n:0; };
  const dateKey = value => new Date(millis(value)).toISOString().slice(0,10);
  const indiaTime = value => new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(value)+' IST';

  // A submitted student's own copy is read-only. Correct answers remain hidden
  // until the shared exam window is closed and the result has been published.
  function submissionCard(test, placement = 'centre', latest = false) {
    const attempt = test.attempt;
    const card = element('section',null,'cloud-exam-form');
    card.classList.add('spark-review-card');
    if(placement === 'centre') card.id = 'review-' + test.id;
    card.append(element('h3',test.title||'Submitted Test'),
      element('p',typeof attempt.score==='number'
        ? 'Score: '+attempt.score+' / '+test.maxScore : 'Submitted · Result pending','spark-review-score-line'));
    const details = element('details');
    const key = placement+':'+test.id;
    details.open = expandedReviews.get(key) ?? false;
    details.addEventListener('toggle',()=>expandedReviews.set(key,details.open));
    details.append(element('summary','Review Your Answer Copy','spark-review-toggle'));
    const reviewBody=element('div',null,'spark-review-body');
    details.append(reviewBody);
    const canShowKey = (!test.live || Date.now()>=ends(test)) && typeof attempt.score==='number';
    const review = Array.isArray(attempt.responseSheet) ? attempt.responseSheet : [];
    if(placement==='centre')appendReviewBreakdown(card,review,canShowKey);
    const incorrect = row => row.isAttempted === true && row.isCorrect === false && !row.manuallyOverridden;
    const wrongCount = canShowKey && placement === 'centre' ? review.filter(incorrect).length : 0;
    if(wrongCount){
      const label = element('label',null,'review-filter-label');
      const filter = element('input',null,'mistakes-filter');
      filter.type = 'checkbox';
      filter.dataset.label = 'Review ' + wrongCount + ' incorrect ' + (wrongCount === 1 ? 'answer' : 'answers');
      filter.checked = mistakesOnly.has(key);
      filter.onchange = () => {
        if(filter.checked) mistakesOnly.add(key);
        else mistakesOnly.delete(key);
        drawReview(reviewPapers.get(test.id) || []);
      };
      label.append(filter,filter.dataset.label);
      details.insertBefore(label,reviewBody);
    }else{
      mistakesOnly.delete(key);
    }
    function drawReview(paper = []) {
      reviewBody.replaceChildren();
      const byId = new Map(paper.map(q=>[String(q.id),q]));
      const raw = attempt.answers || {};
      const rows = review.length ? review : paper.map(q=>({
        questionId:q.id,questionPrompt:fullPrompt(q),questionType:q.type,section:q.section,
        selectedOptionId:raw[q.id]?.selectedOptionId,textAnswer:raw[q.id]?.textAnswer,
        maxMarks:q.marks,isAttempted:!!(raw[q.id]?.selectedOptionId||raw[q.id]?.textAnswer)
      }));
      for(const [i,r] of rows.entries()){
        if(mistakesOnly.has(key) && !incorrect(r)) continue;
        const q=byId.get(String(r.questionId));
        const item=element('article',null,'spark-review-question');
        const status=r.liveMode==='drop'?'Dropped':r.liveMode==='bonus'?'Bonus':r.manuallyOverridden?'Manual evaluation':!r.isAttempted?'Unanswered':r.isCorrect?'Correct':'Incorrect';
        item.append(element('p',(r.section||q?.section?'Section '+(r.section||q.section)+' · ':'')+'Question '+(i+1),'spark-review-number'));
        const prompt = String(r.questionPrompt||'').trim() || String(q?.prompt||'').trim();
        const validImage = value => typeof value==='string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(value);
        const image = [r.questionImage,q?.image].find(validImage);
        if(prompt)item.append(typeset(element('h4'),prompt));
        if(image){
          const img=element('img');img.src=image;img.alt='Original question '+(i+1);img.className='spark-review-image';img.loading='lazy';
          img.style.maxWidth='100%';img.style.height='auto';
          img.addEventListener('error',()=>item.append(element('p','Question image could not load. Please ask your teacher to republish the review.','mp-test-empty')));
          item.append(img);
        }
        if(!prompt&&!image)item.append(element('p','Original question is missing from this saved review. Ask your teacher to republish this test result.','mp-test-empty'));
        const options=Array.isArray(r.options)&&r.options.length?r.options:Array.isArray(q?.options)?q.options:[];
        const selected=String(r.selectedOptionId||raw[r.questionId]?.selectedOptionId||'');
        let correct=canShowKey&&review.length?String(r.correctOptionId||''):'';
        if(!correct&&canShowKey&&review.length&&r.correctAnswerDisplay){
          const matches=options.filter(o=>String(o.text)===String(r.correctAnswerDisplay));
          if(matches.length===1)correct=String(matches[0].id);
        }
        if(options.length){
          for(const [j,opt] of options.entries()){
            const id=String(opt.id),chosen=includesChoice(selected,id),right=includesChoice(correct,id)||(!correct&&chosen&&canShowKey&&review.length&&r.isCorrect===true);
            const row=element('div',null,'spark-review-option'+(right?' is-correct':chosen&&canShowKey&&review.length&&r.isCorrect===false?' is-wrong':chosen?' is-selected':''));
            row.append(element('span',String.fromCharCode(65+j)+'.','spark-review-letter'),typeset(element('span'),opt.text));
            if(optionImage(opt.image)){
              const img=element('img');img.src=opt.image;img.alt='Option '+String.fromCharCode(65+j);
              img.style.cssText='max-width:100%;max-height:180px;object-fit:contain';row.append(img);
            }
            if(chosen||right)row.append(element('strong',right?(chosen?'✓ Your answer · Correct':'✓ Correct answer'):(canShowKey&&review.length&&r.isCorrect===false?'✗ Your answer':'● Your answer'),'spark-review-tag'));
            item.append(row);
          }
        }else{
          const selectedLabel=/^[a-d]$/i.test(selected)?'Option '+selected.toUpperCase()+': ':'';
          item.append(element('p','Your answer: '+(r.selectedOptionText?selectedLabel+r.selectedOptionText:r.textAnswer||selectedLabel.replace(/: $/,'')||(r.manuallyOverridden?'Manual evaluation':'Not attempted'))));
        }
        if(canShowKey&&review.length){
          if(!options.length||!correct)item.append(typeset(element('p'),'Correct answer: '+(r.correctAnswerDisplay||'—'),'spark-review-key'));
          if(r.explanation)item.append(typeset(element('p'),'Solution · '+r.explanation));
          item.append(element('p',status+' · '+r.marksAwarded+' / '+r.maxMarks+' marks','spark-review-status'));
        }
        reviewBody.append(item);
      }
      if(!rows.length){
        for(const [id,response] of Object.entries(raw))reviewBody.append(element('p','Question reference '+id+': '+(response?.textAnswer||response?.selectedOptionId||'Not attempted')));
      }
      if(review.some(r=>r.questionType==='mcq'&&!r.options?.length&&!byId.get(String(r.questionId))?.options?.length)){
        reviewBody.append(element('p','Full option list is unavailable for this older result. Ask your teacher to republish the result if needed.','mp-test-empty'));
      }
    }
    drawReview(reviewPapers.get(test.id)||[]);
    async function loadOriginalPaper(){
      if(!details.open||!canShowKey||test.kind==='pdf'||reviewPapers.has(test.id))return;
      const uid=auth.currentUser?.uid;
      if(!uid||!isCurrent(uid))return;
      let task=reviewLoads.get(test.id);
      if(!task){
        task=(async()=>{
          try{
            const snap=await getDocFromServer(doc(paperRef(test.id),'paper','questions'));
            const content=snap.data();
            if(Array.isArray(content?.questions))return content.questions;
            if(Number.isInteger(content?.partCount)&&content.partCount>0&&content.partCount<=100){
              const parts=await Promise.all(Array.from({length:content.partCount},(_,i)=>getDocFromServer(doc(paperRef(test.id),'paper','questions-'+i))));
              if(parts.every(p=>Array.isArray(p.data()?.questions)))return parts.flatMap(p=>p.data().questions);
            }
          }catch(error){console.warn('Original paper not available for review:',error.code||error.message);}
          return [];
        })();
        reviewLoads.set(test.id,task);
      }
      const paper=await task;
      if(!isCurrent(uid))return;
      reviewPapers.set(test.id,paper);
      drawReview(paper);
    }
    details.addEventListener('toggle',()=>void loadOriginalPaper());
    if(details.open)void loadOriginalPaper();
    if (typeof attempt.writtenResponse==='string' && attempt.writtenResponse.trim()) {
      const written=element('p',attempt.writtenResponse);
      written.style.whiteSpace='pre-wrap';
      written.style.overflowWrap='anywhere';
      details.append(element('h4','Written answers'),written);
    }
    if (!canShowKey || !review.length) {
      details.append(element('p','Question-by-question marking and correct answers will appear after the exam closes and your teacher publishes the review.'));
    }
    if (attempt.answerCopy) {
      const meta=attempt.answerCopy;
      const status=element('p');
      status.setAttribute('role','status');
      const download=action('Download Uploaded Answer Copy',async()=>{
        const uid=auth.currentUser?.uid;
        if (!uid || !isCurrent(uid)) return;
        download.disabled=true;
        status.textContent='Loading your submitted file…';
        try {
          const types=['application/pdf','image/jpeg','image/png','image/webp'];
          if (!types.includes(meta.type)||!Number.isInteger(meta.parts)||meta.parts<1||meta.parts>9) throw new Error('Invalid answer copy metadata.');
          const ref=ownAttempt(test.id,uid);
          const parts=await Promise.all(Array.from({length:meta.parts},(_,i)=>
            getDocFromServer(doc(ref,'answerCopy',String(i)))));
          if (!isCurrent(uid)) return;
          if (parts.some(part=>!part.exists()||typeof part.data()?.base64!=='string')) throw new Error('A file part is missing.');
          const chunks=parts.map(part=>Uint8Array.from(atob(part.data().base64),ch=>ch.charCodeAt(0)));
          if (chunks.reduce((sum,chunk)=>sum+chunk.length,0)>4*1024*1024) throw new Error('Invalid file size.');
          const fileUrl=URL.createObjectURL(new Blob(chunks,{type:meta.type}));
          const link=element('a');
          link.href=fileUrl;
          link.download=String(meta.name||'answer-copy').replace(/[^a-zA-Z0-9 ._-]/g,'_');
          document.body.append(link);
          link.click();link.remove();
          setTimeout(()=>URL.revokeObjectURL(fileUrl),60000);
          status.textContent='Your answer copy is ready.';
        } catch(error) {
          if (isCurrent(uid)) status.textContent=error.code==='permission-denied'
            ? 'Your uploaded file is not available to your account yet. Please contact your teacher.'
            : 'Could not load the answer copy. Please try again.';
        } finally { download.disabled=false; }
      });
      details.append(element('h4','Uploaded answer copy'),element('p',meta.name||'Submitted file'),download,status);
    }
    card.append(details,action('Refresh Result',()=>void refresh()));
    return card;
  }

  function list() {
    if (active || busy || !root()) return;

    if (examId) {
      clearTimer();
      watchReopen?.();watchReopen=undefined;
      const test = tests.find(item => item.id === examId);
      if (!test) { root().replaceChildren(element('p','This test is not assigned to your account.','cloud-exam-form')); return; }
      if (test.attemptUnavailable) { root().replaceChildren(element('p','Could not verify your attempt. Please refresh before proceeding.','cloud-exam-form'),action('Retry',()=>void refresh())); return; }
      if (test.attempt?.submittedAt) {
        const card = element('section',null,'cloud-exam-form');
        card.append(element('h3','Test submitted'),element('p',test.title),element('p',
          typeof test.attempt.score==='number' ? 'Score: '+test.attempt.score+' / '+test.maxScore : 'Your answers are recorded. Result pending.'));
        const link = element('a','Return to Dashboard','spark-test-button');
        link.href='../';
        link.textContent='Return to Test Centre'; link.href='../#mp-test-centre';
        card.append(link); root().replaceChildren(card);
        if(test.live&&time.now()<ends(test)&&test.attempt.score==null){
          const ref=doc(db,'sparkCatalog',owner.email.toLowerCase(),'tests',test.id);
          watchReopen=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
            const id=snap.data()?.reopenId;
            if(!snap.metadata.fromCache&&id&&id!==test.reopenId&&!active)void refresh();
          },()=>card.append(action('Check for reopening',()=>void refresh())));
        }
        return;
      }
      if (!test.live || time.now() >= ends(test)+15000) { root().replaceChildren(element('p','This test is closed.','cloud-exam-form')); return; }
      if (time.now() < starts(test)) {
        const lobby=element('section',null,'cloud-exam-form ws-entry');
        const counter=element('strong',null,'ws-countdown');
        const note=element('p');
        lobby.append(cover(test,'Waiting room'),element('p','Opens '+indiaTime(starts(test))),counter,note,
          element('p','Keep your test password ready. Waiting here does not start your attempt.'));
        root().replaceChildren(lobby);
        function checkStart(){
          const left=starts(test)-time.now();
          counter.textContent=countdown(left);
          note.textContent=navigator.onLine?'The password screen will open automatically.':'Offline · Reconnect to enter the test.';
          if(left<=0&&navigator.onLine){clearTimer();void refresh();}
        }
        timer=setInterval(checkStart,500);checkStart();
        return;
      }
      if(!test.attempt&&(test.stopAll||time.now()>=closingTime(test))){
        root().replaceChildren(element('p','New attempts are closed.','cloud-exam-form'));return;
      }
      if (test.attempt) void resume(test,test.attempt);
      else unlock(test);
      return;
    }
    const box = element('div',null,'spark-tests');
    const exams=element('section'),results=element('section'),learning=element('section'),performance=element('section');
    exams.style.cssText=results.style.cssText=learning.style.cssText=performance.style.cssText='min-width:0;display:grid;gap:12px';
    for (const test of tests) {
      // Closed/expired catalog records stay in Firestore for score and rank history,
      // but must not appear in the active Test Centre, even after submission.
      if (test.attempt?.submittedAt || !test.live || time.now() >= ends(test)) continue;
      const row = element('article',null,'mp-test-card');
      const description = element('div',null,'mp-test-card-info');
      description.append(element('h3',test.title));
      const attempt = test.attempt;
      if (test.attemptUnavailable) { row.append(description,element('p','Attempt status unavailable. Refresh to retry.')); exams.append(row); continue; }
      if (attempt?.submittedAt) {
        description.append(element('p',typeof attempt.score==='number'
          ? 'Score: '+attempt.score+' / '+test.maxScore+(attempt.rank ? ' · Batch rank #'+attempt.rank+' of '+attempt.rankSize : '') : 'Submitted · Result pending'));
      } else if (test.live && time.now()<ends(test)) {
        description.append(element('p',test.durationMinutes+' min · '+(test.kind==='pdf'?'PDF paper':'Question paper')));
        if (Number.isFinite(starts(test))) description.append(element('p',indiaTime(starts(test))+' – '+indiaTime(ends(test))));
        const upcoming=time.now()<starts(test);
        if (upcoming&&!attemptPage) {
          row.append(description,element('span','Upcoming','spark-upcoming'));
          exams.append(row);
          continue;
        }
        if (attemptPage) {
          const link = element('a',upcoming?'Enter waiting room':attempt ? 'Resume Test' : 'Attempt Test','spark-test-button');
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
        exams.append(row);
        continue;
      } else {
        continue;
      }
      row.append(description);
      exams.append(row);
    }
    for(const test of tests.filter(t=>typeof t.offlineResult?.score==='number'&&!t.attempt?.submittedAt)){
      const result=test.offlineResult,card=element('section',null,'cloud-exam-form');
      card.append(element('h3',test.title||'Hard-copy test'),element('p','Hard-copy result · '+result.score+' / '+test.maxScore),element('p','Rank #'+result.rank+' of '+result.rankSize),element('p','Marks recorded by your teacher. No online response sheet is available.'));
      results.append(card);
    }
    for(const test of tests.filter(t=>t.absentResult&&!t.offlineResult&&!t.attempt?.submittedAt)){
      const card=submissionCard({...test,attempt:{score:0,responseSheet:test.absentResult.responseSheet||[],answers:{}}},'absent');
      card.prepend(element('p','Absent · Batch rank #'+test.absentResult.rank+' of '+test.absentResult.rankSize));results.append(card);
    }
    const submitted = tests.filter(t=>t.attempt?.submittedAt)
      .sort((a,b)=>millis(b.attempt.submittedAt)-millis(a.attempt.submittedAt));
    if(submitted.length){
      results.append(element('h3','Submitted Tests · Answer Review','spark-review-heading'));
      for(const test of submitted)results.append(submissionCard(test,'centre',false));
    }
    const nav=element('nav');nav.setAttribute('aria-label','Test Centre sections');nav.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px;padding:4px;border-radius:14px';
    const content=element('div');content.style.minWidth='0';
    const tabs=[['exams','My Exams',exams,'▤','#1d4ed8','#eff6ff','Live & upcoming exams'],['results','My Results',results,'✓','#047857','#ecfdf5','Marks & answer copies'],['learning','Smart Revision',learning,'↻','#c2410c','#fff7ed','Practice & improve'],['performance','My Performance',performance,'↗','#6d28d9','#f5f3ff','Track your progress']];
    if(!exams.childElementCount)exams.append(element('p','No live or upcoming exams assigned.','mp-test-empty'));
    if(!results.childElementCount)results.append(element('p','Your submitted tests and published results will appear here.','mp-test-empty'));
    const mounted=new Set();const controls=[];
    function selectTab(id){centreTab=id;for(const [key,b,color,bg] of controls){const selected=key===id;b.setAttribute('aria-pressed',String(selected));b.style.background=selected?color:bg;b.style.color=selected?'#fff':color;b.style.borderColor=color;}const tab=tabs.find(t=>t[0]===id)||tabs[0];if((id==='learning'||id==='performance')&&!mounted.has(id)){mounted.add(id);try{if(owner?.uid&&!reviewLoadError)tab[2].append(mountLearningCentre({tests,uid:owner.uid,mode:id==='performance'?'performance':'revision'}));else tab[2].append(element('p','Refresh tests to load this section.','mp-test-empty'));}catch(error){tab[2].append(element('p','Section unavailable. Refresh to retry.','mp-test-empty'));}}for(const [key,,section] of tabs){section.hidden=key!==id;section.style.display=key===id?'grid':'none';}}
    for(const [id,label,section,symbol,color,bg,description] of tabs){const b=action('',()=>selectTab(id));b.style.cssText='min-width:0;white-space:normal;overflow-wrap:anywhere;padding:14px;text-align:left;border:1px solid;border-radius:14px;font-size:14px;font-weight:700;line-height:1.4;display:grid;gap:5px';const icon=element('span',symbol);icon.setAttribute('aria-hidden','true');icon.style.fontSize='24px';const hint=element('small',description);hint.style.fontWeight='400';b.append(icon,element('strong',label),hint);controls.push([id,b,color,bg]);nav.append(b)}
    content.append(exams,results,learning,performance);box.append(nav,content);selectTab(centreTab);
    if(reviewLoadError)box.append(element('p','Some tests could not be loaded. Refresh to retry.','mp-test-empty'),action('Refresh Tests',()=>void refresh()));
    const legacy = document.getElementById('mp-test-list');
    if (legacy?.textContent.trim() === 'No Test Assigned') legacy.hidden = true;
    root().replaceChildren(box);
    box.addEventListener('mp-show-results',()=>selectTab('results'));
  }

  async function refresh() {
    const user = auth.currentUser;
    if (!user?.email) { reset(); return []; }
    if (owner?.uid !== user.uid) { reset(); owner = user; }
    if (examId) window.addEventListener('online',retryLoad);
    if (refreshTask) return refreshTask;
    const task = (async () => {
      try {
        const clockReady = time.sync();
        const catalog = collection(db,'sparkCatalog',user.email.toLowerCase(),'tests');
        const entries = examId ? [await getDocFromServer(doc(catalog,examId))].filter(item=>item.exists()) : (await getDocs(catalog)).docs;
        if (!isCurrent(user.uid)) return [];
        await clockReady;
        if (!isCurrent(user.uid)) return [];
        const previous = new Map(tests.map(t=>[t.id,t]));
        const rows = await Promise.all(entries.map(async item => {
          const entry = { id:item.id, ...item.data() };
          try {
            const attempt = await getDocFromServer(ownAttempt(item.id,user.uid));
            return { ...entry, attempt:attempt.data() };
          } catch(error) {
            console.warn('Assigned attempt unavailable:',item.id,error.code||error.message);
            return { ...entry, attempt:previous.get(item.id)?.attempt, attemptUnavailable:true };
          }
        }));
        if (!isCurrent(user.uid)) return [];
        reviewLoadError = rows.some(row=>row.attemptUnavailable);
        tests = rows;
        scoreRows = rows.filter(item=>item.attempt?.submittedAt && typeof item.attempt.score==='number').map(item=>({
          testId:item.id,name:item.title,score:item.attempt.score,max:item.maxScore,
          date:dateKey(item.attempt.submittedAt),submittedMs:millis(item.attempt.submittedAt),rank:item.attempt.rank,size:item.attempt.rankSize,
        }));
        scoreRows.push(...rows.filter(t=>typeof t.offlineResult?.score==='number'&&!t.attempt?.submittedAt).map(t=>({testId:t.id,name:t.title+' (Hard copy)',score:t.offlineResult.score,max:t.maxScore,date:dateKey(t.offlineResult.publishedAt),submittedMs:millis(t.offlineResult.publishedAt),rank:t.offlineResult.rank,size:t.offlineResult.rankSize,offline:true})));
        scoreRows.push(...rows.filter(t=>t.absentResult&&!t.offlineResult&&!t.attempt?.submittedAt).map(t=>({testId:t.id,name:t.title+' (Absent)',score:0,max:t.maxScore,date:dateKey(t.absentResult.publishedAt),submittedMs:millis(t.absentResult.publishedAt),rank:t.absentResult.rank,size:t.absentResult.rankSize,absent:true})));
        list();
        return scoreRows;
      } catch(error) {
        if (!isCurrent(user.uid)) return [];
        reviewLoadError = true;
        console.warn('Assigned test catalog unavailable:',error.code||error.message);
        if (examId) root()?.replaceChildren(element('p','Could not load this test. Check your connection and reload this page.','cloud-exam-form'));
        else list();
        return scoreRows;
      }
    })();
    refreshTask=task;
    try { return await task; }
    finally { if(refreshTask===task) refreshTask=undefined; }
  }

  function unlock(test) {
    if (!owner || !root()) return;
    const uid = owner.uid;
    const token = {};
    active = token;
    const form = element('form',null,'cloud-exam-form');
    const label = element('label','Test password');
    const password = element('input');
    form.classList.add('ws-entry');
    password.type = 'password';
    password.autocomplete='off';
    password.placeholder='Enter the password from your teacher';
    password.required = true;
    password.maxLength = 64;
    label.append(password);
    const message = element('p');
    message.setAttribute('role','status');
    const button = element('button','Unlock','spark-test-button');
    button.type = 'submit';
    const reveal=action('Show password',()=>{
      password.type=password.type==='password'?'text':'password';
      reveal.textContent=password.type==='password'?'Show password':'Hide password';
    },'ws-link');
    form.append(cover(test,'Step 1 of 2 · Test access'),label,reveal,button,action('Back',() => { if (examId) location.assign('../'); else { active = undefined; list(); } }),message);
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

  async function readExamPdf(id,meta){
    const bytes=await readPaper(meta,async name=>(await getDocFromServer(doc(paperRef(id),'paper',name))).data());
    return loadPdf(bytes);
  }
  function instructions(test,key,meta) {
    if(test.kind==='pdf')void preloadPdf().catch(()=>{});
    const box = element('section',null,'cloud-exam-form');
    box.classList.add('ws-entry');
    box.append(cover({...test,durationMinutes:meta.durationMinutes},'Step 2 of 2 · Instructions'),
      element('p','Your timer starts when you select Start test.'+(Number.isFinite(ends(test))?' The test closes at '+indiaTime(ends(test))+'.':'')));
    if(meta.omr)box.append(element('p',meta.omr.count+' OMR questions · +'+meta.omr.marks+' correct · −'+meta.omr.penalty+' wrong · Blank 0. Only OMR choices are scored.'));
    box.append(element('p',meta.instructions || 'Read each question carefully and submit before the timer ends.','spark-instructions'));
    const message = element('p'); message.setAttribute('role','status');
    const guidance=element('ul',null,'ws-guidance');
    for(const text of [
      'Answers save on this device. Return here if you lose connection.',
      'Stay on this screen. Switching apps or tabs can trigger a warning.',
      test.kind==='pdf'?'If you reload, attach your answer copy again.':'A timed question keeps counting down after you move away.',
      'Review your answers before submitting. The test submits automatically when time runs out.'
    ])guidance.append(element('li',text));
    box.append(guidance);
    const next = action('Start test',async () => {
      next.disabled = true;
      const user = owner;
      const ref = ownAttempt(test.id,user.uid);
      try {
        if(!navigator.onLine)throw Error('Reconnect to start your test.');
        await time.sync();
        const current=await runTransaction(db,async tx => {
          const catalog=doc(db,'sparkCatalog',user.email.toLowerCase(),'tests',test.id);
          const schedule=(await tx.get(catalog)).data();
          if(frozenAt(schedule,time.now())!==null)throw Error('Your teacher paused the exam. Try again after it resumes.');
          if(!schedule?.live||schedule.stopAll||time.now()<starts(schedule)||time.now()>=closingTime(schedule))throw Error('Test window changed. Reopen this test from your dashboard.');
          const old = await tx.get(ref);
          if (!old.exists()) tx.set(ref,{key,startedAt:serverTimestamp(),studentId:user.email.toLowerCase()});
          return schedule;
        });
        Object.assign(test,current);
        const snapshot = await getDocFromServer(ref);
        if (!isCurrent(user.uid)) return;
        await resume(test,snapshot.data());
      } catch(error) { message.textContent=error.message || 'Could not start the test.'; }
      finally { next.disabled = false; }
    });
    box.append(next,message);
    root()?.replaceChildren(box);
  }

  async function readQuestions(id){
    const read=async key=>(await getDocFromServer(doc(paperRef(id),'paper',key))).data();
    const content=await read('questions');
    if(Array.isArray(content?.questions))return content.questions;
    const count=content?.partCount;
    if(!Number.isInteger(count)||count<1||count>100)throw Error('Invalid paper sections.');
    const parts=await Promise.all(Array.from({length:count},(_,i)=>read('questions-'+i)));
    if(parts.some(p=>!Array.isArray(p?.questions)))throw Error('Missing paper section.');
    return parts.flatMap(p=>p.questions);
  }
  async function resume(test,attempt) {
    if (busy || !attempt?.startedAt || !owner || !root()) return;
    const uid=owner.uid;
    if (attempt.submittedAt) { active=undefined;void refresh();return; }
    busy=true;
    const key='spark-exam:'+uid+':'+test.id+(attempt.reopenId?':'+attempt.reopenId:'');
    const deadline=deadlineFor(attempt.startedAt.toMillis(),test);
    const run = { deadline,reopenId:attempt.reopenId,startedMs:attempt.startedAt.toMillis(),test,key,answers:{},writtenResponse:'',uid };
    run.draft = openAnswerDraft(key, attempt.startedAt.toMillis());
    const loading=element('p','Loading paper…','mp-test-empty');
    root().replaceChildren(loading);
    active=run;
    try {
      const restored=await run.draft.restore();
      Object.assign(run,restored);
      if(attempt.reopenId){
        run.answers={...attempt.answers,...restored.answers};
        run.previousCopy=attempt.answerCopy;
        if(!restored.hasWritten)run.writtenResponse=attempt.writtenResponse||'';
      }
      if (!isCurrent(uid) || active!==run) return;
      if (!Number.isFinite(deadline)) throw Error('Invalid exam schedule. Please contact your teacher.');
      if (!time.calibrated() || time.now()<deadline) {
        const keyDoc=await getDocFromServer(doc(paperRef(test.id),'keys',attempt.key));
        if (!keyDoc.exists()) throw new Error('This test is unavailable.');
        const meta=keyDoc.data();
        if (test.kind==='pdf') {
          run.pdf=await readExamPdf(test.id,meta);
          if(active!==run||!isCurrent(uid)){void run.pdf.destroy();return}
          run.pdfRevision=meta.pdfRevision||'';
          run.omr=meta.omr;
        } else {
          run.questions=await readQuestions(test.id);
          run.questions=orderedQuestions(run.questions,run.key+':'+run.startedMs);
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
    const news=element('div',null,'ws-live-news');
    news.setAttribute('role','status');
    const status=element('p');status.setAttribute('role','status');
    const submit=element('button','Submit Test','spark-test-button');
    submit.type='submit';
    const fields=element('fieldset',null,'spark-attempt-fields');
    const header=element('div',null,'spark-attempt-header');
    const heading=element('h3',run.test.title);
    const connection=element('small');
    connection.style.cssText='display:block;font-size:12px;font-weight:500;margin-top:4px';
    connection.setAttribute('role','status');
    heading.append(connection);
    header.append(heading,clock);
    form.append(header,fields);
    const groups = [];
    const questionNav = element('nav',null,'spark-question-nav');
    questionNav.setAttribute('aria-label','Question navigator');
    const questionButtons = [];
    const flagged = new Set((run.flags || []).map(Number));
    let selected = 0;
    const questionCount = (run.questions || []).length;
    const controls = element('div',null,'spark-attempt-actions');
    const previous = action('Previous',()=>navigate(selected-1),'ws-secondary');
    const next = action('Save & Next',()=>selected===questionCount-1?review.open():navigate(selected+1));
    const sectionTag=element('span',null,'ws-format');
    const mini=element('span',null,'ws-mini');
    const saved=element('small','Autosave on device','ws-saved');
    saved.setAttribute('role','status');
    const info=element('div',null,'ws-info');
    info.append(saved,mini);
    header.append(info,news);
    const visited=new Set();
    const visitKey=run.key+':visited:'+run.startedMs;
    try{for(const i of JSON.parse(sessionStorage.getItem(visitKey)||'[]'))visited.add(i)}catch{}
    function navigate(index){
      showQuestion(index);
      if(form.isConnected)form.scrollIntoView({block:'start'});
    }
    const review=submissionDialog({form,run,flagged,jump:index=>{
      if(run.omr){
        const row=form.querySelectorAll('.mp-omr-row')[index];
        row?.scrollIntoView({block:'center'});row?.querySelector('button')?.focus({preventScroll:true});
      }else navigate(index);
    },submit:()=>void send()});
    const progress = element('span',null,'spark-question-count');
    const mark = action('Mark for review',()=>{
      if(flagged.has(selected)) flagged.delete(selected); else flagged.add(selected);
      save('flag/'+selected,flagged.has(selected));showQuestion(selected);
    },'spark-question-jump spark-mark');
    const answerCount=element('p',null,'spark-answer-count');
    const answerMeter=element('progress',null,'mp-exam-answer-meter');
    const onlineCount=questionCount-(run.questions||[]).filter(q=>q.evaluation==='manual').length;
    answerMeter.max=Math.max(1,onlineCount);answerMeter.value=0;
    answerMeter.setAttribute('aria-label','Online answers entered out of all questions');
    function updateCount() {
      const {answered,blank}=attemptSummary(run,flagged);
      const count=answered.length;
      answerCount.textContent=count+' of '+onlineCount+' answered';
      mini.textContent=run.omr||questionCount?count+' answered · '+blank.length+' blank'+(flagged.size?' · '+flagged.size+' marked':''):'Written paper';
      answerMeter.value=count;
    }
    const limits=new Map(),redraw=new Map();
    let paused=false,requested=false,correctionVersion=run.test.correction?.version,pendingVersion,correctionNote='';
    const questionTime=()=>questionNow(run.test,run.startedMs,time.now());
    function showNews(){
      const lines=[];
      if(paused)lines.push('Exam paused by your teacher. Your timer is frozen. Stay on this page.');
      if(requested)lines.push('Your teacher requested submission. Keep this tab open until confirmed.');
      if(run.test.announcement?.message)lines.push('Teacher · '+run.test.announcement.message);
      if(correctionNote)lines.push(correctionNote);
      news.textContent=lines.join('\n');
    }
    async function syncQuestions(change){
      if(!change||change.version===pendingVersion||change.version===correctionVersion)return;
      pendingVersion=change.version;
      try{
        if(run.omr){
          showOmrModes();
          correctionNote='PDF Q'+change.id.slice(4)+' · '+modeLabel(change.mode);
        }else if(run.questions){
          const fresh=await readQuestions(run.test.id);
          if(active!==run||change.version!==run.test.correction?.version)return;
          const byId=new Map(fresh.map(q=>[q.id,q]));
          for(const [i,q] of run.questions.entries()){
            const updated=byId.get(q.id);
            if(!updated||q.type!==updated.type||JSON.stringify(q.options?.map(o=>o.id))!==JSON.stringify(updated.options?.map(o=>o.id)))
              throw Error('Question layout changed.');
            const changed=q.prompt!==updated.prompt||q.image!==updated.image||q.options?.some((o,k)=>o.text!==updated.options[k].text);
            Object.assign(q,updated);redraw.get(q.id)?.();
            if(changed&&run.answers[q.id]){
              flagged.add(i);run.draft.set('flag/'+i,true);
              questionButtons[i].classList.toggle('spark-flagged',true);
            }
          }
          const index=run.questions.findIndex(q=>q.id===change.id);
          correctionNote='Q'+(index+1)+' · '+modeLabel(change.mode)+' Your answers are saved. Review the change.';
          updateCount();
          mark.textContent=flagged.has(selected)?'Marked for review':'Mark for review';
          mark.setAttribute('aria-pressed',String(flagged.has(selected)));
        }
        correctionVersion=change.version;
      }catch{
        if(active===run&&change.version===run.test.correction?.version)correctionNote='Correction pending. Reconnecting to load the latest paper…';
      }finally{
        if(pendingVersion===change.version)pendingVersion=undefined;
        if(active===run)showNews();
      }
    }
    function modeLabel(mode){return mode==='drop'?'Dropped from scoring.':mode==='bonus'?'Full bonus marks.':'Question updated.'}
    function showOmrModes(){
      if(!run.omr)return;
      form.querySelectorAll('.mp-omr-row').forEach((row,i)=>{
        const mode=run.test.omrModes?.['pdf-'+(i+1)];
        row.querySelector('.ws-mode')?.remove();
        if(mode)row.append(element('small',modeLabel(mode),'ws-mode'));
      });
    }
    function updateLimit(){
      const q=run.questions?.[selected];
      if(!q?.seconds||!limits.has(q.id))return;
      if(!run.timers[q.id]){
        run.timers[q.id]=questionTime()+q.seconds*1000;
        run.draft.set('timer/'+q.id,run.timers[q.id]);
      }
      const left=Math.max(0,Math.ceil((run.timers[q.id]-questionTime())/1000));
      groups[selected].disabled=left===0;
      limits.get(q.id).textContent=left?'Question time · '+left+'s remaining, including time away':'Time up · Answer locked';
    }
    function showQuestion(index) {
      if (index < 0 || index >= questionCount) return;
      selected = index;
      visited.add(index);
      try{sessionStorage.setItem(visitKey,JSON.stringify([...visited]))}catch{}
      const q=run.questions[index];
      sectionTag.textContent='Section '+(q.section||'A')+' · '+(q.evaluation==='manual'?'Hard copy':q.multiple?'Multiple correct':q.type==='mcq'?'Single correct':q.numeric?'Numerical':'Short answer');
      updateLimit();updateCount();
      try { sessionStorage.setItem(run.key+':position:'+run.startedMs,String(index)); } catch {}
      groups.forEach((group,i)=>{group.hidden=i!==selected;});
      questionButtons.forEach((button,i)=>{
        button.classList.toggle('spark-flagged',flagged.has(i));
        button.classList.toggle('ws-visited',visited.has(i));
        button.classList.toggle('ws-manual',run.questions[i].evaluation==='manual');
        if(i===selected) button.setAttribute('aria-current','step');
        else button.removeAttribute('aria-current');
      });
      progress.textContent = 'Question '+(selected+1)+' of '+questionCount;
      mark.textContent = flagged.has(selected) ? 'Marked for review' : 'Mark for review';
      mark.setAttribute('aria-pressed',String(flagged.has(selected)));
      previous.disabled = selected === 0;
      next.textContent=selected===questionCount-1?'Review test':'Save & Next';
    }
    function markAnswered(i,id) {
      const value=run.answers[id];
      questionButtons[i]?.classList.toggle('spark-answered',Boolean(value?.selectedOptionId||value?.textAnswer?.trim()));
    }
    let editNumber=0;
    function save(field, value) {
      const edit=++editNumber;
      const durable=run.draft.set(field, value, backedUp=>{
        if (active!==run || edit!==editNumber || durable) return;
        saved.textContent=backedUp ? 'Answers saved on this device.' : 'Device storage unavailable. Keep this tab open until you submit.';
      });
      saved.textContent=durable ? 'Saved on this device' : 'Saving on this device…';
      if(run.omr)updateCount();
    }
    updateCount();
    if (run.pdf) {
      const grid=element('div',null,'mp-pdf-grid');
      const reader=element('section',null,'mp-pdf-reader');
      const answers=element('section',null,'mp-pdf-answers');
      const update=element('div',null,'mp-pdf-update');
      update.setAttribute('role','status');
      reader.append(update);
      grid.append(reader,answers);fields.append(grid);
      const viewer=mountPaper(reader,run.key+':page:'+run.startedMs);
      viewer.set(run.pdf);
      run.viewer=viewer;
      let loading='',latest=run.pdfRevision,token=0;
      run.syncPdf=async data=>{
        const version=data?.pdfRevision;
        if(!version||active!==run||version===loading||version===run.pdfRevision)return;
        latest=version;loading=version;
        const id=++token;
        update.textContent='Loading updated PDF…';
        try{
          const file=await readExamPdf(run.test.id,data);
          if(active!==run||id!==token){void file.destroy();return}
          viewer.set(file);run.pdf=file;run.pdfRevision=version;
          update.textContent='PDF updated · Your answers are unchanged.';
        }catch{
          if(active===run&&latest===version){
            update.textContent='Showing the earlier PDF. ';
            update.append(action('Retry update',()=>void syncSchedule(true)));
          }
        }finally{if(id===token)loading=''}
      };
      let written=answers;
      if(run.omr){
        const omr=element('section',null,'mp-omr');
        mountOmr(omr,run.omr,run,save,flagged);
        written=element('details');
        written.append(element('summary','Optional notes & answer copy'),element('p','Only OMR selections count towards your score.'));
        answers.append(omr,written);
      }
      const label=element('label','Write your answers with question numbers');
      const input=element('textarea');
      input.maxLength=14000;
      input.value=run.writtenResponse;
      input.addEventListener('input',()=>{run.writtenResponse=input.value;save("written",input.value);});
      label.append(input);written.append(label);
      const uploadLabel=element('label','Attach answer copy (PDF or photo, up to 4 MB). Reattach after a refresh.');
      if(run.previousCopy)written.append(element('p','Previous attachment retained · '+run.previousCopy.name));
      const upload=element('input');
      upload.type='file';
      upload.disabled=!!run.previousCopy;
      upload.accept='.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
      const copyStatus=element('p');
      copyStatus.setAttribute('role','status');
      uploadLabel.append(upload);
      written.append(uploadLabel,copyStatus);
      upload.addEventListener('change',()=>{
        const file=upload.files?.[0];
        run.answerCopy=undefined;
        if (!file) {run.copyTask=undefined;copyStatus.textContent='';return;}
        copyStatus.textContent='Preparing answer copy…';
        const task=encodeAnswerCopy(file).then(copy=>{
          if(run.copyTask!==task) return;
          run.answerCopy=copy;
          status.textContent='';
          copyStatus.textContent=copy.meta.name+' · Ready to submit';
        }).catch(error=>{
          if(run.copyTask!==task) return;
          upload.value='';run.copyTask=undefined;
          copyStatus.textContent=error.message;status.textContent=error.message;
        });
        run.copyTask=task;
      });
    }
    for (const [i,q] of (run.questions||[]).entries()) {
      const group=element('fieldset',null,'cloud-exam-question');
      const legend=element('legend'),optionText=[],image=element('img');
      legend.style.whiteSpace='pre-wrap';group.append(legend);
      image.alt='Question '+(i+1)+' attachment';
      image.style.cssText='max-width:100%;max-height:420px;object-fit:contain;margin:0 0 12px;border-radius:8px';
      group.append(image);
      const refreshQuestion=()=>{
        const scoring=['bonus','drop'].includes(q.liveMode)?modeLabel(q.liveMode):'+'+q.marks+(q.negativeMarks?' / −'+q.negativeMarks:'');
        typeset(legend,(examId?'':(q.section?'Section '+q.section+' · ':'')+(i+1)+'. ')+fullPrompt(q)+' ('+scoring+')');
        image.hidden=!optionImage(q.image);
        if(!image.hidden)image.src=q.image;
        optionText.forEach((span,j)=>typeset(span,String.fromCharCode(65+j)+'. '+q.options[j].text));
      };
      redraw.set(q.id,refreshQuestion);
      if(q.seconds){
        const limit=element('p');limit.style.cssText='font-weight:600;color:#92400e';
        limits.set(q.id,limit);group.append(limit);
      }
      const store=data=>{
        if(paused||requested||run.sending||time.now()>=run.deadline||questionTime()>=run.timers[q.id]){updateLimit();return;}
        run.answers[q.id]=data;save("answer/"+q.id,data);markAnswered(i,q.id);updateCount();};
      if (q.evaluation==='manual') {
        group.append(element('p','Solve this question on your hard-copy answer sheet. Your teacher will enter your marks after checking.','spark-instructions'));
      } else if (q.type==='mcq') {
        if(q.multiple)group.append(element('p','Select all correct options. No partial credit.'));
        const inputs=[];
        for (const [j,option] of q.options.entries()) {
          const label=element('label');
          const input=element('input');input.type=q.multiple?'checkbox':'radio';input.name=q.id;
          input.checked=includesChoice(run.answers[q.id]?.selectedOptionId,option.id);
          input.addEventListener('change',()=>store({selectedOptionId:toggleChoice(q,run.answers[q.id]?.selectedOptionId,option.id)}));
          inputs.push(input);
          const span=element('span');optionText.push(span);label.append(input,span);
          if(optionImage(option.image)){
            const img=element('img');img.src=option.image;img.alt='Option '+String.fromCharCode(65+j);
            img.style.cssText='max-width:75%;max-height:220px;object-fit:contain';label.append(img);
          }
          group.append(label);
        }
        group.append(action('Clear response',()=>{for(const input of inputs)input.checked=false;store({selectedOptionId:''})},'spark-question-jump'));
      } else {
        const input=element('input');input.type='text';input.maxLength=500;
        input.setAttribute('aria-label','Answer to question '+(i+1));
        input.value=run.answers[q.id]?.textAnswer||'';
        if(q.numeric)input.placeholder='Enter a number, e.g. −2.5';
        const hint=element('small');
        input.addEventListener('input',()=>{
          hint.textContent=q.numeric&&input.value.trim()&&decimal(input.value)===null?'Use an integer or decimal, without units.':'';
          store({textAnswer:input.value});
        });group.append(input,hint,action('Clear response',()=>{
          input.value='';hint.textContent='';store({textAnswer:''});input.focus();
        },'spark-question-jump'));
      }
      refreshQuestion();groups.push(group);
      const jump=action(String(i+1),()=>navigate(i),'spark-question-jump');
      jump.setAttribute('aria-label','Question '+(i+1));
      questionButtons.push(jump);
      markAnswered(i,q.id);
      questionNav.append(jump);
      fields.append(group);
    }
    let retryAfter=0, retryDelay=2000;
    function restartClock() {
      if (active!==run || run.sending) return;
      clearTimer();
      timer=setInterval(tick,250);
      tick();
    }
    async function send(automatic=false) {
      if (run.sending || active!==run || paused) return;
      run.sending=true;submit.disabled=true;fields.disabled=true;clearTimer();
      const drawer=form.querySelector('dialog[open]');
      if (drawer) drawer.close();
      status.textContent='Submitting…';
      try {
        if (run.copyTask) await run.copyTask;
        const ref = ownAttempt(run.test.id,run.uid);
        const latestDraft=run.draft.read();
        Object.assign(run.answers,latestDraft.answers);
        if(latestDraft.hasWritten)run.writtenResponse=latestDraft.writtenResponse;
        const response = { submittedAt:serverTimestamp(), answers:run.answers,writtenResponse:run.writtenResponse };
        function writeResponse(writer) {
          writer.update(ref, run.answerCopy ? {...response,answerCopy:run.answerCopy.meta} : response);
          run.answerCopy?.parts.forEach((base64,i)=>writer.set(doc(ref,'answerCopy',String(i)),{base64}));
        }
        const changed=await runTransaction(db,async tx=>{
          const data=(await tx.get(assignment)).data();
          const latest=deadlineFor(run.startedMs,data);
          if(!data?.live||!Number.isFinite(latest))throw Error('Schedule unavailable. Waiting to reconnect.');
          if(frozenAt(data,time.now())!==null||(automatic&&!forced(data,run.startedMs)&&latest>time.now()))return data;
          const existing=(await tx.get(ref)).data();
          if(existing?.submittedAt)return null;
          if(existing?.startedAt?.toMillis()!==run.startedMs||existing.reopenId!==run.reopenId)throw Error('Attempt changed. Please reopen the test.');
          writeResponse(tx);
          return null;
        });
        if(active!==run)return;
        if(changed){
          run.sending=false;submit.disabled=false;fields.disabled=false;
          applySchedule(changed);restartClock();return;
        }
        if (active!==run) return;
        run.draft.clear();
        try {
          sessionStorage.removeItem(run.key+':position:'+run.startedMs);
          sessionStorage.removeItem(run.key+':page:'+run.startedMs);
          sessionStorage.removeItem(visitKey);
          sessionStorage.removeItem(run.key+':switches:'+run.startedMs);
        } catch {}
        run.stopSchedule?.();
        active=undefined;
        await refresh();
      } catch(error) {
        if (active!==run) return;
        run.sending=false;submit.disabled=paused||requested;fields.disabled=paused||requested||time.now()>=run.deadline;
        status.textContent=error.code==='permission-denied'?'The test window closed or this attempt was already submitted.':error.message;
        retryAfter=performance.now()+retryDelay;
        retryDelay=Math.min(30000,retryDelay*2);
        if (!fields.disabled || (automatic && error.code!=='permission-denied')) timer=setInterval(tick,250);
      }
    }
    const assignment = doc(db,'sparkCatalog',owner.email.toLowerCase(),'tests',run.test.id);
    let revision=0, confirmed=false, listenerFailed=false, reading=false;
    function showConnection() {
      const offline=!navigator.onLine;
      connection.textContent=offline ? 'Offline · Keep this tab open' :
        !confirmed ? 'Checking exam schedule…' :
        !time.calibrated() ? 'Using device time · Retrying sync' :
        listenerFailed ? 'Live connection interrupted · Checking periodically' : 'Exam time synced';
      connection.style.color=offline || !confirmed || listenerFailed || !time.calibrated() ? '#92400e' : '#047857';
    }
    function applySchedule(data) {
      if (active!==run) return;
      const end=deadlineFor(run.startedMs,data);
      confirmed=Boolean(data?.live && Number.isFinite(end));
      showConnection();
      if(confirmed&&run.syncPdf)void run.syncPdf(data);
      if(!confirmed)return;
      const wasPaused=paused,wasRequested=requested;
      Object.assign(run.test,data);
      paused=frozenAt(data,time.now())!==null;
      requested=forced(data,run.startedMs);
      showNews();
      void syncQuestions(data.correction);
      if(paused||requested){
        const open=form.querySelector('dialog[open]');if(open)open.close();
      }
      if(end===run.deadline&&paused===wasPaused&&requested===wasRequested)return;
      const change=end-run.deadline;
      run.deadline=end;
      Object.assign(run.test,{durationMinutes:data.durationMinutes,endsAt:data.endsAt});
      if (!run.questions && !run.pdf && time.now()<end) {
        run.stopSchedule();
        active=undefined;
        clearTimer();
        void refresh();
        return;
      }
      if (run.sending) return;
      fields.disabled=time.now()>=end;
      status.textContent=paused||requested?'':wasPaused?'Exam resumed.':change>0?'Your exam time has been extended.':'Your exam time has been reduced. Check the timer.';
      retryAfter=0;
      restartClock();
    }
    async function syncSchedule(event) {
      if (active!==run || (document.hidden && time.calibrated())) return;
      if (!navigator.onLine) {
        confirmed=false;
        showConnection();
        return;
      }
      if (event || !time.calibrated()) {
        await time.sync(Boolean(event));
        if (active!==run) return;
        showConnection();
      }
      // A healthy snapshot stream needs no repeated Firestore reads.
      if (reading || (!event && confirmed && !listenerFailed)) return;
      reading=true;
      const before=revision;
      try {
        const snap=await getDocFromServer(assignment);
        if (before===revision && active===run) {
          retryAfter=0;
          applySchedule(snap.data());
        }
      } catch {
        if (before===revision && active===run) { confirmed=false; showConnection(); }
      } finally { reading=false; }
    }
    showConnection();
    const unsubscribe=onSnapshot(assignment,{includeMetadataChanges:true},snap=>{
      if (active!==run) return;
      revision++;
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
        confirmed=false;
        showConnection();
        return;
      }
      applySchedule(snap.data());
    },()=>{ listenerFailed=true; void syncSchedule(); });
    const poll=setInterval(()=>{
      void syncSchedule();
      if(navigator.onLine&&active===run)void syncQuestions(run.test.correction);
    },15000);
    const events=['pageshow','online','offline'];
    for (const event of events) window.addEventListener(event,syncSchedule);
    document.addEventListener('visibilitychange',syncSchedule);
    const stopWarnings=watchVisibility(run,form);
    run.stopSchedule=()=>{
      stopWarnings();
      run.viewer?.close();
      unsubscribe();
      clearInterval(poll);
      for (const event of events) window.removeEventListener(event,syncSchedule);
      document.removeEventListener('visibilitychange',syncSchedule);
    };
    function tick() {
      if (active!==run || run.sending) return;
      const pause=frozenAt(run.test,time.now());
      if(paused!==(pause!==null)){
        paused=pause!==null;showNews();
      }
      form.classList.toggle('ws-paused',paused);
      submit.disabled=paused||requested;
      if(paused||requested){
        fields.disabled=true;
        if(paused){
          clock.textContent=countdown(run.deadline-run.test.breaks.at(-1).until)+' paused';
          return;
        }
        if(navigator.onLine&&performance.now()>=retryAfter)void send(true);
        return;
      }
      updateLimit();
      const seconds=Math.max(0,Math.ceil((run.deadline-Math.max(time.now(),run.startedMs))/1000));
      const remaining=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      clock.textContent=remaining+' remaining';
      clock.classList.toggle('ws-urgent',seconds<=300);
      review.timer.textContent=remaining+' remaining';
      if (!seconds) {
        fields.disabled=true;
        if (!navigator.onLine) {
          status.textContent='Time up · Keep this tab open. Submission will retry when online.';
        } else if (!time.calibrated()) {
          status.textContent='Verifying exam time before automatic submission…';
        } else if (performance.now()>=retryAfter) void send(true);
      } else if (fields.disabled) {
        fields.disabled=false;
        status.textContent='Exam clock synchronized. You can continue.';

      }
    }
    if (examId && questionCount) {
      const sidebar=element('aside',null,'spark-attempt-sidebar');
      const legend=element('div',null,'mp-exam-palette-legend');
      for(const [label,cls] of [['Answered','answered'],['Visited · blank','visited'],['Not visited','unanswered'],['Marked for review','flagged'],['Current question','current']]){
        const key=element('span',label);key.className='mp-exam-palette-key '+cls;legend.append(key);
      }
      sidebar.append(element('h4','Question Navigator'),answerCount,answerMeter,legend,questionNav);
      if(run.questions.some(q=>q.evaluation==='manual'))legend.append(element('span','Hard copy','mp-exam-palette-key manual'));
      if(run.questions.some(q=>q.evaluation==='manual'))sidebar.append(element('p','Hard-copy answers are not counted as online answers.','mp-exam-palette-note'));
      const drawer=element('dialog',null,'spark-palette-sheet');
      drawer.setAttribute('aria-label','Question Navigator');
      const drawerBar=element('div',null,'spark-palette-bar');
      const drawerBody=element('div',null,'spark-palette-body');
      drawerBar.append(element('strong','Jump to a question'),action('Close',()=>drawer.close()));
      drawer.append(drawerBar,drawerBody);
      const jumpMenu=action('Questions',()=>{
        drawerBody.append(sidebar);
        drawer.showModal();
      },'spark-test-button spark-mobile-palette');
      jumpMenu.setAttribute('aria-haspopup','dialog');
      drawer.addEventListener('close',()=>layout.append(sidebar));
      questionNav.addEventListener('click',event=>{
        if(drawer.open && event.target.closest('button')) drawer.close();
      });
      const box=element('div',null,'spark-attempt-question');
      const meta=element('div',null,'ws-meta');
      meta.append(progress,sectionTag);
      box.append(meta,fields,mark,controls);
      const layout=element('div',null,'spark-workspace-grid');
      layout.append(box,sidebar);form.append(layout,drawer);
      controls.append(previous,jumpMenu,next);
      let position=0;
      try { position=Number(sessionStorage.getItem(run.key+':position:'+run.startedMs)); } catch {}
      updateCount();
      showQuestion(Number.isInteger(position) && position>=0 && position<questionCount ? position : 0);
    }
    if (examId) {
      header.append(submit);
      form.classList.add('spark-live-attempt');
      header.append(status);
    } else {
      form.append(submit,status);
    }
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(run.sending||paused||requested)return;
      if(run.copyTask&&!run.answerCopy){
        status.textContent='Wait for the answer copy to finish processing.';
        return;
      }
      review.open();
    });
    root()?.replaceChildren(form);
    requested=forced(run.test,run.startedMs);
    showOmrModes();showNews();restartClock();
  }

  function dashboardFocus(){
    const now = time.now();
    const open = tests.filter(t => !t.attemptUnavailable && !t.attempt?.submittedAt && t.live && starts(t)<=now && now<ends(t));
    const current = open.find(t => t.attempt) || open[0];
    if(current) return {active:true,text:(current.attempt ? 'In progress · ' : 'Live test · ') + current.title + (Number.isFinite(ends(current)) ? ' · Until ' + indiaTime(ends(current)) : ''),button:'Open Test Centre'};
    const upcoming = tests.filter(t => t.live && !t.attempt?.submittedAt && starts(t)>now).sort((a,b)=>starts(a)-starts(b))[0];
    if(upcoming) return {text:upcoming.title + ' · ' + indiaTime(starts(upcoming)),button:'View test schedule'};
    const last = tests.filter(t => t.attempt?.submittedAt).sort((a,b)=>millis(b.attempt.submittedAt)-millis(a.attempt.submittedAt))[0];
    if(last) return {target:'review-' + last.id,text:last.title + ' · Submitted ' + indiaTime(millis(last.attempt.submittedAt)),button:last.attempt.responseSheet?.length ? 'Review my answers' : 'View submission'};
    return null;
  }
  function weekSchedule(){
    return tests.filter(t => t.live && !t.attempt?.submittedAt && Number.isFinite(starts(t)) && time.now() < ends(t))
      .map(t => ({title:t.title,kind:'Test',date:new Date(starts(t)).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'}),
        time:new Date(starts(t)).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}),target:'mp-test-centre'}));
  }
  function academicSnapshot(){if(!owner?.uid||owner.uid!==auth.currentUser?.uid||reviewLoadError)return {scores:[],revision:{}};const d=learningData(tests);let saved={};try{saved=JSON.parse(localStorage.getItem('mp-revision-v1:'+owner.uid)||'{}')||{}}catch{}const corrected=d.mistakes.filter(r=>saved[r.key]===JSON.stringify([r.correctOptionId,r.correctAnswerDisplay])).length;return {scores:scoreRows.slice(),revision:{corrected,remaining:d.mistakes.length-corrected}}} 
  return { refresh,reset,dashboardFocus,weekSchedule,academicSnapshot };
}
