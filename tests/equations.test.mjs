import test from 'node:test';
import assert from 'node:assert/strict';
import {formula,inspect,editRange,insertMath} from '../js/exams/equations.mjs';
import {paperChecks} from '../test-panel/assets/admin-extras.mjs';
import {publicQuestion} from '../js/exams/choices.mjs';
const raw=String.raw;
test('Hindi and English text, currency, inline and display math retain boundaries',()=>{
  const text=raw`यदि \(x=2\), find \[x^2\] and $x+1$.`;
  const parts=inspect(text);
  assert.equal(parts.map(p=>p.text).join(''),text);
  assert.equal(parts.filter(p=>p.html).length,3);
  assert.deepEqual(parts.filter(p=>p.html).map(p=>p.display),[false,true,false]);
  assert.equal(inspect('Price $25')[0].text,'Price $25');
});
test('formula replacement preserves surrounding text, line style and caret',()=>{
  const text='Find \\[x+y\\] now';
  const r=editRange(text,8,8);
  assert.equal(r.latex,'x+y');
  const result=insertMath(text,r,'x^2');
  assert.equal(result.value,'Find \\[x^2\\] now');
  assert.equal(result.value.slice(result.caret),' now');
});
test('real KaTeX handles calculus, matrices, physics and chemistry',()=>{
  for(const s of ['\\lim_{x\\to0}\\frac{\\sin x}{x}','\\int_0^1 x^2\\,dx','\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}','\\vec F=m\\vec a','\\ce{2H2 + O2 -> 2H2O}'])
    assert.match(formula(s),/class="katex"/);
});
test('preflight identifies the faulty field, including solutions, without exposing keys',()=>{
  const q={id:'q',type:'mcq',marks:2,format:'case',context:'\\[x',prompt:'\\(\\frac{a}\\)',
    options:[{id:'a',text:'$\\badcommand$'},{id:'b',text:'ok'}],correctOptionId:'b',explanation:'\\(\\sqrt{\\)'};
  const {issues}=paperChecks({questions:[q],title:'Test',subject:'Math'});
  for(const field of ['question','option A','passage','solution'])assert.ok(issues.some(s=>s.includes(field)));
  assert.equal(publicQuestion(q).explanation,undefined);
  assert.equal(publicQuestion(q).correctOptionId,undefined);
});
test('untrusted content stays plain and active TeX commands are refused',()=>{
  assert.equal(inspect('<i>literal text</i>')[0].html,undefined);
  assert.throws(()=>formula('\\href{https://example.org}{x}'));
  assert.throws(()=>formula('\\includegraphics{a}'));
  assert.throws(()=>formula('x'.repeat(4097)));
});
