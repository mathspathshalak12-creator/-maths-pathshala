// Monthly attendance reports are derived from saved records only (no writes).
export function attendanceStats(log, month='') {
  const seen=new Set(); let present=0, absent=0, noClass=0;
  for (const entry of Array.isArray(log)?log:[]) {
    const date=String(entry?.date||'');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || (month && date.slice(0,7)!==month) || seen.has(date)) continue;
    if(!['Present','Absent','No Class'].includes(entry.status)) continue;
    seen.add(date);
    if(entry.status==='Present') present++;
    else if(entry.status==='Absent') absent++;
    else noClass++;
  }
  const total=present+absent;
  return {present,absent,noClass,total,percent:total?present/total*100:null,low:total>0&&present*4<total*3};
}
export function formatPercent(value) {
  if(value===null) return 'No data';
  if(value<75 && value>=74.95) return '<75%';
  if(value<100 && value>=99.95) return '<100%';
  return Number(value.toFixed(1))+'%';
}
export function monthlyRows(students,month,{className='',batch='',query='',onlyLow=false,sort='name'}={}) {
  return students.map(({data,id})=>({
    id,name:String(data.name||'Unnamed'),className:String(data.class||''),batch:String(data.batchName||''),
    phone:String(data.parentPhone||data.parentWhatsApp||''),
    ...attendanceStats(data.attendance?.log,month)
  })).filter(r=>(!className||r.className===className)&&(!batch||r.batch===batch)&&
    (!query||[r.name,r.className,r.batch].some(v=>v.toLowerCase().includes(query.trim().toLowerCase())))&&(!onlyLow||r.low))
    .sort((a,b)=>{
      if(sort!=='name'){
        if(a.percent===null && b.percent!==null) return 1;
        if(b.percent===null && a.percent!==null) return -1;
        if(a.percent!==null&&b.percent!==null&&a.percent!==b.percent) return sort==='low'?a.percent-b.percent:b.percent-a.percent;
      }
      return a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
    });
}
const headers=['Student','Class','Batch','Class days','Present','Absent','No class','Attendance','Status'];
const values=r=>[r.name,r.className,r.batch,r.total,r.present,r.absent,r.noClass,formatPercent(r.percent),r.percent===null?'No data':r.low?'Below 75%':'75% or more'];
// Prefix dangerous text to prevent spreadsheet formula execution.
export function csvCell(value) {
  let s=String(value??'');
  if(typeof value==='string'&&/^[\s\u0000-\u001f]*[=+\-@\t\r\n]/.test(s)) s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
export function attendanceCsv(rows) {
  return '\uFEFF'+[headers,...rows.map(values)].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
export function mountMonthlyAttendance({getCurrentMonth,onRefresh}) {
  const el=id=>document.getElementById(id);
  const month=el('monthly-att-month'), cls=el('monthly-att-class'), batch=el('monthly-att-batch'),
    query=el('monthly-att-search'), low=el('monthly-att-low'), sort=el('monthly-att-sort');
  let students=[], rows=[], ready=false;
  month.value=getCurrentMonth();
  function options(select,items,label) {
    const prior=select.value;
    select.replaceChildren(new Option(label,''),...[...new Set(items.filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(v=>new Option(v,v)));
    if([...select.options].some(o=>o.value===prior)) select.value=prior;
  }
  function updateBatches() {
    options(batch,students.filter(s=>!cls.value||String(s.data.class||'')===cls.value).map(s=>String(s.data.batchName||'')),'All batches');
  }
  const make=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;return n;};
  function render(){
    const body=el('monthly-att-body');body.replaceChildren();
    const valid=/^\d{4}-\d{2}$/.test(month.value);
    rows=ready&&valid?monthlyRows(students,month.value,{className:cls.value,batch:batch.value,query:query.value,onlyLow:low.checked,sort:sort.value}):[];
    const recorded=rows.filter(r=>r.total);
    const mean=recorded.length?recorded.reduce((a,r)=>a+r.percent,0)/recorded.length:null;
    el('monthly-att-overview').textContent=!ready?'Loading or unable to load student records.':!valid?'Select a month.':rows.length+' students · '+recorded.length+' with records · '+rows.filter(r=>r.low).length+' below 75% · Average '+formatPercent(mean);
    for(const id of ['monthly-att-csv','monthly-att-print'])el(id).disabled=!rows.length;
    for(const r of rows){
      const tr=make('tr');
      for(const [i,v] of values(r).entries()){
        const td=make('td',v);if(i===7){td.className=r.low?'monthly-low':r.percent===null?'monthly-empty':'monthly-good';}tr.append(td);
      }
      const action=make('td');
      const phone=r.phone.replace(/\D/g,'');
      const digits=phone.length===10?'91'+phone:phone;
      if(digits.length>=10&&digits.length<=15&&r.total){
        const link=make('a','WhatsApp');link.target='_blank';link.rel='noopener noreferrer';
        const message='Hello, this is Maths Pathshala. Monthly attendance report for '+r.name+' ('+month.value+'): '+r.present+' present, '+r.absent+' absent, '+formatPercent(r.percent)+' attendance. No Class days are excluded.';
        link.href='https://wa.me/'+digits+'?text='+encodeURIComponent(message);action.append(link);
      }else action.textContent='—';
      tr.append(action);body.append(tr);
    }
    if(!rows.length){const tr=make('tr'),td=make('td',ready?'No matching students or month selected.':'Student records not loaded.');td.colSpan=10;tr.append(td);body.append(tr);}
  }
  cls.addEventListener('change',()=>{updateBatches();render();});
  for(const x of [month,batch,low,sort])x.addEventListener('change',render);
  query.addEventListener('input',render);
  el('monthly-att-refresh').onclick=async()=>{const button=el('monthly-att-refresh');button.disabled=true;try{await onRefresh();}finally{button.disabled=false;}};
  el('monthly-att-csv').onclick=()=>{
    if(!rows.length)return;
    const url=URL.createObjectURL(new Blob([attendanceCsv(rows)],{type:'text/csv;charset=utf-8'}));
    const a=make('a');a.href=url;a.download='attendance-'+month.value+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  el('monthly-att-print').onclick=()=>{
    if(!rows.length)return;
    const win=window.open('','_blank');
    if(!win){alert('Allow popups to print the attendance report.');return;}
    win.opener=null;
    const doc=win.document;doc.title='Maths Pathshala — Monthly Attendance '+month.value;
    const style=doc.createElement('style');style.textContent='body{font:14px Arial;margin:25px;color:#19332d}h1{font-size:22px}table{border-collapse:collapse;width:100%}td,th{padding:7px;border:1px solid #c9d5d0;text-align:left}th{background:#e7f3ee}tr{break-inside:avoid}@page{size:landscape;margin:12mm}';doc.head.append(style);
    const h=doc.createElement('h1');h.textContent=doc.title;doc.body.append(h);
    const p=doc.createElement('p');p.textContent=el('monthly-att-overview').textContent+' | Current class/batch labels; saved class days only.';doc.body.append(p);
    const table=doc.createElement('table'),thead=doc.createElement('thead'),hr=doc.createElement('tr');
    headers.forEach(v=>{const th=doc.createElement('th');th.textContent=v;hr.append(th);});thead.append(hr);table.append(thead);
    const tbody=doc.createElement('tbody');rows.forEach(r=>{const tr=doc.createElement('tr');values(r).forEach(v=>{const td=doc.createElement('td');td.textContent=v;tr.append(td);});tbody.append(tr);});table.append(tbody);doc.body.append(table);
    win.focus();win.print();
  };
  render();
  return {setStudents(next){students=Array.isArray(next)?next:[];ready=true;options(cls,students.map(s=>String(s.data.class||'')),'All classes');updateBatches();render();},clear(){students=[];ready=false;render();}};
}
