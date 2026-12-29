import assert from 'node:assert/strict';
import {customFormId,validateCustomForms,readCustomForms,collectCustomAnswers,customFormSignature} from '../js/form-builder.mjs';
import {settings,available,destination,normalizeOrder,movableAreas} from '../js/website.mjs';
import {mountForms} from '../js/site-forms.mjs';
const id='custom-12345678-1234-1234-1234-123456789abc',qid='q-12345678-1234-1234-1234-123456789abc';
const form={id,title:'Scholarship registration',description:'Register here',closed:'Closed',buttonLabel:'Apply',enabled:true,homepage:true,start:'2026-12-01T09:00',end:'2027-01-01T18:00',fields:[{id:qid,label:'Preferred subject',type:'choice',required:true,options:'Mathematics\nScience'}]};
assert.equal(customFormId(id),true);
assert.equal(validateCustomForms([form]),true);
assert.throws(()=>validateCustomForms([form,form]));
assert.throws(()=>validateCustomForms([{...form,fields:[{...form.fields[0],options:'Only one'}]}]));
assert.throws(()=>validateCustomForms([{...form,start:'2027-01-01T18:01'}]));
assert.deepEqual(readCustomForms([{...form,title:''}]),[]);
const config=settings({customForms:[form]});
assert.equal(available(config,id,Date.parse('2026-12-01T08:59:00+05:30')),false);
assert.equal(available(config,id,Date.parse('2026-12-01T09:00:00+05:30')),true);
assert.equal(available(config,id,Date.parse('2027-01-01T18:00:00+05:30')),false);
assert.equal(available(settings(), 'admission'),true);
assert.equal(available(settings(), 'query'),false);
assert.equal(available(settings(), '__proto__'),false);
assert.equal(destination(config,id),'admission.html?form='+id);
assert.equal(collectCustomAnswers(form,()=> 'Mathematics'),'Preferred subject: Mathematics');
assert.throws(()=>collectCustomAnswers(form,()=> ''));
assert.throws(()=>collectCustomAnswers(form,()=> 'Invalid'));
assert.notEqual(customFormSignature(form),customFormSignature({...form,fields:[{...form.fields[0],required:false}]}));
assert.equal(normalizeOrder(['notes','notes','bad'])[0],'notes');
assert.equal(normalizeOrder(['notes','notes','bad']).length,movableAreas.length);

// Simulated public form/Firebase: no production reads or writes.
class Node {
  constructor(doc){this.ownerDocument=doc;this.children=[];this.hidden=false;this.style={};this.textContent='';this.disabled=false;this.button={disabled:false};}
  append(...n){this.children.push(...n);}
  replaceChildren(...n){this.children=n;}
  querySelector(){return this.button;}
}
function harness(requested,initial,server){
  const nodes=new Map(),doc={createElement:()=>new Node(doc),getElementById(id){if(!nodes.has(id))nodes.set(id,new Node(doc));return nodes.get(id);},querySelector(selector){if(selector.includes('service-choices'))return null;return doc.getElementById(selector);},hidden:false};
  globalThis.document=doc;globalThis.location={search:'?form='+encodeURIComponent(requested)};globalThis.window={scrollTo(){}};
  globalThis.FormData=class{get(key){return {studentName:'Dummy Student',parentName:'Dummy Parent',phone:'1234567890',grade:'10',[qid]:'Mathematics'}[key]||'';}};
  const originalTimeout=globalThis.setTimeout,originalInterval=globalThis.setInterval;
  globalThis.setTimeout=()=>0;globalThis.setInterval=()=>0;
  let writes=[];
  const snap=x=>({metadata:{fromCache:false},exists:()=>true,data:()=>x});
  mountForms({db:{},doc:()=>({}),onSnapshot:(_a,_b,cb)=>cb(snap(initial)),getDocFromServer:async()=>snap(server),addDoc:async(_r,data)=>{writes.push(data);return{id:'dummy-test-id'};},collection:()=>({}),serverTimestamp:()=>0,syncMode:()=>{}});
  globalThis.setTimeout=originalTimeout;globalThis.setInterval=originalInterval;
  return{doc,writes,submit:()=>doc.getElementById('custom-form').onsubmit({preventDefault(){}})};
}
const alwaysOpen={...form,start:'',end:''};
let h=harness(id,{customForms:[alwaysOpen]},{customForms:[alwaysOpen]});
assert.equal(h.doc.getElementById('custom-form').hidden,false);
await h.submit();assert.equal(h.writes.length,1);
assert.equal(h.writes[0].serviceId,id);assert.equal(h.writes[0].formType,'query');assert.match(h.writes[0].concern,/Mathematics/);
await h.submit();assert.equal(h.writes.length,1);
h=harness(id,{customForms:[alwaysOpen]},{customForms:[{...alwaysOpen,enabled:false}]});
await h.submit();assert.equal(h.writes.length,0);
h=harness(id,{customForms:[alwaysOpen]},{customForms:[{...alwaysOpen,fields:[{...alwaysOpen.fields[0],label:'Changed'}]}]});
await h.submit();assert.equal(h.writes.length,0);
h=harness('unknown-form',{customForms:[alwaysOpen]},{customForms:[alwaysOpen]});
assert.equal(h.doc.getElementById('application-card').hidden,true);
assert.equal(h.doc.getElementById('quick-form').hidden,true);
assert.equal(h.doc.getElementById('custom-form').hidden,true);
console.log('Custom schema, IST scheduling, homepage ordering, mocked submission, closure race, schema change and invalid URL tests passed.');
