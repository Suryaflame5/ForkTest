"use client";

import React, { useMemo, useState } from "react";
import { Check, Clipboard, GitBranch, RefreshCw, ShieldCheck } from "lucide-react";
import type { AnalysisSession, InterpretationFork, MissingEssentialItem } from "@/lib/types";

type MatchTarget =
  | { kind: "fork"; id: string; label: string; detail: string; score: number; fork: InterpretationFork }
  | { kind: "missing"; id: string; label: string; detail: string; score: number; item: MissingEssentialItem };

interface RoundThreeViewProps {
  session: AnalysisSession;
  onResolveFork: (forkId: string, readingId: string | null, customAnswer: string | undefined, reply: string) => void;
  onAnswerMissing: (itemId: string, reply: string) => void;
  onReopenFork: (forkId: string, reason: string) => void;
  onReopenMissing: (itemId: string) => void;
}

const STOP_WORDS = new Set(["the","a","an","and","or","to","of","for","in","on","at","is","are","be","with","it","this","that","we","you","i","our","your","they","them","will","would","can","could","should","please","client","reply","need","want","also","from","as","by","after","before","not","no","yes","do","does","did","have","has","had","customer","customers","buyer","buyers","user","users"]);

function terms(value: string): Set<string> {
  const aliases: Record<string, string> = {
    register: "account",
    registering: "account",
    registration: "account",
    signup: "account",
    sign: "account",
    signing: "account",
    login: "account",
    logging: "account",
    profile: "account",
    profiles: "account",
    buy: "purchase",
    buying: "purchase",
    bought: "purchase",
    purchasing: "purchase",
    order: "purchase",
    ordering: "purchase",
  };
  const words = value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(words
    .filter((word) => !STOP_WORDS.has(word))
    .map((word) => aliases[word] ?? (word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word)));
}

function overlapScore(a: string, b: string): number {
  const left = terms(a);
  const right = terms(b);
  if (!left.size || !right.size) return 0;
  let hits = 0;
  for (const word of left) if (right.has(word)) hits++;
  return hits;
}

function selectedReading(fork: InterpretationFork) {
  return fork.readings.find((reading) => reading.id === fork.selectedReadingId);
}

function decisionText(fork: InterpretationFork): string {
  const selected = selectedReading(fork);
  return selected
    ? `${fork.title}: ${selected.label} — ${selected.summary}`
    : `${fork.title}: ${fork.customAnswerText ?? "Client decision"}`;
}

function acceptanceMarkdown(session: AnalysisSession): string {
  const lines = [
    `# Acceptance scenarios — ${session.brief.title || session.title}`,
    "",
    "> Generated only from human-approved decisions. Review before treating these as contractual acceptance criteria.",
    "",
  ];
  let count = 0;
  for (const fork of session.forks.filter((item) => item.status === "resolved")) {
    const selected = selectedReading(fork);
    if (selected) {
      const scenarios = fork.scenarios.filter((scenario) => scenario.expectedByReading[selected.id]);
      if (scenarios.length > 0) {
        for (const scenario of scenarios) {
          count++;
          lines.push(`## ${count}. ${fork.title}`);
          lines.push(`- **Given** ${scenario.situation}`);
          lines.push(`- **When** the system follows the approved decision “${selected.label}”`);
          lines.push(`- **Then** ${scenario.expectedByReading[selected.id]}`);
          lines.push("");
        }
      } else if (selected.dimensions.acceptance_check) {
        count++;
        lines.push(`## ${count}. ${fork.title}`);
        lines.push("- **Given** the original client requirement");
        lines.push(`- **When** the system implements “${selected.label}”`);
        lines.push(`- **Then** ${selected.dimensions.acceptance_check}`);
        lines.push("");
      }
    } else if (fork.customAnswerText?.trim()) {
      count++;
      lines.push(`## ${count}. ${fork.title}`);
      lines.push("- **Given** the original client requirement and the recorded client clarification");
      lines.push("- **When** the relevant workflow is exercised");
      lines.push(`- **Then** the system follows this approved decision: ${fork.customAnswerText}`);
      lines.push("");
    }
  }
  for (const item of session.missingItems.filter((entry) => entry.status === "answered" && entry.clientReply)) {
    count++;
    lines.push(`## ${count}. ${item.label}`);
    lines.push("- **Given** the approved client clarification");
    lines.push("- **When** the relevant workflow is exercised");
    lines.push(`- **Then** the system follows this confirmed requirement: ${item.clientReply}`);
    lines.push("");
  }
  if (!count) lines.push("_No approved decisions have acceptance scenarios yet._");
  return lines.join("\n");
}

export function RoundThreeView({ session, onResolveFork, onAnswerMissing, onReopenFork, onReopenMissing }: RoundThreeViewProps) {
  const [clientReply, setClientReply] = useState("");
  const [impactMessage, setImpactMessage] = useState("");
  const [impactChecked, setImpactChecked] = useState(false);
  const [copied, setCopied] = useState(false);
  const [readingChoices, setReadingChoices] = useState<Record<string, string>>({});
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});

  const targets = useMemo<MatchTarget[]>(() => {
    const openForks = session.forks.filter((fork) => fork.status === "open" || fork.status === "reopened");
    const openMissing = session.missingItems.filter((item) => item.status === "missing" || item.status === "needs_check");
    return [
      ...openForks.map((fork) => ({
        kind: "fork" as const,
        id: fork.id,
        label: fork.title,
        detail: fork.clientQuestion,
        score: overlapScore(clientReply, `${fork.title} ${fork.origin === "retest_followup" ? "" : fork.sourcePhrase} ${fork.readings.map((r) => `${r.label} ${r.summary}`).join(" ")}`),
        fork,
      })),
      ...openMissing.map((item) => ({
        kind: "missing" as const,
        id: item.id,
        label: item.label,
        detail: item.suggestedQuestion,
        score: overlapScore(clientReply, `${item.label} ${item.description}`),
        item,
      })),
    ].sort((a, b) => b.score - a.score);
  }, [session, clientReply]);

  const impactCandidates = useMemo(() => {
    if (!impactChecked || !impactMessage.trim()) return [];
    const contradictionCue = /\b(actually|instead|rather than|no longer|not anymore|don't|do not|doesn't|does not|remove|drop|cancel|change|replace|stop|never|must not|should not|must|require|requires|required|mandatory|compulsory|won't|will not)\b/i.test(impactMessage);
    if (!contradictionCue) return [];
    const confirmedForks = session.forks.filter((fork) => fork.status === "resolved");
    const confirmedMissing = session.missingItems.filter((item) => item.status === "answered" && item.clientReply);
    const forkMatches = confirmedForks.map((fork) => {
      const oldDecision = decisionText(fork);
      const score = overlapScore(impactMessage, `${fork.title} ${oldDecision}`);
      return { kind: "fork" as const, id: fork.id, label: fork.title, oldDecision, oldEvidence: fork.clientReply || oldDecision, score, fork };
    });
    const missingMatches = confirmedMissing.map((item) => {
      const oldDecision = `${item.label}: ${item.clientReply}`;
      const score = overlapScore(impactMessage, oldDecision);
      return { kind: "missing" as const, id: item.id, label: item.label, oldDecision, oldEvidence: item.clientReply || oldDecision, score, item };
    });
    return [...forkMatches, ...missingMatches].filter((match) => match.score >= 2).sort((a, b) => b.score - a.score);
  }, [session, impactMessage, impactChecked]);

  const acceptanceText = useMemo(() => acceptanceMarkdown(session), [session]);

  async function copyAcceptance() {
    try {
      await navigator.clipboard.writeText(acceptanceText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  }

  function approveTarget(target: MatchTarget) {
    const reply = clientReply.trim();
    if (!reply) return;
    if (target.kind === "missing") {
      onAnswerMissing(target.id, reply);
      return;
    }
    const choice = readingChoices[target.id] ?? "";
    if (choice === "__custom__") {
      const custom = customAnswers[target.id]?.trim();
      if (!custom) return;
      onResolveFork(target.id, null, custom, reply);
    } else if (choice) {
      onResolveFork(target.id, choice, undefined, reply);
    }
  }

  const activeTargets = targets.filter((target) => target.score >= 2);
  const hasContradictionCue = /\b(actually|instead|rather than|no longer|not anymore|don't|do not|doesn't|does not|remove|drop|cancel|change|replace|stop|never|must not|should not|must|require|requires|required|mandatory|compulsory|won't|will not)\b/i.test(impactMessage);

  return (
    <div className="space-y-8">
      <section className="border border-[#141413] bg-white p-5 md:p-6">
        <div className="mb-4 flex items-start gap-3">
          <GitBranch className="mt-0.5 h-5 w-5 text-[#D94E1F]" />
          <div>
            <h2 className="text-base font-bold text-[#141413]">Reply-to-resolve</h2>
            <p className="mt-1 text-xs leading-5 text-[#76736B]">Paste a client message. ForkTest ranks likely open decisions it addresses. Every match still requires your explicit approval.</p>
          </div>
        </div>
        <label htmlFor="round-three-client-reply" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#52504A]">Client reply · preserve the original wording</label>
        <textarea id="round-three-client-reply" value={clientReply} onChange={(event) => setClientReply(event.target.value)} rows={4} maxLength={5000} placeholder="Paste the client's full response here…" className="w-full border border-[#141413] bg-[#FAF8F4] px-3 py-2.5 text-sm text-[#141413] outline-none focus:ring-2 focus:ring-[#D94E1F]/30" />
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#76736B]">{clientReply.trim().length} characters · no automatic confirmations</span>
          <span className="font-mono text-[10px] text-[#76736B]">{activeTargets.length} possible matches</span>
        </div>
        {clientReply.trim() && (
          <div className="mt-4 space-y-3">
            {activeTargets.length === 0 ? (
              <p className="border border-dashed border-[#C8C2B7] p-4 text-xs text-[#76736B]">No strong keyword match found. Do not force a decision; use the original decision review if this reply needs interpretation.</p>
            ) : activeTargets.map((target) => (
              <article key={target.id} className="border border-[#DDD8CE] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] text-[#D94E1F]">{target.id} · {target.kind === "fork" ? "Interpretation fork" : "Missing essential"}</span>
                    <h3 className="mt-1 text-sm font-semibold">{target.label}</h3>
                    <p className="mt-1 text-xs text-[#76736B]">{target.detail}</p>
                  </div>
                  <span className="font-mono text-[10px] text-[#76736B]">keyword overlap {target.score}</span>
                </div>
                {target.kind === "fork" ? (
                  <div className="mt-3 space-y-2">
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-[#52504A]" htmlFor={`reply-choice-${target.id}`}>Decision to approve</label>
                    <select id={`reply-choice-${target.id}`} value={readingChoices[target.id] ?? ""} onChange={(event) => setReadingChoices((current) => ({ ...current, [target.id]: event.target.value }))} className="w-full border border-[#C8C2B7] bg-white px-3 py-2 text-xs">
                      <option value="">Choose only if the reply clearly confirms it…</option>
                      {target.fork.readings.filter((reading) => !reading.isDiscarded).map((reading) => <option key={reading.id} value={reading.id}>{reading.id} — {reading.label}</option>)}
                      <option value="__custom__">Neither — record a different answer</option>
                    </select>
                    {readingChoices[target.id] === "__custom__" && <input value={customAnswers[target.id] ?? ""} onChange={(event) => setCustomAnswers((current) => ({ ...current, [target.id]: event.target.value }))} placeholder="State the client's actual decision…" className="mt-2 w-full border border-[#C8C2B7] px-3 py-2 text-xs" />}
                  </div>
                ) : (
                  <p className="mt-3 border-l-2 border-[#D94E1F] pl-3 text-xs text-[#52504A]">This reply may answer the missing item. The entire pasted reply will be stored as its evidence.</p>
                )}
                <div className="mt-3 flex justify-end">
                  <button type="button" onClick={() => approveTarget(target)} disabled={target.kind === "fork" && (!(readingChoices[target.id]) || (readingChoices[target.id] === "__custom__" && !customAnswers[target.id]?.trim()))} className="inline-flex items-center gap-1.5 border border-[#141413] bg-[#141413] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-35">
                    <Check className="h-3.5 w-3.5" /> Approve this match
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="border border-[#141413] bg-white p-5 md:p-6">
        <div className="mb-4 flex items-start gap-3">
          <RefreshCw className="mt-0.5 h-5 w-5 text-[#D94E1F]" />
          <div>
            <h2 className="text-base font-bold text-[#141413]">Change-impact check</h2>
            <p className="mt-1 text-xs leading-5 text-[#76736B]">Compare a later client message with approved decisions. This conservative check flags only messages with an explicit change/negation cue and a matching decision reference. It never reopens anything automatically.</p>
          </div>
        </div>
        <label htmlFor="round-three-impact-message" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-[#52504A]">Later client message</label>
        <textarea id="round-three-impact-message" value={impactMessage} onChange={(event) => { setImpactMessage(event.target.value); setImpactChecked(false); }} rows={3} maxLength={5000} placeholder="Paste the latest client update…" className="w-full border border-[#141413] bg-[#FAF8F4] px-3 py-2.5 text-sm text-[#141413]" />
        <button type="button" onClick={() => setImpactChecked(true)} disabled={!impactMessage.trim()} className="mt-3 border border-[#141413] bg-[#141413] px-4 py-2 text-xs font-semibold text-white disabled:opacity-35">Check confirmed decisions</button>
        {impactChecked && (
          <div className="mt-4 space-y-3">
            {!hasContradictionCue ? (
              <p className="border border-[#DDD8CE] p-3 text-xs text-[#76736B]">No explicit change or contradiction cue detected. No decision was changed. Review manually if the wording implies a subtler change.</p>
            ) : impactCandidates.length === 0 ? (
              <p className="border border-[#DDD8CE] p-3 text-xs text-[#76736B]">A change cue was found, but it could not be linked confidently to an approved decision. No decision was changed.</p>
            ) : impactCandidates.map((candidate) => (
              <article key={candidate.id} className="border border-[#D94E1F] bg-[#FAF8F4] p-4">
                <span className="font-mono text-[10px] font-semibold text-[#D94E1F]">POTENTIAL CONTRADICTION · {candidate.id}</span>
                <h3 className="mt-1 text-sm font-semibold">{candidate.label}</h3>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div><p className="text-[10px] font-bold uppercase text-[#76736B]">Previously approved evidence</p><blockquote className="mt-1 border-l-2 border-[#141413] pl-3 text-xs">{candidate.oldEvidence}</blockquote><p className="mt-1 text-[11px] text-[#52504A]">{candidate.oldDecision}</p></div>
                  <div><p className="text-[10px] font-bold uppercase text-[#76736B]">New client evidence</p><blockquote className="mt-1 border-l-2 border-[#D94E1F] pl-3 text-xs">{impactMessage}</blockquote></div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button type="button" onClick={() => candidate.kind === "fork" ? onReopenFork(candidate.id, `Potential contradiction. Previous decision: "${candidate.oldEvidence}". New client message: "${impactMessage}". Reopened by reviewer for confirmation.`) : onReopenMissing(candidate.id)} className="border border-[#D94E1F] bg-[#D94E1F] px-3 py-2 text-xs font-semibold text-white">Reopen for human review</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="border border-[#141413] bg-white p-5 md:p-6">
        <div className="mb-4 flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-[#D94E1F]" />
          <div>
            <h2 className="text-base font-bold text-[#141413]">Acceptance scenarios</h2>
            <p className="mt-1 text-xs leading-5 text-[#76736B]">Generate Given / When / Then checks only from approved decisions. Unresolved assumptions are excluded.</p>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[#76736B]">{session.forks.filter((fork) => fork.status === "resolved").length + session.missingItems.filter((item) => item.status === "answered").length} approved decisions in scope</span>
          <button type="button" onClick={copyAcceptance} className="inline-flex items-center gap-1.5 border border-[#141413] px-3 py-2 text-xs font-semibold hover:bg-[#EFECE5]"><Clipboard className="h-3.5 w-3.5" />{copied ? "Copied" : "Copy acceptance criteria"}</button>
        </div>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap border border-[#DDD8CE] bg-[#FAF8F4] p-3 text-xs leading-5 text-[#52504A]">{acceptanceText}</pre>
      </section>
    </div>
  );
}
