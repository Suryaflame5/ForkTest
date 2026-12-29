import type {
  ClaimClassification,
  ConfirmationSource,
  RiskFlag,
  SupportVerdict,
} from "@/lib/types";
import type { QuoteVerificationResult } from "./quote-gate";

const VAGUE_TERMS = [
  "fast",
  "modern",
  "clean",
  "simple",
  "easy",
  "scalable",
  "user-friendly",
  "soon",
  "flexible",
  "seamless",
  "robust",
  "intuitive",
  "nice",
  "good",
  "quick",
  "smart",
  "better",
  "standard",
  "professional",
  "efficient",
  "lightweight",
  "powerful",
  "sleek",
  "responsive",
  "etc",
  "various",
  "appropriate",
];

const HEDGED_TERMS = [
  "maybe",
  "might",
  "could",
  "probably",
  "possibly",
  "ideally",
  "if possible",
  "try to",
  "eventually",
  "usually",
  "mostly",
  "sometimes",
  "roughly",
  "approximately",
  "preferably",
  "likely",
  "perhaps",
];

const NEGATION_TERMS = [
  "not",
  "never",
  "without",
  "unless",
  "except",
  "don't",
  "won't",
  "cannot",
  "can't",
  "no guest",
  "no login",
  "no need",
];

const CONDITIONAL_TERMS = [
  "if ",
  "when ",
  "depending on",
  "based on",
  "where applicable",
  "either ",
  "whether",
  "optional",
  "only if",
  "as needed",
  "using their",
];

function findFirstTerm(text: string, terms: string[]): string | null {
  const lower = text.toLowerCase();
  for (const term of terms) {
    const trimmed = term.trim();
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = term.endsWith(" ")
      ? new RegExp(`\\b${escaped}\\b`, "i")
      : new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(lower)) {
      return trimmed;
    }
  }
  return null;
}

export interface RiskEvaluationInput {
  description: string;
  exactQuote: string;
  quoteCheck: QuoteVerificationResult;
  supportVerdict: SupportVerdict;
  proposedClassification: "confirmed" | "unclear" | "missing";
  /** Check if a claim introduces a concrete noun/concept absent from its quote */
  skipDetailHeuristic?: boolean;
}

export function detectRiskFlags(input: RiskEvaluationInput): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const { quoteCheck, exactQuote, supportVerdict, description } = input;

  if (!quoteCheck.verified) {
    flags.push({
      code: "quote_not_found",
      label: "Quote not found verbatim",
      detail:
        quoteCheck.nearMatchHint ??
        "The cited quotation does not match the original request exactly.",
    });
  }

  const wordCount = exactQuote.trim().split(/\s+/).filter(Boolean).length;
  if (exactQuote.trim().length < 10 || wordCount < 2) {
    flags.push({
      code: "quote_too_short",
      label: "Very short quotation",
      detail: "A short quote may miss surrounding context or conditions.",
    });
  }

  const vagueMatch = findFirstTerm(exactQuote, VAGUE_TERMS);
  if (vagueMatch) {
    flags.push({
      code: "vague_language",
      label: "Vague wording",
      detail: `The term "${vagueMatch}" can be built in materially different ways.`,
      matchedTerm: vagueMatch,
    });
  }

  const hedgeMatch = findFirstTerm(exactQuote, HEDGED_TERMS);
  if (hedgeMatch) {
    flags.push({
      code: "hedged_wording",
      label: "Hedged wording",
      detail: `The phrase "${hedgeMatch}" signals uncertainty rather than a firm commitment.`,
      matchedTerm: hedgeMatch,
    });
  }

  const negationMatch = findFirstTerm(exactQuote, NEGATION_TERMS);
  if (negationMatch) {
    flags.push({
      code: "negation_detected",
      label: "Negation or exclusion",
      detail: `Contains "${negationMatch}", which requires checking scope boundaries.`,
      matchedTerm: negationMatch,
    });
  }

  const condMatch = findFirstTerm(exactQuote, CONDITIONAL_TERMS);
  if (condMatch) {
    flags.push({
      code: "conditional_clause",
      label: "Conditional / ambiguous phrasing",
      detail: `Contains "${condMatch}", which may hide an unstated branch or rule.`,
      matchedTerm: condMatch,
    });
  }

  if (supportVerdict !== "supports") {
    flags.push({
      code: "missing_support_pass",
      label:
        supportVerdict === "not_run"
          ? "Support pass not completed"
          : `Support check: ${supportVerdict}`,
      detail:
        supportVerdict === "partly"
          ? "The quote only partly supports the claim and needs human verification."
          : supportVerdict === "unsure"
            ? "The support check could not verify this claim from the quoted words."
            : "Second-pass support verification has not been run yet.",
    });
  }

  // Lightweight lexical check: flag claims that introduce concrete terms absent from quote.
  if (!input.skipDetailHeuristic && quoteCheck.verified && input.proposedClassification === "confirmed") {
    const quoteLower = exactQuote.toLowerCase();
    const extraSpecTerms = [
      "email",
      "sms",
      "stripe",
      "paypal",
      "upi",
      "razorpay",
      "oauth",
      "pdf",
      "csv",
      "admin",
      "dashboard",
      "refund",
      "coupon",
      "discount",
      "tracking",
      "notification",
      "webhook",
    ];
    const descLower = description.toLowerCase();
    const invented = extraSpecTerms.find(
      (t) => new RegExp(`\\b${t}\\b`).test(descLower) && !quoteLower.includes(t)
    );
    if (invented) {
      flags.push({
        code: "unsupported_detail",
        label: "Detail absent from quote",
        detail: `The claim mentions "${invented}", which does not appear in the cited quotation.`,
        matchedTerm: invented,
      });
    }
  }

  return flags;
}

export interface GateDecision {
  classification: ClaimClassification;
  confirmationSource: ConfirmationSource | null;
  requiresHumanCheck: boolean;
}

/**
 * Enforces the Round 1 proposal rule:
 * "A claim is explicit automatically ONLY if the quote matches, a second model
 * pass says it supports the claim, and code raises no flag."
 */
export function applySupportGate(
  proposedClassification: "confirmed" | "unclear" | "missing",
  quoteVerified: boolean,
  supportVerdict: SupportVerdict,
  riskFlags: RiskFlag[]
): GateDecision {
  if (proposedClassification === "missing") {
    return {
      classification: "missing",
      confirmationSource: null,
      requiresHumanCheck: false,
    };
  }

  // Never allow unverified quote or unsupported claim to become confirmed automatically.
  if (!quoteVerified) {
    return {
      classification: "needs_check",
      confirmationSource: null,
      requiresHumanCheck: true,
    };
  }

  if (proposedClassification === "unclear") {
    return {
      classification: "unclear",
      confirmationSource: null,
      requiresHumanCheck: false,
    };
  }

  const hasAnyFlag = riskFlags.length > 0;
  if (supportVerdict === "supports" && !hasAnyFlag) {
    return {
      classification: "confirmed",
      confirmationSource: "explicitly_stated",
      requiresHumanCheck: false,
    };
  }

  return {
    classification: "needs_check",
    confirmationSource: null,
    requiresHumanCheck: true,
  };
}
