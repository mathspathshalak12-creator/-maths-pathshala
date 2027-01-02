import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyControl,editQuestion} from '../test-panel/assets/live-actions.mjs';
import {controlledDeadline,questionNow,frozenAt} from '../js/exams/control-time.mjs';
import * as choices from '../js/exams/choices.mjs';

const stamp=n=>({toMillis:()=>n});
const q={id:'q1',type:'mcq',options:[{id:'a',text:'A'},{id:'b',text:'B'}],prompt:'Select',marks:4,negativeMarks:1,correctOptionId:'b',explanation:'private'};
function setup(){
  const paper={id:'t',live:true,startsAt:stamp(0),endsAt:stamp(600000),durationMinutes:10,recipientIds:['a','b'],
    source:{questions:[q,{...q,id:'q2'}],className:'10'},maxScore:8};
  const docs=new Map([['db/sparkTests/t',paper]]);
  const seat=id=>'db/sparkCatalog/'+id+'/tests/t',attempt=id=>'db/sparkTests/t/attempts/'+id;
  for(const id of ['a','b']){
    docs.set(seat(id),{live:true,durationMinutes:10,endsAt:paper.endsAt});
    docs.set(attempt(id),{startedAt:stamp(100),studentId:id,key:'x'});
  }
  let version=0;
  const run=(cmd,now=60000)=>applyControl({cmd,db:'db',paper:docs.get('db/sparkTests/t'),Timestamp:{fromMillis:stamp},doc:(...s)=>s.join('/'),now:()=>now,revision:'v'+(++version),
    runTransaction:(_,fn)=>fn({get:async ref=>({data:()=>docs.get(ref)}),set:(ref,value)=>docs.set(ref,value),update:(ref,value)=>docs.set(ref,{...docs.get(ref),...value})})});
  return {docs,seat,attempt,run,paper};
}
test('pause freezes question time, early resume and automatic resume give the exact interval',async()=>{
  const {run,docs,seat}=setup();
  await run({type:'pause',minutes:5});
  const schedule=docs.get(seat('a'));
  assert.equal(frozenAt(schedule,70000),60000);
  assert.equal(frozenAt(schedule,360000),null);
  assert.equal(questionNow(schedule,100,200000),60000);
  assert.equal(controlledDeadline(100,schedule),900000);
  await run({type:'resume'},80000);
  assert.equal(controlledDeadline(100,docs.get(seat('b'))),620000);
  assert.equal(questionNow(docs.get(seat('b')),100,90000),70000);
});
test('individual extension preserves other deadlines and archived reopen retains submitted work',async()=>{
  const {run,docs,seat,attempt}=setup();
  await run({type:'extra',minutes:3,uid:'a'});
  assert.equal(controlledDeadline(100,docs.get(seat('a'))),780000);
  assert.equal(controlledDeadline(100,docs.get(seat('b'))),600000);
  await run({type:'force',uid:'b'});
  assert.equal(docs.get(seat('b')).forceAt,60000);
  assert.equal(docs.get(seat('a')).forceAt,undefined);
  const original={...docs.get(attempt('b')),submittedAt:stamp(60000),writtenResponse:'answer',answers:{q1:{selectedOptionId:'b'}}};
  docs.set(attempt('b'),original);
  await run({type:'reopen',uid:'b',minutes:5},500000);
  assert.equal(docs.get('db/sparkTests/t/attemptHistory/v3'),original);
  assert.equal(docs.get(attempt('b')).submittedAt,undefined);
  assert.deepEqual(docs.get(attempt('b')).answers,original.answers);
  assert.equal(docs.get(seat('b')).forceAt,0);
  assert.equal(controlledDeadline(100,docs.get(seat('b'))),800000);
});
test('announcement, forced end and normal corrections fan out without private data',async()=>{
  const {run,docs,seat}=setup();
  await run({type:'notice',message:'Note'});
  await run({type:'question',id:'q1',prompt:'Edited',mode:'normal',options:{a:'X',b:'Y'}});
  const publicRows=docs.get('db/sparkTests/t/paper/questions').questions;
  assert.equal(publicRows[0].options[1].text,'Y');
  assert.doesNotMatch(JSON.stringify(publicRows),/private|correctOptionId/);
  await run({type:'forceAll'});
  for(const id of ['a','b']){
    const data=docs.get(seat(id));
    assert.equal(data.stopAll,true);
    assert.equal(data.correction.id,'q1');
    assert.equal(data.announcement.message,'Note');
    assert.equal(data.source,undefined);
  }
});
test('grade both scoring overrides before applying the zero floor',()=>{
  const {paper}=setup();
  const bundle=readFileSync(new URL('../test-panel/assets/index-exam-republish-v3.js',import.meta.url),'utf8');
  const part=(a,b)=>bundle.slice(bundle.indexOf('function '+a+'('),bundle.indexOf('function '+b+'('));
  const grade=Function('MPChoice',part('Bj','Wj')+part('Xj','Qj')+'return Xj')(choices);
  for(const mode of ['bonus','drop']){
    const change=editQuestion(paper,{mode,id:'q1',prompt:'Updated',options:{a:'A',b:'B'}});
    const result=grade(change.source,{answers:{q2:{selectedOptionId:'a'}}},'student');
    assert.equal(result.totalScore,mode==='bonus'?3:0);
    assert.equal(result.maxScore,mode==='bonus'?8:4);
    assert.equal(result.answers[0].liveMode,mode);
  }
});
