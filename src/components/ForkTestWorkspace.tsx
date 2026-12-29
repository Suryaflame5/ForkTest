"use client";

import React, { useEffect, useState } from "react";
import {
  FileCheck2,
  GitFork,
  History,
  LayoutList,
  MessageSquareText,
  Plus,
} from "lucide-react";
import {
  applyClaimReview,
  applyForkDecision,
  applyMissingItemUpdate,
  appendHistory,
  reopenForkDecision,
} from "@/lib/engine/retest-engine";
import {
  clearLocalSession,
  loadLocalSession,
  saveLocalSession,
} from "@/lib/persistence/local-storage";
import { buildSampleSession } from "@/lib/sample-data";
import type {
  AnalysisSession,
  ApiErrorPayload,
  DeliverableItem,
  InterpretationFork,
  RetestDiffSummary,
} from "@/lib/types";
import { AnalysisView } from "./AnalysisView";
import { BriefEditorView } from "./BriefEditorView";
import { DecisionReviewView } from "./DecisionReviewView";
import { ForkEngineView } from "./ForkEngineView";
import { RequestIntake } from "./RequestIntake";
import { RoundThreeView } from "./RoundThreeView";

type WorkspaceTab = "analysis" | "forks" | "decisions" | "brief" | "round3";

export function ForkTestWorkspace() {
  const [session, setSession] = useState<AnalysisSession | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("analysis");
  const [selectedForkId, setSelectedForkId] = useState<string | null>(null);

  const [requestText, setRequestText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRetesting, setIsRetesting] = useState(false);
  const [error, setError] = useState<ApiErrorPayload["error"] | null>(null);
  const [lastRetestDiff, setLastRetestDiff] =
    useState<RetestDiffSummary | null>(null);

  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(
    null
  );
  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean | null>(
    null
  );

  // Check server configuration honestly + restore local browser draft asynchronously after hydration
  useEffect(() => {
    let active = true;
    const rafId = window.requestAnimationFrame(() => {
      if (!active) return;
      const saved = loadLocalSession();
      if (saved.session) {
        setSession(saved.session);
        setSessionToken(saved.sessionToken);
        setRequestText(saved.session.originalRequest);
        if (saved.session.forks[0]) {
          setSelectedForkId(saved.session.forks[0].id);
        }
      }
    });

    fetch("/api/health", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setGeminiConfigured(Boolean(data?.ai?.configured));
        setSupabaseConfigured(Boolean(data?.persistence?.supabaseConfigured));
      })
      .catch(() => {
        if (!active) return;
        setGeminiConfigured(false);
        setSupabaseConfigured(false);
      });

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  async function persistSession(
    next: AnalysisSession,
    tokenOverride?: string | null
  ) {
    const tok = tokenOverride ?? sessionToken;
    saveLocalSession(next, tok);

    if (
      next.meta.persistenceMode === "supabase" &&
      supabaseConfigured &&
      tok &&
      next.mode === "live_ai"
    ) {
      try {
        await fetch(`/api/sessions/${encodeURIComponent(next.id)}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "x-session-token": tok,
          },
          body: JSON.stringify({ session: next }),
        });
      } catch {
        // Local browser copy remains intact.
      }
    }
  }

  async function handleAnalyze() {
    if (requestText.trim().length < 15) return;
    setIsAnalyzing(true);
    setError(null);
    setLastRetestDiff(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestText }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(
          (data as ApiErrorPayload).error ?? {
            code: "UPSTREAM_ERROR",
            message: "Analysis failed. Your original text is preserved.",
            retryable: true,
          }
        );
        return;
      }

      const nextSession = data.session as AnalysisSession;
      const tok = (data.sessionToken as string) ?? null;
      setSession(nextSession);
      setSessionToken(tok);
      setSelectedForkId(nextSession.forks[0]?.id ?? null);
      setActiveTab("analysis");
      await persistSession(nextSession, tok);
    } catch {
      setError({
        code: "UPSTREAM_ERROR",
        message:
          "Network error while contacting the server. Your original text is preserved.",
        retryable: true,
      });
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleLoadSample() {
    setError(null);
    setLastRetestDiff(null);
    const mode = supabaseConfigured ? "supabase" : "local_browser";
    const sample = buildSampleSession(mode);
    setRequestText(sample.originalRequest);
    setSession(sample);
    setSessionToken(null);
    setSelectedForkId(sample.forks[0]?.id ?? null);
    setActiveTab("analysis");
    saveLocalSession(sample, null);
  }

  function handleStartNew() {
    clearLocalSession();
    setSession(null);
    setSessionToken(null);
    setSelectedForkId(null);
    setRequestText("");
    setError(null);
    setLastRetestDiff(null);
    setActiveTab("analysis");
  }

  async function handleReviewClaim(params: {
    claimId: string;
    action: "accept" | "edit" | "reject";
    editedDescription?: string;
    humanNote?: string;
  }) {
    if (!session) return;
    const next = applyClaimReview(session, params);
    setSession(next);
    await persistSession(next);
  }

  async function handleUpdateMissingItem(params: {
    itemId: string;
    action: "answer" | "mark_not_applicable" | "reopen";
    clientReply?: string;
  }) {
    if (!session) return;
    const next = applyMissingItemUpdate(session, params);
    setSession(next);
    await persistSession(next);
  }

  async function handleRoundThreeResolve(
    forkId: string,
    readingId: string | null,
    customAnswer: string | undefined,
    reply: string
  ) {
    if (!session) return;
    const { session: next } = applyForkDecision(session, {
      forkId,
      selectedReadingId: readingId,
      customAnswerText: customAnswer,
      clientReply: reply,
    });
    setSession(next);
    await persistSession(next);
  }

  async function handleRoundThreeAnswerMissing(itemId: string, reply: string) {
    if (!session) return;
    const next = applyMissingItemUpdate(session, { itemId, action: "answer", clientReply: reply });
    setSession(next);
    await persistSession(next);
  }

  async function handleRoundThreeReopenMissing(itemId: string) {
    if (!session) return;
    const next = applyMissingItemUpdate(session, { itemId, action: "reopen" });
    setSession(next);
    await persistSession(next);
  }

  async function handleSubmitDecision(params: {
    forkId: string;
    selectedReadingId: string | null;
    customAnswerText?: string;
    clientReply: string;
  }) {
    if (!session) return;
    const fork = session.forks.find((f) => f.id === params.forkId);
    if (!fork) return;

    setIsRetesting(true);
    try {
      const selectedReading = params.selectedReadingId
        ? fork.readings.find((r) => r.id === params.selectedReadingId)
        : null;

      let retestOutcome: {
        reopenForkIds: Array<{ forkId: string; reason: string }>;
        newFollowupForks: InterpretationFork[];
        usedAi: boolean;
        warning: string | null;
        summary: string;
      } | undefined;

      if (session.mode === "live_ai") {
        try {
          const res = await fetch("/api/retest", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: session.id,
              mode: session.mode,
              originalRequest: session.originalRequest,
              decidedFork: {
                id: fork.id,
                title: fork.title,
                sourcePhrase: fork.sourcePhrase,
                selectedReadingLabel: selectedReading?.label ?? null,
                clientReply: params.clientReply,
              },
              otherForks: session.forks
                .filter((f) => f.id !== fork.id)
                .map((f) => ({
                  id: f.id,
                  title: f.title,
                  status: f.status,
                  sourcePhrase: f.sourcePhrase,
                  selectedReadingLabel:
                    f.readings.find((r) => r.id === f.selectedReadingId)?.label ??
                    null,
                  clientReply: f.clientReply,
                })),
              confirmedClaims: session.claims
                .filter((c) => c.classification === "confirmed")
                .map((c) => c.description),
            }),
          });
          if (res.ok) {
            retestOutcome = await res.json();
          }
        } catch {
          // Deterministic reconciliation still runs cleanly below.
        }
      }

      const { session: next, diff } = applyForkDecision(session, {
        ...params,
        retestOutcome,
      });
      setSession(next);
      setLastRetestDiff(diff);
      await persistSession(next);
    } finally {
      setIsRetesting(false);
    }
  }

  async function handleReopenFork(forkId: string, reason: string) {
    if (!session) return;
    const next = reopenForkDecision(session, forkId, reason);
    setSession(next);
    setLastRetestDiff({
      updatedForkIds: [forkId],
      reopenedForkIds: [forkId],
      newForkIds: [],
      summary: `Reopened ${forkId}. Previous decision and reply remain preserved in Decision History.`,
      usedAi: false,
      warning: null,
    });
    await persistSession(next);
  }

  async function handleUpdateBrief(patch: {
    title?: string;
    summaryNote?: string;
    deliverables?: DeliverableItem[];
    editedMarkdownOverride?: string | null;
  }) {
    if (!session) return;
    const now = new Date().toISOString();
    const isFirstBriefEdit = !session.history.some(
      (h) => h.eventType === "brief_edited"
    );
    const nextHistory = isFirstBriefEdit
      ? appendHistory(
          session,
          {
            eventType: "brief_edited",
            targetType: "brief",
            targetId: session.id,
            targetLabel: patch.title ?? session.brief.title,
            previousState: "generated",
            newState: "edited by reviewer",
            evidence: "Manual edit in Verified Brief editor",
            actor: "human",
            actorLabel: "Human reviewer",
          },
          now
        )
      : session.history;

    const next: AnalysisSession = {
      ...session,
      updatedAt: now,
      history: nextHistory,
      brief: {
        ...session.brief,
        ...patch,
        lastEditedAt: now,
      },
    };
    setSession(next);
    await persistSession(next);
  }

  const openForkCount =
    session?.forks.filter((f) => f.status === "open" || f.status === "reopened")
      .length ?? 0;
  const needsCheckCount =
    session?.claims.filter((c) => c.classification === "needs_check").length ??
    0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F5F0] text-[#141413]">
      {/* Top Instrument Header */}
      <header className="sticky top-0 z-30 border-b border-[#141413] bg-[#F7F5F0]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 md:px-8">
          <button
            type="button"
            onClick={() => {
              if (!session) return;
              setActiveTab("analysis");
            }}
            className="flex items-baseline gap-3 text-left"
          >
            <span className="text-xl font-bold tracking-[-0.04em] text-[#141413]">
              Fork<span className="text-[#D94E1F]">Test</span>
            </span>
            <span className="hidden text-xs text-[#76736B] sm:inline">
              Don&rsquo;t just read the brief. Test its meaning.
            </span>
          </button>

          <div className="flex items-center gap-2.5">
            {session && (
              <>
                <span
                  className={`hidden px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide sm:inline-block ${
                    session.mode === "sample"
                      ? "border border-[#D94E1F] bg-[#FDEEE8] text-[#D94E1F]"
                      : "bg-[#141413] text-[#F7F5F0]"
                  }`}
                >
                  {session.mode === "sample"
                    ? "Illustrative sample"
                    : "Live Gemini AI"}
                </span>
                <button
                  type="button"
                  onClick={handleStartNew}
                  className="inline-flex items-center gap-1.5 border border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#EFECE5]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New request
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1">
        {!session ? (
          <RequestIntake
            requestText={requestText}
            onChangeRequestText={setRequestText}
            onAnalyze={handleAnalyze}
            onLoadSample={handleLoadSample}
            isAnalyzing={isAnalyzing}
            error={error}
            geminiConfigured={geminiConfigured}
            supabaseConfigured={supabaseConfigured}
          />
        ) : (
          <div className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-8">
            {/* Session Banner & Mode Disclosure */}
            <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-[#DDD8CE] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#76736B]">
                  <span>{session.id}</span>
                  <span>·</span>
                  <span>
                    {session.meta.persistenceMode === "supabase"
                      ? "Supabase DB"
                      : "Browser storage"}
                  </span>
                  {session.meta.model && (
                    <>
                      <span>·</span>
                      <span>{session.meta.model}</span>
                    </>
                  )}
                </div>
                <h1 className="mt-1 text-2xl font-bold tracking-[-0.02em] text-[#141413]">
                  {session.title}
                </h1>
              </div>

              {session.mode === "sample" && (
                <div className="border border-[#D94E1F] bg-[#FDEEE8] px-3 py-1.5 text-xs text-[#9E3512]">
                  <strong>Illustrative example</strong> — not a real client
                  request or live AI call.
                </div>
              )}
            </div>

            {/* Warnings from pipeline (if any) */}
            {session.mode === "live_ai" && session.meta.warnings.length > 0 && (
              <div className="mb-5 border border-[#EAB39E] bg-[#FDEEE8] p-3 text-xs text-[#9E3512]">
                {session.meta.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}

            {/* Navigation Tabs */}
            <nav
              aria-label="ForkTest workspace sections"
              className="mb-7 flex overflow-x-auto border-b border-[#141413]"
            >
              {[
                {
                  id: "analysis" as const,
                  label: "Analysis",
                  icon: LayoutList,
                  badge: needsCheckCount > 0 ? `${needsCheckCount} check` : null,
                  accentBadge: needsCheckCount > 0,
                },
                {
                  id: "forks" as const,
                  label: "Interpretation Forks",
                  icon: GitFork,
                  badge: `${openForkCount} open`,
                  accentBadge: openForkCount > 0,
                },
                {
                  id: "decisions" as const,
                  label: "Decisions & History",
                  icon: History,
                  badge: `${session.history.length}`,
                  accentBadge: false,
                },
                {
                  id: "brief" as const,
                  label: "Verified Brief",
                  icon: FileCheck2,
                  badge: null,
                  accentBadge: false,
                },
                {
                  id: "round3" as const,
                  label: "Round 3",
                  icon: MessageSquareText,
                  badge: "Resolve · Impact · Tests",
                  accentBadge: false,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold uppercase tracking-[0.06em] transition-colors ${
                      active
                        ? "border-[#D94E1F] bg-[#FFFFFF] text-[#141413]"
                        : "border-transparent text-[#52504A] hover:text-[#141413]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                    {tab.badge && (
                      <span
                        className={`px-1.5 py-0.5 font-mono text-[10px] ${
                          tab.accentBadge
                            ? "bg-[#D94E1F] text-[#FFFFFF]"
                            : "bg-[#EFECE5] text-[#52504A]"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Active Screen */}
            {activeTab === "analysis" && (
              <AnalysisView
                session={session}
                onReviewClaim={handleReviewClaim}
                onOpenFork={(forkId) => {
                  setSelectedForkId(forkId);
                  setActiveTab("forks");
                }}
                onUpdateMissingItem={handleUpdateMissingItem}
              />
            )}

            {activeTab === "forks" && (
              <ForkEngineView
                session={session}
                selectedForkId={selectedForkId}
                onSelectFork={setSelectedForkId}
                onSubmitDecision={handleSubmitDecision}
                onReopenFork={handleReopenFork}
                isRetesting={isRetesting}
                lastRetestDiff={lastRetestDiff}
              />
            )}

            {activeTab === "decisions" && (
              <DecisionReviewView
                session={session}
                onOpenFork={(forkId) => {
                  setSelectedForkId(forkId);
                  setActiveTab("forks");
                }}
                onReopenFork={handleReopenFork}
              />
            )}

            {activeTab === "brief" && (
              <BriefEditorView
                session={session}
                onUpdateBrief={handleUpdateBrief}
              />
            )}

            {activeTab === "round3" && (
              <RoundThreeView
                session={session}
                onResolveFork={handleRoundThreeResolve}
                onAnswerMissing={handleRoundThreeAnswerMissing}
                onReopenFork={handleReopenFork}
                onReopenMissing={handleRoundThreeReopenMissing}
              />
            )}
          </div>
        )}
      </main>

      {/* Subtle Editorial Footer */}
      <footer className="mt-16 border-t border-[#DDD8CE] bg-[#EFECE5]/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-[11px] text-[#76736B] md:px-8">
          <span>
            <strong className="text-[#141413]">ForkTest</strong> · Team NovyraX
            (Led by P. Suryanarayanan) · CodePulse Hackathon 2026 Round 2
          </span>
          <span className="font-mono">
            AI proposes · Code checks · Human decides
          </span>
        </div>
      </footer>
    </div>
  );
}
