import {settings,forms,available,live,publicSettings} from './website.mjs';
import {setupProgrammeOptions} from './services.mjs';

export function mountForms({db,doc,onSnapshot,getDocFromServer,addDoc,collection,serverTimestamp,syncMode}) {
  const $=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  const key=['test','query'].includes(params.get('form'))?params.get('form'):'admission';
  const standard=key==='admission';
  const ref=doc(db,'siteSettings','services');
  const card=$('application-card'),quick=$('quick-form'),message=$('form-state');
  const top=document.querySelector('.top');
  const heading=document.querySelector('.hero h1'),sub=document.querySelector('.hero p');
  let streaming=false;
  const original=[heading.textContent,sub.textContent];
  const selected=()=>document.querySelector('#service-choices input:checked')?.id.slice(8);
  let config,finished=false,signature='';
  function render(){
    if(finished || !config || $('success-card').style.display==='block') return;
    const open=available(config,key);
    const form=config.forms[key]||{};
    const title=form.title||forms[key];
    top.textContent=open?title+' · Open':title+' · Closed';
    heading.textContent=form.title||(standard?original[0]:title);
    sub.textContent=form.description||(standard?original[1]:key==='test'?'Register your interest. Our team will share test details.':'Leave a question and a parent contact number for a reply.');
    card.hidden=!standard||!open;
    quick.hidden=standard||!open;
    message.hidden=open;
    message.textContent=form.closed||'This form is currently closed. Please check again later.';
    if(!standard) return;
    const items=config.items.filter(s=>live(s));
    const next=JSON.stringify(items);
    if(signature===next) return;
    const prior=selected();
    const current=prior||params.get('service');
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
    config=settings(snap.exists()?snap.data():{});
    render();
    if(finished || !available(config,key) || (standard && !config.items.some(s=>s.id===id && live(s))))
      throw Error('This form or programme is closed.');
  }
  $('question').required=key==='query';
  $('question-label').textContent=key==='query'?'Your question':'Question (optional)';
  quick.onsubmit=async event=>{
    event.preventDefault();
    const button=quick.querySelector('button');
    if(button.disabled) return;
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
        className:value('grade'),whatsapp:value('phone'),concern:value('question'),formType:key,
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
