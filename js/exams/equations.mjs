import katex from '../../vendor/math/render.mjs';

const pairs={'\\(':'\\)','\\[':'\\]','$$':'$$','$':'$'};
function escaped(text,i){
  let n=0;
  while(i>0&&text[--i]==='\\')n++;
  return Boolean(n%2);
}
export function pieces(text){
  const out=[];
  let last=0;
  for(let i=0;i<text.length;i++){
    if(!['\\','$'].includes(text[i])||escaped(text,i))continue;
    const open=(text.slice(i,i+2) in pairs)?text.slice(i,i+2):text[i];
    const close=pairs[open];
    if(!close)continue;
    let j=i+open.length;
    while((j=text.indexOf(close,j))!==-1&&escaped(text,j))j+=close.length;
    if(j===-1&&open==='$')continue; // A single currency symbol is ordinary text.
    if(i>last)out.push({text:text.slice(last,i)});
    const end=j===-1?text.length:j+close.length;
    out.push({start:i,end,open,display:open==='$$'||open==='\\[',text:text.slice(i,end),
      latex:text.slice(i+open.length,j===-1?text.length:j),missing:j===-1?close:''});
    last=end;i=end-1;
  }
  if(last<text.length)out.push({text:text.slice(last)});
  return out;
}
export function formula(source,display=false){
  const code=source.trim();
  if(!code)throw Error('Enter a formula.');
  if(code.length>4096)throw Error('Split this formula into shorter lines.');
  if(/\\(?:href|url|includegraphics|html\w+|def|gdef|newcommand|renewcommand|require|placeholder)\b/.test(code))
    throw Error('Remove unsupported commands or fill the empty boxes.');
  return katex.renderToString(code,{displayMode:display,throwOnError:true,trust:false,
    strict:'ignore',maxSize:20,maxExpand:500,macros:{}});
}
export function inspect(text){
  return pieces(String(text??'')).map(part=>{
    if(!part.open)return part;
    try{
      if(part.missing)throw Error('Missing closing '+part.missing);
      return {...part,html:formula(part.latex,part.display)};
    }catch(e){return {...part,error:e.message.replace(/^KaTeX parse error: /,'').slice(0,155)}}
  });
}
export function mathIssues(q){
  const fields=[['question',q.prompt],['solution',q.explanation]];
  if(q.format)fields.push(['passage',q.context]);
  if(q.type==='mcq')q.options?.forEach((o,i)=>fields.push(['option '+String.fromCharCode(65+i),o.text]));
  return fields.flatMap(([name,value])=>inspect(value).filter(p=>p.error).map(p=>name+' · '+p.error));
}
// Only KaTeX output enters innerHTML. Unmarked text always uses plain DOM text.
export function typeset(node,text){
  const parts=inspect(text);
  if(!parts.some(p=>p.html)){node.textContent=String(text??'');return node;}
  node.textContent='';
  for(const p of parts){
    if(!p.html){node.append(document.createTextNode(p.text));continue;}
    const span=document.createElement('span');
    span.className=p.display?'mp-formula block-math':'mp-formula';
    span.innerHTML=p.html;
    node.append(span);
  }
  return node;
}
export function editRange(value,start,end){
  const part=pieces(value).find(p=>p.open&&start>=p.start&&end<=p.end);
  if(part)return part;
  return {start,end,latex:value.slice(start,end),open:'\\('};
}
export function insertMath(value,range,latex){
  const open=range.open||'\\(';
  const addition=open+latex.trim()+pairs[open];
  return {value:value.slice(0,range.start)+addition+value.slice(range.end),caret:range.start+addition.length};
}
