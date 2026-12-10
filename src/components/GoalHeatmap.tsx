import { KeeperIcon } from "./GoalMarks";
import {
  GK_SIDE_LABELS,
  gkSide,
  GOAL_H,
  GOAL_W,
  GROUND_Y,
  PAD_X,
  VIEW_H,
  VIEW_W,
  insideFrame,
  toSvg,
  type GoalEvent,
} from "@/lib/goal";

// Goal heatmap: the frame is split into 3 x 2 zones (left/middle/right x low/high, the same words the match
// page uses), shaded by share of shots on one blue ramp, with each exact spot drawn on top. Misses
// (penalties outside the frame) are grey crosses. Hover a zone or a spot for the numbers.

const COLS = 3;
const ROWS = 2;
const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac"]; // light -> dark
const H_LABEL = ["esquerda", "meio", "direita"];
const V_LABEL = ["alto", "baixo"]; // row 0 is the top of the goal

function zoneOf(e: GoalEvent) {
  const col = Math.min(COLS - 1, Math.floor(e.x * COLS));
  const row = e.y >= 0.5 ? 0 : 1;
  return row * COLS + col;
}

function describe(events: GoalEvent[], penalty: boolean) {
  if (!penalty) return `${events.length} gol(s)`;
  const goals = events.filter((e) => e.outcome === "goal").length;
  const saved = events.filter((e) => e.outcome === "saved").length;
  return `${events.length} cobrança(s): ${goals} gol(s)${saved ? `, ${saved} defendida(s)` : ""}`;
}

export function GoalHeatmap({ events, penalty = false, label }: { events: GoalEvent[]; penalty?: boolean; label: string }) {
  const onTarget = events.filter((e) => insideFrame(e.x, e.y));
  const missed = events.filter((e) => !insideFrame(e.x, e.y));
  const zones = Array.from({ length: COLS * ROWS }, () => [] as GoalEvent[]);
  for (const e of onTarget) zones[zoneOf(e)].push(e);
  const max = Math.max(1, ...zones.map((z) => z.length));
  const cellW = GOAL_W / COLS;
  const cellH = GOAL_H / ROWS;
  const top = GROUND_Y - GOAL_H;

  return (
    <svg className="heatmap-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={label}>
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="goal-sky" />
      <rect x={0} y={GROUND_Y} width={VIEW_W} height={VIEW_H - GROUND_Y} className="goal-grass" />
      <rect x={PAD_X} y={top} width={GOAL_W} height={GOAL_H} className="goal-net" />

      {zones.map((z, i) => {
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const step = z.length === 0 ? -1 : Math.min(RAMP.length - 1, Math.ceil((z.length / max) * RAMP.length) - 1);
        const share = onTarget.length ? Math.round((z.length / onTarget.length) * 100) : 0;
        return (
          <g key={i}>
            <rect
              x={PAD_X + col * cellW + 1}
              y={top + row * cellH + 1}
              width={cellW - 2}
              height={cellH - 2}
              rx={2}
              fill={step < 0 ? "transparent" : RAMP[step]}
            >
              <title>{`${V_LABEL[row]}, ${H_LABEL[col]}: ${describe(z, penalty)} (${share}%)`}</title>
            </rect>
            {z.length > 0 && (
              <text
                x={PAD_X + col * cellW + 7}
                y={top + row * cellH + 16}
                className={step >= 3 ? "heat-count heat-count-dark" : "heat-count"}
              >
                {z.length}
              </text>
            )}
          </g>
        );
      })}

      <path d={`M ${PAD_X} ${GROUND_Y} V ${top} H ${PAD_X + GOAL_W} V ${GROUND_Y}`} className="goal-frame" />

      {onTarget.map((e) => {
        const { cx, cy } = toSvg(e.x, e.y);
        return (
          <circle key={e.id} cx={cx} cy={cy} r={4} className={e.outcome === "saved" ? "heat-dot heat-dot-saved" : "heat-dot"}>
            <title>{e.outcome === "saved" ? "Defendido" : "Gol"}</title>
          </circle>
        );
      })}
      {missed.map((e) => {
        const { cx, cy } = toSvg(e.x, e.y);
        return (
          <path key={e.id} d={`M ${cx - 5} ${cy - 5} L ${cx + 5} ${cy + 5} M ${cx - 5} ${cy + 5} L ${cx + 5} ${cy - 5}`} className="heat-miss">
            <title>Pra fora</title>
          </path>
        );
      })}
      {/* Where the keeper went on each penalty (drawn last, on top). */}
      {events
        .filter((e) => e.gk_x != null && e.gk_y != null)
        .map((e) => {
          const { cx, cy } = toSvg(e.gk_x!, e.gk_y!);
          return (
            <g key={`gk-${e.id}`} transform={`translate(${cx} ${cy}) scale(0.85)`}>
              <title>{`Goleiro foi: ${GK_SIDE_LABELS[gkSide(e.gk_x!)]}`}</title>
              <KeeperIcon dim />
            </g>
          );
        })}
    </svg>
  );
}

// Small legend for the ramp, shown once per page.
export function HeatmapLegend() {
  return (
    <span className="heat-legend muted">
      menos
      {RAMP.map((c) => (
        <span key={c} className="heat-legend-swatch" style={{ background: c }} />
      ))}
      mais · ○ gol · ● defendido · ✕ pra fora ·
      <svg width={14} height={14} viewBox="-11 -13 22 22" className="marker-inline" aria-hidden="true">
        <KeeperIcon />
      </svg>
      onde o goleiro foi
    </span>
  );
}
