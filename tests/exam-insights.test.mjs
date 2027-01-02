import test from 'node:test';
import assert from 'node:assert/strict';
import {roster,analyse,csv} from '../test-panel/assets/exam-insights.mjs';
import {readFileSync} from 'node:fs';

const stamp=n=>({toMillis:()=>n});
const paper={id:'p',recipientIds:['a','b','c'],maxScore:10,durationMinutes:10,endsAt:stamp(660000),
 reserveMs:60000,individual:{uid:{extraMs:60000}},offlineMarksByStudent:{b:6},
 source:{questions:[{id:'q'},{id:'skip',liveMode:'bonus'}]}};
const row={uid:'uid',studentId:'a',startedAt:stamp(0),ready:true,score:8,review:[{questionId:'q',isAttempted:true,isCorrect:false}]};
test('monitor separates extra time, frozen clocks and submission from presence',()=>{
 assert.deepEqual(roster(paper,[row],610000),[['a','Running','0:50'],['b','Hard copy','—'],['c','Not started','—']]);
 const paused={...paper,breaks:[{from:10000,until:70000}],endsAt:stamp(720000)};
 assert.deepEqual(roster(paused,[row],30000)[0],['a','Paused','10:50']);
 assert.equal(roster(paper,[row],660000)[0][1],'Expired');
 assert.equal(roster(paper,[{...row,submittedAt:stamp(10000)}],660000)[0][1],'Submitted');
});
test('preview counts hard copies but excludes absences and bonus items from statistics',()=>{
 const data=analyse(paper,[row]);
 assert.deepEqual(data.questions,[['Q1',0,1,0,'0%']]);
 assert.equal(data.mean,7);
 assert.equal(data.top,8);
 assert.deepEqual(data.absent,['c']);
 assert.deepEqual(data.scores.map(s=>s.at(-1)),['1/3','2/3','3/3']);
 assert.equal(analyse({...paper,combinedRankPaperIds:['p','p2']},[row]).scores[0].at(-1),'—');
 assert.equal(analyse(paper,[{...row,ready:false}]).scores.length,0);
 assert.match(analyse(paper,[{...row,studentId:'b'}]).error,/hard-copy/);
 assert.equal(csv([['=1+2','a"b']]),'\uFEFF"\'=1+2","a""b"');
});
test('concurrent evaluation prevents publication of stale marks before any writes',async()=>{
 const src=readFileSync(new URL('../test-panel/assets/index-exam-republish-v3.js',import.meta.url),'utf8');
 const body=src.slice(src.indexOf('async function MPPublishResults'),src.indexOf('function MPCombinedResults'));
 const planner=await import('../test-panel/assets/result-planner.mjs');
 const meta={...paper,source:null,live:false};
 const calls=[];
 const api={...planner,a:()=>1,c:async()=>({exists:()=>true,data:()=>meta}),u:async()=>({docs:[]}),i:()=>0,h:()=>1,
   m:async(db,run)=>run({get:async()=>({data:()=>({...meta,evaluationRevision:2})}),set:()=>calls.push(1),update:()=>calls.push(1)})};
 const publish=Function(...Object.keys(api),body+';return MPPublishResults')(...Object.values(api));
 await assert.rejects(publish({},['p'],false,()=>{}),/changed during preparation/);
 assert.deepEqual(calls,[]);
});
