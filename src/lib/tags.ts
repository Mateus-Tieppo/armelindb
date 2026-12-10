// Scouting vocabulary. Source of truth for the draft catalog in TAGS.md (still under review).
// Stored keys never change; labels (pt-BR) can. Tags are stored on matches as 'group.key'.

export const FORMATIONS = [
  "4-3-3", "4-3-3 (2)", "4-4-2", "4-2-3-1", "4-1-2-1-2", "4-2-2-2", "4-1-4-1", "4-5-1", "4-3-2-1",
  "3-5-2", "3-4-3", "3-4-2-1", "3-1-4-2", "5-3-2", "5-2-1-2", "outra",
] as const;

export const GK_TYPES = [
  { key: "human", label: "Humano" },
  { key: "ai", label: "IA" },
] as const;

export const SQUADS = [
  { key: "full", label: "Completo" },
  { key: "mixed", label: "Misto" },
  { key: "mostly_ai", label: "Muitos IA" },
] as const;

export type TagGroup = { key: string; label: string; tags: { key: string; label: string }[] };

export const TAG_GROUPS: TagGroup[] = [
  {
    key: "attack",
    label: "Ataque",
    tags: [
      { key: "possession", label: "Toque curto / posse" },
      { key: "counter", label: "Contra-ataque rápido" },
      { key: "long_ball", label: "Bola longa / ligação direta" },
      { key: "through_balls", label: "Bola nas costas da zaga" },
      { key: "wings", label: "Joga pelas pontas" },
      { key: "crosses", label: "Muito cruzamento" },
      { key: "central", label: "Joga pelo meio" },
      { key: "long_shots", label: "Chuta muito de fora" },
      { key: "one_twos", label: "Tabelas / 1-2" },
      { key: "dribblers", label: "Dribles individuais" },
      { key: "fast_striker", label: "Atacante rápido em profundidade" },
      { key: "target_man", label: "Pivô / jogo aéreo" },
    ],
  },
  {
    key: "defense",
    label: "Defesa",
    tags: [
      { key: "high_press", label: "Pressão alta" },
      { key: "mid_block", label: "Bloco médio" },
      { key: "low_block", label: "Retranca / bloco baixo" },
      { key: "high_line", label: "Linha alta (espaço nas costas)" },
      { key: "cb_steps_out", label: "Zagueiro sai pra dar bote" },
      { key: "slow_backline", label: "Defesa lenta" },
      { key: "bad_tracking", label: "Recompõe mal" },
      { key: "fouls_a_lot", label: "Faz muita falta" },
      { key: "weak_aerial", label: "Fraco no jogo aéreo" },
      { key: "weak_left", label: "Lado esquerdo deles é fraco" },
      { key: "weak_right", label: "Lado direito deles é fraco" },
    ],
  },
  {
    key: "gk_weak",
    label: "Goleiro: pontos fracos",
    tags: [
      { key: "low_corners", label: "Canto baixo" },
      { key: "high_corners", label: "Canto alto" },
      { key: "near_post", label: "Primeiro pau" },
      { key: "far_post", label: "Segundo pau" },
      { key: "finesse", label: "Finesse / colocada" },
      { key: "power_center", label: "Chute forte no meio" },
      { key: "long_shots", label: "Chute de fora" },
      { key: "headers", label: "Cabeceio" },
      { key: "chip", label: "Cavadinha" },
      { key: "one_v_one", label: "Mano a mano" },
      { key: "crosses", label: "Cruzamento" },
      { key: "rebounds", label: "Dá rebote" },
      { key: "rushes_out", label: "Sai muito do gol" },
    ],
  },
  {
    key: "set_pieces",
    label: "Bola parada",
    tags: [
      { key: "short_corners", label: "Escanteio curto" },
      { key: "dangerous_corners", label: "Perigoso no escanteio" },
      { key: "dangerous_fk", label: "Falta direta perigosa" },
      { key: "weak_defending_sp", label: "Defende mal bola parada" },
    ],
  },
  {
    key: "penalties",
    label: "Pênaltis",
    tags: [
      { key: "gk_dives_early", label: "Goleiro escolhe o canto cedo" },
      { key: "gk_stays", label: "Goleiro fica no meio" },
      { key: "taker_same_side", label: "Cobrador repete o canto" },
      { key: "taker_chips", label: "Cobra de cavadinha" },
    ],
  },
  {
    key: "behaviour",
    label: "Comportamento",
    tags: [
      { key: "organized", label: "Organizado" },
      { key: "disorganized", label: "Desorganizado" },
      { key: "strong_start", label: "Começa forte e cai" },
      { key: "strong_finish", label: "Cresce no fim" },
      { key: "tilts", label: "Desequilibra quando leva gol" },
      { key: "quits", label: "Abandona quando perde" },
      { key: "dirty", label: "Jogo sujo / muito cartão" },
      { key: "time_wasting", label: "Faz cera" },
    ],
  },
];

const TAG_LABELS = new Map<string, { group: string; label: string }>(
  TAG_GROUPS.flatMap((g) => g.tags.map((t): [string, { group: string; label: string }] => [`${g.key}.${t.key}`, { group: g.label, label: t.label }])),
);

export const ALL_TAG_IDS: ReadonlySet<string> = new Set(TAG_LABELS.keys());

export function tagLabel(id: string) {
  return TAG_LABELS.get(id) ?? { group: "Outros", label: id };
}

export const labelOf = <T extends { key: string; label: string }>(list: readonly T[], key: string | null) =>
  list.find((x) => x.key === key)?.label ?? null;
