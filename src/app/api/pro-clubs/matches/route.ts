import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { parseMatchQuery, playerMatchStats } from "@/lib/proClubs";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const FIELDS = "id, ea_match_id, ea_match_type, played_at, goals_for, goals_against, result, teams(name, ea_club_id)";
const CACHE_TTL = 30_000;
const MAX_CACHE_ENTRIES = 128;
const RATE_WINDOW = 60_000;
const REQUESTS_PER_MINUTE = 30;
const MAX_RATE_ENTRIES = 256;
const QUERY_TIMEOUT = 5_000;

const cache = new Map<string, { expiresAt: number; data: unknown }>();
const rates = new Map<string, { expiresAt: number; count: number }>();

function retryAfter(email: string, now: number) {
  const rate = rates.get(email);
  if (rate && rate.expiresAt > now) {
    if (rate.count >= REQUESTS_PER_MINUTE) return Math.ceil((rate.expiresAt - now) / 1000);
    rate.count++;
    return 0;
  }
  if (rates.size >= MAX_RATE_ENTRIES) {
    for (const [key, entry] of rates) {
      if (entry.expiresAt <= now) rates.delete(key);
    }
    if (rates.size >= MAX_RATE_ENTRIES) return RATE_WINDOW / 1000;
  }
  rates.set(email, { expiresAt: now + RATE_WINDOW, count: 1 });
  return 0;
}

function json(body: unknown, status = 200, headers: HeadersInit = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

export async function GET(request: NextRequest) {
  if (!getSupabaseEnv()) return json({ error: "stats_unavailable" }, 503);

  try {
    const session = await getSession();
    if (session.status === "anonymous") return json({ error: "authentication_required" }, 401);
    if (session.status !== "member") return json({ error: "membership_required" }, 403);

    const now = Date.now();
    const waitSeconds = retryAfter(session.email, now);
    if (waitSeconds) return json({ error: "rate_limited" }, 429, { "Retry-After": String(waitSeconds) });

    const query = parseMatchQuery(request.nextUrl.searchParams);
    if (!query) return json({ error: "invalid_query" }, 400);

    // Every member has the same read access via RLS. Authenticate before using this cache.
    const key = query.kind === "list" ? `list:${query.limit}` : `match:${query.matchId}`;
    const hit = cache.get(key);
    if (hit && hit.expiresAt > now) return json(hit.data);
    cache.delete(key);

    const supabase = await createClient();
    const timeout = AbortSignal.timeout(QUERY_TIMEOUT);
    let body: unknown;

    if (query.kind === "detail") {
      const { data, error } = await supabase.from("matches")
        .select(`${FIELDS}, ea_data`)
        .eq("ea_match_id", query.matchId)
        .abortSignal(timeout)
        .maybeSingle();
      if (timeout.aborted) return json({ error: "stats_timeout" }, 504);
      if (error) return json({ error: "stats_unavailable" }, 503);
      if (!data) return json({ error: "match_not_found" }, 404);
      const { ea_data, ...match } = data;
      body = { source: "stored_ea_matches", match, players: playerMatchStats(ea_data) };
    } else {
      const { data, error } = await supabase.from("matches")
        .select(FIELDS)
        .not("ea_match_id", "is", null)
        .order("played_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(query.limit)
        .abortSignal(timeout);
      if (timeout.aborted) return json({ error: "stats_timeout" }, 504);
      if (error) return json({ error: "stats_unavailable" }, 503);
      body = { source: "stored_ea_matches", matches: data };
    }

    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
    cache.set(key, { expiresAt: Date.now() + CACHE_TTL, data: body });
    return json(body);
  } catch {
    return json({ error: "stats_unavailable" }, 503);
  }
}
