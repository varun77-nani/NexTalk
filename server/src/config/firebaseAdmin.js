import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import ApiError from "../utils/ApiError.js";
import { env } from "./env.js";

let firebaseAuth;

export function getFirebaseAuth() {
  if (!env.firebaseProjectId || !env.firebaseServiceAccountJson) {
    throw new ApiError(503, "Google sign-in is not configured on the server");
  }
  if (firebaseAuth) return firebaseAuth;

  const serviceAccount = JSON.parse(env.firebaseServiceAccountJson);
  if (serviceAccount.project_id !== env.firebaseProjectId) {
    throw new Error("Firebase service account project does not match configuration");
  }
  const app =
    getApps().find((existingApp) => existingApp.name === "nextalk") ||
    initializeApp(
      {
        credential: cert(serviceAccount),
        projectId: env.firebaseProjectId,
      },
      "nextalk",
    );
  firebaseAuth = getAuth(app);
  return firebaseAuth;
}
