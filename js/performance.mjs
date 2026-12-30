// Read coalescing is intentionally in-flight only: retries always use fresh data.
export function withDeadline(work, timeoutMs=7000, message='Request timed out'){
  let timer;
  return Promise.race([
    Promise.resolve().then(work),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),timeoutMs);})
  ]).finally(()=>clearTimeout(timer));
}
export function shareInFlight(read,{timeoutMs=7000}={}){
  let pending;
  return ()=>pending||(pending=withDeadline(read,timeoutMs).finally(()=>{pending=undefined;}));
}
export function createChartLoader({document,hasChart,timeoutMs=10000}){
  let pending;
  return ()=>{
    if(hasChart())return Promise.resolve();
    if(pending)return pending;
    let script,timer;
    pending=new Promise((resolve,reject)=>{
      script=document.createElement('script');
      script.src='https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.0/chart.umd.min.js';
      script.async=true;
      script.onload=()=>hasChart()?resolve():reject(new Error('Chart library unavailable'));
      script.onerror=()=>reject(new Error('Chart library could not load'));
      timer=setTimeout(()=>reject(new Error('Chart library timed out')),timeoutMs);
      document.head.append(script);
    }).catch(error=>{script?.remove();throw error;}).finally(()=>{
      clearTimeout(timer);
      if(script){script.onload=null;script.onerror=null;}
      pending=undefined;
    });
    return pending;
  };
}
let chartLoader;
export function loadChart(){
  chartLoader??=createChartLoader({document:globalThis.document,hasChart:()=>typeof globalThis.Chart!=='undefined'});
  return chartLoader();
}
