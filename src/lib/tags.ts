// Scouting vocabulary shown on the match form. The longer idea list is in TAGS.md. Stored ids never change; labels (pt-BR) can.

export const GK_TYPES = [
  { key: "human", label: "Humano" },
  { key: "ai", label: "IA" },
] as const;

// The squad's own list (decided 2026-12-11 with the team). Labels are the team's slang.
export const TAGS = [
  { id: "attack.lobbed_through_ball", label: "Enfiada por cima abuser" },
  // "Gol correndo" was split in two (2026-12-11); the old id keeps the attacking meaning.
  { id: "attack.running_goal", label: "Tentam gol correndo" },
  { id: "defense.concedes_running_goal", label: "Tomam gol correndo" },
  { id: "gk_weak.chip", label: "Toma gol de cavadinha" },
  { id: "defense.madara_cdm", label: "Volante Madara" },
  { id: "attack.vovozinha", label: "Vovozinha abuser" },
  { id: "behaviour.dirty", label: "Muita falta / jogo sujo" },
  { id: "attack.weird_shots", label: "Chute antianatômico" },
  { id: "attack.aerial", label: "Jogo aéreo" },
  { id: "set_pieces.gbr_free_kick", label: "Falta do GBR" },
] as const;

export const ALL_TAG_IDS: ReadonlySet<string> = new Set(TAGS.map((t) => t.id));

// Older/unknown ids still display (e.g. tags saved before the list was shortened).
export function tagLabel(id: string) {
  return TAGS.find((t) => t.id === id)?.label ?? id;
}

export const labelOf = <T extends { key: string; label: string }>(list: readonly T[], key: string | null) =>
  list.find((x) => x.key === key)?.label ?? null;
