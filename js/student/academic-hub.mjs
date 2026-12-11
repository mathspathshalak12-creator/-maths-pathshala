// Isolated, read-only academic dashboard. Planner ticks are device-local.
const dayKey=d=>new Date(d).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
const pct=s=>Math.round(Number(s.score)/Number(s.max)*100);
const cleanScores=rows=>{const seen=new Set();return rows.filter(s=>{const id=s.testId||s.date+':'+s.name;if(seen.has(id)||s.absent||!Number.isFinite(Number(s.score))||!(Number(s.max)>0))return false;seen.add(id);return true}).sort((a,b)=>String(b.date).localeCompare(String(a.date)))};
export function academicData({scores=[],attendance=[],homework=[],schedule=[],revision={},syllabus=[],today=dayKey(Date.now())}){
 const results=cleanScores(scores), month=today.slice(0,7), marks=results.filter(s=>String(s.date).startsWith(month)), log=attendance.filter(a=>String(a.date).startsWith(month)&&['Present','Absent'].includes(a.status)), present=log.filter(a=>a.status==='Present').length;
 const chapters=Array.isArray(syllabus)?syllabus.filter(c=>c&&typeof c.name==='string'&&['completed','in-progress','not-started'].includes(c.status)):[], completed=chapters.filter(c=>c.status==='completed').length;
 const average=rows=>rows.length?Math.round(rows.reduce((n,s)=>n+pct(s),0)/rows.length):null;
 const tasks=[...homework.filter(h=>!h.dueDate||!/^\d{4}-\d{2}-\d{2}$/.test(h.dueDate)||h.dueDate>=today).slice(0,3).map(h=>({id:'hw:'+String(h.id||h.title||'Homework')+':'+(h.dueDate||''),title:'Complete '+(h.title||'homework'),target:'student-homework'})),...schedule.filter(t=>t.date>=today).slice(0,1).map(t=>({id:'exam:'+t.title+':'+t.date,title:'Prepare for '+t.title,target:'mp-test-centre'}))];
 if(revision.remaining>0)tasks.push({id:'revision',title:'Revise up to '+Math.min(5,revision.remaining)+' incorrect questions',target:'mp-test-centre'});
 if(results.length)tasks.push({id:'review:'+String(results[0].testId||results[0].date),title:'Review your latest test',target:'mp-test-centre'});
 const improvement=results.length>=2?pct(results[0])-pct(results[1]):null;
 const milestones=[];if(results.length)milestones.push('First test completed');if(results.length>=10)milestones.push('10 tests completed');if(improvement>0)milestones.push('Improved latest score');if(revision.corrected>0)milestones.push('Mistakes corrected in practice');if(completed)milestones.push('Chapter completed');
 const timeline=[...results.map(s=>({date:s.date,title:'Test result · '+s.name,detail:s.score+'/'+s.max})),...attendance.map(a=>({date:a.date,title:'Attendance · '+a.status,detail:''})),...homework.map(h=>({date:h.createdAt?.toMillis?dayKey(h.createdAt.toMillis()):'',title:'Homework assigned · '+(h.title||'Homework'),detail:''}))].filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date||'')).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,15);
 return {results,marks,log,present,chapters,completed,average:average(results),monthAverage:average(marks),improvement,milestones,timeline,tasks,month,today,revision};
}
// Academic Hub retired. Keep the export for older cached dashboards.
export function mountAcademicHub({root}={}){
 if(!root)return;
 root.replaceChildren();
 root.hidden=true;
 root.style.setProperty('display','none','important');
}
