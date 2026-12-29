// Shared read/write helpers used by Admin and Student. No database side effects.
const monthNames=['january','february','march','april','may','june','july','august','september','october','november','december'];
function validatedDate(y,m,d){
  y=Number(y);m=Number(m);d=Number(d);
  if(!Number.isInteger(y)||y<1900||y>9999||!Number.isInteger(m)||m<1||m>12||!Number.isInteger(d)||d<1||d>31)return '';
  const date=new Date(Date.UTC(y,m-1,d));
  if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)return '';
  return String(y)+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
}
export function recordDateKey(value,now=new Date()){
  if(value instanceof Date)return Number.isFinite(+value)?validatedDate(value.getFullYear(),value.getMonth()+1,value.getDate()):'';
  if(typeof value!=='string')return '';
  const raw=value.trim();let m=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m)return validatedDate(m[1],m[2],m[3]);
  m=raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if(m)return validatedDate(m[3],m[2],m[1]);
  m=raw.match(/^(\d{1,2})\s+([a-z]{3,9})(?:\s+(\d{4}))?$/i);
  if(m){
    const name=m[2].toLowerCase();
    const month=monthNames.findIndex(v=>v===name||v.slice(0,3)===name||(v==='september'&&name==='sept'))+1;
    return validatedDate(m[3]||now.getFullYear(),month,m[1]);
  }
  // Preserve ISO timestamp records using the institute's timezone, not the viewer's.
  if(/^\d{4}-\d{2}-\d{2}T/.test(raw)&&/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)){
    if(!recordDateKey(raw.slice(0,10)))return '';
    const date=new Date(raw);if(!Number.isFinite(+date))return '';
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
    return validatedDate(parts.year,parts.month,parts.day);
  }
  return '';
}
export function normalizeAttendanceRecords(log){
  const byDate=new Map();
  for(const entry of Array.isArray(log)?log:[]){
    const date=recordDateKey(entry?.date),status=entry?.status;
    if(date&&['Present','Absent','No Class'].includes(status)&&!byDate.has(date))byDate.set(date,{date,status,reason:String(entry.reason||'').trim()});
  }
  return [...byDate.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
export function attendanceSummary(log,month=''){
  let present=0,absent=0,noClass=0;
  for(const row of normalizeAttendanceRecords(log)){
    if(month&&row.date.slice(0,7)!==month)continue;
    if(row.status==='Present')present++;else if(row.status==='Absent')absent++;else noClass++;
  }
  const total=present+absent;
  return {present,absent,noClass,total,percent:total?present/total*100:null,low:total>0&&present*4<total*3};
}
// Apply only edits made in the profile editor, against the latest saved log.
// Conflicts on the same date are reported rather than silently overwriting data.
export function mergeAttendanceEdits(latest,baseline,edited){
  const toMap=v=>new Map(normalizeAttendanceRecords(v).map(row=>[row.date,row]));
  const current=toMap(latest),before=toMap(baseline),after=toMap(edited);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const date of new Set([...before.keys(),...after.keys()])){
    const original=before.get(date),proposed=after.get(date),actual=current.get(date);
    if(same(original,proposed))continue;
    if(!same(original,actual)&&!same(actual,proposed))throw Error('Attendance changed for '+date+'. Reload the student before saving.');
    if(proposed)current.set(date,proposed);else current.delete(date);
  }
  const log=[...current.values()].sort((a,b)=>b.date.localeCompare(a.date));
  return {log,percent:Math.round(attendanceSummary(log).percent??0)};
}
const manualKey=(name,date)=>recordDateKey(date)+'__'+String(name||'Test').trim().toLowerCase();
export function normalizeScoreRecords(scores){
  const byKey=new Map();
  for(const row of Array.isArray(scores)?scores:[]){
    if(!row||typeof row!=='object')continue;
    const date=recordDateKey(row.date), name=String(row.name||'Test').trim(),score=Number(row.score),max=Number(row.max);
    if(!date||!Number.isFinite(score)||!Number.isFinite(max)||max<=0)continue;
    const id=String(row.testId||'').trim(),key=id?'id:'+id:'manual:'+manualKey(name,date);
    if(!byKey.has(key))byKey.set(key,{...row,name,date,score,max,topic:String(row.topic||'').trim()});
  }
  return [...byKey.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
}
// Keep all other raw records, including unrecognized legacy fields and online result IDs.
export function upsertManualScore(scores,entry){
  const date=recordDateKey(entry.date),name=String(entry.name||'').trim(),score=Number(entry.score),max=Number(entry.max);
  if(!date||!name||!Number.isFinite(score)||!Number.isFinite(max)||max<=0||score<0||score>max)throw Error('Invalid manual score.');
  const key=manualKey(name,date);
  return [...(Array.isArray(scores)?scores:[]).filter(row=>!row||row.testId||manualKey(row.name,row.date)!==key),{name,date,score,max,topic:String(entry.topic||'').trim()}];
}
