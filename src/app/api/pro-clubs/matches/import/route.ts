import type { NextRequest } from "next/server";
import { createRateLimiter, json, requireMember } from "@/lib/apiRoute";
import { EA_MATCH_TYPES, getEaClubId } from "@/lib/ea";
import { eaGet } from "@/lib/eaClient";
import type { EaRefreshFailure, EaRefreshSummary } from "@/lib/eaRefreshTypes";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";

export const maxDuration = 30;

const limit = createRateLimiter(3);

type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };

export async function POST(request: NextRequest) {
  if (!getSupabaseEnv()) return json({ error: "integration_unavailable" }, 503);
  if (!isSameOrigin(request)) return json({ error: "forbidden" }, 403);

  try {
    const denied = await requireMember(limit);
    if (denied) return denied;

    const clubId = getEaClubId();
    if (!clubId) return json({ error: "integration_unavailable" }, 503);

    const datasets = await Promise.all(EA_MATCH_TYPES.map(async ({ type }) => {
      const result = await eaGet("clubs/matches", { clubIds: clubId, matchType: type }, 2 * 60_000);
      if (!result.ok) {
        return {
          type, matches: null, stale: false,
          failure: { type, error: result.error, retryAfterSeconds: result.retryAfterSeconds } satisfies EaRefreshFailure,
        };
      }
      if (!Array.isArray(result.data) || !result.data.every(isJsonObject)) {
        return {
          type, matches: null, stale: false,
          failure: { type, error: "ea_bad_response", retryAfterSeconds: 0 } satisfies EaRefreshFailure,
        };
      }
      return { type, matches: result.data, stale: result.stale, failure: null };
    }));

    const failures = datasets.flatMap((dataset) => dataset.failure ? [dataset.failure] : []);
    const staleTypes = datasets.filter((dataset) => dataset.stale).map((dataset) => dataset.type);
    if (datasets.every((dataset) => dataset.matches === null)) {
      const retryAfter = Math.max(0, ...failures.map((failure) => failure.retryAfterSeconds));
      return json(
        { error: "ea_unavailable", failures, staleTypes },
        503,
        retryAfter ? { "Retry-After": String(retryAfter) } : {},
      );
    }

    const matches = datasets.flatMap((dataset) => dataset.matches ?? []);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("import_ea_matches", {
      p_payload: matches,
      p_our_club_id: clubId,
    });
    if (error || !isImportSummary(data)) {
      console.error("EA matches could not be imported", error?.message ?? "Unexpected import response");
      return json({ error: "import_failed", failures, staleTypes }, 503);
    }

    return json({ status: "completed", summary: data, failures, staleTypes });
  } catch (error) {
    console.error("EA matches could not be refreshed", error);
    return json({ error: "refresh_failed" }, 503);
  }
}

function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

function isJson(value: unknown): value is Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJson);
  if (typeof value === "object") return Object.values(value).every(isJson);
  return false;
}

function isJsonObject(value: unknown): value is { [key: string]: Json | undefined } {
  return value !== null && typeof value === "object" && !Array.isArray(value) && isJson(value);
}

function isImportSummary(value: unknown): value is EaRefreshSummary {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const summary = value as Record<string, unknown>;
  return ["imported", "duplicate", "not_ours", "invalid", "teams_created"]
    .every((key) => typeof summary[key] === "number" && Number.isInteger(summary[key]));
}
