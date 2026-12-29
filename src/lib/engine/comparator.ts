import {
  COMPARISON_DIMENSIONS,
  type ComparisonDimension,
  type ForkScenario,
  type ForkStatus,
  type InterpretationFork,
  type MergedReadingNote,
  type Reading,
} from "@/lib/types";

/**
 * Normalize text strictly for deterministic equivalence comparisons.
 */
export function normalizeComparisonValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,;:!?'"`()[\]{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ReadingComparisonResult {
  readings: Reading[];
  mergedNotes: MergedReadingNote[];
  differingDimensions: ComparisonDimension[];
  scenarios: ForkScenario[];
  hasRealFork: boolean;
  recommendedStatus: ForkStatus;
}

/**
 * Checks whether two active readings produce identical outcomes across all
 * 5 dimensions AND every shared test situation.
 */
function areReadingsEquivalent(
  a: Reading,
  b: Reading,
  scenarios: ForkScenario[]
): { equivalent: boolean; matchingDimensions: ComparisonDimension[] } {
  const matchingDimensions: ComparisonDimension[] = [];

  for (const dim of COMPARISON_DIMENSIONS) {
    const valA = normalizeComparisonValue(a.dimensions[dim.key] ?? "");
    const valB = normalizeComparisonValue(b.dimensions[dim.key] ?? "");
    if (valA === valB) {
      matchingDimensions.push(dim.key);
    }
  }

  if (matchingDimensions.length < COMPARISON_DIMENSIONS.length) {
    return { equivalent: false, matchingDimensions };
  }

  // Also ensure no test situation separates them.
  for (const sc of scenarios) {
    const outA = normalizeComparisonValue(sc.expectedByReading[a.id] ?? "");
    const outB = normalizeComparisonValue(sc.expectedByReading[b.id] ?? "");
    if (outA && outB && outA !== outB) {
      return { equivalent: false, matchingDimensions };
    }
  }

  return { equivalent: true, matchingDimensions };
}

/**
 * Deterministic Consequence Comparator (Step 05 of the ForkTest workflow):
 * 1. Keeps discarded readings aside (never compared as live options).
 * 2. Merges active readings that produce identical consequences across all 5
 *    dimensions and all test situations.
 * 3. Computes differingDimensions (D = 0..5).
 * 4. Marks each test scenario with whether it distinguishes active readings.
 * 5. If fewer than 2 active readings remain after merging, marks `merged_no_fork`.
 */
export function compareReadings(
  rawReadings: Reading[],
  rawScenarios: ForkScenario[],
  currentStatus: ForkStatus = "open"
): ReadingComparisonResult {
  const clonedReadings: Reading[] = rawReadings.map((r) => ({
    ...r,
    mergedFromIds: [...(r.mergedFromIds ?? [])],
    dimensions: { ...r.dimensions },
  }));

  const discarded = clonedReadings.filter((r) => r.isDiscarded);
  const candidates = clonedReadings.filter((r) => !r.isDiscarded && r.status !== "merged");

  const keptActive: Reading[] = [];
  const mergedNotes: MergedReadingNote[] = [];

  for (const candidate of candidates) {
    let matchedTarget: Reading | null = null;
    for (const existing of keptActive) {
      const check = areReadingsEquivalent(existing, candidate, rawScenarios);
      if (check.equivalent) {
        matchedTarget = existing;
        break;
      }
    }

    if (matchedTarget) {
      matchedTarget.mergedFromIds.push(candidate.id);
      mergedNotes.push({
        keptId: matchedTarget.id,
        keptLabel: matchedTarget.label,
        mergedId: candidate.id,
        mergedLabel: candidate.label,
        reason:
          "Identical consequences across all 5 comparison dimensions and every test situation — merged to avoid duplicate options.",
      });
    } else {
      keptActive.push(candidate);
    }
  }

  // Compute differing dimensions across all kept active readings.
  const differingDimensions: ComparisonDimension[] = [];
  if (keptActive.length >= 2) {
    for (const dim of COMPARISON_DIMENSIONS) {
      const uniqueValues = new Set(
        keptActive.map((r) => normalizeComparisonValue(r.dimensions[dim.key] ?? ""))
      );
      if (uniqueValues.size > 1) {
        differingDimensions.push(dim.key);
      }
    }
  }

  // Evaluate each test scenario against the kept active readings.
  const scenarios: ForkScenario[] = rawScenarios.map((sc) => {
    const differsBetween: string[] = [];
    for (let i = 0; i < keptActive.length; i++) {
      for (let j = i + 1; j < keptActive.length; j++) {
        const a = keptActive[i];
        const b = keptActive[j];
        const outA = normalizeComparisonValue(sc.expectedByReading[a.id] ?? "");
        const outB = normalizeComparisonValue(sc.expectedByReading[b.id] ?? "");
        if (outA !== outB && (outA || outB)) {
          differsBetween.push(`${a.id} vs ${b.id}`);
        }
      }
    }

    return {
      ...sc,
      expectedByReading: { ...sc.expectedByReading },
      distinguishes: differsBetween.length > 0,
      differsBetween,
    };
  });

  const hasRealFork =
    keptActive.length >= 2 &&
    (differingDimensions.length > 0 || scenarios.some((s) => s.distinguishes));

  let recommendedStatus: ForkStatus = currentStatus;
  if (currentStatus === "open" || currentStatus === "reopened") {
    recommendedStatus = hasRealFork ? currentStatus : "merged_no_fork";
  }

  return {
    readings: [...keptActive, ...discarded],
    mergedNotes,
    differingDimensions,
    scenarios,
    hasRealFork,
    recommendedStatus,
  };
}

/**
 * Re-run deterministic comparison across an entire fork object.
 */
export function runForkComparison(
  fork: InterpretationFork
): InterpretationFork {
  const result = compareReadings(fork.readings, fork.scenarios, fork.status);
  return {
    ...fork,
    readings: result.readings,
    mergedNotes: [...fork.mergedNotes.filter((n) => !result.mergedNotes.some((m) => m.mergedId === n.mergedId)), ...result.mergedNotes],
    differingDimensions: result.differingDimensions,
    scenarios: result.scenarios,
    status: result.recommendedStatus,
  };
}
