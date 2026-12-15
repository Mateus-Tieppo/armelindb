import type { EaFailure, EaResult } from "@/lib/eaClient";
import type { EaRefreshFailure } from "@/lib/eaRefreshTypes";

type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };
type EaMatch = { [key: string]: Json | undefined };

export type EaMatchDataset = {
  type: string;
  matches: EaMatch[] | null;
  stale: boolean;
  failure: EaRefreshFailure | null;
};

export async function fetchEaMatchDatasets(
  matchTypes: readonly { type: string }[],
  get: (type: string) => Promise<EaResult>,
): Promise<EaMatchDataset[]> {
  const datasets: EaMatchDataset[] = [];
  for (const { type } of matchTypes) {
    const result = await get(type);
    if (!result.ok) {
      datasets.push({
        type,
        matches: null,
        stale: false,
        failure: {
          type,
          error: result.error,
          retryAfterSeconds: result.retryAfterSeconds,
          status: result.status,
        },
      });
      if (shouldStop(result.error)) break;
      continue;
    }
    if (!Array.isArray(result.data) || !result.data.every(isJsonObject)) {
      datasets.push({
        type,
        matches: null,
        stale: false,
        failure: { type, error: "ea_bad_response", retryAfterSeconds: 0 },
      });
      continue;
    }
    datasets.push({ type, matches: result.data, stale: result.stale, failure: null });
  }
  return datasets;
}

function shouldStop(error: EaFailure) {
  return error === "ea_refused" || error === "ea_busy" || error === "ea_quota_unavailable";
}

function isJson(value: unknown): value is Json {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJson);
  if (typeof value === "object") return Object.values(value).every(isJson);
  return false;
}

function isJsonObject(value: unknown): value is EaMatch {
  return value !== null && typeof value === "object" && !Array.isArray(value) && isJson(value);
}
