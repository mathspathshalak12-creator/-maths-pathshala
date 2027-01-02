// Persist choice IDs in source order, independent of click order.
export const includesChoice=(value,id)=>Boolean(value)&&String(value).split(',').includes(String(id));
export function canonical(q,value) {
  const ids=String(value??'').split(',');
  if(!q.multiple&&ids.length>1)return '';
  const result=(q.options||[]).filter(o=>ids.includes(String(o.id)));
  return result.length===ids.length?result.map(o=>o.id).join(','):'';
}
export function toggleChoice(q,value,id){
  if(!q.multiple)return id;
  const ids=new Set(String(value||'').split(',').filter(Boolean));
  if(ids.has(id))ids.delete(id);else ids.add(id);
  return canonical(q,[...ids].join(','));
}
export function choiceText(q,value){
  return (q.options||[]).filter(o=>includesChoice(value,o.id)).map(o=>o.text||'Image '+String(o.id).toUpperCase()).join(' + ');
}
export function validKey(q){
  if(q.type!=='mcq')return q.acceptedAnswers?.some(a=>String(a).trim())&&
    (!q.numeric||q.acceptedAnswers.every(a=>!String(a).trim()||decimal(a)!==null));
  return !!q.correctOptionId&&canonical(q,q.correctOptionId)===q.correctOptionId&&
    (!q.multiple||q.correctOptionId.includes(','));
}
// Normalize decimal strings without rounding large integers through Number.
export function decimal(value){
  const s=String(value).trim().replace(/^−/,'-');
  if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s))return null;
  const [whole,fraction='']=s.replace(/^[+-]/,'').split('.');
  const digits=(whole.replace(/^0+/,'')||'0')+('.'+fraction).replace(/0+$/,'').replace(/\.$/,'');
  return s.startsWith('-')&&digits!=='0'?'-'+digits:digits;
}
export function numericMatch(q,value){
  const n=decimal(value);
  return n!==null&&q.acceptedAnswers?.some(a=>decimal(a)===n);
}
export function publicOptions(q){
  return (q.options||[]).map(o=>({id:o.id,text:o.text||'',...(o.image?{image:o.image}:{})}));
}
export function publicQuestion(q){
  return {id:q.id,type:q.type,prompt:q.prompt,marks:q.marks,liveMode:q.liveMode||'normal',
    negativeMarks:['drop','bonus'].includes(q.liveMode)?0:q.negativeMarks||0,
    options:q.evaluation==='manual'?[]:publicOptions(q),image:q.image||'',section:q.section||'A',
    evaluation:q.evaluation||'auto',multiple:q.type==='mcq'&&!!q.multiple,numeric:q.type==='one_word'&&q.evaluation!=='manual'&&!!q.numeric,
    seconds:q.seconds||0,shuffle:!!q.shuffle,format:q.format||'',context:q.format?q.context||'':''};
}
export function orderedQuestions(rows,seed){
  const copy=rows.slice(),sections=new Map();
  for(const [i,q] of rows.entries()){
    if(!q.shuffle||q.format==='case'||q.evaluation==='manual')continue;
    if(!sections.has(q.section))sections.set(q.section,[]);
    sections.get(q.section).push(i);
  }
  let state=2166136261;
  for(const ch of seed)state=Math.imul(state^ch.charCodeAt(0),16777619);
  for(const slots of sections.values())for(let i=slots.length-1;i>0;i--){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const a=slots[i],b=slots[Math.floor(state/4294967296*(i+1))];
    [copy[a],copy[b]]=[copy[b],copy[a]];
  }
  return copy;
}
export function optionImage(value){
  return typeof value==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(value);
}
export function fullPrompt(q){
  const prefix=q.format==='assertion'?'Assertion (A) · '+q.context+'\nReason (R) · ':
    q.format==='case'?'Case · '+q.context+'\n':'';
  return prefix+(q.prompt||'');
}
