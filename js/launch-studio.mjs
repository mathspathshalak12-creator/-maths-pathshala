// Launch campaigns are separate pointers to the existing service/batch catalogue.
// No student, batch or admission documents are written by this model.
export const MAX_LAUNCHES=32;
export const LAUNCH_CATEGORIES=['New batch','Home tuition','Test series','Scholarship test','Crash course','Demo class','Study material','Other'];
export const LAUNCH_STATUSES=['draft','published','archived'];
export const newLaunch=id=>({id,sourceType:'standalone',sourceId:'',category:'New batch',status:'draft',title:'',summary:'',details:'',imageUrl:'',videoUrl:'',className:'',subjects:'',fee:'',priority:5,featured:true,popup:true,alert:false,notification:true,start:'',end:'',registrationStart:'',registrationEnd:'',countdownAt:'',waitlist:true,preRegistration:false,registration:'admission',buttonText:'Register now'});
export function launchDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return NaN;
 const ms=Date.parse(value+'+05:30');
 if(!Number.isFinite(ms)||new Date(ms+19800000).toISOString().slice(0,16)!==value)return NaN;
 return ms;
}
export const launchList=raw=>Array.isArray(raw)?raw.filter(x=>x&&typeof x==='object'&&typeof x.id==='string'):[];
// The siteSettings document is public-readable. Never include local drafts or
// archived campaigns in that document, even when other website edits are published.
export function publicLaunchSnapshot(config){return {...config,launches:launchList(config.launches).filter(c=>c.status==='published')};}
export const hasLocalLaunches=config=>launchList(config.launches).some(c=>c.status!=='published');
export function sortedLaunches(items){return [...items].sort((a,b)=>Number(b.priority||0)-Number(a.priority||0)||String(a.title||'').localeCompare(String(b.title||'')));}
export function launchWindow(item,now=Date.now()){
 if(item.status==='archived')return 'Archived';
 if(item.status!=='published')return 'Draft';
 if(item.end&&now>=launchDate(item.end))return 'Expired';
 if(item.start&&now<launchDate(item.start))return 'Scheduled';
 if(item.registrationEnd&&now>=launchDate(item.registrationEnd))return 'Registration closed';
 if(item.registrationStart&&now<launchDate(item.registrationStart))return 'Coming soon';
 return 'Live';
}
export function countdownParts(value,now=Date.now()){
 if(!value||!Number.isFinite(launchDate(value)))return null;
 const seconds=Math.max(0,Math.ceil((launchDate(value)-now)/1000));
 return [Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60];
}
export function batchSeatState(batch,stats){
 if(!batch)return {known:false};
 const capacity=Number(batch.capacity)>0?Number(batch.capacity):7;
 const match=Array.isArray(stats)?stats.find(x=>x?.id===batch.id):null;
 if(!match||typeof match.filled!=='number'||!Number.isInteger(match.filled)||match.filled<0)return {known:false,capacity};
 return {known:true,capacity,filled:match.filled,remaining:Math.max(0,capacity-match.filled),full:match.filled>=capacity};
}
export function registrationOptions(config){
 const out={admission:'Existing admission form',batch:'Linked batch registration',test:'Admission / scholarship test form',query:'Quick enquiry form',whatsapp:'WhatsApp enquiry',none:'No registration button'};
 for(const f of config.customForms||[])out[f.id]=f.title||'Custom form';
 return out;
}
export function registrationHref(item,config){
 if(item.registration==='none')return '';
 if(item.registration==='batch')return item.sourceType==='batch'&&item.sourceId?'admission.html?service=offline&batch='+encodeURIComponent(item.sourceId):'';
 if(item.registration==='admission')return 'admission.html'+(item.sourceType==='service'&&item.sourceId?'?service='+encodeURIComponent(item.sourceId):'');
 if(item.registration==='whatsapp'){
  const phone=config.phone||'919506054813';return /^\d{10,15}$/.test(phone)?'https://wa.me/'+phone+'?text='+encodeURIComponent('I would like to enquire about '+item.title):'';
 }
 if(item.registration==='test'||item.registration==='query'||(config.customForms||[]).some(f=>f.id===item.registration))return 'admission.html?form='+encodeURIComponent(item.registration);
 return '';
}
function httpsUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}
export function validateLaunches(items,config,batches=[],{known=true,previous=[]}={}){
 if(!Array.isArray(items)||items.length>MAX_LAUNCHES)throw Error('Keep up to '+MAX_LAUNCHES+' launch campaigns in this workspace.');
 const ids=new Set();
 for(const c of items){
  const label=c.title||'Untitled launch';
  if(!c.id||ids.has(c.id))throw Error('Duplicate launch identifier.');ids.add(c.id);
  if(!LAUNCH_STATUSES.includes(c.status)||!LAUNCH_CATEGORIES.includes(c.category)||!['batch','service','standalone'].includes(c.sourceType))throw Error('Check launch settings: '+label);
  for(const [key,max] of Object.entries({title:100,summary:300,details:2500,className:60,subjects:180,fee:80,buttonText:45,imageUrl:900,videoUrl:900})){
   if(typeof c[key]!=='string'||c[key].length>max)throw Error('Check '+key+' length: '+label);
  }
  if(launchFees(c).error)throw Error(launchFees(c).error+' · '+label);
  if(!Number.isInteger(Number(c.priority))||Number(c.priority)<1||Number(c.priority)>10)throw Error('Priority must be 1–10: '+label);
  for(const key of ['start','end','registrationStart','registrationEnd','countdownAt'])if(c[key]&&!Number.isFinite(launchDate(c[key])))throw Error('Check IST dates: '+label);
  if(c.start&&c.end&&launchDate(c.end)<=launchDate(c.start))throw Error('Promotion expiry must be after its start: '+label);
  if(c.registrationStart&&c.registrationEnd&&launchDate(c.registrationEnd)<=launchDate(c.registrationStart))throw Error('Registration closing must be after opening: '+label);
  for(const key of ['imageUrl','videoUrl'])if(c[key]&&!httpsUrl(c[key]))throw Error('Use a valid HTTPS image/video link: '+label);
  if(c.status!=='published')continue;
  if(!c.title.trim()||!c.summary.trim()||(c.registration!=='none'&&!c.buttonText.trim()))throw Error('Enter title, summary and button text before publishing: '+label);
  if(!Object.hasOwn(registrationOptions(config),c.registration)||c.registration!=='none'&&!registrationHref(c,config))throw Error('Choose a valid registration destination: '+label);
  if(c.sourceType==='service'&&!(config.items||[]).some(s=>s.id===c.sourceId))throw Error('Linked service is missing: '+label);
  if(c.sourceType==='batch'&&!batches.some(b=>b.id===c.sourceId)){
   const unchanged=previous.some(p=>p.id===c.id&&JSON.stringify(p)===JSON.stringify(c));
   if(!unchanged)throw Error((known?'Choose an existing batch: ':'Refresh batch sources before publishing: ')+label);
  }
  if(c.registration==='batch'&&c.sourceType!=='batch')throw Error('Batch registration requires a linked batch: '+label);
 }
}

export function launchFees(c,batch=null){
 const present=x=>x!==undefined&&x!==null&&x!=='';
 const money=n=>'₹'+n.toLocaleString('en-IN');
 const valid=n=>/^\d{1,9}$/.test(String(n));
 const custom=present(c.actualFee)||present(c.offerFee);
 if(!custom&&String(c.fee||'').trim())return {title:'Fee details',price:String(c.fee).slice(0,80)};
 const base=custom?c.actualFee:batch?.baseFee;
 if(!custom&&!(Number(base)>0))return {};
 if(!valid(base))return {error:'Enter the actual fee in whole rupees.'};
 const actual=Number(base),pct=Number(batch?.offerPercent);
 const offer=custom?c.offerFee:pct>0&&pct<=100?Math.round(actual*(1-pct/100)):undefined;
 if(present(offer)&&(!valid(offer)||Number(offer)>actual))return {error:'Offer price must be between ₹0 and the actual fee.'};
 if(!present(offer)||Number(offer)===actual)return {title:'Actual fee',price:money(actual)};
 const saving=actual-Number(offer);
 const percent=Number((custom?saving*100/actual:pct).toFixed(2));
 return {title:'Offer price',price:money(Number(offer)),original:money(actual),saving:money(saving)+(percent>0?' ('+percent+'% off)':'')};
}
export function feeBox(root,fees){
 const box=root.createElement('div');box.className='mp-fee-box';
 function row(tag,value){const el=root.createElement(tag);el.textContent=value;box.append(el);}
 if(fees.error)row('span',fees.error);
 else if(fees.price){
  if(fees.original)row('span','Actual fee '+fees.original);
  row('strong',fees.title+' '+fees.price);
  if(fees.saving)row('small','You save '+fees.saving);
 }
 return box;
}
