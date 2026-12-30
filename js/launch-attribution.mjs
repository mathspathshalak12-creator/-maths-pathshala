// Store bounded attribution inside fields already used by the admissions schema.
// Source/channel is advisory, not an authentication or payment proof.
export const CHANNELS=Object.freeze({card:'Homepage card',popup:'Launch popup',alert:'Announcement bar',notification:'Notification',detail:'Service details'});
export function normalizeChannel(value){return Object.hasOwn(CHANNELS,value)?value:'detail';}
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id);
export function withLaunchReference(value,launchId,channel){
 const original=String(value||'');
 if(!validId(launchId))return original;
 return original+(original?' | ':'')+'Launch ID: '+launchId+' | Launch channel: '+normalizeChannel(channel);
}
export function readLaunchReference(a){
 for(const field of [a.academicContext,a.concern]){
  const match=String(field||'').match(/(?:^| \| )Launch ID: ([A-Za-z0-9_-]{1,64})(?: \| Launch channel: (card|popup|alert|notification|detail))?$/);
  if(match)return {id:match[1],channel:match[2]||'unknown'};
 }
 return {id:'',channel:'direct'};
}
export function withChannel(href,channel){
 return href+(href.includes('?')?'&':'?')+'via='+encodeURIComponent(normalizeChannel(channel));
}
