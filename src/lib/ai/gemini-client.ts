import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  AIExtractionResponseSchema,
  AIForkGenerationResponseSchema,
  AIRetestResponseSchema,
  AISupportBatchResponseSchema,
  type AIExtractionResponse,
  type AIForkGenerationResponse,
  type AIRetestResponse,
  type AISupportBatchResponse,
} from "@/lib/schemas";
import type { ApiErrorCode } from "@/lib/types";

export class GeminiPipelineError extends Error {
  code: ApiErrorCode;
  status: number;
  retryable: boolean;
  detail?: string;

  constructor(params: {
    code: ApiErrorCode;
    message: string;
    status: number;
    retryable: boolean;
    detail?: string;
  }) {
    super(params.message);
    this.name = "GeminiPipelineError";
    this.code = params.code;
    this.status = params.status;
    this.retryable = params.retryable;
    this.detail = params.detail;
  }
}

export const PROMPT_VERSION = "forktest-r2-v1";
const MAX_MALFORMED_RETRIES = 1; // Matches Round 1 proposal: "Invalid JSON is retried once."
const REQUEST_TIMEOUT_MS = 25000;

// Keep the fork response contract intentionally compact. The full Zod-derived
// schema exceeds Gemini's serving constraint-state limit for this nested output.
const FORK_GENERATION_JSON_SCHEMA = {
  type: "object",
  properties: {
    forks: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          title: { type: "string" },
          sourcePhrase: { type: "string" },
          linkedClaimQuote: { type: "string" },
          kind: { type: "string", enum: ["unclear", "missing"] },
          dependsOnForkIds: { type: "array", items: { type: "string" } },
          readings: {
            type: "array",
            minItems: 2,
            maxItems: 2,
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                label: { type: "string" },
                summary: { type: "string" },
                assumption: { type: "string" },
                isDiscarded: { type: "boolean" },
                discardReason: {
                  anyOf: [{ type: "string" }, { type: "null" }],
                },
                dimensions: {
                  type: "object",
                  properties: {
                    screens_and_flow: { type: "string" },
                    data_stored: { type: "string" },
                    actors_and_permissions: { type: "string" },
                    system_behaviour: { type: "string" },
                    acceptance_check: { type: "string" },
                  },
                  required: [
                    "screens_and_flow",
                    "data_stored",
                    "actors_and_permissions",
                    "system_behaviour",
                    "acceptance_check",
                  ],
                },
              },
              required: [
                "id",
                "label",
                "summary",
                "assumption",
                "dimensions",
              ],
            },
          },
          scenarios: {
            type: "array",
            minItems: 1,
            maxItems: 1,
            items: {
              type: "object",
              properties: {
                situation: { type: "string" },
                expectedByReading: {
                  type: "object",
                  additionalProperties: { type: "string" },
                },
              },
              required: ["situation", "expectedByReading"],
            },
          },
          clientQuestion: { type: "string" },
        },
        required: [
          "id",
          "title",
          "sourcePhrase",
          "readings",
          "scenarios",
          "clientQuestion",
        ],
      },
    },
  },
  required: ["forks"],
};

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiModelName(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiPipelineError({
      code: "MISSING_API_KEY",
      message:
        "Live AI analysis is unavailable because GEMINI_API_KEY is not configured on the server.",
      status: 503,
      retryable: false,
      detail:
        "Set GEMINI_API_KEY in server environment variables, or load the clearly labelled illustrative sample to inspect ForkTest.",
    });
  }
  return new GoogleGenAI({ apiKey });
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function mapUpstreamError(err: unknown): GeminiPipelineError {
  if (err instanceof GeminiPipelineError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("resource_exhausted")
  ) {
    return new GeminiPipelineError({
      code: "RATE_LIMITED",
      message:
        "Gemini API rate limit or quota exceeded. Your original request has been preserved.",
      status: 429,
      retryable: true,
      detail: "Please wait a moment and retry, or load the illustrative sample.",
    });
  }

  if (
    lower.includes('"code":503') ||
    lower.includes("service unavailable") ||
    lower.includes("currently experiencing high demand")
  ) {
    return new GeminiPipelineError({
      code: "UPSTREAM_ERROR",
      message:
        "Gemini is temporarily overloaded. The request will be retried once automatically.",
      status: 503,
      retryable: true,
      detail: msg.slice(0, 260),
    });
  }

  if (lower.includes("timeout") || lower.includes("aborted")) {
    return new GeminiPipelineError({
      code: "UPSTREAM_ERROR",
      message:
        "Gemini API request timed out. Your original request has been preserved.",
      status: 504,
      retryable: true,
    });
  }

  return new GeminiPipelineError({
    code: "UPSTREAM_ERROR",
    message:
      "Gemini API failed to complete the analysis. No results were fabricated.",
    status: 502,
    retryable: true,
    detail: msg.slice(0, 260),
  });
}

async function generateValidatedJson<T>(params: {
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  operationName: string;
}): Promise<T> {
  const ai = getClient();
  const model = getGeminiModelName();
  let lastErrorDetail = "";

  for (let attempt = 0; attempt <= MAX_MALFORMED_RETRIES; attempt++) {
    const promptWithRepair =
      attempt === 0
        ? params.userPrompt
        : `${params.userPrompt}\n\nIMPORTANT: Your previous response failed strict JSON schema validation (${lastErrorDetail}). Return ONLY valid JSON matching the exact schema requested, with no markdown fences or extra commentary.`;

    let rawText = "";
    const callGemini = async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        return await ai.models.generateContent({
          model,
          contents: promptWithRepair,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: "application/json",
            responseJsonSchema:
              params.operationName === "interpretation fork generation"
                ? FORK_GENERATION_JSON_SCHEMA
                : z.toJSONSchema(params.schema),
            abortSignal: controller.signal,
          },
        });
      } finally {
        clearTimeout(timeoutId);
      }
    };

    try {
      let response;
      try {
        response = await callGemini();
      } catch (firstError) {
        const firstMapped = mapUpstreamError(firstError);
        if (firstMapped.status !== 503) throw firstMapped;
        // Google reports 503/high-demand responses as temporary; retry this stage once.
        await new Promise((resolve) => setTimeout(resolve, 800));
        response = await callGemini();
      }
      rawText = response.text ?? "";
    } catch (err) {
      const mapped = mapUpstreamError(err);
      console.error("[ForkTest] Gemini operation failed", {
        operation: params.operationName,
        code: mapped.code,
        status: mapped.status,
        detail: mapped.detail?.slice(0, 260),
      });
      throw mapped;
    }

    try {
      const parsedJson = JSON.parse(extractJsonText(rawText));
      const validated = params.schema.safeParse(parsedJson);
      if (validated.success) {
        return validated.data;
      }
      lastErrorDetail = validated.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ");
      console.warn("[ForkTest] Gemini output failed schema validation", {
        operation: params.operationName,
        attempt: attempt + 1,
        issues: lastErrorDetail,
      });
    } catch (parseErr) {
      lastErrorDetail =
        parseErr instanceof Error ? parseErr.message : "Invalid JSON syntax";
    }
  }

  throw new GeminiPipelineError({
    code: "INVALID_MODEL_OUTPUT",
    message: `The model returned malformed output during ${params.operationName} after retrying once. No unvalidated data was accepted.`,
    status: 502,
    retryable: true,
    detail: lastErrorDetail,
  });
}

/**
 * AI Call 1: Requirement extraction.
 * Extracts proposed claims with verbatim quotes from the client request.
 */
export async function runExtractionOperation(
  requestText: string
): Promise<AIExtractionResponse> {
  return generateValidatedJson({
    operationName: "requirement extraction",
    schema: AIExtractionResponseSchema,
    systemInstruction: `You are ForkTest's requirement extraction pass.
Read ONE client project request and extract concrete proposed claims.
RULES:
- NEVER invent requirements not tied to the text.
- Every claim's exactQuote MUST be a VERBATIM substring copied character-for-character from the client request (exact casing and punctuation).
- Do NOT confirm ambiguous wording as "confirmed"; mark phrases that allow materially different builds as "unclear".
- Return strictly valid JSON with keys: suggestedTitle, claims, missingHintCategories.
- Each claim: { description, exactQuote, category, proposedClassification, uncertaintyReason }.
- category must be one of: actor, action, condition, constraint, scope, content, integration, deadline, other.
- proposedClassification must be one of: confirmed, unclear, missing.`,
    userPrompt: `Client request (exact source text):\n"""\n${requestText}\n"""\n\nExtract 3 to 12 proposed claims with exact verbatim quotes. Identify which phrases are ambiguous ("unclear") vs explicit ("confirmed"). Return JSON only.`,
  });
}

/**
 * AI Call 2: Requirement support assessment.
 * Second independent pass checking whether each quote actually supports its claim.
 */
export async function runSupportAssessmentOperation(
  claims: Array<{
    claimIndex: number;
    description: string;
    exactQuote: string;
    enclosingSentence: string;
  }>
): Promise<AISupportBatchResponse> {
  return generateValidatedJson({
    operationName: "support assessment",
    schema: AISupportBatchResponseSchema,
    systemInstruction: `You are ForkTest's strict support-verification pass.
For each claim, judge whether its exactQuote AND enclosingSentence ACTUALLY entail the claim without extra assumptions.
Verdicts:
- "supports": The quote fully and unambiguously entails the claim with no hidden assumptions.
- "partly": The quote relates to the claim but omits a rule, threshold, or implementation branch.
- "unsure": The quote does NOT prove the claim or introduces unstated details.
Be conservative. If unsure, choose "partly" or "unsure".
Return strictly JSON: { "assessments": [{ "claimIndex": number, "verdict": "supports"|"partly"|"unsure", "reason": string }] }`,
    userPrompt: `Evaluate each claim against its exact quote and sentence:\n${JSON.stringify(claims, null, 2)}`,
  });
}

/**
 * AI Call 3: Interpretation fork generation.
 * Generates 2–3 materially different readings per consequential ambiguity (up to 5 forks).
 */
export async function runForkGenerationOperation(
  requestText: string,
  unclearClaims: Array<{
    description: string;
    exactQuote: string;
    uncertaintyReason: string;
  }>
): Promise<AIForkGenerationResponse> {
  return generateValidatedJson({
    operationName: "interpretation fork generation",
    schema: AIForkGenerationResponseSchema,
    systemInstruction: `You are ForkTest's Interpretation Fork Engine.
For each consequential ambiguity, generate exactly 2 genuinely DIFFERENT plausible readings. Generate at most 3 forks and exactly 1 scenario per fork. Do not add discarded readings.
CRITICAL RULES:
- Do NOT write paraphrases. Two readings MUST lead to different screens, data, actors, behaviour, or acceptance checks.
- sourcePhrase MUST be a VERBATIM substring from the original client request.
- Keep every field concise (one short sentence; each dimension <=120 characters).
- Every reading fills all 5 comparison dimensions:
  screens_and_flow, data_stored, actors_and_permissions, system_behaviour, acceptance_check.
- Each fork must include 1–2 concrete test situations with expectedByReading keyed by reading id ("A", "B", "C").
- Up to 5 forks maximum. Use ids "FRK-01", "FRK-02", etc.
- Set dependsOnForkIds accurately if one decision depends on another open decision (e.g. ["FRK-01"]).
- Write one plain-language clientQuestion per fork.
Return strictly JSON: { "forks": [...] }`,
    userPrompt: `Original request:\n"""\n${requestText}\n"""\n\nAmbiguous/unclear items to fork:\n${JSON.stringify(unclearClaims, null, 2)}\n\nGenerate up to 5 consequential interpretation forks in JSON.`,
  });
}

/**
 * AI Call 4: Specification retest.
 * Checks how a newly recorded client reply affects other decisions and whether follow-up forks appear.
 */
export async function runRetestOperation(params: {
  originalRequest: string;
  decidedFork: {
    id: string;
    title: string;
    sourcePhrase: string;
    selectedReadingLabel: string | null;
    clientReply: string;
  };
  otherForks: Array<{
    id: string;
    title: string;
    status: string;
    sourcePhrase: string;
    selectedReadingLabel: string | null;
    clientReply: string | null;
  }>;
  confirmedClaims: string[];
}): Promise<AIRetestResponse> {
  return generateValidatedJson({
    operationName: "specification retest",
    schema: AIRetestResponseSchema,
    systemInstruction: `You are ForkTest's targeted specification retest pass.
A human just recorded a client reply for ONE open decision.
Check:
1. Does this reply contradict any PREVIOUSLY RESOLVED decision in otherForks? If so, list its forkId and clear reason in reopenForkIds.
2. Does this reply open a brand-new concrete implementation fork (at most 1–2, only if genuinely consequential)? If so, add it to newFollowupForks with 2–3 readings, all 5 dimensions, and a concrete test situation.
3. Provide a concise summary of what changed.
Return strictly JSON: { "summary": string, "reopenForkIds": [{ "forkId": string, "reason": string }], "newFollowupForks": [...] }`,
    userPrompt: JSON.stringify(params, null, 2),
  });
}
