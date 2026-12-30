// Shared validation for both admin input and public cache (including legacy records).
const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{11}$/.test(value)?value:'';
export function extractYouTubeId(value){
  const raw=typeof value==='string'?value.trim():'';
  if(validId(raw))return raw;
  try{
    const url=new URL(raw);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return '';
    const host=url.hostname.toLowerCase();
    const parts=url.pathname.split('/').filter(Boolean);
    if(host==='youtu.be')return validId(parts[0]);
    if(!['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host))return '';
    if(url.pathname==='/watch')return validId(url.searchParams.get('v'));
    if(['embed','shorts','live','v'].includes(parts[0]))return validId(parts[1]);
  }catch{}
  return '';
}
export function nextPublicVideos(newVideo,previous){
  const out=[],seen=new Set();
  for(const video of [newVideo,...(Array.isArray(previous)?previous:[])]){
    const id=typeof video==='string'?extractYouTubeId(video):[video?.videoId,video?.id,video?.youtubeId,video?.video_id,video?.url,video?.link,video?.videoUrl].map(extractYouTubeId).find(Boolean);
    if(!id||seen.has(id))continue;
    seen.add(id);
    out.push({videoId:id,title:String(video?.title||video?.name||''),description:String(video?.description||video?.desc||'')});
    if(out.length===2)break;
  }
  return out;
}
