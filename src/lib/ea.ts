// EA Pro Clubs public JSON endpoints (unofficial). EA blocks server-side requests, so the site never
// calls these: a member opens the link in their browser and pastes the result into /importar.

// Crossplay pool (PS5 / Xbox Series / PC) in FC 27.
export const EA_PLATFORM = "common-gen5";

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

export function eaClubSearchUrl(clubName: string) {
  const q = new URLSearchParams({ platform: EA_PLATFORM, clubName });
  return `https://proclubs.ea.com/api/fc/allTimeLeaderboard/search?${q}`;
}

// EA clubs.matchType codes seen in the data.
export const EA_MATCH_TYPE_LABELS: Record<string, string> = { "1": "Liga", "3": "Playoffs" };
