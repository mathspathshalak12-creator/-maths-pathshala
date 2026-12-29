// Admission CRM helpers. Existing admissions statuses and record IDs stay unchanged.
export const CRM_STAGES = Object.freeze(['New','Contacted','Discussion / Demo','Selected','Enrolled','Closed']);
export const CRM_TEST_STATES = Object.freeze(['Not scheduled','Scheduled','Completed','Absent','Not required']);
export const archived = a => !!a.archived || a.status === 'Archived';
export const stage = a => archived(a) ? 'Archived' : String(a.status || 'New');
export const activeFollowup = a => !archived(a) && !['Enrolled','Closed'].includes(stage(a));
export function validDate(value){
  if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value+'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0,10) === value;
}
export function followupState(a,today){
  const date=a.crm?.followupDate;
  if(!activeFollowup(a)) return 'inactive';
  if(!validDate(date)) return 'unscheduled';
  return date<today?'overdue':date===today?'today':'upcoming';
}
export function crmMetrics(records,today){
  const stages=Object.fromEntries([...CRM_STAGES,'Archived'].map(s=>[s,0]));
  let overdue=0,dueToday=0,unscheduled=0;
  for(const a of records){
    const s=stage(a);
    if(Object.hasOwn(stages,s)) stages[s]++;
    const f=followupState(a,today);
    if(f==='overdue') overdue++;
    if(f==='today') dueToday++;
    if(f==='unscheduled') unscheduled++;
  }
  return {stages,overdue,dueToday,unscheduled};
}
export function filterCrm(records,{status='Active',search='',followup='',today}={}){
  const term=String(search).trim().toLowerCase();
  const digits=term.replace(/\D/g,'');
  return records.filter(a=>{
    if(status==='Archived'? !archived(a): archived(a))return false;
    if(!['All','Active','Archived'].includes(status)&&stage(a)!==status)return false;
    if(followup&&followupState(a,today)!==followup)return false;
    if(!term)return true;
    const values=[a.studentName,a.applicationId,a.className,a.parentName,a.parentPhone,a.whatsapp,a.parentEmail,a.serviceName,a.programme,a.crm?.linkedStudentId];
    return values.some(v=>String(v||'').toLowerCase().includes(term)) || (digits.length>=4 && /^[+\d\s()-]+$/.test(term) && [a.parentPhone,a.whatsapp].some(v=>String(v||'').replace(/\D/g,'').includes(digits)));
  }).sort((a,b)=>{
    const priority={overdue:0,today:1,upcoming:2,unscheduled:3,inactive:4};
    const pa=priority[followupState(a,today)],pb=priority[followupState(b,today)];
    return pa-pb || (pa<=2?String(a.crm.followupDate).localeCompare(String(b.crm.followupDate)):0);
  });
}
export function validateCrm(fields){
  const followupDate=String(fields.followupDate||''), demoDate=String(fields.demoDate||''), testStatus=String(fields.testStatus||'Not scheduled'), note=String(fields.note||'').trim();
  if([followupDate,demoDate].some(d=>d&&!validDate(d)))throw new Error('Choose valid dates.');
  if(!CRM_TEST_STATES.includes(testStatus))throw new Error('Choose a valid test status.');
  if(note.length>1000)throw new Error('Keep the note within 1,000 characters.');
  return {followupDate,demoDate,testStatus,note};
}
export function canOnboard(a){
  return !archived(a) && !['Closed','Enrolled'].includes(stage(a)) && (a.formType||'admission')==='admission' && !String(a.serviceId||'').startsWith('custom-') && !a.crm?.linkedStudentId;
}
