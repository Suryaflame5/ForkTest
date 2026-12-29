import type {
  AnalysisSession,
  DecisionRecord,
  HistoryEntry,
  InterpretationFork,
  RequirementClaim,
  RetestDiffSummary,
} from "@/lib/types";
import { buildDeliverablesFromSession } from "./brief-renderer";
import { runForkComparison } from "./comparator";
import { buildEssentialsChecklist } from "./essentials-checklist";
import { recomputeForkPriorities } from "./prioritiser";
import { verifyQuoteInText } from "./quote-gate";

function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function appendHistory(
  session: AnalysisSession,
  entry: Omit<HistoryEntry, "id" | "seq" | "timestamp">,
  timestamp?: string
): HistoryEntry[] {
  const seq =
    session.history.length > 0
      ? session.history[session.history.length - 1].seq + 1
      : 1;
  return [
    ...session.history,
    {
      ...entry,
      id: nextId("HIS"),
      seq,
      timestamp: timestamp ?? new Date().toISOString(),
    },
  ];
}

export function syncSessionDerivedState(
  session: AnalysisSession
): AnalysisSession {
  const comparedForks = session.forks.map((f) => runForkComparison(f));
  const prioritisedForks = recomputeForkPriorities(comparedForks);
  const missingItems = buildEssentialsChecklist(
    session.originalRequest,
    session.claims,
    session.missingItems
  );
  const updated: AnalysisSession = {
    ...session,
    forks: prioritisedForks,
    missingItems,
  };
  const deliverables = buildDeliverablesFromSession(
    updated,
    session.brief.deliverables
  );
  return {
    ...updated,
    brief: {
      ...updated.brief,
      deliverables,
    },
  };
}

/**
 * Apply human review action (accept / edit / reject) on a claim, particularly
 * claims held in "Needs your check".
 */
export function applyClaimReview(
  session: AnalysisSession,
  params: {
    claimId: string;
    action: "accept" | "edit" | "reject";
    editedDescription?: string;
    humanNote?: string;
  }
): AnalysisSession {
  const now = new Date().toISOString();
  const target = session.claims.find((c) => c.id === params.claimId);
  if (!target) return session;

  const prevState = target.classification;
  let updatedClaim: RequirementClaim = target;
  let eventType = "claim_reviewed";
  let actionType: DecisionRecord["actionType"] = "accept_claim";

  if (params.action === "accept") {
    updatedClaim = {
      ...target,
      classification: "confirmed",
      confirmationSource: "human_verified",
      humanNote: params.humanNote?.trim() || "Accepted by reviewer after checking quote.",
      updatedAt: now,
    };
    eventType = "claim_accepted";
    actionType = "accept_claim";
  } else if (params.action === "edit") {
    const newDesc = (params.editedDescription ?? target.description).trim();
    updatedClaim = {
      ...target,
      editedFrom: target.editedFrom ?? target.description,
      description: newDesc || target.description,
      classification: "confirmed",
      confirmationSource: "human_verified",
      humanNote:
        params.humanNote?.trim() ||
        `Edited by reviewer from "${target.description}".`,
      updatedAt: now,
    };
    eventType = "claim_edited_and_accepted";
    actionType = "edit_claim";
  } else {
    updatedClaim = {
      ...target,
      classification: "rejected",
      confirmationSource: null,
      humanNote:
        params.humanNote?.trim() || "Rejected by reviewer during support check.",
      updatedAt: now,
    };
    eventType = "claim_rejected";
    actionType = "reject_claim";
  }

  const claims = session.claims.map((c) =>
    c.id === params.claimId ? updatedClaim : c
  );
  const decision: DecisionRecord = {
    id: nextId("DEC"),
    forkId: null,
    missingItemId: null,
    claimId: params.claimId,
    actionType,
    selectedReadingId: null,
    rejectedReadingIds: [],
    clientReplyText: updatedClaim.humanNote || "",
    humanApprover: "Reviewer (session)",
    rationale: `Claim ${params.claimId}: ${params.action}`,
    timestamp: now,
  };

  const history = appendHistory(
    session,
    {
      eventType,
      targetType: "claim",
      targetId: target.id,
      targetLabel: updatedClaim.description,
      previousState: prevState,
      newState: updatedClaim.classification,
      evidence: updatedClaim.humanNote || updatedClaim.exactQuote,
      actor: "human",
      actorLabel: "Human reviewer",
    },
    now
  );

  return syncSessionDerivedState({
    ...session,
    claims,
    decisions: [...session.decisions, decision],
    history,
    updatedAt: now,
    brief: { ...session.brief, editedMarkdownOverride: null },
  });
}

/**
 * Record a client decision on an Interpretation Fork and apply any retest outcomes.
 * Preserves ALL previous decisions and appends immutable history entries.
 */
export function applyForkDecision(
  session: AnalysisSession,
  params: {
    forkId: string;
    selectedReadingId: string | null; // null if custom "none of these" answer
    customAnswerText?: string;
    clientReply: string;
    retestOutcome?: {
      reopenForkIds: Array<{ forkId: string; reason: string }>;
      newFollowupForks: InterpretationFork[];
      usedAi: boolean;
      warning: string | null;
      summary: string;
    };
  }
): { session: AnalysisSession; diff: RetestDiffSummary } {
  const now = new Date().toISOString();
  const fork = session.forks.find((f) => f.id === params.forkId);
  if (!fork) {
    return {
      session,
      diff: {
        updatedForkIds: [],
        reopenedForkIds: [],
        newForkIds: [],
        summary: "Fork not found.",
        usedAi: false,
        warning: null,
      },
    };
  }

  const prevStatus = fork.status;
  const replyClean = params.clientReply.trim();
  const selectedReading = params.selectedReadingId
    ? fork.readings.find((r) => r.id === params.selectedReadingId && !r.isDiscarded)
    : null;
  const rejectedIds: string[] = [];

  const updatedReadings = fork.readings.map((r) => {
    if (r.isDiscarded) return r;
    if (selectedReading && r.id === selectedReading.id) {
      return { ...r, status: "selected" as const, rejectedReason: null };
    }
    rejectedIds.push(r.id);
    return {
      ...r,
      status: "rejected" as const,
      rejectedReason: selectedReading
        ? `Ruled out when "${selectedReading.label}" was confirmed. Reply: "${replyClean}" (${now.slice(0, 10)}).`
        : `Superseded by custom client answer: "${replyClean}" (${now.slice(0, 10)}).`,
    };
  });

  const decisionId = nextId("DEC");
  const updatedFork: InterpretationFork = {
    ...fork,
    readings: updatedReadings,
    status: "resolved",
    selectedReadingId: selectedReading?.id ?? null,
    customAnswerText: selectedReading
      ? null
      : (params.customAnswerText || replyClean).trim(),
    clientReply: replyClean,
    clientReplyAt: now,
    reopenedReason: null,
  };

  let history = appendHistory(
    session,
    {
      eventType: "fork_decision_recorded",
      targetType: "fork",
      targetId: fork.id,
      targetLabel: fork.title,
      previousState: prevStatus,
      newState: selectedReading
        ? `resolved → ${selectedReading.id}: ${selectedReading.label}`
        : `resolved → custom answer`,
      evidence: `Reply: "${replyClean}"`,
      actor: "human",
      actorLabel: "Human reviewer (recording client reply)",
    },
    now
  );

  // Update linked claim to client_confirmed (preserving original quote)
  let claims = session.claims.map((c) => {
    if (c.id !== fork.linkedClaimId) return c;
    return {
      ...c,
      preDecisionDescription: c.preDecisionDescription ?? c.description,
      classification: "confirmed" as const,
      confirmationSource: "client_confirmed" as const,
      description: selectedReading
        ? `${fork.title}: ${selectedReading.label} (${selectedReading.summary})`
        : `${fork.title}: ${params.customAnswerText || replyClean}`,
      humanNote: replyClean,
      updatedAt: now,
    };
  });

  let forks = session.forks.map((f) => (f.id === fork.id ? updatedFork : f));
  const reopenedForkIds: string[] = [];
  const newForkIds: string[] = [];
  const updatedForkIds: string[] = [fork.id];

  // Apply sample-specific deterministic follow-up rule:
  // If sample account fork is resolved to "B" (Account optional / guest checkout),
  // surface the follow-up fork from page 6 of the Round 1 proposal:
  // "How should a guest track an order?"
  const builtInFollowups: InterpretationFork[] = [];
  if (
    session.mode === "sample" &&
    fork.id === "FRK-01" &&
    (selectedReading?.id === "B" ||
      /guest/i.test(replyClean) && !/no guest|must sign|required/i.test(replyClean)) &&
    !forks.some((f) => f.id === "FRK-03")
  ) {
    const sampleFollowup: InterpretationFork = {
      id: "FRK-03",
      title: "How a guest tracks an order",
      sourcePhrase: replyClean,
      charStart: null,
      charEnd: null,
      quoteVerified: false,
      linkedClaimId: null,
      kind: "unclear",
      readings: [
        {
          id: "A",
          label: "Emailed lookup link",
          summary: "Guest receives a signed URL by email",
          assumption: "Order link grants read-only status access without a password",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Email opens single-order status page directly",
            data_stored: "Orders store a hashed tracking token with expiry",
            actors_and_permissions: "Guest with valid email token",
            system_behaviour: "Email dispatched on purchase and status changes",
            acceptance_check: "Clicking the emailed link displays order status without login",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "B",
          label: "Order number + email lookup",
          summary: "Guest enters order ID and email on a tracking page",
          assumption: "No secret link token required; manual form lookup",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Public /track page asks for order ID and email",
            data_stored: "Orders indexed by public order number + buyer email",
            actors_and_permissions: "Anyone knowing order ID and email",
            system_behaviour: "Rate-limited lookup query validates both fields",
            acceptance_check: "Valid order ID + email shows status; mismatch returns error",
          },
          status: "proposed",
          rejectedReason: null,
        },
      ],
      mergedNotes: [],
      scenarios: [
        {
          id: "SCN-FRK03-1",
          situation: "A guest buyer opens the store homepage a day later to check delivery status",
          expectedByReading: {
            A: "Guest must click the signed link from their confirmation email",
            B: "Guest opens the Track Order page and enters order ID + email",
          },
          distinguishes: true,
          differsBetween: ["A vs B"],
        },
      ],
      differingDimensions: [],
      dependsOnForkIds: ["FRK-01"],
      dependentForkIds: [],
      priority: { D: 5, K: 0, U: 1, score: 6, formula: "5 + 2×0 + 1 = 6" },
      clientQuestion:
        "Now that guests can check out without an account, how should they track an order — via a signed link emailed to them, or by entering order number and email on a tracking page?",
      status: "open",
      selectedReadingId: null,
      customAnswerText: null,
      clientReply: null,
      clientReplyAt: null,
      reopenedReason: null,
      origin: "retest_followup",
      parentDecisionId: decisionId,
    };
    builtInFollowups.push(sampleFollowup);
  }

  // Handle AI or deterministic retest reopenings
  const reopenRequests = params.retestOutcome?.reopenForkIds ?? [];
  for (const r of reopenRequests) {
    const idx = forks.findIndex((f) => f.id === r.forkId);
    if (idx === -1 || forks[idx].id === fork.id) continue;
    const prev = forks[idx];
    if (prev.status === "resolved") {
      forks[idx] = {
        ...prev,
        status: "reopened",
        reopenedReason: r.reason,
      };
      reopenedForkIds.push(prev.id);
      updatedForkIds.push(prev.id);
      history = appendHistory(
        session,
        {
          eventType: "fork_reopened_by_retest",
          targetType: "fork",
          targetId: prev.id,
          targetLabel: prev.title,
          previousState: "resolved",
          newState: "reopened",
          evidence: r.reason,
          actor: params.retestOutcome?.usedAi ? "gemini_ai" : "deterministic_code",
          actorLabel: params.retestOutcome?.usedAi
            ? "Retest check (Gemini + code)"
            : "Deterministic retest",
        },
        now
      );
      // Use latest history array
      session = { ...session, history };
    }
  }

  // Add newly discovered follow-up forks (deduplicated by title)
  const incomingFollowups = [
    ...builtInFollowups,
    ...(params.retestOutcome?.newFollowupForks ?? []),
  ];
  for (const nf of incomingFollowups) {
    const dup = forks.some(
      (f) => f.id === nf.id || f.title.toLowerCase() === nf.title.toLowerCase()
    );
    if (dup) continue;
    const verifiedQuote = verifyQuoteInText(
      session.originalRequest,
      nf.sourcePhrase
    );
    const prepared = runForkComparison({
      ...nf,
      charStart: verifiedQuote.charStart,
      charEnd: verifiedQuote.charEnd,
      quoteVerified: verifiedQuote.verified,
      parentDecisionId: decisionId,
      origin: "retest_followup",
    });
    forks = [...forks, prepared];
    newForkIds.push(prepared.id);
    history = appendHistory(
      { ...session, history },
      {
        eventType: "followup_fork_opened",
        targetType: "fork",
        targetId: prepared.id,
        targetLabel: prepared.title,
        previousState: "none",
        newState: "open (opened by client reply)",
        evidence: `Triggered by ${fork.id} reply: "${replyClean}"`,
        actor: params.retestOutcome?.usedAi ? "gemini_ai" : "deterministic_code",
        actorLabel: params.retestOutcome?.usedAi
          ? "Retest check (Gemini + code)"
          : "Deterministic retest",
      },
      now
    );

    // Also add an unclear claim entry so the brief reflects "opened by the reply"
    if (!claims.some((c) => c.linkedForkId === prepared.id)) {
      claims = [
        ...claims,
        {
          id: `CLM-F-${prepared.id}`,
          description: prepared.title,
          exactQuote: replyClean,
          quoteVerified: false,
          charStart: null,
          charEnd: null,
          matchCount: 0,
          category: "condition",
          proposedClassification: "unclear",
          classification: "unclear",
          confirmationSource: null,
          supportAssessment: {
            verdict: "not_run",
            reason: `Opened by client reply on ${fork.id}.`,
          },
          riskFlags: [],
          uncertaintyReason: `Follow-up question surfaced after resolving ${fork.id}.`,
          origin: "retest_followup",
          linkedForkId: prepared.id,
          editedFrom: null,
          humanNote: null,
          createdAt: now,
          updatedAt: now,
        },
      ];
    }
  }

  // Record the decision record (append-only)
  const decision: DecisionRecord = {
    id: decisionId,
    forkId: fork.id,
    missingItemId: null,
    claimId: fork.linkedClaimId,
    actionType: selectedReading ? "select_reading" : "custom_reply",
    selectedReadingId: selectedReading?.id ?? null,
    rejectedReadingIds: rejectedIds,
    clientReplyText: replyClean,
    humanApprover: "Reviewer (session)",
    rationale: selectedReading
      ? `Selected ${selectedReading.id} (${selectedReading.label})`
      : "Recorded custom client answer outside generated readings",
    timestamp: now,
  };

  // Detect any affected open decisions whose dependencies changed
  const affectedOpen = forks.filter(
    (f) => f.id !== fork.id && f.dependsOnForkIds.includes(fork.id) && f.status === "open"
  );
  for (const dep of affectedOpen) {
    updatedForkIds.push(dep.id);
  }

  const nextSession = syncSessionDerivedState({
    ...session,
    claims,
    forks,
    decisions: [...session.decisions, decision],
    history,
    updatedAt: now,
    meta: {
      ...session.meta,
      retestCount: session.meta.retestCount + 1,
    },
    brief: { ...session.brief, editedMarkdownOverride: null },
  });

  const parts: string[] = [
    `Confirmed ${fork.id} (${selectedReading ? `${selectedReading.id}: ${selectedReading.label}` : "custom answer"}).`,
  ];
  if (rejectedIds.length > 0) {
    parts.push(`Rejected reading(s): ${rejectedIds.join(", ")}.`);
  }
  if (newForkIds.length > 0) {
    parts.push(`Opened follow-up decision(s): ${newForkIds.join(", ")}.`);
  }
  if (reopenedForkIds.length > 0) {
    parts.push(`Reopened contradicted decision(s): ${reopenedForkIds.join(", ")}.`);
  }

  return {
    session: nextSession,
    diff: {
      updatedForkIds: Array.from(new Set(updatedForkIds)),
      reopenedForkIds,
      newForkIds,
      summary: params.retestOutcome?.summary || parts.join(" "),
      usedAi: params.retestOutcome?.usedAi ?? false,
      warning: params.retestOutcome?.warning ?? null,
    },
  };
}

/**
 * Manually reopen a previously resolved decision while preserving earlier reply and history.
 */
export function reopenForkDecision(
  session: AnalysisSession,
  forkId: string,
  reason: string
): AnalysisSession {
  const now = new Date().toISOString();
  const fork = session.forks.find((f) => f.id === forkId);
  if (!fork) return session;

  const cleanReason = reason.trim() || "Reopened manually by reviewer.";
  const updatedFork: InterpretationFork = {
    ...fork,
    status: "reopened",
    reopenedReason: cleanReason,
  };

  const forks = session.forks.map((f) => (f.id === forkId ? updatedFork : f));
  const claims = session.claims.map((c) => {
    if (c.id !== fork.linkedClaimId) return c;
    return {
      ...c,
      description: c.preDecisionDescription ?? c.description,
      preDecisionDescription: null,
      classification: "unclear" as const,
      confirmationSource: null,
      humanNote: null,
      updatedAt: now,
    };
  });

  const decision: DecisionRecord = {
    id: nextId("DEC"),
    forkId: fork.id,
    missingItemId: null,
    claimId: fork.linkedClaimId,
    actionType: "reopen_decision",
    selectedReadingId: fork.selectedReadingId,
    rejectedReadingIds: [],
    clientReplyText: fork.clientReply || "",
    humanApprover: "Reviewer (session)",
    rationale: cleanReason,
    timestamp: now,
  };

  const history = appendHistory(
    session,
    {
      eventType: "fork_reopened",
      targetType: "fork",
      targetId: fork.id,
      targetLabel: fork.title,
      previousState: fork.status,
      newState: "reopened",
      evidence: cleanReason,
      actor: "human",
      actorLabel: "Human reviewer",
    },
    now
  );

  return syncSessionDerivedState({
    ...session,
    claims,
    forks,
    decisions: [...session.decisions, decision],
    history,
    updatedAt: now,
    brief: { ...session.brief, editedMarkdownOverride: null },
  });
}

/**
 * Answer or mark N/A on a Missing Essentials checklist item.
 */
export function applyMissingItemUpdate(
  session: AnalysisSession,
  params: {
    itemId: string;
    action: "answer" | "mark_not_applicable" | "reopen";
    clientReply?: string;
  }
): AnalysisSession {
  const now = new Date().toISOString();
  const item = session.missingItems.find((m) => m.id === params.itemId);
  if (!item) return session;

  const prevStatus = item.status;
  let updatedItem = item;
  let eventType = "missing_item_updated";
  let actionType: DecisionRecord["actionType"] = "answer_missing";

  if (params.action === "answer" && params.clientReply?.trim()) {
    updatedItem = {
      ...item,
      status: "answered",
      clientReply: params.clientReply.trim(),
      clientReplyAt: now,
      note: "Answered by client reply.",
    };
    eventType = "missing_item_answered";
    actionType = "answer_missing";
  } else if (params.action === "mark_not_applicable") {
    updatedItem = {
      ...item,
      status: "not_applicable",
      note: "Marked not applicable by reviewer.",
    };
    eventType = "missing_item_not_applicable";
    actionType = "mark_not_applicable";
  } else {
    updatedItem = {
      ...item,
      status: "missing",
      note: "Reopened as missing — awaiting confirmation.",
    };
    eventType = "missing_item_reopened";
    actionType = "reopen_decision";
  }

  const missingItems = session.missingItems.map((m) =>
    m.id === params.itemId ? updatedItem : m
  );

  const decision: DecisionRecord = {
    id: nextId("DEC"),
    forkId: null,
    missingItemId: item.id,
    claimId: null,
    actionType,
    selectedReadingId: null,
    rejectedReadingIds: [],
    clientReplyText: params.clientReply?.trim() || "",
    humanApprover: "Reviewer (session)",
    rationale: `${item.label}: ${params.action}`,
    timestamp: now,
  };

  const history = appendHistory(
    session,
    {
      eventType,
      targetType: "missing_item",
      targetId: item.id,
      targetLabel: item.label,
      previousState: prevStatus,
      newState: updatedItem.status,
      evidence: params.clientReply?.trim() || updatedItem.note,
      actor: "human",
      actorLabel: "Human reviewer",
    },
    now
  );

  return syncSessionDerivedState({
    ...session,
    missingItems,
    decisions: [...session.decisions, decision],
    history,
    updatedAt: now,
    brief: { ...session.brief, editedMarkdownOverride: null },
  });
}
