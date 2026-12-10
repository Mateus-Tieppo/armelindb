import Link from "next/link";
import { Window } from "@/components/Window";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, formatScore } from "@/lib/format";
import { StartMatchForm } from "./StartMatchForm";

type OpenMatch = {
  id: string;
  status: string;
  started_at: string | null;
  goals_for: number | null;
  goals_against: number | null;
  teams: { name: string } | null;
};

export default async function NewMatchPage() {
  const { teamNames, open } = await loadData();

  return (
    <>
      <Window title="Registrar partida">
        <div className="stack">
          <p className="muted">
            Comece no início do jogo: escolha o adversário e vá anotando. Depois de importar do EA, o placar e as
            estatísticas entram nesta mesma partida.
          </p>
          <StartMatchForm teamNames={teamNames} />
        </div>
      </Window>

      <Window title="Partidas sem dados do EA" status={[`${open.length} partida(s)`]}>
        {open.length === 0 ? (
          <p className="muted">Nenhuma. Tudo vinculado ao EA.</p>
        ) : (
          <div className="sunken-panel">
            <table className="interactive">
              <thead>
                <tr>
                  <th>Início</th>
                  <th>Adversário</th>
                  <th>Placar</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {open.map((m) => (
                  <tr key={m.id}>
                    <td>{formatDateTime(m.started_at)}</td>
                    <td>
                      <Link href={`/partidas/${m.id}`}>{m.teams?.name ?? "?"}</Link>
                    </td>
                    <td>{formatScore(m.goals_for, m.goals_against)}</td>
                    <td>{m.status === "draft" ? "Rascunho" : "Sem EA"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Window>
    </>
  );
}

async function loadData(): Promise<{ teamNames: string[]; open: OpenMatch[] }> {
  if (!getSupabaseEnv()) return { teamNames: [], open: [] }; // dev preview without Supabase
  const supabase = await createClient();
  const [teams, open] = await Promise.all([
    supabase.from("teams").select("name").order("name").limit(2000),
    supabase
      .from("matches")
      .select("id, status, started_at, goals_for, goals_against, teams(name)")
      .is("ea_match_id", null)
      .order("started_at", { ascending: false, nullsFirst: false })
      .limit(30),
  ]);
  if (teams.error) throw new Error(teams.error.message);
  if (open.error) throw new Error(open.error.message);
  return {
    teamNames: teams.data.map((t) => t.name as string),
    open: open.data as unknown as OpenMatch[],
  };
}
