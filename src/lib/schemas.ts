import { z } from "zod";

export const MIN_REQUEST_LENGTH = 15;
export const MAX_REQUEST_LENGTH = 6000;
export const MAX_REPLY_LENGTH = 2000;

export const AnalyzeRequestSchema = z.object({
  requestText: z
    .string()
    .trim()
    .min(
      MIN_REQUEST_LENGTH,
      `Please enter at least ${MIN_REQUEST_LENGTH} characters describing the project request.`
    )
    .max(
      MAX_REQUEST_LENGTH,
      `Request text must be ${MAX_REQUEST_LENGTH} characters or fewer.`
    ),
  title: z.string().trim().max(120).optional(),
});

export const ClaimCategorySchema = z.enum([
  "actor",
  "action",
  "condition",
  "constraint",
  "scope",
  "content",
  "integration",
  "deadline",
  "other",
]);

export const ProposedClassificationSchema = z.enum([
  "confirmed",
  "unclear",
  "missing",
]);

// AI Call 1: Requirement Extraction
export const AIExtractedClaimSchema = z.object({
  description: z.string().min(4).max(300),
  exactQuote: z.string().min(1).max(500),
  category: ClaimCategorySchema,
  proposedClassification: ProposedClassificationSchema,
  uncertaintyReason: z.string().max(400).default(""),
});

export const AIExtractionResponseSchema = z.object({
  suggestedTitle: z.string().min(3).max(100),
  claims: z.array(AIExtractedClaimSchema).min(1).max(20),
  missingHintCategories: z.array(z.string()).max(12).optional().default([]),
});

// AI Call 2: Support Assessment
export const AISupportItemSchema = z.object({
  claimIndex: z.number().int().min(0),
  verdict: z.enum(["supports", "partly", "unsure"]),
  reason: z.string().min(3).max(300),
});

export const AISupportBatchResponseSchema = z.object({
  assessments: z.array(AISupportItemSchema).min(1).max(25),
});

// AI Call 3: Interpretation Fork Generation
export const AIDimensionsSchema = z.object({
  screens_and_flow: z.string().min(2).max(240),
  data_stored: z.string().min(2).max(240),
  actors_and_permissions: z.string().min(2).max(240),
  system_behaviour: z.string().min(2).max(240),
  acceptance_check: z.string().min(2).max(240),
});

export const AIReadingSchema = z.object({
  id: z.string().min(1).max(12),
  label: z.string().min(2).max(80),
  summary: z.string().min(4).max(200),
  assumption: z.string().min(4).max(280),
  isDiscarded: z.boolean().default(false),
  discardReason: z.string().max(240).nullable().optional().default(null),
  dimensions: AIDimensionsSchema,
});

export const AIScenarioSchema = z.object({
  situation: z.string().min(5).max(260),
  expectedByReading: z.record(z.string(), z.string().min(1).max(220)),
});

export const AIForkItemSchema = z.object({
  id: z.string().min(1).max(20),
  title: z.string().min(3).max(100),
  sourcePhrase: z.string().min(2).max(300),
  linkedClaimQuote: z.string().max(300).optional().default(""),
  kind: z.enum(["unclear", "missing"]).default("unclear"),
  dependsOnForkIds: z.array(z.string()).max(6).default([]),
  readings: z.array(AIReadingSchema).min(2).max(4),
  scenarios: z.array(AIScenarioSchema).min(1).max(4),
  clientQuestion: z.string().min(8).max(320),
});

export const AIForkGenerationResponseSchema = z.object({
  forks: z.array(AIForkItemSchema).max(5),
});

// AI Call 4: Specification Retest
export const AIRetestNewForkSchema = z.object({
  title: z.string().min(3).max(100),
  sourcePhrase: z.string().min(2).max(240),
  clientQuestion: z.string().min(8).max(300),
  readings: z.array(AIReadingSchema).min(2).max(3),
  scenarios: z.array(AIScenarioSchema).min(1).max(2),
});

export const AIRetestResponseSchema = z.object({
  summary: z.string().min(5).max(400),
  reopenForkIds: z
    .array(
      z.object({
        forkId: z.string().min(1),
        reason: z.string().min(4).max(260),
      })
    )
    .max(5)
    .default([]),
  newFollowupForks: z.array(AIRetestNewForkSchema).max(2).default([]),
});

// Client Decision & Retest API payload
export const RetestRequestSchema = z.object({
  sessionId: z.string().min(1),
  mode: z.enum(["live_ai", "sample"]),
  originalRequest: z.string().min(1).max(MAX_REQUEST_LENGTH),
  decidedFork: z.object({
    id: z.string(),
    title: z.string(),
    sourcePhrase: z.string(),
    selectedReadingLabel: z.string().nullable(),
    clientReply: z.string().min(1).max(MAX_REPLY_LENGTH),
  }),
  otherForks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.enum(["open", "resolved", "reopened", "merged_no_fork"]),
      sourcePhrase: z.string(),
      selectedReadingLabel: z.string().nullable(),
      clientReply: z.string().nullable(),
    })
  ),
  confirmedClaims: z.array(z.string()).max(40),
});

export type AIExtractionResponse = z.infer<typeof AIExtractionResponseSchema>;
export type AISupportBatchResponse = z.infer<
  typeof AISupportBatchResponseSchema
>;
export type AIForkGenerationResponse = z.infer<
  typeof AIForkGenerationResponseSchema
>;
export type AIRetestResponse = z.infer<typeof AIRetestResponseSchema>;
