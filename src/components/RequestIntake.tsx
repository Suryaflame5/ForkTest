"use client";

import React from "react";
import { AlertCircle, ArrowRight, FileText, FlaskConical, ShieldAlert } from "lucide-react";
import { ForkDiagram } from "./ForkDiagram";
import { SAMPLE_ADDITIONAL_EXAMPLES } from "@/lib/sample-data";
import type { ApiErrorPayload } from "@/lib/types";

interface RequestIntakeProps {
  requestText: string;
  onChangeRequestText: (val: string) => void;
  onAnalyze: () => void;
  onLoadSample: () => void;
  isAnalyzing: boolean;
  error: ApiErrorPayload["error"] | null;
  geminiConfigured: boolean | null;
  supabaseConfigured: boolean | null;
}

const WORKFLOW_STEPS = [
  { num: "01", title: "Request intake", actor: "Human" },
  { num: "02", title: "Requirement extraction", actor: "AI + code" },
  { num: "03", title: "Support & ambiguity check", actor: "All three" },
  { num: "04", title: "Interpretation forking", actor: "AI" },
  { num: "05", title: "Consequence comparison", actor: "Code" },
  { num: "06", title: "Decision prioritisation", actor: "Code" },
  { num: "07", title: "Targeted clarification", actor: "Human" },
  { num: "08", title: "Specification retest", actor: "AI + code" },
  { num: "09", title: "Verified brief", actor: "Code" },
];

export function RequestIntake({
  requestText,
  onChangeRequestText,
  onAnalyze,
  onLoadSample,
  isAnalyzing,
  error,
  geminiConfigured,
  supabaseConfigured,
}: RequestIntakeProps) {
  const charCount = requestText.length;
  const canSubmit = requestText.trim().length >= 15 && !isAnalyzing;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 md:px-8 md:py-14">
      {/* Editorial Hero */}
      <div className="grid gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:items-start">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#D94E1F]">
            <span>CodePulse Hackathon 2026 · Round 2</span>
            <span className="h-1 w-1 rounded-full bg-[#DDD8CE]" />
            <span className="text-[#76736B]">Team NovyraX</span>
          </div>

          <h1 className="text-4xl font-bold leading-[1.08] tracking-[-0.03em] text-[#141413] md:text-5xl">
            Don&rsquo;t just read the brief.
            <br />
            <span className="text-[#D94E1F]">Test its meaning.</span>
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-[#52504A]">
            One client sentence can lead to two different software builds.
            ForkTest isolates every consequential ambiguity, compares what each
            reading changes, ranks clarification questions by impact, and keeps
            AI output unconfirmed until a human decides.
          </p>

          {/* Request Input Instrument */}
          <div className="mt-7 border border-[#141413] bg-[#FFFFFF]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DDD8CE] bg-[#EFECE5] px-4 py-2.5">
              <label
                htmlFor="request-input"
                className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[#141413]"
              >
                <FileText className="h-3.5 w-3.5" />
                Client project request
              </label>
              <span className="font-mono text-[11px] text-[#76736B]">
                {charCount} / 6000 chars · preserved verbatim
              </span>
            </div>

            <textarea
              id="request-input"
              value={requestText}
              onChange={(e) => onChangeRequestText(e.target.value)}
              placeholder='Paste a vague client email or chat message here, e.g. "Build an e-commerce website where customers can purchase products using their accounts and receive fast delivery."'
              rows={6}
              maxLength={6000}
              disabled={isAnalyzing}
              className="w-full resize-y border-0 bg-[#FFFFFF] px-4 py-3.5 text-[15px] leading-relaxed text-[#141413] placeholder:text-[#969188] focus:outline-none disabled:opacity-60"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DDD8CE] bg-[#FAF8F4] px-4 py-3">
              <div className="flex items-center gap-2 text-[11px] text-[#76736B]">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#76736B]" />
                <span>
                  Live analysis sends pasted text to Gemini API. Avoid
                  confidential data.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onLoadSample}
                  disabled={isAnalyzing}
                  className="inline-flex items-center gap-1.5 border border-[#141413] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#EFECE5] disabled:opacity-50"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-[#D94E1F]" />
                  Load illustrative example
                </button>
                <button
                  type="button"
                  onClick={onAnalyze}
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-1.5 border border-[#D94E1F] bg-[#D94E1F] px-4 py-2 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#BD4017] disabled:border-[#C8C2B7] disabled:bg-[#C8C2B7]"
                >
                  {isAnalyzing ? "Running 4-stage pipeline…" : "Analyse request"}
                  {!isAnalyzing && <ArrowRight className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Quick paste prompts */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#76736B]">
            <span>Try pasting:</span>
            {SAMPLE_ADDITIONAL_EXAMPLES.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => onChangeRequestText(ex.text)}
                className="border border-[#DDD8CE] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#52504A] hover:border-[#141413] hover:text-[#141413]"
              >
                {ex.label}
              </button>
            ))}
          </div>

          {/* Honest status line (never hides missing API key or DB mode) */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#76736B]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  geminiConfigured === true
                    ? "bg-[#141413]"
                    : geminiConfigured === false
                      ? "bg-[#D94E1F]"
                      : "bg-[#B5AFA5]"
                }`}
              />
              {geminiConfigured === true
                ? "Live Gemini API configured"
                : geminiConfigured === false
                  ? "Gemini API key not configured — illustrative sample mode available"
                  : "Checking server configuration…"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  supabaseConfigured ? "bg-[#141413]" : "bg-[#B5AFA5]"
                }`}
              />
              {supabaseConfigured
                ? "Supabase PostgreSQL persistence active"
                : "Browser session storage active (Supabase not configured)"}
            </span>
          </div>

          {/* Error banner — preserves original input and never fabricates results */}
          {error && (
            <div
              role="alert"
              className="mt-5 border border-[#D94E1F] bg-[#FDEEE8] p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D94E1F]" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#141413]">
                      {error.message}
                    </p>
                    <span className="font-mono text-[10px] uppercase text-[#D94E1F]">
                      {error.code}
                    </span>
                  </div>
                  {error.detail && (
                    <p className="mt-1 text-xs leading-relaxed text-[#52504A]">
                      {error.detail}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {error.retryable && (
                      <button
                        type="button"
                        onClick={onAnalyze}
                        className="border border-[#141413] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] hover:bg-[#EFECE5]"
                      >
                        Retry live analysis
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onLoadSample}
                      className="border border-[#D94E1F] bg-[#D94E1F] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#BD4017]"
                    >
                      Inspect illustrative example instead
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right column: Proposal Fork Diagram */}
        <div className="space-y-4">
          <ForkDiagram />
          <div className="grid grid-cols-3 border border-[#DDD8CE] bg-[#FFFFFF] divide-x divide-[#DDD8CE]">
            <div className="p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#76736B]">
                Rule
              </div>
              <div className="mt-1 text-xs font-semibold leading-snug text-[#141413]">
                Quote ≠ proof
              </div>
            </div>
            <div className="p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#76736B]">
                Heuristic
              </div>
              <div className="mt-1 whitespace-nowrap font-mono text-[11px] font-semibold text-[#141413] sm:text-xs">
                P = D + 2K + U
              </div>
            </div>
            <div className="p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#76736B]">
                Access
              </div>
              <div className="mt-1 text-xs font-semibold leading-snug text-[#141413]">
                No login needed
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 9-step workflow rule */}
      <section className="mt-14 border-t border-[#141413] pt-8">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D94E1F]">
              Complete product workflow
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-[#141413]">
              The model proposes; code checks; a person decides.
            </h2>
          </div>
          <span className="text-xs text-[#76736B]">
            No agent framework · Zod-validated JSON · Deterministic comparison
          </span>
        </div>

        <div className="grid grid-cols-2 gap-px border border-[#DDD8CE] bg-[#DDD8CE] sm:grid-cols-3 lg:grid-cols-9">
          {WORKFLOW_STEPS.map((s) => (
            <div key={s.num} className="bg-[#FFFFFF] p-3">
              <div className="font-mono text-[11px] font-semibold text-[#D94E1F]">
                {s.num}
              </div>
              <div className="mt-1.5 text-xs font-semibold leading-tight text-[#141413]">
                {s.title}
              </div>
              <div className="mt-2 font-mono text-[10px] uppercase tracking-wide text-[#76736B]">
                {s.actor}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Round 3 future commitments */}
      <section className="mt-10 border border-dashed border-[#A8A39A] bg-[#EFECE5]/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#52504A]">
            Planned for Round 3 — not implemented in Round 2
          </span>
          <span className="font-mono text-[10px] text-[#76736B]">
            Preserved from Round 1 proposal
          </span>
        </div>
        <div className="mt-3 grid gap-4 text-xs md:grid-cols-3">
          <div>
            <p className="font-semibold text-[#141413]">1. Reply-to-resolve</p>
            <p className="mt-0.5 text-[#52504A]">
              Paste a free-text client reply; ForkTest suggests which decisions
              it answers. Nothing auto-confirms.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#141413]">2. Change-impact check</p>
            <p className="mt-0.5 text-[#52504A]">
              Compare a later client message against confirmed decisions and
              reopen contradicted ones with both quotes.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#141413]">3. Acceptance scenarios</p>
            <p className="mt-0.5 text-[#52504A]">
              Convert confirmed forks into Given / When / Then acceptance checks
              for engineering handoff.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
