import { initializeApp, getApps } from "firebase/app";
import { getDatabase } from "firebase/database";
import { ENV } from "../env";

// Firebase web config is public by design (same values the website ships). Only the Realtime Database is used,
// for the rider's live position. No Firebase secret lives in the app.
let app = null;

export const getRealtimeDb = () => {
  const apiKey = ENV.FIREBASE_API_KEY;
  const projectId = ENV.FIREBASE_PROJECT_ID;
  if (!apiKey || !projectId) return null;
  if (!app) {
    app =
      getApps()[0] ||
      initializeApp({
        apiKey,
        authDomain: ENV.FIREBASE_AUTH_DOMAIN,
        databaseURL: ENV.FIREBASE_DATABASE_URL || `https://${projectId}-default-rtdb.firebaseio.com`,
        projectId,
        storageBucket: ENV.FIREBASE_STORAGE_BUCKET,
        messagingSenderId: ENV.FIREBASE_MESSAGING_SENDER_ID,
        appId: ENV.FIREBASE_APP_ID,
      });
  }
  return getDatabase(app);
};
