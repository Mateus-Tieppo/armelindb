import { KeeperIcon } from "./GoalMarks";
import {
  GOAL_H,
  GOAL_W,
  GROUND_Y,
  OUTCOME_LABELS,
  PAD_X,
  VIEW_H,
  VIEW_W,
  insideFrame,
  keeperPoint,
  toSvg,
  zoneLabel,
  type GoalEvent,
} from "@/lib/goal";

// Goal heatmap: the frame is split into a fine grid of square cells, shaded by how many points fall in each
// (one blue ramp, darkest = the busiest cell), with every exact spot drawn on top. Faint dashed lines mark the
// thirds and the half, the zones the match page names ("baixo, esquerda"). Hover a cell or a spot for details.
//   mode "shots":  where the ball went. Misses (penalties outside the frame) are grey crosses.
//   mode "keeper": where the keeper went on penalties (a save counts as the keeper at the ball).

const COLS = 15;
const ROWS = 5; // 300 x 100 frame -> 20 x 20 cells
const RAMP = ["#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac"]; // light -> dark

type Point = { x: number; y: number; ev: GoalEvent };

function cellOf(p: { x: number; y: number }) {
  const col = Math.min(COLS - 1, Math.max(0, Math.floor(p.x * COLS)));
  const row = Math.min(ROWS - 1, Math.max(0, Math.floor((1 - p.y) * ROWS))); // row 0 is the top of the goal
  return row * COLS + col;
}

export function GoalHeatmap({
  events,
  mode = "shots",
  label,
}: {
  events: GoalEvent[];
  mode?: "shots" | "keeper";
  label: string;
}) {
  const points: Point[] =
    mode === "keeper"
      ? events.flatMap((ev) => {
          const k = keeperPoint(ev);
          return k ? [{ ...k, ev }] : [];
        })
      : events.map((ev) => ({ x: ev.x, y: ev.y, ev }));
  const inFrame = points.filter((p) => insideFrame(p.x, p.y));
  const outside = points.filter((p) => !insideFrame(p.x, p.y));

  const cells = Array.from({ length: COLS * ROWS }, () => 0);
  for (const p of inFrame) cells[cellOf(p)]++;
  const max = Math.max(1, ...cells);
  const size = GOAL_W / COLS;
  const top = GROUND_Y - GOAL_H;
  const noun = mode === "keeper" ? "vez(es)" : events[0]?.kind === "penalty" ? "cobrança(s)" : "gol(s)";

  return (
    <svg className="heatmap-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={label}>
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="goal-sky" />
      <rect x={0} y={GROUND_Y} width={VIEW_W} height={VIEW_H - GROUND_Y} className="goal-grass" />
      <rect x={PAD_X} y={top} width={GOAL_W} height={GOAL_H} className="goal-net" />

      {cells.map((n, i) => {
        if (n === 0) return null;
        const col = i % COLS;
        const row = Math.floor(i / COLS);
        const step = Math.min(RAMP.length - 1, Math.ceil((n / max) * RAMP.length) - 1);
        const share = Math.round((n / inFrame.length) * 100);
        const where = zoneLabel((col + 0.5) / COLS, 1 - (row + 0.5) / ROWS);
        return (
          <rect
            key={i}
            x={PAD_X + col * size + 1}
            y={top + row * size + 1}
            width={size - 2}
            height={size - 2}
            rx={2}
            fill={RAMP[step]}
          >
            <title>{`${where}: ${n} ${noun} (${share}%)`}</title>
          </rect>
        );
      })}

      {/* Thirds and half, as reference for "esquerda / meio / direita" and "alto / baixo". */}
      {[1, 2].map((i) => (
        <line key={i} x1={PAD_X + (GOAL_W * i) / 3} x2={PAD_X + (GOAL_W * i) / 3} y1={top} y2={GROUND_Y} className="heat-thirds" />
      ))}
      <line x1={PAD_X} x2={PAD_X + GOAL_W} y1={top + GOAL_H / 2} y2={top + GOAL_H / 2} className="heat-thirds" />
      <path d={`M ${PAD_X} ${GROUND_Y} V ${top} H ${PAD_X + GOAL_W} V ${GROUND_Y}`} className="goal-frame" />

      {mode === "keeper"
        ? points.map(({ x, y, ev }) => {
            const { cx, cy } = toSvg(x, y);
            return (
              <g key={ev.id} transform={`translate(${cx} ${cy}) scale(0.8)`}>
                <title>{`Goleiro: ${zoneLabel(x, y)} · ${ev.outcome ? OUTCOME_LABELS[ev.outcome] : ""}`}</title>
                <KeeperIcon />
              </g>
            );
          })
        : (
          <>
            {inFrame.map(({ x, y, ev }) => {
              const { cx, cy } = toSvg(x, y);
              const saved = ev.outcome === "saved";
              return (
                <circle key={ev.id} cx={cx} cy={cy} r={4} className={saved ? "heat-dot heat-dot-saved" : "heat-dot"}>
                  <title>{`${zoneLabel(x, y)} · ${saved ? "defendido" : "gol"}`}</title>
                </circle>
              );
            })}
            {outside.map(({ x, y, ev }) => {
              const { cx, cy } = toSvg(x, y);
              return (
                <path key={ev.id} d={`M ${cx - 5} ${cy - 5} L ${cx + 5} ${cy + 5} M ${cx - 5} ${cy + 5} L ${cx + 5} ${cy - 5}`} className="heat-miss">
                  <title>{`Pra fora (${zoneLabel(x, y)})`}</title>
                </path>
              );
            })}
          </>
        )}
    </svg>
  );
}

// Small legend for the ramp and the marks, shown once per page.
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
      goleiro
    </span>
  );
}
