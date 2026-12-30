import { defaultServices, setupProgrammeLinks } from './services.mjs';
import {customFormId,readCustomForms} from './form-builder.mjs?v=1';
import {fetchPublicDocument} from './launch-network.mjs?v=1';
import {launchWindow} from './launch-studio.mjs?v=3';

export const areas = {
  hero:'Hero', navigation:'Menu & contact', ribbon:'Announcement', services:'Offline coaching', 'online-classes':'Online classes',
  hometuition:'Home tuition', tutor:'Founder', programs:'Courses', 'how-it-works':'How it works',
  'learning-roadmap':'Learning roadmap', notes:'Notes introduction', why:'Benefits', batch:'Batches',
  invitation:'Enquiry banner', pricing:'Fees', testimonials:'Reviews', location:'Location',
  faq:'FAQs', 'youtube-videos':'YouTube', socials:'Social links', register:'Admission section', footer:'Footer'
};
export const movableAreas=['how-it-works','services','online-classes','hometuition','tutor','programs','learning-roadmap','notes','why','batch','pricing','testimonials','location','faq','youtube-videos','socials'];
export const forms = {admission:'Admission form', query:'Ask a question', test:'Admission test registration', exam:'Admission test link'};
export function settings(data={}) {
  return {
    items:Array.isArray(data.items)?data.items:defaultServices.map(s=>({...s})),
    text:data.text||{}, links:data.links||{}, hidden:data.hidden||{}, forms:data.forms||{},
    phone:data.phone||'', notice:data.notice||'', action:data.action||'demo', blocks:data.blocks||[],
    customForms:readCustomForms(data.customForms), order:normalizeOrder(data.order), launches:Array.isArray(data.launches)?data.launches:[]
  };
}
export function normalizeOrder(order){
  const first=Array.isArray(order)?[...new Set(order.filter(id=>movableAreas.includes(id)))]:[];
  return [...first,...movableAreas.filter(id=>!first.includes(id))];
}
export function customForm(config,key){return customFormId(key)?config.customForms?.find(f=>f.id===key):undefined;}
export function live(item,now=Date.now()) {
  return item?.enabled!==false && (!item?.start || now>=Date.parse(item.start+'+05:30')) &&
    (!item?.end || now<Date.parse(item.end+'+05:30'));
}
export function available(config,key,now=Date.now()) {
  if(customFormId(key)){const form=customForm(config,key);return !!form?.enabled&&live(form,now);}
  if(!Object.hasOwn(forms,key))return false;
  const setting=config.forms[key];
  if(key!=='admission' && !setting?.enabled) return false;
  if(key==='admission' && !config.items.some(item=>live(item,now))) return false;
  if(key==='exam' && !https(setting.url)) return false;
  return live(setting,now);
}
export function https(value) {
  try { const url=new URL(value); return url.protocol==='https:' && !url.username && !url.password ? url.href : ''; }
  catch { return ''; }
}
export function destination(config,key) {
  return key==='exam'?https(config.forms.exam?.url):key==='admission'?'admission.html':Object.hasOwn(forms,key)||customFormId(key)?'admission.html?form='+encodeURIComponent(key):'';
}
export function section(root,id) {
  return root.querySelector(({navigation:'header',ribbon:'.admission-ribbon',invitation:'.home-tuition-banner',footer:'.mp-premium-footer'})[id] || '#'+id);
}
// Text nodes keep the site's existing typography, icons and event handlers intact.
export function fields(root,id) {
  const el=section(root,id);
  if(!el) return [];
  const entries=[],seen=new Map();
  const walker=root.createTreeWalker(el,4);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const parent=node.parentElement;
    if(parent.closest('style,script,svg,select,button,input,textarea,.mp-hero-math-pattern,.mp-hero-equation,.chapter-panel,.notes-tabs,.note-filters,#batch-cards-grid,#programme-enquiries,#chapter-status,.service-number,.faq-icon,[data-site-generated]')) continue;
    const value=node.data.trim();
    if(!/[\p{L}\p{N}]/u.test(value)) continue;
    const base=id+'|'+value;
    const count=seen.get(base)||0;
    seen.set(base,count+1);
    const key=base+'|'+(['ribbon','navigation'].includes(id)||parent.closest('.batch-marquee-track')?0:count);
    const label=parent.matches('.accent')?'Highlighted text':parent.matches('.eyebrow')?'Top label':({H1:'Headline',H2:'Heading',H3:'Title',A:'Button or link',P:'Description',LI:'List item'})[parent.tagName]||'Text';
    entries.push({key,value,label,node,area:id});
  }
  for(const a of el.querySelectorAll('a[href^="https://"],a[href^="tel:"],a[href^="mailto:"]')){
    if(a.id==='hero-demo'||a.closest('[data-site-generated]')) continue;
    const value=a.getAttribute('href');
    entries.push({key:id+'|url|'+value,value,label:'Link · '+a.textContent.trim().slice(0,40),node:a,link:true});
  }
  return entries;
}
export function validLink(value) {
  return https(value) || (/^(tel:\+?[0-9]{7,15}|mailto:[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(value)?value:'');
}

export function renderer(root) {
  const all=Object.keys(areas).flatMap(id=>fields(root,id));
  const find=s=>root.querySelector(s);
  const hero=find('#hero-demo');
  const originalDemo=hero.getAttribute('href');
  const anchors=[...root.querySelectorAll('a[href^="admission.html"]')].filter(a=>a!==hero);
  const actions=find('#site-actions');
  const strip=find('.mp-service-ribbon');
  const links=find('#programme-enquiries');
  const hide=(el,off)=>el?.toggleAttribute('data-site-off',!!off);
  const main=find('#main-site'),movable=movableAreas.map(id=>section(root,id)).filter(el=>el?.parentNode===main);
  let lastOrder='';
  function reorder(order){
    if(!main||!movable.length)return;
    const ids=normalizeOrder(order),signature=ids.join('|');
    if(signature===lastOrder)return;
    lastOrder=signature;
    const set=new Set(movable),slots=[...main.children].filter(node=>set.has(node));
    const ordered=ids.map(id=>section(root,id)).filter(node=>set.has(node));
    // Only move the designated section nodes into existing slots, not the
    // hero, announcement, navigation, modals, footer or dynamic containers.
    const markers=slots.map(node=>{const slot=root.createComment('website section');node.before(slot);return slot;});
    for(let i=0;i<markers.length;i++)markers[i].replaceWith(ordered[i]);
  }
  const create=(tag,text)=>{const el=root.createElement(tag);el.textContent=text;return el;};
  return config=>{
    const now=Date.now();
    reorder(config.order);
    const items=config.items.filter(x=>live(x,now));
    const open=available(config,'admission',now);
    const has=id=>items.some(s=>s.id===id);
    const off={...config.hidden};
    for(const [area,id] of [['services','offline'],['online-classes','online'],['hometuition','home']]){
      if(!has(id)) off[area]=true;
    }
    if(!open) off.invitation=true;
    for(const f of all){
      if(f.link) f.node.setAttribute('href',validLink(config.links[f.key])||f.value);
      else {
        const value=config.text[f.key]||f.value;
        if(f.node.data.trim()!==value) f.node.data=f.node.data.replace(f.node.data.trim(),()=>value);
      }
    }
    for(const id of Object.keys(areas)){
      hide(section(root,id),off[id]);
      root.querySelectorAll('[data-scroll="'+id+'"],a[href="#'+id+'"]').forEach(a=>hide(a,off[id]));
    }
    hide(section(root,'ribbon'),off.ribbon||!open);
    hide(find('.mp-hero-proof div:nth-child(2)'),items.length!==3||!['offline','online','home'].every(has));
    root.querySelectorAll('.mp-footer-academics>span:nth-of-type(n+3)').forEach(el=>hide(el,!has('home')));
    hide(find('.batch-marquee-wrap'),!open);
    hide(find('#seats-popup'),!open);
    const phone=config.phone||'919506054813';
    for(const id of ['float-wa','register-wa','notes-wa-link','reviews-wa']){
      const a=find('#'+id);
      if(a?.href.startsWith('https://wa.me/')) a.href=a.href.replace(/wa\.me\/\d+/,'wa.me/'+phone);
    }
    hide(strip,!items.length);
    strip.replaceChildren(...items.map(item=>{
      const a=create('a','');
      const target=({home:'hometuition',online:'online-classes',offline:'services'})[item.id];
      const text=create('span','');
      text.append(create('strong',item.name),create('small',item.description));
      a.append(text);
      if(target && !off[target]) a.href='#'+target;
      else if(open) a.href='admission.html?service='+encodeURIComponent(item.id);
      return a;
    }));
    setupProgrammeLinks(links,open?items:[]);
    for(const a of anchors){
      const service=new URL(a.href,location.href).searchParams.get('service');
      hide(a,!open || (service && !has(service)));
    }
    const action=config.action;
    hero.href=action==='demo'?originalDemo.replace(/wa\.me\/\d+/,'wa.me/'+phone):action==='notes'?'#notes':destination(config,action);
    hide(hero,action==='none'||(action==='notes'?off.notes:action!=='demo'&&!available(config,action,now)));
    actions.replaceChildren();
    if(config.notice) actions.append(create('strong',config.notice));
    for(const key of ['query','test','exam']){
      if(!available(config,key,now)) continue;
      const a=create('a',config.forms[key].title||forms[key]);
      a.href=destination(config,key);
      actions.append(a);
    }
    for(const form of config.customForms||[]){
      if(!form.homepage||!available(config,form.id,now))continue;
      const a=create('a',form.buttonLabel||form.title);a.href=destination(config,form.id);actions.append(a);
    }
    hide(actions,!actions.childElementCount);
    const extras=find('#site-extras');
    extras.replaceChildren();
    for(const block of config.blocks.filter(x=>live(x,now))){
      const card=create('article','');
      card.append(create('h3',block.title),create('p',block.body));
      if(https(block.url)){
        const a=create('a',block.label||'Learn more');
        a.href=https(block.url);
        card.append(a);
      }
      extras.append(card);
    }
    hide(extras,!extras.childElementCount);
  };
}
// Public document fallback for networks that block Firestore streaming.
export async function publicSettings(){
  const {response,body}=await fetchPublicDocument('siteSettings/services');
  if(response.status===404 && body.error?.status==='NOT_FOUND' && String(body.error?.message||'').includes('siteSettings/services'))return settings();
  if(!response.ok || !body.fields)throw Error('Website settings unavailable.');
  function decode(v){
    if(v.mapValue)return Object.fromEntries(Object.entries(v.mapValue.fields||{}).map(([k,x])=>[k,decode(x)]));
    if(v.arrayValue)return (v.arrayValue.values||[]).map(decode);
    return v.stringValue??v.booleanValue??v.integerValue??null;
  }
  return settings(decode({mapValue:body}));
}
export function watchSite(ref,onSnapshot,render) {
  let config,connected=false,serverVerified=false,last='',reading=false;
  const refresh=()=>{
    if(!config)return;
    const signature=JSON.stringify([config,config.items.map(x=>live(x)),config.blocks.map(x=>live(x)),Object.keys(forms).map(k=>available(config,k)),(config.customForms||[]).map(f=>available(config,f.id)),(config.launches||[]).map(c=>launchWindow(c)),serverVerified]);
    if(signature!==last){render(config,{serverVerified});last=signature;}
  };
  async function fallback(){
    if(connected||reading)return;reading=true;
    try{const latest=await publicSettings();if(!connected){config=latest;serverVerified=true;refresh();}}catch{}finally{reading=false;}
  }
  setTimeout(fallback,2500);
  onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if(snap.metadata?.fromCache && !snap.exists()) return;
    connected=!snap.metadata?.fromCache;
    serverVerified=connected&&!snap.metadata?.hasPendingWrites;
    config=settings(snap.exists()?snap.data():{});
    refresh();
  },err=>{connected=false;console.warn('Website settings unavailable',err.code);void fallback();});
  setInterval(()=>{if(!document.hidden){refresh();fallback();}},30000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
}
