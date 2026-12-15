import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { MatchStats } from "@/components/EaStats";
import { GoalHeatmaps, TeamSummary, type ScoutMatch } from "@/components/Scouting";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { EA_MATCH_TYPE_LABELS, getEaClubId } from "@/lib/ea";
import { demoEaMatch } from "@/lib/eaDemo";
import { matchSides } from "@/lib/eaStats";
import { formatDateTime, formatScore } from "@/lib/format";
import { MatchForm, type MatchFormData } from "./MatchForm";
import { GoalPlacement } from "./GoalPlacement";
import { MatchScoreProvider } from "./MatchScore";
import type { GoalEvent } from "@/lib/goal";
import { DeleteMatchButton, LinkEaForm, RefreshEaButton, type EaCandidate } from "./MatchActions";

type MatchRow = Omit<MatchFormData, "opponent" | "linkedToEa"> & {
  status: string;
  started_at: string | null;
  played_at: string;
  ea_match_id: string | null;
  ea_match_type: string | null;
  team_id: string;
  teams: { name: string; notes: string; ea_club_id: string | null } | null;
};
// Everything we knew about the opponent before this match.
type History = { matches: ScoutMatch[]; events: GoalEvent[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_COLUMNS = "id, kind, side, x, y, outcome, gk_x, gk_y";

// params is read inside the boundary so client navigations can reuse the prefetched shell.
export default function MatchPage({ params }: PageProps<"/partidas/[id]">) {
  return (
    <Suspense fallback={<LoadingWindow title="Partida" />}>
      <MatchView params={params} />
    </Suspense>
  );
}

async function MatchView({ params }: Pick<PageProps<"/partidas/[id]">, "params">) {
  const { id } = await params;
  const data = await loadMatch(id);
  if (!data) notFound();
  const { match, teamNames, candidates, events, history, eaSides, demo } = data;
  const linked = match.ea_match_id != null;
  const teamName = match.teams?.name ?? "?";

  const status = [
    linked ? `EA: ${EA_MATCH_TYPE_LABELS[match.ea_match_type ?? ""] ?? "vinculada"}` : match.status === "draft" ? "Rascunho" : "Sem dados do EA",
    // EA only tells when a match ended; started_at exists when someone opened the form.
    match.started_at ? `Início: ${formatDateTime(match.started_at)}` : `${linked ? "Fim" : "Data"}: ${formatDateTime(match.played_at)}`,
    <Link key="team" href={`/times/${match.team_id}`}>
      Página do {teamName}
    </Link>,
  ];

  return (
    <>
      <OpponentHistory teamId={match.team_id} teamName={teamName} notes={match.teams?.notes ?? ""} history={history} />

      {/* The score is shared: marking a goal can add it, and +1 opens the goal tab below. */}
      <MatchScoreProvider
        matchId={match.id}
        initial={{ gf: match.goals_for, ga: match.goals_against }}
        linked={linked}
        demo={demo}
      >
        <Window title={`Armelin ${formatScore(match.goals_for, match.goals_against)} ${teamName}`} status={status}>
          <MatchForm match={{ ...match, opponent: match.teams?.name ?? "", linkedToEa: linked }} teamNames={teamNames} />
        </Window>

        {eaSides && (
          <Window title="Estatísticas da partida (EA)" status={["Só jogadores humanos: bots não entram na conta"]}>
            <MatchStats us={eaSides.us} them={eaSides.them} opponent={teamName} />
          </Window>
        )}

        <Window title="Chutes e pênaltis desta partida">
          <GoalPlacement matchId={match.id} initial={events} demo={demo} />
        </Window>
      </MatchScoreProvider>

      {!linked && (
        <Window title="Vincular à partida do EA">
          <div className="stack">
            <p className="muted">
              Atualize após o jogo para buscar a partida no EA. Se o vínculo automático não acontecer, escolha a partida abaixo.
            </p>
            <RefreshEaButton />
            <LinkEaForm matchId={match.id} candidates={candidates} />
          </div>
        </Window>
      )}

      <Window title="Excluir">
        <DeleteMatchButton matchId={match.id} />
      </Window>
    </>
  );
}

// Top of the page, so it can be read mid-match: record, last results, tags, team notes and the heatmaps from
// every earlier match against this opponent.
function OpponentHistory({ teamId, teamName, notes, history }: { teamId: string; teamName: string; notes: string; history: History }) {
  const first = history.matches.length === 0;
  return (
    <Window
      title={`O que já sabemos do ${teamName}`}
      status={[
        first ? "Primeiro jogo registrado contra eles" : `${history.matches.length} partida(s) anteriores`,
        <Link key="team" href={`/times/${teamId}`}>
          Ver tudo na página do time
        </Link>,
      ]}
    >
      <div className="stack">
        {first ? (
          <p className="muted">Nenhuma partida anterior contra esse time. O que for marcado hoje aparece aqui na próxima.</p>
        ) : (
          <TeamSummary matches={history.matches} showForm />
        )}
        {notes && (
          <div className="team-notes">
            <b>Anotações do time:</b> {notes}
          </div>
        )}
        {history.events.length > 0 && <GoalHeatmaps events={history.events} />}
      </div>
    </Window>
  );
}

async function loadMatch(id: string) {
  if (!getSupabaseEnv()) return process.env.NODE_ENV === "development" ? demoData(id) : null;
  if (!UUID.test(id)) return null;

  const supabase = await createClient();
  const { data: match, error } = await supabase
    .from("matches")
    .select(
      "id, team_id, status, started_at, played_at, goals_for, goals_against, penalties_for, penalties_against, " +
        "gk_type, formation, tags, notes, worked, failed, ea_match_id, ea_match_type, ea_data, teams(name, notes, ea_club_id)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!match) return null;
  // The raw EA match stays on the server: `match` is passed to client components.
  const { ea_data: eaData, ...row } = match as unknown as MatchRow & { ea_data: unknown };
  const m: MatchRow = row;

  const [teams, events, pastMatches, pastEvents] = await Promise.all([
    supabase.from("teams").select("name").order("name").limit(2000),
    supabase.from("goal_events").select(EVENT_COLUMNS).eq("match_id", id).order("created_at"),
    supabase
      .from("matches")
      .select("id, played_at, goals_for, goals_against, penalties_for, penalties_against, result, gk_type, formation, tags")
      .eq("team_id", m.team_id)
      .neq("id", id)
      .order("played_at", { ascending: false })
      .limit(500),
    supabase
      .from("goal_events")
      .select(`${EVENT_COLUMNS}, matches!inner(team_id)`)
      .eq("matches.team_id", m.team_id)
      .neq("match_id", id)
      .limit(5000),
  ]);
  for (const r of [events, pastMatches, pastEvents]) if (r.error) throw new Error(r.error.message);

  let candidates: EaCandidate[] = [];
  if (!m.ea_match_id) {
    const around = new Date(m.started_at ?? m.played_at).getTime();
    const day = 24 * 3600 * 1000;
    const { data: ea } = await supabase
      .from("matches")
      .select("id, team_id, played_at, goals_for, goals_against, teams(name)")
      .not("ea_match_id", "is", null)
      .eq("notes", "")
      .filter("tags", "eq", "{}")
      .gte("played_at", new Date(around - 2 * day).toISOString())
      .lte("played_at", new Date(around + 2 * day).toISOString())
      .order("played_at", { ascending: false })
      .limit(50);
    candidates = ((ea ?? []) as unknown as (MatchRow & { team_id: string })[])
      .sort((a, b) => Number(b.team_id === m.team_id) - Number(a.team_id === m.team_id))
      .map((c) => ({
        id: c.id,
        label: `${formatDateTime(c.played_at)} · ${formatScore(c.goals_for, c.goals_against)} ${c.teams?.name ?? "?"}`,
      }));
  }

  return {
    match: m,
    teamNames: (teams.data ?? []).map((t) => t.name as string),
    candidates,
    events: (events.data ?? []) as unknown as GoalEvent[],
    // The embedded matches(team_id) is only there for the filter; the extra field is harmless.
    history: {
      matches: (pastMatches.data ?? []) as ScoutMatch[],
      events: (pastEvents.data ?? []) as unknown as GoalEvent[],
    },
    eaSides: matchSides(eaData, getEaClubId(), m.teams?.ea_club_id ?? null),
    demo: false,
  };
}

// Dev-only sample so the form can be worked on without Supabase (see README, "Quick start").
// /partidas/ea shows a match linked to EA; any other id shows a draft.
function demoData(id: string) {
  const linked = id === "ea";
  const match: MatchRow = {
    id,
    team_id: "demo",
    status: linked ? "complete" : "draft",
    started_at: "2026-12-10T22:00:00Z",
    played_at: "2026-12-10T22:00:00Z",
    goals_for: 1,
    goals_against: 0,
    penalties_for: null,
    penalties_against: null,
    gk_type: "human",
    formation: "4-3-3",
    tags: ["attack.running_goal"],
    notes: "Exemplo (modo dev, sem Supabase).",
    worked: "Pressão no volante deles.",
    failed: "",
    ea_match_id: linked ? "e1" : null,
    ea_match_type: linked ? "1" : null,
    teams: { name: "Time Exemplo", notes: "Atacante 10 sempre corta pro meio. Goleiro sai mal nos cruzamentos.", ea_club_id: "77" },
  };
  const ev = (i: string, kind: "shot" | "penalty", side: "for" | "against", x: number, y: number, outcome: GoalEvent["outcome"] = "goal", gk: [number, number] | null = null): GoalEvent => ({
    id: i, kind, side, x, y, outcome, gk_x: gk?.[0] ?? null, gk_y: gk?.[1] ?? null,
  });
  const events = [ev("demo-1", "shot", "for", 0.12, 0.2), ev("demo-2", "shot", "for", 0.6, 0.5, "saved"), ev("demo-4", "shot", "for", -0.1, 0.4, "missed"), ev("demo-3", "penalty", "for", 0.9, 0.15, "goal", [0.2, 0.3])];
  const past = (i: number, date: string, gf: number, ga: number, tags: string[] = [], formation: string | null = null): ScoutMatch => ({
    id: `p${i}`, played_at: date, goals_for: gf, goals_against: ga, penalties_for: null, penalties_against: null,
    result: gf > ga ? "W" : gf < ga ? "L" : "D", gk_type: "human", formation, tags,
  });
  const history: History = {
    matches: [
      past(1, "2026-12-09T23:10:00Z", 3, 1, ["attack.lobbed_through_ball", "gk_weak.chip"], "4-3-3"),
      past(2, "2026-12-02T22:40:00Z", 1, 1, ["attack.aerial"], "4-3-3"),
      past(3, "2026-11-25T23:00:00Z", 0, 2, [], "4-2-3-1"),
    ],
    events: [
      ev("h1", "shot", "for", 0.1, 0.15), ev("h2", "shot", "for", 0.15, 0.3), ev("h3", "shot", "for", 0.2, 0.1), ev("h4", "shot", "for", 0.85, 0.2),
      ev("h5", "shot", "against", 0.5, 0.8), ev("h6", "shot", "against", 0.8, 0.85), ev("h7", "shot", "against", 0.9, 0.7),
      ev("h8", "penalty", "for", 0.1, 0.2, "goal", [0.8, 0.3]), ev("h9", "penalty", "for", 0.85, 0.15, "saved"), ev("h10", "penalty", "for", 0.15, 0.7, "goal", [0.75, 0.25]),
      ev("h11", "penalty", "against", 0.9, 0.2, "goal", [0.15, 0.25]), ev("h12", "penalty", "against", 0.5, 1.2, "missed", [0.75, 0.3]),
    ],
  };
  return { match, teamNames: ["Time Exemplo"], candidates: [] as EaCandidate[], events, history, eaSides: linked ? matchSides(demoEaMatch(1, 0, true), "1", "77") : null, demo: true };
}
