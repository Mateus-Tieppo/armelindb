import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { EA_MATCH_TYPE_LABELS } from "@/lib/ea";
import { formatDateTime, formatScore } from "@/lib/format";
import { MatchForm, type MatchFormData } from "./MatchForm";
import { GoalPlacement } from "./GoalPlacement";
import type { GoalEvent } from "@/lib/goal";
import { DeleteMatchButton, LinkEaForm, type EaCandidate } from "./MatchActions";

type MatchRow = Omit<MatchFormData, "opponent" | "linkedToEa"> & {
  status: string;
  started_at: string | null;
  played_at: string;
  ea_match_id: string | null;
  ea_match_type: string | null;
  team_id: string;
  teams: { name: string } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const { match, teamNames, candidates, events, demo } = data;
  const linked = match.ea_match_id != null;

  const status = [
    linked ? `EA: ${EA_MATCH_TYPE_LABELS[match.ea_match_type ?? ""] ?? "vinculada"}` : match.status === "draft" ? "Rascunho" : "Sem dados do EA",
    `Início: ${formatDateTime(match.started_at ?? match.played_at)}`,
    <Link key="team" href={`/times/${match.team_id}`}>
      Página do {match.teams?.name ?? "time"}
    </Link>,
  ];

  return (
    <>
      <Window title={`Armelin ${formatScore(match.goals_for, match.goals_against)} ${match.teams?.name ?? "?"}`} status={status}>
        <MatchForm
          match={{ ...match, opponent: match.teams?.name ?? "", linkedToEa: linked }}
          teamNames={teamNames}
        />
      </Window>

      <Window title="Gols e pênaltis">
        <GoalPlacement
          matchId={match.id}
          initial={events}
          goalsFor={match.goals_for}
          goalsAgainst={match.goals_against}
          demo={demo}
        />
      </Window>

      {!linked && (
        <Window title="Vincular à partida do EA">
          <div className="stack">
            <p className="muted">
              Normalmente a importação do EA junta sozinha. Use isto se esta partida ficou separada da importada.
            </p>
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

async function loadMatch(id: string) {
  if (!getSupabaseEnv()) return process.env.NODE_ENV === "development" ? demoData(id) : null;
  if (!UUID.test(id)) return null;

  const supabase = await createClient();
  const { data: match, error } = await supabase
    .from("matches")
    .select(
      "id, team_id, status, started_at, played_at, goals_for, goals_against, penalties_for, penalties_against, " +
        "gk_type, tags, notes, ea_match_id, ea_match_type, teams(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!match) return null;
  const m = match as unknown as MatchRow;

  const [{ data: teams }, { data: events, error: eventsError }] = await Promise.all([
    supabase.from("teams").select("name").order("name").limit(2000),
    supabase
      .from("goal_events")
      .select("id, kind, side, x, y, outcome, gk_dive")
      .eq("match_id", id)
      .order("created_at"),
  ]);
  if (eventsError) throw new Error(eventsError.message);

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
    teamNames: (teams ?? []).map((t) => t.name as string),
    candidates,
    events: (events ?? []) as GoalEvent[],
    demo: false,
  };
}

// Dev-only sample so the form can be worked on without Supabase (see README, "Quick start").
function demoData(id: string) {
  const match: MatchRow = {
    id,
    team_id: "demo",
    status: "draft",
    started_at: "2026-12-10T22:00:00Z",
    played_at: "2026-12-10T22:00:00Z",
    goals_for: null,
    goals_against: null,
    penalties_for: null,
    penalties_against: null,
    gk_type: "human",
    tags: ["defense.high_press"],
    notes: "Exemplo (modo dev, sem Supabase).",
    ea_match_id: null,
    ea_match_type: null,
    teams: { name: "Time Exemplo" },
  };
  const events: GoalEvent[] = [
    { id: "demo-1", kind: "goal", side: "for", x: 0.12, y: 0.2, outcome: null, gk_dive: null },
    { id: "demo-2", kind: "goal", side: "against", x: 0.85, y: 0.8, outcome: null, gk_dive: null },
    { id: "demo-3", kind: "penalty", side: "for", x: 0.9, y: 0.15, outcome: "goal", gk_dive: "left" },
  ];
  return { match, teamNames: ["Time Exemplo"], candidates: [] as EaCandidate[], events, demo: true };
}
