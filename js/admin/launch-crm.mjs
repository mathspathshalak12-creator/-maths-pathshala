import {readLaunchReference,CHANNELS} from '../launch-attribution.mjs?v=1';
import {archived,stage,followupState} from './admission-crm.mjs?v=1';
export const applicationChannel=a=>CHANNELS[readLaunchReference(a).channel]|| (readLaunchReference(a).id?'Launch (channel unknown)':'Direct / untracked');
export function campaignCatalogue(records,launches=[]){
 const map=new Map();
 for(const c of launches||[])if(c?.id&&typeof c.title==='string')map.set(c.id,c.title||c.id);
 for(const a of records){const id=readLaunchReference(a).id;if(id&&!map.has(id))map.set(id,'Previous launch · '+id);}
 return map;
}
export function filterLaunchRecords(records,{campaign='',channel='',grade='',batch=''}={}){
 return records.filter(a=>{
  const ref=readLaunchReference(a);
  return (!campaign||(campaign==='@direct'?!ref.id:ref.id===campaign))&&(!channel||ref.channel===channel)
   &&(!grade||String(a.className||'').replace(/^class\s*/i,'').trim()===grade)&&(!batch||String(a.preferredBatch||'')===batch);
 });
}
export function launchSummary(records,today){
 const active=records.filter(a=>!archived(a)),enrolled=active.filter(a=>stage(a)==='Enrolled');
 return {total:active.length,archived:records.length-active.length,newCount:active.filter(a=>stage(a)==='New').length,
 enrolled:enrolled.length,linked:enrolled.filter(a=>!!a.crm?.linkedStudentId).length,
 conversion:active.length?Math.round(enrolled.length/active.length*1000)/10:null,
 waiting:active.filter(a=>a.source==='Batch Waiting List'&&!['Enrolled','Closed'].includes(stage(a))).length,
 early:active.filter(a=>a.source==='Batch Pre-registration'&&!['Enrolled','Closed'].includes(stage(a))).length,
 due:active.filter(a=>['today','overdue'].includes(followupState(a,today))).length};
}
export function duplicateCandidates(records){
 const groups=new Map(),duplicates=new Set();
 for(const a of records){
  if(archived(a))continue;
  const name=String(a.studentName||'').trim().replace(/\s+/g,' ').toLowerCase(),phone=String(a.parentPhone||a.whatsapp||'').replace(/\D/g,'').slice(-10);
  if(!name||phone.length!==10)continue;
  const key=name+'|'+phone;
  if(groups.has(key)){duplicates.add(groups.get(key));duplicates.add(a.id);}else groups.set(key,a.id);
 }
 return duplicates;
}
export function appendCrmActivity(crm,event){
 const old=Array.isArray(crm?.activity)?crm.activity:[];
 return [...old,{type:String(event.type).slice(0,32),at:event.at,detail:String(event.detail||'').slice(0,1000)}].slice(-30);
}
export function followupMessage(a){
 const phone=String(a.whatsapp||a.parentPhone||'').replace(/\D/g,'');
 if(!/^(?:91)?[6-9]\d{9}$/.test(phone))return '';
 const dest=phone.length===10?'91'+phone:phone;
 const message='Hello '+(a.parentName||'Parent / Guardian')+', thank you for your interest in Maths Pathshala. We would like to follow up on your application for '+(a.studentName||'your student')+'. Please let us know a convenient time to discuss the details. — Maths Pathshala';
 return 'https://wa.me/'+dest+'?text='+encodeURIComponent(message);
}
