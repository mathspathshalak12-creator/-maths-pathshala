// Read-only learning tools. Never writes official attempts or scores.
export function releasedReview(test, now=Date.now()){
 const end=test.endsAt?.toMillis?.()??Infinity;
 if(test.attemptUnavailable || (test.live && now<end))return null;
 const result=test.attempt?.submittedAt?test.attempt:test.absentResult;
 return result&&typeof result.score==='number'&&Array.isArray(result.responseSheet)?result:null;
}
export function learningData(tests,now=Date.now()){
 const released=tests.map(test=>({test,result:releasedReview(test,now)})).filter(x=>x.result);
 const attempted=released.filter(x=>x.test.attempt?.submittedAt&&Number(x.test.maxScore)>0).sort((a,b)=>(a.result.submittedAt?.toMillis?.()??0)-(b.result.submittedAt?.toMillis?.()??0));
 const history=attempted.map(({test,result})=>({id:test.id,title:test.title,score:result.score,max:test.maxScore,percent:Math.round(result.score/test.maxScore*100),rank:result.rank,size:result.rankSize}));
 const objective=r=>!r.manuallyOverridden&&r.correctAnswerDisplay!=='Hard-copy evaluation'&&typeof r.isCorrect==='boolean';
 const practice=released.flatMap(({test,result})=>result.responseSheet.filter(r=>objective(r)&& (r.questionPrompt||r.questionImage)&& (r.questionType==='mcq'?r.options?.length&&r.correctOptionId:typeof r.correctAnswerDisplay==='string'&&r.correctAnswerDisplay.trim())).map(r=>({...r,key:test.id+':'+r.questionId,testTitle:test.title,absent:!test.attempt?.submittedAt})));
 const mistakes=practice.filter(r=>!r.absent&&!r.isCorrect);
 const recent=history.slice(-5);
 const readiness=recent.length>=3?Math.round(recent.reduce((n,r)=>n+r.percent,0)/recent.length):null;
 return {released,history,practice,mistakes,readiness};
}
export function mountLearningCentre({tests,uid,now=Date.now()}){
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=String(txt);if(cls)n.className=cls;return n};
 const button=(txt,fn)=>{const b=el('button',txt,'spark-test-button');b.type='button';b.onclick=fn;return b};
 const panel=el('section',null,'cloud-exam-form');panel.append(el('h3','Smart Learning Centre'),el('p','Practice and analysis only — official exam marks and ranks never change.'));
 const data=learningData(tests,now), key='mp-revision-v1:'+uid;let corrected={};try{corrected=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 const signature=r=>JSON.stringify([r.correctOptionId,r.correctAnswerDisplay]);
 const done=r=>corrected[r.key]===signature(r);
 const summary=el('p');const update=()=>summary.textContent=data.mistakes.length+' reviewable mistakes · '+data.mistakes.filter(done).length+' corrected in practice on this device';update();panel.append(summary);
 const practiceBox=el('section');let run=[],at=0;
 function start(rows){run=rows.slice();at=0;draw()}
 function draw(){practiceBox.replaceChildren();if(at>=run.length){practiceBox.append(el('p',run.length?'Practice complete.':'No eligible published questions available.'));return}
 const r=run[at];practiceBox.append(el('h4','Practice '+(at+1)+' / '+run.length+' · '+r.testTitle),el('p',r.questionPrompt||''));
 if(typeof r.questionImage==='string'&&/^data:image\/(png|jpeg|webp);base64,/i.test(r.questionImage)){const img=el('img');img.src=r.questionImage;img.alt='Question attachment';img.style.cssText='max-width:100%;max-height:420px;object-fit:contain';practiceBox.append(img)}
 const status=el('p');let locked=false;function check(ok){if(locked)return;locked=true;status.textContent=ok?'Correct!':'Correct answer: '+r.correctAnswerDisplay;if(ok){corrected[r.key]=signature(r);try{localStorage.setItem(key,JSON.stringify(corrected))}catch{}update()}practiceBox.querySelectorAll('button,input').forEach(n=>n.disabled=true);practiceBox.append(button('Next question',()=>{at++;draw()}))}
 if(r.questionType==='mcq'){for(const o of r.options)practiceBox.append(button(o.text,()=>check(String(o.id)===String(r.correctOptionId))))}else{const inp=el('input');inp.placeholder='Your answer';practiceBox.append(inp,button('Check answer',()=>check(inp.value.trim().toLowerCase()===r.correctAnswerDisplay.trim().toLowerCase())))}
 practiceBox.append(status,button('Exit practice',()=>{run=[];practiceBox.replaceChildren()}))}
 panel.append(button('Retry wrong questions',()=>start(data.mistakes.filter(r=>!done(r)))),button('Personal revision test (up to 10)',()=>start(data.mistakes.filter(r=>!done(r)).slice(0,10))),practiceBox);
 const missed=el('details');missed.append(el('summary','Missed Exam Practice'));for(const {test} of data.released.filter(x=>!x.test.attempt?.submittedAt)){const rows=data.practice.filter(r=>r.absent&&r.testTitle===test.title&&r.key.startsWith(test.id+':'));missed.append(el('p',test.title),button('Practice available questions ('+rows.length+')',()=>start(rows)))}panel.append(missed);
 const book=el('details');book.append(el('summary','My Mistake Book'));for(const r of data.mistakes){const item=el('article',null,'spark-review-question');item.append(el('p',r.testTitle+' · '+(r.section||'General')),el('p',r.questionPrompt||'Image question'),el('p','Your answer: '+(r.selectedOptionText||r.textAnswer||'Unanswered')),el('p','Correct answer: '+r.correctAnswerDisplay),button('Retry this question',()=>start([r])));book.append(item)}panel.append(book);
 const report=el('details');report.append(el('summary','Performance Journey & Reports'));for(const h of data.history){const row=el('div');row.append(el('p',h.title+' · '+h.score+'/'+h.max+' · '+h.percent+'%'+(h.rank?' · Rank '+h.rank+'/'+h.size:'')));const bar=el('progress');bar.max=100;bar.value=Math.max(0,Math.min(100,h.percent));bar.style.width='100%';row.append(bar);report.append(row)}
 for(const {test,result} of data.released.filter(x=>x.test.attempt?.submittedAt)){const section=el('details');section.append(el('summary',test.title+' — section report'));const groups=new Map();for(const r of result.responseSheet){const name=r.section||'General',g=groups.get(name)||{score:0,max:0};g.score+=Number(r.marksAwarded)||0;g.max+=Number(r.maxMarks)||0;groups.set(name,g)}for(const [name,g] of groups)section.append(el('p','Section '+name+': '+g.score+'/'+g.max));const obj=result.responseSheet.filter(r=>!r.manuallyOverridden&&typeof r.isCorrect==='boolean'&&r.correctAnswerDisplay!=='Hard-copy evaluation');const tried=obj.filter(r=>r.isAttempted);if(tried.length)section.append(el('p','Objective accuracy: '+Math.round(tried.filter(r=>r.isCorrect).length/tried.length*100)+'%'));report.append(section)}
 report.append(el('p',data.readiness===null?'Preparation indicator needs at least 3 published tests.':'Preparation indicator: '+data.readiness+'% · average of last '+Math.min(5,data.history.length)+' completed test percentages, not a board prediction.'));panel.append(report);
 const calendar=el('details');calendar.append(el('summary','Exam Calendar'));for(const t of tests.filter(t=>t.live&&!t.attempt?.submittedAt&&(t.endsAt?.toMillis?.()??0)>now).sort((a,b)=>(a.startsAt?.toMillis?.()??0)-(b.startsAt?.toMillis?.()??0))){const date=t.startsAt?.toMillis?.();calendar.append(el('p',t.title+' · '+(date?new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'Schedule unavailable')+' · '+t.maxScore+' marks · '+t.durationMinutes+' min'))}panel.append(calendar);return panel;
}
