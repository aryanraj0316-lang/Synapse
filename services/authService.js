// services/authService.js
import { auth, db } from '../firebase';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword 
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';

// SIGN UP
export const signUp = async ({ email, password, name, role }) => {
  // 1. Create the user inside Firebase Auth
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const uid = cred.user.uid;

  // 2. Save the user info inside Firestore
  await setDoc(doc(db, 'users', uid), {
    name: name || '',
    email,
    role, // 'user' or 'monitor'
    monitorId: null,
    expoPushToken: null,
    createdAt: Date.now()
  });

  return cred.user;
};

// SIGN IN
export const signIn = async ({ email, password }) => {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
};
