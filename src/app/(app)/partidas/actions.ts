"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { GK_TYPES } from "@/lib/tags";
import { normalizeFormation } from "@/lib/formations";
import { X_MAX, X_MIN, Y_MAX, insideFrame } from "@/lib/goal";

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
    // A typed score doesn't complete the match: it stays a draft until EA data is linked (import or "Vincular").
    if (gf === null) update.status = "draft";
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

  const gk = text(formData, "gk_type");
  update.gk_type = GK_TYPES.some((g) => g.key === gk) ? gk : null;
  const formation = normalizeFormation(text(formData, "formation"));
  if (formation === "invalid") return { error: "Formação inválida (ex.: 4-3-3 ou 4-3-3 (2))." };
  update.formation = formation;
  // Known ids plus any older ids still ticked; shape-checked so nothing arbitrary is stored.
  update.tags = [...new Set(formData.getAll("tags").map(String).filter((t) => /^[a-z_]+\.[a-z_]+$/.test(t)))].sort();
  const notes = String(formData.get("notes") ?? "").replace(/\r\n/g, "\n").trim();
  if (notes.length > 5000) return { error: "Anotações longas demais (máx. 5000 caracteres)." };
  update.notes = notes;
  for (const field of ["worked", "failed"] as const) {
    const value = String(formData.get(field) ?? "").replace(/\r\n/g, "\n").trim();
    if (value.length > 2000) return { error: "Texto do Armelin longo demais (máx. 2000 caracteres)." };
    update[field] = value;
  }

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

// Merge two records of the same game. Used by "Vincular à partida do EA".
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

// ---- Goal placement (each click is saved on its own, so nothing is lost if the form isn't saved)

export type GoalEventInput = {
  matchId: string;
  kind: string;
  side: string;
  x: number;
  y: number;
  saved: boolean; // penalties: the keeper stopped it (only counts when the shot is inside the frame)
  gk: { x: number; y: number } | null; // penalties: where the keeper went
};

const inRange = (x: number, y: number) =>
  Number.isFinite(x) && Number.isFinite(y) && x >= X_MIN && x <= X_MAX && y >= 0 && y <= Y_MAX;

export async function addGoalEvent(input: GoalEventInput): Promise<{ id?: string; error?: string }> {
  const { matchId, kind, side, x, y, gk } = input;
  if (!UUID.test(matchId)) return { error: "Partida inválida." };
  if (kind !== "goal" && kind !== "penalty") return { error: "Tipo inválido." };
  if (side !== "for" && side !== "against") return { error: "Lado inválido." };
  if (!inRange(x, y)) return { error: "Posição inválida." };

  const row: Record<string, unknown> = { match_id: matchId, kind, side, x, y };
  if (kind === "penalty") {
    // Outside the frame is a miss; inside, a goal unless the keeper saved it.
    row.outcome = insideFrame(x, y) ? (input.saved ? "saved" : "goal") : "missed";
    // A save means the keeper was where the ball was.
    const keeper = row.outcome === "saved" ? { x, y } : gk;
    if (keeper) {
      if (!inRange(keeper.x, keeper.y)) return { error: "Posição do goleiro inválida." };
      row.gk_x = keeper.x;
      row.gk_y = keeper.y;
    }
  } else if (!insideFrame(x, y)) {
    return { error: "Gol tem que ser dentro da trave." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("goal_events").insert(row).select("id").single();
  if (error) return { error: `Erro ao salvar: ${error.message}` };
  return { id: data.id as string };
}

export async function removeGoalEvent(id: string): Promise<{ error?: string }> {
  if (!UUID.test(id)) return { error: "Marcação inválida." };
  const supabase = await createClient();
  const { error } = await supabase.from("goal_events").delete().eq("id", id);
  return error ? { error: `Erro ao remover: ${error.message}` } : {};
}

// Quick score buttons on the match page: saves the score right away (mid-match, nobody should have to press Salvar).
// The status is left alone: the match stays a draft until EA data is linked.
export async function setScore(matchId: string, goalsFor: number, goalsAgainst: number): Promise<{ error?: string }> {
  if (!UUID.test(matchId)) return { error: "Partida inválida." };
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= 99;
  if (!ok(goalsFor) || !ok(goalsAgainst)) return { error: "Placar inválido (0 a 99)." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("matches")
    .update({ goals_for: goalsFor, goals_against: goalsAgainst })
    .eq("id", matchId)
    .is("ea_match_id", null) // EA's score wins once linked
    .select("id");
  if (error) return { error: `Erro ao salvar o placar: ${error.message}` };
  if (!data?.length) return { error: "Placar não salvo (partida não encontrada ou já vinculada ao EA)." };
  refresh();
  return {};
}
