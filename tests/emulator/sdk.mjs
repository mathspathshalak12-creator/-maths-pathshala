import {initializeApp as init} from 'firebase/app';
import {getFirestore as get,connectFirestoreEmulator} from 'firebase/firestore';
export * from 'firebase/firestore';
const app=init({projectId:'demo-pathshala',apiKey:'demo',appId:'demo'});
const db=get(app);
const admin=location.pathname.includes('test-panel');
const user=admin?{uid:'owner',email:'owner@example.org'}:{uid:'demo',email:'demo@example.org'};
connectFirestoreEmulator(db,'127.0.0.1',8879,{mockUserToken:{sub:user.uid,email:user.email}});
export const initializeApp=()=>app,getFirestore=()=>db,getAuth=()=>({currentUser:user}),onAuthStateChanged=(_,fn)=>fn(user);
