import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  GeminiPipelineError,
  PROMPT_VERSION,
  getGeminiModelName,
  runExtractionOperation,
  runForkGenerationOperation,
  runSupportAssessmentOperation,
} from "@/lib/ai/gemini-client";
import { buildDeliverablesFromSession } from "@/lib/engine/brief-renderer";
import { runForkComparison } from "@/lib/engine/comparator";
import { buildEssentialsChecklist } from "@/lib/engine/essentials-checklist";
import { recomputeForkPriorities } from "@/lib/engine/prioritiser";
import {
  extractEnclosingSentence,
  normalizeRequestText,
  verifyQuoteInText,
} from "@/lib/engine/quote-gate";
import { applySupportGate, detectRiskFlags } from "@/lib/engine/risk-flags";
import {
  isSupabaseConfigured,
  saveSessionToSupabase,
} from "@/lib/persistence/supabase-adapter";
import { AnalyzeRequestSchema } from "@/lib/schemas";
import {
  checkRateLimit,
  generateSessionToken,
  getClientIp,
} from "@/lib/security/rate-limiter";
import type {
  AnalysisSession,
  ApiErrorPayload,
  InterpretationFork,
  RequirementClaim,
} from "@/lib/types";

export const maxDuration = 60;

const SESSION_COOKIE_PREFIX = "ft_sess_";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rate = checkRateLimit(clientIp, "analyze");
  if (!rate.allowed) {
    const payload: ApiErrorPayload = {
      error: {
        code: "RATE_LIMITED",
        message: `Too many analysis requests. Please wait ${rate.retryAfterSec}s before trying again.`,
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

  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    const payload: ApiErrorPayload = {
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message || "Invalid request payload.",
        retryable: false,
      },
    };
    return NextResponse.json(payload, { status: 400 });
  }

  const startedAt = Date.now();
  const originalRequest = normalizeRequestText(parsed.data.requestText).trim();
  const warnings: string[] = [];

  try {
    // Stage 1: AI Call 1 — Requirement Extraction
    const extraction = await runExtractionOperation(originalRequest);

    // Stage 2: Deterministic Quote Gate (exact substring verification)
    const verifiedQuotes = extraction.claims.map((c, idx) => {
      const qc = verifyQuoteInText(originalRequest, c.exactQuote);
      const enclosingSentence = extractEnclosingSentence(
        originalRequest,
        qc.charStart,
        qc.charEnd
      );
      return { idx, claim: c, qc, enclosingSentence };
    });

    // Stage 3: AI Call 2 — Support Assessment (second independent pass)
    const supportByIdx = new Map<
      number,
      { verdict: "supports" | "partly" | "unsure" | "not_run"; reason: string }
    >();
    try {
      const supportResp = await runSupportAssessmentOperation(
        verifiedQuotes.map((vq) => ({
          claimIndex: vq.idx,
          description: vq.claim.description,
          exactQuote: vq.claim.exactQuote,
          enclosingSentence: vq.enclosingSentence,
        }))
      );
      for (const item of supportResp.assessments) {
        supportByIdx.set(item.claimIndex, {
          verdict: item.verdict,
          reason: item.reason,
        });
      }
    } catch (supportErr) {
      warnings.push(
        supportErr instanceof Error
          ? `Support-check pass did not complete (${supportErr.message}); doubtful claims were held for human review.`
          : "Support-check pass did not complete; claims were held for human review."
      );
    }

    const now = new Date().toISOString();

    // Stage 4: Deterministic Risk Flags + Gate Classification
    const claims: RequirementClaim[] = verifiedQuotes.map(
      ({ idx, claim, qc }) => {
        const support = supportByIdx.get(idx) ?? {
          verdict: "not_run" as const,
          reason: "Support check was not completed; requires human review.",
        };
        const riskFlags = detectRiskFlags({
          description: claim.description,
          exactQuote: claim.exactQuote,
          quoteCheck: qc,
          supportVerdict: support.verdict,
          proposedClassification: claim.proposedClassification,
        });
        const gate = applySupportGate(
          claim.proposedClassification,
          qc.verified,
          support.verdict,
          riskFlags
        );
        return {
          id: `CLM-${String(idx + 1).padStart(2, "0")}`,
          description: claim.description,
          exactQuote: claim.exactQuote,
          quoteVerified: qc.verified,
          charStart: qc.charStart,
          charEnd: qc.charEnd,
          matchCount: qc.matchCount,
          category: claim.category,
          proposedClassification: claim.proposedClassification,
          classification: gate.classification,
          confirmationSource: gate.confirmationSource,
          supportAssessment: support,
          riskFlags,
          uncertaintyReason:
            claim.uncertaintyReason ||
            (riskFlags.length > 0 ? riskFlags[0].detail : ""),
          origin: "request",
          linkedForkId: null,
          editedFrom: null,
          humanNote: null,
          createdAt: now,
          updatedAt: now,
        };
      }
    );

    // Stage 5: AI Call 3 — Interpretation Fork Generation for ambiguous / doubtful items
    const unclearCandidates = claims.filter(
      (c) =>
        c.classification === "unclear" ||
        (c.classification === "needs_check" && c.quoteVerified)
    );

    let forks: InterpretationFork[] = [];
    if (unclearCandidates.length > 0) {
      try {
        const forkResp = await runForkGenerationOperation(
          originalRequest,
          unclearCandidates.map((c) => ({
            description: c.description,
            exactQuote: c.exactQuote,
            uncertaintyReason: c.uncertaintyReason || c.supportAssessment.reason,
          }))
        );

        forks = forkResp.forks.map((af, idx) => {
          const forkId = `FRK-${String(idx + 1).padStart(2, "0")}`;
          const qc = verifyQuoteInText(originalRequest, af.sourcePhrase);
          const matchedClaim = claims.find(
            (c) =>
              c.exactQuote === af.linkedClaimQuote ||
              c.exactQuote === af.sourcePhrase ||
              (af.sourcePhrase && c.exactQuote.includes(af.sourcePhrase))
          );

          const rawFork: InterpretationFork = {
            id: forkId,
            title: af.title,
            sourcePhrase: af.sourcePhrase,
            charStart: qc.charStart,
            charEnd: qc.charEnd,
            quoteVerified: qc.verified,
            linkedClaimId: matchedClaim?.id ?? null,
            kind: af.kind,
            readings: af.readings.map((r) => ({
              id: r.id,
              label: r.label,
              summary: r.summary,
              assumption: r.assumption,
              isDiscarded: Boolean(r.isDiscarded),
              discardReason: r.discardReason ?? null,
              mergedFromIds: [],
              dimensions: { ...r.dimensions },
              status: r.isDiscarded ? "rejected" : "proposed",
              rejectedReason: r.isDiscarded ? (r.discardReason ?? null) : null,
            })),
            mergedNotes: [],
            scenarios: af.scenarios.map((sc, sIdx) => ({
              id: `SCN-${forkId}-${sIdx + 1}`,
              situation: sc.situation,
              expectedByReading: { ...sc.expectedByReading },
              distinguishes: false,
              differsBetween: [],
            })),
            differingDimensions: [],
            dependsOnForkIds: af.dependsOnForkIds ?? [],
            dependentForkIds: [],
            priority: { D: 0, K: 0, U: 1, score: 1, formula: "0 + 2×0 + 1 = 1" },
            clientQuestion: af.clientQuestion,
            status: "open",
            selectedReadingId: null,
            customAnswerText: null,
            clientReply: null,
            clientReplyAt: null,
            reopenedReason: null,
            origin: "extraction",
            parentDecisionId: null,
          };

          if (matchedClaim && !matchedClaim.linkedForkId) {
            matchedClaim.linkedForkId = forkId;
          }

          return runForkComparison(rawFork);
        });
      } catch (forkErr) {
        warnings.push(
          forkErr instanceof Error
            ? `Interpretation fork generation failed (${forkErr.message}). Claims and missing essentials are still shown.`
            : "Interpretation fork generation failed."
        );
      }
    }

    // Recompute priorities deterministically: P = D + 2K + U
    const prioritisedForks = recomputeForkPriorities(forks);
    const missingItems = buildEssentialsChecklist(originalRequest, claims);

    const sessionId = `ft-${crypto.randomUUID().slice(0, 12)}`;
    const sessionToken = generateSessionToken();
    const durationMs = Date.now() - startedAt;
    const supabaseEnabled = isSupabaseConfigured();

    const session: AnalysisSession = {
      id: sessionId,
      title: parsed.data.title?.trim() || extraction.suggestedTitle,
      originalRequest,
      mode: "live_ai",
      createdAt: now,
      updatedAt: now,
      meta: {
        model: getGeminiModelName(),
        promptVersion: PROMPT_VERSION,
        warnings,
        retestCount: 0,
        extractionDurationMs: durationMs,
        persistenceMode: supabaseEnabled ? "supabase" : "local_browser",
      },
      claims,
      forks: prioritisedForks,
      missingItems,
      decisions: [],
      history: [
        {
          id: `HIS-${Date.now().toString(36)}-1`,
          seq: 1,
          timestamp: now,
          eventType: "request_submitted",
          targetType: "session",
          targetId: sessionId,
          targetLabel: "Original request preserved",
          previousState: "empty",
          newState: "submitted",
          evidence: `${originalRequest.length} characters stored verbatim`,
          actor: "human",
          actorLabel: "Reviewer",
        },
        {
          id: `HIS-${Date.now().toString(36)}-2`,
          seq: 2,
          timestamp: now,
          eventType: "ai_extraction_and_gates",
          targetType: "session",
          targetId: sessionId,
          targetLabel: "Extraction, quote gate & fork comparison",
          previousState: "submitted",
          newState: `${claims.length} claims, ${prioritisedForks.length} forks, ${missingItems.filter((m) => m.status === "missing").length} missing essentials`,
          evidence: `Model: ${getGeminiModelName()} · ${durationMs}ms · Zod-validated`,
          actor: "deterministic_code",
          actorLabel: "Gemini + deterministic gates",
        },
      ],
      brief: {
        title: `${parsed.data.title?.trim() || extraction.suggestedTitle} — Verified Brief`,
        summaryNote: "",
        deliverables: [],
        editedMarkdownOverride: null,
        lastEditedAt: null,
      },
    };

    session.brief.deliverables = buildDeliverablesFromSession(session);

    let persisted = false;
    if (supabaseEnabled) {
      const saveRes = await saveSessionToSupabase(session, sessionToken);
      persisted = saveRes.saved;
      if (!saveRes.saved) {
        session.meta.persistenceMode = "local_browser";
        session.meta.warnings.push(
          `Database persistence unavailable (${saveRes.error}). Keeping session in browser storage.`
        );
      }
    }

    const response = NextResponse.json({
      session,
      sessionToken,
      persisted,
    });

    response.cookies.set(`${SESSION_COOKIE_PREFIX}${sessionId}`, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });

    return response;
  } catch (err) {
    if (err instanceof GeminiPipelineError) {
      const payload: ApiErrorPayload = {
        error: {
          code: err.code,
          message: err.message,
          detail: err.detail,
          retryable: err.retryable,
        },
      };
      return NextResponse.json(payload, { status: err.status });
    }

    const payload: ApiErrorPayload = {
      error: {
        code: "UPSTREAM_ERROR",
        message: "Analysis failed unexpectedly. Your original text is intact.",
        detail: err instanceof Error ? err.message : undefined,
        retryable: true,
      },
    };
    return NextResponse.json(payload, { status: 500 });
  }
}
