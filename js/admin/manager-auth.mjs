import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth, onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
  const firebaseConfig = {
    apiKey: "AIzaSyB3fzWzwiTxHJi1M3OQI3hgZJpi6lq-eww",
    authDomain: "maths-pathshala.firebaseapp.com",
    projectId: "maths-pathshala",
    storageBucket: "maths-pathshala.firebasestorage.app",
    messagingSenderId: "848136078985",
    appId: "1:848136078985:web:385a3d6602550de113e858",
    measurementId: "G-T8T96LLPQZ"
  };


import {getFirestore,doc,collection,getDocsFromServer,getDocFromServer,runTransaction} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
const app=initializeApp(firebaseConfig,'MathsPathshalaAdmin');
const db=getFirestore(app);
const ref=doc(db,'siteSettings','services');
let active=false;
const auth=getAuth(app);
const isOwner=user=>user?.email?.toLowerCase()==='mathspathshala.k12@gmail.com';
onAuthStateChanged(auth,async user=>{
  if(!isOwner(user)){
    if(active){document.querySelector('main').hidden=true;document.querySelector('#access').hidden=false;location.reload();}
    document.querySelector('#session').textContent='Sign in as the website admin first.';
    return;
  }
  active=true;
  try {
    const [{mount},snapshot,response]=await Promise.all([import('./manager.mjs?v=10'),getDocFromServer(ref),fetch('index.html',{cache:'no-store'})]);
    if(!response.ok) throw Error('Homepage could not load.');
    const stillOwner=()=>isOwner(auth.currentUser)&&auth.currentUser.uid===user.uid;
    if(!stillOwner())return;
    const read=s=>s.exists()?s.data():{};
    const html=await response.text();
    if(!stillOwner())return;
    await mount(html,read(snapshot), (version,draft,previous)=>
      runTransaction(db,async tx=>{
        if(!stillOwner())throw Error('Admin session changed. Sign in again.');
        const current=read(await tx.get(ref));
        if(!stillOwner())throw Error('Admin session changed. Sign in again.');
        if((current.version||0)!==version) throw Error('Another tab published changes. Reload before editing.');
        tx.set(ref,{...current,...draft,previous,version:version+1,updatedAt:Date.now()});
      }),async()=>{
        if(!stillOwner())throw Error('Admin session changed.');
        const [batchResult,statsResult]=await Promise.allSettled([getDocsFromServer(collection(db,'batches')),getDocFromServer(doc(db,'stats','public'))]);
        if(!stillOwner())throw Error('Admin session changed.');
        const known=batchResult.status==='fulfilled'&&!batchResult.value.metadata?.fromCache&&!batchResult.value.metadata?.hasPendingWrites;
        const batches=known?batchResult.value.docs.map(d=>{const b=d.data();return {id:d.id,name:String(b.name||''),class:b.class||'',intro:b.intro||'',launchTitle:b.launchTitle||'',launchSubtitle:b.launchSubtitle||'',photoUrl:b.photoUrl||'',baseFee:b.baseFee,offerPercent:b.offerPercent,launchActive:!!b.launchActive,capacity:b.capacity,timing:b.timing||''};}).filter(b=>b.name):[];
        const raw=statsResult.status==='fulfilled'&&statsResult.value.exists()?statsResult.value.data():{};
        const stamp=raw.updatedAt?.toDate?.()?.toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})||'';
        const stats=raw.seatCountVerified===true&&Array.isArray(raw.batchStats)?raw.batchStats:[];
        const popupStats=Array.isArray(raw.batchStats)?raw.batchStats.filter(b=>b?.launchActive&&b.name):[];
        return {known,batches,stats,stamp,popupStats};
      });
    if(!stillOwner())return;
    document.querySelector('#access').hidden=true;
    document.querySelector('main').hidden=false;
  } catch(error){
    document.querySelector('#session').textContent='Unable to open settings. '+error.message+' Refresh to retry.';
  }
});
