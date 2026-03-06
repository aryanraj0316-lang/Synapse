// firebase.js
import { initializeApp } from "firebase/app"
import { getFirestore } from "firebase/firestore"
import { getAuth } from "firebase/auth"

const firebaseConfig = {
  apiKey: "AIzaSyCKxDtyKDwnQt6N4QtQFfcWblzSfURFjSs",
  authDomain: "studymonitor-f2fb9.firebaseapp.com",
  projectId: "studymonitor-f2fb9",
  storageBucket: "studymonitor-f2fb9.appspot.com",
  messagingSenderId: "297172064298",
  appId: "1:297172064298:web:c308d87d277456bdcc8b53",
  measurementId: "G-2PMXYVKWFT"
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);
