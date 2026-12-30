import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reviewBreakdown,appendReviewBreakdown} from '../js/exams/exam-visuals.mjs';
const rows=[{isAttempted:true,isCorrect:true},{isAttempted:true,isCorrect:false},{isAttempted:false},{manuallyOverridden:true,isAttempted:false,isCorrect:false},{isAttempted:true},null];
test('published breakdown is mutually exclusive, respects manual overrides and missing classification',()=>{
 assert.deepEqual(reviewBreakdown(rows,true),{correct:1,incorrect:1,unanswered:1,manual:1,other:2,total:6});
 assert.equal(reviewBreakdown([],true),null);
});
test('unreleased answer sheets never reveal counts or even access row data',()=>{
 const locked=new Proxy(rows,{get(){throw Error('Locked rows must not be accessed');}});
 assert.equal(reviewBreakdown(locked,false),null);
 assert.equal(reviewBreakdown(rows,false),null);
 assert.doesNotThrow(()=>appendReviewBreakdown(null,locked,false));
});
class Node{constructor(tag){this.tag=tag;this.children=[];}append(...nodes){this.children.push(...nodes);}setAttribute(k,v){this[k]=v;}}
test('summary renders accessible text and numerical counts, not question keys',()=>{
 const card=new Node('section');card.ownerDocument={createElement:tag=>new Node(tag)};
 appendReviewBreakdown(card,[{isAttempted:true,isCorrect:true,correctAnswerDisplay:'PRIVATE KEY'}],true);
 const out=JSON.stringify(card);
 assert.match(out,/Published question breakdown/);assert.match(out,/Correct/);
 assert.doesNotMatch(out,/PRIVATE KEY/);assert.equal(card.children[0].children[1].children.length,4);
});
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('existing result release condition and live question handlers remain in control',()=>{
 const s=read('js/exams/spark-student.mjs');
 assert.match(s,/const canShowKey = \(!test\.live \|\| Date\.now\(\)>=ends\(test\)\) && typeof attempt\.score==='number'/);
 assert.match(s,/if\(placement==='centre'\)appendReviewBreakdown\(card,review,canShowKey\)/);
 assert.match(s,/answerMeter\.value=count/);
 assert.match(s,/run\.draft\.set\(field, value/);
 assert.match(s,/timer=setInterval\(tick,250\);tick\(\)/);
 assert.match(s,/if \(confirm\('Submit your answers\?'\)\) void send\(\)/);
 const css=read('css/exam-v3.css');
 assert.match(css,/body\.mp-exam-attempt \.spark-timer/);assert.match(css,/body\.mp-exam-attempt \.mp-exam-answer-meter/);
 assert.doesNotMatch(css,/\[hidden\]\s*\{[^}]*display\s*:\s*(?:block|grid|flex)/);
 for(const p of ['index.html','attempt/index.html','test-panel/index.html'])assert.match(read(p),/css\/exam-v3\.css\?v=1/);
 assert.match(read('index.html'),/spark-student\.mjs\?v=phase5-visual-1/);
 assert.match(read('attempt/index.html'),/spark-student\.mjs\?v=phase5-visual-1/);
});
