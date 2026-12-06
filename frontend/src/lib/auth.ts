// Sign up, sign in and token refresh against Amazon Cognito's public JSON API.
// Passwords go only to Cognito over TLS; this app never stores them.

import { config } from "./config";
import type { User } from "./types";

const STORAGE_KEY = "switchback.session";
const REFRESH_MARGIN_MS = 60_000;

type Session = {
  idToken: string;
  refreshToken: string;
  expiresAt: number;
};

type CognitoError = { __type?: string; message?: string };

export class AuthError extends Error {}

const FRIENDLY: Record<string, string> = {
  UsernameExistsException: "An account with this email already exists. Sign in instead.",
  NotAuthorizedException: "The email or password is incorrect.",
  UserNotFoundException: "The email or password is incorrect.",
  InvalidPasswordException:
    "Use at least 8 characters, with at least one lowercase letter and one number.",
  InvalidParameterException: "Check the email address and try again.",
  TooManyRequestsException: "Too many attempts. Wait a minute, then try again.",
  LimitExceededException: "Too many attempts. Wait a minute, then try again.",
};

async function cognito<T>(action: string, body: Record<string, unknown>): Promise<T> {
  if (!config.cognitoClientId) {
    throw new AuthError("Sign in is not configured. Set NEXT_PUBLIC_COGNITO_CLIENT_ID.");
  }
  let response: Response;
  try {
    response = await fetch(config.cognitoEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": `AWSCognitoIdentityProviderService.${action}`,
      },
      body: JSON.stringify({ ClientId: config.cognitoClientId, ...body }),
    });
  } catch {
    throw new AuthError("Could not reach the sign-in service. Check your connection and try again.");
  }
  const data = (await response.json().catch(() => ({}))) as T & CognitoError;
  if (!response.ok) {
    const kind = (data.__type || "").split("#").pop() || "";
    throw new AuthError(FRIENDLY[kind] || data.message || "Sign in failed. Try again.");
  }
  return data;
}

function decodeClaims(token: string): Record<string, unknown> {
  const payload = token.split(".")[1] || "";
  const binary = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
}

export function userFromToken(token: string): User | null {
  try {
    const claims = decodeClaims(token);
    if (typeof claims.sub !== "string") return null;
    return {
      sub: claims.sub,
      email: typeof claims.email === "string" ? claims.email : "",
      name: typeof claims.name === "string" ? claims.name : "",
    };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ session store

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedUser: User | null = null;

function readSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function writeSession(session: Session | null): void {
  if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  else window.localStorage.removeItem(STORAGE_KEY);
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Snapshot for useSyncExternalStore: the same object until the session changes. */
export function currentUser(): User | null {
  const raw = typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const session = readSession();
    cachedUser = session ? userFromToken(session.idToken) : null;
  }
  return cachedUser;
}

function sessionFrom(result: AuthResult, refreshToken: string): Session {
  return {
    idToken: result.IdToken,
    refreshToken: result.RefreshToken || refreshToken,
    expiresAt: Date.now() + result.ExpiresIn * 1000,
  };
}

type AuthResult = { IdToken: string; RefreshToken?: string; ExpiresIn: number };

// ------------------------------------------------------------------ actions

export async function signIn(email: string, password: string): Promise<User> {
  const data = await cognito<{ AuthenticationResult?: AuthResult }>("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    AuthParameters: { USERNAME: email.trim().toLowerCase(), PASSWORD: password },
  });
  if (!data.AuthenticationResult) {
    throw new AuthError("This account needs another sign-in step that the demo does not support.");
  }
  const session = sessionFrom(data.AuthenticationResult, "");
  writeSession(session);
  const user = userFromToken(session.idToken);
  if (!user) throw new AuthError("Sign in returned an unreadable token. Try again.");
  return user;
}

export async function signUp(name: string, email: string, password: string): Promise<User> {
  await cognito("SignUp", {
    Username: email.trim().toLowerCase(),
    Password: password,
    UserAttributes: [
      { Name: "email", Value: email.trim().toLowerCase() },
      { Name: "name", Value: name.trim() },
    ],
  });
  // The pool's pre-sign-up trigger confirms new accounts, so sign in straight away.
  return signIn(email, password);
}

export function signOut(): void {
  writeSession(null);
}

let refreshing: Promise<string | null> | null = null;

/** A valid ID token for the API, refreshed when close to expiry. Null when signed out. */
export async function getIdToken(): Promise<string | null> {
  const session = readSession();
  if (!session) return null;
  if (session.expiresAt - REFRESH_MARGIN_MS > Date.now()) return session.idToken;
  if (!session.refreshToken) {
    writeSession(null);
    return null;
  }
  refreshing ??= cognito<{ AuthenticationResult?: AuthResult }>("InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH",
    AuthParameters: { REFRESH_TOKEN: session.refreshToken },
  })
    .then((data) => {
      if (!data.AuthenticationResult) throw new AuthError("Refresh failed");
      const next = sessionFrom(data.AuthenticationResult, session.refreshToken);
      writeSession(next);
      return next.idToken;
    })
    .catch(() => {
      writeSession(null);
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}
