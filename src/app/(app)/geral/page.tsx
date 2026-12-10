import { Suspense } from "react";
import Link from "next/link";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { GoalHeatmaps } from "@/components/Scouting";
import { EA_MATCH_TYPE_LABELS } from "@/lib/ea";
import { formatDate, formatScore, RESULT_LABEL } from "@/lib/format";
import type { GoalEvent } from "@/lib/goal";
import {
  biggest,
  blanks,
  byKeeper,
  byMatchType,
  byTag,
  cleanSheets,
  currentStreak,
  longestUnbeaten,
  perGame,
  pointsPct,
  recordOf,
  shootouts,
  type Breakdown,
  type OverviewMatch,
} from "@/lib/overview";

// Overview (opened from the Armelin button): our record against everyone, how we do by match type, keeper and
// opponent tag, the latest results, and where goals go across all opponents. Maths in src/lib/overview.ts.

type TeamRecord = {
  id: string;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  goals_for: number;
  goals_against: number;
  last_played_at: string | null;
};
type Overview = { teams: TeamRecord[]; matches: OverviewMatch[]; events: GoalEvent[]; withoutEa: number };

const MIN_GAMES_FOR_RANKING = 2;
const RECENT = 10;
const STREAK_LABEL = { W: "vitória(s)", D: "empate(s)", L: "derrota(s)" } as const;
const OVERVIEW_TITLE = "Armelin FC — Visão geral";

export default function OverviewPage() {
  return (
    <Suspense fallback={<LoadingWindow title={OVERVIEW_TITLE} />}>
      <OverviewView />
    </Suspense>
  );
}

async function OverviewView() {
  const { teams, matches, events, withoutEa } = await loadOverview();
  const played = teams.filter((t) => t.games > 0);
  const all = recordOf(matches);
  const points = pointsPct(all);
  const recent = matches.slice(0, RECENT);
  const form = [...recent].reverse(); // oldest first, newest on the right
  const streak = currentStreak(matches);
  const bestWin = biggest(matches, "win");
  const worstLoss = biggest(matches, "loss");
  const pens = shootouts(matches);
  const types = byMatchType(matches);
  const keepers = byKeeper(matches);
  const tags = byTag(matches);

  const mostPlayed = [...played].sort((a, b) => b.games - a.games || byLastPlayed(a, b)).slice(0, 10);
  const ranked = played.filter((t) => t.games >= MIN_GAMES_FOR_RANKING);
  const hardest = [...ranked].sort((a, b) => score(a) - score(b) || b.games - a.games).filter((t) => score(t) < 0).slice(0, 5);
  const easiest = [...ranked].sort((a, b) => score(b) - score(a) || b.games - a.games).filter((t) => score(t) > 0).slice(0, 5);

  return (
    <>
      <Window
        title={OVERVIEW_TITLE}
        status={[`${played.length} adversário(s)`, `${all.games} partida(s) com placar`]}
      >
        <div className="stack">
          {all.games === 0 ? (
            <p>
              Nenhuma partida com placar ainda. <Link href="/importar">Importar do EA</Link> ou{" "}
              <Link href="/partidas/nova">registrar uma partida</Link>.
            </p>
          ) : (
            <>
              <div className="record">
                <Stat label="Jogos" value={all.games} />
                <Stat label="Vitórias" value={all.wins} />
                <Stat label="Empates" value={all.draws} />
                <Stat label="Derrotas" value={all.losses} />
                <Stat label="Aproveitamento" value={points == null ? "—" : `${points}%`} hint="Pontos ganhos (3 por vitória, 1 por empate) sobre o total possível" />
                <Stat label="Gols marcados" value={all.gf} />
                <Stat label="Gols sofridos" value={all.ga} />
                <Stat label="Saldo" value={signed(all.gf - all.ga)} />
              </div>
              <div className="record">
                <Stat label="Marcados por jogo" value={perGame(all.gf, all.games)} />
                <Stat label="Sofridos por jogo" value={perGame(all.ga, all.games)} />
                <Stat label="Sem sofrer gol" value={cleanSheets(matches)} hint="Partidas em que não levamos gol" />
                <Stat label="Passamos em branco" value={blanks(matches)} hint="Partidas em que não marcamos" />
                {streak && (
                  <Stat
                    label="Sequência atual"
                    value={`${streak.length} ${STREAK_LABEL[streak.result]}`}
                    hint="Mesmo resultado seguido, contando da partida mais recente"
                  />
                )}
                <Stat label="Maior invencibilidade" value={`${longestUnbeaten(matches)} jogo(s)`} hint="Mais jogos seguidos sem perder" />
                {pens.games > 0 && <Stat label="Disputas de pênaltis" value={`${pens.wins} de ${pens.games}`} hint="Disputas vencidas" />}
              </div>
              {form.length > 0 && (
                <div className="field-row form-row">
                  <span>Últimos {form.length}:</span>
                  {form.map((m) => (
                    <Link
                      key={m.id}
                      href={`/partidas/${m.id}`}
                      className={`form-chip form-${m.result}`}
                      title={`${formatDate(m.played_at)} · Armelin ${formatScore(m.goals_for, m.goals_against)} ${m.teams?.name ?? "?"}`}
                    >
                      {RESULT_LABEL[m.result]}
                    </Link>
                  ))}
                  <span className="muted">(mais recente à direita)</span>
                </div>
              )}
              {(bestWin || worstLoss) && (
                <p>
                  {bestWin && <MatchLine label="Maior vitória" match={bestWin} />}
                  {bestWin && worstLoss && " · "}
                  {worstLoss && <MatchLine label="Pior derrota" match={worstLoss} />}
                </p>
              )}
            </>
          )}
          {withoutEa > 0 && (
            <p>
              <Link href="/partidas/nova">{withoutEa} partida(s) sem dados do EA</Link>
              <span className="muted"> — importe do EA para juntar.</span>
            </p>
          )}
        </div>
      </Window>

      {recent.length > 0 && (
        <Window title="Últimas partidas" status={[`As ${recent.length} mais recentes com placar`]}>
          <div className="sunken-panel">
            <table className="interactive">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Adversário</th>
                  <th>Placar</th>
                  <th></th>
                  <th>Origem</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <Link href={`/partidas/${m.id}`}>{formatDate(m.played_at)}</Link>
                    </td>
                    <td>{m.teams ? <Link href={`/times/${m.teams.id}`}>{m.teams.name}</Link> : "?"}</td>
                    <td>
                      {formatScore(m.goals_for, m.goals_against)}
                      {m.penalties_for != null && ` (pên. ${m.penalties_for} x ${m.penalties_against})`}
                    </td>
                    <td>
                      <span className={`form-chip form-${m.result}`}>{RESULT_LABEL[m.result]}</span>
                    </td>
                    <td>{m.ea_match_type ? `EA ${EA_MATCH_TYPE_LABELS[m.ea_match_type] ?? ""}` : "Manual"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Window>
      )}

      {all.games > 0 && (
        <div className="overview-pair">
          <Window title="Por tipo de partida">
            <BreakdownTable rows={types} first="Tipo" empty="Nenhuma partida." />
          </Window>
          <Window title="Contra goleiro humano x IA" status={["Só partidas em que marcaram o goleiro deles"]}>
            <BreakdownTable rows={keepers} first="Goleiro" empty="Ninguém marcou o tipo de goleiro ainda." />
          </Window>
        </div>
      )}

      {all.games > 0 && (
        <Window title="Como nos saímos contra cada estilo" status={["Nosso resultado nas partidas em que a tag foi marcada"]}>
          <BreakdownTable rows={tags} first="Tag do adversário" empty="Nenhuma tag marcada ainda." />
        </Window>
      )}

      <Window title="Onde a bola entrou — todos os adversários" status={[`${events.length} marcação(ões) no total`]}>
        <GoalHeatmaps events={events} />
      </Window>

      <Window title="Adversários mais enfrentados">
        <TeamTable teams={mostPlayed} empty="Nenhum adversário ainda." />
      </Window>

      <div className="overview-pair">
        <Window title="Pedras no sapato" status={[`Pior saldo de resultados, mín. ${MIN_GAMES_FOR_RANKING} jogos`]}>
          <TeamTable teams={hardest} empty="Nenhum adversário com mais derrotas que vitórias." compact />
        </Window>
        <Window title="Fregueses" status={[`Melhor saldo de resultados, mín. ${MIN_GAMES_FOR_RANKING} jogos`]}>
          <TeamTable teams={easiest} empty="Nenhum adversário com mais vitórias que derrotas." compact />
        </Window>
      </div>
    </>
  );
}

// Wins minus losses: simple and easy to explain ("pior saldo de resultados").
const score = (t: TeamRecord) => t.wins - t.losses;
const byLastPlayed = (a: TeamRecord, b: TeamRecord) => (b.last_played_at ?? "").localeCompare(a.last_played_at ?? "");

const signed = (n: number) => (n > 0 ? `+${n}` : n);

function MatchLine({ label, match }: { label: string; match: OverviewMatch }) {
  return (
    <>
      {label}:{" "}
      <Link href={`/partidas/${match.id}`}>
        {formatScore(match.goals_for, match.goals_against)} {match.teams ? `contra ${match.teams.name}` : ""}
      </Link>{" "}
      <span className="muted">({formatDate(match.played_at)})</span>
    </>
  );
}

function BreakdownTable({ rows, first, empty }: { rows: Breakdown[]; first: string; empty: string }) {
  if (rows.length === 0) return <p className="muted">{empty}</p>;
  return (
    <div className="sunken-panel">
      <table className="interactive">
        <thead>
          <tr>
            <th>{first}</th>
            <th title="Jogos">J</th>
            <th title="Vitórias">V</th>
            <th title="Empates">E</th>
            <th title="Derrotas">D</th>
            <th title="Gols pró : gols contra">Gols</th>
            <th title="Pontos ganhos sobre o total possível">Aprov.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, record: r }) => (
            <tr key={key}>
              <td>{label}</td>
              <td>{r.games}</td>
              <td>{r.wins}</td>
              <td>{r.draws}</td>
              <td>{r.losses}</td>
              <td>
                {r.gf}:{r.ga}
              </td>
              <td>{pointsPct(r)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

function TeamTable({ teams, empty, compact = false }: { teams: TeamRecord[]; empty: string; compact?: boolean }) {
  if (teams.length === 0) return <p className="muted">{empty}</p>;
  return (
    <div className="sunken-panel">
      <table className="interactive">
        <thead>
          <tr>
            <th>Time</th>
            <th title="Jogos">J</th>
            <th title="Vitórias">V</th>
            <th title="Empates">E</th>
            <th title="Derrotas">D</th>
            <th title="Gols pró : gols contra">Gols</th>
            {!compact && <th>Último jogo</th>}
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => (
            <tr key={t.id}>
              <td>
                <Link href={`/times/${t.id}`}>{t.name}</Link>
              </td>
              <td>{t.games}</td>
              <td>{t.wins}</td>
              <td>{t.draws}</td>
              <td>{t.losses}</td>
              <td>
                {t.goals_for}:{t.goals_against}
              </td>
              {!compact && <td>{formatDate(t.last_played_at)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function loadOverview(): Promise<Overview> {
  const none: Overview = { teams: [], matches: [], events: [], withoutEa: 0 };
  if (!getSupabaseEnv()) return process.env.NODE_ENV === "development" ? demoData() : none;

  const supabase = await createClient();
  const [teams, matches, events, withoutEa] = await Promise.all([
    supabase
      .from("team_records")
      .select("id, name, games, wins, draws, losses, goals_for, goals_against, last_played_at")
      .limit(5000),
    supabase
      .from("matches")
      .select(
        "id, played_at, goals_for, goals_against, penalties_for, penalties_against, result, gk_type, tags, ea_match_type, teams(id, name)",
      )
      .not("result", "is", null)
      .order("played_at", { ascending: false })
      .limit(5000),
    supabase.from("goal_events").select("id, kind, side, x, y, outcome, gk_x, gk_y").limit(20000),
    supabase.from("matches").select("id", { count: "exact", head: true }).is("ea_match_id", null),
  ]);
  for (const r of [teams, matches, events, withoutEa]) if (r.error) throw new Error(r.error.message);

  return {
    teams: (teams.data ?? []) as TeamRecord[],
    matches: (matches.data ?? []) as unknown as OverviewMatch[],
    events: (events.data ?? []) as GoalEvent[],
    withoutEa: withoutEa.count ?? 0,
  };
}

// Dev-only sample so the page can be worked on without Supabase (see README, "Quick start").
function demoData(): Overview {
  const team = (i: number, name: string, w: number, d: number, l: number, gf: number, ga: number, last: string): TeamRecord => ({
    id: `t${i}`, name, games: w + d + l, wins: w, draws: d, losses: l, goals_for: gf, goals_against: ga, last_played_at: last,
  });
  const teams = [
    team(1, "Time Exemplo", 3, 1, 1, 11, 6, "2026-12-09T23:10:00Z"),
    team(2, "Os Galácticos", 0, 1, 3, 4, 12, "2026-12-08T22:00:00Z"),
    team(3, "Várzea United", 4, 0, 0, 14, 3, "2026-12-07T21:30:00Z"),
    team(4, "Sem Freio FC", 1, 0, 2, 5, 7, "2026-12-05T22:15:00Z"),
    team(5, "Real Madruga", 1, 0, 0, 2, 1, "2026-12-01T23:00:00Z"),
  ];
  const results: [string, number, number, string | null, string[], string | null][] = [
    ["Time Exemplo", 3, 1, "human", ["attack.lobbed_through_ball", "gk_weak.chip"], "1"],
    ["Os Galácticos", 1, 3, "human", ["attack.vovozinha"], "1"],
    ["Várzea United", 4, 0, "ai", ["gk_weak.chip"], "1"],
    ["Sem Freio FC", 2, 2, "human", ["behaviour.dirty"], "3"],
    ["Time Exemplo", 2, 1, null, ["attack.aerial"], null],
    ["Os Galácticos", 0, 2, "human", ["attack.vovozinha", "attack.running_goal"], "1"],
    ["Várzea United", 3, 1, "ai", [], "3"],
    ["Real Madruga", 2, 1, "human", ["set_pieces.gbr_free_kick"], "1"],
  ];
  const matches: OverviewMatch[] = results.map(([name, gf, ga, gk, tags, type], i) => ({
    id: `m${i}`, played_at: `2026-12-${String(9 - i).padStart(2, "0")}T22:00:00Z`, goals_for: gf, goals_against: ga,
    penalties_for: i === 3 ? 4 : null, penalties_against: i === 3 ? 3 : null,
    result: gf > ga ? "W" : gf < ga ? "L" : "D", gk_type: gk, tags, ea_match_type: type,
    teams: { id: teams.find((t) => t.name === name)!.id, name },
  }));
  const ev = (i: number, kind: "goal" | "penalty", side: "for" | "against", x: number, y: number, outcome: GoalEvent["outcome"] = null): GoalEvent => ({
    id: `e${i}`, kind, side, x, y, outcome, gk_x: null, gk_y: null,
  });
  const events = [
    ev(1, "goal", "for", 0.1, 0.15), ev(2, "goal", "for", 0.12, 0.2), ev(3, "goal", "for", 0.85, 0.8),
    ev(4, "goal", "against", 0.5, 0.6), ev(5, "penalty", "for", 0.9, 0.2, "goal"), ev(6, "penalty", "against", 0.2, 0.3, "saved"),
  ];
  return { teams, matches, events, withoutEa: 2 };
}
