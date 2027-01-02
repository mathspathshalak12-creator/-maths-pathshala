import {mathIssues} from '../../js/exams/equations.mjs';
import {validKey,optionImage} from '../../js/exams/choices.mjs';
// Admin-only exam utilities; no changes to official grading.
export function paperChecks(paper){
 const qs=paper?.questions||[], ids=new Set(), issues=[];
 if(!paper?.title?.trim()||!paper?.subject?.trim())issues.push('Enter paper title and subject.');
 if(!qs.length||qs.length>100)issues.push('Use 1–100 questions.');
 let marks=0, images=0;for(const [i,q] of qs.entries()){
 const label='Q'+(i+1)+': ';if(!q.id||ids.has(q.id))issues.push(label+'Missing or duplicate question ID.');ids.add(q.id);
 if(!q.prompt?.trim()&&!q.image)issues.push(label+'Question text or image is missing.');
 if(q.image){images++;if(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(q.image))issues.push(label+'Invalid image data.')}
 if(!Number.isFinite(q.marks)||q.marks<=0)issues.push(label+'Invalid marks.');else marks+=q.marks;
 issues.push(...mathIssues(q).map(m=>label+m));
 if(q.evaluation==='manual')continue;
 if(q.format&&!q.context?.trim())issues.push(label+'Enter the case passage or assertion.');
 if(q.format==='assertion'&&!q.prompt?.trim())issues.push(label+'Enter a reason.');
 if(q.seconds!=null&&(!Number.isInteger(q.seconds)||q.seconds<0||q.seconds>14400))issues.push(label+'Use a whole number of seconds from 0 to 14400.');
 if(q.negativeMarks!=null&&(!Number.isFinite(q.negativeMarks)||q.negativeMarks<0))issues.push(label+'Invalid negative marking.');
 if(q.type==='mcq'){
   const options=Array.isArray(q.options)?q.options:[];
   for(const o of options)if(o.image){images++;if(!optionImage(o.image))issues.push(label+'Invalid option image.');}
   if(options.length<2||options.length>6||new Set(options.map(o=>o.id)).size!==options.length||
      options.some(o=>!o.id||String(o.id).includes(',')||(!o.text?.trim()&&!o.image))||!validKey(q))
     issues.push(label+'Complete MCQ options and answer key. MSQ requires at least two correct answers.');
 }else if(!validKey(q))issues.push(label+(q.numeric?'Enter a valid decimal key.':'Accepted answer missing.'));
 }return {issues,marks,images,count:qs.length,bytes:new TextEncoder().encode(JSON.stringify(paper||{})).length};
}
export function difficultyRows(questions,submissions){
 const eligible=questions.filter(q=>q.evaluation!=='manual');return eligible.map((q,index)=>{
 const rows=submissions.filter(s=>s.ready).map(s=>s.review?.find(r=>r.questionId===q.id)).filter(r=>r&&!r.manuallyOverridden&&typeof r.isCorrect==='boolean');
 const correct=rows.filter(r=>r.isCorrect).length,percent=rows.length?Math.round(correct/rows.length*100):null;
 return {id:q.id,index:questions.indexOf(q)+1,percent,n:rows.length,label:percent===null?'Insufficient data':percent>=75?'Easy':percent>=40?'Moderate':'Difficult'};
 });
}
export function makeAdminExtras(React,jsx){
 const {jsx:h,jsxs:j}=jsx;
 function Health({paper}){const d=paperChecks(paper);return j('section',{className:'border rounded-lg p-3 bg-white space-y-2',children:[h('h3',{className:'font-semibold',children:'Pre-Publish Paper Checker'}),h('p',{children:d.count+' questions · '+d.marks+' marks · '+d.images+' images'}),h('p',{children:'Source size: '+Math.ceil(d.bytes/1024)+' KB. Large papers may require publication optimization.'}),d.issues.length?h('ul',{className:'text-red-700 text-sm',children:d.issues.map((x,i)=>h('li',{children:x},i))}):h('p',{className:'text-teal-700',children:'Content checks passed. Cloud publication and audience checks occur separately.'})]})}
 function Difficulty({questions,submissions}){const rows=difficultyRows(questions,submissions);return j('details',{className:'border rounded-lg p-3 bg-white',children:[h('summary',{className:'font-semibold',children:'Question Difficulty Analysis'}),h('p',{className:'text-xs',children:'Based on evaluated submissions; unanswered questions count as incorrect. Manual questions excluded.'}),...rows.map(r=>j('div',{className:'flex items-center gap-3 py-1',children:[h('span',{children:'Q'+r.index}),h('progress',{max:100,value:r.percent??0,className:'flex-1'}),h('span',{children:r.percent===null?'No data':r.percent+'% · '+r.label+' ('+r.n+')'})]},r.id))]})}
 function Bank({load,onAdd}){const [rows,setRows]=React.useState([]),[query,setQuery]=React.useState(''),[status,setStatus]=React.useState(''),[open,setOpen]=React.useState(false);const reload=async()=>{setStatus('Loading saved questions…');try{const papers=await load(),seen=new Set();const result=[];for(const p of papers){for(const q of p.questions||[]){const id=p.id+':'+q.id;if(seen.has(id)||!q.prompt?.trim()&&!q.image)continue;seen.add(id);result.push({id,q,title:p.title||'Untitled',subject:p.subject||''})}}setRows(result);setStatus(result.length+' reusable questions')}catch(err){setStatus('Question bank unavailable. '+err.message)}};return j('section',{className:'border rounded-lg p-3 bg-white space-y-2',children:[h('button',{type:'button',className:'underline font-semibold',onClick:()=>{setOpen(!open);if(!open)void reload()},children:open?'Close Question Bank':'Open Automatic Question Bank'}),open&&j('div',{children:[h('p',{className:'text-sm',children:status}),h('input',{className:'border p-2 w-full rounded',placeholder:'Search paper, subject or question',value:query,onChange:e=>setQuery(e.target.value)}),...rows.filter(r=>(r.title+' '+r.subject+' '+r.q.prompt).toLowerCase().includes(query.toLowerCase())).slice(0,50).map(r=>j('article',{className:'border-t py-2',children:[h('p',{className:'text-xs',children:r.title+' · '+r.subject}),h('p',{children:r.q.prompt||'Image question'}),r.q.image&&h('img',{src:r.q.image,alt:'Question',className:'max-h-32 max-w-full'}),h('button',{type:'button',className:'underline text-blue-700',onClick:()=>onAdd(JSON.parse(JSON.stringify(r.q))),children:'Add to current paper'})]},r.id)),h('p',{className:'text-xs',children:'Showing up to 50 matches; search to find more.'})]})]})}
 return {Health,Difficulty,Bank};
}
