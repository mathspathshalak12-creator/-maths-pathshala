// Read-only dashboard derived from the already-loaded student records.
import {attendanceSummary,normalizeAttendanceRecords,normalizeScoreRecords} from '../records-integration.mjs?v=1';
const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
export const sixMonths=month=>{
 if(!validMonth(month))return [];
 const [y,m]=month.split('-').map(Number);
 return Array.from({length:6},(_,i)=>{const d=new Date(Date.UTC(y,m-6+i,1));return d.toISOString().slice(0,7);});
};
export function analyticsStudents(students){
 return students.map(({data={}})=>({
  className:String(data.class||''),batch:String(data.batchName||''),
  log:normalizeAttendanceRecords(data.attendance?.log).map(({date,status})=>({date,status})),
  scores:normalizeScoreRecords(data.testScores).map(({date,score,max})=>({date,percent:score/max*100})).filter(r=>Number.isFinite(r.percent))
 }));
}
export function summarizeAnalytics(students,month,{className='',batch=''}={}){
 if(!validMonth(month))return null;
 const filtered=students.filter(s=>(!className||s.className===className)&&(!batch||s.batch===batch));
 const rows=filtered.map(s=>({...s,attendance:attendanceSummary(s.log,month)}));
 const groups=[{label:'90% and above',count:0,color:'green'},{label:'75% to below 90%',count:0,color:'blue'},{label:'Below 75%',count:0,color:'red'},{label:'No class-day data',count:0,color:'gray'}];
 for(const {attendance:a} of rows)groups[a.percent===null?3:a.low?2:a.percent<90?1:0].count++;
 const recorded=rows.filter(s=>s.attendance.total);
 const scoreStats=(list,m)=>{
  const entries=list.flatMap(s=>s.scores.filter(r=>r.date.slice(0,7)===m));
  return {average:mean(entries.map(r=>r.percent)),count:entries.length};
 };
 const classes=new Map();
 for(const row of rows){
  const key=JSON.stringify([row.className,row.batch]);
  if(!classes.has(key))classes.set(key,[]);
  classes.get(key).push(row);
 }
 const batches=[...classes.values()].map(list=>({
  className:list[0].className,batch:list[0].batch,students:list.length,
  attendance:mean(list.filter(s=>s.attendance.total).map(s=>s.attendance.percent)),
  recorded:list.filter(s=>s.attendance.total).length,
  ...scoreStats(list,month)
 })).sort((a,b)=>a.className.localeCompare(b.className,undefined,{numeric:true})||a.batch.localeCompare(b.batch));
 return {total:rows.length,recorded:recorded.length,attendance:mean(recorded.map(s=>s.attendance.percent)),low:groups[2].count,
  present:rows.reduce((a,s)=>a+s.attendance.present,0),absent:rows.reduce((a,s)=>a+s.attendance.absent,0),
  groups,tests:scoreStats(rows,month),trend:sixMonths(month).map(m=>({month:m,...scoreStats(rows,m)})),batches};
}
const fmt=n=>n===null?'No data':(n<75&&n>=74.95?'Below 75%':Number(n.toFixed(1))+'%');
export function createAnalyticsState(){
 let token=0,students=[],status='signed-out';
 return {begin(){students=[];status='loading';return ++token;},clear(){students=[];status='signed-out';++token;},
  setStudents(t,rows){if(t!==token)return false;students=analyticsStudents(rows);status='ready';return true;},
  fail(t){if(t!==token)return false;students=[];status='error';return true;},
  get students(){return students;},get status(){return status;}};
}
export function mountVisualAnalytics({root,getCurrentMonth,onReport}){
 const state=createAnalyticsState();
 if(!root)return {begin:()=>state.begin(),clear:()=>state.clear(),setStudents:(t,s)=>state.setStudents(t,s),fail:t=>state.fail(t)};
 const el=id=>root.querySelector('#'+id);
 const month=el('mp-analytics-month'),cls=el('mp-analytics-class'),batch=el('mp-analytics-batch'),status=el('mp-analytics-status'),content=el('mp-analytics-content');
 const doc=root.ownerDocument;
 const make=(tag,txt,cl)=>{const n=doc.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cl)n.className=cl;return n;};
 const panel=(heading)=>{const p=make('section',undefined,'mpa-panel');p.append(make('h3',heading));return p;};
 const bar=(value,color)=>{const track=make('div',undefined,'mpa-track'),fill=make('span',undefined,'mpa-fill mpa-'+color);track.setAttribute('aria-hidden','true');fill.style.width=Math.max(0,Math.min(100,value||0))+'%';track.append(fill);return track;};
 const metric=(label,value,detail)=>{const p=make('div',undefined,'mpa-metric');p.append(make('p',label),make('strong',value),make('small',detail));return p;};
 function options(select,values,label){
  const prior=select.value; const unique=[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  select.replaceChildren(...['',...unique].map(v=>{const o=make('option',v||label);o.value=v;return o;}));select.value=unique.includes(prior)?prior:'';
 }
 function filters(){
  options(cls,state.students.map(s=>s.className),'All classes');
  options(batch,state.students.filter(s=>!cls.value||s.className===cls.value).map(s=>s.batch),'All batches');
 }
 function render(){
  content.replaceChildren();
  const ready=state.status==='ready';
  for(const input of [month,cls,batch])input.disabled=!ready;
  el('mp-analytics-report').setAttribute('aria-disabled',String(!ready));
  if(!ready){status.textContent={loading:'Loading saved student records…',error:'Student records could not be loaded. Use Refresh overview to retry.','signed-out':'Sign in to view private analytics.'}[state.status];return;}
  const data=summarizeAnalytics(state.students,month.value,{className:cls.value,batch:batch.value});
  if(!data){status.textContent='Select a valid month.';return;}
  status.textContent=data.total?data.total+' students · '+data.recorded+' with recorded class days':'No students match these filters.';
  const metrics=make('div',undefined,'mpa-metrics');
  metrics.append(metric('Average attendance',fmt(data.attendance),data.recorded+' students with records'),metric('Below 75%',String(data.low),'Students needing follow-up'),metric('Recorded attendance',data.present+' / '+(data.present+data.absent),'Present / recorded student-days'),metric('Average test score',fmt(data.tests.average),data.tests.count+' saved score records'));
  const charts=make('div',undefined,'mpa-charts');
  const distribution=panel('Attendance distribution');
  for(const g of data.groups){const row=make('div',undefined,'mpa-chart-row');const line=make('div',undefined,'mpa-chart-label');line.append(make('span',g.label),make('strong',String(g.count)));row.append(line,bar(data.total?g.count/data.total*100:0,g.color));distribution.append(row);}
  const trend=panel('Test performance · 6 months');
  for(const t of data.trend){const row=make('div',undefined,'mpa-chart-row');const line=make('div',undefined,'mpa-chart-label');line.append(make('span',t.month+' · '+t.count+' records'),make('strong',fmt(t.average)));row.append(line,bar(t.average,'blue'));trend.append(row);}
  trend.append(make('small','Average of saved score percentages; bar length is limited to 0–100%.'));
  charts.append(distribution,trend);
  const groups=panel('Class and batch comparison');
  if(!data.batches.length)groups.append(make('p','No matching batches.'));
  else{
   const wrap=make('div',undefined,'mpa-table-wrap'),table=make('table'),thead=make('thead'),hr=make('tr'),tbody=make('tbody');
   for(const h of ['Class / batch','Students','Attendance','Test average']){const th=make('th',h);th.scope='col';hr.append(th);}thead.append(hr);
   for(const b of data.batches){const tr=make('tr'),th=make('th',(b.className||'Unassigned class')+' / '+(b.batch||'Unassigned batch'));th.scope='row';
    tr.append(th,make('td',String(b.students)),make('td',fmt(b.attendance)+' · '+b.recorded+' recorded'),make('td',fmt(b.average)+' · '+b.count+' scores'));tbody.append(tr);}
   table.append(thead,tbody);wrap.append(table);groups.append(wrap);
  }
  content.append(metrics,charts,groups);
 }
 month.value=getCurrentMonth();
 cls.addEventListener('change',()=>{filters();render();});
 for(const input of [month,batch])input.addEventListener('change',render);
 el('mp-analytics-report').addEventListener('click',e=>{if(state.status!=='ready'||!validMonth(month.value)){e.preventDefault();e.stopPropagation();return;}onReport?.({month:month.value,className:cls.value,batch:batch.value});});
 function reset(){filters();render();}
 reset();
 return {begin(){const t=state.begin();render();return t;},clear(){state.clear();month.value=getCurrentMonth();reset();},setStudents(t,s){if(state.setStudents(t,s))reset();},fail(t){if(state.fail(t))reset();}};
}
