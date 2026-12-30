import {settings,forms,available,live,publicSettings,customForm} from './website.mjs?v=6';
import {customFormId,customFormSignature,collectCustomAnswers,renderCustomFields} from './form-builder.mjs?v=1';
import {withLaunchReference} from './launch-attribution.mjs?v=1';
import {campaignFormAllowed} from './launch-automation.mjs?v=2';
import {setupProgrammeOptions} from './services.mjs';

export function mountForms({db,doc,onSnapshot,getDocFromServer,addDoc,collection,serverTimestamp,syncMode}) {
  const $=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const requested=params.get('form'),launchId=params.get('launch'),channel=params.get('via');
  const attribution=()=>launchId?{launchId,channel}:null;
  const campaign=()=>config?.launches?.find(c=>c.id===launchId&&c.registration===key);
  const key=requested===null||requested==='admission'?'admission':(['test','query'].includes(requested)||customFormId(requested)?requested:'invalid');
  const custom=customFormId(key);
  const standard=key==='admission';
  const ref=doc(db,'siteSettings','services');
  const card=$('application-card'),quick=$('quick-form'),message=$('form-state'),customCard=$('custom-form'),customFields=$('custom-questions'),customState=$('custom-state');
  const top=document.querySelector('.top');
  const heading=document.querySelector('.hero h1'),sub=document.querySelector('.hero p');
  let streaming=false;
  const original=[heading.textContent,sub.textContent];
  const selected=()=>document.querySelector('#service-choices input:checked')?.id.slice(8);
  let config,finished=false,signature='',questionSignature='';
  function render(){
    if(finished || !config || $('success-card').style.display==='block') return;
    const open=available(config,key)&&campaignFormAllowed(config,launchId,key);
    const form=(custom?customForm(config,key):config.forms[key])||{};
    const title=form.title||forms[key]||'Registration form';
    top.textContent=open?title+' · Open':title+' · Closed';
    heading.textContent=form.title||(standard?original[0]:title);
    sub.textContent=form.description||(standard?original[1]:key==='test'?'Register your interest. Our team will share test details.':custom?'Complete this form and our team will follow up.':'Leave a question and a parent contact number for a reply.');
    card.hidden=!standard||!open;
    quick.hidden=standard||custom||!open;
    customCard.hidden=!custom||!open;
    message.hidden=open;
    if(custom&&open){
      const next=customFormSignature(form);
      if(questionSignature!==next){
        const prior=questionSignature;renderCustomFields(customFields,form);questionSignature=next;
        if(prior)customState.textContent='Questions were updated. Please review them before submitting.';
      }
    }
    message.textContent=form.closed||'This form is currently closed. Please check again later.';
    if(!standard) return;
    const c=campaign();
    const items=config.items.filter(s=>live(s)&&(!c||c.sourceType!=='service'||s.id===c.sourceId));
    const next=JSON.stringify(items);
    if(signature===next) return;
    const prior=selected();
    const current=prior||(c?.sourceType==='service'?c.sourceId:params.get('service'));
    setupProgrammeOptions($('service-choices'),items,current,syncMode);
    signature=next;
    if(prior && !selected()){
      card.hidden=true;
      message.hidden=false;
      message.textContent='Your programme is no longer available. Reload to choose another.';
      finished=true;
    } else syncMode();
  }
  // Check current server state again before writing, including on long-open forms.
  async function verify(){
    const id=selected();
    const snap=await getDocFromServer(ref);
    if(snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)throw Error('Unable to verify current availability. Please refresh.');
    config=settings(snap.exists()?snap.data():{});
    render();
    if(finished || !available(config,key) || !campaignFormAllowed(config,launchId,key) || (standard && !config.items.some(s=>s.id===id && live(s) && (campaign()?.sourceType!=='service'||campaign().sourceId===id))))
      throw Error('This form or programme is closed.');
    return attribution();
  }
  $('question').required=key==='query';
  $('question-label').textContent=key==='query'?'Your question':'Question (optional)';
  quick.onsubmit=async event=>{
    event.preventDefault();
    const button=quick.querySelector('button');
    if(button.disabled||standard||custom||key==='invalid') return;
    button.disabled=true;
    const data=new FormData(quick);
    const value=name=>String(data.get(name)||'').trim();
    try {
      if(!value('studentName') || !value('parentName') || (key==='query'&&!value('question'))) throw Error('Complete the required fields.');
      $('quick-state').textContent='Submitting…';
      await verify();
      const name=config.forms[key]?.title||forms[key];
      const result=await addDoc(collection(db,'admissions'),{
        studentName:value('studentName'),parentName:value('parentName'),parentPhone:value('phone'),
        className:value('grade'),whatsapp:value('phone'),concern:withLaunchReference(value('question'),launchId,channel),formType:key,
        serviceMode:name,programme:name,source:forms[key],status:'New',createdAt:serverTimestamp()
      });
      finished=true;
      quick.hidden=true;
      message.hidden=false;
      message.textContent='Thank you. Your reference is MP-'+result.id.slice(-6).toUpperCase()+'.';
      window.scrollTo(0,0);
    } catch(error){
      $('quick-state').textContent=error.code?'Unable to submit. Check your connection and retry.':error.message;
      button.disabled=false;
    }
  };
  customCard.onsubmit=async event=>{
    event.preventDefault();
    const button=customCard.querySelector('button[type="submit"]');
    if(button.disabled||!custom||finished)return;
    button.disabled=true;
    const submitted=new FormData(customCard),value=name=>String(submitted.get(name)||'').trim();
    const prior=customForm(config||{},key),priorSignature=prior&&customFormSignature(prior);
    try{
      if(!prior||!available(config,key))throw Error('This form is closed.');
      if(!value('studentName')||value('studentName').length>90||!value('parentName')||value('parentName').length>90||!/^[0-9]{10}$/.test(value('phone'))||!/^([1-9]|1[0-2])$/.test(value('grade')))throw Error('Complete the required fields and enter a valid parent WhatsApp number.');
      customState.textContent='Checking availability…';
      await verify();
      const form=customForm(config,key);
      if(!form||customFormSignature(form)!==priorSignature)throw Error('This form changed. Review the updated questions and submit again.');
      const concern=collectCustomAnswers(form,value);
      customState.textContent='Submitting…';
      // Reuse the existing query/admissions record shape. No new public collection
      // or security-rule expansion is needed; serviceId identifies the form.
      const result=await addDoc(collection(db,'admissions'),{
        studentName:value('studentName'),parentName:value('parentName'),parentPhone:value('phone'),
        whatsapp:value('phone'),className:value('grade'),concern:withLaunchReference(concern,launchId,channel),formType:'query',
        serviceMode:form.title,programme:form.title,source:forms.query,serviceId:form.id,
        serviceName:form.title,status:'New',createdAt:serverTimestamp()
      });
      finished=true;customCard.hidden=true;message.hidden=false;
      message.textContent='Thank you. Your reference is MP-'+result.id.slice(-6).toUpperCase()+'.';
      window.scrollTo(0,0);
    }catch(error){
      customState.textContent=error.code?'Unable to submit. Check your connection and retry.':error.message;
      button.disabled=false;
    }
  };
  onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if(snap.metadata?.fromCache) return;
    streaming=true;
    config=settings(snap.exists()?snap.data():{});
    render();
  },()=>{message.hidden=false;message.textContent='Could not load form settings. Refresh to retry.';});
  async function fallback(){
    if(streaming||finished)return;
    try {
      const latest=await publicSettings();
      if(!streaming){config=latest;render();}
    } catch {if(!config) message.textContent='Unable to load the form. Check your connection and refresh.';}
  }
  setTimeout(fallback,2500);
  setInterval(()=>{if(!document.hidden){render();fallback();}},15000);
  return verify;
}
