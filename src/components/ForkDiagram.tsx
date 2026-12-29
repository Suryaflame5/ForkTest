"use client";

import React from "react";
import type { InterpretationFork } from "@/lib/types";

interface ForkDiagramProps {
  fork?: InterpretationFork;
  compact?: boolean;
}

/**
 * Crisp editorial branching diagram matching the ForkTest Round 1 proposal visual language.
 * Orange marks open decisions; solid black marks confirmed decisions; dashed grey marks rejected/discarded readings.
 */
export function ForkDiagram({ fork, compact = false }: ForkDiagramProps) {
  if (!fork) {
    // Hero illustrative diagram for Request Intake (exact concept from Round 1 proposal page 1)
    return (
      <figure className="border border-[#DDD8CE] bg-[#FFFFFF] p-5 md:p-6">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#DDD8CE] pb-2.5">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#76736B]">
            How the Interpretation Fork Engine works
          </span>
          <span className="font-mono text-[11px] text-[#76736B]">
            Illustrative example
          </span>
        </div>
        <p className="mb-1 text-xs text-[#76736B]">The client wrote one sentence</p>
        <p className="mb-4 font-serif text-lg italic leading-snug text-[#141413]">
          &ldquo;Customers can purchase products using their accounts.&rdquo;
        </p>

        <svg
          viewBox="0 0 640 218"
          className="h-auto w-full"
          role="img"
          aria-label="Interpretation fork showing one source phrase splitting into Reading A (account required), Reading B (account optional), and a ruled-out reading (guest checkout only), converging on a client decision."
        >
          {/* Top vertical stem into fork node */}
          <line x1="320" y1="2" x2="320" y2="28" stroke="#141413" strokeWidth="1.75" />
          {/* Branches */}
          <path
            d="M 320 28 C 320 56, 108 38, 108 66"
            fill="none"
            stroke="#D94E1F"
            strokeWidth="1.75"
          />
          <line x1="320" y1="28" x2="320" y2="66" stroke="#D94E1F" strokeWidth="1.75" />
          <path
            d="M 320 28 C 320 56, 532 38, 532 66"
            fill="none"
            stroke="#8E8980"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          {/* Fork split dot */}
          <circle cx="320" cy="28" r="4.5" fill="#D94E1F" />

          {/* Reading A */}
          <rect
            x="10"
            y="66"
            width="196"
            height="68"
            fill="#FFFFFF"
            stroke="#D94E1F"
            strokeWidth="1.5"
          />
          <text x="22" y="86" fontSize="10.5" fontWeight="600" fill="#D94E1F">
            Reading A
          </text>
          <text x="22" y="105" fontSize="12.5" fontWeight="700" fill="#141413">
            An account is required
          </text>
          <text x="22" y="122" fontSize="10.5" fill="#52504A">
            Signed-out buyer must register
          </text>

          {/* Reading B */}
          <rect
            x="222"
            y="66"
            width="196"
            height="68"
            fill="#FFFFFF"
            stroke="#D94E1F"
            strokeWidth="1.5"
          />
          <text x="234" y="86" fontSize="10.5" fontWeight="600" fill="#D94E1F">
            Reading B
          </text>
          <text x="234" y="105" fontSize="12.5" fontWeight="700" fill="#141413">
            An account is optional
          </text>
          <text x="234" y="122" fontSize="10.5" fill="#52504A">
            Signed-out buyer can pay
          </text>

          {/* Discarded / Ruled out */}
          <rect
            x="434"
            y="66"
            width="196"
            height="68"
            fill="#F3F0E9"
            stroke="#8E8980"
            strokeWidth="1.25"
            strokeDasharray="4 4"
          />
          <text x="446" y="86" fontSize="10.5" fontWeight="600" fill="#76736B">
            Ruled out
          </text>
          <text x="446" y="105" fontSize="12.5" fontWeight="700" fill="#52504A">
            Guest checkout only
          </text>
          <text x="446" y="122" fontSize="10.5" fill="#76736B">
            Contradicts &ldquo;their accounts&rdquo;
          </text>

          {/* Converging curves */}
          <path
            d="M 108 134 C 108 158, 320 144, 320 166"
            fill="none"
            stroke="#141413"
            strokeWidth="1.5"
          />
          <line x1="320" y1="134" x2="320" y2="174" stroke="#141413" strokeWidth="1.5" />
          <circle cx="320" cy="162" r="3.5" fill="#141413" />

          {/* Decision block */}
          <rect x="130" y="174" width="380" height="40" fill="#141413" />
          <text
            x="320"
            y="192"
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#F7F5F0"
          >
            Client answers: guest checkout is fine
          </text>
          <text
            x="320"
            y="206"
            textAnchor="middle"
            fontSize="10"
            fill="#D4CFC5"
          >
            Reading B is confirmed, with the reply stored as evidence
          </text>
        </svg>

        <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#76736B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 bg-[#D94E1F]" />
            Open decision
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 bg-[#141413]" />
            Confirmed with evidence
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 border border-dashed border-[#8E8980] bg-[#F3F0E9]" />
            Discarded / rejected
          </span>
        </figcaption>
      </figure>
    );
  }

  // Dynamic fork diagram for an active InterpretationFork
  const active = fork.readings.filter((r) => !r.isDiscarded);
  const discarded = fork.readings.filter((r) => r.isDiscarded);
  const allNodes = [...active, ...discarded.slice(0, 1)];

  return (
    <div
      className={`border border-[#DDD8CE] bg-[#FFFFFF] ${compact ? "p-4" : "p-5"}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#76736B]">
          Branch map · {fork.id}
        </span>
        <span className="font-mono text-[11px] text-[#76736B]">
          {fork.differingDimensions.length}/5 dimensions differ
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-[190px_1fr] md:items-center">
        {/* Source phrase anchor */}
        <div className="border border-[#DDD8CE] bg-[#EFECE5] p-3.5">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#76736B]">
            Source words
          </div>
          <p className="font-serif text-[15px] italic leading-snug text-[#141413]">
            &ldquo;{fork.sourcePhrase}&rdquo;
          </p>
          <div className="mt-2 font-mono text-[10px] text-[#76736B]">
            {fork.quoteVerified && fork.charStart !== null && fork.charEnd !== null
              ? `verified [${fork.charStart}..${fork.charEnd}]`
              : fork.origin === "retest_followup"
                ? "opened by client reply"
                : "not matched verbatim"}
          </div>
        </div>

        {/* Readings stack */}
        <div className="relative space-y-2.5 md:border-l md:border-[#DDD8CE] md:pl-5">
          {allNodes.map((reading) => {
            const isSelected =
              fork.status === "resolved" && fork.selectedReadingId === reading.id;
            const isRejected =
              reading.isDiscarded || reading.status === "rejected";
            const isOpenActive =
              !isRejected &&
              (fork.status === "open" || fork.status === "reopened");

            return (
              <div
                key={reading.id}
                className={`relative border p-3 transition-colors ${
                  isSelected
                    ? "border-[#141413] bg-[#141413] text-[#F7F5F0]"
                    : isRejected
                      ? "border-dashed border-[#A8A39A] bg-[#F3F0E9] text-[#52504A]"
                      : isOpenActive
                        ? "border-[#D94E1F] bg-[#FFFFFF] text-[#141413]"
                        : "border-[#DDD8CE] bg-[#FFFFFF] text-[#141413]"
                }`}
              >
                {/* Connector dot on desktop */}
                <span
                  aria-hidden="true"
                  className={`hidden md:block absolute -left-[25px] top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border ${
                    isSelected
                      ? "border-[#141413] bg-[#141413]"
                      : isRejected
                        ? "border-[#8E8980] bg-[#F3F0E9]"
                        : "border-[#D94E1F] bg-[#D94E1F]"
                  }`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-[11px] font-semibold uppercase ${
                        isSelected
                          ? "text-[#F7F5F0]"
                          : isRejected
                            ? "text-[#76736B]"
                            : "text-[#D94E1F]"
                      }`}
                    >
                      {reading.isDiscarded ? "Discarded" : `Reading ${reading.id}`}
                    </span>
                    <span className="text-sm font-semibold">{reading.label}</span>
                  </div>
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wide ${
                      isSelected
                        ? "text-[#EAB39E]"
                        : isRejected
                          ? "text-[#76736B]"
                          : "text-[#D94E1F]"
                    }`}
                  >
                    {isSelected
                      ? "Confirmed"
                      : reading.isDiscarded
                        ? "Not offered"
                        : isRejected
                          ? "Rejected"
                          : "Proposed"}
                  </span>
                </div>
                <p
                  className={`mt-1 text-xs ${
                    isSelected ? "text-[#D8D4CC]" : "text-[#52504A]"
                  }`}
                >
                  {reading.isDiscarded
                    ? reading.discardReason || reading.summary
                    : reading.assumption}
                </p>
                {reading.mergedFromIds.length > 0 && (
                  <p className="mt-1 font-mono text-[10px] text-[#76736B]">
                    Merged duplicate reading(s): {reading.mergedFromIds.join(", ")}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
