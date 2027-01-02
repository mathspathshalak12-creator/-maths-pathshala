// Presentation only. Never fetch a paper, grade answers, or change an attempt.
export function reviewBreakdown(rows,released){
 if(!released||!Array.isArray(rows)||!rows.length)return null;
 const counts={correct:0,incorrect:0,unanswered:0,manual:0,other:0};
 for(const row of rows){
  if(!row||typeof row!=='object')counts.other++;
  else if(row.liveMode)counts.other++;
  else if(row.manuallyOverridden===true)counts.manual++;
  else if(row.isAttempted===false)counts.unanswered++;
  else if(row.isAttempted===true&&row.isCorrect===true)counts.correct++;
  else if(row.isAttempted===true&&row.isCorrect===false)counts.incorrect++;
  else counts.other++;
 }
 return {...counts,total:rows.length};
}
export function appendReviewBreakdown(card,rows,released){
 const counts=reviewBreakdown(rows,released);
 if(!counts)return;
 const doc=card.ownerDocument,make=(tag,txt,cls)=>{const n=doc.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
 const region=make('div',undefined,'mp-exam-breakdown');
 region.setAttribute('aria-label','Published question breakdown');
 region.append(make('p',counts.total+' questions in published response sheet','mp-exam-breakdown-title'));
 const cells=make('div',undefined,'mp-exam-breakdown-grid');
 for(const [key,label] of [['correct','Correct'],['incorrect','Incorrect'],['unanswered','Unanswered'],['manual','Manual evaluation'],['other','Not classified']]){
  if(key==='other'&&!counts.other)continue;
  const cell=make('div',undefined,'mp-exam-stat mp-exam-'+key);
  cell.append(make('strong',String(counts[key])),make('span',label));cells.append(cell);
 }
 region.append(cells);card.append(region);
}
