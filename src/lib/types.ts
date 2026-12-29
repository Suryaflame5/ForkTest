export type ClaimCategory =
  | "actor"
  | "action"
  | "condition"
  | "constraint"
  | "scope"
  | "content"
  | "integration"
  | "deadline"
  | "other";

export type ClaimClassification =
  | "confirmed"
  | "unclear"
  | "missing"
  | "rejected"
  | "needs_check";

export type ConfirmationSource =
  | "explicitly_stated"
  | "human_verified"
  | "client_confirmed";

export type SupportVerdict = "supports" | "partly" | "unsure" | "not_run";

export type RiskFlagCode =
  | "quote_not_found"
  | "quote_too_short"
  | "vague_language"
  | "hedged_wording"
  | "negation_detected"
  | "conditional_clause"
  | "missing_support_pass"
  | "unsupported_detail";

export interface RiskFlag {
  code: RiskFlagCode;
  label: string;
  detail: string;
  matchedTerm?: string;
}

export interface SupportAssessment {
  verdict: SupportVerdict;
  reason: string;
}

export interface RequirementClaim {
  id: string;
  description: string;
  exactQuote: string;
  quoteVerified: boolean;
  charStart: number | null;
  charEnd: number | null;
  matchCount: number;
  category: ClaimCategory;
  proposedClassification: "confirmed" | "unclear" | "missing";
  classification: ClaimClassification;
  confirmationSource: ConfirmationSource | null;
  supportAssessment: SupportAssessment;
  riskFlags: RiskFlag[];
  uncertaintyReason: string;
  origin: "request" | "checklist" | "retest_followup" | "human";
  linkedForkId: string | null;
  editedFrom: string | null;
  preDecisionDescription?: string | null;
  humanNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ComparisonDimension =
  | "screens_and_flow"
  | "data_stored"
  | "actors_and_permissions"
  | "system_behaviour"
  | "acceptance_check";

export const COMPARISON_DIMENSIONS: Array<{
  key: ComparisonDimension;
  label: string;
  shortLabel: string;
}> = [
  { key: "screens_and_flow", label: "Screens and flow", shortLabel: "Screens" },
  { key: "data_stored", label: "Data stored", shortLabel: "Data" },
  {
    key: "actors_and_permissions",
    label: "Actors and permissions",
    shortLabel: "Actors",
  },
  {
    key: "system_behaviour",
    label: "System behaviour",
    shortLabel: "Behaviour",
  },
  { key: "acceptance_check", label: "Acceptance check", shortLabel: "Check" },
];

export type ReadingStatus = "proposed" | "selected" | "rejected" | "merged";

export interface Reading {
  id: string;
  label: string;
  summary: string;
  assumption: string;
  isDiscarded: boolean;
  discardReason: string | null;
  mergedFromIds: string[];
  dimensions: Record<ComparisonDimension, string>;
  status: ReadingStatus;
  rejectedReason: string | null;
}

export interface ForkScenario {
  id: string;
  situation: string;
  expectedByReading: Record<string, string>;
  distinguishes: boolean;
  differsBetween: string[];
}

export interface MergedReadingNote {
  keptId: string;
  keptLabel: string;
  mergedId: string;
  mergedLabel: string;
  reason: string;
}

export interface PriorityBreakdown {
  D: number; // Differing dimensions (0..5)
  K: number; // Other open decisions dependent on this one
  U: number; // 1 for unclear, 2 for missing
  score: number; // P = D + 2K + U
  formula: string;
}

export type ForkStatus = "open" | "resolved" | "reopened" | "merged_no_fork";

export interface InterpretationFork {
  id: string;
  title: string;
  sourcePhrase: string;
  charStart: number | null;
  charEnd: number | null;
  quoteVerified: boolean;
  linkedClaimId: string | null;
  kind: "unclear" | "missing";
  readings: Reading[];
  mergedNotes: MergedReadingNote[];
  scenarios: ForkScenario[];
  differingDimensions: ComparisonDimension[];
  dependsOnForkIds: string[];
  dependentForkIds: string[];
  priority: PriorityBreakdown;
  clientQuestion: string;
  status: ForkStatus;
  selectedReadingId: string | null;
  customAnswerText: string | null;
  clientReply: string | null;
  clientReplyAt: string | null;
  reopenedReason: string | null;
  origin: "extraction" | "retest_followup" | "checklist";
  parentDecisionId: string | null;
}

export type MissingCategoryKey =
  | "pages_and_screens"
  | "features_and_functionality"
  | "user_roles"
  | "content_requirements"
  | "payment_methods"
  | "integrations"
  | "deadlines"
  | "definition_of_done"
  | "constraints";

export type MissingItemStatus =
  | "missing"
  | "covered_in_request"
  | "needs_check"
  | "answered"
  | "not_applicable";

export interface MissingEssentialItem {
  id: string;
  category: MissingCategoryKey;
  label: string;
  description: string;
  status: MissingItemStatus;
  evidenceClaimIds: string[];
  suggestedQuestion: string;
  note: string;
  clientReply: string | null;
  clientReplyAt: string | null;
  applicable: boolean;
  priority: PriorityBreakdown;
}

export type DecisionActionType =
  | "select_reading"
  | "custom_reply"
  | "reopen_decision"
  | "accept_claim"
  | "edit_claim"
  | "reject_claim"
  | "answer_missing"
  | "mark_not_applicable"
  | "retest_spawned"
  | "retest_reopened";

export interface DecisionRecord {
  id: string;
  forkId: string | null;
  missingItemId: string | null;
  claimId: string | null;
  actionType: DecisionActionType;
  selectedReadingId: string | null;
  rejectedReadingIds: string[];
  clientReplyText: string;
  humanApprover: string;
  rationale: string;
  timestamp: string;
}

export type HistoryActor = "human" | "deterministic_code" | "gemini_ai";

export interface HistoryEntry {
  id: string;
  seq: number;
  timestamp: string;
  eventType: string;
  targetType: "session" | "claim" | "fork" | "missing_item" | "brief";
  targetId: string;
  targetLabel: string;
  previousState: string;
  newState: string;
  evidence: string;
  actor: HistoryActor;
  actorLabel: string;
}

export interface DeliverableItem {
  id: string;
  text: string;
  status: "confirmed" | "to_be_confirmed";
  evidence: string;
  sourceId: string | null;
  checked: boolean;
  isCustom: boolean;
}

export interface BriefState {
  title: string;
  summaryNote: string;
  deliverables: DeliverableItem[];
  editedMarkdownOverride: string | null;
  lastEditedAt: string | null;
}

export type AnalysisMode = "live_ai" | "sample";

export interface AnalysisMeta {
  model: string | null;
  promptVersion: string;
  warnings: string[];
  retestCount: number;
  extractionDurationMs: number | null;
  persistenceMode: "supabase" | "local_browser";
}

export interface AnalysisSession {
  id: string;
  title: string;
  originalRequest: string;
  mode: AnalysisMode;
  createdAt: string;
  updatedAt: string;
  meta: AnalysisMeta;
  claims: RequirementClaim[];
  forks: InterpretationFork[];
  missingItems: MissingEssentialItem[];
  decisions: DecisionRecord[];
  history: HistoryEntry[];
  brief: BriefState;
}

export interface RetestDiffSummary {
  updatedForkIds: string[];
  reopenedForkIds: string[];
  newForkIds: string[];
  summary: string;
  usedAi: boolean;
  warning: string | null;
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "MISSING_API_KEY"
  | "RATE_LIMITED"
  | "INVALID_MODEL_OUTPUT"
  | "UPSTREAM_ERROR"
  | "UNAUTHORIZED_SESSION"
  | "NOT_FOUND"
  | "PERSISTENCE_UNAVAILABLE";

export interface ApiErrorPayload {
  error: {
    code: ApiErrorCode;
    message: string;
    detail?: string;
    retryable: boolean;
  };
}
