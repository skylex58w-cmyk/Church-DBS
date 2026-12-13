const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api/v1";
export const API_BASE_URL = configuredApiUrl.replace(/\/$/, "");

export type ApiEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: unknown };
};

export type AuthTokenResponse = {
  token: string;
  tokenType: "Bearer";
  expiresIn: string;
  refreshTokenExpiresIn: number;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type SessionHandlers = { onToken: (token: string) => void; onExpired: () => void };
let sessionHandlers: SessionHandlers | null = null;
let latestAccessToken: string | null = null;
let refreshInFlight: Promise<AuthTokenResponse> | null = null;

export function configureSession(handlers: SessionHandlers | null) {
  sessionHandlers = handlers;
}

export function rememberAccessToken(token: string | null) {
  latestAccessToken = token;
}

async function withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && "locks" in navigator) {
    return navigator.locks.request("chms-session-refresh", task) as Promise<T>;
  }
  return task();
}

export function refreshSession(): Promise<AuthTokenResponse> {
  if (refreshInFlight) return refreshInFlight;
  const attempt = withRefreshLock(() =>
    requestJson<AuthTokenResponse>("/auth/refresh", { method: "POST" }),
  );
  refreshInFlight = attempt;
  const clear = () => {
    if (refreshInFlight === attempt) refreshInFlight = null;
  };
  attempt.then(clear, clear);
  return attempt;
}

function errorMessage(payload: ApiEnvelope<unknown> | null, status: number): string {
  const message = payload?.error?.message;
  if (typeof message === "string" && message) return message;
  if (Array.isArray(message)) {
    const details = message.map((item: unknown) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const value = item as { msg?: unknown; path?: unknown };
        if (typeof value.msg === "string") {
          return typeof value.path === "string" && value.path ? value.path + ": " + value.msg : value.msg;
        }
      }
      return "";
    }).filter(Boolean);
    if (details.length) return details.join("; ");
  }
  return "Request failed (" + status + ")";
}

async function requestJson<T>(path: string, init: RequestInit, accessToken?: string | null): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", "Bearer " + accessToken);

  const response = await fetch(API_BASE_URL + path, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null) as ApiEnvelope<T> | null;
  if (!response.ok || !payload?.success || payload.data === undefined) {
    throw new ApiError(errorMessage(payload, response.status), response.status, payload?.error?.code);
  }
  return payload.data;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string | null,
): Promise<T> {
  try {
    return await requestJson<T>(path, init, accessToken);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !accessToken) throw error;

    let nextToken: string;
    if (latestAccessToken && latestAccessToken !== accessToken) {
      nextToken = latestAccessToken;
    } else {
      try {
        const session = await refreshSession();
        nextToken = session.token;
        sessionHandlers?.onToken(session.token);
      } catch {
        sessionHandlers?.onExpired();
        throw new ApiError("Your session has expired. Please sign in again.", 401);
      }
    }
    return requestJson<T>(path, init, nextToken);
  }
}
