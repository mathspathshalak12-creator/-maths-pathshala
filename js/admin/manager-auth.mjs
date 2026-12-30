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


import {getFirestore,doc,getDocFromServer,runTransaction} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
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
    const [{mount},snapshot,response]=await Promise.all([import('./manager.mjs?v=5'),getDocFromServer(ref),fetch('index.html',{cache:'no-store'})]);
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
      }));
    if(!stillOwner())return;
    document.querySelector('#access').hidden=true;
    document.querySelector('main').hidden=false;
  } catch(error){
    document.querySelector('#session').textContent='Unable to open settings. '+error.message+' Refresh to retry.';
  }
});
