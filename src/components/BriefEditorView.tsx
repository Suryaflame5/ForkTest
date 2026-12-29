"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy, Download, Plus, Trash2 } from "lucide-react";
import { renderBriefMarkdown } from "@/lib/engine/brief-renderer";
import { sortForksByPriority } from "@/lib/engine/prioritiser";
import type { AnalysisSession, DeliverableItem } from "@/lib/types";

interface BriefEditorViewProps {
  session: AnalysisSession;
  onUpdateBrief: (patch: {
    title?: string;
    summaryNote?: string;
    deliverables?: DeliverableItem[];
    editedMarkdownOverride?: string | null;
  }) => void;
}

export function BriefEditorView({
  session,
  onUpdateBrief,
}: BriefEditorViewProps) {
  const [viewMode, setViewMode] = useState<"structured" | "markdown">(
    "structured"
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newItemText, setNewItemText] = useState("");
  const [newItemStatus, setNewItemStatus] = useState<
    "confirmed" | "to_be_confirmed"
  >("to_be_confirmed");

  const generatedMarkdown = useMemo(
    () => renderBriefMarkdown(session),
    [session]
  );
  const activeMarkdown =
    session.brief.editedMarkdownOverride ?? generatedMarkdown;

  const confirmedDeliverables = session.brief.deliverables.filter(
    (d) => d.status === "confirmed"
  );
  const tbcDeliverables = session.brief.deliverables.filter(
    (d) => d.status === "to_be_confirmed"
  );

  const openForks = sortForksByPriority(session.forks).filter(
    (f) => f.status === "open" || f.status === "reopened"
  );
  const missingOpen = session.missingItems.filter(
    (m) => m.status === "missing" || m.status === "needs_check"
  );

  async function copyToClipboard(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore gracefully
    }
  }

  function handleDownloadMarkdown() {
    const blob = new Blob([activeMarkdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (session.brief.title || session.title || "forktest-brief")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    a.href = url;
    a.download = `${slug || "forktest-brief"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function toggleDeliverable(id: string) {
    const next = session.brief.deliverables.map((d) =>
      d.id === id ? { ...d, checked: !d.checked } : d
    );
    onUpdateBrief({ deliverables: next, editedMarkdownOverride: null });
  }

  function editDeliverableText(id: string, text: string) {
    const next = session.brief.deliverables.map((d) =>
      d.id === id ? { ...d, text } : d
    );
    onUpdateBrief({ deliverables: next, editedMarkdownOverride: null });
  }

  function removeCustomDeliverable(id: string) {
    const next = session.brief.deliverables.filter((d) => d.id !== id);
    onUpdateBrief({ deliverables: next, editedMarkdownOverride: null });
  }

  function addCustomDeliverable(e: React.FormEvent) {
    e.preventDefault();
    if (!newItemText.trim()) return;
    const item: DeliverableItem = {
      id: `CST-${Date.now().toString(36)}`,
      text: newItemText.trim(),
      status: newItemStatus,
      evidence:
        newItemStatus === "confirmed"
          ? "Added by reviewer (manual entry)"
          : "To be confirmed (manual entry)",
      sourceId: null,
      checked: newItemStatus === "confirmed",
      isCustom: true,
    };
    onUpdateBrief({
      deliverables: [...session.brief.deliverables, item],
      editedMarkdownOverride: null,
    });
    setNewItemText("");
  }

  function buildChecklistCopyText(): string {
    const lines: string[] = ["CONFIRMED DELIVERABLES"];
    for (const d of confirmedDeliverables) {
      lines.push(`- [${d.checked ? "x" : " "}] ${d.text} (${d.evidence})`);
    }
    lines.push("", "TO BE CONFIRMED (NOT CONFIRMED DELIVERABLES)");
    for (const d of tbcDeliverables) {
      lines.push(`- [ ] ${d.text} (${d.evidence})`);
    }
    return lines.join("\n");
  }

  function buildQuestionsCopyText(): string {
    const lines: string[] = [];
    let i = 1;
    for (const f of openForks) {
      lines.push(`${i++}. [P=${f.priority.score} · ${f.id}] ${f.clientQuestion}`);
    }
    for (const m of missingOpen) {
      lines.push(`${i++}. [P=${m.priority.score} · ${m.id}] ${m.suggestedQuestion}`);
    }
    return lines.join("\n") || "No open clarification questions remain.";
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#141413] pb-4">
        <div className="flex items-center gap-1 border border-[#141413] bg-[#FFFFFF] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("structured")}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === "structured"
                ? "bg-[#141413] text-[#F7F5F0]"
                : "text-[#52504A] hover:text-[#141413]"
            }`}
          >
            Structured editor
          </button>
          <button
            type="button"
            onClick={() => setViewMode("markdown")}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              viewMode === "markdown"
                ? "bg-[#141413] text-[#F7F5F0]"
                : "text-[#52504A] hover:text-[#141413]"
            }`}
          >
            Markdown source
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyToClipboard("questions", buildQuestionsCopyText())}
            className="inline-flex items-center gap-1.5 border border-[#DDD8CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:border-[#141413]"
          >
            {copiedKey === "questions" ? (
              <Check className="h-3.5 w-3.5 text-[#D94E1F]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy questions
          </button>
          <button
            type="button"
            onClick={() => copyToClipboard("checklist", buildChecklistCopyText())}
            className="inline-flex items-center gap-1.5 border border-[#DDD8CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:border-[#141413]"
          >
            {copiedKey === "checklist" ? (
              <Check className="h-3.5 w-3.5 text-[#D94E1F]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy checklist
          </button>
          <button
            type="button"
            onClick={() => copyToClipboard("brief", activeMarkdown)}
            className="inline-flex items-center gap-1.5 border border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#EFECE5]"
          >
            {copiedKey === "brief" ? (
              <Check className="h-3.5 w-3.5 text-[#D94E1F]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy brief
          </button>
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 border border-[#D94E1F] bg-[#D94E1F] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#BD4017]"
          >
            <Download className="h-3.5 w-3.5" />
            Export .md
          </button>
        </div>
      </div>

      {viewMode === "markdown" ? (
        <div className="border border-[#141413] bg-[#FFFFFF]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD8CE] bg-[#EFECE5] px-4 py-2">
            <span className="font-mono text-[11px] font-semibold uppercase text-[#52504A]">
              Editable Markdown export
            </span>
            {session.brief.editedMarkdownOverride !== null && (
              <button
                type="button"
                onClick={() => onUpdateBrief({ editedMarkdownOverride: null })}
                className="text-[11px] font-semibold text-[#D94E1F] hover:underline"
              >
                Reset to auto-generated brief
              </button>
            )}
          </div>
          <textarea
            value={activeMarkdown}
            onChange={(e) =>
              onUpdateBrief({ editedMarkdownOverride: e.target.value })
            }
            rows={26}
            className="w-full resize-y border-0 bg-[#FFFFFF] p-5 font-mono text-xs leading-relaxed text-[#141413] focus:outline-none"
          />
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
          {/* LEFT: Editable Brief Title, Summary & Live Deliverables Checklist */}
          <div className="space-y-6">
            <section className="border border-[#DDD8CE] bg-[#FFFFFF] p-5 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#76736B]">
                  Brief title
                </label>
                <input
                  type="text"
                  value={session.brief.title}
                  onChange={(e) =>
                    onUpdateBrief({
                      title: e.target.value,
                      editedMarkdownOverride: null,
                    })
                  }
                  className="mt-1 w-full border-b border-[#141413] bg-transparent pb-1.5 text-xl font-bold text-[#141413] focus:border-[#D94E1F] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#76736B]">
                  Scope note (editable)
                </label>
                <textarea
                  value={session.brief.summaryNote}
                  onChange={(e) =>
                    onUpdateBrief({
                      summaryNote: e.target.value,
                      editedMarkdownOverride: null,
                    })
                  }
                  rows={2}
                  placeholder="Add framing notes, audience context, or handoff reminders…"
                  className="mt-1 w-full border border-[#DDD8CE] bg-[#FAF8F4] p-2.5 text-xs leading-relaxed text-[#141413] focus:border-[#141413] focus:outline-none"
                />
              </div>
            </section>

            {/* Deliverables Checklist */}
            <section className="border border-[#141413] bg-[#FFFFFF]">
              <div className="border-b border-[#DDD8CE] bg-[#EFECE5] px-4 py-2.5">
                <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#141413]">
                  Editable deliverables checklist
                </h3>
                <p className="mt-0.5 text-[11px] text-[#52504A]">
                  Unresolved assumptions are strictly separated below so they
                  are never treated as confirmed deliverables.
                </p>
              </div>

              <div className="p-4 space-y-5">
                {/* Confirmed deliverables */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="bg-[#141413] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#F7F5F0]">
                      Confirmed deliverables ({confirmedDeliverables.length})
                    </span>
                  </div>
                  {confirmedDeliverables.length === 0 ? (
                    <p className="text-xs text-[#76736B]">
                      No confirmed deliverables yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#DDD8CE] border border-[#DDD8CE]">
                      {confirmedDeliverables.map((d) => (
                        <li
                          key={d.id}
                          className="flex items-start gap-2.5 p-2.5"
                        >
                          <input
                            type="checkbox"
                            checked={d.checked}
                            onChange={() => toggleDeliverable(d.id)}
                            className="mt-1 accent-[#141413]"
                          />
                          <div className="min-w-0 flex-1">
                            <input
                              type="text"
                              value={d.text}
                              onChange={(e) =>
                                editDeliverableText(d.id, e.target.value)
                              }
                              className="w-full bg-transparent text-xs font-medium text-[#141413] focus:bg-[#FAF8F4] focus:outline-none"
                            />
                            <p className="mt-0.5 font-mono text-[10px] text-[#76736B]">
                              {d.evidence}
                            </p>
                          </div>
                          {d.isCustom && (
                            <button
                              type="button"
                              onClick={() => removeCustomDeliverable(d.id)}
                              aria-label="Remove item"
                              className="p-1 text-[#76736B] hover:text-[#D94E1F]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* To be confirmed */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="bg-[#FDEEE8] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#D94E1F]">
                      To be confirmed — NOT confirmed deliverables (
                      {tbcDeliverables.length})
                    </span>
                  </div>
                  {tbcDeliverables.length === 0 ? (
                    <p className="text-xs text-[#76736B]">
                      No unresolved deliverables remain.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#DDD8CE] border border-dashed border-[#A8A39A] bg-[#FAF8F4]">
                      {tbcDeliverables.map((d) => (
                        <li
                          key={d.id}
                          className="flex items-start gap-2.5 p-2.5"
                        >
                          <input
                            type="checkbox"
                            checked={d.checked}
                            onChange={() => toggleDeliverable(d.id)}
                            className="mt-1 accent-[#D94E1F]"
                          />
                          <div className="min-w-0 flex-1">
                            <input
                              type="text"
                              value={d.text}
                              onChange={(e) =>
                                editDeliverableText(d.id, e.target.value)
                              }
                              className="w-full bg-transparent text-xs text-[#52504A] focus:bg-[#FFFFFF] focus:outline-none"
                            />
                            <p className="mt-0.5 font-mono text-[10px] text-[#76736B]">
                              {d.evidence}
                            </p>
                          </div>
                          {d.isCustom && (
                            <button
                              type="button"
                              onClick={() => removeCustomDeliverable(d.id)}
                              aria-label="Remove item"
                              className="p-1 text-[#76736B] hover:text-[#D94E1F]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Add custom checklist item */}
                <form
                  onSubmit={addCustomDeliverable}
                  className="flex flex-col gap-2 border-t border-[#DDD8CE] pt-3 sm:flex-row"
                >
                  <input
                    type="text"
                    value={newItemText}
                    onChange={(e) => setNewItemText(e.target.value)}
                    placeholder="Add a checklist item…"
                    className="flex-1 border border-[#DDD8CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#141413] focus:outline-none"
                  />
                  <select
                    value={newItemStatus}
                    onChange={(e) =>
                      setNewItemStatus(
                        e.target.value as "confirmed" | "to_be_confirmed"
                      )
                    }
                    className="border border-[#DDD8CE] bg-[#FFFFFF] px-2 py-1.5 text-xs text-[#141413]"
                  >
                    <option value="to_be_confirmed">To be confirmed</option>
                    <option value="confirmed">Confirmed</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!newItemText.trim()}
                    className="inline-flex items-center justify-center gap-1 border border-[#141413] bg-[#141413] px-3 py-1.5 text-xs font-semibold text-[#F7F5F0] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>
              </div>
            </section>
          </div>

          {/* RIGHT: Live 8-Section Rendered Brief Preview */}
          <div className="border border-[#DDD8CE] bg-[#FFFFFF]">
            <div className="flex items-center justify-between border-b border-[#DDD8CE] bg-[#EFECE5] px-4 py-2.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#141413]">
                Live brief preview (all 8 sections)
              </span>
              <span className="font-mono text-[10px] text-[#76736B]">
                Markdown
              </span>
            </div>
            <pre className="max-h-[760px] overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-[11.5px] leading-relaxed text-[#141413]">
              {activeMarkdown}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
