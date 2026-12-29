import type {
  AnalysisSession,
  DeliverableItem,
} from "@/lib/types";
import { sortForksByPriority } from "./prioritiser";

/**
 * Derive deliverables strictly from confirmed items vs open/missing items.
 * Unresolved assumptions are NEVER placed in the confirmed deliverables list.
 */
export function buildDeliverablesFromSession(
  session: AnalysisSession,
  existingDeliverables?: DeliverableItem[]
): DeliverableItem[] {
  const customItems = (existingDeliverables ?? []).filter((d) => d.isCustom);
  const existingChecked = new Map<string, boolean>();
  const existingText = new Map<string, string>();
  for (const d of existingDeliverables ?? []) {
    if (d.sourceId) {
      existingChecked.set(d.sourceId, d.checked);
      existingText.set(d.sourceId, d.text);
    }
  }

  const derived: DeliverableItem[] = [];

  // Track resolved forks so linked claims don't produce duplicate deliverable rows.
  const resolvedForkIds = new Set(
    session.forks.filter((f) => f.status === "resolved").map((f) => f.id)
  );

  // 1. Confirmed claims (explicitly stated, human verified, or client confirmed)
  for (const claim of session.claims) {
    if (claim.classification !== "confirmed") continue;
    if (claim.linkedForkId && resolvedForkIds.has(claim.linkedForkId)) continue;
    const sourceId = `claim:${claim.id}`;
    const evidenceLabel =
      claim.confirmationSource === "client_confirmed"
        ? `Reply: "${claim.humanNote || claim.exactQuote}"`
        : claim.confirmationSource === "human_verified"
          ? `Verified by reviewer — Quote: "${claim.exactQuote}"`
          : `Request: "${claim.exactQuote}"`;
    derived.push({
      id: `DLV-${claim.id}`,
      text: existingText.get(sourceId) ?? claim.description,
      status: "confirmed",
      evidence: evidenceLabel,
      sourceId,
      checked: existingChecked.get(sourceId) ?? true,
      isCustom: false,
    });
  }

  // 2. Resolved forks where a reading or custom client answer was approved
  for (const fork of session.forks) {
    if (fork.status === "resolved") {
      const selected = fork.readings.find((r) => r.id === fork.selectedReadingId);
      const sourceId = `fork:${fork.id}`;
      const label = selected
        ? `${fork.title}: ${selected.label} — ${selected.summary}`
        : `${fork.title}: ${fork.customAnswerText || "Client-specified decision"}`;
      derived.push({
        id: `DLV-${fork.id}`,
        text: existingText.get(sourceId) ?? label,
        status: "confirmed",
        evidence: fork.clientReply
          ? `Reply: "${fork.clientReply}"`
          : "Approved by reviewer",
        sourceId,
        checked: existingChecked.get(sourceId) ?? true,
        isCustom: false,
      });
    } else if (fork.status === "open" || fork.status === "reopened") {
      const sourceId = `fork-open:${fork.id}`;
      derived.push({
        id: `TBC-${fork.id}`,
        text: existingText.get(sourceId) ?? `${fork.title} (decision open)`,
        status: "to_be_confirmed",
        evidence: `Open fork ${fork.id} · Priority P = ${fork.priority.score}`,
        sourceId,
        checked: existingChecked.get(sourceId) ?? false,
        isCustom: false,
      });
    }
  }

  // 3. Answered vs Missing essential items
  for (const item of session.missingItems) {
    if (item.status === "answered" && item.clientReply) {
      const sourceId = `missing:${item.id}`;
      derived.push({
        id: `DLV-${item.id}`,
        text: existingText.get(sourceId) ?? `${item.label}: ${item.clientReply}`,
        status: "confirmed",
        evidence: `Reply: "${item.clientReply}"`,
        sourceId,
        checked: existingChecked.get(sourceId) ?? true,
        isCustom: false,
      });
    } else if (item.status === "missing" || item.status === "needs_check") {
      const sourceId = `missing-open:${item.id}`;
      derived.push({
        id: `TBC-${item.id}`,
        text: existingText.get(sourceId) ?? `${item.label} (to be confirmed)`,
        status: "to_be_confirmed",
        evidence: `Missing essentials checklist · ${item.id}`,
        sourceId,
        checked: existingChecked.get(sourceId) ?? false,
        isCustom: false,
      });
    }
  }

  return [...derived, ...customItems];
}

/**
 * Generates the complete Markdown Verified Brief (all 8 required sections).
 * Never treats unresolved assumptions as confirmed deliverables.
 */
export function renderBriefMarkdown(session: AnalysisSession): string {
  const lines: string[] = [];
  const confirmedClaims = session.claims.filter(
    (c) => c.classification === "confirmed"
  );
  const unclearClaims = session.claims.filter(
    (c) => c.classification === "unclear"
  );
  const needsCheckClaims = session.claims.filter(
    (c) => c.classification === "needs_check"
  );
  const rejectedClaims = session.claims.filter(
    (c) => c.classification === "rejected"
  );

  const sortedForks = sortForksByPriority(session.forks);
  const openForks = sortedForks.filter(
    (f) => f.status === "open" || f.status === "reopened"
  );
  const resolvedForks = sortedForks.filter((f) => f.status === "resolved");
  const resolvedForkIds = new Set(resolvedForks.map((fork) => fork.id));
  const missingOpen = session.missingItems.filter(
    (m) => m.status === "missing" || m.status === "needs_check"
  );
  const missingAnswered = session.missingItems.filter(
    (m) => m.status === "answered"
  );

  const deliverables =
    session.brief.deliverables.length > 0
      ? session.brief.deliverables
      : buildDeliverablesFromSession(session);
  const confirmedDeliverables = deliverables.filter(
    (d) => d.status === "confirmed"
  );
  const tbcDeliverables = deliverables.filter(
    (d) => d.status === "to_be_confirmed"
  );

  lines.push(`# ${session.brief.title || session.title || "ForkTest Verified Brief"}`);
  lines.push("");
  if (session.mode === "sample") {
    lines.push(
      "> **Illustrative example** — generated from ForkTest's saved sample dataset, not a real client request or live AI call."
    );
    lines.push("");
  }
  lines.push(
    `_Generated by ForkTest (NovyraX) · Last updated ${new Date(session.updatedAt).toISOString()}_`
  );
  if (session.brief.summaryNote.trim()) {
    lines.push("");
    lines.push(session.brief.summaryNote.trim());
  }
  lines.push("");

  // 1. Original client request
  lines.push("## 1. Original client request");
  lines.push("");
  lines.push(
    session.originalRequest
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n")
  );
  lines.push("");

  // 2. Confirmed requirements
  lines.push("## 2. Confirmed requirements");
  lines.push("");
  if (
    confirmedClaims.length === 0 &&
    resolvedForks.length === 0 &&
    missingAnswered.length === 0
  ) {
    lines.push("_No requirements have been confirmed yet._");
  } else {
    // A linked claim is represented by its resolved fork below; render it once.
    for (const c of confirmedClaims.filter(
      (claim) => !claim.linkedForkId || !resolvedForkIds.has(claim.linkedForkId)
    )) {
      const tag =
        c.confirmationSource === "client_confirmed"
          ? "Client-confirmed"
          : c.confirmationSource === "human_verified"
            ? "Reviewer-verified"
            : "Explicitly stated";
      const evidence =
        c.confirmationSource === "client_confirmed" && c.humanNote
          ? `Reply: "${c.humanNote}"`
          : `Request: "${c.exactQuote}"`;
      lines.push(`- **${c.id}** ${c.description} _(${tag} · ${evidence})_`);
    }
    for (const f of resolvedForks) {
      const selected = f.readings.find((r) => r.id === f.selectedReadingId);
      const outcome = selected
        ? `${selected.label} — ${selected.summary}`
        : f.customAnswerText || "Client answer recorded";
      lines.push(
        `- **${f.id}** ${f.title}: ${outcome} _(Client-confirmed · Reply: "${f.clientReply || "Recorded"}")_`
      );
    }
    for (const m of missingAnswered) {
      lines.push(
        `- **${m.id}** ${m.label}: ${m.clientReply} _(Client-confirmed)_`
      );
    }
  }
  lines.push("");

  // 3. Unclear requirements
  lines.push("## 3. Unclear requirements");
  lines.push("");
  if (unclearClaims.length === 0 && needsCheckClaims.length === 0) {
    lines.push("_No unclear or doubtful claims remain._");
  } else {
    for (const c of unclearClaims) {
      lines.push(
        `- **${c.id}** ${c.description} — Quote: "${c.exactQuote}"${c.linkedForkId ? ` _(See ${c.linkedForkId})_` : ""}`
      );
    }
    for (const c of needsCheckClaims) {
      lines.push(
        `- **${c.id} [Needs your check]** ${c.description} — Quote: "${c.exactQuote}" _(Support: ${c.supportAssessment.verdict} — ${c.uncertaintyReason || c.supportAssessment.reason})_`
      );
    }
  }
  lines.push("");

  // 4. Missing information
  lines.push("## 4. Missing information");
  lines.push("");
  if (missingOpen.length === 0) {
    lines.push("_No missing essential items remain open._");
  } else {
    for (const m of missingOpen) {
      lines.push(`- **${m.id} ${m.label}** — ${m.note} _(To be confirmed)_`);
    }
  }
  lines.push("");

  // 5. Unresolved decisions
  lines.push("## 5. Unresolved decisions (Interpretation Forks)");
  lines.push("");
  if (openForks.length === 0) {
    lines.push("_All interpretation forks are resolved._");
  } else {
    for (const f of openForks) {
      const activeReadings = f.readings.filter((r) => !r.isDiscarded);
      lines.push(
        `### ${f.id}: ${f.title} (P = ${f.priority.score}: ${f.priority.formula})`
      );
      lines.push(`- Source phrase: "${f.sourcePhrase}"`);
      lines.push(
        `- Differing dimensions: ${f.differingDimensions.length}/5`
      );
      lines.push(`- Competing readings:`);
      for (const r of activeReadings) {
        lines.push(`  - **${r.id} — ${r.label}**: ${r.summary} _(Assumes: ${r.assumption})_`);
      }
      if (f.reopenedReason) {
        lines.push(`- **Reopened**: ${f.reopenedReason}`);
      }
      lines.push("");
    }
  }
  lines.push("");

  // 6. Rejected readings
  lines.push("## 6. Rejected readings & claims");
  lines.push("");
  const rejectedReadingsList: string[] = [];
  for (const f of session.forks) {
    for (const r of f.readings) {
      if (r.isDiscarded || r.status === "rejected") {
        const tag = r.isDiscarded ? "Discarded" : "Rejected";
        rejectedReadingsList.push(
          `- **${f.id} / ${r.id} — ${r.label}** _(${tag})_: ${r.rejectedReason || r.discardReason || "Ruled out."}`
        );
      }
    }
  }
  for (const c of rejectedClaims) {
    rejectedReadingsList.push(
      `- **${c.id}** ${c.description} _(Rejected claim)_: ${c.humanNote || "Ruled out during review."}`
    );
  }
  if (rejectedReadingsList.length === 0) {
    lines.push("_No readings or claims have been rejected._");
  } else {
    lines.push(...rejectedReadingsList);
  }
  lines.push("");

  // 7. Client clarification questions
  lines.push("## 7. Client clarification questions (ranked)");
  lines.push("");
  lines.push(
    "_Priority heuristic: `P = D + 2K + U` (D = differing dimensions 0–5, K = dependent open decisions, U = 1 unclear / 2 missing)._"
  );
  lines.push("");
  let qNum = 1;
  for (const f of openForks) {
    lines.push(`${qNum++}. **[P=${f.priority.score} · ${f.id}]** ${f.clientQuestion}`);
  }
  for (const m of missingOpen) {
    lines.push(`${qNum++}. **[P=${m.priority.score} · ${m.id}]** ${m.suggestedQuestion}`);
  }
  if (qNum === 1) {
    lines.push("_No open clarification questions remain._");
  }
  lines.push("");

  // 8. Deliverables checklist
  lines.push("## 8. Deliverables checklist");
  lines.push("");
  lines.push("### Confirmed deliverables");
  lines.push("");
  if (confirmedDeliverables.length === 0) {
    lines.push("_None confirmed yet._");
  } else {
    for (const d of confirmedDeliverables) {
      lines.push(`- [${d.checked ? "x" : " "}] ${d.text} — _${d.evidence}_`);
    }
  }
  lines.push("");
  lines.push("### To be confirmed (NOT confirmed deliverables)");
  lines.push("");
  if (tbcDeliverables.length === 0) {
    lines.push("_No open items pending confirmation._");
  } else {
    for (const d of tbcDeliverables) {
      lines.push(`- [ ] ${d.text} — _${d.evidence}_`);
    }
  }
  lines.push("");

  return lines.join("\n");
}
