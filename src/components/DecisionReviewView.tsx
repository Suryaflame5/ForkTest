"use client";

import React, { useState } from "react";
import { ArrowUpRight, Check, Clock, Copy, RotateCcw } from "lucide-react";
import { sortForksByPriority } from "@/lib/engine/prioritiser";
import type { AnalysisSession } from "@/lib/types";

interface DecisionReviewViewProps {
  session: AnalysisSession;
  onOpenFork: (forkId: string) => void;
  onReopenFork: (forkId: string, reason: string) => void;
}

export function DecisionReviewView({
  session,
  onOpenFork,
  onReopenFork,
}: DecisionReviewViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sortedForks = sortForksByPriority(session.forks);
  const openForks = sortedForks.filter(
    (f) => f.status === "open" || f.status === "reopened"
  );
  const resolvedForks = sortedForks.filter((f) => f.status === "resolved");
  const missingOpen = session.missingItems.filter(
    (m) => m.status === "missing" || m.status === "needs_check"
  );

  const reversedHistory = [...session.history].sort((a, b) => b.seq - a.seq);

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore gracefully
    }
  }

  function copyAllQuestions() {
    const lines: string[] = [];
    let i = 1;
    for (const f of openForks) {
      lines.push(`${i++}. [P=${f.priority.score} · ${f.id}] ${f.clientQuestion}`);
    }
    for (const m of missingOpen) {
      lines.push(`${i++}. [P=${m.priority.score} · ${m.id}] ${m.suggestedQuestion}`);
    }
    copyText("all-q", lines.join("\n"));
  }

  return (
    <div className="space-y-10">
      {/* Ranked Client Clarification Questions */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#141413] pb-3">
          <div>
            <h2 className="text-lg font-bold tracking-[-0.02em] text-[#141413]">
              Ranked client clarification queue (
              {openForks.length + missingOpen.length} open)
            </h2>
            <p className="text-xs text-[#76736B]">
              Ordered by initial heuristic <code>P = D + 2K + U</code> — answer
              highest-impact forks first.
            </p>
          </div>
          {openForks.length + missingOpen.length > 0 && (
            <button
              type="button"
              onClick={copyAllQuestions}
              className="inline-flex items-center gap-1.5 border border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#EFECE5]"
            >
              {copiedKey === "all-q" ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied all questions
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy all questions
                </>
              )}
            </button>
          )}
        </div>

        {openForks.length === 0 && missingOpen.length === 0 ? (
          <div className="border border-[#141413] bg-[#FFFFFF] p-5 text-sm text-[#141413]">
            All clarification questions have been answered. Inspect the Verified
            Brief tab to review and export.
          </div>
        ) : (
          <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] bg-[#FFFFFF]">
            {openForks.map((f) => (
              <div
                key={f.id}
                className="flex flex-col gap-3 p-4 md:flex-row md:items-start md:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-[#D94E1F] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFFFFF]">
                      P = {f.priority.score}
                    </span>
                    <span className="font-mono text-[11px] text-[#76736B]">
                      {f.id} · {f.priority.formula}
                    </span>
                    {f.status === "reopened" && (
                      <span className="bg-[#FDEEE8] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#D94E1F]">
                        Reopened
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#141413]">
                    {f.title}
                  </p>
                  <p className="mt-1 font-serif text-[15px] italic text-[#52504A]">
                    &ldquo;{f.clientQuestion}&rdquo;
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(f.id, f.clientQuestion)}
                    className="inline-flex items-center gap-1 border border-[#DDD8CE] px-2.5 py-1.5 text-xs text-[#52504A] hover:border-[#141413] hover:text-[#141413]"
                  >
                    {copiedKey === f.id ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === f.id ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFork(f.id)}
                    className="inline-flex items-center gap-1 border border-[#141413] bg-[#141413] px-3 py-1.5 text-xs font-semibold text-[#F7F5F0] hover:bg-[#2E2D2A]"
                  >
                    Resolve
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            {missingOpen.map((m) => (
              <div
                key={m.id}
                className="flex flex-col gap-3 bg-[#FAF8F4] p-4 md:flex-row md:items-start md:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-[#141413] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] font-bold text-[#141413]">
                      P = {m.priority.score}
                    </span>
                    <span className="font-mono text-[11px] text-[#76736B]">
                      {m.id} · Missing essential · {m.priority.formula}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-[#141413]">
                    {m.label}
                  </p>
                  <p className="mt-1 font-serif text-[14px] italic text-[#52504A]">
                    &ldquo;{m.suggestedQuestion}&rdquo;
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(m.id, m.suggestedQuestion)}
                  className="inline-flex shrink-0 items-center gap-1 border border-[#DDD8CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#52504A] hover:border-[#141413]"
                >
                  {copiedKey === m.id ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === m.id ? "Copied" : "Copy"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Resolved Decisions */}
      {resolvedForks.length > 0 && (
        <section>
          <h2 className="mb-3 border-b border-[#141413] pb-2 text-sm font-bold uppercase tracking-[0.06em] text-[#141413]">
            Confirmed fork decisions ({resolvedForks.length})
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {resolvedForks.map((f) => {
              const chosen = f.readings.find(
                (r) => r.id === f.selectedReadingId
              );
              return (
                <div
                  key={f.id}
                  className="border border-[#141413] bg-[#FFFFFF] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#52504A]">
                      {f.id}
                    </span>
                    <span className="bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#F7F5F0]">
                      Confirmed
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-bold text-[#141413]">
                    {f.title}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#141413]">
                    {chosen
                      ? `${chosen.id}: ${chosen.label} — ${chosen.summary}`
                      : f.customAnswerText}
                  </p>
                  <p className="mt-2 border-l-2 border-[#D94E1F] pl-2.5 font-serif text-xs italic text-[#52504A]">
                    Reply: &ldquo;{f.clientReply}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onReopenFork(f.id, "Reopened from Decision Review view.")
                    }
                    className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-[#52504A] hover:text-[#D94E1F]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reopen
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Append-Only Decision History */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#141413] pb-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-[0.06em] text-[#141413]">
            <Clock className="h-4 w-4" />
            Decision history ({session.history.length} append-only records)
          </h2>
          <span className="font-mono text-[10px] text-[#76736B]">
            Earlier records are never overwritten
          </span>
        </div>

        <div className="overflow-x-auto border border-[#DDD8CE] bg-[#FFFFFF]">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#141413] bg-[#EFECE5]">
                <th className="w-12 px-3 py-2.5 font-mono text-[10px] uppercase text-[#52504A]">
                  #
                </th>
                <th className="px-3 py-2.5 font-semibold text-[#52504A]">
                  Target
                </th>
                <th className="px-3 py-2.5 font-semibold text-[#52504A]">
                  Change (previous → new)
                </th>
                <th className="px-3 py-2.5 font-semibold text-[#52504A]">
                  Evidence
                </th>
                <th className="px-3 py-2.5 font-semibold text-[#52504A]">
                  Actor
                </th>
                <th className="px-3 py-2.5 font-semibold text-[#52504A]">
                  Timestamp
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DDD8CE]">
              {reversedHistory.map((h) => (
                <tr key={h.id} className="align-top">
                  <td className="px-3 py-3 font-mono text-[11px] text-[#76736B]">
                    {String(h.seq).padStart(2, "0")}
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-mono text-[10px] font-semibold text-[#D94E1F]">
                      {h.targetId}
                    </div>
                    <div className="mt-0.5 font-medium text-[#141413]">
                      {h.targetLabel}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span className="text-[#76736B]">{h.previousState}</span>
                    <span className="mx-1.5 text-[#D94E1F]">→</span>
                    <span className="font-semibold text-[#141413]">
                      {h.newState}
                    </span>
                  </td>
                  <td className="max-w-[240px] px-3 py-3 font-serif italic text-[#52504A]">
                    {h.evidence || "—"}
                  </td>
                  <td className="px-3 py-3">
                    <span className="border border-[#DDD8CE] bg-[#FAF8F4] px-1.5 py-0.5 font-mono text-[10px] text-[#52504A]">
                      {h.actorLabel}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[10px] text-[#76736B]">
                    {new Date(h.timestamp).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
