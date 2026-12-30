// Keep optional public reads from blocking interactive pages on weak networks.
export async function fetchPublicDocument(path,{timeoutMs=8000,fetcher=globalThis.fetch}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  const response=await fetcher('https://firestore.googleapis.com/v1/projects/maths-pathshala/databases/(default)/documents/'+path,{cache:'no-store',signal:controller.signal});
  return {response,body:await response.json()};
 }finally{clearTimeout(timer);}
}
