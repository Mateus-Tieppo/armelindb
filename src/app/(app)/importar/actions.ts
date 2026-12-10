"use server";

import { createClient } from "@/lib/supabase/server";
import { getEaClubId } from "@/lib/ea";

export type ImportItem = {
  match_id: string | null;
  row_id: string | null; // our matches.id, when imported or merged
  status: "imported" | "merged" | "duplicate" | "not_ours" | "invalid";
  opponent: string | null;
  goals_for: number | null;
  goals_against: number | null;
  played_at: string | null;
  previous_score?: string; // merged into a match whose typed score was different
  suggest_merge?: { match_id: string; opponent: string }; // a manual match of another name in the same time window
};

export type ImportResult = {
  imported: number;
  merged: number;
  duplicate: number;
  not_ours: number;
  invalid: number;
  teams_created: number;
  items: ImportItem[];
};

export type ImportState = { error?: string; result?: ImportResult } | null;

const MAX_CHARS = 900_000; // EA returns at most a few matches (~60 KB for 5); this is a sanity cap.

// Membership is enforced by import_ea_matches() and RLS in the database, not here.
export async function importEaMatches(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const raw = String(formData.get("payload") ?? "");
  if (!raw.trim()) return { error: "Cole o conteúdo da página do EA." };
  if (raw.length > MAX_CHARS) return { error: "Conteúdo grande demais. Cole uma página do EA por vez." };

  // Ctrl+A on the browser's JSON viewer can pick up extra UI text (e.g. "Pretty-print"), so only
  // the outermost [...] is parsed.
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  let payload: unknown;
  try {
    payload = JSON.parse(raw.slice(start, end + 1));
  } catch {
    payload = undefined;
  }
  if (start < 0 || !Array.isArray(payload)) {
    return {
      error:
        "Isso não parece ser a lista de partidas do EA. Abra o link, use Ctrl+A e Ctrl+C na página inteira e cole aqui.",
    };
  }
  if (payload.length === 0) return { error: "A página do EA não tem partidas desse tipo." };

  const clubId = getEaClubId();
  if (!clubId) return { error: "O ID do clube no EA não está configurado (NEXT_PUBLIC_EA_CLUB_ID)." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_ea_matches", {
    p_payload: payload,
    p_our_club_id: clubId,
  });
  if (error) return { error: `Erro ao importar: ${error.message}` };
  return { result: data as ImportResult };
}
