// Scouting vocabulary shown on the match form. Kept deliberately short (decided 2026-12-11); the longer idea
// list is in TAGS.md. Stored ids never change; labels (pt-BR) can.

export const GK_TYPES = [
  { key: "human", label: "Humano" },
  { key: "ai", label: "IA" },
] as const;

export const TAGS = [
  { id: "defense.high_press", label: "Pressão alta" },
  { id: "defense.low_block", label: "Retranca" },
  { id: "attack.counter", label: "Contra-ataque" },
  { id: "attack.long_ball", label: "Bola longa" },
  { id: "attack.long_shots", label: "Chuta muito de fora" },
  { id: "behaviour.dirty", label: "Muita falta / jogo sujo" },
  { id: "behaviour.quits", label: "Abandona quando perde" },
] as const;

export const ALL_TAG_IDS: ReadonlySet<string> = new Set(TAGS.map((t) => t.id));

// Older/unknown ids still display (e.g. tags saved before the list was shortened).
export function tagLabel(id: string) {
  return TAGS.find((t) => t.id === id)?.label ?? id;
}

export const labelOf = <T extends { key: string; label: string }>(list: readonly T[], key: string | null) =>
  list.find((x) => x.key === key)?.label ?? null;
