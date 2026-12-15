// EA endpoint configuration for the Next.js backend and GitHub Actions importer.

// Crossplay pool (PS5 / Xbox Series / PC) in FC 27.
export const EA_PLATFORM = "common-gen5";

// EA approved these browser-compatible headers for this integration.
export const EA_REQUEST_HEADERS = {
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-CH-UA": '"Google Chrome";v="141", "Not?A_Brand";v="8", "Chromium";v="141"',
  "Sec-Fetch-Site": "same-origin",
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
};

export const EA_MATCH_TYPES = [
  { type: "leagueMatch", label: "Liga" },
  { type: "playoffMatch", label: "Playoffs" },
  { type: "friendlyMatch", label: "Amistosos" },
] as const;

export function getEaClubId(): string | null {
  const id = process.env.NEXT_PUBLIC_EA_CLUB_ID?.trim();
  return id && /^\d+$/.test(id) ? id : null;
}

export function eaMatchesUrl(clubId: string, matchType: string) {
  const q = new URLSearchParams({ platform: EA_PLATFORM, clubIds: clubId, matchType });
  return `https://proclubs.ea.com/api/fc/clubs/matches?${q}`;
}

// EA clubs.matchType codes seen in the data.
export const EA_MATCH_TYPE_LABELS: Record<string, string> = { "1": "Liga", "3": "Playoffs" };
