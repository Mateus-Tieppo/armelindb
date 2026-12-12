import { KeeperIcon } from "./GoalMarks";
import { HEAT_STOPS, heatImage } from "@/lib/heatImage";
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

// Goal heatmap: every point inside the frame spreads a small soft blob; the blobs add up, from see-through
// (nothing) to dark blue (several spots close together). Exact spots are drawn on top. Hovering one of the six
// zones (thirds x high/low, the words the match page uses) or a spot shows the numbers.
//   mode "shots":  where the ball went (goals and saves). Misses (outside the frame) are grey crosses.
//   mode "keeper": where the keeper went on penalties (a save counts as the keeper at the ball).

type Point = { x: number; y: number; ev: GoalEvent };

const ZONES = [0, 1, 2].flatMap((col) => [0, 1].map((row) => ({ col, row }))); // row 0 = high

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
  const top = GROUND_Y - GOAL_H;
  const noun = mode === "keeper" ? "vez(es)" : events[0]?.kind === "penalty" ? "cobrança(s)" : "chute(s)";

  return (
    <svg className="heatmap-svg" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={label}>
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="goal-sky" />
      <rect x={0} y={GROUND_Y} width={VIEW_W} height={VIEW_H - GROUND_Y} className="goal-grass" />
      <image
        href={heatImage(inFrame)}
        x={PAD_X}
        y={top}
        width={GOAL_W}
        height={GOAL_H}
        preserveAspectRatio="none"
        className="heat-image"
      />

      {/* Invisible zones, only for the hover numbers. */}
      {ZONES.map(({ col, row }) => {
        const n = inFrame.filter((p) => Math.min(2, Math.floor(p.x * 3)) === col && (p.y >= 0.5 ? 0 : 1) === row).length;
        const share = inFrame.length ? Math.round((n / inFrame.length) * 100) : 0;
        return (
          <rect key={`${col}-${row}`} x={PAD_X + (col * GOAL_W) / 3} y={top + (row * GOAL_H) / 2} width={GOAL_W / 3} height={GOAL_H / 2} fill="transparent">
            <title>{`${zoneLabel((col + 0.5) / 3, row === 0 ? 0.75 : 0.25)}: ${n} ${noun} (${share}%)`}</title>
          </rect>
        );
      })}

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

// Legend for the color scale and the marks, shown once per page.
export function HeatmapLegend() {
  const gradient = `linear-gradient(to right, ${HEAT_STOPS.map(([t, c]) => `${c} ${t * 100}%`).join(", ")})`; // t = 0 is white
  return (
    <span className="heat-legend muted">
      nada
      <span className="heat-legend-bar" style={{ background: gradient }} />
      mais · ○ gol · ● defendido · ✕ pra fora ·
      <svg width={14} height={14} viewBox="-11 -13 22 22" className="marker-inline" aria-hidden="true">
        <KeeperIcon />
      </svg>
      goleiro
    </span>
  );
}
