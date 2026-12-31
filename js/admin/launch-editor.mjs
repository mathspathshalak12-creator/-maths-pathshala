import {MAX_LAUNCHES,LAUNCH_CATEGORIES,LAUNCH_STATUSES,newLaunch,sortedLaunches,launchWindow,countdownParts,batchSeatState,registrationOptions,registrationHref} from '../launch-studio.mjs?v=3';
import {registrationState} from '../public-launches.mjs?v=4';
const node=(tag,text='',cls='')=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el;};
const button=(text,fn,cls='')=>{const b=node('button',text,cls);b.type='button';b.onclick=fn;return b;};
export function mountLaunchEditor(host,{getDraft,changed,loadSources,getPublished=()=>[],removeLaunch}){
 let selected='',sources={batches:[],stats:[],known:false,stamp:''},loading=false,refreshError='',view='desktop',filter='all',search='';
 const list=node('div','','ls-list'),workspace=node('div','','ls-workspace'),editor=node('div','','ls-editor'),preview=node('aside','','ls-preview'),counts=node('div','','ls-metrics'),sourceStatus=node('p','','ls-source-status');
 const top=node('div','','ls-heading');
 const heading=node('div');heading.append(node('h2','Launch Studio'),node('p','Link existing services and batches. Unpublished drafts and archives stay on this device; only published configurations sync to the public site. Set homepage cards, popups, announcements and notification visibility here.'));
 const actions=node('div','','ls-actions');
 actions.append(button('+ New launch',()=>create(),'ls-primary'),button('Refresh batch sources',()=>void refresh()));
 top.append(heading,actions);
 const toolbar=node('div','','ls-toolbar');
 const query=node('input');query.type='search';query.placeholder='Search launches';query.setAttribute('aria-label','Search launches');query.oninput=()=>{search=query.value;drawList();};
 const select=node('select');select.setAttribute('aria-label','Filter launches');for(const [value,label] of [['all','All statuses'],['draft','Draft'],['published','Published'],['archived','Archived']])select.add(new Option(label,value));select.onchange=()=>{filter=select.value;drawList();};
 toolbar.append(query,select);
 const publishedPanel=node('div','','ls-form-section');
 const requestedId=new URLSearchParams(location.search).get('launch');
 if(requestedId&&getDraft().launches?.some(c=>c.id===requestedId))selected=requestedId;
 const feedback=node("p");feedback.setAttribute("role","status");feedback.hidden=true;
 workspace.append(editor,preview);host.replaceChildren(top,feedback,publishedPanel,counts,sourceStatus,toolbar,list,workspace);
 const entries=()=>getDraft().launches??=([]);
 const current=()=>entries().find(c=>c.id===selected);
 function create(copy){
  if(entries().length>=MAX_LAUNCHES){sourceStatus.textContent='Campaign limit reached. Archive or remove an unused draft first.';return;}
  const item=copy?{...structuredClone(copy),id:crypto.randomUUID(),status:'draft',title:copy.title.slice(0,90)+' (copy)'}:newLaunch(crypto.randomUUID());
  entries().push(item);selected=item.id;filter='all';select.value='all';search='';query.value='';notify();drawEditor();editor.scrollIntoView({block:'nearest'});return item;
 }
 function notify(){changed();drawList();drawPreview();}
 function openCampaign(c){
  selected=c.id;search=query.value='';filter=select.value='all';drawList();drawEditor();
  editor.style.scrollMarginTop='110px';editor.scrollIntoView({block:'start'});
 }
 async function takeDown(c,permanent=false){
  const live=getPublished().find(item=>item.id===c.id);
  const title=live?.title||c.title||'Untitled launch';
  const message=permanent
   ? 'Delete “'+title+'” permanently? This removes its website listing, saved launch and this browser’s archive. You cannot undo this in Launch Studio.'
   : 'Remove “'+title+'” from the website now? Its card, popup, alert and registration link will go offline. An archive stays on this device.';
  if(!confirm(message+' Batches and existing admissions are unchanged.'))return;
  feedback.hidden=false;feedback.textContent='Saving…';
  try{
   const result=await removeLaunch(c.id,permanent);
   selected=permanent?'':c.id;filter=select.value='all';search=query.value='';
   draw();feedback.textContent=result;feedback.style.color='#095339';
  }catch(error){feedback.textContent='Could not complete this change. '+error.message;feedback.style.color='#98201a';}
  feedback.scrollIntoView({block:'center'});
 }
 function removalButtons(container,c,online){
  if(online)container.append(button('Remove from website',()=>takeDown(c)));
  const del=button('Delete permanently',()=>takeDown(c,true));
  del.style.color='#a01425';del.style.background='#fff1f2';del.style.borderColor='#ef9ba5';container.append(del);
 }
 function drawPublished(){
  const saved=getPublished().filter(c=>c?.status==='published'&&c.featured===true);
  publishedPanel.replaceChildren(node('h3','Latest launches · '+saved.length));
  publishedPanel.append(node('p','Published homepage cards, including scheduled and expired launches. Use Publish changes for edits. Remove and Delete take effect immediately after confirmation.'));
  for(const live of saved){
   const currentDraft=entries().find(c=>c.id===live.id);
   const row=node('div','','ls-form-section'),tools=node('div','','ls-actions');
   row.append(node('strong',live.title||'Untitled launch'),node('p',[live.category,live.className,live.fee,launchWindow(live)].filter(Boolean).join(' · ')));
   if(live.id===requestedId)row.style.border='2px solid #275cc2';
   if(currentDraft){
    tools.append(button('Edit launch',()=>openCampaign(currentDraft),'ls-primary'));
    if(currentDraft.status==='published'){
     if(currentDraft.featured)tools.append(button('Hide homepage card',()=>{currentDraft.featured=false;notify();drawEditor();}));
     else row.append(node('p','Homepage card hidden in draft. Other placements may remain active.'));

    }else row.append(node('p','Still online. Choose Remove from website to take it offline now.'));
   }else row.append(node('p','This published launch is missing from your local draft.'));
   if(!currentDraft||JSON.stringify(currentDraft)!==JSON.stringify(live)){
    tools.append(button(currentDraft?'Restore published version':'Recover and edit',()=>{
     if(currentDraft&&!confirm('Replace only this launch’s unsaved changes with the published version?'))return;
     if(!currentDraft&&entries().length>=MAX_LAUNCHES){sourceStatus.textContent='Campaign limit reached. Remove an unused draft first.';return;}
     const copy=structuredClone(live);
     if(currentDraft)entries()[entries().indexOf(currentDraft)]=copy;else entries().push(copy);
     changed();openCampaign(copy);
    }));
   }
   removalButtons(tools,live,true);
   row.append(tools);publishedPanel.append(row);
  }
 }
 function drawList(){
  drawPublished();
  const all=entries(),now=Date.now();
  counts.replaceChildren(...[['Campaigns',all.length],['Live / scheduled',all.filter(c=>['Live','Scheduled','Coming soon'].includes(launchWindow(c,now))).length],['Drafts',all.filter(c=>c.status==='draft').length],['Existing batches',sources.known?sources.batches.length:'—']].map(([k,v])=>{const card=node('div','','ls-metric');card.append(node('span',k),node('strong',String(v)));return card;}));
  const matching=sortedLaunches(all).filter(c=>(filter==='all'||c.status===filter)&&(!search||[c.title,c.category,c.summary].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase()))));
  list.replaceChildren();
  for(const c of matching){
   const b=button('',()=>openCampaign(c),'ls-card');
   b.setAttribute('aria-pressed',String(c.id===selected));const text=node('div');text.append(node('strong',c.title||'Untitled launch'),node('small',c.category+' · Priority '+c.priority));
   const status=node('span',launchWindow(c),'ls-status');status.dataset.state=c.status;b.append(text,status);list.append(b);
  }
  if(!matching.length)list.append(node('p',all.length?'No campaigns match the selected filter.':'No campaigns yet. Create a launch or link an existing batch or service.','ls-empty'));
 }
 function field(parent,label,c,key,{options,type='text',max=300,placeholder='',fallback=false}={}){
  const wrap=node('label',label),input=node(type==='textarea'?'textarea':options?'select':'input');
  if(options){for(const [value,text] of Object.entries(options))input.add(new Option(text,value));if(c[key]&&!Object.hasOwn(options,c[key]))input.add(new Option('Unavailable · '+c[key],c[key]));}
  else if(type!=='textarea')input.type=type;
  if(type==='number'){input.min=1;input.max=10;input.step=1;}
  if(type==='checkbox'){wrap.className='ls-check';input.checked=Boolean(c[key]??fallback);wrap.prepend(input);}
  else{input.value=c[key]??'';if(!options){input.maxLength=max;input.placeholder=placeholder;}wrap.append(input);}
  input.oninput=()=>{c[key]=type==='checkbox'?input.checked:type==='number'?Number(input.value):input.value;notify();};parent.append(wrap);return input;
 }
 function section(title){const x=node('div','','ls-form-section');x.append(node('h3',title));editor.append(x);return x;}
 function grid(parent){const g=node('div','','ls-form-grid');parent.append(g);return g;}
 function sourceFields(c){
  const sec=section('Source & registration'),g=grid(sec);
  const source=field(g,'Use existing record or standalone',c,'sourceType',{options:{standalone:'Standalone campaign',batch:'Existing batch',service:'Existing service'}});
  source.oninput=()=>{c.sourceType=source.value;c.sourceId='';if(c.registration==='batch')c.registration='admission';notify();drawEditor();};
  if(c.sourceType!=='standalone'){
   const items=c.sourceType==='batch'?sources.batches:getDraft().items||[];
   const opts={'':'Choose '+c.sourceType,...Object.fromEntries(items.map(b=>[b.id,c.sourceType==='batch'?'Class '+b.class+' · '+b.name:b.name]))};
   const pick=field(g,'Linked '+c.sourceType,c,'sourceId',{options:opts});
   pick.oninput=()=>{
    c.sourceId=pick.value;const record=items.find(b=>b.id===pick.value);
    if(record){
     if(!c.title)c.title=record.launchTitle||record.name||'';
     if(!c.summary)c.summary=record.launchSubtitle||record.intro||record.description||'';
     if(c.sourceType==='batch'){
      c.category='New batch';c.className=String(record.class||'');c.registration='batch';
      c.subjects=['9','10'].includes(String(record.class))?'Mathematics, Physics, Chemistry':'Mathematics';
      if(!c.imageUrl)c.imageUrl=record.photoUrl&&record.photoUrl.startsWith('https://')?record.photoUrl:'';
     }
    }
    notify();drawEditor();
   };
   if(c.sourceType==='batch'&&!sources.known)sec.append(node('p','Batch list could not be verified. Refresh sources before publishing a linked launch.','ls-warning'));
  }
  field(g,'Registration destination',c,'registration',{options:registrationOptions(getDraft())});
  field(g,'Button text',c,'buttonText',{max:45});
  sec.append(node('p','A registration link uses the existing admission or enquiry system. No new admission form is created here.'));
 }
 function drawEditor(){
  editor.replaceChildren();const c=current();if(!c){editor.append(node('p','Select a campaign to edit its configuration.','ls-empty'));drawPreview();return;}
  const header=node('div','','ls-editor-head');header.append(node('h2',c.title||'Configure launch'));
  const controls=node('div','','ls-actions');
  controls.append(button('Clone as draft',()=>create(c)));
  const online=getPublished().some(item=>item.id===c.id);
  if(!online&&c.status==='archived')controls.append(button('Restore as draft',()=>{c.status='draft';notify();openCampaign(c);}));
  if(!online&&c.status!=='archived')controls.append(button('Archive',()=>{c.status='archived';notify();drawEditor();}));
  removalButtons(controls,c,online);
  header.append(controls);editor.append(header);
  const basics=section('Campaign details'),g=grid(basics);
  field(g,'Title',c,'title',{max:100});field(g,'Campaign type',c,'category',{options:Object.fromEntries(LAUNCH_CATEGORIES.map(s=>[s,s]))});
  field(basics,'Short summary',c,'summary',{type:'textarea',max:300});
  field(basics,'Full description / benefits / FAQs',c,'details',{type:'textarea',max:2500});
  const meta=grid(basics);field(meta,'Class / audience',c,'className',{max:60});field(meta,'Subjects',c,'subjects',{max:180});field(meta,'Fee / offer display text',c,'fee',{max:80});field(meta,'Poster image URL (HTTPS)',c,'imageUrl',{max:900});field(meta,'Video URL (HTTPS)',c,'videoUrl',{max:900});
  sourceFields(c);
  const promotion=section('Promotion & priority'),p=grid(promotion);
  const statusInput=field(p,'Publication status',c,'status',{options:Object.fromEntries(LAUNCH_STATUSES.map(s=>[s,s[0].toUpperCase()+s.slice(1)]))});
  statusInput.oninput=()=>{c.status=statusInput.value;notify();drawEditor();};
  field(p,'Priority · 10 is highest',c,'priority',{type:'number'});
  for(const [label,key] of [['Featured homepage card','featured'],['Launch popup','popup'],['Announcement bar','alert'],['Visitor notification','notification']])field(p,label,c,key,{type:'checkbox'});
  const timing=section('Scheduling & countdown · IST'),t=grid(timing);
  for(const [label,key] of [['Promotion opens','start'],['Promotion expires','end'],['Registration opens','registrationStart'],['Registration closes','registrationEnd'],['Countdown target','countdownAt']])field(t,label,c,key,{type:'datetime-local'});
  field(t,'Allow waiting list when batch is full',c,'waitlist',{type:'checkbox',fallback:true});
  field(t,'Allow batch pre-registration before opening',c,'preRegistration',{type:'checkbox'});
  timing.append(node('p','Times are IST. Empty dates mean no scheduled limit. The countdown is public; waiting list and pre-registration apply to linked batch registration only.'));
  drawPreview();
 }
 function drawPreview(){
  preview.replaceChildren();const c=current();if(!c)return;
  const title=node('div','','ls-preview-head');title.append(node('h3','Live campaign preview'),button(view==='desktop'?'Mobile view':'Desktop view',()=>{view=view==='desktop'?'mobile':'desktop';drawPreview();}));preview.append(title);
  const card=node('div','','ls-preview-card');card.dataset.size=view;
  if(c.imageUrl&&/^https:\/\//i.test(c.imageUrl)){const img=node('img');img.src=c.imageUrl;img.alt='Campaign poster';img.loading='lazy';img.referrerPolicy='no-referrer';card.append(img);}
  const body=node('div','','ls-preview-body');
  body.append(node('span',launchWindow(c),'ls-preview-badge'),node('h2',c.title||'Your campaign title'),node('p',c.summary||'Short service description'));
  if(c.className||c.subjects)body.append(node('p',[c.className,c.subjects].filter(Boolean).join(' · '),'ls-preview-meta'));
  if(c.fee)body.append(node('strong',c.fee,'ls-preview-fee'));
  const batch=c.sourceType==='batch'?sources.batches.find(b=>b.id===c.sourceId):null;
  if(batch){
   const seats=batchSeatState(batch,sources.stats);const seat=node('div','','ls-seat');
   seat.append(node('strong',seats.known?(seats.full?'Batch full':seats.remaining+' seats available'):'Seat count not verified'),node('small',seats.known?seats.filled+' / '+seats.capacity+' filled · last public sync':seats.capacity+' configured capacity'));
   if(seats.known){const bar=node('div','','ls-seat-track'),fill=node('div');fill.style.width=Math.min(100,seats.filled/seats.capacity*100)+'%';bar.append(fill);seat.append(bar);}
   body.append(seat);
   if(seats.known&&seats.remaining<=2)body.append(node('p',seats.full?'Admin alert: batch full':'Admin alert: only '+seats.remaining+' seats left','ls-preview-meta'));
  }
  for(const [key,label] of [['end','Promotion expires'],['registrationEnd','Registration closes']]){const diff=Date.parse(c[key]+'+05:30')-Date.now();if(diff>0&&diff<=48*3600000)body.append(node('p',label+' within 48 hours','ls-preview-meta'));}
  const parts=countdownParts(c.countdownAt);if(parts){const timer=node('div','','ls-timer');['Days','Hrs','Min','Sec'].forEach((label,i)=>{const tile=node('div');const number=node('strong',String(parts[i]).padStart(2,'0'));number.dataset.countdownIndex=String(i);tile.append(number,node('small',label));timer.append(tile);});body.append(timer);}
  if(c.registration!=='none'){const mode=registrationState({...c,status:'published'},getDraft(),Date.now(),{seatCountVerified:true,batchStats:sources.stats});const cta=node('div',mode.label||c.buttonText||'Register now','ls-cta');body.append(cta);}
  const href=registrationHref(c,getDraft());if(href)body.append(node('small','Registration destination configured','ls-preview-meta'));
  const checks=node('section','','ls-checklist');checks.append(node('h3','Publication checks'));
  const surfaces=[c.featured&&'Homepage',c.popup&&'Popup',c.alert&&'Announcement',c.notification&&'Notification'].filter(Boolean);
  const schedule=c.start&&c.end&&Date.parse(c.end+'+05:30')<=Date.parse(c.start+'+05:30');
  const publishReady=!!c.title.trim()&&!!c.summary.trim();
  const previewReg=registrationState({...c,status:'published'},getDraft(),Date.now(),{seatCountVerified:true,batchStats:sources.stats});
  const lines=[
   [publishReady,publishReady?'Title and summary ready':'Add title and summary'],
   [surfaces.length>0,surfaces.length?'Visible on: '+surfaces.join(', '):'No promotion surfaces selected'],
   [!schedule,schedule?'Promotion expiry must be after start':'Promotion schedule configured'],
   [c.registration==='none'||!!href,c.registration==='none'?'No registration requested':href?'Registration destination selected':'Choose a valid registration destination'],
   [c.registration==='none'||!!previewReg.href,c.registration==='none'?'No registration button':previewReg.href?'Current CTA: '+previewReg.label:previewReg.label||'Registration unavailable']
  ];
  for(const [ok,label] of lines){const item=node('div',(ok?'✓ ':'! ')+label,ok?'ls-check-ok':'ls-check-warn');checks.append(item);}
  preview.append(checks);
  card.append(body);title.after(card);preview.append(node('p','Local preview only. Select Published and use Publish changes to update the live website.'));
 }
 async function refresh(){
  if(loading)return;loading=true;sourceStatus.textContent='Checking configured batches and latest seat summary…';
  try{sources=await loadSources();refreshError='';}catch(error){refreshError='Unable to load batch sources. Retry.';sources={...sources,known:false};}
  finally{loading=false;sourceStatus.textContent=refreshError||(sources.known?sources.batches.length+' configured batches · '+(sources.stamp?'Seat summary updated '+sources.stamp:'Seat summary unavailable'):'Batch list unavailable. Refresh to verify.');drawList();drawEditor();}
 }
 function draw(){if(!current())selected=entries()[0]?.id||'';drawList();drawEditor();}
 setInterval(()=>{if(host.closest('[hidden]'))return;const c=current();if(!c)return;const parts=countdownParts(c.countdownAt);if(parts)for(const el of preview.querySelectorAll('[data-countdown-index]'))el.textContent=String(parts[Number(el.dataset.countdownIndex)]).padStart(2,'0');const badge=preview.querySelector('.ls-preview-badge');if(badge)badge.textContent=launchWindow(c);},1000);
 return {draw,refresh,getSources:()=>sources};
}
