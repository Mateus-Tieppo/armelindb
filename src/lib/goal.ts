// Goal-frame geometry shared by the match page (placing) and the opponent page (heatmaps).
// Coordinates are normalized, seen from behind the shooter: x 0 = left post .. 1 = right post,
// y 0 = ground .. 1 = crossbar. Shots that miss can land a little outside (see the SQL checks).

// "shot" = open play (every shot, not only goals), "penalty" = a penalty kick.
export type GoalKind = "shot" | "penalty";
export type GoalSide = "for" | "against";
export type ShotOutcome = "goal" | "saved" | "missed";

export type GoalEvent = {
  id: string;
  kind: GoalKind;
  side: GoalSide;
  x: number;
  y: number;
  outcome: ShotOutcome;
  // Penalties only: where the goalkeeper went, same coordinates as the shot. Null when unknown. Read it through
  // keeperPoint(): for a save the keeper is at the ball, whatever is stored here.
  gk_x: number | null;
  gk_y: number | null;
};

export const X_MIN = -0.2;
export const X_MAX = 1.2;
export const Y_MAX = 1.4;

// SVG drawing: the frame is 300 x 100 units (about the real 7.32 m x 2.44 m ratio) with room around it.
export const GOAL_W = 300;
export const GOAL_H = 100;
export const PAD_X = -X_MIN * GOAL_W; // 60
export const GROUND_Y = Y_MAX * GOAL_H; // 140
export const VIEW_W = (X_MAX - X_MIN) * GOAL_W; // 420
export const VIEW_H = GROUND_Y + 12;

export const toSvg = (x: number, y: number) => ({ cx: PAD_X + x * GOAL_W, cy: GROUND_Y - y * GOAL_H });

export function fromSvg(sx: number, sy: number) {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    x: round(clamp((sx - PAD_X) / GOAL_W, X_MIN, X_MAX)),
    y: round(clamp((GROUND_Y - sy) / GOAL_H, 0, Y_MAX)),
  };
}

export const insideFrame = (x: number, y: number) => x >= 0 && x <= 1 && y <= 1;

// Short pt-BR description, e.g. "baixo, esquerda".
export function zoneLabel(x: number, y: number) {
  if (!insideFrame(x, y)) return y > 1 ? "por cima" : x < 0 ? "fora, à esquerda" : "fora, à direita";
  const h = x < 1 / 3 ? "esquerda" : x > 2 / 3 ? "direita" : "meio";
  const v = y < 0.5 ? "baixo" : "alto";
  return `${v}, ${h}`;
}

export const EVENT_TYPES = [
  { key: "shot-for", kind: "shot", side: "for", label: "Chute nosso" },
  { key: "shot-against", kind: "shot", side: "against", label: "Chute deles" },
  { key: "penalty-for", kind: "penalty", side: "for", label: "Pênalti nosso" },
  { key: "penalty-against", kind: "penalty", side: "against", label: "Pênalti deles" },
] as const satisfies readonly { key: string; kind: GoalKind; side: GoalSide; label: string }[];

export const OUTCOME_LABELS: Record<ShotOutcome, string> = { goal: "gol", saved: "defendido", missed: "pra fora" };

// Outside the frame is a miss; inside, a goal unless the keeper saved it.
export const shotOutcome = (x: number, y: number, saved: boolean): ShotOutcome =>
  insideFrame(x, y) ? (saved ? "saved" : "goal") : "missed";

// Which third the keeper went to, from the shooter's view.
export type GkSide = "left" | "center" | "right";
export const GK_SIDE_LABELS: Record<GkSide, string> = { left: "esquerda", center: "meio", right: "direita" };
export const gkSide = (x: number): GkSide => (x < 1 / 3 ? "left" : x > 2 / 3 ? "right" : "center");

// Where the keeper went on a penalty, if known (open-play shots have no keeper position). A save always means the
// keeper was where the ball was: older saves can hold another spot (null, or a left/middle/right guess converted
// from the old "Goleiro pulou").
export function keeperPoint(e: GoalEvent): { x: number; y: number } | null {
  if (e.kind !== "penalty") return null;
  if (e.outcome === "saved") return { x: e.x, y: e.y };
  if (e.gk_x != null && e.gk_y != null) return { x: e.gk_x, y: e.gk_y };
  return null;
}
