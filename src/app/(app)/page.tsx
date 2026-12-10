import { Suspense } from "react";
import Link from "next/link";
import { Window } from "@/components/Window";
import { LoadingWindow } from "@/components/LoadingWindow";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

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

// searchParams is read inside the boundary so client navigations can reuse the prefetched shell.
export default function TeamsPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<LoadingWindow title="Times adversários" />}>
      <TeamsList searchParams={searchParams} />
    </Suspense>
  );
}

async function TeamsList({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const teams = await loadTeams(query);

  return (
    <Window
      title="Times adversários"
      status={[`${teams.length} time(s)`, `${teams.reduce((n, t) => n + t.games, 0)} partida(s)`]}
    >
      <div className="stack">
        <form className="field-row" role="search">
          <label htmlFor="team-search">Buscar time:</label>
          <input id="team-search" name="q" type="search" placeholder="Nome do time" defaultValue={query} />
          <button type="submit">Buscar</button>
        </form>

        {teams.length === 0 ? (
          <p className="muted">
            {query ? "Nenhum time encontrado." : "Nenhum time cadastrado ainda. Importe partidas do EA para começar."}
          </p>
        ) : (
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
                  <th>Último jogo</th>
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
                    <td>{t.last_played_at ? new Date(t.last_played_at).toLocaleDateString("pt-BR") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Window>
  );
}

async function loadTeams(query: string): Promise<TeamRecord[]> {
  if (!getSupabaseEnv()) return []; // dev preview without Supabase
  const supabase = await createClient();
  let req = supabase
    .from("team_records")
    .select("id, name, games, wins, draws, losses, goals_for, goals_against, last_played_at")
    .order("last_played_at", { ascending: false, nullsFirst: false })
    .limit(500);
  if (query) {
    // Old names (aliases) are searched too.
    const pattern = `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const { data: aliased } = await supabase.from("team_aliases").select("team_id").ilike("name", pattern).limit(100);
    const ids = (aliased ?? []).map((a) => a.team_id as string);
    req = ids.length
      ? req.or(`name.ilike.${JSON.stringify(pattern)},id.in.(${ids.join(",")})`)
      : req.ilike("name", pattern);
  }
  const { data, error } = await req;
  if (error) throw new Error(error.message);
  return data as TeamRecord[];
}
