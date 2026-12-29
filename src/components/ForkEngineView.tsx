"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  GitFork,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { sortForksByPriority } from "@/lib/engine/prioritiser";
import {
  COMPARISON_DIMENSIONS,
  type AnalysisSession,
  type RetestDiffSummary,
} from "@/lib/types";
import { ForkDiagram } from "./ForkDiagram";

interface ForkEngineViewProps {
  session: AnalysisSession;
  selectedForkId: string | null;
  onSelectFork: (forkId: string) => void;
  onSubmitDecision: (params: {
    forkId: string;
    selectedReadingId: string | null;
    customAnswerText?: string;
    clientReply: string;
  }) => Promise<void>;
  onReopenFork: (forkId: string, reason: string) => void;
  isRetesting: boolean;
  lastRetestDiff: RetestDiffSummary | null;
}

export function ForkEngineView({
  session,
  selectedForkId,
  onSelectFork,
  onSubmitDecision,
  onReopenFork,
  isRetesting,
  lastRetestDiff,
}: ForkEngineViewProps) {
  const sortedForks = sortForksByPriority(session.forks);
  const activeFork =
    sortedForks.find((f) => f.id === selectedForkId) ?? sortedForks[0] ?? null;

  const [chosenReading, setChosenReading] = useState<string>("__none__");
  const [replyText, setReplyText] = useState("");
  const [customText, setCustomText] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState("");
  const [showReopenForm, setShowReopenForm] = useState(false);

  if (!activeFork) {
    return (
      <div className="border border-[#DDD8CE] bg-[#FFFFFF] p-10 text-center">
        <GitFork className="mx-auto h-6 w-6 text-[#76736B]" />
        <p className="mt-3 text-sm font-semibold text-[#141413]">
          No interpretation forks were generated for this request.
        </p>
        <p className="mt-1 text-xs text-[#76736B]">
          Check the Analysis tab for doubtful claims or the Missing essentials
          checklist.
        </p>
      </div>
    );
  }

  const activeReadings = activeFork.readings.filter((r) => !r.isDiscarded);
  const discardedReadings = activeFork.readings.filter((r) => r.isDiscarded);
  const defaultReadingId =
    chosenReading === "__none__" ||
    !activeReadings.some((r) => r.id === chosenReading)
      ? activeReadings[0]?.id ?? "__custom__"
      : chosenReading;

  const isCustomChoice = defaultReadingId === "__custom__";

  async function handleCopyQuestion(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures gracefully
    }
  }

  async function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim() || !activeFork) return;
    await onSubmitDecision({
      forkId: activeFork.id,
      selectedReadingId: isCustomChoice ? null : defaultReadingId,
      customAnswerText: isCustomChoice ? customText.trim() || replyText.trim() : undefined,
      clientReply: replyText.trim(),
    });
    setReplyText("");
    setCustomText("");
    setChosenReading("__none__");
  }

  return (
    <div className="space-y-6">
      {/* Live Retest Diff Banner */}
      {lastRetestDiff && (
        <div className="border border-[#141413] bg-[#141413] p-4 text-[#F7F5F0]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#EAB39E]">
              <Sparkles className="h-3.5 w-3.5" />
              Specification retest completed
            </span>
            <span className="font-mono text-[10px] text-[#C8C2B7]">
              {lastRetestDiff.usedAi
                ? "Gemini + deterministic comparator"
                : "Deterministic reconciliation"}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-[#F7F5F0]">
            {lastRetestDiff.summary}
          </p>
          {(lastRetestDiff.newForkIds.length > 0 ||
            lastRetestDiff.reopenedForkIds.length > 0) && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {lastRetestDiff.newForkIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectFork(id)}
                  className="border border-[#D94E1F] bg-[#D94E1F] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#FFFFFF]"
                >
                  New follow-up fork: {id} →
                </button>
              ))}
              {lastRetestDiff.reopenedForkIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectFork(id)}
                  className="border border-[#EAB39E] px-2.5 py-1 font-mono text-[11px] text-[#EAB39E]"
                >
                  Reopened: {id} →
                </button>
              ))}
            </div>
          )}
          {lastRetestDiff.warning && (
            <p className="mt-2 text-xs text-[#EAB39E]">
              Note: {lastRetestDiff.warning}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[300px_1fr] lg:items-start">
        {/* LEFT RAIL: Ranked Forks by P = D + 2K + U */}
        <aside className="space-y-3">
          <div className="flex items-center justify-between border-b border-[#141413] pb-2">
            <h2 className="text-xs font-bold uppercase tracking-[0.08em] text-[#141413]">
              Ranked decisions ({sortedForks.length})
            </h2>
            <span className="font-mono text-[10px] text-[#76736B]">
              P = D + 2K + U
            </span>
          </div>

          <div className="space-y-2">
            {sortedForks.map((fork) => {
              const isSelected = fork.id === activeFork.id;
              const isOpen = fork.status === "open" || fork.status === "reopened";

              return (
                <button
                  key={fork.id}
                  type="button"
                  onClick={() => {
                    onSelectFork(fork.id);
                    setChosenReading("__none__");
                    setShowReopenForm(false);
                  }}
                  className={`w-full border p-3.5 text-left transition-colors ${
                    isSelected
                      ? "border-[#141413] bg-[#FFFFFF] ring-1 ring-[#141413]"
                      : isOpen
                        ? "border-[#DDD8CE] bg-[#FFFFFF] hover:border-[#D94E1F]"
                        : "border-dashed border-[#C8C2B7] bg-[#F3F0E9] hover:border-[#141413]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#52504A]">
                      {fork.id}
                    </span>
                    <span
                      className={`font-mono text-xs font-bold ${
                        isOpen ? "text-[#D94E1F]" : "text-[#141413]"
                      }`}
                    >
                      {isOpen
                        ? `P = ${fork.priority.score}`
                        : fork.status === "resolved"
                          ? "Resolved"
                          : "Merged"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold leading-snug text-[#141413]">
                    {fork.title}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-[#76736B]">
                    <span>{fork.priority.formula}</span>
                    <span>{fork.differingDimensions.length}/5 differ</span>
                  </div>
                  {fork.status === "reopened" && (
                    <span className="mt-2 inline-block bg-[#FDEEE8] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#D94E1F]">
                      Reopened
                    </span>
                  )}
                  {fork.origin === "retest_followup" && (
                    <span className="mt-2 inline-block border border-[#D94E1F] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#D94E1F]">
                      Opened by reply
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="border-t border-[#DDD8CE] pt-3 text-[11px] leading-relaxed text-[#76736B]">
            <strong>Heuristic disclaimer:</strong> <code>P = D + 2K + U</code>{" "}
            ranks decisions using differing dimensions (D, 0–5), dependent open
            decisions (K), and uncertainty (U=1 unclear, U=2 missing). It is an
            initial prioritisation heuristic, not a scientifically validated
            score.
          </p>
        </aside>

        {/* RIGHT: Active Interpretation Fork Workspace */}
        <div className="space-y-6">
          {/* Header & Priority Breakdown */}
          <div className="border-b border-[#141413] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[#52504A]">
                  {activeFork.id}
                </span>
                <span
                  className={`px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                    activeFork.status === "resolved"
                      ? "bg-[#141413] text-[#F7F5F0]"
                      : activeFork.status === "merged_no_fork"
                        ? "border border-[#A8A39A] text-[#52504A]"
                        : "bg-[#FDEEE8] text-[#D94E1F]"
                  }`}
                >
                  {activeFork.status.replace(/_/g, " ")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                <span className="text-[#76736B]">
                  D={activeFork.priority.D} · K={activeFork.priority.K} · U=
                  {activeFork.priority.U}
                </span>
                <span className="border border-[#141413] bg-[#FFFFFF] px-2.5 py-1 font-bold text-[#141413]">
                  P = {activeFork.priority.score}
                </span>
              </div>
            </div>

            <h2 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-[#141413]">
              {activeFork.title}
            </h2>

            {activeFork.reopenedReason && (
              <div className="mt-3 border border-[#D94E1F] bg-[#FDEEE8] p-3 text-xs text-[#141413]">
                <strong className="text-[#D94E1F]">Reopened:</strong>{" "}
                {activeFork.reopenedReason}
              </div>
            )}

            {activeFork.mergedNotes.length > 0 && (
              <div className="mt-3 border border-[#DDD8CE] bg-[#EFECE5] p-3 text-xs text-[#52504A]">
                <strong>Comparator merged duplicate readings:</strong>{" "}
                {activeFork.mergedNotes.map((n, i) => (
                  <span key={i}>
                    Merged <code>{n.mergedId}</code> ({n.mergedLabel}) into{" "}
                    <code>{n.keptId}</code> ({n.keptLabel}) — {n.reason}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Branching Diagram */}
          <ForkDiagram fork={activeFork} />

          {/* 5-Dimension Field-by-Field Consequence Comparison Table */}
          <section className="border border-[#DDD8CE] bg-[#FFFFFF]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD8CE] bg-[#EFECE5] px-4 py-2.5">
              <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#141413]">
                Consequences, compared field by field
              </h3>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#52504A]">
                <span className="inline-block h-2 w-2 rounded-full bg-[#D94E1F]" />
                Orange dot marks differing dimensions (
                {activeFork.differingDimensions.length}/5)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#141413] bg-[#FAF8F4]">
                    <th className="w-[180px] px-4 py-2.5 font-semibold uppercase tracking-wide text-[#52504A]">
                      Dimension
                    </th>
                    {activeReadings.map((r) => (
                      <th
                        key={r.id}
                        className="px-4 py-2.5 font-semibold text-[#141413]"
                      >
                        <span className="mr-1.5 font-mono text-[#D94E1F]">
                          {r.id}
                        </span>
                        {r.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDD8CE]">
                  {COMPARISON_DIMENSIONS.map((dim) => {
                    const differs = activeFork.differingDimensions.includes(
                      dim.key
                    );
                    const isAcceptance = dim.key === "acceptance_check";

                    return (
                      <tr
                        key={dim.key}
                        className={
                          differs && isAcceptance
                            ? "bg-[#FDEEE8]/70"
                            : differs
                              ? "bg-[#FFFFFF]"
                              : "bg-[#FAF8F4] text-[#76736B]"
                        }
                      >
                        <td className="px-4 py-3 font-semibold text-[#141413]">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className={`inline-block h-2 w-2 rounded-full ${
                                differs ? "bg-[#D94E1F]" : "bg-[#D4CFC5]"
                              }`}
                            />
                            {dim.label}
                          </span>
                        </td>
                        {activeReadings.map((r) => (
                          <td
                            key={r.id}
                            className={`px-4 py-3 leading-relaxed ${
                              differs ? "text-[#141413]" : "text-[#76736B]"
                            }`}
                          >
                            {r.dimensions[dim.key]}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Concrete Test Situations (The Fork Test) */}
          {activeFork.scenarios.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#141413]">
                The fork test — concrete situations
              </h3>
              {activeFork.scenarios.map((sc) => (
                <div
                  key={sc.id}
                  className="border border-[#141413] bg-[#FFFFFF] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#76736B]">
                      Situation · {sc.id}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-semibold uppercase ${
                        sc.distinguishes ? "text-[#D94E1F]" : "text-[#76736B]"
                      }`}
                    >
                      {sc.distinguishes
                        ? `Differs (${sc.differsBetween.join(", ")})`
                        : "Same outcome"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#141413]">
                    {sc.situation}
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {activeReadings.map((r) => (
                      <div
                        key={r.id}
                        className="border border-[#DDD8CE] bg-[#FAF8F4] p-3"
                      >
                        <div className="font-mono text-[10px] font-semibold text-[#D94E1F]">
                          Reading {r.id} · {r.label}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#141413]">
                          {sc.expectedByReading[r.id] || "Not specified"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Client Question Card */}
          <section className="border border-[#EAB39E] bg-[#FDEEE8] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#9E3512]">
                Question to send to the client
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopyQuestion(activeFork.clientQuestion, activeFork.id)
                }
                className="inline-flex items-center gap-1.5 border border-[#141413] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#EFECE5]"
              >
                {copiedId === activeFork.id ? (
                  <>
                    <Check className="h-3 w-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy question
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 font-serif text-lg italic leading-snug text-[#141413]">
              &ldquo;{activeFork.clientQuestion}&rdquo;
            </p>
          </section>

          {/* Human Decision / Client Reply Form */}
          {activeFork.status === "resolved" ? (
            <section className="border border-[#141413] bg-[#141413] p-5 text-[#F7F5F0]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#EAB39E]">
                  Decision recorded · client-confirmed
                </span>
                {activeFork.clientReplyAt && (
                  <span className="font-mono text-[10px] text-[#C8C2B7]">
                    {new Date(activeFork.clientReplyAt).toLocaleString()}
                  </span>
                )}
              </div>
              <p className="mt-2 text-base font-semibold">
                {activeFork.selectedReadingId
                  ? `Selected ${activeFork.selectedReadingId}: ${
                      activeFork.readings.find(
                        (r) => r.id === activeFork.selectedReadingId
                      )?.label
                    }`
                  : `Custom answer: ${activeFork.customAnswerText}`}
              </p>
              <p className="mt-2 border-l-2 border-[#D94E1F] pl-3 font-serif text-sm italic text-[#EAE6DE]">
                Stored reply evidence: &ldquo;{activeFork.clientReply}&rdquo;
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {!showReopenForm ? (
                  <button
                    type="button"
                    onClick={() => setShowReopenForm(true)}
                    className="inline-flex items-center gap-1.5 border border-[#C8C2B7] px-3 py-1.5 text-xs font-semibold text-[#F7F5F0] hover:bg-[#2E2D2A]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reopen decision (keeps history)
                  </button>
                ) : (
                  <div className="flex w-full flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={reopenReason}
                      onChange={(e) => setReopenReason(e.target.value)}
                      placeholder="Why is this decision being reopened?"
                      className="flex-1 border border-[#C8C2B7] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#141413]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onReopenFork(activeFork.id, reopenReason);
                        setReopenReason("");
                        setShowReopenForm(false);
                      }}
                      className="border border-[#D94E1F] bg-[#D94E1F] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF]"
                    >
                      Confirm reopen
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowReopenForm(false)}
                      className="border border-[#C8C2B7] px-3 py-1.5 text-xs text-[#F7F5F0]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </section>
          ) : (
            <form
              onSubmit={handleRecord}
              className="border border-[#141413] bg-[#FFFFFF] p-5"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD8CE] pb-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#141413]">
                  Record client reply &amp; approve decision
                </h3>
                <span className="text-[11px] text-[#76736B]">
                  Nothing auto-confirms without human approval
                </span>
              </div>

              <div className="space-y-2">
                {activeReadings.map((r) => (
                  <label
                    key={r.id}
                    className={`flex cursor-pointer items-start gap-3 border p-3 transition-colors ${
                      defaultReadingId === r.id
                        ? "border-[#141413] bg-[#FAF8F4]"
                        : "border-[#DDD8CE] hover:border-[#A8A39A]"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`fork-choice-${activeFork.id}`}
                      checked={defaultReadingId === r.id}
                      onChange={() => setChosenReading(r.id)}
                      className="mt-0.5 accent-[#D94E1F]"
                    />
                    <div>
                      <span className="font-mono text-xs font-bold text-[#D94E1F]">
                        {r.id}
                      </span>{" "}
                      <span className="text-sm font-semibold text-[#141413]">
                        {r.label}
                      </span>
                      <p className="text-xs text-[#52504A]">{r.summary}</p>
                    </div>
                  </label>
                ))}

                <label
                  className={`flex cursor-pointer items-start gap-3 border p-3 transition-colors ${
                    isCustomChoice
                      ? "border-[#141413] bg-[#FAF8F4]"
                      : "border-[#DDD8CE] hover:border-[#A8A39A]"
                  }`}
                >
                  <input
                    type="radio"
                    name={`fork-choice-${activeFork.id}`}
                    checked={isCustomChoice}
                    onChange={() => setChosenReading("__custom__")}
                    className="mt-0.5 accent-[#D94E1F]"
                  />
                  <div className="w-full">
                    <span className="text-sm font-semibold text-[#141413]">
                      None of these — record a different client choice
                    </span>
                    {isCustomChoice && (
                      <input
                        type="text"
                        value={customText}
                        onChange={(e) => setCustomText(e.target.value)}
                        placeholder="Summarize the chosen rule in one sentence…"
                        className="mt-2 w-full border border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#141413]"
                      />
                    )}
                  </div>
                </label>
              </div>

              <div className="mt-4">
                <label
                  htmlFor="client-reply-input"
                  className="block text-[11px] font-semibold uppercase tracking-wide text-[#52504A]"
                >
                  Client reply (stored verbatim as evidence)
                </label>
                <textarea
                  id="client-reply-input"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder={
                    session.mode === "sample" && activeFork.id === "FRK-01"
                      ? 'Example from proposal: "guest checkout is fine"'
                      : "Paste the client's exact reply message here…"
                  }
                  className="mt-1.5 w-full border border-[#141413] bg-[#FFFFFF] px-3 py-2 text-sm text-[#141413]"
                />
                {session.mode === "sample" && activeFork.id === "FRK-01" && (
                  <button
                    type="button"
                    onClick={() => {
                      setChosenReading("B");
                      setReplyText("guest checkout is fine");
                    }}
                    className="mt-1.5 text-[11px] font-medium text-[#D94E1F] hover:underline"
                  >
                    Fill demo reply: Reading B — &ldquo;guest checkout is fine&rdquo;
                  </button>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-[#76736B]">
                  Recording triggers specification retest &amp; appends to decision
                  history.
                </span>
                <button
                  type="submit"
                  disabled={!replyText.trim() || isRetesting}
                  className="inline-flex items-center gap-1.5 border border-[#D94E1F] bg-[#D94E1F] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#BD4017] disabled:border-[#C8C2B7] disabled:bg-[#C8C2B7]"
                >
                  <Send className="h-3.5 w-3.5" />
                  {isRetesting
                    ? "Recording & retesting…"
                    : "Approve decision & retest"}
                </button>
              </div>
            </form>
          )}

          {/* Discarded readings note */}
          {discardedReadings.length > 0 && (
            <div className="border border-dashed border-[#A8A39A] bg-[#F3F0E9] p-4 text-xs text-[#52504A]">
              <p className="font-semibold uppercase tracking-wide text-[#76736B]">
                Discarded reading(s) — contradicted source text
              </p>
              {discardedReadings.map((d) => (
                <p key={d.id} className="mt-1">
                  <strong>{d.label}:</strong> {d.discardReason}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
