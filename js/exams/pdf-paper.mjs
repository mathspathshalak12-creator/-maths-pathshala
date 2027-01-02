const assets=new URL('../../vendor/pdf/',import.meta.url).href;
let library;
export function preloadPdf(){
  return library??=import('../../vendor/pdf/pdf.min.mjs').then(pdf=>{
    pdf.GlobalWorkerOptions.workerSrc=assets+'pdf.worker.min.mjs';
    return pdf;
  }).catch(e=>{library=null;throw e});
}
export async function loadPdf(bytes){
  const pdf=await preloadPdf();
  const task=pdf.getDocument({data:bytes.slice(),isEvalSupported:false,enableXfa:false,
    cMapUrl:assets+'cmaps/',cMapPacked:true,standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/'});
  try{
    const file=await task.promise;
    await file.getPage(1);
    return file;
  }catch(e){
    await task.destroy().catch(()=>{});
    throw Error(e.name==='PasswordException'?'Use a PDF without a password.':'Could not read the paper. Check the PDF and try again.');
  }
}
export async function readPaper(meta,read){
  const count=meta.pdfChunks;
  if(!Number.isInteger(count)||count<1||count>9)throw Error('Invalid PDF size.');
  const parts=await Promise.all(Array.from({length:count},async(_,i)=>{
    const data=await read('pdf-'+i);
    if(!data?.base64||data.base64.length>640000||(data.pdfRevision||'')!==(meta.pdfRevision||''))throw Error('Paper changed during loading. Retry to get the latest PDF.');
    return Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));
  }));
  const size=parts.reduce((n,p)=>n+p.length,0);
  if(size>4194304)throw Error('Paper exceeds 4 MB.');
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.length}
  return bytes;
}

function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function button(text,label,fn){
  const b=el('button',text);
  b.type='button';b.title=label;b.setAttribute('aria-label',label);
  b.addEventListener('click',fn);
  return b;
}

export function mountPaper(host,key){
  let file,page=1,zoom=1,drawId=0,task,closed=false,resizeId;
  const bar=el('div',null,'mp-pdf-bar'),view=el('div',null,'mp-pdf-scroll');
  const note=el('div','Loading paper…','mp-pdf-note');
  note.setAttribute('role','status');
  const pageBox=el('select');pageBox.setAttribute('aria-label','PDF page');
  const prev=button('‹','Previous page',()=>go(page-1)),next=button('›','Next page',()=>go(page+1));
  const smaller=button('−','Zoom out',()=>scale(zoom-.25)),larger=button('+','Zoom in',()=>scale(zoom+.25));
  const fit=button('Fit','Fit page width',()=>scale(1));
  const retry=button('Retry','Retry page',()=>draw());retry.hidden=true;
  bar.append(prev,pageBox,next,smaller,fit,larger,retry);
  host.append(bar,note,view);
  pageBox.onchange=()=>go(Number(pageBox.value));
  function go(n){
    if(!file||n<1||n>file.numPages)return;
    page=n;draw(true);
  }
  function scale(n){zoom=Math.max(.75,Math.min(3,n));draw()}
  async function draw(reset=false){
    if(!file||closed)return;
    const id=++drawId;
    task?.cancel();retry.hidden=true;
    note.textContent='Loading page '+page+'…';
    prev.disabled=page===1;next.disabled=page===file.numPages;
    smaller.disabled=zoom<=.75;larger.disabled=zoom>=3;
    pageBox.value=String(page);fit.textContent=zoom===1?'Fit':Math.round(zoom*100)+'%';
    try {
      const sheet=await file.getPage(page);
      if(id!==drawId||closed)return;
      const base=sheet.getViewport({scale:1});
      const width=Math.max(160,view.clientWidth-16)*zoom;
      const ratio=Math.min(2,window.devicePixelRatio||1,Math.sqrt(5000000/(width*width*base.height/base.width)),8192/width,8192*base.width/(base.height*width));
      const viewport=sheet.getViewport({scale:width*ratio/base.width});
      const canvas=el('canvas');
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      canvas.style.width=width+'px';canvas.setAttribute('aria-label','Question paper page '+page);
      task=sheet.render({canvasContext:canvas.getContext('2d'),viewport});
      await task.promise;
      if(id!==drawId||closed)return;
      view.replaceChildren(canvas);
      if(reset){view.scrollTop=0;view.scrollLeft=0}
      note.textContent='';
      try{sessionStorage.setItem(key,JSON.stringify({page,zoom}))}catch{}
      if(page<file.numPages)void file.getPage(page+1).catch(()=>{});
      sheet.cleanup();
    }catch{
      if(id===drawId&&!closed){note.textContent='Page '+page+' unavailable. Retry or contact your teacher.';retry.hidden=false;view.replaceChildren()}
    }
  }
  let width;
  const observer=new ResizeObserver(()=>{
    if(width===view.clientWidth)return;
    width=view.clientWidth;clearTimeout(resizeId);resizeId=setTimeout(()=>draw(),100);
  });
  observer.observe(view);
  return {
    set(doc){
      if(closed){void doc.destroy();return}
      if(!file)try{
        const saved=JSON.parse(sessionStorage.getItem(key));
        if(Number.isInteger(saved?.page))page=saved.page;
        if(saved?.zoom>=.75&&saved.zoom<=3)zoom=saved.zoom;
      }catch{}
      task?.cancel();
      if(file)void file.destroy().catch(()=>{});
      file=doc;page=Math.min(Math.max(1,page),file.numPages);
      pageBox.replaceChildren();
      for(let i=1;i<=file.numPages;i++)pageBox.add(new Option(i+' / '+file.numPages,String(i)));
      draw(true);
    },
    close(){closed=true;drawId++;observer.disconnect();clearTimeout(resizeId);task?.cancel();void file?.destroy().catch(()=>{});}
  };
}

export function mountOmr(host,config,run,save,flagged=new Set()){
  const summary=el('strong'),list=el('div',null,'mp-omr-list');
  function update(){
    let count=0;
    for(let i=1;i<=config.count;i++)if(run.answers['pdf-'+i]?.selectedOptionId)count++;
    summary.textContent=count+' / '+config.count+' answered';
  }
  const head=el('div',null,'mp-omr-head');
  head.append(el('b','Digital OMR'),summary);
  host.append(head,el('small','+'+config.marks+' correct · −'+config.penalty+' wrong · 0 blank · ☆ Review'),list);
  for(let i=1;i<=config.count;i++){
    const id='pdf-'+i,row=el('div',null,'mp-omr-row');
    const controls=[];
    row.append(el('strong',String(i)));
    const change=value=>{
      if(run.sending||host.closest('fieldset')?.disabled)return;
      const answer={selectedOptionId:value};
      run.answers[id]=answer;save('answer/'+id,answer);
      controls.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===value)));
      update();
    };
    for(const option of 'ABCD'){
      const b=button(option,'Question '+i+' option '+option,()=>change(option));
      b.setAttribute('aria-pressed',String(run.answers[id]?.selectedOptionId===option));
      row.append(b);controls.push(b);
    }
    const mark=button('☆','Mark question '+i+' for review',()=>{
      if(flagged.has(i-1))flagged.delete(i-1);else flagged.add(i-1);
      save('flag/'+(i-1),flagged.has(i-1));
      refreshFlag();
    });
    function refreshFlag(){
      mark.setAttribute('aria-pressed',String(flagged.has(i-1)));
      mark.textContent=flagged.has(i-1)?'★':'☆';
    }
    mark.className='ws-omr-mark';refreshFlag();
    row.append(mark,button('×','Clear question '+i,()=>change('')));
    list.append(row);
  }
  update();
}
