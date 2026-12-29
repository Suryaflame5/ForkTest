import type {
  AnalysisSession,
  InterpretationFork,
  RequirementClaim,
} from "@/lib/types";
import { buildDeliverablesFromSession } from "./engine/brief-renderer";
import { runForkComparison } from "./engine/comparator";
import { buildEssentialsChecklist } from "./engine/essentials-checklist";
import { recomputeForkPriorities } from "./engine/prioritiser";
import { verifyQuoteInText } from "./engine/quote-gate";
import { applySupportGate, detectRiskFlags } from "./engine/risk-flags";

export const SAMPLE_REQUEST_TEXT =
  "Build an e-commerce website where customers can purchase products using their accounts and receive fast delivery.";

export const SAMPLE_ADDITIONAL_EXAMPLES: Array<{
  id: string;
  label: string;
  text: string;
}> = [
  {
    id: "booking",
    label: "Salon booking app",
    text: "Create a booking website where clients can schedule appointments with staff, reschedule easily, and pay online before coming in.",
  },
  {
    id: "portal",
    label: "Client dashboard",
    text: "We need a modern portal where our customers can view project updates, download invoices, and send messages to our team.",
  },
];

/**
 * Builds the illustrative sample session using ForkTest's actual deterministic
 * gates (exact quote verifier, risk flags, consequence comparator, P=D+2K+U
 * prioritiser, missing essentials checklist, and brief renderer).
 *
 * Explicitly labelled `mode: "sample"` — never represented as live AI output.
 */
export function buildSampleSession(
  persistenceMode: "supabase" | "local_browser" = "local_browser"
): AnalysisSession {
  const now = new Date().toISOString();
  const original = SAMPLE_REQUEST_TEXT;

  const rawClaims: Array<{
    id: string;
    description: string;
    exactQuote: string;
    category: RequirementClaim["category"];
    proposedClassification: "confirmed" | "unclear" | "missing";
    supportVerdict: "supports" | "partly" | "unsure";
    supportReason: string;
    uncertaintyReason: string;
    linkedForkId: string | null;
  }> = [
    {
      id: "CLM-01",
      description: "Build an e-commerce website for selling products.",
      exactQuote: "Build an e-commerce website",
      category: "scope",
      proposedClassification: "confirmed",
      supportVerdict: "supports",
      supportReason: "The request directly asks to build an e-commerce website.",
      uncertaintyReason: "",
      linkedForkId: null,
    },
    {
      id: "CLM-02",
      description: "Customers can purchase products online.",
      exactQuote: "customers can purchase products",
      category: "action",
      proposedClassification: "confirmed",
      supportVerdict: "supports",
      supportReason: "The quote explicitly states customers can purchase products.",
      uncertaintyReason: "",
      linkedForkId: null,
    },
    {
      id: "CLM-03",
      description:
        "Account requirement at checkout — unclear whether accounts are mandatory or optional.",
      exactQuote: "purchase products using their accounts",
      category: "condition",
      proposedClassification: "unclear",
      supportVerdict: "partly",
      supportReason:
        "Mentions accounts during purchase, but does not state whether guests may buy without signing in.",
      uncertaintyReason:
        "Could mean mandatory registration before paying, or optional accounts alongside guest checkout.",
      linkedForkId: "FRK-01",
    },
    {
      id: "CLM-04",
      description:
        "Fast delivery promise — unclear whether this means a delivery-slot system, paid express tier, or display text only.",
      exactQuote: "receive fast delivery",
      category: "constraint",
      proposedClassification: "unclear",
      supportVerdict: "partly",
      supportReason:
        "Requests fast delivery, but leaves delivery speed, pricing, and checkout selection completely undefined.",
      uncertaintyReason:
        "“Fast” is vague wording that leads to materially different checkout flows and shipping integrations.",
      linkedForkId: "FRK-02",
    },
    {
      id: "CLM-05",
      description:
        "Send an order confirmation email automatically after every purchase.",
      exactQuote: "customers can purchase products",
      category: "action",
      proposedClassification: "confirmed",
      supportVerdict: "unsure",
      supportReason:
        "The quote confirms purchases exist, but never mentions email confirmations.",
      uncertaintyReason:
        "Demonstrates why an exact quote is not proof: this detail was inferred beyond the client's words and waits for your review.",
      linkedForkId: null,
    },
  ];

  const claims: RequirementClaim[] = rawClaims.map((rc) => {
    const quoteCheck = verifyQuoteInText(original, rc.exactQuote);
    const riskFlags = detectRiskFlags({
      description: rc.description,
      exactQuote: rc.exactQuote,
      quoteCheck,
      supportVerdict: rc.supportVerdict,
      proposedClassification: rc.proposedClassification,
    });
    const gate = applySupportGate(
      rc.proposedClassification,
      quoteCheck.verified,
      rc.supportVerdict,
      riskFlags
    );

    return {
      id: rc.id,
      description: rc.description,
      exactQuote: rc.exactQuote,
      quoteVerified: quoteCheck.verified,
      charStart: quoteCheck.charStart,
      charEnd: quoteCheck.charEnd,
      matchCount: quoteCheck.matchCount,
      category: rc.category,
      proposedClassification: rc.proposedClassification,
      classification: gate.classification,
      confirmationSource: gate.confirmationSource,
      supportAssessment: {
        verdict: rc.supportVerdict,
        reason: rc.supportReason,
      },
      riskFlags,
      uncertaintyReason: rc.uncertaintyReason,
      origin: "request",
      linkedForkId: rc.linkedForkId,
      editedFrom: null,
      humanNote: null,
      createdAt: now,
      updatedAt: now,
    };
  });

  const rawForks: InterpretationFork[] = [
    {
      id: "FRK-01",
      title: "Account at checkout",
      sourcePhrase: "purchase products using their accounts",
      charStart: null,
      charEnd: null,
      quoteVerified: false,
      linkedClaimId: "CLM-03",
      kind: "unclear",
      readings: [
        {
          id: "A",
          label: "Account required",
          summary: "Signed-out buyer must register or sign in before paying",
          assumption: "Assumes “using their accounts” means an account is mandatory.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Cart, then sign in or register, then pay",
            data_stored: "Every order links to a user record",
            actors_and_permissions: "Registered customer only",
            system_behaviour: "Order history for every buyer inside their account",
            acceptance_check: "Signed-out “Pay” opens sign-in screen",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "B",
          label: "Account optional",
          summary: "Accounts exist, and signed-out buyers may check out as guests",
          assumption: "Assumes accounts exist for returning buyers, while guests may also buy.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Cart, then sign in or give email, then pay",
            data_stored: "A guest order stores an email with no user record",
            actors_and_permissions: "Registered customer and guest",
            system_behaviour: "Guests need an emailed order link or lookup flow",
            acceptance_check: "Signed-out “Pay” opens payment screen",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "DISC-1",
          label: "Guest checkout only",
          summary: "Remove customer accounts completely",
          assumption: "No login or user records exist at all.",
          isDiscarded: true,
          discardReason:
            "Contradicts the client's words “using their accounts”, so it is not offered as an active choice.",
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Cart, then email, then pay",
            data_stored: "Email only on orders",
            actors_and_permissions: "Guest only",
            system_behaviour: "No account history",
            acceptance_check: "No sign-in route exists",
          },
          status: "rejected",
          rejectedReason: "Contradicts source phrase “using their accounts”.",
        },
      ],
      mergedNotes: [],
      scenarios: [
        {
          id: "SCN-01",
          situation: "A signed-out visitor presses “Pay” from the shopping cart.",
          expectedByReading: {
            A: "Redirects to the sign-in / registration screen before payment.",
            B: "Opens the payment screen after asking for an email address.",
          },
          distinguishes: true,
          differsBetween: [],
        },
        {
          id: "SCN-02",
          situation: "Support searches the database for a completed first-time order.",
          expectedByReading: {
            A: "The order is always linked to a registered user account ID.",
            B: "The order may have only a guest email with a null user ID.",
          },
          distinguishes: true,
          differsBetween: [],
        },
      ],
      differingDimensions: [],
      dependsOnForkIds: [],
      // Two open decisions depend on this choice: order tracking & saved customer data -> K = 2 => P = 5 + 2*2 + 1 = 10
      dependentForkIds: ["FRK-03-DEP", "FRK-04-DEP"],
      priority: { D: 5, K: 2, U: 1, score: 10, formula: "5 + 2×2 + 1 = 10" },
      clientQuestion:
        "Should a customer be able to buy without creating an account? If yes, we will also need to confirm how guests track their order.",
      status: "open",
      selectedReadingId: null,
      customAnswerText: null,
      clientReply: null,
      clientReplyAt: null,
      reopenedReason: null,
      origin: "extraction",
      parentDecisionId: null,
    },
    {
      id: "FRK-02",
      title: "What “fast delivery” means",
      sourcePhrase: "receive fast delivery",
      charStart: null,
      charEnd: null,
      quoteVerified: false,
      linkedClaimId: "CLM-04",
      kind: "unclear",
      readings: [
        {
          id: "A",
          label: "Delivery-speed promise",
          summary: "Fixed fast shipping tier applied automatically to every order",
          assumption: "Assumes “fast delivery” describes a standard SLA (e.g. 1–2 days) shown at checkout.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Single checkout summary shows estimated arrival date",
            data_stored: "Store config holds flat delivery SLA days",
            actors_and_permissions: "Customer",
            system_behaviour: "Checkout calculates ETA from order date automatically",
            acceptance_check: "Order confirmation displays promised delivery window",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "B",
          label: "Paid express option",
          summary: "Customers choose between Standard and Express shipping at checkout",
          assumption: "Assumes faster shipping costs extra and requires an option selector.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Checkout includes shipping-tier selector before payment",
            data_stored: "Orders store selected tier, shipping fee, and SLA",
            actors_and_permissions: "Customer",
            system_behaviour: "Order total recalculates dynamically when Express is selected",
            acceptance_check: "Selecting Express updates the total charged at payment",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "C",
          label: "Display text only",
          summary: "Static storefront copy mentioning fast delivery with no shipping logic",
          assumption: "Assumes shipping speed is handled offline outside the website.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Static banner or badge text on product and home pages",
            data_stored: "No shipping-speed or delivery-slot fields stored",
            actors_and_permissions: "Customer",
            system_behaviour: "No ETA calculation, slot logic, or tier fee change",
            acceptance_check: "Checkout total and fields remain unchanged regardless of delivery wording",
          },
          status: "proposed",
          rejectedReason: null,
        },
      ],
      mergedNotes: [],
      scenarios: [
        {
          id: "SCN-03",
          situation: "A buyer proceeds from cart to checkout and looks for shipping choices.",
          expectedByReading: {
            A: "No selector is shown; a fixed estimated delivery window appears.",
            B: "Buyer picks Standard or paid Express, changing the order total.",
            C: "Only marketing copy says fast delivery; no delivery logic runs.",
          },
          distinguishes: true,
          differsBetween: [],
        },
      ],
      differingDimensions: [],
      dependsOnForkIds: [],
      dependentForkIds: ["FRK-04-DEP"],
      priority: { D: 4, K: 1, U: 1, score: 7, formula: "4 + 2×1 + 1 = 7" },
      clientQuestion:
        "When you say “fast delivery,” should we build a paid Express shipping selector at checkout, display a fixed delivery-window promise, or only include storefront copy?",
      status: "open",
      selectedReadingId: null,
      customAnswerText: null,
      clientReply: null,
      clientReplyAt: null,
      reopenedReason: null,
      origin: "extraction",
      parentDecisionId: null,
    },
    {
      id: "FRK-03-DEP",
      title: "Saved addresses & account order history",
      sourcePhrase: "using their accounts",
      charStart: null,
      charEnd: null,
      quoteVerified: false,
      linkedClaimId: "CLM-03",
      kind: "unclear",
      readings: [
        {
          id: "A",
          label: "Full customer dashboard",
          summary: "Saved addresses, order history, and reorder action",
          assumption: "Accounts persist shopping profile details across visits.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Account page with Orders and Saved Addresses tabs",
            data_stored: "Addresses table linked to user ID",
            actors_and_permissions: "Registered customer",
            system_behaviour: "Pre-fills checkout address from saved default",
            acceptance_check: "Returning user sees previous orders and saved address",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "B",
          label: "Sign-in shell only",
          summary: "Minimal account storing login credentials and order list",
          assumption: "No saved address book or one-click reorder in v1.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Basic order list view only",
            data_stored: "User email, password hash, and linked order IDs",
            actors_and_permissions: "Registered customer",
            system_behaviour: "Buyer re-enters shipping address on each order",
            acceptance_check: "User can sign in and view past order IDs only",
          },
          status: "proposed",
          rejectedReason: null,
        },
      ],
      mergedNotes: [],
      scenarios: [
        {
          id: "SCN-04",
          situation: "A returning signed-in customer places a second order.",
          expectedByReading: {
            A: "Previously saved shipping address pre-fills automatically.",
            B: "Customer must type the shipping address again.",
          },
          distinguishes: true,
          differsBetween: [],
        },
      ],
      differingDimensions: [],
      dependsOnForkIds: ["FRK-01"],
      dependentForkIds: [],
      priority: { D: 4, K: 0, U: 1, score: 5, formula: "4 + 2×0 + 1 = 5" },
      clientQuestion:
        "For customer accounts in version 1, do buyers need saved addresses and reorder buttons, or only sign-in plus a basic list of past orders?",
      status: "open",
      selectedReadingId: null,
      customAnswerText: null,
      clientReply: null,
      clientReplyAt: null,
      reopenedReason: null,
      origin: "extraction",
      parentDecisionId: null,
    },
    {
      id: "FRK-04-DEP",
      title: "Post-purchase delivery status & updates",
      sourcePhrase: "receive fast delivery",
      charStart: null,
      charEnd: null,
      quoteVerified: false,
      linkedClaimId: "CLM-04",
      kind: "unclear",
      readings: [
        {
          id: "A",
          label: "Manual status flag",
          summary: "Admin toggles Processing / Shipped / Delivered inside the app",
          assumption: "No external courier API integration in version 1.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Order detail shows single status badge",
            data_stored: "Enum status column on orders table",
            actors_and_permissions: "Admin updates; customer views",
            system_behaviour: "No outbound webhook or polling",
            acceptance_check: "Admin changes status and customer sees updated badge",
          },
          status: "proposed",
          rejectedReason: null,
        },
        {
          id: "B",
          label: "Courier tracking integration",
          summary: "Live tracking numbers pulled from an external shipping provider",
          assumption: "Requires courier API credentials and webhook updates.",
          isDiscarded: false,
          discardReason: null,
          mergedFromIds: [],
          dimensions: {
            screens_and_flow: "Order detail embeds timeline synced from courier",
            data_stored: "Tracking number, carrier code, and event log rows",
            actors_and_permissions: "Courier webhook, admin, and customer",
            system_behaviour: "Background webhook handler updates shipment events",
            acceptance_check: "Courier scan event updates customer tracking timeline",
          },
          status: "proposed",
          rejectedReason: null,
        },
      ],
      mergedNotes: [],
      scenarios: [
        {
          id: "SCN-05",
          situation: "A parcel is scanned as Out for Delivery by the courier.",
          expectedByReading: {
            A: "Status stays Shipped until an admin updates it manually.",
            B: "Status updates automatically via courier tracking integration.",
          },
          distinguishes: true,
          differsBetween: [],
        },
      ],
      differingDimensions: [],
      dependsOnForkIds: ["FRK-01", "FRK-02"],
      dependentForkIds: [],
      priority: { D: 5, K: 0, U: 1, score: 6, formula: "5 + 2×0 + 1 = 6" },
      clientQuestion:
        "Should delivery tracking be updated manually by your team, or synced automatically from a courier API?",
      status: "open",
      selectedReadingId: null,
      customAnswerText: null,
      clientReply: null,
      clientReplyAt: null,
      reopenedReason: null,
      origin: "extraction",
      parentDecisionId: null,
    },
  ];

  // Run exact quote verification + deterministic comparator + priority calculation
  const verifiedForks = rawForks.map((f) => {
    const qc = verifyQuoteInText(original, f.sourcePhrase);
    return runForkComparison({
      ...f,
      charStart: qc.charStart,
      charEnd: qc.charEnd,
      quoteVerified: qc.verified,
    });
  });

  const prioritisedForks = recomputeForkPriorities(verifiedForks);
  const missingItems = buildEssentialsChecklist(original, claims);

  const session: AnalysisSession = {
    id: "sample-ecommerce-01",
    title: "E-commerce website (Illustrative example)",
    originalRequest: original,
    mode: "sample",
    createdAt: now,
    updatedAt: now,
    meta: {
      model: null,
      promptVersion: "sample-r1-v1",
      warnings: [
        "Illustrative example dataset based on the ForkTest Round 1 proposal. Not a real client request or live Gemini API call.",
      ],
      retestCount: 0,
      extractionDurationMs: null,
      persistenceMode,
    },
    claims,
    forks: prioritisedForks,
    missingItems,
    decisions: [],
    history: [
      {
        id: "HIS-INIT-1",
        seq: 1,
        timestamp: now,
        eventType: "sample_loaded",
        targetType: "session",
        targetId: "sample-ecommerce-01",
        targetLabel: "Request intake",
        previousState: "empty",
        newState: "loaded (illustrative example)",
        evidence: original,
        actor: "deterministic_code",
        actorLabel: "ForkTest sample loader",
      },
      {
        id: "HIS-INIT-2",
        seq: 2,
        timestamp: now,
        eventType: "deterministic_gates_executed",
        targetType: "session",
        targetId: "sample-ecommerce-01",
        targetLabel: "Quote gate, comparator & prioritiser",
        previousState: "raw claims & readings",
        newState: `${claims.filter((c) => c.classification === "confirmed").length} confirmed, ${claims.filter((c) => c.classification === "unclear").length} unclear, ${claims.filter((c) => c.classification === "needs_check").length} needs check, ${prioritisedForks.length} forks`,
        evidence: "Exact substring check + 5-dimension diff + P = D + 2K + U",
        actor: "deterministic_code",
        actorLabel: "Deterministic TypeScript engine",
      },
    ],
    brief: {
      title: "E-commerce Website — Verified Brief (Sample)",
      summaryNote:
        "Illustrative sample based on the ForkTest Round 1 proposal. Unresolved readings and missing items are kept separate from confirmed deliverables.",
      deliverables: [],
      editedMarkdownOverride: null,
      lastEditedAt: null,
    },
  };

  session.brief.deliverables = buildDeliverablesFromSession(session);
  return session;
}
