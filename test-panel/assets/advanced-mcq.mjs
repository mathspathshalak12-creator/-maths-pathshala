import {validKey,decimal} from '../../js/exams/choices.mjs';
export const assertionOptions=[
  'Both A and R are true and R correctly explains A.',
  'Both A and R are true but R does not explain A.',
  'A is true and R is false.',
  'A is false and R is true.'
].map((text,i)=>({id:'abcd'[i],text}));
export function parseBulk(text,section,makeId=()=>crypto.randomUUID()){
  if(!text.trim())throw Error('Paste at least one question.');
  return text.trim().split(/\r?\n/).map((line,i)=>{
    const parts=line.split('\t').map(x=>x.trim());
    const [prompt,a,b,c,d,key,marks='1',penalty='0',seconds='0']=parts;
    const fail=reason=>{throw Error('Row '+(i+1)+' · '+reason)};
    if(parts.length<6||parts.length>9||!prompt)fail('Use 6–9 tab-separated columns.');
    const q={id:'q-'+makeId(),section,prompt,marks:Number(marks||1),negativeMarks:Number(penalty),seconds:Number(seconds),evaluation:'auto'};
    if(!Number.isFinite(q.marks)||q.marks<0.5||!Number.isFinite(q.negativeMarks)||q.negativeMarks<0||
       !Number.isInteger(q.seconds)||q.seconds<0||q.seconds>14400)fail('Check marks, penalty and timer.');
    if(!a&&!b&&!c&&!d){
      if(decimal(key)===null)fail('Enter a decimal numerical key.');
      return {...q,type:'one_word',numeric:true,acceptedAnswers:[key]};
    }
    if(!a||!b||(!c&&d))fail('Complete options in order starting with A and B.');
    const ids=key.toLowerCase().split(',').map(x=>x.trim()).sort();
    Object.assign(q,{type:'mcq',options:[a,b,c,d].filter(Boolean).map((text,j)=>({id:'abcd'[j],text})),
      correctOptionId:ids.join(','),multiple:ids.length>1});
    if(!validKey(q))fail('Check the key against the available options.');
    return q;
  });
}

export function makeTools(React,compress,Field="textarea"){
  const h=React.createElement;
  const button=(label,click)=>h('button',{type:'button',className:'mpq-btn',onClick:click},label);
  function Toolbar({rows,set}){
    const [paste,edit]=React.useState(''),[message,report]=React.useState(''),[section,choose]=React.useState('A');
    const eligible=rows.filter(q=>q.format!=='case'&&q.evaluation!=='manual');
    const shuffle=eligible.length>0&&eligible.every(q=>q.shuffle);
    function add(kind){
      const numeric=kind==='numeric',assertion=kind==='assertion';
      const item={id:'q-'+crypto.randomUUID(),type:numeric?'one_word':'mcq',evaluation:'auto',
        section,marks:1,negativeMarks:0,seconds:0,shuffle,prompt:'',context:'',
        format:assertion?'assertion':kind==='case'?'case':'',multiple:kind==='msq',numeric,
        ...(numeric?{acceptedAnswers:['']}:{options:assertion?assertionOptions:[...'abcd'].map(id=>({id,text:''})),correctOptionId:''})};
      const next=append([item]);
      if(next.length>100){report('Maximum 100 questions per paper.');return;}
      set(next);report('Q'+next.length+' added to section '+section+'.');
      requestAnimationFrame(()=>document.getElementById('marks-'+item.id)?.closest('.space-y-5')?.scrollIntoView({block:'start'}));
    }
    function append(items){
      const q=rows[0];
      const empty=rows.length===1&&q.type==='mcq'&&!q.format&&!q.multiple&&!q.prompt&&!q.image&&!q.context&&!q.explanation&&
        !q.seconds&&!q.negativeMarks&&q.marks===1&&q.correctOptionId==='a'&&q.options?.length===4&&!q.options.some(o=>o.text||o.image);
      return [...(empty?[]:rows),...items];
    }
    function insert(){
      try{
        const items=parseBulk(paste,section);
        const next=append(items.map(x=>({...x,shuffle})));
        if(next.length>100)throw Error('Maximum 100 questions per paper.');
        set(next);edit('');report(items.length+' questions imported into section '+section+'.');
      }catch(e){report(e.message)}
    }
    return h('section',{className:'mpq-tools'},
      h('h3',null,'MCQ Studio'),h('p',null,'Use the question settings below for multiple answers, case studies and time limits.'),
      h('div',{className:'mpq-row'},h('label',null,'Section ',h('select',{value:section,onChange:e=>choose(e.target.value)},...[...'ABCDEF'].map(k=>h('option',{key:k},k)))),
        button('+ MCQ',()=>add('mcq')),button('+ MSQ',()=>add('msq')),button('+ Numerical',()=>add('numeric')),
        button('+ Assertion & Reason',()=>add('assertion')),button('+ Case study',()=>add('case'))),
      h('label',null,h('input',{type:'checkbox',checked:shuffle,onChange:e=>{
        const checked=e.target.checked;set(old=>old.map(q=>({...q,shuffle:checked})))
      }}),' Shuffle questions within each section · Cases and manual questions stay in place'),
      h('details',null,h('summary',null,'Import questions from a spreadsheet'),
        h('p',null,'Paste rows without a header. Columns in order — Question, A, B, C, D, Key, Marks, Penalty, Seconds. Last three optional. Use A,C for MSQ. Leave A–D empty for numerical questions.'),
        h('textarea',{'aria-label':'Tab-separated questions',rows:5,value:paste,placeholder:'Paste spreadsheet rows here',onChange:e=>edit(e.target.value)}),
        h('div',{className:'mpq-row'},
          button('Import rows',insert),button('Load example',()=>{if(!paste||confirm('Replace the pasted rows with examples?'))edit('Prime numbers\t2\t4\t5\t9\tA,C\t4\t1\t60\nFind 6 × 7\t\t\t\t\t42\t2\t0\t30')})),
        ),h('p',{role:'status'},message));
  }
  function Settings({q,change}){
    if(q.evaluation==='manual')return null;
    const mcq=q.type==='mcq';
    return h('div',{className:'mpq-settings'},
      h('div',{className:'mpq-row'},
        h('label',null,'Format ',h('select',{value:q.format||'',onChange:e=>{
          const format=e.target.value;
          const patch={format,context:q.context||''};
          if(format==='assertion'){
            if(q.options?.some(o=>o.text||o.image)&&!confirm('Replace these options with the four standard Assertion–Reason choices?'))return;
            Object.assign(patch,{options:assertionOptions,multiple:false,correctOptionId:''});
          }
          change(patch);
        }},h('option',{value:''},'Standard'),mcq&&h('option',{value:'assertion'},'Assertion & Reason'),h('option',{value:'case'},'Case study'))),
        mcq?q.format!=='assertion'&&h('label',null,h('input',{type:'checkbox',checked:!!q.multiple,onChange:e=>change({multiple:e.target.checked,correctOptionId:e.target.checked?q.correctOptionId:(q.correctOptionId||'').split(',')[0]})}),' Multiple correct (MSQ)'):
          h('label',null,h('input',{type:'checkbox',checked:!!q.numeric,onChange:e=>change({numeric:e.target.checked})}),' Numerical · exact decimal'),
        ...[['Penalty','negativeMarks',0.25],['Seconds','seconds',1]].map(([label,key,step])=>h('label',{key},label+' ',h('input',{type:'number',min:0,step,value:q[key]??0,onChange:e=>change({[key]:Number(e.target.value)})})))),
      h('small',null,'0 seconds means untimed. A timer runs continuously from first view. '+(q.multiple&&mcq?'Select at least two key options. Only an exact match earns marks.':'')),
      h('details',null,h('summary',null,'Solution · visible after result release'),h(Field,{value:q.explanation||'',placeholder:'Optional worked solution',onChange:e=>change({explanation:e.target.value})})),
      q.format&&h(Field,{value:q.context||'',placeholder:q.format==='case'?'Case passage · duplicate the question for follow-ups':'Assertion (A) · enter the assertion here, then type Reason (R) in the question field',onChange:e=>change({context:e.target.value})}));
  }
  function ImageField({q,o,set,pending,error}){
    const update=image=>set(rows=>rows.map(row=>row.id!==q.id?row:{...row,options:row.options.map(opt=>opt.id===o.id?{...opt,image}:opt)}));
    return h('div',{className:'mpq-image'},o.image?h(React.Fragment,null,h('img',{src:o.image,alt:'Option '+o.id}),button('Remove image',()=>update(''))):
      h('label',null,'+ Image',h('input',{type:'file',accept:'image/jpeg,image/png,image/webp',onChange:async e=>{
        const input=e.target,file=input.files?.[0];if(!file)return;
        input.disabled=true;pending.current++;
        try{update(await compress(file,65000))}catch(err){error(err.message)}
        finally{pending.current--;input.value='';input.disabled=false}
      }})));
  }
  return {Toolbar,Settings,ImageField};
}
