import {applyControl} from './live-actions.mjs';
import {controlledDeadline,frozenAt} from '../../js/exams/control-time.mjs';
import {createExamClock} from '../../js/exams/live-time.mjs?v=2';

export function makeRoom(React,api,Field){
  const h=React.createElement,use=React.useState;
  function Correction({q,pdf,busy,run}){
    const [prompt,setPrompt]=use(q.prompt||''),[mode,setMode]=use(q.liveMode||'normal');
    const [options,setOptions]=use(Object.fromEntries((q.options||[]).map(o=>[o.id,o.text])));
    const [image,setImage]=use(''),[loading,load]=use(false),[error,report]=use('');
    return h('div',{className:'mp-control-stack'},
      !pdf&&h(Field,{value:prompt,'aria-label':'Updated question',onChange:e=>setPrompt(e.target.value)}),
      !pdf&&(q.options||[]).map((o,i)=>h('div',{key:o.id},'Option '+String.fromCharCode(i+65),
        h(Field,{value:options[o.id],onChange:e=>setOptions({...options,[o.id]:e.target.value})}))),
      !pdf&&h('label',null,'Replace question image',h('input',{type:'file',disabled:loading,accept:'image/png,image/webp,image/jpeg',onChange:async e=>{
        const file=e.target.files?.[0];if(!file)return;
        load(true);report('');setImage('');
        try{setImage(await api.compress(file,120000))}catch(err){report(err.message)}finally{load(false)}
      }})),
      !pdf&&(image||q.image)&&h('img',{src:image||q.image,alt:'Question preview',style:{maxHeight:190,maxWidth:'100%'}}),
      h('label',null,'Scoring',h('select',{value:mode,onChange:e=>setMode(e.target.value)},
        h('option',{value:'normal'},'Normal marking'),
        h('option',{value:'bonus'},'Bonus · full marks for all submissions'),
        h('option',{value:'drop'},'Drop · remove marks from maximum'))),
      h('small',null,pdf?'Use Replace live PDF for paper content.':'Keep option order unchanged. Existing choices and the key stay linked to their original IDs.'),
      error&&h('span',{role:'alert'},error),
      h('button',{type:'button',disabled:busy||loading||!!error,onClick:()=>run({type:'question',id:q.id,prompt,options,image,mode},
        'Apply this correction to every assigned student? Scoring changes also affect submitted tests when evaluated.')},'Apply correction'));
  }
  return function LiveRoom({paper,db,rows,clock,onChanged}){
    const [message,notify]=use(''),[minutes,setMinutes]=use('5'),[busy,setBusy]=use(false),[status,report]=use('');
    const [uid,select]=use(''),[qid,choose]=use('');
    const student=rows?.find(r=>r.uid===uid);
    const paused=frozenAt(paper,clock)!==null;
    const questions=(paper.source?.questions||[]).filter(q=>q.evaluation!=='manual');
    const q=questions.find(item=>item.id===qid);
    async function run(cmd,confirmation){
      if(busy||(confirmation&&!confirm(confirmation)))return;
      setBusy(true);report('Checking the current test…');
      try{
        const time=createExamClock();
        if(!await time.sync())throw Error('Time verification failed. Retry when connected.');
        const patch=await applyControl({...api,cmd:{...cmd,minutes,uid},db,paper,now:time.now,revision:crypto.randomUUID()});
        onChanged(patch);
        report(cmd.type.startsWith('force')?'Submission requested. Confirm receipt in Submitted. Offline students must reconnect while the test is open.':
          cmd.type==='reopen'?'Reopened. The student can resume their previous answers.':'Saved. Connected attempts will update automatically.');
        if(cmd.type==='notice')notify('');
      }catch(e){report(e.message||'Control failed. Check your connection.')}finally{setBusy(false)}
    }
    const button=(text,type,confirmText,disabled=false)=>h('button',{type:'button',disabled:disabled||busy,onClick:()=>run({type},confirmText)},text);
    const duration=()=>h('label',null,'Minutes',h('input',{type:'number',min:1,max:240,value:minutes,onChange:e=>setMinutes(e.target.value)}));
    return h('section',{className:'mp-room'},
      h('div',{className:'mp-control-row'},h('strong',null,'Live controls'),
        h('span',null,paused?'Paused · resumes in '+Math.ceil((paper.breaks.at(-1).until-clock)/1000)+'s':paper.stopAll?'Submission requested':'Running')),
      h('div',{className:'mp-control-row'},!paused&&duration(),paused?button('Resume now','resume','Resume the paper for everyone?'):
        button('Pause exam','pause','Pause for '+minutes+' minutes? Timers will resume automatically unless you resume earlier.',paper.stopAll)),
      h('details',null,h('summary',null,'Announcement'),
        paper.announcement?.message&&h('p',null,paper.announcement.message),
        h('textarea',{maxLength:500,placeholder:'Message for everyone taking this paper',value:message,onChange:e=>notify(e.target.value)}),
        h('div',{className:'mp-control-row'},h('button',{type:'button',disabled:busy||!message.trim(),onClick:()=>run({type:'notice',message})},'Show message'),
          h('button',{type:'button',disabled:busy||!paper.announcement?.message,onClick:()=>run({type:'notice',message:''})},'Clear message'))),
      h('details',null,h('summary',null,'Individual student'),
        h('select',{'aria-label':'Select attempt',value:uid,onChange:e=>select(e.target.value)},
          h('option',{value:''},'Choose a started attempt'),...(rows||[]).map(r=>h('option',{key:r.uid,value:r.uid},r.studentId+' · '+(r.submittedAt?'Submitted':'Not submitted')))),
        student&&h('div',{className:'mp-control-row'},duration(),student.submittedAt?
          button('Reopen attempt','reopen','Archive the last submission and reopen '+student.studentId+' for at least '+minutes+' minutes from now?',paused):
          h(React.Fragment,null,button('Add extra time','extra','Give '+student.studentId+' another '+minutes+' minutes?',paused),
            button('Force submit','force','Request immediate submission from '+student.studentId+'?',paused)))),
      questions.length>0&&h('details',null,h('summary',null,'Correct a question or change scoring'),
        h('select',{'aria-label':'Choose question',value:qid,onChange:e=>choose(e.target.value)},
          h('option',{value:''},'Select a question'),...questions.map(item=>h('option',{key:item.id,value:item.id},
          'Q'+(paper.source.questions.indexOf(item)+1)+' · '+(item.prompt||'Image question').slice(0,65)))),
        q&&h(Correction,{key:q.id,q,pdf:paper.kind==='pdf',busy,run})),
      h('details',null,h('summary',null,'Emergency submission'),
        h('p',null,'Stops new starts. Open attempts submit when connected. Keep the exam open until submissions arrive.'),
        button('Request all submissions','forceAll','Stop new starts and submit all active attempts now?',paused||paper.stopAll)),
      h('p',{role:'status'},status));
  };
}

export function inProgress(row,paper,now){
  const start=row.startedAt?.toMillis?.();
  const schedule={...paper,extraMs:paper.individual?.[row.uid]?.extraMs||0};
  return !row.submittedAt&&now<controlledDeadline(start,schedule);
}
