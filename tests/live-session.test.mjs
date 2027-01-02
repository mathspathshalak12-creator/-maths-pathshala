import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';

class Storage extends Map {
  get length(){return this.size}
  key(i){return [...this.keys()][i]}
  setItem(k,v){this.set(k,v)}
  getItem(k){return this.get(k)??null}
  removeItem(k){this.delete(k)}
}
const nodes=[];
class Element extends EventTarget {
  constructor(tag){super();this.tag=tag;nodes.push(this)}
  style={};classList={toggle(){},add(){}};
  append(){} replaceChildren(){} setAttribute(){} removeAttribute(){} querySelector(){return null}
}
const firestore=`
export const initializeApp=()=>({}),getAuth=()=>({currentUser:{email:'demo@example.org',uid:'demo'}}),
onAuthStateChanged=(a,f)=>f(a.currentUser),getFirestore=()=>({}),
doc=(...p)=>p.join('/'),collection=doc,getDocs=()=>{},serverTimestamp=()=>stamp(Date.now()),
updateDoc=()=>{},writeBatch=()=>{};
const stamp=n=>({toMillis:()=>n}),start=Number(sessionStorage.start ||= Date.now()-5000);
let exam={live:true,kind:'mcq',title:'Practice',durationMinutes:30,startsAt:stamp(start-10000),endsAt:stamp(start+3600000)};
const attempt={startedAt:stamp(start),key:'demo'};
const questions=[1,2].map(id=>({id:'q'+id,prompt:'Question '+id,marks:1,type:'mcq',options:[{id:'a',text:'First'},{id:'b',text:'Second'}]}));
questions.push({...questions[0],id:'q3',multiple:true,seconds:1});
const snap=data=>({exists:()=>true,id:'demo',data:()=>data,metadata:{fromCache:false}});
export const getDocFromServer=async path=>snap(path.includes('/attempts/')?attempt:path.endsWith('questions')?{questions}:exam);
export function onSnapshot(path,opts,cb){
  window.resizeExam=(minutes,cached=false)=>{const next={...exam,durationMinutes:minutes};
    if(!cached)exam=next;
    cb({...snap(next),metadata:{fromCache:cached}});
  };
  queueMicrotask(()=>cb(snap(exam)));
  return ()=>{};
}
export const runTransaction=async(db,f)=>f({get:getDocFromServer,update:(ref,data)=>{
  window.writes=(window.writes||0)+1;Object.assign(attempt,data);window.result=data;
}});
`;
test('student keeps answers and position through timer edits, refresh and offline expiry',async t=>{
  const root=new Element('main');
  globalThis.window=Object.assign(new EventTarget(),{localStorage:new Storage(),sessionStorage:new Storage()});
  globalThis.sessionStorage=window.sessionStorage;
  globalThis.document=Object.assign(new EventTarget(),{
    getElementById:()=>root,createElement:tag=>new Element(tag),createTextNode:s=>s
  });
  Object.defineProperty(navigator,'onLine',{value:true,writable:true});
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{headers:{date:new Date().toUTCString()}}));
  const hooks=registerHooks({resolve(specifier,context,next){
    if(specifier.startsWith('https://www.gstatic.com/'))return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(firestore)};
    return next(specifier,context);
  }});
  t.after(()=>hooks.deregister());
  const {mountSparkTests}=await import('../js/exams/spark-student.mjs');
  const portal=mountSparkTests({db:{},auth:{currentUser:{uid:'demo',email:'demo@example.org'}},examId:'demo'});
  t.after(()=>portal.reset());
  const radios=()=>nodes.filter(n=>n.type==='radio');
  const timer=()=>nodes.find(n=>n.className==='spark-timer').textContent;
  await portal.refresh();await delay(20);
  radios()[0].dispatchEvent(new Event('change'));
  nodes.find(n=>n.textContent==='Save & Next').dispatchEvent(new Event('click'));
  radios()[3].dispatchEvent(new Event('change'));
  window.resizeExam(40);
  assert.match(timer(),/^39:/);
  window.resizeExam(25);
  window.resizeExam(10,true);
  assert.match(timer(),/^24:/);
  portal.reset();nodes.length=0;
  await portal.refresh();await delay(20);
  assert.ok(radios()[0].checked && radios()[3].checked);
  assert.ok(nodes.some(n=>n.textContent==='Question 2 of 3'));
  nodes.find(n=>n.textContent==='Save & Next').dispatchEvent(new Event('click'));
  const checks=()=>nodes.filter(n=>n.type==='checkbox');
  checks()[1].dispatchEvent(new Event('change'));
  checks()[0].dispatchEvent(new Event('change'));
  await delay(1300);
  assert.ok(nodes.some(n=>n.textContent==='Time up · Answer locked'));
  portal.reset();nodes.length=0;
  await portal.refresh();await delay(30);
  assert.ok(checks().every(n=>n.checked));
  assert.equal(nodes.filter(n=>n.className==='cloud-exam-question')[2].disabled,true);
  checks()[0].dispatchEvent(new Event('change'));
  navigator.onLine=false;
  window.dispatchEvent(new Event('offline'));
  window.resizeExam(0.01);
  assert.equal(window.writes,undefined);
  navigator.onLine=true;
  window.dispatchEvent(new Event('online'));
  await delay(500);
  assert.equal(window.writes,1);
  assert.equal(window.result.answers.q2.selectedOptionId,'b');
  assert.equal(window.result.answers.q3.selectedOptionId,'a,b');
});
