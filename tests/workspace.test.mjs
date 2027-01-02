import test from 'node:test';
import assert from 'node:assert/strict';
import {countdown,attemptSummary} from '../js/exams/workspace.mjs';

test('lobby countdown rounds up, covers multi-day schedules and never goes negative',()=>{
  assert.equal(countdown(3600001),'01:00:01');
  assert.equal(countdown(90000000),'25:00:00');
  assert.equal(countdown(-100),'00:00:00');
});
test('summary respects visible order, manual marks and overlapping flags',()=>{
  const questions=[{id:'d'},{id:'c',evaluation:'manual'},{id:'b'},{id:'a'}];
  const answers={a:{selectedOptionId:'a,c'},b:{textAnswer:'  '},d:{textAnswer:'0'}};
  assert.deepEqual(attemptSummary({questions,answers},new Set([0,2])),{
    answered:[0,3],blank:[2],manual:[1],marked:[0,2]
  });
});
test('only valid OMR rows enter submission counts and marked blanks stay blank',()=>{
  const answers={'pdf-1':{selectedOptionId:''},'pdf-2':{selectedOptionId:'C'},other:{textAnswer:'ignored'}};
  assert.deepEqual(attemptSummary({omr:{count:2},answers},new Set([0])),{
    answered:[1],blank:[0],manual:[],marked:[0]
  });
});
