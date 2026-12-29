"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Edit3,
  HelpCircle,
  X,
} from "lucide-react";
import {
  buildHighlightedSegments,
  type HighlightSpan,
} from "@/lib/engine/quote-gate";
import type { AnalysisSession, RequirementClaim } from "@/lib/types";

interface AnalysisViewProps {
  session: AnalysisSession;
  onReviewClaim: (params: {
    claimId: string;
    action: "accept" | "edit" | "reject";
    editedDescription?: string;
    humanNote?: string;
  }) => void;
  onOpenFork: (forkId: string) => void;
  onUpdateMissingItem: (params: {
    itemId: string;
    action: "answer" | "mark_not_applicable" | "reopen";
    clientReply?: string;
  }) => void;
}

export function AnalysisView({
  session,
  onReviewClaim,
  onOpenFork,
  onUpdateMissingItem,
}: AnalysisViewProps) {
  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [editingClaimId, setEditingClaimId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [answeringMissingId, setAnsweringMissingId] = useState<string | null>(
    null
  );
  const [missingDraft, setMissingDraft] = useState("");

  const needsCheck = session.claims.filter(
    (c) => c.classification === "needs_check"
  );
  const confirmed = session.claims.filter(
    (c) => c.classification === "confirmed"
  );
  const unclear = session.claims.filter((c) => c.classification === "unclear");
  const rejected = session.claims.filter(
    (c) => c.classification === "rejected"
  );
  const missingOpen = session.missingItems.filter(
    (m) => m.status === "missing" || m.status === "needs_check"
  );
  const missingResolved = session.missingItems.filter(
    (m) => m.status === "answered" || m.status === "not_applicable" || m.status === "covered_in_request"
  );

  // Build highlight spans from all claims with verified character offsets
  const segments = useMemo(() => {
    const spans: HighlightSpan[] = session.claims
      .filter(
        (c) =>
          c.quoteVerified &&
          c.charStart !== null &&
          c.charEnd !== null &&
          c.classification !== "rejected"
      )
      .map((c) => ({
        id: c.id,
        start: c.charStart!,
        end: c.charEnd!,
        kind:
          c.classification === "confirmed"
            ? "confirmed"
            : c.classification === "needs_check"
              ? "needs_check"
              : "unclear",
        label: c.description,
        active: c.id === activeClaimId,
      }));
    return buildHighlightedSegments(session.originalRequest, spans);
  }, [session.originalRequest, session.claims, activeClaimId]);

  const activeClaim = session.claims.find((c) => c.id === activeClaimId) ?? null;

  function startEdit(claim: RequirementClaim) {
    setEditingClaimId(claim.id);
    setEditDraft(claim.description);
    setReviewNote("");
  }

  function renderClaimCard(claim: RequirementClaim) {
    const isActive = activeClaimId === claim.id;
    const isEditing = editingClaimId === claim.id;

    const borderStyle =
      claim.classification === "confirmed"
        ? "border-[#141413]"
        : claim.classification === "needs_check"
          ? "border-[#D94E1F] bg-[#FFFBF9]"
          : claim.classification === "unclear"
            ? "border-[#D94E1F]"
            : "border-dashed border-[#A8A39A] bg-[#F3F0E9]";

    return (
      <article
        key={claim.id}
        onClick={() => setActiveClaimId(claim.id)}
        className={`cursor-pointer border bg-[#FFFFFF] p-4 transition-colors ${borderStyle} ${
          isActive ? "ring-1 ring-[#141413] ring-offset-1" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold text-[#52504A]">
              {claim.id}
            </span>
            <span className="border border-[#DDD8CE] bg-[#EFECE5] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#52504A]">
              {claim.category}
            </span>
            {claim.classification === "confirmed" && (
              <span className="bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#F7F5F0]">
                {claim.confirmationSource === "client_confirmed"
                  ? "Client-confirmed"
                  : claim.confirmationSource === "human_verified"
                    ? "Human-verified"
                    : "Explicitly stated"}
              </span>
            )}
            {claim.classification === "needs_check" && (
              <span className="inline-flex items-center gap-1 bg-[#FDEEE8] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#D94E1F]">
                <AlertTriangle className="h-3 w-3" />
                Needs your check
              </span>
            )}
            {claim.classification === "unclear" && (
              <span className="bg-[#FDEEE8] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#D94E1F]">
                Unclear
              </span>
            )}
            {claim.classification === "rejected" && (
              <span className="border border-dashed border-[#8E8980] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#76736B]">
                Rejected
              </span>
            )}
          </div>
          {claim.quoteVerified && claim.charStart !== null && (
            <span className="font-mono text-[10px] text-[#76736B]">
              [{claim.charStart}..{claim.charEnd}]
            </span>
          )}
        </div>

        <p className="mt-2 text-sm font-medium leading-snug text-[#141413]">
          {claim.description}
        </p>

        {/* Verbatim quote evidence */}
        <div className="mt-2.5 border-l-2 border-[#DDD8CE] pl-3">
          <p className="font-serif text-[14px] italic text-[#52504A]">
            &ldquo;{claim.exactQuote || "—"}&rdquo;
          </p>
          <p className="mt-0.5 font-mono text-[10px] text-[#76736B]">
            {claim.quoteVerified
              ? "Exact substring verified in original request"
              : "WARNING: Quote NOT found verbatim — cannot auto-confirm"}
            {claim.supportAssessment.verdict !== "not_run" &&
              ` · Support check: ${claim.supportAssessment.verdict}`}
          </p>
        </div>

        {/* Support / uncertainty explanation */}
        {(claim.uncertaintyReason || claim.supportAssessment.reason) && (
          <p className="mt-2 text-xs leading-relaxed text-[#52504A]">
            {claim.uncertaintyReason || claim.supportAssessment.reason}
          </p>
        )}

        {/* Deterministic risk flags */}
        {claim.riskFlags.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {claim.riskFlags.map((flag) => (
              <span
                key={`${claim.id}-${flag.code}`}
                title={flag.detail}
                className="border border-[#EAB39E] bg-[#FDEEE8] px-2 py-0.5 text-[11px] text-[#9E3512]"
              >
                {flag.label}
                {flag.matchedTerm ? `: "${flag.matchedTerm}"` : ""}
              </span>
            ))}
          </div>
        )}

        {/* Human review actions for Needs your check */}
        {claim.classification === "needs_check" && !isEditing && (
          <div
            className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#DDD8CE] pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() =>
                onReviewClaim({ claimId: claim.id, action: "accept" })
              }
              className="inline-flex items-center gap-1 border border-[#141413] bg-[#141413] px-2.5 py-1 text-xs font-semibold text-[#F7F5F0] hover:bg-[#2E2D2A]"
            >
              <Check className="h-3 w-3" />
              Accept as confirmed
            </button>
            <button
              type="button"
              onClick={() => startEdit(claim)}
              className="inline-flex items-center gap-1 border border-[#141413] bg-[#FFFFFF] px-2.5 py-1 text-xs font-semibold text-[#141413] hover:bg-[#EFECE5]"
            >
              <Edit3 className="h-3 w-3" />
              Edit &amp; confirm
            </button>
            <button
              type="button"
              onClick={() =>
                onReviewClaim({
                  claimId: claim.id,
                  action: "reject",
                  humanNote: "Not supported by the original client request.",
                })
              }
              className="inline-flex items-center gap-1 border border-dashed border-[#8E8980] bg-[#FFFFFF] px-2.5 py-1 text-xs font-semibold text-[#52504A] hover:bg-[#F3F0E9]"
            >
              <X className="h-3 w-3" />
              Reject claim
            </button>
          </div>
        )}

        {/* Inline Edit form */}
        {isEditing && (
          <div
            className="mt-3 space-y-2 border-t border-[#DDD8CE] pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-[#52504A]">
              Revised requirement wording
            </label>
            <textarea
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              rows={2}
              className="w-full border border-[#141413] bg-[#FFFFFF] p-2 text-xs text-[#141413]"
            />
            <input
              type="text"
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Optional rationale for the decision history…"
              className="w-full border border-[#DDD8CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs text-[#141413]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  onReviewClaim({
                    claimId: claim.id,
                    action: "edit",
                    editedDescription: editDraft,
                    humanNote: reviewNote,
                  });
                  setEditingClaimId(null);
                }}
                className="border border-[#141413] bg-[#141413] px-3 py-1 text-xs font-semibold text-[#F7F5F0]"
              >
                Save &amp; confirm
              </button>
              <button
                type="button"
                onClick={() => setEditingClaimId(null)}
                className="border border-[#DDD8CE] px-3 py-1 text-xs text-[#52504A]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Jump to linked interpretation fork */}
        {claim.linkedForkId && (
          <div className="mt-3 border-t border-[#DDD8CE] pt-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenFork(claim.linkedForkId!);
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#D94E1F] hover:underline"
            >
              Open Interpretation Fork {claim.linkedForkId}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      {/* LEFT: Immutable Original Request with Click-to-Highlight Quotes */}
      <aside className="lg:sticky lg:top-20">
        <div className="border border-[#141413] bg-[#FFFFFF]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD8CE] bg-[#EFECE5] px-4 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#141413]">
              Original client request (immutable)
            </span>
            <span className="font-mono text-[10px] text-[#76736B]">
              {session.originalRequest.length} chars
            </span>
          </div>

          <div className="whitespace-pre-wrap p-5 font-serif text-[19px] leading-[1.6] text-[#141413]">
            {segments.map((seg, i) => {
              if (seg.spans.length === 0) {
                return <React.Fragment key={i}>{seg.text}</React.Fragment>;
              }
              const top =
                seg.spans.find((s) => s.active) ??
                seg.spans.find((s) => s.kind === "unclear") ??
                seg.spans.find((s) => s.kind === "needs_check") ??
                seg.spans[0];
              const isHighlighted = seg.spans.some((s) => s.active);

              const highlightClass =
                top.kind === "unclear" || top.kind === "needs_check"
                  ? isHighlighted
                    ? "bg-[#D94E1F] text-[#FFFFFF]"
                    : "border-b-2 border-[#D94E1F] bg-[#FDEEE8] hover:bg-[#FADCD0]"
                  : isHighlighted
                    ? "bg-[#141413] text-[#F7F5F0]"
                    : "border-b border-[#141413] bg-[#EFECE5] hover:bg-[#E4DFD5]";

              return (
                <span
                  key={`${seg.start}-${seg.end}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveClaimId(top.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveClaimId(top.id);
                    }
                  }}
                  title={`Click to inspect ${top.id}: ${top.label}`}
                  className={`cursor-pointer transition-colors ${highlightClass}`}
                >
                  {seg.text}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#DDD8CE] bg-[#FAF8F4] px-4 py-2.5 text-[11px] text-[#76736B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 border-b-2 border-[#D94E1F] bg-[#FDEEE8]" />
              Unclear / needs check
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 border-b border-[#141413] bg-[#EFECE5]" />
              Confirmed quote
            </span>
            {activeClaim && (
              <span className="ml-auto font-mono text-[10px] font-semibold text-[#141413]">
                Selected: {activeClaim.id}
              </span>
            )}
          </div>
        </div>

        {/* Summary counts strip (restrained, factual — no vanity dashboard charts) */}
        <div className="mt-4 grid grid-cols-4 border border-[#DDD8CE] bg-[#FFFFFF] divide-x divide-[#DDD8CE]">
          <div className="p-3">
            <div className="font-mono text-lg font-bold text-[#141413]">
              {confirmed.length}
            </div>
            <div className="text-[11px] text-[#76736B]">Confirmed</div>
          </div>
          <div className="p-3">
            <div className="font-mono text-lg font-bold text-[#D94E1F]">
              {unclear.length}
            </div>
            <div className="text-[11px] text-[#76736B]">Unclear</div>
          </div>
          <div className="p-3">
            <div className="font-mono text-lg font-bold text-[#D94E1F]">
              {needsCheck.length}
            </div>
            <div className="text-[11px] text-[#76736B]">Needs check</div>
          </div>
          <div className="p-3">
            <div className="font-mono text-lg font-bold text-[#141413]">
              {missingOpen.length}
            </div>
            <div className="text-[11px] text-[#76736B]">Missing</div>
          </div>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-[#76736B]">
          Click any underlined phrase above or any claim card on the right to
          cross-highlight verbatim source evidence. Unverified model quotes are
          never promoted to Confirmed automatically.
        </p>
      </aside>

      {/* RIGHT: Classified Requirements & Missing Essentials Checklist */}
      <div className="space-y-8">
        {/* Needs your check (placed first so reviewer sees doubtful AI claims immediately) */}
        {needsCheck.length > 0 && (
          <section>
            <div className="mb-3 flex items-center justify-between border-b border-[#D94E1F] pb-2">
              <h2 className="text-sm font-bold uppercase tracking-[0.06em] text-[#D94E1F]">
                Needs your check ({needsCheck.length})
              </h2>
              <span className="text-[11px] text-[#76736B]">
                Doubtful support — requires human review
              </span>
            </div>
            <div className="space-y-3">{needsCheck.map(renderClaimCard)}</div>
          </section>
        )}

        {/* Unclear */}
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#141413] pb-2">
            <h2 className="text-sm font-bold uppercase tracking-[0.06em] text-[#141413]">
              Unclear ({unclear.length})
            </h2>
            <span className="text-[11px] text-[#76736B]">
              Wording allows materially different builds
            </span>
          </div>
          {unclear.length === 0 ? (
            <p className="border border-[#DDD8CE] bg-[#FFFFFF] p-4 text-xs text-[#76736B]">
              No unresolved unclear claims remain.
            </p>
          ) : (
            <div className="space-y-3">{unclear.map(renderClaimCard)}</div>
          )}
        </section>

        {/* Confirmed */}
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#141413] pb-2">
            <h2 className="text-sm font-bold uppercase tracking-[0.06em] text-[#141413]">
              Confirmed ({confirmed.length})
            </h2>
            <span className="text-[11px] text-[#76736B]">
              Explicitly supported or human/client confirmed
            </span>
          </div>
          {confirmed.length === 0 ? (
            <p className="border border-[#DDD8CE] bg-[#FFFFFF] p-4 text-xs text-[#76736B]">
              No requirements are confirmed yet. Review doubtful claims or
              record a client decision.
            </p>
          ) : (
            <div className="space-y-3">{confirmed.map(renderClaimCard)}</div>
          )}
        </section>

        {/* Missing Essentials Checklist (9 categories) */}
        <section>
          <div className="mb-3 flex items-center justify-between border-b border-[#141413] pb-2">
            <h2 className="text-sm font-bold uppercase tracking-[0.06em] text-[#141413]">
              Missing essentials checklist ({missingOpen.length} open)
            </h2>
            <span className="text-[11px] text-[#76736B]">
              Absent details — never invented as confirmed
            </span>
          </div>

          <div className="divide-y divide-[#DDD8CE] border border-[#DDD8CE] bg-[#FFFFFF]">
            {[...missingOpen, ...missingResolved].map((item) => {
              const isOpen =
                item.status === "missing" || item.status === "needs_check";
              const isAnswering = answeringMissingId === item.id;

              return (
                <div key={item.id} className="p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] text-[#76736B]">
                          {item.id}
                        </span>
                        <span className="text-sm font-semibold text-[#141413]">
                          {item.label}
                        </span>
                        {isOpen ? (
                          <span className="inline-flex items-center gap-1 bg-[#EFECE5] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#52504A]">
                            <HelpCircle className="h-3 w-3" />
                            To be confirmed · U=2
                          </span>
                        ) : item.status === "answered" ? (
                          <span className="bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#F7F5F0]">
                            Client-confirmed
                          </span>
                        ) : item.status === "covered_in_request" ? (
                          <span className="border border-[#141413] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#141413]">
                            Referenced
                          </span>
                        ) : (
                          <span className="border border-dashed border-[#A8A39A] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#76736B]">
                            N/A
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#52504A]">{item.note}</p>
                      {item.clientReply && (
                        <p className="mt-1.5 border-l-2 border-[#141413] pl-2.5 font-serif text-xs italic text-[#141413]">
                          Reply: &ldquo;{item.clientReply}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isOpen && !isAnswering && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setAnsweringMissingId(item.id);
                              setMissingDraft("");
                            }}
                            className="border border-[#141413] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:bg-[#EFECE5]"
                          >
                            Record answer
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateMissingItem({
                                itemId: item.id,
                                action: "mark_not_applicable",
                              })
                            }
                            className="border border-[#DDD8CE] px-2 py-1 text-[11px] text-[#76736B] hover:border-[#141413] hover:text-[#141413]"
                          >
                            N/A
                          </button>
                        </>
                      )}
                      {(item.status === "answered" ||
                        item.status === "not_applicable") && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMissingItem({
                              itemId: item.id,
                              action: "reopen",
                            })
                          }
                          className="border border-[#DDD8CE] px-2 py-1 text-[11px] text-[#76736B] hover:border-[#141413]"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  </div>

                  {isAnswering && (
                    <div className="mt-2.5 flex flex-col gap-2 border-t border-[#DDD8CE] pt-2.5 sm:flex-row">
                      <input
                        type="text"
                        value={missingDraft}
                        onChange={(e) => setMissingDraft(e.target.value)}
                        placeholder={item.suggestedQuestion}
                        className="flex-1 border border-[#141413] px-2.5 py-1.5 text-xs text-[#141413]"
                      />
                      <button
                        type="button"
                        disabled={!missingDraft.trim()}
                        onClick={() => {
                          onUpdateMissingItem({
                            itemId: item.id,
                            action: "answer",
                            clientReply: missingDraft,
                          });
                          setAnsweringMissingId(null);
                        }}
                        className="border border-[#141413] bg-[#141413] px-3 py-1.5 text-xs font-semibold text-[#F7F5F0] disabled:opacity-40"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnsweringMissingId(null)}
                        className="border border-[#DDD8CE] px-2.5 py-1.5 text-xs text-[#52504A]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Rejected claims */}
        {rejected.length > 0 && (
          <section>
            <div className="mb-3 flex items-center justify-between border-b border-dashed border-[#A8A39A] pb-2">
              <h2 className="text-sm font-bold uppercase tracking-[0.06em] text-[#76736B]">
                Rejected ({rejected.length})
              </h2>
              <span className="text-[11px] text-[#76736B]">
                Kept for traceability
              </span>
            </div>
            <div className="space-y-3">{rejected.map(renderClaimCard)}</div>
          </section>
        )}
      </div>
    </div>
  );
}
