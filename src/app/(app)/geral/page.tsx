import { Suspense } from "react";
import Link from "next/link";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatScore, RESULT_LABEL } from "@/lib/format";

// Overview: our record against everyone. Reads only tables and views that existed before the 2026-12-11
// migrations (team_records, matches), so it works whatever migration state the database is in.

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
type RecentMatch = {
  id: string;
  played_at: string;
  goals_for: number | null;
  goals_against: number | null;
  result: string | null;
  teams: { id: string; name: string } | null;
};
type Overview = { teams: TeamRecord[]; recent: RecentMatch[]; withoutEa: number };

const MIN_GAMES_FOR_RANKING = 2;
const OVERVIEW_TITLE = "Armelin FC — Visão geral";

export default function OverviewPage() {
  return (
    <Suspense fallback={<LoadingWindow title={OVERVIEW_TITLE} />}>
      <OverviewView />
    </Suspense>
  );
}

async function OverviewView() {
  const { teams, recent, withoutEa } = await loadOverview();
  const played = teams.filter((t) => t.games > 0);
  const total = (f: (t: TeamRecord) => number) => played.reduce((s, t) => s + f(t), 0);
  const games = total((t) => t.games);
  const wins = total((t) => t.wins);
  const draws = total((t) => t.draws);
  const losses = total((t) => t.losses);
  const gf = total((t) => t.goals_for);
  const ga = total((t) => t.goals_against);
  const points = games ? Math.round(((3 * wins + draws) / (3 * games)) * 100) : null;

  const mostPlayed = [...played].sort((a, b) => b.games - a.games || byLastPlayed(a, b)).slice(0, 10);
  const ranked = played.filter((t) => t.games >= MIN_GAMES_FOR_RANKING);
  const hardest = [...ranked].sort((a, b) => score(a) - score(b) || b.games - a.games).filter((t) => score(t) < 0).slice(0, 5);
  const easiest = [...ranked].sort((a, b) => score(b) - score(a) || b.games - a.games).filter((t) => score(t) > 0).slice(0, 5);
  const form = [...recent].reverse(); // oldest first, newest on the right

  return (
    <>
      <Window
        title={OVERVIEW_TITLE}
        status={[`${played.length} adversário(s)`, `${games} partida(s) com placar`]}
      >
        <div className="stack">
          {games === 0 ? (
            <p>
              Nenhuma partida com placar ainda. <Link href="/importar">Importar do EA</Link> ou{" "}
              <Link href="/partidas/nova">registrar uma partida</Link>.
            </p>
          ) : (
            <>
              <div className="record">
                <Stat label="Jogos" value={games} />
                <Stat label="Vitórias" value={wins} />
                <Stat label="Empates" value={draws} />
                <Stat label="Derrotas" value={losses} />
                <Stat label="Aproveitamento" value={points == null ? "—" : `${points}%`} hint="Pontos ganhos (3 por vitória, 1 por empate) sobre o total possível" />
                <Stat label="Gols marcados" value={gf} />
                <Stat label="Gols sofridos" value={ga} />
                <Stat label="Saldo" value={gf - ga > 0 ? `+${gf - ga}` : gf - ga} />
              </div>
              {form.length > 0 && (
                <div className="field-row form-row">
                  <span>Últimos {form.length}:</span>
                  {form.map((m) =>
                    m.result ? (
                      <Link
                        key={m.id}
                        href={`/partidas/${m.id}`}
                        className={`form-chip form-${m.result}`}
                        title={`${formatDate(m.played_at)} · Armelin ${formatScore(m.goals_for, m.goals_against)} ${m.teams?.name ?? "?"}`}
                      >
                        {RESULT_LABEL[m.result]}
                      </Link>
                    ) : null,
                  )}
                  <span className="muted">(mais recente à direita)</span>
                </div>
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
  if (!getSupabaseEnv()) return process.env.NODE_ENV === "development" ? demoData() : { teams: [], recent: [], withoutEa: 0 };

  const supabase = await createClient();
  const [teams, recent, withoutEa] = await Promise.all([
    supabase
      .from("team_records")
      .select("id, name, games, wins, draws, losses, goals_for, goals_against, last_played_at")
      .limit(5000),
    supabase
      .from("matches")
      .select("id, played_at, goals_for, goals_against, result, teams(id, name)")
      .not("result", "is", null)
      .order("played_at", { ascending: false })
      .limit(10),
    supabase.from("matches").select("id", { count: "exact", head: true }).is("ea_match_id", null),
  ]);
  for (const r of [teams, recent, withoutEa]) if (r.error) throw new Error(r.error.message);

  return {
    teams: (teams.data ?? []) as TeamRecord[],
    recent: (recent.data ?? []) as unknown as RecentMatch[],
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
  const results: [string, number, number, string][] = [
    ["Time Exemplo", 3, 1, "W"], ["Os Galácticos", 1, 3, "L"], ["Várzea United", 4, 0, "W"], ["Sem Freio FC", 2, 2, "D"],
    ["Time Exemplo", 2, 1, "W"], ["Os Galácticos", 0, 2, "L"], ["Várzea United", 3, 1, "W"], ["Real Madruga", 2, 1, "W"],
  ];
  const recent = results.map(([name, gf, ga, result], i) => ({
    id: `m${i}`, played_at: `2026-12-${String(9 - i).padStart(2, "0")}T22:00:00Z`, goals_for: gf, goals_against: ga, result,
    teams: { id: teams.find((t) => t.name === name)!.id, name },
  }));
  return { teams, recent, withoutEa: 2 };
}
