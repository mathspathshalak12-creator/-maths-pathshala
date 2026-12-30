import {settings,available,live} from './website.mjs?v=6';
import {withLaunchReference} from './launch-attribution.mjs?v=1';
import {verifiedSeat,campaignMode} from './launch-automation.mjs?v=2';

export function batchSubjects(grade){
 const cls=String(grade??'').trim().replace(/^class\s*/i,'');
 return ['9','10'].includes(cls)?['Mathematics','Physics','Chemistry']:['11','12'].includes(cls)?['Mathematics']:[];
}
export function resolveBatchRegistration(rawSettings,rawStats,batchId,now=Date.now(),launchId=null){
 const config=settings(rawSettings);
 if(!available(config,'admission',now)||config.forms.admission?.batchRegistration==='off')throw Error('Batch registration is currently closed.');
 const service=config.items.find(s=>s.id==='offline'&&live(s,now));
 if(!service)throw Error('Offline batch registration is currently closed.');
 const batch=Array.isArray(rawStats?.batchStats)&&rawStats.batchStats.find(b=>b&&String(b.id||'')===batchId);
 if(!batch||!batch.name||!batchSubjects(batch.class).length)throw Error('This batch is no longer available. Return to the website to choose another.');
 let mode=verifiedSeat(rawStats,batchId).full?'waitlist':'registration';
 if(launchId){
  const c=config.launches?.find(x=>x.id===launchId&&x.sourceType==='batch'&&x.sourceId===batchId&&x.registration==='batch');
  if(!c)throw Error('This launch is unavailable.');
  mode=campaignMode(c,rawStats,now);
  if(!['registration','interest','waitlist'].includes(mode))throw Error('Registration is currently unavailable for this launch.');
 }
 return {service,batch,mode,launchId,form:config.forms.admission||{},subjects:batchSubjects(batch.class)};
}
export function makeBatchApplication(context,input,createdAt){
 const {service,batch,subjects}=context;
 const studentName=String(input.studentName||'').trim(),contact=String(input.contact||'').trim(),parentName=String(input.parentName||'').trim();
 const chosen=[...new Set(input.subjects||[])];
 if(!studentName||studentName.length>90||parentName.length>90||!/^\d{10}$/.test(contact))throw Error('Enter the student name and a valid 10-digit contact number.');
 if(!chosen.length||chosen.some(s=>!subjects.includes(s)))throw Error('Choose at least one offered subject.');
 const subject=subjects.filter(s=>chosen.includes(s)).join(', ');
 const grade=String(batch.class).replace(/^class\s*/i,'').trim();
 return {
 studentName,className:grade,subject,parentName,parentPhone:contact,whatsapp:contact,parentEmail:'',
 schoolName:'',board:'',previousClass:'',previousMarks:'',academicContext:context.channel?withLaunchReference('Batch ID: '+String(batch.id),context.launchId,context.channel):'Batch ID: '+String(batch.id)+(context.launchId?' | Launch ID: '+context.launchId:''),
 serviceMode:'Offline Small Batch',programme:'Class '+grade+' | '+subject,area:'',city:'Kalyanpur, Kanpur',
 teachingLocation:'Maths Pathshala',preferredDays:'',preferredTiming:String(batch.timing||''),homeDays:'',homeTiming:'',
 homeArea:'',homeSubjects:subject,homeRequirement:'',preferredBatch:String(batch.name),goal:'',
 status:'New',source:context.mode==='waitlist'?'Batch Waiting List':context.mode==='interest'?'Batch Pre-registration':'Admission Enquiry',createdAt,formType:'admission',serviceId:service.id,serviceName:service.name
 };
}
export function mountBatchRegistration({db,doc,getDocFromServer,addDoc,collection,serverTimestamp,batchId,launchId=null,channel=null}){
 const $=id=>document.getElementById(id);
 const card=$('batch-registration'),state=$('form-state'),feedback=$('batch-registration-state'),button=card.querySelector('button[type="submit"]');
 const heading=document.querySelector('.hero h1'),intro=document.querySelector('.hero p');
 let displayed=null,finished=false,busy=false;
 async function read(){
  const [form,stats]=await Promise.all([getDocFromServer(doc(db,'siteSettings','services')),getDocFromServer(doc(db,'stats','public'))]);
  if(form.metadata?.fromCache||form.metadata?.hasPendingWrites||stats.metadata?.fromCache||stats.metadata?.hasPendingWrites)throw Error('Unable to verify current availability. Please refresh.');
  return {...resolveBatchRegistration(form.exists()?form.data():{},stats.exists()?stats.data():{},batchId,Date.now(),launchId),channel};
 }
 function render(context){
  const previous=new Set([...card.querySelectorAll('input[name="subjects"]:checked')].map(el=>el.value));
  const changed=!displayed||JSON.stringify(displayed.subjects)!==JSON.stringify(context.subjects);
  displayed=context;
  heading.textContent=context.form.title||'Batch registration';
  intro.textContent=context.form.description||'Choose the subjects you want to study. We will contact you to confirm admission.';
  document.querySelector('.top').textContent=context.mode==='waitlist'?'Waiting list · Open':context.mode==='interest'?'Pre-registration · Open':'Admission form · Open';
  button.textContent=context.mode==='waitlist'?'Join waiting list':context.mode==='interest'?'Pre-register':'Register for this batch';
  if(context.mode!=='registration')intro.textContent='Submit your interest. A seat is not reserved until the team confirms admission.';
  $('batch-registration-title').textContent='Class '+String(context.batch.class).replace(/^class\s*/i,'')+' · '+context.batch.name;
  $('batch-registration-timing').textContent=context.batch.timing||'';
  if(changed){
   const choices=context.subjects.map(subject=>{
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.name='subjects';input.value=subject;input.checked=previous.has(subject)||context.subjects.length===1;
    label.className='batch-subject-choice';label.append(input,document.createTextNode(subject));return label;
   });
   $('batch-registration-subjects').replaceChildren(...choices);
  }
  state.hidden=true;card.hidden=false;
 }
 async function initialize(){
  try{render(await read());}
  catch(error){state.hidden=false;state.textContent=error.code?'Unable to verify batch availability. Refresh and try again.':error.message;card.hidden=true;}
 }
 card.addEventListener('submit',async event=>{
  event.preventDefault();if(busy||finished||!displayed)return;
  const input=new FormData(card), values={studentName:input.get('studentName'),parentName:input.get('parentName'),contact:input.get('contact'),subjects:input.getAll('subjects')};
  busy=true;button.disabled=true;feedback.textContent='Checking availability…';
  try{
   const fresh=await read();
   if(fresh.mode!==displayed.mode||fresh.batch.name!==displayed.batch.name||String(fresh.batch.class)!==String(displayed.batch.class)||JSON.stringify(fresh.subjects)!==JSON.stringify(displayed.subjects)){
    render(fresh);throw Error('Batch details changed. Review and submit again.');
   }
   const data=makeBatchApplication(fresh,values,serverTimestamp());
   const result=await addDoc(collection(db,'admissions'),data);
   finished=true;card.hidden=true;state.hidden=false;
   state.textContent=(fresh.mode==='waitlist'?'Waiting list request received.':fresh.mode==='interest'?'Pre-registration received.':'Registration received.')+' Reference: MP-'+result.id.slice(-6).toUpperCase()+'. Our team will contact you to confirm admission.';
   window.scrollTo(0,0);
  }catch(error){feedback.textContent=error.code?'Unable to submit. Please check your connection and retry.':error.message;}
  finally{busy=false;button.disabled=finished;}
 });
 void initialize();
}
