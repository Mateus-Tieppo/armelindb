import { EA_MATCH_TYPE_LABELS } from "@/lib/ea";
import { GK_TYPES, TAGS, tagLabel } from "@/lib/tags";

// Numbers for the overview page (Geral), computed from every match that has a score.
// Pure functions, so the page stays a thin layout and the maths is easy to check.

export type OverviewMatch = {
  id: string;
  played_at: string;
  goals_for: number;
  goals_against: number;
  penalties_for: number | null;
  penalties_against: number | null;
  result: "W" | "D" | "L";
  gk_type: string | null;
  tags: string[];
  ea_match_type: string | null;
  teams: { id: string; name: string } | null;
};

export type Record3 = { games: number; wins: number; draws: number; losses: number; gf: number; ga: number };

export type Breakdown = { key: string; label: string; record: Record3 };

export type Streak = { result: "W" | "D" | "L"; length: number } | null;

const empty = (): Record3 => ({ games: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0 });

export function recordOf(matches: OverviewMatch[]): Record3 {
  const r = empty();
  for (const m of matches) {
    r.games++;
    if (m.result === "W") r.wins++;
    else if (m.result === "D") r.draws++;
    else r.losses++;
    r.gf += m.goals_for;
    r.ga += m.goals_against;
  }
  return r;
}

// Share of points won (3 per win, 1 per draw). null when there are no games.
export const pointsPct = (r: Record3) => (r.games ? Math.round(((3 * r.wins + r.draws) / (3 * r.games)) * 100) : null);

export const perGame = (total: number, games: number) => (games ? (total / games).toFixed(1).replace(".", ",") : "—");

// Same result in a row, counting back from the most recent match. `matches` is newest first.
export function currentStreak(matches: OverviewMatch[]): Streak {
  if (!matches.length) return null;
  const result = matches[0].result;
  let length = 0;
  while (length < matches.length && matches[length].result === result) length++;
  return { result, length };
}

// Longest unbeaten run (wins or draws) over the whole history.
export function longestUnbeaten(matches: OverviewMatch[]) {
  let best = 0;
  let run = 0;
  for (const m of [...matches].reverse()) {
    run = m.result === "L" ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return best;
}

// Biggest margin each way; the most recent one wins a tie.
export function biggest(matches: OverviewMatch[], kind: "win" | "loss") {
  const sign = kind === "win" ? 1 : -1;
  let best: OverviewMatch | null = null;
  for (const m of matches) {
    const margin = sign * (m.goals_for - m.goals_against);
    if (margin <= 0) continue;
    if (!best || margin > sign * (best.goals_for - best.goals_against)) best = m;
  }
  return best;
}

export const cleanSheets = (matches: OverviewMatch[]) => matches.filter((m) => m.goals_against === 0).length;
export const blanks = (matches: OverviewMatch[]) => matches.filter((m) => m.goals_for === 0).length;

export function shootouts(matches: OverviewMatch[]) {
  const all = matches.filter((m) => m.penalties_for != null && m.penalties_against != null);
  return { games: all.length, wins: all.filter((m) => m.penalties_for! > m.penalties_against!).length };
}

// Record by where the match came from: EA league, EA playoffs, or logged by hand.
export function byMatchType(matches: OverviewMatch[]): Breakdown[] {
  const groups = new Map<string, OverviewMatch[]>();
  for (const m of matches) {
    const key = m.ea_match_type ?? "manual";
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups]
    .map(([key, ms]) => ({ key, label: key === "manual" ? "Sem EA (manual)" : (EA_MATCH_TYPE_LABELS[key] ?? `EA tipo ${key}`), record: recordOf(ms) }))
    .sort((a, b) => b.record.games - a.record.games);
}

// Record against a human keeper vs an AI keeper (only matches where someone marked it).
export function byKeeper(matches: OverviewMatch[]): Breakdown[] {
  return GK_TYPES.map((g) => ({
    key: g.key,
    label: `Goleiro ${g.label === "IA" ? "IA" : g.label.toLowerCase()}`,
    record: recordOf(matches.filter((m) => m.gk_type === g.key)),
  })).filter((b) => b.record.games > 0);
}

// For each tag, our record in the matches where it was marked. Current tags first, then any old ones.
export function byTag(matches: OverviewMatch[]): Breakdown[] {
  const ids = new Set(matches.flatMap((m) => m.tags));
  const order = (id: string) => {
    const i = TAGS.findIndex((t) => t.id === id);
    return i === -1 ? TAGS.length : i;
  };
  return [...ids]
    .map((id) => ({ key: id, label: tagLabel(id), record: recordOf(matches.filter((m) => m.tags.includes(id))) }))
    .sort((a, b) => b.record.games - a.record.games || order(a.key) - order(b.key));
}
