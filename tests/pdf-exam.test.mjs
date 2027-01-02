import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOmr,replacePaper} from '../test-panel/assets/pdf-admin.mjs';
import {readPaper} from '../js/exams/pdf-paper.mjs';
import {readFileSync} from 'node:fs';
import * as choices from '../js/exams/choices.mjs';

const bundle=readFileSync(new URL('../test-panel/assets/index-exam-republish-v3.js',import.meta.url),'utf8');
const part=(a,b)=>bundle.slice(bundle.indexOf('function '+a+'('),bundle.indexOf('function '+b+'('));
const grade=Function('MPChoice',part('Bj','Wj')+part('Xj','Qj')+'return Xj')(choices);
const form=(key,marks='4',penalty='1')=>new URLSearchParams({pdfMode:'omr',omrKey:key,omrMarks:marks,omrPenalty:penalty});

test('OMR reuses the actual evaluator and re-evaluates without changing responses',()=>{
  const {config,questions,total}=buildOmr(form('a, B\nC D'));
  assert.deepEqual(config,{count:4,marks:4,penalty:1});assert.equal(total,16);
  const input={answers:{'pdf-1':{selectedOptionId:'A'},'pdf-2':{selectedOptionId:'C'}}};
  const score=()=>grade({questions,className:'10'},input,'test');
  assert.equal(score().totalScore,3);
  assert.equal(score().attemptedCount,2);
  questions[1].correctOptionId='C';
  assert.equal(score().totalScore,8);
  assert.equal(input.answers['pdf-2'].selectedOptionId,'C');
});
test('written mode stays manual, invalid keys, sizes and penalties fail',()=>{
  assert.equal(buildOmr(new URLSearchParams()),null);
  for(const args of [[''],['AAE'],['A'.repeat(101)],['A','0'],['A','4','-2'],['A','0.123']])
    assert.throws(()=>buildOmr(form(...args)));
  assert.equal(buildOmr(form('A'.repeat(100))).config.count,100);
});
test('assemble legacy and corrected PDF chunks in order and reject mixed generations',async()=>{
  const read=async id=>({base64:btoa(id)});
  assert.equal(new TextDecoder().decode(await readPaper({pdfChunks:2},read)),'pdf-0pdf-1');
  await assert.rejects(readPaper({pdfChunks:2,pdfRevision:'new'},read),/changed/);
  await assert.rejects(readPaper({pdfChunks:10},read),/size/);
  await assert.rejects(readPaper({pdfChunks:2},async()=>undefined),/changed/);
});
test('one transaction replaces all chunks and informs every assigned student without touching attempts',async()=>{
  const ops=[];
  const paper={id:'test',kind:'pdf',live:true,recipientIds:['one','two'],startsAt:{toMillis:()=>10},endsAt:{toMillis:()=>100},pdfChunks:2};
  const args={db:'db',paper,chunks:['abc'],doc:(...parts)=>parts.join('/'),collection:()=>null,
    getDocsFromServer:async()=>({docs:[{ref:'key'}]}),now:()=>40,revision:'new',
    runTransaction:(_,fn)=>fn({get:async()=>({data:()=>paper}),set:(...a)=>ops.push(a),delete:(...a)=>ops.push(a),update:(...a)=>ops.push(a)})};
  await replacePaper(args);
  assert.deepEqual(ops.map(a=>a[0]),['db/sparkTests/test','key','db/sparkTests/test/paper/pdf-0','db/sparkTests/test/paper/pdf-1','db/sparkCatalog/one/tests/test','db/sparkCatalog/two/tests/test']);
  assert.deepEqual(ops.at(-1)[1],{pdfChunks:1,pdfRevision:'new'});
  ops.length=0;
  await assert.rejects(replacePaper({...args,paper:{...paper,pdfRevision:'old'}}),/Another update/);
  await assert.rejects(replacePaper({...args,now:()=>105}),/not running/);
  assert.equal(ops.length,0);
});
