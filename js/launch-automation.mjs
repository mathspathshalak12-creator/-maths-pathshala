// Public availability is advisory; only an administrator can allocate a seat.
import {launchDate} from './launch-studio.mjs?v=3';
import {fetchPublicDocument} from './launch-network.mjs?v=1';
export function verifiedSeat(raw,id){
 const b=raw?.seatCountVerified===true&&Array.isArray(raw.batchStats)&&raw.batchStats.find(x=>x?.id===id);
 if(!b||!Number.isInteger(b.capacity)||b.capacity<1||!Number.isInteger(b.filled)||b.filled<0)return {known:false};
 return {known:true,capacity:b.capacity,filled:b.filled,remaining:Math.max(0,b.capacity-b.filled),full:b.filled>=b.capacity};
}
export function campaignMode(c,raw,now=Date.now()){
 if(c.status!=='published'||(c.start&&!(now>=launchDate(c.start)))||(c.end&&!(now<launchDate(c.end))))return 'closed';
 if(c.registration==='none')return 'none';
 if(c.registrationEnd&&!(now<launchDate(c.registrationEnd)))return 'closed';
 if(c.registrationStart&&!Number.isFinite(launchDate(c.registrationStart)))return 'closed';
 if(c.registrationStart&&now<launchDate(c.registrationStart))return c.registration==='batch'&&c.preRegistration===true?'interest':'coming';
 if(c.registration==='batch'&&verifiedSeat(raw,c.sourceId).full)return c.waitlist===false?'full':'waitlist';
 return 'registration';
}
export function launchWarnings(c,raw,now=Date.now()){
 const seat=verifiedSeat(raw,c.sourceId),out=[];
 if(c.registration==='batch'&&seat.known&&seat.remaining<=2)out.push(seat.full?'Batch full':seat.remaining+' seats left');
 for(const [key,label] of [['end','Promotion expires'],['registrationEnd','Registration closes']]){
  const diff=launchDate(c[key])-now;if(diff>0&&diff<=48*3600000)out.push(label+' within 48 hours');
 }
 return out;
}
export async function publicBatchStats(){
 const {response,body}=await fetchPublicDocument('stats/public');
 if(!response.ok)throw Error('Seat summary unavailable');
 const f=body.fields||{};
 const integer=v=>v?.integerValue===undefined?NaN:Number(v.integerValue);
 return {seatCountVerified:f.seatCountVerified?.booleanValue===true,batchStats:(f.batchStats?.arrayValue?.values||[]).map(x=>{const b=x.mapValue?.fields||{};return {id:b.id?.stringValue,capacity:integer(b.capacity),filled:integer(b.filled),baseFee:Number(b.baseFee?.integerValue??b.baseFee?.doubleValue??0),offerPercent:Number(b.offerPercent?.integerValue??b.offerPercent?.doubleValue??0)};})};
}

// Campaign visitors must satisfy the published launch window. Ordinary form links
// remain independent of promotions, and do not create a launch attribution.
export function campaignFormAllowed(config,launchId,key,now=Date.now()){
 if(!launchId)return true;
 const c=Array.isArray(config?.launches)&&config.launches.find(x=>x?.id===launchId&&x.registration===key);
 return Boolean(c&&campaignMode(c,null,now)==='registration'&&(c.sourceType!=='service'||config.items?.some(s=>s?.id===c.sourceId&&s.enabled!==false&&(!s.start||now>=launchDate(s.start))&&(!s.end||now<launchDate(s.end)))));
}
