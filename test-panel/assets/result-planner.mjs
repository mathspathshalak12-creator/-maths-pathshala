// Result planning is pure. No writes occur until every selected paper is validated.
export const validMarks=(v,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&Number.isFinite(max)&&max>0&&v<=max;
export function planPaper(paper,online,batchFallback=new Map()){
 if(!Array.isArray(paper.recipientIds)||!paper.recipientIds.length||!validMarks(0,paper.maxScore))throw Error('Invalid paper or empty allotment: '+paper.title);
 const recipients=new Set(paper.recipientIds),removed=new Set(paper.removedRecipientIds||[]);
 if(recipients.size!==paper.recipientIds.length||[...recipients].some(id=>!id||removed.has(id)))throw Error('Conflicting or duplicate allotments: '+paper.title);
 const submissions=new Map();
 for(const row of online){
   if(removed.has(row.studentId))continue;
   if(!recipients.has(row.studentId)||submissions.has(row.studentId))throw Error('Unexpected or duplicate submission: '+row.studentId);
   if(!validMarks(row.score,paper.maxScore)||row.ready===false)throw Error('Finish evaluation for '+row.studentId);
   submissions.set(row.studentId,row);
 }
 const offline=paper.offlineMarksByStudent||{};
 return [...recipients].map(studentId=>{
   const batch=String(paper.batchByStudent?.[studentId]??batchFallback.get(studentId)??(paper.audience==='all'?'':paper.audience||'')).trim().toLowerCase();
   const base={paperId:paper.id,studentId,batch,max:paper.maxScore};
   const submitted=submissions.get(studentId),hasOffline=Object.hasOwn(offline,studentId);
   if(submitted&&hasOffline)throw Error('Online submission and hard-copy marks both exist for '+studentId+'. Clear the hard-copy entry first.');
   if(submitted)return {...base,kind:'online',score:submitted.score,ref:submitted.ref,responseSheet:submitted.responseSheet||[]};
   if(hasOffline){const score=offline[studentId];if(!validMarks(score,paper.maxScore))throw Error('Invalid hard-copy marks for '+studentId);return {...base,kind:'offline',score};}
   return {...base,kind:'absent',score:0};
 });
}
export function rankPlan(rows,combined=false){
 const seen=new Set(),groups=new Map();
 for(const row of rows){
   const unique=JSON.stringify([combined?'combined':row.paperId,row.studentId]);
   if(seen.has(unique))throw Error('Student assigned to multiple selected papers: '+row.studentId+'. Resolve allotment first.');
   seen.add(unique);
   const group=combined?'combined':JSON.stringify([row.paperId,row.batch]);
   if(!groups.has(group))groups.set(group,[]);
   groups.get(group).push(row);
 }
 return [...groups.values()].flatMap(group=>{
   const appeared=group.filter(r=>r.kind!=='absent');
   return group.map(row=>{
     const rank=row.kind==='absent'?group.length:1+appeared.filter(other=>other.score*row.max>row.score*other.max+1e-9).length;
     return {...row,rank,rankSize:group.length};
   });
 });
}
export function assertAtomicBudget(writes,partBytes=7000000){
 if(writes.length>500)throw Error('Too many result records for atomic publication. No results changed.');
 let bytes=0;
 for(const item of writes){const n=new TextEncoder().encode(JSON.stringify(item.data)).length;if(n>850000)throw Error('A result record is too large. No results changed.');bytes+=n;}
 if(bytes>partBytes)throw Error('Result publication exceeds the safe atomic size. No results changed.');
 return bytes;
}
export function closedPaper(paper,now=Date.now()){
 return !!paper&&!paper.deleting&&(!paper.live||!!paper.endsAt&&now>=paper.endsAt.toMillis()+15000);
}
