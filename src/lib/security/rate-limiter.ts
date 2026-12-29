import crypto from "crypto";

interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();

const WINDOW_MS = 60_000;
const MAX_ANALYZE_PER_MIN = 8;
const MAX_RETEST_PER_MIN = 20;

export function checkRateLimit(
  clientKey: string,
  endpoint: "analyze" | "retest"
): { allowed: boolean; retryAfterSec: number } {
  const limit = endpoint === "analyze" ? MAX_ANALYZE_PER_MIN : MAX_RETEST_PER_MIN;
  const now = Date.now();
  const key = `${endpoint}:${clientKey}`;
  const bucket = buckets.get(key) ?? { timestamps: [] };

  bucket.timestamps = bucket.timestamps.filter((t) => now - t < WINDOW_MS);
  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);

  // Opportunistic cleanup so memory stays bounded.
  if (buckets.size > 500) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((t) => now - t >= WINDOW_MS)) {
        buckets.delete(k);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "local-client";
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}
