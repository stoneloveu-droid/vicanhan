import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence,
         browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup as popup, linkWithPopup as link,
         signInAnonymously, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, onSnapshot as listen, runTransaction, getDoc }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ⚠️  BẢO MẬT: Sau khi deploy, vào Firebase Console:
//   1. Project Settings > API key > HTTP referrers → chỉ cho phép domain của bạn
//   2. Firestore Security Rules:
//      rules_version = '2';
//      service cloud.firestore {
//        match /databases/{database}/documents {
//          match /users/{uid} { allow read, write: if request.auth != null && request.auth.uid == uid; }
//        }
//      }
const firebaseConfig = {
  apiKey: "AIzaSyA1Pde18_aLXilbvs1Q0fWbVtcApkAdJcs",
  authDomain: "vicuatoi.firebaseapp.com",
  projectId: "vicuatoi",
  storageBucket: "vicuatoi.firebasestorage.app",
  messagingSenderId: "490747827741",
  appId: "1:490747827741:web:ea97898cec463d3d6f18f4"
};

const fbApp = initializeApp(firebaseConfig);
// Keep Firebase 10.12's full persistence order. This app uses popup flows only:
// don't load the mobile OAuth iframe on every returning visit.
const auth = initializeAuth(fbApp,{
  persistence:[indexedDBLocalPersistence,browserLocalPersistence,browserSessionPersistence]
});
const signInWithPopup=(auth,provider)=>popup(auth,provider,browserPopupRedirectResolver);
const linkWithPopup=(user,provider)=>link(user,provider,browserPopupRedirectResolver);
const db    = getFirestore(fbApp);

// The first server reply may differ from a cache event only in metadata.
// An offline cache miss is not confirmation that the user has a new wallet.
function onSnapshot(ref,next,error){
  return listen(ref,{includeMetadataChanges:true},snap=>{
    if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)next(snap);
  },error);
}

export { auth, db, doc, onSnapshot, runTransaction, getDoc, GoogleAuthProvider, signInWithPopup, linkWithPopup, signInAnonymously, onAuthStateChanged, signOut };
