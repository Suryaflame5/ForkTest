import type { AnalysisSession } from "@/lib/types";

const SESSION_KEY = "forktest:active-session:v1";
const TOKEN_KEY = "forktest:active-token:v1";

/**
 * Isolated browser persistence adapter used when Supabase is not configured,
 * and as a fast local draft cache alongside Supabase.
 */
export function saveLocalSession(
  session: AnalysisSession,
  sessionToken?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    if (sessionToken) {
      window.sessionStorage.setItem(TOKEN_KEY, sessionToken);
    }
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export function loadLocalSession(): {
  session: AnalysisSession | null;
  sessionToken: string | null;
} {
  if (typeof window === "undefined") {
    return { session: null, sessionToken: null };
  }
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    const token = window.sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return { session: null, sessionToken: token };
    const parsed = JSON.parse(raw) as AnalysisSession;
    if (!parsed || typeof parsed.originalRequest !== "string" || !parsed.id) {
      return { session: null, sessionToken: token };
    }
    return { session: parsed, sessionToken: token };
  } catch {
    return { session: null, sessionToken: null };
  }
}

export function clearLocalSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore cleanly.
  }
}
