import {areas,forms,fields,settings,renderer,validLink,https,available,movableAreas,normalizeOrder,section,destination} from '../website.mjs?v=6';
import {MAX_CUSTOM_FORMS,MAX_CUSTOM_FIELDS,validateCustomForms,renderCustomFields} from '../form-builder.mjs?v=1';
import {changedGroups,cmsSummary,previewWidth,fieldMatches,preparePublicPreview,drawPreviewModel} from './cms-visuals.mjs?v=2';
import {mountLaunchEditor} from './launch-editor.mjs?v=latest-2';
import {validateLaunches,publicLaunchSnapshot,hasLocalLaunches} from '../launch-studio.mjs?v=3';
const $=id=>document.getElementById(id);
const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
export async function mount(html,data,save,loadLaunchSources=async()=>({batches:[],stats:[],known:false,stamp:''})) {
  const template=new DOMParser().parseFromString(html,'text/html');
  template.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv],link:not([rel="stylesheet"])').forEach(el=>el.remove());
  const style=make('style','*{animation:none!important;transition:none!important} .reveal{opacity:1!important;transform:none!important} a,button{pointer-events:none} .faq-answer{max-height:none!important} .popup-overlay{display:none!important}');
  template.head.append(style);
  const editSettings=raw=>{
    const value=settings(raw);
    for(const [key] of Object.entries(forms))value.forms[key]??={enabled:key==='admission'};
    for(const x of value.items)x.enabled??=true;
    return structuredClone(value);
  };
  let published=editSettings(data), draft=structuredClone(published), previous=data.previous, version=data.version||0;
  let dirty=false,busy=false,draftStored=false,staleDraft=false;
  const storageKey='mp-website-manager-draft-v3',historyKey='mp-website-manager-history-v3';
  let localHistory=[],historyPersistent=true;
  try{const saved=JSON.parse(localStorage.getItem(historyKey)||'[]');if(Array.isArray(saved))localHistory=saved.filter(v=>Number.isInteger(v.version)&&v.snapshot).slice(0,3);}catch{}
  function drawHistory(){
    const select=$('local-version');select.replaceChildren(new Option('Choose saved version',''));
    for(const entry of localHistory)select.add(new Option('Version '+entry.version+' · '+new Date(entry.at).toLocaleString('en-IN'),String(entry.version)));
    $('load-local-version').disabled=!localHistory.length;
    $('history-status').textContent=localHistory.length?'Last '+localHistory.length+' previous versions '+(historyPersistent?'saved on this browser.':'available in this tab only.'):'No local versions saved yet.';
  }
  function saveHistory(oldVersion,snapshot){
    localHistory=[{version:oldVersion,at:Date.now(),snapshot:structuredClone(snapshot)},...localHistory.filter(v=>v.version!==oldVersion)].slice(0,3);
    try{localStorage.setItem(historyKey,JSON.stringify(localHistory));historyPersistent=true;}catch{historyPersistent=false;}
    drawHistory();
  }
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
    if(saved?.version===version&&saved.draft&&Array.isArray(saved.draft.customForms)){
      // Keep unfinished form questions as written; validation happens on publish.
      draft=structuredClone(saved.draft);draft.launches??=structuredClone(published.launches);draftStored=true;
    }else if(saved?.draft)staleDraft=true;
  }catch{}
  function remember(){
    try{
      if(dirty||hasLocalLaunches(draft)){localStorage.setItem(storageKey,JSON.stringify({version,draft}));draftStored=true;}
      else{if(!staleDraft)localStorage.removeItem(storageKey);draftStored=false;}
    }catch{draftStored=false;}
  }
  function updateSummary(){
    const liveState=cmsSummary(published),groups=changedGroups(published,publicLaunchSnapshot(draft));
    $('cms-version').textContent='v'+version;
    $('cms-draft-state').textContent=groups.length?groups.length+' changed areas':dirty?'Draft edited':'Up to date';
    $('cms-services').textContent=liveState.services+' / '+liveState.serviceTotal;
    $('cms-forms').textContent=liveState.forms+' / '+liveState.formTotal;
    $('cms-change-list').textContent=(groups.length?groups.join(' · '):'No pending public changes')+(hasLocalLaunches(draft)?' · local launch drafts/archives':'');
  }
  function state(text,error=false){
    updateSummary();
    $('state').textContent=text;
    $('state').className=error?'error':'';
    $('publish').disabled=busy||!dirty;
    $('discard').disabled=!dirty||busy;
    $('restore').disabled=!previous||busy;
  }
  function changed(){
    dirty=JSON.stringify(publicLaunchSnapshot(draft))!==JSON.stringify(published);
    if(dirty)staleDraft=false;
    remember();
    state(dirty?(draftStored?'Draft saved on this device · not published':'Draft · not saved locally'):hasLocalLaunches(draft)?(draftStored?'Launch drafts saved on this device only':'Launch drafts not saved locally'):'No pending changes');
  }
  // A targeted save must never publish unrelated local edits.
  async function removeLaunch(id,permanent){
    if(busy)throw Error('Another save is in progress.');
    const live=published.launches.find(c=>c.id===id);
    const local=draft.launches.find(c=>c.id===id);
    if(!id||(!live&&!local))throw Error('Launch not found. Reload the manager.');
    const without=items=>items.filter(c=>c?.id!==id);
    const scrub=snapshot=>Array.isArray(snapshot?.launches)?{...snapshot,launches:without(snapshot.launches)}:snapshot;
    const next=without(published.launches);
    const prior=scrub(previous);
    const historyHasLaunch=previous?.launches?.some(c=>c?.id===id);
    const remote=!!live||!!(permanent&&historyHasLaunch);
    const body=document.querySelector('main');
    busy=true;body.inert=true;state('Saving launch changes…');
    try{
      // The transaction merges this one field into the current server document
      // and rejects stale versions. Do not use the local website draft here.
      if(remote){
        await save(version,{launches:next},prior??null);
        version++;published.launches=next;previous=prior;
      }
      draft.launches=without(draft.launches);
      if(!permanent)draft.launches.push({...structuredClone(local||live),status:'archived'});
      let warning='';
      if(permanent){
        localHistory=localHistory.map(entry=>({...entry,snapshot:scrub(entry.snapshot)}));
        try{localStorage.setItem(historyKey,JSON.stringify(localHistory));}
        catch{warning=' Browser history could not be cleared.';}
        drawHistory();
      }
      staleDraft=false;changed();
      if((dirty||hasLocalLaunches(draft))&&!draftStored)warning+=' Local changes could not be saved on this device.';
      const msg=(permanent?'Launch deleted.':'Removed from website. Archived on this device.')+warning;
      state(msg,!!warning);return msg;
    }catch(error){state(error.message,true);throw error;}
    finally{busy=false;body.inert=false;state($('state').textContent,$('state').className==='error');}
  }
  const launchEditor=mountLaunchEditor($('launch-studio'),{getDraft:()=>draft,getPublished:()=>published.launches||[],removeLaunch,changed,loadSources:loadLaunchSources});
  function field(host,label,obj,key,opts={}){
    const wrap=make('label',label);
    const input=make(opts.long?'textarea':opts.options?'select':'input');
    if(opts.options) for(const [id,name] of Object.entries(opts.options))input.add(new Option(name,id));
    if(opts.type) input.type=opts.type;
    if(opts.type==='checkbox'){
      wrap.className='toggle';
      input.checked=!!obj[key];
      wrap.prepend(input);
    } else {
      input.value=obj[key]??opts.fallback??'';
      input.maxLength=opts.max||600;
      if(opts.placeholder)input.placeholder=opts.placeholder;
      if(opts.fallback!==undefined)input.dataset.cmsOriginal=opts.fallback;
      wrap.append(input);
    }
    input.oninput=()=>{
      if(opts.type==='checkbox') obj[key]=input.checked;
      else if(opts.fallback!==undefined && (!input.value.trim()||input.value===opts.fallback)) delete obj[key];
      else obj[key]=input.value;
      changed();
    };
    host.append(wrap);
  }
  function schedule(host,item){
    field(host,'Enabled',item,'enabled',{type:'checkbox'});
    const row=make('div');row.className='grid';host.append(row);
    field(row,'Opens · IST',item,'start',{type:'datetime-local'});
    field(row,'Closes · IST',item,'end',{type:'datetime-local'});
  }
  for(const [id,name] of Object.entries(areas)) if(template.querySelector(({navigation:'header',ribbon:'.admission-ribbon',invitation:'.home-tuition-banner',footer:'footer'})[id]||'#'+id))$('area').add(new Option(name,id));
  function page(){
    const id=$('area').value,host=$('page');
    host.replaceChildren();
    if(id==='navigation')field(host,'WhatsApp for demo, notes and enquiry buttons · country code + number',draft,'phone',{placeholder:'919506054813',max:15});
    else field(host,'Hide this section',draft.hidden,id,{type:'checkbox'});
    if(id==='hero')field(host,'Main button destination',draft,'action',{options:{demo:'WhatsApp demo',...forms,...Object.fromEntries(draft.customForms.map(f=>[f.id,f.title||'Untitled form'])),notes:'Chapter notes',none:'Hide button'}});
    host.append(make('p','Clear a text field to restore its original wording. Use Preview to check the layout.'));
    const grid=make('div');grid.id='fields';host.append(grid);
    const seen=new Set();
    for(const f of fields(template,id)){
      if(seen.has(f.key)) continue;
      seen.add(f.key);
      field(grid,f.label,f.link?draft.links:draft.text,f.key,{fallback:f.value,long:f.value.length>57,max:f.link?800:Math.max(300,f.value.length+150)});
    }
    filterPageFields();
  }
  function filterPageFields(){
    const query=$('cms-field-search').value;
    const entries=[...$('page').querySelectorAll('#fields>label')];let shown=0;
    for(const item of entries){
      const input=item.querySelector('input,textarea,select');
      const matches=fieldMatches(query,item.textContent,input?.value,input?.dataset.cmsOriginal);
      item.hidden=!matches;if(matches)shown++;
    }
    $('cms-field-results').textContent=query.trim()?shown+' of '+entries.length+' fields match':'';
  }
  $('cms-field-search').oninput=filterPageFields;
  $('area').onchange=()=>{$('cms-field-search').value='';page();};
  function list(type){
    const service=type==='items';
    const host=$(service?'programmes':'cards');
    host.replaceChildren();
    draft[type].forEach((item,i)=>{
      const box=make('article'),row=make('div');row.className='flex';
      row.append(make('h3',(service?'Service ':'Activity ')+(i+1)));
      const actions=make('div');actions.className='actions';
      function button(name,fn){
        const btn=make('button',name);actions.append(btn);
        btn.onclick=()=>{fn();list(type);changed();};
      }
      if(i)button('Move up',()=>draft[type].splice(i-1,0,...draft[type].splice(i,1)));
      if(!service||!['home','online','offline'].includes(item.id))button('Remove',()=>{if(confirm('Remove this card from the draft?'))draft[type].splice(i,1);});
      row.append(actions);box.append(row);
      field(box,service?'Service name':'Title',item,service?'name':'title',{max:80});
      field(box,'Description',item,service?'description':'body',{long:true,max:service?240:600});
      if(!service){
        field(box,'Optional link · https://',item,'url');
        field(box,'Button text',item,'label',{max:50});
      }
      schedule(box,item);
      host.append(box);
    });
  }
  function draw(){
    drawHistory();
    page();
    drawOrder();
    drawCustomForms();
    launchEditor.draw();
    for(const x of draft.items)x.enabled??=true;
    list('items');list('blocks');
    $('banner').replaceChildren();
    field($('banner'),'Top announcement · leave blank to hide',draft,'notice',{max:200});
    $('switches').replaceChildren();
    for(const [key,name] of Object.entries(forms)){
      const item=draft.forms[key]??={enabled:key==='admission'};
      const box=make('article');
      box.append(make('h3',name));
      schedule(box,item);
      if(key==='admission')field(box,'Batch-specific short registration',item,'batchRegistration',{options:{short:'Enabled — basic details and multiple subjects',off:'Disabled'},fallback:'short'});
      field(box,'Public title',item,'title',{placeholder:name,max:90});
      if(key==='exam')field(box,'Public test URL · https://',item,'url');
      else{
        field(box,'Instructions',item,'description',{long:true});
        field(box,'Closed message',item,'closed',{max:180});
        const link=make('a','Open live form ↗');link.target='_blank';link.rel='noopener';
        link.href='admission.html?form='+key;box.append(link);
      }
      $('switches').append(box);
    }
  }
  for(const [btn,type] of [['add-service','items'],['add-block','blocks']]){
    $(btn).onclick=()=>{
      draft[type].push({id:crypto.randomUUID(),enabled:true});
      list(type);changed();
      $(btn).previousElementSibling.lastElementChild.querySelector('input').focus();
    };
  }
  const formDialog=$('form-preview-dialog');
  $('close-form-preview').onclick=()=>formDialog.close();
  function previewForm(form){
    try{validateCustomForms([form]);}
    catch(error){state(error.message,true);return;}
    $('form-preview-title').textContent=form.title;
    $('form-preview-description').textContent=form.description||'Complete the registration below.';
    renderCustomFields($('form-preview-questions'),form,{preview:true});
    formDialog.showModal();
  }
  function drawOrder(){
    const host=$('section-order');host.replaceChildren();
    const main=template.querySelector('#main-site');
    const permitted=movableAreas.filter(id=>main&&section(template,id)?.parentNode===main);
    const order=normalizeOrder(draft.order).filter(id=>permitted.includes(id));
    order.forEach((id,i)=>{
      const row=make('div');row.className='order-row';
      row.append(make('strong',areas[id]||id));
      const controls=make('div');controls.className='actions';
      for(const [delta,label] of [[-1,'↑ Move up'],[1,'↓ Move down']]){
        const btn=make('button',label);btn.type='button';btn.disabled=i+delta<0||i+delta>=order.length;
        btn.setAttribute('aria-label',label+' '+(areas[id]||id));
        btn.onclick=()=>{[order[i],order[i+delta]]=[order[i+delta],order[i]];draft.order=normalizeOrder(order);drawOrder();changed();};
        controls.append(btn);
      }
      row.append(controls);host.append(row);
    });
  }
  function drawCustomForms(){
    const host=$('custom-forms');host.replaceChildren();
    draft.customForms.forEach((form,i)=>{
      const box=make('article'),head=make('div');head.className='flex';
      head.append(make('h3',form.title||'New custom form'));
      const controls=make('div');controls.className='actions';
      const preview=make('button','Preview form');preview.type='button';preview.onclick=()=>previewForm(form);
      const remove=make('button','Remove form');remove.type='button';
      remove.onclick=()=>{
        if(!confirm('Remove this form from the draft? Published settings and previous responses remain unchanged until you publish.'))return;
        if(draft.action===form.id)draft.action='demo';
        draft.customForms.splice(i,1);drawCustomForms();page();changed();
      };
      controls.append(preview,remove);head.append(controls);box.append(head);
      field(box,'Form title',form,'title',{max:90});
      field(box,'Instructions',form,'description',{long:true,max:600});
      field(box,'Homepage button label',form,'buttonLabel',{max:50});
      field(box,'Show link on homepage',form,'homepage',{type:'checkbox'});
      schedule(box,form);field(box,'Closed message',form,'closed',{max:180});
      const link=make('a','Open public form ↗');link.href=destination(draft,form.id);link.target='_blank';link.rel='noopener';
      box.append(link,make('p','Every form includes student name, class, parent/guardian name and parent WhatsApp. Add up to five relevant academic questions. Do not request private IDs, passwords, payments or health information.'));
      const fieldsHost=make('div');fieldsHost.className='custom-question-list';box.append(fieldsHost);
      form.fields.forEach((q,index)=>{
        const row=make('div');row.className='custom-question';
        field(row,'Question label',q,'label',{max:60});
        field(row,'Answer type',q,'type',{options:{text:'Short answer',textarea:'Long answer',choice:'Multiple choice'}});
        // Every answer type is read from this draft; redraw to show choice options.
        const type=row.querySelector('select');
        if(type)type.addEventListener('change',()=>{drawCustomForms();changed();});
        if(q.type==='choice')field(row,'Options · one per line (2–6)',q,'options',{long:true,max:400});
        field(row,'Required',q,'required',{type:'checkbox'});
        const removeQuestion=make('button','Remove question');removeQuestion.type='button';
        removeQuestion.onclick=()=>{form.fields.splice(index,1);drawCustomForms();changed();};row.append(removeQuestion);
        fieldsHost.append(row);
      });
      const add=make('button','+ Add question');add.type='button';add.disabled=form.fields.length>=MAX_CUSTOM_FIELDS;
      add.onclick=()=>{form.fields.push({id:'q-'+crypto.randomUUID(),label:'',type:'text',required:false,options:''});drawCustomForms();changed();};box.append(add);
      host.append(box);
    });
    $('add-custom-form').disabled=draft.customForms.length>=MAX_CUSTOM_FORMS;
  }
  $('add-custom-form').onclick=()=>{
    if(draft.customForms.length>=MAX_CUSTOM_FORMS)return;
    draft.customForms.push({id:'custom-'+crypto.randomUUID(),title:'',description:'',buttonLabel:'',closed:'',enabled:false,homepage:true,start:'',end:'',fields:[]});
    drawCustomForms();changed();
  };
  function validate(){
    validateCustomForms(draft.customForms);
    const source=launchEditor.getSources();
    validateLaunches(publicLaunchSnapshot(draft).launches,draft,source.batches,{known:source.known,previous:published.launches||[]});
    if(!['demo','notes','none',...Object.keys(forms),...draft.customForms.map(f=>f.id)].includes(draft.action))throw Error('Choose a valid hero button destination.');
    if(draft.phone && !/^\d{10,15}$/.test(draft.phone))throw Error('Enter 10–15 digits including country code in Menu & contact.');
    const names=new Set();
    for(const x of draft.items){
      const name=x.name?.trim().toLowerCase();
      if(!name||!x.description?.trim()||names.has(name))throw Error('Services need distinct names and descriptions.');
      names.add(name);
    }
    for(const x of draft.blocks)if(!x.title?.trim()||!x.body?.trim()||(x.url&&!https(x.url)))throw Error('Check activity titles, descriptions and HTTPS links.');
    for(const x of [...draft.items,...draft.blocks,...Object.values(draft.forms)]){
      if(x.start&&x.end&&x.start>=x.end)throw Error('Closing time must come after opening time.');
    }
    if(draft.forms.exam.enabled&&!https(draft.forms.exam.url))throw Error('Enter an HTTPS link for the admission test.');
    if(Object.values(draft.links).some(x=>!validLink(x)))throw Error('Use https://, tel: or mailto: links.');
  }
  document.querySelectorAll('[data-tab]').forEach(btn=>btn.onclick=()=>{
    document.querySelectorAll('[data-tab]').forEach(x=>{x.classList.toggle('active',x===btn);$(x.dataset.tab).hidden=x!==btn;if(x===btn)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');});
    if(btn.dataset.tab==='pages')page();
    if(btn.dataset.tab==='launches'){launchEditor.draw();void launchEditor.refresh();}
  });
  const requested=new URLSearchParams(location.search);
  const preferredTab=[...document.querySelectorAll('[data-tab]')].find(b=>b.dataset.tab===requested.get('tab'));
  const preferredArea=[...$('area').options].find(o=>o.value===requested.get('area'));
  if(preferredArea)$('area').value=preferredArea.value;
  (preferredTab||document.querySelector('[data-tab]')).click();
  $('discard').onclick=()=>{if(hasLocalLaunches(draft)&&!confirm('Reset draft and remove this device’s unpublished launch drafts and archives?'))return;draft=structuredClone(published);draw();changed();};
  $('load-local-version').onclick=()=>{
    const value=$('local-version').value;if(!value)return state('Choose a saved version first.',true);
    const entry=localHistory.find(v=>String(v.version)===value);if(!entry)return;
    if((dirty||hasLocalLaunches(draft))&&!confirm('Replace the current unpublished draft and local launches with this previous version?'))return;
    draft=editSettings(entry.snapshot);draw();changed();
  };
  $('restore').onclick=()=>{if((dirty||hasLocalLaunches(draft))&&!confirm('Replace your unpublished draft and local launches with the previous published version?'))return;draft=editSettings(structuredClone(previous));draw();changed();};
  const dialog=$('homepage-preview'),frame=dialog.querySelector('iframe');
  const mode=$('cms-preview-mode'),size=$('cms-preview-size'),previewState=$('cms-preview-state');
  let renderPreview=null,previewTarget='';
  function resizePreview(){frame.style.width=previewWidth(size.value)+'px';}
  function applyPreview(){
    if(!renderPreview)return;
    try{
      renderPreview(mode.value==='published'?published:draft);
      const doc=frame.contentDocument;
      drawPreviewModel(doc);
      doc.querySelectorAll('a,button,input,select,textarea').forEach(el=>{el.tabIndex=-1;});
      previewState.textContent=mode.value==='published'?'Published v'+version:'Draft · not published';
      const target=previewTarget;
      if(target==='services'){doc.querySelector('.mp-service-ribbon')?.scrollIntoView();return;}
      const id=target==='pages'?$('area').value:target==='activities'?'site-extras':target==='order'?'how-it-works':'site-actions';
      const section=doc.getElementById(id)||doc.querySelector(({navigation:'header',ribbon:'.admission-ribbon',invitation:'.home-tuition-banner',footer:'footer'})[id]||'#hero');
      section?.scrollIntoView();
    }catch(error){previewState.textContent='Preview unavailable. '+error.message;}
  }
  $('close').onclick=()=>dialog.close();
  mode.onchange=applyPreview;
  size.onchange=()=>{resizePreview();applyPreview();};
  $('preview').onclick=()=>{
    try{validate();}catch(error){return state(error.message,true);}
    previewTarget=document.querySelector('nav .active').dataset.tab;
    if(previewTarget==='launches'){$('launch-studio').querySelector('.ls-preview')?.scrollIntoView({block:'center'});return state('Live launch preview shown in Launch Studio.');}
    mode.value='draft';resizePreview();renderPreview=null;
    previewState.textContent='Loading read-only preview…';
    const previewTemplate=template.cloneNode(true);
    preparePublicPreview(previewTemplate);
    frame.onload=()=>{
      if(!dialog.open)return;
      try{
        const doc=frame.contentDocument;
        if(!doc?.querySelector('#hero-demo'))throw Error('Homepage template unavailable.');
        doc.addEventListener('click',e=>e.preventDefault(),true);
        doc.addEventListener('submit',e=>e.preventDefault(),true);
        renderPreview=renderer(doc);applyPreview();
      }catch(error){previewState.textContent='Preview unavailable. '+error.message;}
    };
    dialog.showModal();
    frame.srcdoc='<!doctype html>'+previewTemplate.documentElement.outerHTML;
  };
  $('publish').onclick=async()=>{
    try {validate();}catch(error){return state(error.message,true);}
    const active=[...Object.keys(forms),...draft.customForms.map(f=>f.id)].filter(k=>available(draft,k)).map(k=>forms[k]||draft.customForms.find(f=>f.id===k)?.title);
    if(!confirm('Publish to the public website?\nChanged areas: '+(changedGroups(published,publicLaunchSnapshot(draft)).join(', ')||'No changes')+'\nOpen now: '+(active.join(', ')||'No forms or test links')))return;
    busy=true;
    const body=document.querySelector('main');
    body.inert=true;state('Publishing…');
    try {
      const publicDraft=publicLaunchSnapshot(draft);
      await save(version,publicDraft,published);
      try{saveHistory(version,published);}catch{}
      previous=published;published=structuredClone(publicDraft);version++;dirty=false;staleDraft=false;remember();launchEditor.draw();
      state('Published · version '+version);
    }catch(error){state(error.message,true);}
    finally{busy=false;body.inert=false;state($('state').textContent,$('state').className==='error');}
  };
  window.addEventListener('beforeunload',event=>{if(dirty||hasLocalLaunches(draft)&&!draftStored){event.preventDefault();event.returnValue='';}});
  draw();
  dirty=JSON.stringify(publicLaunchSnapshot(draft))!==JSON.stringify(published);
  if(dirty)state('Restored local draft · not published');
  else state(staleDraft?'Live · version '+version+' · older local draft was not restored':hasLocalLaunches(draft)?'Local launch drafts restored · not public':'Live · version '+version);
}
