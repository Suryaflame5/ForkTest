import { NextResponse } from "next/server";
import {
  GeminiPipelineError,
  isGeminiConfigured,
  runRetestOperation,
} from "@/lib/ai/gemini-client";
import { RetestRequestSchema } from "@/lib/schemas";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limiter";
import type { ApiErrorPayload, InterpretationFork } from "@/lib/types";

export const maxDuration = 45;

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rate = checkRateLimit(clientIp, "retest");
  if (!rate.allowed) {
    const payload: ApiErrorPayload = {
      error: {
        code: "RATE_LIMITED",
        message: `Too many retest requests. Retry in ${rate.retryAfterSec}s.`,
        retryable: true,
      },
    };
    return NextResponse.json(payload, {
      status: 429,
      headers: { "Retry-After": String(rate.retryAfterSec) },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const payload: ApiErrorPayload = {
      error: {
        code: "VALIDATION_ERROR",
        message: "Request body must be valid JSON.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  const parsed = RetestRequestSchema.safeParse(body);
  if (!parsed.success) {
    const payload: ApiErrorPayload = {
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message || "Invalid retest payload.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  // Sample mode or missing Gemini key: return deterministic-only retest signal honestly.
  if (parsed.data.mode === "sample" || !isGeminiConfigured()) {
    return NextResponse.json({
      usedAi: false,
      warning:
        parsed.data.mode === "live_ai" && !isGeminiConfigured()
          ? "GEMINI_API_KEY is not configured, so only deterministic state reconciliation ran."
          : null,
      summary:
        parsed.data.mode === "sample"
          ? "Sample mode: deterministic retest reconciled dependencies, history, and follow-up rules."
          : "Deterministic retest completed.",
      reopenForkIds: [],
      newFollowupForks: [],
    });
  }

  try {
    const result = await runRetestOperation({
      originalRequest: parsed.data.originalRequest,
      decidedFork: parsed.data.decidedFork,
      otherForks: parsed.data.otherForks,
      confirmedClaims: parsed.data.confirmedClaims,
    });

    const newFollowupForks: InterpretationFork[] = result.newFollowupForks.map(
      (nf, idx) => {
        const forkId = `FRK-R${Date.now().toString(36).slice(-3).toUpperCase()}${idx + 1}`;
        return {
          id: forkId,
          title: nf.title,
          sourcePhrase: nf.sourcePhrase,
          charStart: null,
          charEnd: null,
          quoteVerified: false,
          linkedClaimId: null,
          kind: "unclear",
          readings: nf.readings.map((r) => ({
            id: r.id,
            label: r.label,
            summary: r.summary,
            assumption: r.assumption,
            isDiscarded: Boolean(r.isDiscarded),
            discardReason: r.discardReason ?? null,
            mergedFromIds: [],
            dimensions: { ...r.dimensions },
            status: r.isDiscarded ? "rejected" : "proposed",
            rejectedReason: null,
          })),
          mergedNotes: [],
          scenarios: nf.scenarios.map((sc, sIdx) => ({
            id: `SCN-${forkId}-${sIdx + 1}`,
            situation: sc.situation,
            expectedByReading: { ...sc.expectedByReading },
            distinguishes: false,
            differsBetween: [],
          })),
          differingDimensions: [],
          dependsOnForkIds: [parsed.data.decidedFork.id],
          dependentForkIds: [],
          priority: { D: 0, K: 0, U: 1, score: 1, formula: "0 + 2×0 + 1 = 1" },
          clientQuestion: nf.clientQuestion,
          status: "open",
          selectedReadingId: null,
          customAnswerText: null,
          clientReply: null,
          clientReplyAt: null,
          reopenedReason: null,
          origin: "retest_followup",
          parentDecisionId: null,
        };
      }
    );

    return NextResponse.json({
      usedAi: true,
      warning: null,
      summary: result.summary,
      reopenForkIds: result.reopenForkIds,
      newFollowupForks,
    });
  } catch (err) {
    const message =
      err instanceof GeminiPipelineError
        ? err.message
        : "AI retest pass could not complete.";
    return NextResponse.json({
      usedAi: false,
      warning: `${message} Your decision was saved with deterministic dependency updates only.`,
      summary:
        "Decision recorded. Automated AI contradiction check could not run; please double-check related decisions manually.",
      reopenForkIds: [],
      newFollowupForks: [],
    });
  }
}
