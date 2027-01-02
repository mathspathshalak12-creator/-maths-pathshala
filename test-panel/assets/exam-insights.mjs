import {controlledDeadline,frozenAt} from '../../js/exams/control-time.mjs';
import {planPaper,rankPlan,validMarks} from './result-planner.mjs?v=1';

export function roster(paper,attempts,now){
  const byId=new Map(), pause=frozenAt(paper,now);
  for(const a of attempts){
    const id=a.studentId;
    byId.set(id,byId.has(id)?null:a);
  }
  return (paper.recipientIds||[]).map(id=>{
    const a=byId.get(id), offline=Object.hasOwn(paper.offlineMarksByStudent||{},id);
    if(a===null||offline&&a?.submittedAt)return [id,'Check records','—'];
    if(offline)return [id,'Hard copy','—'];
    if(a?.submittedAt)return [id,'Submitted',new Date(a.submittedAt.toMillis()).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST'];
    if(!a)return [id,paper.stopAll?'Start closed':'Not started','—'];
    const end=controlledDeadline(a.startedAt?.toMillis?.(),{...paper,extraMs:paper.individual?.[a.uid]?.extraMs||0});
    if(!Number.isFinite(end))return [id,'Check records','—'];
    const left=Math.ceil((end-(pause===null?now:paper.breaks.at(-1).until))/1000);
    if(left<=0)return [id,'Expired','—'];
    if(paper.stopAll&&!a.reopenId)return [id,'Submission requested','—'];
    return [id,pause===null?'Running':'Paused',Math.floor(left/60)+':'+String(left%60).padStart(2,'0')];
  });
}

export function analyse(paper,submissions){
  const ids=new Set(paper.recipientIds), rows=submissions.filter(r=>ids.has(r.studentId));
  const pending=rows.filter(r=>!r.ready||!validMarks(r.score,paper.maxScore));
  const offline=Object.keys(paper.offlineMarksByStudent||{}).filter(id=>ids.has(id));
  const absent=[...ids].filter(id=>!offline.includes(id)&&!rows.some(r=>r.studentId===id));
  const questions=(paper.source?.questions||[]).flatMap((q,i)=>{
    if(q.evaluation==='manual'||q.liveMode==='drop'||q.liveMode==='bonus')return [];
    const answers=rows.map(r=>r.review?.find(a=>a.questionId===q.id)).filter(Boolean);
    if(!answers.length)return [];
    const attempted=answers.filter(a=>a.isAttempted),correct=attempted.filter(a=>a.isCorrect).length;
    return [['Q'+(i+1),correct,attempted.length-correct,answers.length-attempted.length,Math.round(100*correct/answers.length)+'%']];
  });
  let error='',scores=[],mean=null,top=null;
  try{
    const plan=planPaper(paper,submissions);
    const appeared=plan.filter(r=>r.kind!=='absent');
    if(appeared.length){
      mean=Number((appeared.reduce((s,r)=>s+r.score,0)/appeared.length).toFixed(2));
      top=Math.max(...appeared.map(r=>r.score));
    }
    const hideRanks=paper.combinedRankPaperIds?.length||paper.audience==='all'&&!paper.batchByStudent;
    scores=rankPlan(plan).sort((a,b)=>a.batch.localeCompare(b.batch)||a.rank-b.rank)
      .map(r=>[r.studentId,r.batch||'—',r.kind,r.score,hideRanks?'—':r.rank+'/'+r.rankSize]);
  }catch(e){error=e.message}
  return {questions,mean,top,scores,pending,absent,offline,error};
}

export function csv(rows){
  return '\uFEFF'+rows.map(row=>row.map(value=>{
    const s=String(value);
    return '"'+(/^\s*[=+@-]|^[\t\r\n]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
}
export function insights(React){
  const h=React.createElement;
  function grid(cols,rows){
    return h('div',{className:'mp-grid-scroll',tabIndex:0},h('table',null,
      h('thead',null,h('tr',null,cols.map(c=>h('th',{key:c,scope:'col'},c)))),
      h('tbody',null,rows.map((row,i)=>h('tr',{key:i},row.map((v,j)=>h('td',{key:j},v)))))));
  }
  function Monitor({paper,rows,clock}){
    const [query,search]=React.useState(''),[status,filter]=React.useState('');
    const list=roster(paper,rows,clock), shown=list.filter(([id,s])=>
      (!status||status===s)&&id.toLowerCase().includes(query.trim().toLowerCase()));
    return h('details',{className:'mp-insights'},h('summary',null,'Student monitor · '+shown.length+' / '+list.length),
      h('div',{className:'mp-filters'},h('input',{type:'search','aria-label':'Find student',placeholder:'Search student ID',value:query,onChange:e=>search(e.target.value)}),
        h('select',{'aria-label':'Attempt status',value:status,onChange:e=>filter(e.target.value)},
          [...new Set(['',...list.map(r=>r[1]),status])].map(s=>h('option',{key:s,value:s},s||'All statuses')))),
      shown.length?grid(['Student','Status','Time left / submitted'],shown):h('p',null,'No matching students.'));
  }
  function Results({paper,rows}){
    const data=React.useMemo(()=>analyse(paper,rows),[paper,rows]);
    const cols=['Student','Batch','Entry','Marks / '+paper.maxScore,'Batch rank'];
    function save(){
      const url=URL.createObjectURL(new Blob([csv([cols,...data.scores])],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download='exam-preview.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    return h('details',{className:'mp-insights'},h('summary',null,'Result analysis · '+data.pending.length+' pending'),
      h('p',null,rows.length+' submitted · '+data.offline.length+' hard copy · '+data.absent.length+' absent'),
      data.absent.length>0&&h('details',null,h('summary',null,'Absent students'),data.absent.join(', ')),
      data.error?h('p',{role:'status'},data.pending.length?'Check marks for '+data.pending.map(r=>r.studentId).join(', '):data.error):
        h('div',null,h('strong',null,'Average '+(data.mean??'—')+' · Highest '+(data.top??'—')+' · Excludes absentees'),
          h('p',null,'Preview only. Combined ranks and unresolved batches are omitted.'),
          h('button',{type:'button',onClick:save},'Download preview CSV'),grid(cols,data.scores)),
      data.questions.length>0&&h('div',null,h('strong',null,'Objective questions · online submissions'),
        grid(['Item','Correct','Wrong','Skipped','Correct %'],data.questions)));
  }
  return {Monitor,Results};
}
