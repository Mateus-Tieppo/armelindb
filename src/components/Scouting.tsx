import Link from "next/link";
import type { ReactNode } from "react";
import { GoalHeatmap, HeatmapLegend } from "./GoalHeatmap";
import { formatDate, formatScore, RESULT_LABEL } from "@/lib/format";
import { GK_SIDE_LABELS, gkSide, type GkSide, type GoalEvent } from "@/lib/goal";
import { GK_TYPES, tagLabel } from "@/lib/tags";

// What we know about an opponent, built from all matches against them. Shown on the team page and at the top of
// the match page (there without the current match), so it can be read mid-match.

export type ScoutMatch = {
  id: string;
  played_at: string;
  goals_for: number | null;
  goals_against: number | null;
  penalties_for: number | null;
  penalties_against: number | null;
  result: string | null;
  gk_type: string | null;
  tags: string[];
};

export function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

// Record, shootouts, GK type, tag counts, and (optionally) the last results.
export function TeamSummary({ matches, showForm = false }: { matches: ScoutMatch[]; showForm?: boolean }) {
  const scored = matches.filter((m) => m.result);
  const count = (r: string) => scored.filter((m) => m.result === r).length;
  const sum = (f: (m: ScoutMatch) => number | null) => scored.reduce((s, m) => s + (f(m) ?? 0), 0);
  const shootouts = matches.filter((m) => m.penalties_for != null);
  const shootoutWins = shootouts.filter((m) => m.penalties_for! > m.penalties_against!).length;

  const tagCounts = new Map<string, number>();
  for (const m of matches) for (const t of m.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const gkCounts = GK_TYPES.map((g) => ({ label: g.label, n: matches.filter((m) => m.gk_type === g.key).length })).filter((g) => g.n);
  const form = scored.slice(0, 5).reverse(); // matches come newest first

  return (
    <div className="stack">
      <div className="record">
        <Stat label="Jogos" value={scored.length} />
        <Stat label="Vitórias" value={count("W")} />
        <Stat label="Empates" value={count("D")} />
        <Stat label="Derrotas" value={count("L")} />
        <Stat label="Gols" value={`${sum((m) => m.goals_for)} : ${sum((m) => m.goals_against)}`} />
        {shootouts.length > 0 && <Stat label="Pênaltis (disputas)" value={`${shootoutWins} de ${shootouts.length}`} />}
      </div>
      {showForm && form.length > 0 && (
        <div className="field-row form-row">
          <span>Últimos jogos:</span>
          {form.map((m) => (
            <Link
              key={m.id}
              href={`/partidas/${m.id}`}
              className={`form-chip form-${m.result}`}
              title={`${formatDate(m.played_at)} · Armelin ${formatScore(m.goals_for, m.goals_against)}`}
            >
              {RESULT_LABEL[m.result!]}
            </Link>
          ))}
          <span className="muted">(mais recente à direita)</span>
        </div>
      )}
      {gkCounts.length > 0 && <p>Goleiro deles: {gkCounts.map((g) => `${g.label} em ${g.n}`).join(", ")} partida(s).</p>}
      {tagCounts.size > 0 && (
        <div className="tag-counts">
          {[...tagCounts]
            .sort((a, b) => b[1] - a[1])
            .map(([t, n]) => (
              <span key={t} className="tag-chip">
                {tagLabel(t)} <b>{n}</b>/{matches.length}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}

// The four goal heatmaps: our goals, their goals, our penalties, their penalties.
// `compact`: four in a row (match page), to leave room for the form below.
export function GoalHeatmaps({ events, compact = false }: { events: GoalEvent[]; compact?: boolean }) {
  const pick = (kind: string, side: string) => events.filter((e) => e.kind === kind && e.side === side);
  const ourPens = pick("penalty", "for");
  const theirPens = pick("penalty", "against");
  return (
    <div className="stack">
      <HeatmapLegend />
      <div className={compact ? "heatmap-grid heatmap-grid-4" : "heatmap-grid"}>
        <Heat title="Nossos gols" hint="pontos fracos do goleiro deles" events={pick("goal", "for")} />
        <Heat title="Gols deles" hint="onde eles finalizam" events={pick("goal", "against")} />
        <Heat title="Nossos pênaltis" hint="contra o goleiro deles" events={ourPens} penalty>
          <PenaltySummary events={ourPens} />
          <KeeperSummary events={ourPens} who="Goleiro deles" />
        </Heat>
        <Heat title="Pênaltis deles" hint="onde os batedores chutam" events={theirPens} penalty>
          <PenaltySummary events={theirPens} />
          <KeeperSummary events={theirPens} who="Nosso goleiro" />
        </Heat>
      </div>
    </div>
  );
}

function Heat({
  title,
  hint,
  events,
  penalty = false,
  children,
}: {
  title: string;
  hint: string;
  events: GoalEvent[];
  penalty?: boolean;
  children?: ReactNode;
}) {
  return (
    <figure className="heatmap">
      <figcaption>
        <b>{title}</b> <span className="muted">({hint}) · {events.length}</span>
      </figcaption>
      {events.length === 0 ? (
        <p className="muted heatmap-empty">Nada marcado ainda.</p>
      ) : (
        <GoalHeatmap events={events} penalty={penalty} label={`${title}: ${events.length}`} />
      )}
      {events.length > 0 && children}
    </figure>
  );
}

function PenaltySummary({ events }: { events: GoalEvent[] }) {
  const c = (o: string) => events.filter((e) => e.outcome === o).length;
  return (
    <p className="muted">
      Gol {c("goal")} · defendido {c("saved")} · pra fora {c("missed")}
    </p>
  );
}

// Which side the keeper went, and how often that was the side of the shot.
function KeeperSummary({ events, who }: { events: GoalEvent[]; who: string }) {
  const known = events.filter((e) => e.gk_x != null);
  if (known.length === 0) return null;
  const sides: GkSide[] = ["left", "center", "right"];
  const c = (s: GkSide) => known.filter((e) => gkSide(e.gk_x!) === s).length;
  const right = known.filter((e) => gkSide(e.gk_x!) === gkSide(e.x)).length;
  return (
    <p className="muted">
      {who} foi: {sides.map((s) => `${GK_SIDE_LABELS[s]} ${c(s)}`).join(" · ")} — acertou o lado em {right} de {known.length}
    </p>
  );
}
