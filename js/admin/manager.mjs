import {areas,forms,fields,settings,renderer,validLink,https,available} from '../website.mjs';
const $=id=>document.getElementById(id);
const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
export async function mount(html,data,save) {
  const template=new DOMParser().parseFromString(html,'text/html');
  template.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv],link:not([rel="stylesheet"])').forEach(el=>el.remove());
  const style=make('style','*{animation:none!important;transition:none!important} .reveal{opacity:1!important;transform:none!important} a,button{pointer-events:none} .faq-answer{max-height:none!important} .popup-overlay{display:none!important}');
  template.head.append(style);
  let published=settings(data), draft=structuredClone(published), previous=data.previous, version=data.version||0;
  let dirty=false, busy=false;
  function state(text,error=false){
    $('state').textContent=text;
    $('state').className=error?'error':'';
    $('publish').disabled=busy||!dirty;
    $('discard').disabled=!dirty||busy;
    $('restore').disabled=!previous||busy;
  }
  function changed(){
    dirty=JSON.stringify(draft)!==JSON.stringify(published);
    state(dirty?'Draft · not published':'No pending changes');
  }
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
    if(id==='hero')field(host,'Main button destination',draft,'action',{options:{demo:'WhatsApp demo',...forms,notes:'Chapter notes',none:'Hide button'}});
    host.append(make('p','Clear a text field to restore its original wording. Use Preview to check the layout.'));
    const grid=make('div');grid.id='fields';host.append(grid);
    const seen=new Set();
    for(const f of fields(template,id)){
      if(seen.has(f.key)) continue;
      seen.add(f.key);
      field(grid,f.label,f.link?draft.links:draft.text,f.key,{fallback:f.value,long:f.value.length>57,max:f.link?800:Math.max(300,f.value.length+150)});
    }
  }
  $('area').onchange=page;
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
    page();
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
  function validate(){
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
    document.querySelectorAll('[data-tab]').forEach(x=>{x.classList.toggle('active',x===btn);$(x.dataset.tab).hidden=x!==btn;});
  });
  document.querySelector('[data-tab]').click();
  $('discard').onclick=()=>{draft=structuredClone(published);draw();changed();};
  $('restore').onclick=()=>{draft=settings(structuredClone(previous));draw();changed();};
  const dialog=document.querySelector('dialog'),frame=dialog.querySelector('iframe');
  $('close').onclick=()=>dialog.close();
  $('preview').onclick=()=>{
    try {validate();}catch(error){return state(error.message,true);}
    frame.onload=()=>{
      const doc=frame.contentDocument;
      renderer(doc)(draft);
      doc.addEventListener('click',e=>e.preventDefault());
      const target=document.querySelector('nav .active').dataset.tab;
      if(target==='services'){doc.querySelector('.mp-service-ribbon').scrollIntoView();return;}
      const id=target==='pages'?$('area').value:target==='activities'?'site-extras':'site-actions';
      const section=doc.getElementById(id)||doc.querySelector(({navigation:'header',ribbon:'.admission-ribbon',invitation:'.home-tuition-banner',footer:'footer'})[id]||'#hero');
      section?.scrollIntoView();
    };
    frame.srcdoc='<!doctype html>'+template.documentElement.outerHTML;
    dialog.showModal();
  };
  $('publish').onclick=async()=>{
    try {validate();}catch(error){return state(error.message,true);}
    const active=Object.keys(forms).filter(k=>available(draft,k)).map(k=>forms[k]);
    if(!confirm('Publish to the public website?\nOpen now: '+(active.join(', ')||'No forms or test links')))return;
    busy=true;
    const body=document.querySelector('main');
    body.inert=true;state('Publishing…');
    try {
      await save(version,draft,published);
      previous=published;published=structuredClone(draft);version++;dirty=false;
      state('Published · version '+version);
    }catch(error){state(error.message,true);}
    finally{busy=false;body.inert=false;state($('state').textContent,$('state').className==='error');}
  };
  window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
  draw();published=structuredClone(draft);state('Live · version '+version);
}
