// Breaks are recorded in server milliseconds. Only attempts already running
// when a break starts receive its time. Reserving an end prevents a lost
// admin connection from leaving an exam permanently paused.
export function frozenAt(schedule,now){
  const last=schedule?.breaks?.at(-1);
  return last&&last.from<=now&&now<last.until?last.from:null;
}
export function breakCredit(schedule,start,at=Infinity){
  return (schedule?.breaks||[]).reduce((sum,b)=>sum+(start<=b.from?Math.max(0,Math.min(at,b.until)-b.from):0),0);
}
export function questionNow(schedule,start,at){
  return at-breakCredit(schedule,start,at);
}
export function closingTime(schedule){
  return (schedule?.endsAt?.toMillis?.()??Infinity)-(schedule?.reserveMs||0)+(schedule?.extraMs||0);
}
export function forced(schedule,start){
  return !!schedule?.forceAt&&schedule.forceAt>=start;
}
export function controlledDeadline(start,schedule){
  const minutes=schedule?.durationMinutes,end=closingTime(schedule);
  if(!Number.isFinite(minutes)||minutes<=0||!Number.isFinite(start)||!(end>start))return NaN;
  return Math.min(end,start+minutes*60000+breakCredit(schedule,start)+(schedule.extraMs||0));
}
