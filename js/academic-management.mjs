// Shared academic helpers; no Firebase side effects.
export const statuses=['not-started','in-progress','completed'];
export const normalizeClass=v=>String(v??'').trim().toLowerCase().replace(/^class\s*/,'').replace(/\s*standard$/,'').replace(/(?:st|nd|rd|th)$/,'').trim();
export const normalizeBatch=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
export const activeStudent=d=>(d?.studentStatus||'Active')==='Active';
export const batchKey=d=>JSON.stringify([normalizeClass(d?.class),normalizeBatch(d?.batchName??d?.name)]);
export function cleanSyllabus(input){
  if(!Array.isArray(input))return [];
  return input.filter(c=>c&&typeof c.name==='string'&&c.name.trim()&&statuses.includes(c.status)).map(c=>({name:c.name.trim(),status:c.status,subject:String(c.subject||'').trim()}));
}
export function parseSyllabus(text){
  const lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(!lines.length||lines.length>100)throw Error('Enter 1–100 chapters.');
  const seen=new Set();
  return lines.map(line=>{
    const p=line.split('|').map(x=>x.trim());if(p.length>3)throw Error('Use Subject | Chapter | Status, or Chapter | Status.');
    const [subject,name,status]=p.length===3?p:['',p[0],p[1]||'not-started'];
    const key=JSON.stringify([subject.toLowerCase(),name.toLowerCase()]);
    if(!name||name.length>150||subject.length>70||!statuses.includes(status)||seen.has(key))throw Error('Check chapter names, duplicate chapters and statuses.');
    seen.add(key);return {name,status,...(subject?{subject}:{})};
  });
}
export const syllabusText=rows=>cleanSyllabus(rows).map(c=>[...(c.subject?[c.subject]:[]),c.name,c.status].join(' | ')).join('\n');
export function syllabusStats(rows){
 const chapters=cleanSyllabus(rows),completed=chapters.filter(c=>c.status==='completed').length,progress=chapters.filter(c=>c.status==='in-progress').length;
 return {chapters,completed,progress,total:chapters.length,percent:chapters.length?Math.round(completed/chapters.length*100):null};
}
export function matchesAcademicTarget(target={},student={}){
 return (!target.targetClass||normalizeClass(target.targetClass)===normalizeClass(student.class))&&(!target.targetBatch||normalizeBatch(target.targetBatch)===normalizeBatch(student.batchName));
}
export function homeworkRecipient(h,id,d){
 if(!activeStudent(d)||!Array.isArray(h?.recipientEmails)||!h.recipientEmails.some(e=>String(e).toLowerCase()===String(id).toLowerCase()))return false;
 return matchesAcademicTarget(h,d);
}
export function homeworkMark(d,id){
 const marks=d?.academicHomework;
 const mark=marks&&Object.hasOwn(marks,id)?marks[id]:null;
 return ['done','not-done'].includes(mark?.status)?mark.status:'unmarked';
}
export function homeworkSummary(h,students){
 const rows=students.filter(s=>homeworkRecipient(h,s.id,s.data)).map(s=>({...s,mark:homeworkMark(s.data,h.id)}));
 const done=rows.filter(s=>s.mark==='done').length,notDone=rows.filter(s=>s.mark==='not-done').length;
 return {rows,done,notDone,unmarked:rows.length-done-notDone,total:rows.length};
}
export function homeworkState(h,d,today){
 const mark=homeworkMark(d,h.id);
 if(mark==='done')return 'Done';
 if(mark==='not-done')return 'Not done';
 if(h.dueDate&&/^\d{4}-\d{2}-\d{2}$/.test(h.dueDate)&&h.dueDate<today)return 'Overdue · not verified';
 return 'Not verified';
}
export function safeStudyUrl(value,base){
 const raw=String(value||'').trim();
 if(!raw||/[\u0000-\u001f\u007f\\]/.test(raw)||raw.startsWith('//'))return '';
 try{
   const url=new URL(raw,base);
   if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return '';
   if(/^https?:\/\//i.test(raw))return url.href;
   const root=new URL('./notes/',base);
   if(url.origin===root.origin&&url.pathname.startsWith(root.pathname))return url.href;
 }catch{}
 return '';
}
