import { EA_MATCH_TYPES, EA_REQUEST_HEADERS, eaMatchesUrl, getEaClubId } from "../src/lib/ea.ts";

const RPC_TIMEOUT_MS = 3_000;
const EA_TIMEOUT_MS = 10_000;

async function fetchJson(url, options = {}, timeoutMs = EA_TIMEOUT_MS) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const error = new Error("HTTP " + response.status);
    error.status = response.status;
    error.retryAfterSeconds = parseRetryAfter(response.headers.get("retry-after"));
    throw error;
  }
  return response.json();
}

function parseRetryAfter(value) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(Math.ceil(seconds), 2_147_483_647);
  const date = Date.parse(value);
  return Number.isFinite(date) && date > Date.now()
    ? Math.min(Math.ceil((date - Date.now()) / 1000), 2_147_483_647)
    : 0;
}

async function run() {
  const clubId = getEaClubId();
  const {
    SUPABASE_URL: supabaseUrl,
    SUPABASE_PUBLISHABLE_KEY: apiKey,
    EA_IMPORT_EMAIL: email,
    EA_IMPORT_PASSWORD: password,
  } = process.env;
  if (!clubId || !supabaseUrl || !apiKey || !email || !password) {
    throw new Error("Configure the club ID, Supabase URL and publishable key, and the importer account.");
  }

  const baseUrl = new URL(supabaseUrl);
  if (baseUrl.protocol !== "https:") throw new Error("Supabase URL must use HTTPS.");

  const headers = { apikey: apiKey, "Content-Type": "application/json" };
  const session = await fetchJson(new URL("/auth/v1/token?grant_type=password", baseUrl), {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
  }, 8_000).catch((error) => { throw new Error("Supabase sign-in failed: " + error.message); });
  if (!session.access_token) throw new Error("Supabase sign-in returned no access token.");

  async function rpc(name, args, timeoutMs = RPC_TIMEOUT_MS) {
    return fetchJson(new URL("/rest/v1/rpc/" + name, baseUrl), {
      method: "POST",
      headers: { ...headers, Authorization: "Bearer " + session.access_token },
      body: JSON.stringify(args),
    }, timeoutMs);
  }

  async function fetchMatchType(type) {
    const requestId = crypto.randomUUID();
    const rows = await rpc("acquire_ea_api_request", { p_request_id: requestId });
    const quota = Array.isArray(rows) ? rows[0] : null;
    if (!quota || typeof quota.acquired !== "boolean" ||
        typeof quota.retry_after_seconds !== "number" || !Number.isInteger(quota.retry_after_seconds)) {
      throw new Error("Shared EA quota returned an unexpected response.");
    }
    if (!quota.acquired) {
      const error = new Error(`Shared EA quota is unavailable; retry in ${quota.retry_after_seconds}s.`);
      error.quotaLimited = true;
      throw error;
    }

    try {
      const payload = await fetchJson(eaMatchesUrl(clubId, type), { headers: EA_REQUEST_HEADERS });
      if (!Array.isArray(payload)) throw new Error("Expected an array of matches");
      try {
        await rpc("clear_ea_api_refusal", {});
      } catch (error) {
        console.error("Could not clear shared EA backoff: " + error.message);
      }
      return payload;
    } catch (error) {
      if (error.status === 403 || error.status === 429) {
        try {
          await rpc("record_ea_api_refusal", { p_retry_after_seconds: error.retryAfterSeconds });
        } catch (backoffError) {
          console.error("Could not record shared EA backoff: " + backoffError.message);
        }
        error.eaRefused = true;
      }
      throw error;
    } finally {
      try {
        await rpc("release_ea_api_request", { p_request_id: requestId });
      } catch (error) {
        console.error("Could not release EA request quota slot: " + error.message);
      }
    }
  }

  const matches = [];
  let failures = 0;
  for (const { type } of EA_MATCH_TYPES) {
    try {
      matches.push(...await fetchMatchType(type));
    } catch (error) {
      failures++;
      console.error("EA " + type + ": " + error.message);
      if (error.eaRefused || error.quotaLimited) break;
    }
  }

  if (matches.length > 0) {
    const result = await rpc("import_ea_matches", { p_payload: matches, p_our_club_id: clubId }, 10_000)
      .catch((error) => { throw new Error("Supabase import failed: " + error.message); });
    console.log("Imported: %d, duplicates: %d, invalid: %d.", result.imported, result.duplicate, result.invalid);
  } else if (failures === 0) {
    console.log("EA returned no recent matches.");
  }

  if (failures > 0) process.exitCode = 1;
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
