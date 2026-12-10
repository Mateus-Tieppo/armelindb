import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { GoalHeatmap, HeatmapLegend } from "@/components/GoalHeatmap";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { EA_MATCH_TYPE_LABELS } from "@/lib/ea";
import { opponentStats } from "@/lib/eaStats";
import { formatDate, formatScore, RESULT_LABEL } from "@/lib/format";
import { DIVE_LABELS, type GkDive, type GoalEvent } from "@/lib/goal";
import { GK_TYPES, tagLabel } from "@/lib/tags";
import { MergeTeamForm, RenameTeamForm, TeamNotesForm } from "./TeamForms";

type Team = { id: string; name: string; ea_club_id: string | null; notes: string };
type MatchRow = {
  id: string;
  played_at: string;
  status: string;
  goals_for: number | null;
  goals_against: number | null;
  penalties_for: number | null;
  penalties_against: number | null;
  result: string | null;
  gk_type: string | null;
  tags: string[];
  notes: string;
  ea_match_id: string | null;
  ea_match_type: string | null;
  ea_data: unknown;
};
type TeamData = {
  team: Team;
  aliases: string[];
  matches: MatchRow[];
  events: GoalEvent[];
  others: { id: string; name: string }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// params is read inside the boundary so client navigations can reuse the prefetched shell.
export default function TeamPage({ params }: PageProps<"/times/[id]">) {
  return (
    <Suspense fallback={<LoadingWindow title="Time" />}>
      <TeamView params={params} />
    </Suspense>
  );
}

async function TeamView({ params }: Pick<PageProps<"/times/[id]">, "params">) {
  const { id } = await params;
  const data = await loadTeam(id);
  if (!data) notFound();
  const { team, aliases, matches, events, others } = data;

  const scored = matches.filter((m) => m.result);
  const count = (r: string) => scored.filter((m) => m.result === r).length;
  const sum = (f: (m: MatchRow) => number | null) => scored.reduce((s, m) => s + (f(m) ?? 0), 0);
  const shootouts = matches.filter((m) => m.penalties_for != null);
  const shootoutWins = shootouts.filter((m) => m.penalties_for! > m.penalties_against!).length;

  const pick = (kind: string, side: string) => events.filter((e) => e.kind === kind && e.side === side);
  const ourPens = pick("penalty", "for");
  const theirPens = pick("penalty", "against");

  const tagCounts = new Map<string, number>();
  for (const m of matches) for (const t of m.tags) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const gkCounts = GK_TYPES.map((g) => ({ label: g.label, n: matches.filter((m) => m.gk_type === g.key).length })).filter((g) => g.n);

  const ea = team.ea_club_id
    ? opponentStats(team.ea_club_id, matches.filter((m) => m.ea_data).map((m) => m.ea_data))
    : null;

  return (
    <>
      <Window
        title={team.name}
        status={[
          team.ea_club_id ? `ID no EA: ${team.ea_club_id}` : "Sem dados do EA",
          aliases.length ? `Também: ${aliases.join(", ")}` : "Sem nomes antigos",
        ]}
      >
        <div className="stack">
          <div className="record">
            <Stat label="Jogos" value={scored.length} />
            <Stat label="Vitórias" value={count("W")} />
            <Stat label="Empates" value={count("D")} />
            <Stat label="Derrotas" value={count("L")} />
            <Stat label="Gols" value={`${sum((m) => m.goals_for)} : ${sum((m) => m.goals_against)}`} />
            {shootouts.length > 0 && <Stat label="Pênaltis (disputas)" value={`${shootoutWins} de ${shootouts.length}`} />}
          </div>
          {gkCounts.length > 0 && (
            <p>Goleiro deles: {gkCounts.map((g) => `${g.label} em ${g.n}`).join(", ")} partida(s).</p>
          )}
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
      </Window>

      <Window title="Onde a bola entrou" status={["Visto de trás de quem chutou. Passe o mouse para ver os números."]}>
        <div className="stack">
          <HeatmapLegend />
          <div className="heatmap-grid">
            <Heat title="Nossos gols" hint="pontos fracos do goleiro deles" events={pick("goal", "for")} />
            <Heat title="Gols deles" hint="onde eles finalizam" events={pick("goal", "against")} />
            <Heat title="Nossos pênaltis" hint="contra o goleiro deles" events={ourPens} penalty>
              <PenaltySummary events={ourPens} />
              <DiveSummary events={ourPens} />
            </Heat>
            <Heat title="Pênaltis deles" hint="onde os batedores chutam" events={theirPens} penalty>
              <PenaltySummary events={theirPens} />
            </Heat>
          </div>
        </div>
      </Window>

      {ea && (
        <Window title="Estatísticas do EA" status={[`${ea.games} partida(s) importada(s)`, "Só jogadores humanos"]}>
          <div className="stack">
            <div className="record">
              <Stat label="Humanos por jogo" value={ea.avgHumans.toFixed(1)} />
              <Stat label="Goleiro humano" value={`${ea.humanGkGames} de ${ea.games}`} />
              <Stat label="Chutes por jogo" value={ea.shotsPerGame.toFixed(1)} />
              <Stat label="Gols por jogo" value={ea.goalsPerGame.toFixed(1)} />
              <Stat label="Passes certos" value={pct(ea.passAccuracy)} />
              <Stat label="Desarmes certos" value={pct(ea.tackleSuccess)} />
              <Stat label="Vermelhos" value={ea.redCards} />
              <Stat label="Saíram antes do fim" value={ea.quitGames} />
            </div>
            {ea.gkSaves.length > 0 && (
              <p>Defesas do goleiro humano deles: {ea.gkSaves.map((s) => `${s.label} ${s.count}`).join(", ")}.</p>
            )}
            {ea.players.length > 0 && (
              <div className="sunken-panel compact-panel">
                <table className="compact">
                  <thead>
                    <tr>
                      <th>Jogador</th>
                      <th>Posição</th>
                      <th title="Jogos contra nós">J</th>
                      <th>Gols</th>
                      <th>Nota média</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ea.players.map((p) => (
                      <tr key={p.name}>
                        <td>{p.name}</td>
                        <td>{p.pos}</td>
                        <td>{p.games}</td>
                        <td>{p.goals}</td>
                        <td>{p.rating == null ? "—" : p.rating.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Window>
      )}

      <Window title="Anotações do time">
        <TeamNotesForm teamId={team.id} notes={team.notes} />
      </Window>

      <Window title="Partidas" status={[`${matches.length} partida(s)`]}>
        {matches.length === 0 ? (
          <p className="muted">Nenhuma partida.</p>
        ) : (
          <div className="sunken-panel">
            <table className="interactive">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Placar</th>
                  <th></th>
                  <th>Origem</th>
                  <th>Tags e anotações</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <Link href={`/partidas/${m.id}`}>{formatDate(m.played_at)}</Link>
                    </td>
                    <td>
                      {formatScore(m.goals_for, m.goals_against)}
                      {m.penalties_for != null && ` (pên. ${m.penalties_for} x ${m.penalties_against})`}
                    </td>
                    <td>{m.result ? RESULT_LABEL[m.result] : ""}</td>
                    <td>
                      {m.ea_match_id
                        ? `EA ${EA_MATCH_TYPE_LABELS[m.ea_match_type ?? ""] ?? ""}`
                        : m.status === "draft"
                          ? "Rascunho"
                          : "Manual"}
                    </td>
                    <td className="match-notes">
                      {m.tags.map(tagLabel).join(", ")}
                      {m.tags.length > 0 && m.notes && " · "}
                      {m.notes.length > 120 ? `${m.notes.slice(0, 120)}…` : m.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Window>

      <Window title="Renomear ou juntar">
        <div className="stack">
          <RenameTeamForm teamId={team.id} name={team.name} />
          <p className="muted">O nome atual vira nome antigo: quem digitar ele depois cai neste time.</p>
          <MergeTeamForm teamId={team.id} teamName={team.name} others={others} />
          <p className="muted">Use quando o mesmo adversário foi cadastrado com dois nomes.</p>
        </div>
      </Window>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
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
  children?: React.ReactNode;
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

function DiveSummary({ events }: { events: GoalEvent[] }) {
  const dives = events.filter((e) => e.gk_dive);
  if (dives.length === 0) return null;
  const c = (d: GkDive) => dives.filter((e) => e.gk_dive === d).length;
  return (
    <p className="muted">
      Goleiro deles pulou: {(["left", "center", "right"] as const).map((d) => `${DIVE_LABELS[d]} ${c(d)}`).join(" · ")}
    </p>
  );
}

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);

async function loadTeam(id: string): Promise<TeamData | null> {
  if (!getSupabaseEnv()) return process.env.NODE_ENV === "development" ? demoData(id) : null;
  if (!UUID.test(id)) return null;

  const supabase = await createClient();
  const { data: team, error } = await supabase.from("teams").select("id, name, ea_club_id, notes").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!team) return null;

  const [aliases, matches, events, others] = await Promise.all([
    supabase.from("team_aliases").select("name").eq("team_id", id).order("created_at"),
    supabase
      .from("matches")
      .select(
        "id, played_at, status, goals_for, goals_against, penalties_for, penalties_against, result, gk_type, tags, notes, " +
          "ea_match_id, ea_match_type, ea_data",
      )
      .eq("team_id", id)
      .order("played_at", { ascending: false })
      .limit(500),
    supabase
      .from("goal_events")
      .select("id, kind, side, x, y, outcome, gk_dive, matches!inner(team_id)")
      .eq("matches.team_id", id)
      .limit(5000),
    supabase.from("teams").select("id, name").neq("id", id).order("name").limit(2000),
  ]);
  for (const r of [aliases, matches, events, others]) if (r.error) throw new Error(r.error.message);

  return {
    team: team as Team,
    aliases: (aliases.data ?? []).map((a) => a.name as string),
    matches: (matches.data ?? []) as unknown as MatchRow[],
    // The embedded matches(team_id) is only there for the filter; extra fields are harmless.
    events: (events.data ?? []) as unknown as GoalEvent[],
    others: (others.data ?? []) as { id: string; name: string }[],
  };
}

// Dev-only sample so the page can be worked on without Supabase (see README, "Quick start").
function demoData(id: string): TeamData {
  const ev = (i: number, kind: "goal" | "penalty", side: "for" | "against", x: number, y: number, outcome: GoalEvent["outcome"] = null, gk_dive: GkDive | null = null): GoalEvent => ({
    id: `d${i}`, kind, side, x, y, outcome, gk_dive,
  });
  const player = (name: string, pos: string, goals: number, rating: number) => ({
    playername: name, pos, goals: String(goals), shots: "3", passesmade: "20", passattempts: "26",
    tacklesmade: "3", tackleattempts: "7", redcards: "0", rating: String(rating), reflexSaves: pos === "goalkeeper" ? "2" : "0", parrySaves: pos === "goalkeeper" ? "1" : "0",
  });
  const eaData = (gf: number, ga: number, gk: boolean) => ({
    clubs: { "1": { goals: String(gf), winnerByDnf: "0" }, "77": { goals: String(ga), winnerByDnf: "0" } },
    players: {
      "77": {
        a: player("Zagueiro_Bravo", "defender", 0, 6.8),
        b: player("CamisaDez", "forward", ga, 7.9),
        ...(gk ? { c: player("Paredão", "goalkeeper", 0, 7.1) } : {}),
      },
    },
  });
  const match = (i: number, date: string, gf: number, ga: number, extra: Partial<MatchRow> = {}): MatchRow => ({
    id: `m${i}`, played_at: date, status: "complete", goals_for: gf, goals_against: ga, penalties_for: null, penalties_against: null,
    result: gf > ga ? "W" : gf < ga ? "L" : "D", gk_type: null, tags: [], notes: "", ea_match_id: null, ea_match_type: null, ea_data: null, ...extra,
  });
  return {
    team: { id, name: "Time Exemplo", ea_club_id: "77", notes: "Exemplo (modo dev, sem Supabase). Atacante 10 sempre corta pro meio." },
    aliases: ["Time Exempo"],
    matches: [
      match(1, "2026-12-09T23:10:00Z", 3, 1, { ea_match_id: "e1", ea_match_type: "1", ea_data: eaData(3, 1, true), gk_type: "human", tags: ["defense.high_press", "attack.long_shots"], notes: "Goleiro sai mal nos cruzamentos." }),
      match(2, "2026-12-02T22:40:00Z", 1, 1, { ea_match_id: "e2", ea_match_type: "3", ea_data: eaData(1, 1, false), gk_type: "ai", penalties_for: 4, penalties_against: 3, tags: ["defense.high_press"] }),
      match(3, "2026-11-25T23:00:00Z", 0, 2, { gk_type: "human", notes: "Jogaram com 11 humanos." }),
    ],
    events: [
      ev(1, "goal", "for", 0.1, 0.15), ev(2, "goal", "for", 0.15, 0.3), ev(3, "goal", "for", 0.85, 0.2), ev(4, "goal", "for", 0.2, 0.1),
      ev(5, "goal", "against", 0.5, 0.8), ev(6, "goal", "against", 0.8, 0.85), ev(7, "goal", "against", 0.9, 0.7),
      ev(8, "penalty", "for", 0.1, 0.2, "goal", "right"), ev(9, "penalty", "for", 0.85, 0.15, "saved", "right"), ev(10, "penalty", "for", 0.15, 0.7, "goal", "center"), ev(11, "penalty", "for", 1.1, 0.4, "missed", "left"),
      ev(12, "penalty", "against", 0.9, 0.2, "goal"), ev(13, "penalty", "against", 0.85, 0.8, "goal"), ev(14, "penalty", "against", 0.5, 1.2, "missed"),
    ],
    others: [{ id: "00000000-0000-0000-0000-000000000099", name: "Outro Time" }],
  };
}
