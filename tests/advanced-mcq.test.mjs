import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as choices from '../js/exams/choices.mjs';
import {parseBulk,makeTools,assertionOptions} from '../test-panel/assets/advanced-mcq.mjs';
import {paperChecks} from '../test-panel/assets/admin-extras.mjs';

const bundle=readFileSync(new URL('../test-panel/assets/index-exam-republish-v3.js',import.meta.url),'utf8');
const part=(a,b)=>bundle.slice(bundle.indexOf('function '+a+'('),bundle.indexOf('function '+b+'('));
// Exercise the published bundle's actual evaluator without initializing the Firebase app.
const {grade,sheet}=Function('MPChoice',part('Bj','Wj')+part('Xj','Qj')+part('MPResponseSheet','MPAnswerKeyEditor')+
  'return {grade:Xj,sheet:MPResponseSheet}')(choices);
const data='Prime numbers\t2\t4\t5\t9\tC,A\t4\t1\t60\n6 × 7\t\t\t\t\t42\t2\t0\t30';
let id=0;
const [multi,num]=parseBulk(data,'C',()=>++id);
const paper={questions:[multi,num],className:'10',subject:'Maths',title:'Practice',passPercentage:40};
const mark=(selection,answer)=>grade(paper,{answers:{'q-1':{selectedOptionId:selection},'q-2':{textAnswer:answer}}},'student');

test('spreadsheet import, all-or-nothing keys and decimal scoring in the official grading path',()=>{
  assert.deepEqual(paperChecks(paper).issues,[]);
  assert.equal(mark('c,a','+042.00').totalScore,6);
  assert.equal(mark('a','42').totalScore,1);
  assert.equal(mark('','42').totalScore,2);
  assert.equal(mark('a,b,c','42').answers[0].marksAwarded,-1);
  assert.equal(mark('a,c','4.2e1').totalScore,4);
  const [row]=sheet(mark('c,a','42').answers,paper.questions);
  assert.equal(row.multiple,true);
  assert.equal(row.selectedOptionText,'2 + 5');
  assert.equal(row.correctOptionId,'a,c');
  const changed={...multi,correctOptionId:'a,b'};
  assert.equal(grade({...paper,questions:[changed]},{answers:{'q-1':{selectedOptionId:'a,b'}}},'student').totalScore,4);
});
test('import rejects incomplete choices, duplicate keys and invalid numbers with row labels',()=>{
  for(const row of ['x\t1\t2\t\t\tC','x\t1\t2\t\t\tB,B','x\t\t\t\t\tInfinity','x\t1\t2\t\t\tA\t2\t-1'])
    assert.throws(()=>parseBulk(data+'\n'+row,'A'),/Row 3/);
  assert.equal(choices.decimal('−.500'),'-0.5');
  assert.equal(choices.decimal('-0.00'),'0');
  assert.notEqual(choices.decimal('9007199254740993'),choices.decimal('9007199254740992'));
});
test('multiple selection preserves source order, single correct remains exclusive',()=>{
  assert.equal(choices.toggleChoice(multi,'c','a'),'a,c');
  assert.equal(choices.toggleChoice(multi,'a,c','a'),'c');
  assert.equal(choices.toggleChoice({...multi,multiple:false},'a','c'),'c');
  assert.equal(choices.canonical({...multi,multiple:false},'a,c'),'');
  assert.equal(choices.validKey({...multi,correctOptionId:'c'}),false);
});
test('student copies contain images and timing but exclude private grading fields',()=>{
  const image='data:image/png;base64,QUJD';
  const q={...multi,options:[{id:'a',text:'',image,correct:true},multi.options[2]],format:'case',context:'A study',explanation:'private'};
  const out=choices.publicQuestion(q);
  assert.equal(out.options[0].image,image);
  assert.equal(out.seconds,60);
  assert.doesNotMatch(JSON.stringify(out),/correct|private|explanation|acceptedAnswers/);
  assert.equal(paperChecks({...paper,questions:[q]}).images,1);
  assert.equal(paperChecks({...paper,questions:[q]}).issues.length,0);
  assert.match(choices.fullPrompt(q),/A study/);
  assert.equal(assertionOptions.length,4);
  assert.ok(paperChecks({...paper,questions:[{...q,context:''}]}).issues.length);
});
test('repeatable shuffle respects sections, manual slots and cases',()=>{
  const rows=Array.from({length:20},(_,i)=>({id:i,section:i<10?'A':'B',shuffle:true}));
  rows[1].format='case';rows[12].evaluation='manual';
  const first=choices.orderedQuestions(rows,'user1');
  assert.deepEqual(first,choices.orderedQuestions(rows,'user1'));
  assert.notDeepEqual(first,choices.orderedQuestions(rows,'user2'));
  assert.equal(first[1],rows[1]);assert.equal(first[12],rows[12]);
  assert.deepEqual(rows.map(q=>q.section),first.map(q=>q.section));
  assert.equal(new Set(first).size,rows.length);
});
test('editor switches to assertion template and keeps the teacher in control of the key',()=>{
  const React={createElement:(tag,props,...children)=>({tag,props,children})};
  const {Settings}=makeTools(React);
  let patch;
  const tree=Settings({q:{type:'mcq'},change:value=>patch=value});
  tree.children[0].children[0].children[1].props.onChange({target:{value:'assertion'}});
  assert.equal(patch.options.length,4);assert.equal(patch.correctOptionId,'');
});
test('quick-add replaces only an untouched starter row and preserves edited questions',t=>{
  const React={createElement:(tag,props,...children)=>({tag,props,children}),useState:value=>[value,()=>{}]};
  const {Toolbar}=makeTools(React);
  globalThis.requestAnimationFrame=()=>{};
  t.after(()=>delete globalThis.requestAnimationFrame);
  const starter={type:'mcq',options:[...'abcd'].map(id=>({id,text:''})),marks:1,correctOptionId:'a'};
  let rows=[starter];
  const click=label=>Toolbar({rows,set:value=>rows=value}).children[2].children.find(c=>c.children[0]===label).props.onClick();
  click('+ MSQ');
  assert.equal(rows.length,1);
  assert.equal(rows[0].multiple,true);
  rows[0].prompt='Keep me';
  click('+ Numerical');
  assert.equal(rows[0].prompt,'Keep me');
  assert.equal(rows[1].numeric,true);
});
