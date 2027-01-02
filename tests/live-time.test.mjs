import test from 'node:test';
import assert from 'node:assert/strict';
import {createExamClock,deadlineFor} from '../js/exams/live-time.mjs';
import {adjustSchedule} from '../test-panel/assets/extend-exam.mjs';

const Timestamp={fromMillis:value=>({toMillis:()=>value})};
const exam={startsAt:Timestamp.fromMillis(0),endsAt:Timestamp.fromMillis(3600000),durationMinutes:45};
test('both time directions account for individual starts and the common end',()=>{
  for (const delta of [-10,10]) {
    const change=adjustSchedule(exam,delta,60000,Timestamp);
    assert.equal(deadlineFor(60000,change),(46+delta)*60000);
    assert.equal(deadlineFor(1800000,change),(60+delta)*60000);
  }
  assert.equal(deadlineFor(0,{durationMinutes:12}),720000);
  assert.ok(Number.isNaN(deadlineFor(0,{durationMinutes:-1})));
});
test('reject unsafe reductions before any writes',()=>{
  for (const delta of [-45,-44,-43.5,0]) assert.throws(()=>adjustSchedule(exam,delta,120000,Timestamp));
  assert.throws(()=>adjustSchedule({...exam,startsAt:null},-1,1000,Timestamp));
});
test('shared clock resists device time changes and retains a good sample when offline',async t=>{
  let mono=0;
  const epoch=Date.UTC(2026,0,1);
  const time=createExamClock('https://example.org/test',()=>mono);
  const fetch=t.mock.method(globalThis,'fetch',async()=>{
    mono+=200;
    return new Response(null,{headers:{date:new Date(epoch).toUTCString(),age:'2'}});
  });
  await Promise.all([time.sync(),time.sync()]);
  assert.equal(fetch.mock.callCount(),1);
  t.mock.method(Date,'now',()=>0);
  mono+=5000;
  assert.equal(time.now(),epoch+7100);
  fetch.mock.mockImplementation(async()=>{throw Error('offline')});
  assert.equal(await time.sync(true),false);
  assert.equal(time.now(),epoch+7100);
});

test('admin confirmation gates one transaction across paper, assignments and keys',async t=>{
  const {createExtendExam}=await import('../test-panel/assets/extend-exam.mjs');
  const now=Date.now();
  const current={id:'test',live:true,recipientIds:['a','b'],durationMinutes:45,
    startsAt:Timestamp.fromMillis(now-60000),endsAt:Timestamp.fromMillis(now+3600000)};
  t.mock.method(globalThis,'fetch',async()=>new Response(null,{headers:{date:new Date(now).toUTCString()}}));
  const writes=[];
  const react={createElement:(tag,attrs,...children)=>({tag,attrs,children}),useState:x=>[x,()=>{}]};
  const Panel=createExtendExam(react,{
    Timestamp,doc:(...parts)=>parts.join('/'),collection:()=>null,
    getDocsFromServer:async()=>({docs:[{ref:'key'}]}),
    runTransaction:(db,fn)=>fn({get:async()=>({data:()=>current}),update:(path,data)=>writes.push([path,data.durationMinutes])})
  });
  let updated;
  const panel=Panel({db:'db',paper:current,onChanged:s=>updated=s});
  const reduce=panel.children.find(n=>n.children.includes('Reduce time')).attrs.onClick;
  globalThis.window={confirm:()=>false};
  t.after(()=>delete globalThis.window);
  await reduce();
  assert.equal(writes.length,0);
  window.confirm=()=>true;
  await reduce();
  assert.deepEqual(writes,[['db/sparkTests/test',35],['db/sparkCatalog/a/tests/test',35],['db/sparkCatalog/b/tests/test',35],['key',35]]);
  assert.equal(updated.endsAt.toMillis(),now+3000000);
});

test('reductions after resume count completed pauses without spending personal extra time',()=>{
  const minute=60000;
  const resumed={...exam,durationMinutes:30,endsAt:Timestamp.fromMillis(35*minute),
    breaks:[{from:10*minute,until:15*minute}]};
  const now=29*minute;
  const reduced={...resumed,...adjustSchedule(resumed,-2,now,Timestamp)};
  assert.equal(deadlineFor(0,reduced)-now,4*minute);
  assert.equal(deadlineFor(16*minute,reduced)-now,4*minute);
  assert.doesNotThrow(()=>adjustSchedule(resumed,-5,now,Timestamp));
  assert.throws(()=>adjustSchedule(resumed,-6,now,Timestamp),/one minute/);
  assert.throws(()=>adjustSchedule(resumed,-2,12*minute,Timestamp),/running test/);
  assert.throws(()=>adjustSchedule({...resumed,reserveMs:4*minute},-2,now,Timestamp),/one minute/);
});
