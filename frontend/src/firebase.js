// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAv5_JSmae3nMFUexZ72vtmEeKuJjg6eng",
  authDomain: "mih-cymonic.firebaseapp.com",
  projectId: "mih-cymonic",
  storageBucket: "mih-cymonic.firebasestorage.app",
  messagingSenderId: "477003495598",
  appId: "1:477003495598:web:7bd3f8b7c90bd452fd553f"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);