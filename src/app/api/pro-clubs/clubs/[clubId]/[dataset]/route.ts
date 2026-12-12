import type { NextRequest } from "next/server";
import { createRateLimiter, json, requireMember } from "@/lib/apiRoute";
import { parseClubId, serveClubDataset } from "@/lib/eaDatasets";

// GET /api/pro-clubs/clubs/<clubId>/<dataset>, live from EA. Members only.
// Datasets: info, stats, members, career, matches (?type=league|playoff|friendly&events=0|1),
// playoff-achievements. See CLUB_DATASETS in src/lib/eaDatasets.ts and EA_DATA.md.

const limit = createRateLimiter(20);

export async function GET(request: NextRequest, ctx: RouteContext<"/api/pro-clubs/clubs/[clubId]/[dataset]">) {
  try {
    const denied = await requireMember(limit);
    if (denied) return denied;
    const { clubId, dataset } = await ctx.params;
    const id = parseClubId(clubId);
    if (!id) return json({ error: "invalid_club_id" }, 400);
    return await serveClubDataset(id, dataset, request.nextUrl.searchParams);
  } catch {
    return json({ error: "stats_unavailable" }, 503);
  }
}
