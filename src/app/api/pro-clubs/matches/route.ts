import type { NextRequest } from "next/server";
import { createRateLimiter, json, requireMember } from "@/lib/apiRoute";
import { parseMatchQuery, playerMatchStats } from "@/lib/proClubs";
import { createClient } from "@/lib/supabase/server";

const FIELDS = "id, ea_match_id, ea_match_type, played_at, goals_for, goals_against, result, teams(name, ea_club_id)";
const CACHE_TTL = 30_000;
const MAX_CACHE_ENTRIES = 128;
const QUERY_TIMEOUT = 5_000;

const cache = new Map<string, { expiresAt: number; data: unknown }>();
const limit = createRateLimiter(30);

export async function GET(request: NextRequest) {
  try {
    const denied = await requireMember(limit);
    if (denied) return denied;

    const now = Date.now();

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
