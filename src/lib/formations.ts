// Opponent formation, written the way the game shows it. The list is only a suggestion on the match form: any
// formation in the same format can be typed (the database checks the format, see 20261211000600).

export const FORMATIONS = [
  "3-1-4-2", "3-4-1-2", "3-4-2-1", "3-4-3", "3-5-2",
  "4-1-2-1-2", "4-1-2-1-2 (2)", "4-1-3-2", "4-1-4-1", "4-2-1-3", "4-2-2-2", "4-2-3-1", "4-2-3-1 (2)", "4-2-4",
  "4-3-1-2", "4-3-2-1", "4-3-3", "4-3-3 (2)", "4-3-3 (3)", "4-3-3 (4)", "4-3-3 (5)",
  "4-4-1-1", "4-4-1-1 (2)", "4-4-2", "4-4-2 (2)", "4-5-1", "4-5-1 (2)",
  "5-2-1-2", "5-2-3", "5-3-2", "5-4-1",
] as const;

export const FORMATION_RE = /^[1-5](-[1-5]){2,4}( \([1-9]\))?$/;

// " 4 - 3 - 3 ( 2 ) " -> "4-3-3 (2)"; "" -> null; anything else -> "invalid".
export function normalizeFormation(value: string): string | null | "invalid" {
  const v = value
    .trim()
    .replace(/\s*-\s*/g, "-")
    .replace(/\s*\(\s*(\d)\s*\)$/, " ($1)");
  if (!v) return null;
  return FORMATION_RE.test(v) ? v : "invalid";
}

// How often each formation was used, among the matches where it was recorded (most used first).
export function formationShares(formations: (string | null)[]) {
  const known = formations.filter((f): f is string => !!f);
  const counts = new Map<string, number>();
  for (const f of known) counts.set(f, (counts.get(f) ?? 0) + 1);
  return {
    known: known.length,
    shares: [...counts]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([formation, n]) => ({ formation, n, pct: Math.round((n / known.length) * 100) })),
  };
}
