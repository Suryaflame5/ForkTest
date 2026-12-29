# Round 3 readiness and manual review

## Implemented and deployed

- Reply-to-resolve: ranked candidate decisions, reviewer-selected reading or custom answer, explicit approval.
- Change-impact check: explicit change/negation cue plus topic overlap; displays old and new evidence; reviewer chooses whether to reopen.
- Acceptance scenarios: Given / When / Then output from approved fork and missing-item decisions.
- Resolved linked claims are represented once in the verified brief; reopening restores the original claim wording and unclear classification.

## Deterministic verification

The Vitest suite covers quote verification, risk gating, comparison, prioritisation, sample retest/history, and verified-brief rendering. The Round 3 UI was previously exercised on production sample data without live Gemini requests.

The first CI run exposed one stale test expectation: the renderer emits a Markdown heading for a reopened fork, not a bold inline label. The assertion was corrected to match the actual documented heading. No production logic was changed for this correction.

## Reviewer acceptance checklist

- [ ] Paste a client reply and confirm that only relevant candidates are suggested.
- [ ] Verify that no decision changes before explicit approval.
- [ ] Confirm that a later contradiction shows both the previous and new evidence.
- [ ] Reopen the decision and verify the original wording returns to the unresolved brief.
- [ ] Copy acceptance scenarios and verify only approved decisions are included.
- [ ] Test live Gemini analysis only when an actual provider-backed analysis is needed; sample mode is sufficient for UI review.

## Limits

Reply matching and change-impact detection are conservative keyword heuristics. They are not semantic contradiction detection and can miss indirect changes or produce false positives. Human review is mandatory. The Gemini provider may be temporarily unavailable; sample mode does not depend on it.
