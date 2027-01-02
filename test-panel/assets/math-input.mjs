import {inspect,formula,editRange,insertMath,pieces} from '../../js/exams/equations.mjs';

const groups=[
 ['Basics',['a/b','\\frac{a}{b}'],['√','\\sqrt{x}'],['xⁿ','x^{n}'],['xᵢ','x_{i}'],['∛','\\sqrt[3]{x}'],['±','\\pm '],['×','\\times '],['≤','\\le '],['≥','\\ge '],['≠','\\ne '],['∞','\\infty ']],
 ['Calculus',['∫','\\int_{0}^{1} x^2\\,dx'],['lim','\\lim_{x\\to 0}\\frac{\\sin x}{x}'],['dy/dx','\\frac{dy}{dx}'],['∂','\\partial '],['Σ','\\sum_{i=1}^{n}i'],['∏','\\prod_{i=1}^{n}i']],
 ['Matrices',['2 × 2','\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}'],['3 × 3','\\begin{bmatrix}a&b&c\\\\d&e&f\\\\g&h&i\\end{bmatrix}'],['Det 2','\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}'],['Det 3','\\begin{vmatrix}a&b&c\\\\d&e&f\\\\g&h&i\\end{vmatrix}']],
 ['Symbols',...['alpha','beta','gamma','theta','lambda','mu','pi','rho','sigma','omega','Delta','Omega'].map((name,i)=>[[...'αβγθλμπρσωΔΩ'][i],'\\'+name+' '])],
 ['Science',['Vector','\\vec{a}'],['Dot','\\cdot '],['Angle','\\angle ABC'],['°','^{\\circ}'],['Units','\\mathrm{m\\,s^{-2}}'],['Reaction','\\ce{2H2 + O2 -> 2H2O}'],['Ion','\\ce{SO4^2-}']]
];
export function mathComponents(React){
  const h=React.createElement;
  function Preview({value}){
    return h('span',{className:'mp-mixed'},...inspect(value).map((p,i)=>p.html?
      h('span',{key:i,className:'mp-formula'+(p.display?' block-math':''),dangerouslySetInnerHTML:{__html:p.html}}):
      p.error?h('span',{key:i,className:'mp-eq-error'},p.text+' · '+p.error):p.text));
  }
  function Field({as='textarea',value='',onChange,...props}){
    const ref=React.useRef(null),visual=React.useRef(null),source=React.useRef(null);
    const [range,show]=React.useState(null),[code,setCode]=React.useState(''),[tab,choose]=React.useState(0);
    const [mode,switchMode]=React.useState('source');
    function update(next,caret){
      onChange({target:{value:next}});
      requestAnimationFrame(()=>{ref.current?.focus();ref.current?.setSelectionRange(caret,caret)});
    }
    function open(){
      const el=ref.current;
      const r=editRange(value,el.selectionStart,el.selectionEnd);
      setCode(r.latex);show(r);switchMode(/\\ce\b/.test(r.latex)?'source':'visual');
    }
    React.useEffect(()=>{
      if(!range||mode!=='visual')return;
      let disposed=false;
      const host=visual.current;
      import('../../vendor/math/mathlive.min.mjs').then(({MathfieldElement})=>{
        if(disposed)return;
        MathfieldElement.fontsDirectory=new URL('../../vendor/math/fonts/',import.meta.url).href;
        MathfieldElement.soundsDirectory=null;
        const field=new MathfieldElement();
        field.mathVirtualKeyboardPolicy='manual';
        field.setAttribute('aria-label','Visual formula');
        field.value=code;
        field.addEventListener('input',()=>setCode(field.value));
        host.replaceChildren(field);field.focus();
      }).catch(()=>{if(!disposed)switchMode('source')});
      return ()=>{disposed=true;host.replaceChildren()};
    },[mode,Boolean(range)]);
    function add(template){
      if(template.includes('\\ce'))switchMode('source');
      else if(mode==='visual'&&visual.current?.firstChild?.insert){
        const field=visual.current.firstChild;
        field.insert(template,{focus:true});setCode(field.value);return;
      }
      const el=source.current;
      const start=el?.selectionStart??code.length,end=el?.selectionEnd??code.length;
      setCode(code.slice(0,start)+template+code.slice(end));
      requestAnimationFrame(()=>{source.current?.focus();source.current?.setSelectionRange(start+template.length,start+template.length)});
    }
    function paste(event){
      const raw=event.clipboardData.getData('text/plain').trim();
      if(!raw||pieces(raw).some(p=>p.open))return;
      const el=event.currentTarget;
      if(el===source.current||!/^\\[a-zA-Z]+/.test(raw)||editRange(value,el.selectionStart,el.selectionEnd).text)return;
      event.preventDefault();
      const result=insertMath(value,{start:el.selectionStart,end:el.selectionEnd},raw);
      update(result.value,result.caret);
    }
    const btn=(label,fn,attrs={})=>h('button',{type:'button',onClick:fn,...attrs},label);
    let html='',error='';
    if(range&&code.trim())try{html=formula(code,true)}catch(e){error=e.message.slice(0,160)}
    const preview=React.useMemo(()=>inspect(value).some(p=>p.open),[value]);
    return h('div',{className:'mp-math-field'},
      h('div',{className:'mp-math-bar'},h(as,{...props,ref,value,onChange,onPaste:paste,readOnly:Boolean(range)}),
        btn('∑ Maths',open,{disabled:Boolean(range),title:'Select text or place the cursor in an existing formula'})),
      preview&&h('div',{className:'mp-live-preview'},h(Preview,{value})),
      range&&h('div',{className:'mp-editor',onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();show(null)}if(e.key==='Enter')e.stopPropagation()}},
        h('div',{className:'mp-math-bar'},btn('Visual',()=>switchMode('visual'),{'aria-pressed':mode==='visual'}),
          btn('LaTeX',()=>switchMode('source'),{'aria-pressed':mode==='source'}),
          h('label',null,h('input',{type:'checkbox',checked:range.open==='\\['||range.open==='$$',onChange:e=>show({...range,open:e.target.checked?'\\[':'\\('})}),' Separate line')),
        h('div',{className:'mp-math-bar'},...groups.map(([title],i)=>btn(title,()=>choose(i),{key:title,'aria-pressed':tab===i}))),
        h('div',{className:'mp-math-bar mp-keys'},...groups[tab].slice(1).map(([name,tex])=>btn(name,()=>add(tex),{key:name,title:tex}))),
        mode==='visual'?h('div',{ref:visual,className:'mp-visual'}):h('textarea',{ref:source,value:code,'aria-label':'Formula LaTeX',placeholder:'\\frac{x+1}{x-1}',onChange:e=>{
          const text=e.target.value,parts=pieces(text.trim());
          setCode(parts.length===1&&parts[0].open&&!parts[0].missing?parts[0].latex:text);
        }}),
        h('small',null,'Student preview'),
        error?h('div',{className:'mp-eq-error',role:'alert'},error):h('div',{className:'mp-live-preview',dangerouslySetInnerHTML:{__html:html}}),
        h('div',{className:'mp-math-bar'},btn(range.text?'Update formula':'Insert formula',()=>{
          const result=insertMath(value,range,code);show(null);update(result.value,result.caret);
        },{disabled:!html,className:'mp-apply'}),btn('Cancel',()=>show(null)))));
  }
  return {Field,Preview};
}
