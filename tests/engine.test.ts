import { describe, expect, it } from "vitest";
import {
  buildDeliverablesFromSession,
  renderBriefMarkdown,
} from "@/lib/engine/brief-renderer";
import { compareReadings } from "@/lib/engine/comparator";
import { buildEssentialsChecklist } from "@/lib/engine/essentials-checklist";
import {
  calculatePriorityScore,
  recomputeForkPriorities,
  sortForksByPriority,
} from "@/lib/engine/prioritiser";
import {
  buildHighlightedSegments,
  verifyQuoteInText,
} from "@/lib/engine/quote-gate";
import {
  applyClaimReview,
  applyForkDecision,
  applyMissingItemUpdate,
  reopenForkDecision,
} from "@/lib/engine/retest-engine";
import { applySupportGate, detectRiskFlags } from "@/lib/engine/risk-flags";
import {
  AIExtractionResponseSchema,
  AnalyzeRequestSchema,
} from "@/lib/schemas";
import { buildSampleSession, SAMPLE_REQUEST_TEXT } from "@/lib/sample-data";
import {
  generateSessionToken,
  hashSessionToken,
  safeEqualHex,
} from "@/lib/security/rate-limiter";
import type { Reading } from "@/lib/types";

describe("Quote Gate (exact substring verification)", () => {
  it("verifies verbatim quotes and returns exact character offsets", () => {
    const res = verifyQuoteInText(
      SAMPLE_REQUEST_TEXT,
      "purchase products using their accounts"
    );
    expect(res.verified).toBe(true);
    expect(res.charStart).toBe(
      SAMPLE_REQUEST_TEXT.indexOf("purchase products using their accounts")
    );
    expect(res.charEnd).toBe(
      res.charStart! + "purchase products using their accounts".length
    );
    expect(res.matchCount).toBe(1);
  });

  it("never verifies hallucinated or paraphrased quotes", () => {
    const fake = verifyQuoteInText(
      SAMPLE_REQUEST_TEXT,
      "customers must log in with Google OAuth"
    );
    expect(fake.verified).toBe(false);
    expect(fake.charStart).toBeNull();
    expect(fake.charEnd).toBeNull();
  });

  it("rejects case-mismatched quotes as unverified with a diagnostic hint", () => {
    const mismatched = verifyQuoteInText(
      SAMPLE_REQUEST_TEXT,
      "Purchase Products Using Their Accounts"
    );
    expect(mismatched.verified).toBe(false);
    expect(mismatched.nearMatchHint).toContain("case-different");
  });

  it("builds safe non-overlapping highlight segments covering the full text", () => {
    const qc1 = verifyQuoteInText(
      SAMPLE_REQUEST_TEXT,
      "purchase products using their accounts"
    );
    const qc2 = verifyQuoteInText(SAMPLE_REQUEST_TEXT, "receive fast delivery");
    const segs = buildHighlightedSegments(SAMPLE_REQUEST_TEXT, [
      {
        id: "CLM-03",
        start: qc1.charStart!,
        end: qc1.charEnd!,
        kind: "unclear",
        label: "Accounts",
      },
      {
        id: "CLM-04",
        start: qc2.charStart!,
        end: qc2.charEnd!,
        kind: "unclear",
        label: "Fast delivery",
      },
    ]);
    expect(segs.map((s) => s.text).join("")).toBe(SAMPLE_REQUEST_TEXT);
    expect(segs.some((s) => s.spans.length === 1)).toBe(true);
  });
});

describe("Risk Flags & Human Confirmation Gate", () => {
  it("confirms automatically ONLY when quote matches, support passes, and zero flags exist", () => {
    const qc = verifyQuoteInText(
      SAMPLE_REQUEST_TEXT,
      "customers can purchase products"
    );
    const flags = detectRiskFlags({
      description: "Customers can purchase products online.",
      exactQuote: "customers can purchase products",
      quoteCheck: qc,
      supportVerdict: "supports",
      proposedClassification: "confirmed",
    });
    expect(flags).toHaveLength(0);
    const gate = applySupportGate("confirmed", qc.verified, "supports", flags);
    expect(gate.classification).toBe("confirmed");
    expect(gate.confirmationSource).toBe("explicitly_stated");
  });

  it("holds doubtful claims with unverified quotes or invented details in needs_check", () => {
    const qc = verifyQuoteInText(
      SAMPLE_REQUEST_TEXT,
      "customers can purchase products"
    );
    const flags = detectRiskFlags({
      description: "Send email confirmation after purchase",
      exactQuote: "customers can purchase products",
      quoteCheck: qc,
      supportVerdict: "unsure",
      proposedClassification: "confirmed",
    });
    expect(flags.some((f) => f.code === "unsupported_detail")).toBe(true);
    expect(flags.some((f) => f.code === "missing_support_pass")).toBe(true);

    const gate = applySupportGate("confirmed", qc.verified, "unsure", flags);
    expect(gate.classification).toBe("needs_check");
    expect(gate.requiresHumanCheck).toBe(true);
  });

  it("flags vague wording such as 'fast'", () => {
    const qc = verifyQuoteInText(SAMPLE_REQUEST_TEXT, "receive fast delivery");
    const flags = detectRiskFlags({
      description: "Fast delivery",
      exactQuote: "receive fast delivery",
      quoteCheck: qc,
      supportVerdict: "supports",
      proposedClassification: "confirmed",
    });
    expect(flags.some((f) => f.code === "vague_language")).toBe(true);
    const gate = applySupportGate("confirmed", qc.verified, "supports", flags);
    expect(gate.classification).toBe("needs_check");
  });

  it("never confirms a claim whose quote does not exist verbatim", () => {
    const qc = verifyQuoteInText(SAMPLE_REQUEST_TEXT, "not in request");
    const flags = detectRiskFlags({
      description: "Something invented",
      exactQuote: "not in request",
      quoteCheck: qc,
      supportVerdict: "supports",
      proposedClassification: "confirmed",
    });
    const gate = applySupportGate("confirmed", qc.verified, "supports", flags);
    expect(gate.classification).toBe("needs_check");
  });
});

describe("Consequence Comparator (diff & merge twins)", () => {
  const baseDims = {
    screens_and_flow: "Cart, then sign in, then pay",
    data_stored: "Every order links to a user record",
    actors_and_permissions: "Registered customer",
    system_behaviour: "Order history per account",
    acceptance_check: "Signed-out Pay opens sign-in",
  };

  it("merges equivalent readings with identical normalized consequences", () => {
    const readings: Reading[] = [
      {
        id: "A",
        label: "Account mandatory",
        summary: "Must register first",
        assumption: "Assumes account required",
        isDiscarded: false,
        discardReason: null,
        mergedFromIds: [],
        dimensions: { ...baseDims },
        status: "proposed",
        rejectedReason: null,
      },
      {
        id: "B",
        label: "Login required before checkout",
        summary: "Users have to sign in",
        assumption: "Same rule worded differently",
        isDiscarded: false,
        discardReason: null,
        mergedFromIds: [],
        dimensions: {
          screens_and_flow: "cart, then sign in, then pay.",
          data_stored: "Every order links to a user record!",
          actors_and_permissions: "registered customer",
          system_behaviour: "Order history per account",
          acceptance_check: "Signed-out Pay opens sign-in",
        },
        status: "proposed",
        rejectedReason: null,
      },
    ];

    const res = compareReadings(readings, [
      {
        id: "S1",
        situation: "Guest clicks Pay",
        expectedByReading: { A: "Opens sign-in", B: "opens sign-in." },
        distinguishes: false,
        differsBetween: [],
      },
    ]);

    expect(res.readings.filter((r) => !r.isDiscarded)).toHaveLength(1);
    expect(res.mergedNotes).toHaveLength(1);
    expect(res.mergedNotes[0].mergedId).toBe("B");
    expect(res.hasRealFork).toBe(false);
    expect(res.recommendedStatus).toBe("merged_no_fork");
  });

  it("distinguishes materially different readings across 5/5 dimensions", () => {
    const sample = buildSampleSession();
    const accountFork = sample.forks.find((f) => f.id === "FRK-01")!;
    expect(accountFork.differingDimensions).toHaveLength(5);
    expect(accountFork.scenarios.every((s) => s.distinguishes)).toBe(true);
    // Discarded reading must remain excluded from active options
    expect(accountFork.readings.some((r) => r.isDiscarded)).toBe(true);
  });
});

describe("Decision Prioritisation Formula (P = D + 2K + U)", () => {
  it("computes the exact proposal worked examples", () => {
    const accounts = calculatePriorityScore(5, 2, "unclear");
    expect(accounts.score).toBe(10);
    expect(accounts.formula).toBe("5 + 2×2 + 1 = 10");

    const delivery = calculatePriorityScore(4, 1, "unclear");
    expect(delivery.score).toBe(7);
    expect(delivery.formula).toBe("4 + 2×1 + 1 = 7");

    const missing = calculatePriorityScore(0, 0, "missing");
    expect(missing.U).toBe(2);
    expect(missing.score).toBe(2);
  });

  it("matches sample session priority scores and sorts highest first", () => {
    const sample = buildSampleSession();
    const sorted = sortForksByPriority(sample.forks);
    expect(sorted[0].id).toBe("FRK-01");
    expect(sorted[0].priority.score).toBe(10);
    const delivery = sample.forks.find((f) => f.id === "FRK-02")!;
    expect(delivery.priority.score).toBe(7);
  });

  it("recomputes K dynamically when a dependent fork resolves", () => {
    const sample = buildSampleSession();
    const closed = sample.forks.map((f) =>
      f.id === "FRK-03-DEP" ? { ...f, status: "resolved" as const } : f
    );
    const recomputed = recomputeForkPriorities(closed);
    const frk01 = recomputed.find((f) => f.id === "FRK-01")!;
    expect(frk01.priority.K).toBe(1);
    expect(frk01.priority.score).toBe(8); // 5 + 2*1 + 1
  });
});

describe("Missing Essentials & Retest / History / Brief End-to-End", () => {
  it("flags absent essentials without inventing confirmed requirements", () => {
    const sample = buildSampleSession();
    const missing = buildEssentialsChecklist(SAMPLE_REQUEST_TEXT, sample.claims);
    const payment = missing.find((m) => m.category === "payment_methods")!;
    const deadline = missing.find((m) => m.category === "deadlines")!;
    const dod = missing.find((m) => m.category === "definition_of_done")!;

    expect(payment.applicable).toBe(true);
    expect(payment.status).toBe("missing");
    expect(deadline.status).toBe("missing");
    expect(dod.status).toBe("missing");
  });

  it("preserves doubtful claim CLM-05 in needs_check until human reviews it", () => {
    const sample = buildSampleSession();
    const clm05 = sample.claims.find((c) => c.id === "CLM-05")!;
    expect(clm05.classification).toBe("needs_check");

    const accepted = applyClaimReview(sample, {
      claimId: "CLM-05",
      action: "edit",
      editedDescription: "Order confirmation email (confirmed by reviewer)",
    });
    const updated = accepted.claims.find((c) => c.id === "CLM-05")!;
    expect(updated.classification).toBe("confirmed");
    expect(updated.confirmationSource).toBe("human_verified");
    expect(accepted.history.length).toBe(sample.history.length + 1);
  });

  it("records Reading B on FRK-01, rejects A, spawns FRK-03, preserves history & updates brief", () => {
    const sample = buildSampleSession();
    const { session: afterReply, diff } = applyForkDecision(sample, {
      forkId: "FRK-01",
      selectedReadingId: "B",
      clientReply: "guest checkout is fine",
    });

    // Original request remains strictly unchanged
    expect(afterReply.originalRequest).toBe(SAMPLE_REQUEST_TEXT);

    const frk01 = afterReply.forks.find((f) => f.id === "FRK-01")!;
    expect(frk01.status).toBe("resolved");
    expect(frk01.selectedReadingId).toBe("B");
    expect(frk01.clientReply).toBe("guest checkout is fine");
    expect(frk01.readings.find((r) => r.id === "A")!.status).toBe("rejected");

    // A resolved fork replaces its linked claim in the confirmed brief; it must not duplicate it.
    const resolvedMarkdown = renderBriefMarkdown(afterReply);
    expect(resolvedMarkdown).toContain("**FRK-01** Account at checkout");
    expect(resolvedMarkdown).not.toContain("**CLM-03**");

    // Follow-up fork "How a guest tracks an order" opened automatically in sample flow
    expect(diff.newForkIds).toContain("FRK-03");
    expect(afterReply.forks.some((f) => f.id === "FRK-03")).toBe(true);

    // Decision history is append-only
    expect(afterReply.history.length).toBeGreaterThan(sample.history.length);
    const historyBeforeReopen = afterReply.history.length;

    // Reopening keeps earlier decisions & history
    const reopened = reopenForkDecision(
      afterReply,
      "FRK-01",
      "Client asked to revisit guest checkout"
    );
    expect(reopened.forks.find((f) => f.id === "FRK-01")!.status).toBe("reopened");
    expect(reopened.history.length).toBe(historyBeforeReopen + 1);
    expect(reopened.decisions.length).toBe(afterReply.decisions.length + 1);
    const reopenedClaim = reopened.claims.find((claim) => claim.id === "CLM-03")!;
    expect(reopenedClaim.classification).toBe("unclear");
    expect(reopenedClaim.confirmationSource).toBeNull();
    expect(reopenedClaim.description).toContain("unclear whether accounts are mandatory or optional");
    const reopenedMarkdown = renderBriefMarkdown(reopened);
    expect(reopenedMarkdown).toContain("**CLM-03**");
    expect(reopenedMarkdown).toContain("**FRK-01: Account at checkout**");

    // Missing essential answer flows into confirmed deliverables
    const withDeadline = applyMissingItemUpdate(afterReply, {
      itemId: "MSG-07",
      action: "answer",
      clientReply: "Launch by 30 January 2027",
    });
    const deliverables = buildDeliverablesFromSession(withDeadline);
    expect(
      deliverables.some(
        (d) =>
          d.status === "confirmed" &&
          d.text.includes("Launch by 30 January 2027")
      )
    ).toBe(true);
    // Unresolved fast delivery stays in to_be_confirmed, NEVER confirmed
    expect(
      deliverables.some(
        (d) => d.status === "to_be_confirmed" && d.sourceId === "fork-open:FRK-02"
      )
    ).toBe(true);

    // Markdown export contains all 8 required sections
    const md = renderBriefMarkdown(withDeadline);
    expect(md).toContain("## 1. Original client request");
    expect(md).toContain("## 2. Confirmed requirements");
    expect(md).toContain("## 3. Unclear requirements");
    expect(md).toContain("## 4. Missing information");
    expect(md).toContain("## 5. Unresolved decisions");
    expect(md).toContain("## 6. Rejected readings");
    expect(md).toContain("## 7. Client clarification questions");
    expect(md).toContain("## 8. Deliverables checklist");
    expect(md).toContain("guest checkout is fine");
    expect(md).toContain("NOT confirmed deliverables");
  });
});

describe("Input Validation, AI Schemas & Session Token Security", () => {
  it("rejects too-short request inputs", () => {
    const res = AnalyzeRequestSchema.safeParse({ requestText: "build app" });
    expect(res.success).toBe(false);
  });

  it("rejects malformed model JSON missing required fields", () => {
    const bad = AIExtractionResponseSchema.safeParse({
      suggestedTitle: "X",
      claims: [{ description: "Missing quote field" }],
    });
    expect(bad.success).toBe(false);
  });

  it("hashes session tokens deterministically and compares in constant time", () => {
    const tok = generateSessionToken();
    const h1 = hashSessionToken(tok);
    const h2 = hashSessionToken(tok);
    expect(h1).toHaveLength(64);
    expect(safeEqualHex(h1, h2)).toBe(true);
    expect(safeEqualHex(h1, hashSessionToken("different"))).toBe(false);
  });
});
