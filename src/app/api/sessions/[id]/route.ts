import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isSupabaseConfigured,
  loadSessionFromSupabase,
  saveSessionToSupabase,
} from "@/lib/persistence/supabase-adapter";
import type { AnalysisSession, ApiErrorPayload } from "@/lib/types";

const SESSION_COOKIE_PREFIX = "ft_sess_";

async function extractSessionToken(
  request: Request,
  sessionId: string
): Promise<string | null> {
  const headerToken = request.headers.get("x-session-token")?.trim();
  if (headerToken) return headerToken;
  const cookieStore = await cookies();
  return cookieStore.get(`${SESSION_COOKIE_PREFIX}${sessionId}`)?.value ?? null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    const payload: ApiErrorPayload = {
      error: {
        code: "PERSISTENCE_UNAVAILABLE",
        message: "Supabase persistence is not configured on this deployment.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 503 });
  }

  const token = await extractSessionToken(request, id);
  if (!token) {
    const payload: ApiErrorPayload = {
      error: {
        code: "UNAUTHORIZED_SESSION",
        message: "Missing session token for this analysis session.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 401 });
  }

  const result = await loadSessionFromSupabase(id, token);
  if (result.unauthorized) {
    const payload: ApiErrorPayload = {
      error: {
        code: "UNAUTHORIZED_SESSION",
        message: "Invalid session token.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 403 });
  }
  if (!result.session) {
    const payload: ApiErrorPayload = {
      error: {
        code: "NOT_FOUND",
        message: "Analysis session not found.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 404 });
  }

  return NextResponse.json({ session: result.session });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ saved: false, mode: "local_browser" });
  }

  const token = await extractSessionToken(request, id);
  if (!token) {
    const payload: ApiErrorPayload = {
      error: {
        code: "UNAUTHORIZED_SESSION",
        message: "Missing session token.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 401 });
  }

  let body: { session?: AnalysisSession };
  try {
    body = (await request.json()) as { session?: AnalysisSession };
  } catch {
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid JSON.", retryable: false } },
      { status: 400 }
    );
  }

  if (!body.session || body.session.id !== id) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Session ID mismatch.",
          retryable: false,
        },
      },
      { status: 400 }
    );
  }

  const result = await saveSessionToSupabase(body.session, token);
  if (!result.saved) {
    return NextResponse.json(
      {
        saved: false,
        error: result.error,
      },
      { status: result.error === "Unauthorized session token" ? 403 : 500 }
    );
  }

  return NextResponse.json({ saved: true, mode: "supabase" });
}
