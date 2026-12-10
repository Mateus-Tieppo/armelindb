"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { FormState } from "../partidas/actions";

// Authorization is RLS + the SQL functions; these actions only validate input.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

export async function saveTeamNotes(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = text(formData, "id");
  if (!UUID.test(id)) return { error: "Time inválido." };
  const notes = String(formData.get("notes") ?? "").replace(/\r\n/g, "\n").trim();
  if (notes.length > 10000) return { error: "Anotações longas demais (máx. 10000 caracteres)." };

  const supabase = await createClient();
  const { error } = await supabase.from("teams").update({ notes }).eq("id", id);
  if (error) return { error: `Erro ao salvar: ${error.message}` };
  refresh();
  return { savedAt: new Date().toISOString() };
}

export async function renameTeam(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = text(formData, "id");
  const name = text(formData, "name");
  if (!UUID.test(id)) return { error: "Time inválido." };
  if (!name) return { error: "Digite o novo nome." };
  if (name.length > 60) return { error: "Nome muito longo (máx. 60)." };

  const supabase = await createClient();
  const { error } = await supabase.from("teams").update({ name }).eq("id", id);
  if (error) {
    if (error.code === "23505") return { error: "Já existe um time com esse nome. Para unir os dois, use Juntar." };
    return { error: `Erro ao renomear: ${error.message}` };
  }
  refresh();
  return { savedAt: new Date().toISOString() };
}

// Moves the chosen team into this one (this page's team is kept).
export async function mergeTeams(_prev: FormState, formData: FormData): Promise<FormState> {
  const into = text(formData, "into");
  const from = text(formData, "from");
  if (!UUID.test(into) || !UUID.test(from)) return { error: "Escolha o time." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("merge_teams", { p_into: into, p_from: from });
  if (error) return { error: `Erro ao juntar: ${error.message}` };
  redirect(`/times/${data}`);
}
