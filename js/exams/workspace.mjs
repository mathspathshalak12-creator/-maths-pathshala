export function countdown(ms){
  const total=Math.max(0,Math.ceil(ms/1000));
  const pad=n=>String(n).padStart(2,'0');
  return [Math.floor(total/3600),Math.floor(total/60)%60,total%60].map(pad).join(':');
}

export function attemptSummary(run,flagged=new Set()){
  const rows=run.omr?Array.from({length:run.omr.count},(_,i)=>({id:'pdf-'+(i+1)})):run.questions||[];
  const blank=[],marked=[],manual=[],answered=[];
  rows.forEach((q,i)=>{
    if(flagged.has(i))marked.push(i);
    if(q.evaluation==='manual'){manual.push(i);return}
    const answer=run.answers[q.id];
    (answer?.selectedOptionId||answer?.textAnswer?.trim()?answered:blank).push(i);
  });
  return {blank,marked,manual,answered};
}

function node(tag,text,cls){
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function button(label,fn,cls='ws-secondary'){
  const b=node('button',label,cls);
  b.type='button';b.addEventListener('click',fn);
  return b;
}

export function cover(test,label){
  const head=node('div',null,'ws-cover');
  const facts=node('div',null,'ws-facts');
  for(const text of [test.kind==='pdf'?'PDF paper':'Digital paper',test.durationMinutes+' min',test.maxScore?test.maxScore+' marks':'']){
    if(text)facts.append(node('span',text));
  }
  head.append(node('small',label),node('h2',test.title),facts);
  return head;
}

export function submissionDialog({form,run,flagged,jump,submit}){
  const dialog=node('dialog',null,'ws-summary');
  dialog.setAttribute('aria-label','Review and submit');
  const timer=node('strong');
  const close=()=>dialog.close();
  form.append(dialog);
  function open(){
    if(run.sending||dialog.open)return;
    const {answered,blank,marked,manual}=attemptSummary(run,flagged);
    const top=node('div',null,'ws-summary-top');
    top.append(node('small','FINAL CHECK'),timer);
    dialog.replaceChildren(top,node('h2','Review and submit'),node('p',run.test.title));
    if(run.questions||run.omr){
      const stats=node('div',null,'ws-stats');
      for(const [label,items] of [['Answered',answered],['Blank',blank],['For review',marked],['Hard copy',manual]]){
        if(label==='Hard copy'&&!items.length)continue;
        const card=node('div');
        card.append(node('strong',String(items.length)),node('span',label));stats.append(card);
      }
      dialog.append(stats);
      if(marked.length)dialog.append(node('p','Marked answers are included in your score.'));
      if(manual.length)dialog.append(node('p','Your teacher will check hard-copy questions separately.'));
      for(const [label,items] of [['Blank questions',blank],['Marked for review',marked]]){
        if(!items.length)continue;
        const list=node('div',null,'ws-jumps');
        for(const index of items)list.append(button('Q'+(index+1),()=>{close();jump(index)}));
        dialog.append(node('h4',label),list);
      }
    }
    if(run.pdf){
      const file=run.answerCopy?.meta.name||run.previousCopy?.name;
      dialog.append(node('p',run.writtenResponse.trim()?'Written response included.':'No written response.'),
        node('p',file?'Attached · '+file:'No answer copy attached.'));
      if(!run.omr&&!file&&!run.writtenResponse.trim())dialog.append(node('p','You are about to submit an empty answer sheet.','ws-error'));
    }
    const buttons=node('div',null,'ws-confirm');
    const back=button('Keep working',close);
    const confirm=button('Confirm submission',()=>{close();submit()},'spark-test-button');
    if(!navigator.onLine)dialog.append(node('p','Offline. Keep this tab open until submission is confirmed.','ws-error'));
    buttons.append(back,confirm);
    dialog.append(node('p','Submission ends your attempt. The timer keeps running during review.'),buttons);
    dialog.showModal();back.focus();
  }
  return {open,timer};
}

// A hidden document is ambiguous on mobile. Only warn, and exempt the file picker.
export function watchVisibility(run,container){
  const key=run.key+':switches:'+run.startedMs;
  let count=0,away=false,picker=false,release;
  try{count=Number(sessionStorage.getItem(key))||0}catch{}
  const notice=node('div',null,'ws-switch');
  notice.hidden=true;notice.setAttribute('role','alert');
  const text=node('span');
  notice.append(text,button('Dismiss',()=>notice.hidden=true));
  container.append(notice);
  function finishPicker(){
    clearTimeout(release);
    release=setTimeout(()=>{picker=false},350);
  }
  function change(){
    if(run.sending)return;
    if(document.hidden){away=!picker;return}
    if(picker)finishPicker();
    if(!away)return;
    away=false;count++;
    try{sessionStorage.setItem(key,String(count))}catch{}
    text.textContent='Warning '+count+' · The test screen was hidden. Stay on this page. Your timer is still running.';
    notice.hidden=false;
  }
  const file=container.querySelector('input[type=file]');
  function select(){clearTimeout(release);picker=true}
  function focus(){if(picker)finishPicker()}
  file?.addEventListener('click',select);
  file?.addEventListener('change',finishPicker);
  file?.addEventListener('cancel',finishPicker);
  document.addEventListener('visibilitychange',change);
  window.addEventListener('focus',focus);
  return ()=>{
    clearTimeout(release);
    document.removeEventListener('visibilitychange',change);
    window.removeEventListener('focus',focus);
    file?.removeEventListener('click',select);
    file?.removeEventListener('change',finishPicker);
    file?.removeEventListener('cancel',finishPicker);
  };
}
