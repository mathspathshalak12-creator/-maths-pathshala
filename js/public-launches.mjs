// Public campaign rendering uses only published settings, without reading student records.
import {launchList,sortedLaunches,launchDate,registrationHref} from './launch-studio.mjs?v=1';
import {available,live,https} from './website.mjs?v=5';
const SEEN_KEY='mp-launch-popup-seen-v1',READ_KEY='mp-launch-notices-v1';
function storage(name){try{return globalThis[name];}catch{return null;}}
const text=(value,max=300)=>String(value??'').slice(0,max);
export function visibleLaunches(config,now=Date.now()){
 const valid=launchList(config?.launches).filter(c=>{
  if(c.status!=='published'||!String(c.title||'').trim()||!String(c.summary||'').trim())return false;
  if(c.start&&(!Number.isFinite(launchDate(c.start))||now<launchDate(c.start)))return false;
  if(c.end&&(!Number.isFinite(launchDate(c.end))||now>=launchDate(c.end)))return false;
  if(c.sourceType==='service'&&!(config.items||[]).some(s=>s.id===c.sourceId&&s.enabled!==false))return false;
  return true;
 });
 return sortedLaunches(valid);
}
export function registrationState(c,config,now=Date.now()){
 const href=registrationHref(c,config);
 if(c.registration==='none')return {href:'',label:''};
 if(c.registrationStart&&(!Number.isFinite(launchDate(c.registrationStart))||now<launchDate(c.registrationStart)))return {href:'',label:'Registration coming soon'};
 if(c.registrationEnd&&(!Number.isFinite(launchDate(c.registrationEnd))||now>=launchDate(c.registrationEnd)))return {href:'',label:'Registration closed'};
 let open=Boolean(href);
 if(c.registration==='batch'){
  open=open&&available(config,'admission',now)&&config.forms.admission?.batchRegistration!=='off'&&(config.items||[]).some(s=>s.id==='offline'&&live(s,now));
 }else if(c.registration==='admission'){
  open=open&&available(config,'admission',now)&&(c.sourceType!=='service'||(config.items||[]).some(s=>s.id===c.sourceId&&live(s,now)));
 }else if(c.registration!=='whatsapp')open=open&&available(config,c.registration,now);
 return open?{href,label:text(c.buttonText,45)||'Register now'}:{href:'',label:'Registration unavailable'};
}
export const launchDetailHref=id=>'launch.html?id='+encodeURIComponent(String(id));
export const notificationKey=c=>String(c.id)+'|'+text(c.title,100)+'|'+String(c.start||'');
export function centralBlocksLegacy(campaigns,batchId){
 return campaigns.some(c=>c.popup===true||(batchId&&c.sourceType==='batch'&&c.sourceId===batchId));
}
const make=(root,tag,value='',cls='')=>{const el=root.createElement(tag);if(value)el.textContent=value;if(cls)el.className=cls;return el;};
function link(root,label,href,cls){const a=make(root,'a',label,cls);a.href=href;return a;}
function control(root,label,fn,cls=''){const b=make(root,'button',label,cls);b.type='button';b.addEventListener('click',fn);return b;}
function safeStore(storage,key,value){try{storage.setItem(key,value);}catch{}}
function safeRead(storage,key){try{return storage.getItem(key);}catch{return null;}}
function stateLabel(c,config){
 const reg=registrationState(c,config);
 if(reg.href)return 'Registration open';
 if(c.registration!=='none')return reg.label;
 return 'Featured launch';
}
function media(root,c){
 const box=make(root,'div','','mp-launch-media');
 const url=https(c.imageUrl);
 if(url){const image=make(root,'img');image.src=url;image.alt='';image.loading='lazy';image.decoding='async';image.referrerPolicy='no-referrer';image.addEventListener('error',()=>image.remove(),{once:true});box.append(image);}
 else {const caption=make(root,'span',text(c.className||c.category||'Maths Pathshala',60),'mp-launch-media-text');box.append(caption);}
 return box;
}
function registerControl(root,c,config){
 const state=registrationState(c,config);
 return state.href?link(root,state.label,state.href,'mp-launch-primary'):state.label?make(root,'span',state.label,'mp-launch-muted'):null;
}
export function campaignCard(root,c,config,{popup=false}={}){
 const article=make(root,'article','','mp-launch-card'+(popup?' mp-launch-slide':''));
 article.append(media(root,c));
 const body=make(root,'div','','mp-launch-card-body');
 const meta=make(root,'div','','mp-launch-card-meta');meta.append(make(root,'span',text(c.category||'New service',65)),make(root,'span',stateLabel(c,config),'mp-launch-status'));
 body.append(meta,make(root,popup?'h2':'h3',text(c.title,100)),make(root,'p',text(c.summary,300)));
 if(c.subjects||c.className)body.append(make(root,'div',[text(c.className,60),text(c.subjects,180)].filter(Boolean).join(' · '),'mp-launch-subjects'));
 if(c.fee)body.append(make(root,'strong',text(c.fee,80),'mp-launch-fee'));
 const actions=make(root,'div','','mp-launch-actions'),reg=registerControl(root,c,config);
 if(reg)actions.append(reg);
 actions.append(link(root,'View details',launchDetailHref(c.id),'mp-launch-secondary'));
 body.append(actions);article.append(body);return article;
}
export function mountPublicLaunches(root=document){
 const $=id=>root.getElementById(id),bar=$('mp-launch-bar'),featured=$('mp-launch-featured'),dialog=$('mp-launch-dialog');
 if(!bar||!featured||!dialog)return {update(){},setSignedIn(){},blocksLegacyPopup(){return false;},ready:()=>Promise.resolve()};
 const alertText=$('mp-launch-alert-text'),alertLink=$('mp-launch-alert-link'),alertNext=$('mp-launch-alert-next'),noticeButton=$('mp-launch-notice-toggle'),noticeCount=$('mp-launch-notice-count'),noticePanel=$('mp-launch-notices'),grid=$('mp-launch-grid'),slide=$('mp-launch-slide'),dots=$('mp-launch-dots'),indicator=$('mp-launch-slide-count'),prev=$('mp-launch-prev'),next=$('mp-launch-next');
 let config=null,campaigns=[],popupItems=[],index=0,alertIndex=0,signedIn=true,authReady=false,seen=safeRead(storage('sessionStorage'),SEEN_KEY)==='1',timer=0,closeFocus=null,signature='',resolveReady;
 let readKeys=new Set();
 try{readKeys=new Set(JSON.parse(safeRead(storage('localStorage'),READ_KEY)||'[]'));}catch{}
 const firstConfig=new Promise(resolve=>{resolveReady=resolve;});
 const isPublic=()=>authReady&&!signedIn&&!root.body.classList.contains('student-logged-in');
 function ready(){return Promise.race([firstConfig,new Promise(resolve=>setTimeout(resolve,4000))]);}
 function hideLegacy(){const old=$('seats-popup');if(old?.classList.contains('show')){old.classList.remove('show');old.setAttribute('aria-hidden','true');}}
 function closePopup(restore=true){
  if(timer){clearTimeout(timer);timer=0;}
  if(dialog.open&&typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open');
  dialog.hidden=true;
  if(restore&&closeFocus?.isConnected&&isPublic())closeFocus.focus();closeFocus=null;
 }
 function drawAlert(){
  const items=campaigns.filter(c=>c.alert===true);
  const c=items[alertIndex%Math.max(1,items.length)];
  $('mp-launch-alert').hidden=!c;
  alertText.textContent=c?text(c.title,100):'';
  alertLink.href=c?launchDetailHref(c.id):'#';
  alertNext.hidden=items.length<2;
 }
 function drawNotices(){
  const items=campaigns.filter(c=>c.notification===true);
  noticeButton.hidden=!items.length;
  const unread=items.filter(c=>!readKeys.has(notificationKey(c))).length;
  noticeCount.hidden=!unread;noticeCount.textContent=String(unread);
  noticePanel.replaceChildren();
  const top=make(root,'div','','mp-launch-notice-head');top.append(make(root,'h2','Notifications'),control(root,'Close',()=>toggleNotices(false),'mp-launch-secondary'));
  noticePanel.append(top);
  for(const c of items){const a=link(root,'',launchDetailHref(c.id),'mp-launch-notice-item');a.append(make(root,'strong',text(c.title,100)),make(root,'span',text(c.summary,180)));noticePanel.append(a);}
  if(!items.length)toggleNotices(false);
 }
 function toggleNotices(open){
  noticePanel.hidden=!open;noticeButton.setAttribute('aria-expanded',String(open));
  if(open){for(const c of campaigns.filter(c=>c.notification===true))readKeys.add(notificationKey(c));safeStore(storage('localStorage'),READ_KEY,JSON.stringify([...readKeys].slice(-64)));drawNotices();}
 }
 function drawSlide(){
  const c=popupItems[index];if(!c){closePopup(false);return;}
  slide.replaceChildren(campaignCard(root,c,config,{popup:true}));
  indicator.textContent=(index+1)+' / '+popupItems.length;prev.disabled=index===0;next.disabled=index>=popupItems.length-1;
  dots.replaceChildren(...popupItems.map((item,i)=>{const b=control(root,'',()=>{index=i;drawSlide();},'mp-launch-dot');b.setAttribute('aria-label','Show launch '+(i+1)+': '+text(item.title,100));b.setAttribute('aria-current',String(i===index));return b;}));
  $('mp-launch-carousel-nav').hidden=popupItems.length<=1;
 }
 function schedulePopup(){
  if(timer||seen||!isPublic()||!popupItems.length||dialog.open||!dialog.hidden)return;
  timer=setTimeout(()=>{
   timer=0;
   if(!isPublic()||seen||!popupItems.length||root.hidden)return;
   if(root.querySelector('.popup-overlay.show:not(#seats-popup)'))return;
   hideLegacy();index=0;drawSlide();closeFocus=root.activeElement;
   dialog.hidden=false;
   if(typeof dialog.showModal==='function'){try{dialog.showModal();}catch{dialog.hidden=true;return;}}
   else dialog.setAttribute('open','');
   seen=true;safeStore(storage('sessionStorage'),SEEN_KEY,'1');$('mp-launch-close').focus();
  },1200);
 }
 function sync(){
  if(!config||!isPublic()){bar.hidden=true;featured.hidden=true;toggleNotices(false);closePopup(false);return;}
  const featuredItems=campaigns.filter(c=>c.featured===true);
  const signals=campaigns.some(c=>c.alert===true||c.notification===true);
  bar.hidden=!signals;featured.hidden=!featuredItems.length;drawAlert();drawNotices();
  grid.replaceChildren(...featuredItems.map(c=>campaignCard(root,c,config)));
  if(!popupItems.length)closePopup(false);else if(!dialog.hidden)drawSlide();
  if(centralBlocksLegacy(campaigns,$('seats-popup')?.dataset.batchId))hideLegacy();
  schedulePopup();
 }
 function update(nextConfig){
  config=nextConfig;resolveReady?.();resolveReady=null;
  const active=visibleLaunches(config),nextSignature=JSON.stringify(active.map(c=>[c,registrationState(c,config)]));
  const activeId=popupItems[index]?.id;campaigns=active;
  popupItems=campaigns.filter(c=>c.popup===true);index=Math.max(0,popupItems.findIndex(c=>c.id===activeId));
  if(signature!==nextSignature){signature=nextSignature;sync();}else schedulePopup();
 }
 noticeButton.addEventListener('click',()=>toggleNotices(noticePanel.hidden));
 alertNext.addEventListener('click',()=>{alertIndex++;drawAlert();});
 prev.addEventListener('click',()=>{if(index>0){index--;drawSlide();}});
 next.addEventListener('click',()=>{if(index+1<popupItems.length){index++;drawSlide();}});
 $('mp-launch-close').addEventListener('click',()=>closePopup());
 $('mp-launch-continue').addEventListener('click',()=>closePopup());
 dialog.addEventListener('cancel',event=>{event.preventDefault();closePopup();});
 dialog.addEventListener('click',event=>{if(event.target===dialog)closePopup();});
 root.addEventListener('visibilitychange',()=>{if(!root.hidden&&config)update(config);});
 // Local schedule boundaries still advance if the settings stream goes offline.
 setInterval(()=>{if(config&&!root.hidden&&isPublic())update(config);},15000);
 new MutationObserver(()=>sync()).observe(root.body,{attributes:true,attributeFilter:['class']});
 const login=$('login-modal');if(login)new MutationObserver(()=>{if(!login.classList.contains('show'))schedulePopup();}).observe(login,{attributes:true,attributeFilter:['class']});
 return {update,setSignedIn(value){signedIn=Boolean(value);authReady=true;sync();},ready,blocksLegacyPopup(batchId){return centralBlocksLegacy(campaigns,batchId);}};
}
export function renderLaunchDetail(root,c,config){
 const main=root.getElementById('mp-launch-detail');
 main.replaceChildren();
 if(!c){main.append(make(root,'h1','Launch not available'),make(root,'p','This service is not currently published. Explore the latest services on the homepage.'),link(root,'Back to homepage','index.html','mp-launch-primary'));return;}
 const hero=make(root,'article','','mp-launch-detail-hero');
 hero.append(media(root,c));const body=make(root,'div','','mp-launch-card-body');
 body.append(make(root,'div',text(c.category,65),'mp-launch-status'),make(root,'h1',text(c.title,100)),make(root,'p',text(c.summary,300)));
 if(c.className||c.subjects)body.append(make(root,'p',[text(c.className,60),text(c.subjects,180)].filter(Boolean).join(' · '),'mp-launch-subjects'));
 if(c.fee)body.append(make(root,'strong',text(c.fee,80),'mp-launch-fee'));
 const cta=registerControl(root,c,config);if(cta)body.append(cta);
 hero.append(body);main.append(hero);
 if(c.details){const details=make(root,'section','','mp-launch-detail-copy');details.append(make(root,'h2','About this service'),make(root,'p',text(c.details,2500)));main.append(details);}
 const video=https(c.videoUrl);if(video){const section=make(root,'section','','mp-launch-detail-copy');section.append(make(root,'h2','Service video'));const a=link(root,'Watch video',video,'mp-launch-secondary');a.target='_blank';a.rel='noopener noreferrer';section.append(a);main.append(section);}
}
