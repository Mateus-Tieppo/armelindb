"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { ALL_TAG_IDS, FORMATIONS, GK_TYPES, SQUADS } from "@/lib/tags";

// All authorization is RLS + the SQL functions; these actions only validate input.

export type FormState = { error?: string; savedAt?: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

// "" → null; otherwise an integer 0..99, or an error.
function goals(value: string): number | null | "invalid" {
  if (value === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 99 ? n : "invalid";
}

export async function startMatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const opponent = text(formData, "opponent");
  if (!opponent) return { error: "Digite o nome do adversário." };
  if (opponent.length > 60) return { error: "Nome muito longo (máx. 60)." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_match", { p_team_name: opponent });
  if (error) return { error: `Erro ao criar a partida: ${error.message}` };
  redirect(`/partidas/${data}`);
}

export async function saveMatch(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = text(formData, "id");
  if (!UUID.test(id)) return { error: "Partida inválida." };

  const supabase = await createClient();
  const { data: current, error: loadError } = await supabase
    .from("matches")
    .select("id, team_id, ea_match_id, teams(name)")
    .eq("id", id)
    .maybeSingle();
  if (loadError || !current) return { error: "Partida não encontrada." };
  const linkedToEa = current.ea_match_id != null;

  const update: Record<string, unknown> = {};

  // Opponent: can be corrected until EA data is linked (EA's club is authoritative after that).
  const opponent = text(formData, "opponent");
  const currentName = (current.teams as unknown as { name: string } | null)?.name ?? "";
  if (!linkedToEa && opponent && opponent !== currentName) {
    const { data: team, error } = await supabase.rpc("find_or_create_team", { p_name: opponent }).single();
    if (error || !team) return { error: `Erro no adversário: ${error?.message ?? "?"}` };
    update.team_id = (team as { team_id: string }).team_id;
  }

  // Score: EA's score wins once linked.
  if (!linkedToEa) {
    const gf = goals(text(formData, "goals_for"));
    const ga = goals(text(formData, "goals_against"));
    if (gf === "invalid" || ga === "invalid") return { error: "Placar inválido (0 a 99)." };
    if ((gf === null) !== (ga === null)) return { error: "Preencha os dois lados do placar (ou nenhum)." };
    update.goals_for = gf;
    update.goals_against = ga;
    update.status = gf === null ? "draft" : "complete";
  }

  if (formData.get("shootout") === "on") {
    const pf = goals(text(formData, "penalties_for"));
    const pa = goals(text(formData, "penalties_against"));
    if (pf === null || pa === null || pf === "invalid" || pa === "invalid") {
      return { error: "Preencha o placar dos pênaltis." };
    }
    update.penalties_for = pf;
    update.penalties_against = pa;
  } else {
    update.penalties_for = null;
    update.penalties_against = null;
  }

  const formation = text(formData, "formation");
  update.formation = (FORMATIONS as readonly string[]).includes(formation) ? formation : null;
  const gk = text(formData, "gk_type");
  update.gk_type = GK_TYPES.some((g) => g.key === gk) ? gk : null;
  const squad = text(formData, "squad");
  update.squad = SQUADS.some((s) => s.key === squad) ? squad : null;
  update.tags = formData.getAll("tags").map(String).filter((t) => ALL_TAG_IDS.has(t)).sort();
  const notes = String(formData.get("notes") ?? "").replace(/\r\n/g, "\n").trim();
  if (notes.length > 5000) return { error: "Anotações longas demais (máx. 5000 caracteres)." };
  update.notes = notes;

  const { error } = await supabase.from("matches").update(update).eq("id", id);
  if (error) return { error: `Erro ao salvar: ${error.message}` };

  refresh();
  return { savedAt: new Date().toISOString() };
}

export async function deleteMatch(formData: FormData) {
  const id = text(formData, "id");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  await supabase.from("matches").delete().eq("id", id);
  redirect("/partidas/nova");
}

// Merge two records of the same game. Used by "Vincular à partida do EA" and the import's suggestions.
export async function mergeMatches(_prev: FormState, formData: FormData): Promise<FormState> {
  const into = text(formData, "into");
  const from = text(formData, "from");
  if (!UUID.test(into) || !UUID.test(from)) return { error: "Escolha a partida." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("merge_matches", { p_into: into, p_from: from });
  if (error) return { error: `Erro ao juntar: ${error.message}` };
  if (formData.get("redirect") === "1") redirect(`/partidas/${data}`);
  refresh();
  return { savedAt: new Date().toISOString() };
}
