export interface QuoteVerificationResult {
  verified: boolean;
  charStart: number | null;
  charEnd: number | null;
  matchCount: number;
  occurrences: Array<{ start: number; end: number }>;
  nearMatchHint: string | null;
}

/**
 * Normalize line endings so character offsets are deterministic across OS/browsers.
 */
export function normalizeRequestText(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/**
 * Exact substring verification against the preserved original request.
 * A quote that does not appear verbatim is NEVER marked verified.
 */
export function verifyQuoteInText(
  originalRequest: string,
  rawQuote: string
): QuoteVerificationResult {
  const source = normalizeRequestText(originalRequest);
  const quote = normalizeRequestText(rawQuote).trim();

  if (!quote) {
    return {
      verified: false,
      charStart: null,
      charEnd: null,
      matchCount: 0,
      occurrences: [],
      nearMatchHint: "Quote is empty.",
    };
  }

  const occurrences: Array<{ start: number; end: number }> = [];
  let searchFrom = 0;

  while (searchFrom <= source.length - quote.length) {
    const idx = source.indexOf(quote, searchFrom);
    if (idx === -1) break;
    occurrences.push({ start: idx, end: idx + quote.length });
    searchFrom = idx + Math.max(1, quote.length);
  }

  if (occurrences.length > 0) {
    return {
      verified: true,
      charStart: occurrences[0].start,
      charEnd: occurrences[0].end,
      matchCount: occurrences.length,
      occurrences,
      nearMatchHint: null,
    };
  }

  // Diagnostic hint only: never sets verified = true.
  const lowerIdx = source.toLowerCase().indexOf(quote.toLowerCase());
  const collapsedSource = source.replace(/\s+/g, " ").toLowerCase();
  const collapsedQuote = quote.replace(/\s+/g, " ").toLowerCase();
  let nearMatchHint: string | null =
    "Exact wording was not found in the original request.";

  if (lowerIdx !== -1) {
    nearMatchHint =
      "A case-different match exists, but exact quote casing did not match.";
  } else if (collapsedSource.includes(collapsedQuote)) {
    nearMatchHint =
      "Whitespace differs from the original request; quote could not be verified verbatim.";
  }

  return {
    verified: false,
    charStart: null,
    charEnd: null,
    matchCount: 0,
    occurrences: [],
    nearMatchHint,
  };
}

/**
 * Extract the full sentence enclosing a character range for the support-check AI pass.
 */
export function extractEnclosingSentence(
  originalRequest: string,
  charStart: number | null,
  charEnd: number | null
): string {
  const source = normalizeRequestText(originalRequest);
  if (charStart === null || charEnd === null || charStart < 0) {
    return source.slice(0, 400);
  }

  let left = charStart;
  while (left > 0 && !/[.!?\n]/.test(source[left - 1])) {
    left--;
  }

  let right = charEnd;
  while (right < source.length && !/[.!?\n]/.test(source[right])) {
    right++;
  }
  if (right < source.length && /[.!?]/.test(source[right])) {
    right++;
  }

  return source.slice(left, right).trim();
}

export interface HighlightSpan {
  id: string;
  start: number;
  end: number;
  kind: "confirmed" | "unclear" | "needs_check" | "rejected";
  label: string;
  active?: boolean;
}

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  spans: HighlightSpan[];
}

/**
 * Split original request text into safe, non-overlapping React-renderable segments.
 * Never outputs raw HTML.
 */
export function buildHighlightedSegments(
  originalRequest: string,
  spans: HighlightSpan[]
): TextSegment[] {
  const source = normalizeRequestText(originalRequest);
  const validSpans = spans.filter(
    (s) => s.start >= 0 && s.end > s.start && s.end <= source.length
  );

  if (validSpans.length === 0) {
    return [{ text: source, start: 0, end: source.length, spans: [] }];
  }

  const boundaries = new Set<number>([0, source.length]);
  for (const s of validSpans) {
    boundaries.add(s.start);
    boundaries.add(s.end);
  }

  const sorted = Array.from(boundaries).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const segStart = sorted[i];
    const segEnd = sorted[i + 1];
    if (segStart === segEnd) continue;

    const covering = validSpans.filter(
      (s) => s.start <= segStart && s.end >= segEnd
    );
    segments.push({
      text: source.slice(segStart, segEnd),
      start: segStart,
      end: segEnd,
      spans: covering,
    });
  }

  return segments;
}
