import { EA_MATCH_TYPES, eaMatchesUrl, getEaClubId } from "../src/lib/ea.ts";

async function fetchJson(url, options) {
  const response = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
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

  const responses = await Promise.allSettled(
    EA_MATCH_TYPES.map(async ({ type }) => {
      const payload = await fetchJson(eaMatchesUrl(clubId, type), {
        headers: { Accept: "application/json" },
      });
      if (!Array.isArray(payload)) throw new Error("Expected an array of matches");
      return payload;
    }),
  );

  const matches = [];
  let failures = 0;
  for (const [index, response] of responses.entries()) {
    if (response.status === "fulfilled") {
      matches.push(...response.value);
    } else {
      failures++;
      console.error("EA " + EA_MATCH_TYPES[index].type + ": " + response.reason.message);
    }
  }

  if (matches.length > 0) {
    const headers = { apikey: apiKey, "Content-Type": "application/json" };
    const baseUrl = new URL(supabaseUrl);
    if (baseUrl.protocol !== "https:") throw new Error("Supabase URL must use HTTPS.");

    const session = await fetchJson(new URL("/auth/v1/token?grant_type=password", baseUrl), {
      method: "POST",
      headers,
      body: JSON.stringify({ email, password }),
    }).catch((error) => { throw new Error("Supabase sign-in failed: " + error.message); });
    if (!session.access_token) throw new Error("Supabase sign-in returned no access token.");

    const result = await fetchJson(new URL("/rest/v1/rpc/import_ea_matches", baseUrl), {
      method: "POST",
      headers: { ...headers, Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ p_payload: matches, p_our_club_id: clubId }),
    }).catch((error) => { throw new Error("Supabase import failed: " + error.message); });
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
