import {controlledDeadline,closingTime,frozenAt} from '../../js/exams/control-time.mjs';
import {publicQuestion} from '../../js/exams/choices.mjs?v=room-1';
import {mathIssues} from '../../js/exams/equations.mjs';

const size=x=>new TextEncoder().encode(JSON.stringify(x)).length;
function minutes(value){
  const n=Number(value);
  if(!Number.isInteger(n)||n<1||n>240)throw Error('Choose 1–240 whole minutes.');
  return n*60000;
}
export function editQuestion(paper,command){
  const {id,mode,prompt,options,image}=command;
  const current=paper.source?.questions.find(q=>q.id===id);
  if(!current||current.evaluation==='manual'||!['normal','bonus','drop'].includes(mode))throw Error('Select an objective question.');
  const q={...current,liveMode:mode,originalMarks:current.originalMarks??current.marks};
  if(paper.kind!=='pdf'){
    q.prompt=prompt.trim();
    if(image)q.image=image;
    if(!q.prompt&&!q.image)throw Error('Enter the question.');
    if(q.type==='mcq')q.options=q.options.map(o=>{
      const text=String(options[o.id]??'').trim();
      if(!text&&!o.image)throw Error('Complete each option.');
      return {...o,text};
    });
    const issues=mathIssues(q);
    if(issues.length)throw Error(issues[0]);
  }
  q.marks=mode==='drop'?0:q.originalMarks;
  const source={...paper.source,questions:paper.source.questions.map(old=>old.id===id?q:old)};
  const maxScore=Number(source.questions.reduce((n,row)=>n+row.marks,0).toFixed(2));
  if(maxScore<=0)throw Error('At least one scored question must remain.');
  if(maxScore!==paper.maxScore&&Object.keys(paper.offlineMarksByStudent||{}).length)throw Error('Resolve hard-copy scores before changing total marks.');
  if(size({...paper,source})>850000)throw Error('Correction exceeds the paper size limit. Use a smaller image.');
  return {source,maxScore};
}
function writePaper(tx,doc,ref,source){
  const questions=source.questions.map(publicQuestion);
  const target=doc(ref,'paper','questions');
  if(size({questions})<=850000){tx.set(target,{questions});return 1}
  const parts=[];let group=[];
  for(const q of questions){
    if(size({questions:[q]})>850000)throw Error('Question too large.');
    if(group.length&&size({questions:[...group,q]})>650000){parts.push(group);group=[]}
    group.push(q);
  }
  parts.push(group);
  tx.set(target,{partCount:parts.length});
  parts.forEach((rows,i)=>tx.set(doc(ref,'paper','questions-'+i),{questions:rows}));
  return parts.length+1;
}

export async function applyControl({db,paper,cmd,doc,runTransaction,Timestamp,now,revision}){
  const ref=doc(db,'sparkTests',paper.id);
  return runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data(),at=Math.floor(now());
    if(!current?.live||current.deleting||current.resultsReleasedAt||
      !(current.startsAt?.toMillis()<=at&&at<current.endsAt?.toMillis()))throw Error('This exam is no longer running.');
    if(current.controlRevision!==paper.controlRevision)throw Error('Controls changed in another session. Reload the live panel.');
    const ids=new Set(current.recipientIds);
    if(!ids.size||ids.size>400)throw Error('Check the student assignments.');
    const all={},admin={controlRevision:revision},one={};
    const paused=frozenAt(current,at)!==null;
    const catalog=id=>doc(db,'sparkCatalog',id,'tests',paper.id);
    let writes=1,recipient,attemptRef,attempt;
    const individual=['extra','force','reopen'].includes(cmd.type);
    if(individual){
      if(!cmd.uid||cmd.uid.includes('/'))throw Error('Select a student.');
      attemptRef=doc(ref,'attempts',cmd.uid);
      attempt=(await tx.get(attemptRef)).data();
      recipient=attempt?.studentId;
      if(!ids.has(recipient)||!attempt?.startedAt)throw Error('Attempt is not assigned to this student.');
      if(!!attempt.submittedAt!==(cmd.type==='reopen'))throw Error('Attempt status changed. Select the student again.');
    }
    if(cmd.type==='pause'||cmd.type==='resume'){
      const breaks=(current.breaks||[]).map(b=>({...b}));
      let delta;
      if(cmd.type==='pause'){
        if(paused||current.stopAll||closingTime(current)<=at)throw Error('Cannot pause this test now.');
        if(breaks.length>=8)throw Error('This paper has reached eight scheduled breaks.');
        delta=minutes(cmd.minutes);
        breaks.push({from:at,until:at+delta});
      }else{
        if(!paused)throw Error('The test already resumed.');
        delta=at-breaks.at(-1).until;breaks.at(-1).until=at;
      }
      Object.assign(all,{breaks,endsAt:Timestamp.fromMillis(current.endsAt.toMillis()+delta)});
    }else if(cmd.type==='notice'){
      const message=cmd.message.trim();
      if(message.length>500)throw Error('Use at most 500 characters.');
      all.announcement={message,at};
    }else if(cmd.type==='question'){
      const change=editQuestion(current,cmd);
      admin.source=change.source;all.maxScore=change.maxScore;
      const q=change.source.questions.find(q=>q.id===cmd.id);
      all.correction={id:cmd.id,mode:q.liveMode,version:revision};
      if(current.kind!=='pdf')writes+=writePaper(tx,doc,ref,change.source);
      else all.omrModes=Object.fromEntries(change.source.questions.filter(q=>q.liveMode&&q.liveMode!=='normal').map(q=>[q.id,q.liveMode]));
    }else if(cmd.type==='forceAll'){
      if(paused)throw Error('Resume the test before requesting submissions.');
      Object.assign(all,{forceAt:at,stopAll:true});
    }else if(cmd.type==='force'){
      if(paused)throw Error('Resume first.');
      one.forceAt=at;
    }else if(cmd.type==='extra'||cmd.type==='reopen'){
      if(paused)throw Error('Resume before adjusting a student timer.');
      const assignment=(await tx.get(catalog(recipient))).data();
      if(!assignment?.live)throw Error('Assignment unavailable.');
      const start=attempt.startedAt.toMillis();
      const end=controlledDeadline(start,assignment);
      if(!Number.isFinite(end))throw Error('Invalid attempt time.');
      if(cmd.type==='extra'&&(assignment.forceAt||end<=at))throw Error('Choose an active attempt.');
      const target=(cmd.type==='reopen'?at:end)+minutes(cmd.minutes);
      const extraMs=Math.max(assignment.extraMs||0,target-end+(assignment.extraMs||0));
      const reserveMs=Math.max(current.reserveMs||0,extraMs);
      if(reserveMs>(current.reserveMs||0)){
        all.reserveMs=reserveMs;
        all.endsAt=Timestamp.fromMillis(current.endsAt.toMillis()+reserveMs-(current.reserveMs||0));
      }
      one.extraMs=extraMs;
      if(cmd.type==='reopen'){
        if(attempt.score!=null||attempt.draftScore!=null||attempt.responseSheet)throw Error('Evaluated submissions cannot be reopened.');
        const archive=doc(ref,'attemptHistory',revision);
        tx.set(archive,attempt);
        const restored={startedAt:attempt.startedAt,key:attempt.key,studentId:recipient,
          answers:attempt.answers||{},writtenResponse:attempt.writtenResponse||'',reopenId:revision};
        if(attempt.answerCopy)restored.answerCopy=attempt.answerCopy;
        tx.set(attemptRef,restored);
        Object.assign(one,{forceAt:0,reopenId:revision});
        writes+=2;
      }
      admin.individual={...(current.individual||{}),[cmd.uid]:{extraMs}};
    }else throw Error('Unknown control.');
    const targets=Object.keys(all).length?ids:new Set([recipient]);
    if(writes+targets.size>500)throw Error('Too many changes for one update.');
    for(const id of targets)tx.update(catalog(id),id===recipient?{...all,...one}:all);
    const patch={...admin,...all};
    tx.update(ref,patch);
    return patch;
  });
}
