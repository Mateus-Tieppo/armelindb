import type { NextRequest } from "next/server";
import { createRateLimiter, json, requireMember } from "@/lib/apiRoute";
import { parseSearchQuery, serveClubSearch } from "@/lib/eaDatasets";

// GET /api/pro-clubs/clubs?name=<text>&scope=all_time|current_season
// Live EA club search (name contains <text>, case-insensitive), with league totals. Members only.

const limit = createRateLimiter(20);

export async function GET(request: NextRequest) {
  try {
    const denied = await requireMember(limit);
    if (denied) return denied;
    const query = parseSearchQuery(request.nextUrl.searchParams);
    if (!query) return json({ error: "invalid_query" }, 400);
    return await serveClubSearch(query.name, query.scope);
  } catch {
    return json({ error: "stats_unavailable" }, 503);
  }
}
