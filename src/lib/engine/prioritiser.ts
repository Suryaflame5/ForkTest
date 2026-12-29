import type {
  InterpretationFork,
  MissingEssentialItem,
  PriorityBreakdown,
} from "@/lib/types";

/**
 * Implements the Round 1 proposal prioritisation heuristic:
 *   P = D + 2K + U
 * where:
 *   D = number of dimensions that differ (0 to 5)
 *   K = number of OTHER open decisions dependent on this decision
 *   U = 1 for unclear, 2 for missing
 *
 * NOTE: This is an initial prioritisation heuristic, not a scientifically
 * validated metric.
 */
export function calculatePriorityScore(
  D: number,
  K: number,
  kind: "unclear" | "missing"
): PriorityBreakdown {
  const clampedD = Math.max(0, Math.min(5, Math.round(D)));
  const clampedK = Math.max(0, Math.round(K));
  const U = kind === "missing" ? 2 : 1;
  const score = clampedD + 2 * clampedK + U;
  const formula = `${clampedD} + 2×${clampedK} + ${U} = ${score}`;
  return { D: clampedD, K: clampedK, U, score, formula };
}

/**
 * Recompute dependency graphs (dependentForkIds / K) and P scores across all forks.
 * Only OTHER decisions whose status is currently `open` or `reopened` count toward K.
 */
export function recomputeForkPriorities(
  forks: InterpretationFork[]
): InterpretationFork[] {
  const openIds = new Set(
    forks
      .filter((f) => f.status === "open" || f.status === "reopened")
      .map((f) => f.id)
  );

  // Build reverse dependency map from explicit `dependsOnForkIds`
  const dependentsMap = new Map<string, Set<string>>();
  for (const f of forks) {
    dependentsMap.set(f.id, new Set<string>());
  }

  for (const f of forks) {
    for (const parentId of f.dependsOnForkIds ?? []) {
      if (parentId !== f.id && dependentsMap.has(parentId)) {
        // Count only if this dependent decision is currently open/reopened.
        if (openIds.has(f.id)) {
          dependentsMap.get(parentId)!.add(f.id);
        }
      }
    }
    // Also preserve any explicitly declared dependentForkIds that are open.
    for (const depId of f.dependentForkIds ?? []) {
      if (depId !== f.id && openIds.has(depId)) {
        dependentsMap.get(f.id)!.add(depId);
      }
    }
  }

  return forks.map((f) => {
    const depIds = Array.from(dependentsMap.get(f.id) ?? []);
    const D = Math.min(5, f.differingDimensions.length);
    const K = depIds.length;
    const priority = calculatePriorityScore(D, K, f.kind);
    return {
      ...f,
      dependentForkIds: depIds,
      priority,
    };
  });
}

export function sortForksByPriority(
  forks: InterpretationFork[]
): InterpretationFork[] {
  return [...forks].sort((a, b) => {
    // Open & reopened first
    const openRank = (s: InterpretationFork["status"]) =>
      s === "open" || s === "reopened" ? 0 : s === "merged_no_fork" ? 2 : 1;
    const statusDiff = openRank(a.status) - openRank(b.status);
    if (statusDiff !== 0) return statusDiff;
    if (b.priority.score !== a.priority.score) {
      return b.priority.score - a.priority.score;
    }
    if (b.priority.D !== a.priority.D) {
      return b.priority.D - a.priority.D;
    }
    return a.id.localeCompare(b.id);
  });
}

export function recomputeMissingItemPriorities(
  items: MissingEssentialItem[]
): MissingEssentialItem[] {
  return items.map((item) => ({
    ...item,
    priority: calculatePriorityScore(0, 0, "missing"),
  }));
}
