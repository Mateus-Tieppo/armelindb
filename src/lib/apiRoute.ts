import "server-only";
import { getSession } from "@/lib/auth";
import { getSupabaseEnv } from "@/lib/supabase/env";

// Shared plumbing for the /api/pro-clubs route handlers: JSON responses, the member check and a
// per-member rate limit. Limits and caches are per running instance (serverless instances don't share).

export function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

const RATE_WINDOW = 60_000;
const MAX_RATE_ENTRIES = 256;

// Returns 0 when `key` may go ahead, otherwise how many seconds to wait.
export function createRateLimiter(requestsPerMinute: number) {
  const rates = new Map<string, { expiresAt: number; count: number }>();
  return (key: string, now = Date.now()) => {
    const rate = rates.get(key);
    if (rate && rate.expiresAt > now) {
      if (rate.count >= requestsPerMinute) return Math.ceil((rate.expiresAt - now) / 1000);
      rate.count++;
      return 0;
    }
    if (rates.size >= MAX_RATE_ENTRIES) {
      for (const [k, entry] of rates) {
        if (entry.expiresAt <= now) rates.delete(k);
      }
      if (rates.size >= MAX_RATE_ENTRIES) return RATE_WINDOW / 1000;
    }
    rates.set(key, { expiresAt: now + RATE_WINDOW, count: 1 });
    return 0;
  };
}

// Signed-in squad member within their rate limit, or the error response to send.
export async function requireMember(limit: ReturnType<typeof createRateLimiter>): Promise<Response | null> {
  if (!getSupabaseEnv()) return json({ error: "stats_unavailable" }, 503);
  const session = await getSession();
  if (session.status === "anonymous") return json({ error: "authentication_required" }, 401);
  if (session.status !== "member") return json({ error: "membership_required" }, 403);
  const waitSeconds = limit(session.email);
  if (waitSeconds) return json({ error: "rate_limited" }, 429, { "Retry-After": String(waitSeconds) });
  return null;
}
