import {loadPdf} from '../../js/exams/pdf-paper.mjs';
import {createExamClock} from '../../js/exams/live-time.mjs';

export function buildOmr(form){
  if(form.get('pdfMode')!=='omr')return null;
  const key=String(form.get('omrKey')||'').toUpperCase().replace(/[\s,]+/g,'');
  const marks=Number(form.get('omrMarks')),penalty=Number(form.get('omrPenalty'));
  if(!/^[A-D]{1,100}$/.test(key))throw Error('Enter one A–D answer for each question, up to 100.');
  if(!Number.isFinite(marks)||marks<=0||!Number.isFinite(penalty)||penalty<0||
    [marks,penalty].some(n=>Math.abs(n*100-Math.round(n*100))>1e-7))throw Error('Check marks and penalty. Use up to two decimal places.');
  const config={count:key.length,marks,penalty};
  return {config,total:Math.round(marks*key.length*100)/100,
    questions:[...key].map((correctOptionId,i)=>({id:'pdf-'+(i+1),section:'A',type:'mcq',evaluation:'auto',
      marks,negativeMarks:penalty,prompt:'PDF question '+(i+1),correctOptionId,
      options:[...'ABCD'].map(id=>({id,text:id}))}))};
}

export async function replacePaper({db,paper,chunks,doc,collection,getDocsFromServer,runTransaction,now,revision}){
  const ref=doc(db,'sparkTests',paper.id);
  const keys=await getDocsFromServer(collection(ref,'keys'));
  if(!keys.docs.length||!chunks.length||chunks.length>9)throw Error('Verify this paper and password settings.');
  return runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data();
    if(!current?.live||current.kind!=='pdf'||current.deleting||!(current.endsAt?.toMillis()>now())||
        !(current.startsAt?.toMillis()<=now()))throw Error('This PDF exam is not running.');
    if(current.pdfRevision!==paper.pdfRevision)throw Error('Another update was published. Reopen the live panel.');
    const ids=new Set(current.recipientIds);
    if(!ids.size||ids.size+keys.docs.length+Math.max(chunks.length,current.pdfChunks)+1>500)throw Error('Unable to update all assignments together.');
    const change={pdfChunks:chunks.length,pdfRevision:revision};
    tx.update(ref,change);
    keys.docs.forEach(k=>tx.update(k.ref,change));
    chunks.forEach((base64,i)=>tx.set(doc(ref,'paper','pdf-'+i),{base64,pdfRevision:revision}));
    for(let i=chunks.length;i<current.pdfChunks;i++)tx.delete(doc(ref,'paper','pdf-'+i));
    ids.forEach(id=>tx.update(doc(db,'sparkCatalog',id,'tests',paper.id),change));
    return change;
  });
}

export function pdfControls(React,api){
  const h=React.createElement;
  function Mode({paper}){
    const [omr,select]=React.useState(!!paper?.omr);
    const [key,setKey]=React.useState(paper?.omr?paper.source.questions.map(q=>q.correctOptionId).join(' '):'');
    const [marks,setMarks]=React.useState(paper?.omr?.marks??1);
    const letters=key.replace(/[\s,]+/g,'');
    const input=(name,attrs)=>h('input',{name,className:'border rounded p-2 w-full',...attrs});
    return h('section',{className:'mp-pdf-settings'},
      h('label',null,'PDF answer format',h('select',{name:'pdfMode',value:omr?'omr':'written',onChange:e=>select(e.target.value==='omr')},
        h('option',{value:'written'},'Written answers / answer copy'),h('option',{value:'omr'},'Digital OMR · A–D'))),
      omr?h(React.Fragment,null,
        h('label',null,'Private answer key · one answer per question',h('textarea',{name:'omrKey',required:true,value:key,onChange:e=>setKey(e.target.value),placeholder:'A C B D A'})),
        h('small',null,'Enter answers in PDF order. Separate with spaces, commas or new lines. Maximum 100.'),
        h('label',null,'Marks per correct answer',input('omrMarks',{type:'number',min:.01,step:.01,required:true,value:marks,onChange:e=>setMarks(e.target.value)})),
        h('label',null,'Penalty per wrong answer',input('omrPenalty',{type:'number',min:0,step:.01,required:true,defaultValue:paper?.omr?.penalty??0})),
        h('strong',{role:'status'},/^[a-d]{1,100}$/i.test(letters)?letters.length+' questions · '+Number((letters.length*Number(marks)).toFixed(2))+' marks':'Use 1–100 answers from A to D.'),
        h('small',null,'Only OMR selections are scored. Written notes and an uploaded copy are optional.')):
        h(React.Fragment,null,h('label',null,'Total marks',input('maxScore',{type:'number',min:1,max:1000,required:true,defaultValue:paper?.maxScore||100})),
          h('p',null,'Optional section maximums · leave blank for direct marking.'),
          h('div',{className:'grid grid-cols-3 gap-2'},...[...'ABCDEF'].map(s=>h('label',{key:s},'Section '+s,input('section-'+s,{type:'number',min:0,step:.5,defaultValue:paper?.pdfSections?.find(a=>a.name===s)?.max}))))));
  }
  function Replace({db,paper,onChanged}){
    const [busy,setBusy]=React.useState(false),[message,setMessage]=React.useState('');
    async function update(event){
      const input=event.target,file=input.files?.[0];
      if(!file||busy)return;
      setBusy(true);setMessage('Checking PDF…');
      try{
        const chunks=await api.encode(file);
        if(!confirm('Replace the running paper with '+file.name+' for all assigned students? Keep the same question numbers. Answers, marking and time stay unchanged.')){setMessage('Replacement cancelled.');return}
        const clock=createExamClock();
        if(!await clock.sync())throw Error('Could not verify exam time. Retry.');
        const change=await replacePaper({...api,db,paper,chunks,now:clock.now,revision:crypto.randomUUID()});
        onChanged(change);setMessage('Updated PDF published. Connected students will load it automatically.');
      }catch(e){setMessage(e.message||'PDF update failed.')}
      finally{setBusy(false);input.value=''}
    }
    return h('section',{className:'mp-pdf-settings'},h('label',null,'Replace live PDF · up to 4 MB',
      h('input',{type:'file',accept:'application/pdf,.pdf',disabled:busy,onChange:update})),h('p',{role:'status'},message));
  }
  return {Mode,Replace};
}

export async function verifyPdf(bytes){
  const file=await loadPdf(bytes);
  try{
    const page=await file.getPage(1);
    await page.getOperatorList();
  }finally{await file.destroy()}
}
