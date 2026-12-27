import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

type ServiceAccountJson = {
  project_id?: string;
  projectId?: string;
  client_email?: string;
  clientEmail?: string;
  private_key?: string;
  privateKey?: string;
};

type JoseModule = typeof import("jose");
type FirebaseJwks = ReturnType<JoseModule["createRemoteJWKSet"]>;

export class AuthError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

const FIREBASE_ID_TOKEN_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

let firebaseIdTokenJwks: FirebaseJwks | null = null;

const normalizePrivateKey = (value?: string) => value?.replace(/\\n/g, "\n");

const parseServiceAccountJson = () => {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) {
    return null;
  }

  return JSON.parse(serviceAccountJson) as ServiceAccountJson;
};

const getCredential = () => {
  const parsed = parseServiceAccountJson();

  if (parsed) {
    return cert({
      projectId: parsed.project_id || parsed.projectId,
      clientEmail: parsed.client_email || parsed.clientEmail,
      privateKey: normalizePrivateKey(parsed.private_key || parsed.privateKey),
    });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY);

  if (projectId && clientEmail && privateKey) {
    return cert({ projectId, clientEmail, privateKey });
  }

  return applicationDefault();
};

const getAdminApp = () => {
  if (getApps().length > 0) {
    return getApps()[0];
  }

  return initializeApp({
    credential: getCredential(),
  });
};

export const getAdminDb = () => getFirestore(getAdminApp());

const getFirebaseProjectId = () => {
  const serviceAccount = parseServiceAccountJson();
  const serviceAccountProjectId = serviceAccount?.project_id || serviceAccount?.projectId;
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    serviceAccountProjectId;

  if (!projectId) {
    throw new Error("Firebase project id is required");
  }

  return projectId;
};

const getFirebaseIdTokenJwks = async () => {
  if (firebaseIdTokenJwks) {
    return firebaseIdTokenJwks;
  }

  const { createRemoteJWKSet } = await import("jose");
  firebaseIdTokenJwks = createRemoteJWKSet(new URL(FIREBASE_ID_TOKEN_JWKS_URL));
  return firebaseIdTokenJwks;
};

const getBearerToken = (authorization: string | null) => {
  if (!authorization?.startsWith("Bearer ")) {
    throw new AuthError(401, "Authentication token is required");
  }

  const token = authorization.slice("Bearer ".length).trim();
  if (!token) {
    throw new AuthError(401, "Authentication token is required");
  }

  return token;
};

const verifyFirebaseIdToken = async (token: string) => {
  try {
    const projectId = getFirebaseProjectId();
    const { jwtVerify } = await import("jose");
    const { payload } = await jwtVerify(token, await getFirebaseIdTokenJwks(), {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    });

    const uid = typeof payload.sub === "string" ? payload.sub : null;
    if (!uid || uid.length > 128) {
      throw new Error("Invalid Firebase user id");
    }

    return {
      uid,
      email: typeof payload.email === "string" ? payload.email : null,
      payload,
    };
  } catch {
    throw new AuthError(401, "Invalid authentication token");
  }
};

export const requireActiveUser = async (authorization: string | null) => {
  const token = getBearerToken(authorization);
  const decodedToken = await verifyFirebaseIdToken(token);

  const userDoc = await getAdminDb().collection("users").doc(decodedToken.uid).get();
  const userData = userDoc.data();

  if (!userDoc.exists || !userData?.isActive) {
    throw new AuthError(403, "User is not active");
  }

  return {
    uid: decodedToken.uid,
    email: decodedToken.email || null,
    profile: userData,
  };
};

export const requireActiveAdmin = async (authorization: string | null) => {
  const user = await requireActiveUser(authorization);

  if (user.profile.role !== "admin") {
    throw new AuthError(403, "Admin role is required");
  }

  return user;
};
