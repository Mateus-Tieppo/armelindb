import "server-only";
import { EA_PLATFORM } from "@/lib/ea";
import { createClient } from "@/lib/supabase/server";

// The only module that talks to EA's Pro Clubs API. Read-only GETs to the public endpoints EA's own
// website uses. EA approved the browser-compatible headers used by the supported community client for
// this integration. Shared Supabase quota functions enforce its application-wide limits across Vercel
// instances; refusals trigger shared exponential backoff. See EA_DATA.md.

const BASE_URL = "https://proclubs.ea.com/api/fc/";
const TIMEOUT_MS = 8_000;
const MAX_BODY_BYTES = 2_000_000;
const QUOTA_RPC_TIMEOUT_MS = 3_000;
const MAX_CONCURRENT = 10;
const MAX_QUEUED = 10;
const REFUSED_BASE_COOLDOWN_MS = 60_000;
const MAX_REFUSED_COOLDOWN_MS = 24 * 60 * 60_000;
const ERROR_COOLDOWN_MS = 30_000; // after a timeout or a 5xx, for that same request
const NOT_FOUND_COOLDOWN_MS = 10 * 60_000; // EA said the club ID doesn't exist
const STALE_FOR_MS = 6 * 60 * 60_000; // how long a past success can stand in when EA fails
const MAX_ENTRIES = 200;
const EA_HEADERS = {
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-CH-UA": '"Google Chrome";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
  "Sec-Fetch-Site": "same-origin",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
};

export type EaFailure =
  | "ea_refused" // EA answered 403/429: back off
  | "ea_busy" // the shared quota or local queue is full
  | "ea_quota_unavailable" // shared quota could not be checked; fail closed
  | "ea_timeout"
  | "ea_not_found" // EA named the club ID invalid (it answers 500 CLUBS_ERR_INVALID_CLUB_ID)
  | "ea_unreachable" // network error, or a 5xx/other status
  | "ea_bad_response"; // not JSON, or too large

export type EaResult =
  | { ok: true; data: unknown; fetchedAt: number; stale: boolean }
  | { ok: false; error: EaFailure; retryAfterSeconds: number };

type Entry = { data: unknown; fetchedAt: number; freshUntil: number };

const cache = new Map<string, Entry>();
const failures = new Map<string, { until: number; code: EaFailure }>(); // per-request cooldown after a failure
const inFlight = new Map<string, Promise<EaResult>>();
let refusedUntil = 0;
let refusalFailures = 0;
let active = 0;
const queue: Array<() => void> = [];

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

class EaError extends Error {
  constructor(readonly code: EaFailure, readonly retryAfterSeconds = 0) {
    super(code);
  }
}

// GET `endpoint` with `params` (platform is added), cached for `ttlMs`. Never throws.
export function eaGet(endpoint: string, params: Record<string, string>, ttlMs: number): Promise<EaResult> {
  const query = new URLSearchParams({ platform: EA_PLATFORM, ...params });
  query.sort();
  const url = `${BASE_URL}${endpoint}?${query}`;
  const now = Date.now();
  const entry = cache.get(url);

  if (entry && entry.freshUntil > now) return Promise.resolve(hit(entry, false));
  // Within a cooldown, answer from what we have instead of asking EA again.
  if (refusedUntil > now) return Promise.resolve(stale(url, now) ?? fail("ea_refused", refusedUntil - now));
  const failure = failures.get(url);
  if (failure && failure.until > now) {
    return Promise.resolve((failure.code === "ea_not_found" ? null : stale(url, now)) ?? fail(failure.code, failure.until - now));
  }

  let pending = inFlight.get(url);
  if (!pending) {
    pending = refresh(url, ttlMs).finally(() => inFlight.delete(url));
    inFlight.set(url, pending);
  }
  return pending;
}

async function refresh(url: string, ttlMs: number): Promise<EaResult> {
  try {
    const data = await throttled((client) => request(url, client));
    const fetchedAt = Date.now();
    cache.delete(url); // re-insert so Map order tracks recency
    cache.set(url, { data, fetchedAt, freshUntil: fetchedAt + ttlMs });
    failures.delete(url);
    trim(cache);
    return { ok: true, data, fetchedAt, stale: false };
  } catch (error) {
    const failure = error instanceof EaError ? error : new EaError("ea_unreachable");
    const now = Date.now();
    if (failure.code === "ea_refused") {
      refusedUntil = Math.max(refusedUntil, now + failure.retryAfterSeconds * 1000);
    } else if (failure.code !== "ea_busy") {
      const cooldown = failure.code === "ea_not_found" ? NOT_FOUND_COOLDOWN_MS : ERROR_COOLDOWN_MS;
      failures.delete(url);
      failures.set(url, { until: now + cooldown, code: failure.code });
      trim(failures);
    }
    if (failure.code === "ea_not_found") return fail(failure.code, NOT_FOUND_COOLDOWN_MS);
    const retryMs = failure.code === "ea_refused" ? refusedUntil - now
      : failure.code === "ea_busy" ? Math.max(1_000, failure.retryAfterSeconds * 1000) : ERROR_COOLDOWN_MS;
    return stale(url, now) ?? fail(failure.code, retryMs);
  }
}

function throttled<T>(task: (client: SupabaseClient) => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT && queue.length >= MAX_QUEUED) {
    return Promise.reject(new EaError("ea_busy", 1));
  }

  return new Promise((resolve, reject) => {
    const run = () => {
      active++;
      void withGlobalSlot(task).then(resolve, reject).finally(() => {
        active--;
        queue.shift()?.();
      });
    };

    if (active < MAX_CONCURRENT) run();
    else queue.push(run);
  });
}

async function withGlobalSlot<T>(task: (client: SupabaseClient) => Promise<T>): Promise<T> {
  let client: SupabaseClient;
  try {
    client = await createClient();
  } catch (error) {
    console.error("EA quota client unavailable", error);
    throw new EaError("ea_quota_unavailable");
  }

  const requestId = crypto.randomUUID();
  let quotaResponse;
  try {
    quotaResponse = await client.rpc("acquire_ea_api_request", { p_request_id: requestId })
      .abortSignal(AbortSignal.timeout(QUOTA_RPC_TIMEOUT_MS));
  } catch (error) {
    console.error("EA quota acquisition failed", error);
    throw new EaError("ea_quota_unavailable");
  }
  if (quotaResponse.error) {
    console.error("EA quota acquisition failed", quotaResponse.error.message);
    throw new EaError("ea_quota_unavailable");
  }

  const quota = asObject(Array.isArray(quotaResponse.data) ? quotaResponse.data[0] : quotaResponse.data);
  if (!quota || typeof quota.acquired !== "boolean" ||
      typeof quota.retry_after_seconds !== "number" || !Number.isInteger(quota.retry_after_seconds)) {
    console.error("EA quota acquisition returned an unexpected response");
    throw new EaError("ea_quota_unavailable");
  }
  if (!quota.acquired) throw new EaError("ea_busy", quota.retry_after_seconds);

  try {
    return await task(client);
  } finally {
    try {
      const { error } = await client.rpc("release_ea_api_request", { p_request_id: requestId })
        .abortSignal(AbortSignal.timeout(QUOTA_RPC_TIMEOUT_MS));
      if (error) console.error("EA quota release failed", error.message);
    } catch (error) {
      console.error("EA quota release failed", error);
    }
  }
}

async function request(url: string, client: SupabaseClient): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: EA_HEADERS,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new EaError(timedOut ? "ea_timeout" : "ea_unreachable");
  }

  if (response.status === 403 || response.status === 429) {
    const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
    void response.body?.cancel();
    throw new EaError("ea_refused", await recordRefusal(client, retryAfter));
  }
  if (!response.ok) {
    // An unknown club ID gets a 500 whose short text body names the error (clubs/info does this; other
    // endpoints send a generic HTML error page, which stays ea_unreachable).
    const body = response.status === 500 && Number(response.headers.get("content-length") ?? 0) < 4_096
      ? await response.text().catch(() => "") : (void response.body?.cancel(), "");
    throw new EaError(body.includes("CLUBS_ERR_INVALID_CLUB_ID") ? "ea_not_found" : "ea_unreachable");
  }
  if (Number(response.headers.get("content-length")) > MAX_BODY_BYTES) {
    void response.body?.cancel();
    throw new EaError("ea_bad_response");
  }

  let body: string;
  try {
    body = await response.text();
  } catch {
    throw new EaError("ea_timeout"); // the timeout also covers reading the body
  }
  if (body.length > MAX_BODY_BYTES) throw new EaError("ea_bad_response");
  try {
    // EA sometimes sends JSON null instead of [].
    const data: unknown = JSON.parse(body) ?? [];
    await clearRefusal(client);
    return data;
  } catch {
    throw new EaError("ea_bad_response"); // often an HTML block or maintenance page
  }
}

function parseRetryAfter(value: string | null) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(Math.ceil(seconds), 2_147_483_647);
  const date = Date.parse(value);
  return Number.isFinite(date) && date > Date.now()
    ? Math.min(Math.ceil((date - Date.now()) / 1000), 2_147_483_647)
    : 0;
}

async function recordRefusal(client: SupabaseClient, retryAfterSeconds: number) {
  const fallbackSeconds = Math.ceil(Math.min(
    MAX_REFUSED_COOLDOWN_MS,
    REFUSED_BASE_COOLDOWN_MS * 2 ** Math.min(refusalFailures, 11),
  ) / 1000);
  refusalFailures = Math.min(refusalFailures + 1, 12);
  let retrySeconds = Math.max(fallbackSeconds, retryAfterSeconds);

  try {
    const { data, error } = await client.rpc("record_ea_api_refusal", {
      p_retry_after_seconds: retryAfterSeconds,
    }).abortSignal(AbortSignal.timeout(QUOTA_RPC_TIMEOUT_MS));
    if (error) {
      console.error("EA refusal backoff update failed", error.message);
    } else if (typeof data === "number" && Number.isInteger(data) && data > 0) {
      retrySeconds = Math.max(retrySeconds, data);
    } else {
      console.error("EA refusal backoff returned an unexpected response");
    }
  } catch (error) {
    console.error("EA refusal backoff update failed", error);
  }

  refusedUntil = Math.max(refusedUntil, Date.now() + retrySeconds * 1000);
  return retrySeconds;
}

async function clearRefusal(client: SupabaseClient) {
  try {
    const { data, error } = await client.rpc("clear_ea_api_refusal")
      .abortSignal(AbortSignal.timeout(QUOTA_RPC_TIMEOUT_MS));
    if (error) {
      console.error("EA refusal backoff reset failed", error.message);
    } else if (data === true) {
      refusedUntil = 0;
      refusalFailures = 0;
    } else if (data !== false) {
      console.error("EA refusal backoff reset returned an unexpected response");
    }
  } catch (error) {
    console.error("EA refusal backoff reset failed", error);
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

// Drops the oldest entries (Map order is insertion order) beyond MAX_ENTRIES.
function trim(map: Map<string, unknown>) {
  for (const key of map.keys()) {
    if (map.size <= MAX_ENTRIES) break;
    map.delete(key);
  }
}

function hit(entry: Entry, isStale: boolean): EaResult {
  return { ok: true, data: entry.data, fetchedAt: entry.fetchedAt, stale: isStale };
}

function stale(url: string, now: number): EaResult | null {
  const entry = cache.get(url);
  return entry && now - entry.fetchedAt < STALE_FOR_MS ? hit(entry, true) : null;
}

function fail(error: EaFailure, retryMs: number): EaResult {
  return { ok: false, error, retryAfterSeconds: Math.max(1, Math.ceil(retryMs / 1000)) };
}
