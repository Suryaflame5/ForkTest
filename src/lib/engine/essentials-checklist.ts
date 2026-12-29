import type {
  MissingCategoryKey,
  MissingEssentialItem,
  RequirementClaim,
} from "@/lib/types";
import { calculatePriorityScore } from "./prioritiser";

interface EssentialDefinition {
  id: string;
  category: MissingCategoryKey;
  label: string;
  description: string;
  keywords: string[];
  claimCategories: RequirementClaim["category"][];
  suggestedQuestion: string;
  conditionalOn?: string[];
}

const ESSENTIAL_DEFINITIONS: EssentialDefinition[] = [
  {
    id: "MSG-01",
    category: "pages_and_screens",
    label: "Pages and screens",
    description:
      "Which pages, views, or screens must be designed and built (e.g. landing, catalog, product detail, checkout, admin)?",
    keywords: [
      "page",
      "pages",
      "screen",
      "screens",
      "view",
      "dashboard",
      "homepage",
      "landing page",
      "product page",
      "checkout page",
      "admin panel",
    ],
    claimCategories: ["scope"],
    suggestedQuestion:
      "Which specific pages or screens should be included in the first version?",
  },
  {
    id: "MSG-02",
    category: "features_and_functionality",
    label: "Core features & functionality",
    description:
      "Concrete user actions beyond the high-level goal (e.g. search, filters, cart, order editing, notifications).",
    keywords: [
      "search",
      "filter",
      "cart",
      "wishlist",
      "review",
      "notification",
      "upload",
      "booking",
      "export",
      "report",
      "chat",
    ],
    claimCategories: [],
    suggestedQuestion:
      "Beyond the main flow you described, which supporting features are required for launch (for example search, filtering, cancellations, or notifications)?",
  },
  {
    id: "MSG-03",
    category: "user_roles",
    label: "User roles & permissions",
    description:
      "Who uses the system (customers, guests, staff, moderators, admins) and what each role is allowed to do.",
    keywords: [
      "admin",
      "staff",
      "moderator",
      "seller",
      "vendor",
      "manager",
      "role",
      "roles",
      "permission",
      "permissions",
      "editor",
      "guest",
    ],
    claimCategories: [],
    suggestedQuestion:
      "Which user roles exist besides the primary buyer/user (for example admin, staff, or guest), and what should each role be able to manage?",
  },
  {
    id: "MSG-04",
    category: "content_requirements",
    label: "Content source & ownership",
    description:
      "Who supplies product copy, images, legal text, branding, and seed data, and in what format.",
    keywords: [
      "copy",
      "images",
      "photos",
      "branding",
      "logo",
      "content",
      "catalog data",
      "assets",
      "figma",
      "brand guidelines",
    ],
    claimCategories: ["content"],
    suggestedQuestion:
      "Who will provide the copy, product images, branding assets, and policy text, and when will those materials be ready?",
  },
  {
    id: "MSG-05",
    category: "payment_methods",
    label: "Payment methods & billing",
    description:
      "Accepted payment methods, gateway provider, currencies, taxes, refunds, and cash-on-delivery rules.",
    keywords: [
      "stripe",
      "paypal",
      "razorpay",
      "upi",
      "credit card",
      "debit card",
      "cash on delivery",
      "cod",
      "payment gateway",
      "apple pay",
      "google pay",
      "billing",
      "invoice",
    ],
    claimCategories: [],
    conditionalOn: [
      "e-commerce",
      "ecommerce",
      "purchase",
      "buy",
      "checkout",
      "pay",
      "payment",
      "subscription",
      "store",
      "shop",
      "order",
      "booking",
      "sell",
      "price",
    ],
    suggestedQuestion:
      "Which payment methods and provider should be supported (for example cards, UPI, wallets, or cash on delivery), and are refunds or taxes in scope?",
  },
  {
    id: "MSG-06",
    category: "integrations",
    label: "External integrations",
    description:
      "Third-party tools such as shipping couriers, email/SMS providers, CRM, analytics, ERP, or SSO.",
    keywords: [
      "integration",
      "integrate",
      "api",
      "webhook",
      "courier",
      "shipping provider",
      "mailgun",
      "sendgrid",
      "twilio",
      "analytics",
      "crm",
      "erp",
      "slack",
      "zapier",
      "sso",
    ],
    claimCategories: ["integration"],
    suggestedQuestion:
      "Are there any existing third-party services this must connect to (shipping courier, email/SMS provider, analytics, CRM, or inventory system)?",
  },
  {
    id: "MSG-07",
    category: "deadlines",
    label: "Deadline & milestones",
    description:
      "Target launch date, review checkpoints, or phased delivery milestones.",
    keywords: [
      "deadline",
      "launch",
      "by ",
      "week",
      "weeks",
      "month",
      "months",
      "quarter",
      "milestone",
      "due date",
      "january",
      "february",
      "march",
      "april",
      "may",
      "june",
      "july",
      "august",
      "september",
      "october",
      "november",
      "december",
      "q1",
      "q2",
      "q3",
      "q4",
    ],
    claimCategories: ["deadline"],
    suggestedQuestion:
      "What is the target launch date, and are there any interim review milestones we should plan around?",
  },
  {
    id: "MSG-08",
    category: "definition_of_done",
    label: "Definition of done",
    description:
      "Objective criteria that confirm the project is ready to accept and hand over.",
    keywords: [
      "definition of done",
      "acceptance criteria",
      "sign-off",
      "handover",
      "done when",
      "ready when",
      "tested",
      "deployed",
    ],
    claimCategories: [],
    suggestedQuestion:
      "What specific checks or outcomes will confirm the first release is complete and ready for sign-off?",
  },
  {
    id: "MSG-09",
    category: "constraints",
    label: "Constraints & compliance",
    description:
      "Platform, browser, mobile, accessibility, security, data residency, legal, or performance constraints.",
    keywords: [
      "mobile",
      "ios",
      "android",
      "browser",
      "accessibility",
      "wcag",
      "gdpr",
      "compliance",
      "hipaa",
      "security",
      "performance",
      "offline",
      "constraint",
      "language",
      "multilingual",
    ],
    claimCategories: ["constraint"],
    suggestedQuestion:
      "Are there any technical, mobile, accessibility, language, or legal/compliance constraints we must satisfy?",
  },
];

function containsKeyword(text: string, keyword: string): boolean {
  const lower = text.toLowerCase();
  const k = keyword.toLowerCase();
  if (k.includes(" ") || k.length <= 3) {
    return lower.includes(k);
  }
  const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
}

/**
 * Deterministic Missing Essentials Checklist (Step 03 / Section E).
 * Never invents requirements — only flags absent details or links verified claims.
 */
export function buildEssentialsChecklist(
  originalRequest: string,
  claims: RequirementClaim[],
  existingItems?: MissingEssentialItem[]
): MissingEssentialItem[] {
  const lowerReq = originalRequest.toLowerCase();
  const existingByCategory = new Map<MissingCategoryKey, MissingEssentialItem>();
  for (const ex of existingItems ?? []) {
    existingByCategory.set(ex.category, ex);
  }

  return ESSENTIAL_DEFINITIONS.map((def) => {
    const previous = existingByCategory.get(def.category);
    if (previous && (previous.status === "answered" || previous.status === "not_applicable")) {
      return previous;
    }

    const applicable = def.conditionalOn
      ? def.conditionalOn.some((term) => containsKeyword(lowerReq, term))
      : true;

    const matchingClaims = claims.filter(
      (c) =>
        c.classification !== "rejected" &&
        c.origin !== "checklist" &&
        (def.claimCategories.includes(c.category) ||
          def.keywords.some((kw) => containsKeyword(c.exactQuote || c.description, kw)))
    );

    const hasDirectKeyword = def.keywords.some((kw) =>
      containsKeyword(lowerReq, kw)
    );

    let status: MissingEssentialItem["status"] = "missing";
    let note = applicable
      ? "Not specified in the original request."
      : "May not apply to this request — confirm if relevant.";

    if (!applicable && matchingClaims.length === 0 && !hasDirectKeyword) {
      status = "missing";
      note = "Not mentioned; mark not applicable if payments are outside scope.";
    } else if (matchingClaims.length > 0) {
      const anyConfirmed = matchingClaims.some(
        (c) => c.classification === "confirmed"
      );
      status = anyConfirmed ? "covered_in_request" : "needs_check";
      note = anyConfirmed
        ? `Referenced by ${matchingClaims.map((c) => c.id).join(", ")}. Verify completeness.`
        : `Related claim(s) ${matchingClaims.map((c) => c.id).join(", ")} still need confirmation.`;
    } else if (hasDirectKeyword) {
      status = "needs_check";
      note =
        "Related wording appears in the request, but no concrete confirmed requirement covers this essential.";
    }

    return {
      id: def.id,
      category: def.category,
      label: def.label,
      description: def.description,
      status,
      evidenceClaimIds: matchingClaims.map((c) => c.id),
      suggestedQuestion: def.suggestedQuestion,
      note,
      clientReply: previous?.clientReply ?? null,
      clientReplyAt: previous?.clientReplyAt ?? null,
      applicable,
      priority: calculatePriorityScore(0, 0, "missing"),
    };
  });
}
