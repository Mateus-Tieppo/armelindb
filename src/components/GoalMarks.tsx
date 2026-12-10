// SVG marks shared by the goal placement (match page) and the heatmaps (team and match pages).
// Drawn around (0, 0): wrap them in <g transform="translate(x y)">.

// Circle = open-play shot, square = penalty. Green = Armelin shooting, red = opponent shooting.
// Goal is filled, saved is hollow, missed is a cross.
export function ShotMarker({ kind, side, outcome }: { kind: string; side: string; outcome: string | null }) {
  const cls = `marker marker-${side}`;
  if (outcome === "missed") return <path d="M -6 -6 L 6 6 M -6 6 L 6 -6" className={`${cls} marker-cross`} />;
  const hollow = outcome === "saved" ? " marker-hollow" : "";
  if (kind === "penalty") return <rect x={-6} y={-6} width={12} height={12} className={cls + hollow} />;
  return <circle r={6} className={cls + hollow} />;
}

// Small goalkeeper figure (yellow kit), where the keeper went on a penalty.
export function KeeperIcon({ dim = false }: { dim?: boolean }) {
  return (
    <g className={dim ? "keeper keeper-dim" : "keeper"}>
      <circle cy={-9} r={3.5} />
      <path d="M -9 -6 L -4 -3 L -4 7 L 4 7 L 4 -3 L 9 -6 L 10 -3 L 5 1 L 5 8 L -5 8 L -5 1 L -10 -3 Z" />
    </g>
  );
}

// Legend-sized version of a shot marker, for labels and tabs.
export function InlineMark({ kind, side, outcome = null }: { kind: string; side: string; outcome?: string | null }) {
  return (
    <svg width={14} height={14} viewBox="-8 -8 16 16" className="marker-inline" aria-hidden="true">
      <ShotMarker kind={kind} side={side} outcome={outcome} />
    </svg>
  );
}

export function InlineKeeper() {
  return (
    <svg width={16} height={16} viewBox="-11 -13 22 22" className="marker-inline" aria-hidden="true">
      <KeeperIcon />
    </svg>
  );
}
