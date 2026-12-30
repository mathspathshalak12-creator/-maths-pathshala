// Student-only, read-only visuals. Never fetch or store student records.
import {attendanceSummary,normalizeAttendanceRecords,normalizeScoreRecords} from '../records-integration.mjs?v=1';
const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export function monthKeys(month,count=6){
 if(!validMonth(month))return [];
 const [y,m]=month.split('-').map(Number);
 return Array.from({length:count===3?3:6},(_,i)=>new Date(Date.UTC(y,m-(count===3?3:6)+i,1)).toISOString().slice(0,7));
}
export function monthlyProgress(log,scores,month,count=6){
 const attendance=normalizeAttendanceRecords(log);
 const results=normalizeScoreRecords(scores).filter(s=>Number.isFinite(s.score/s.max*100));
 return monthKeys(month,count).map(key=>{
  const a=attendanceSummary(attendance,key),r=results.filter(s=>s.date.slice(0,7)===key);
  return {month:key,attendance:a.total?a.percent:null,present:a.present,classes:a.total,low:a.low,
    score:r.length?r.reduce((sum,s)=>sum+s.score/s.max*100,0)/r.length:null,tests:r.length};
 });
}
export function homeworkCompletion(view){
 if(!view||!Number.isInteger(view.open)||!Number.isInteger(view.done)||view.open<0||view.done<0)return null;
 const total=view.open+view.done;
 return {done:view.done,total,percent:total?view.done/total*100:null};
}
export const displayedPercent=n=>n===null?'No data':n<75&&n>=74.95?'<75%':n<100&&n>=99.95?'<100%':Number(n.toFixed(1))+'%';
const monthLabel=key=>new Intl.DateTimeFormat('en-IN',{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(key+'-01T00:00:00Z'));
export function mountVisualProgress(root){
 const el=id=>root.querySelector('#'+id),range=el('mp-v4-range'),plot=el('mp-v4-monthly-plot'),hw=el('mp-v4-homework-progress'),doc=root.ownerDocument;
 let rows=[];
 const make=(tag,txt,cl)=>{const n=doc.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cl)n.className=cl;return n;};
 function meter(value,kind){
  const track=make('span',undefined,'mpv4-track'),fill=make('span',undefined,'mpv4-fill '+kind);
  track.setAttribute('aria-hidden','true');fill.style.width=Math.max(0,Math.min(100,value??0))+'%';track.append(fill);return track;
 }
 function render(){
  plot.replaceChildren();
  if(!rows.length){plot.append(make('p','Your monthly progress will appear when student records load.','mpv4-empty'));return;}
  for(const row of rows.slice(range.value==='3'?-3:-6)){
   const line=make('div',undefined,'mpv4-month-row');line.append(make('strong',monthLabel(row.month),'mpv4-month-label'));
   for(const [label,value,detail,kind] of [['Attendance',row.attendance,row.classes?row.present+'/'+row.classes+' classes':'No recorded classes',row.low?'mpv4-low':'mpv4-att'],['Test average',row.score,row.tests?row.tests+' test records':'No test records','mpv4-score']]){
    const cell=make('div',undefined,'mpv4-data'),head=make('div',undefined,'mpv4-label');
    head.append(make('span',label),make('strong',displayedPercent(value)));
    cell.append(head,meter(value,kind),make('small',detail));line.append(cell);
   }
   plot.append(line);
  }
 }
 function setHomework(view){
  const value=homeworkCompletion(view);hw.replaceChildren();
  if(!value){hw.append(make('p','Homework completion is unavailable.','mpv4-empty'));return;}
  if(!value.total){hw.append(make('p','No assignments yet.','mpv4-empty'));return;}
  const head=make('div',undefined,'mpv4-label');head.append(make('span','Teacher-verified completion'),make('strong',value.done+' / '+value.total+' · '+displayedPercent(value.percent)));
  hw.append(head,meter(value.percent,'mpv4-att'));
 }
 range.addEventListener('change',render);
 return {
  setRecords(log,scores,month){rows=monthlyProgress(log,scores,month);render();},
  setHomework,
  clear(){rows=[];range.value='6';plot.replaceChildren();hw.replaceChildren();render();}
 };
}
