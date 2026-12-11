"use client";

import { useEffect, useRef, useState, useTransition, type MouseEvent } from "react";
import { addGoalEvent, removeGoalEvent } from "../actions";
import { useMatchScore, type ScoreSide } from "./MatchScore";
import { InlineKeeper, InlineMark, KeeperIcon, ShotMarker } from "@/components/GoalMarks";
import {
  EVENT_TYPES,
  GK_SIDE_LABELS,
  GOAL_H,
  GOAL_W,
  GROUND_Y,
  OUTCOME_LABELS,
  PAD_X,
  VIEW_H,
  VIEW_W,
  fromSvg,
  gkSide,
  insideFrame,
  keeperPoint,
  shotOutcome,
  toSvg,
  zoneLabel,
  type GoalEvent,
} from "@/lib/goal";

type TypeKey = (typeof EVENT_TYPES)[number]["key"];
type Point = { x: number; y: number };

// One tab per kind of event (our shots, their shots, our penalties, their penalties); each tab's goal shows only
// its own marks. Each event is saved right away; the list below the goal undoes.
// Shots and penalties: click where the ball went (outside the frame = missed); with "Goleiro defendeu" ticked the
// click is where the keeper saved it. Penalties not saved take a second click: where the keeper went (keeper icon).
// "Somar no placar" (ticked by default) adds the shot to the score when it is a goal (untick it for a shootout).
// "Visão do goleiro" mirrors the drawn goal so our keeper can click from his own view (facing the shooter); the
// stored coordinates stay as seen from behind the shooter, like the heatmaps.
// The +1 buttons in the score row open the matching shot tab here with it unticked, since that goal is already
// counted. In dev without Supabase (`demo`), clicks only change local state.
export function GoalPlacement({
  matchId,
  initial,
  demo = false,
}: {
  matchId: string;
  initial: GoalEvent[];
  demo?: boolean;
}) {
  const score = useMatchScore();
  const [events, setEvents] = useState(initial);
  const [type, setType] = useState<TypeKey>("shot-for");
  const [addToScore, setAddToScore] = useState(true);
  const [fromButton, setFromButton] = useState(false); // opened by +1: this goal is already in the score
  const rootRef = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  const [pendingShot, setPendingShot] = useState<Point | null>(null); // penalty shot waiting for the keeper click
  const [error, setError] = useState<string | null>(null);
  const [keeperView, setKeeperView] = useState(false); // goal mirrored: seen by the keeper, facing the shooter
  const shownX = (x: number) => (keeperView ? 1 - x : x); // for the pt-BR side labels
  const [pending, startTransition] = useTransition();
  const tmpId = useRef(0); // ids for marks not saved yet

  const current = EVENT_TYPES.find((t) => t.key === type)!;
  const isPenalty = current.kind === "penalty";
  const shown = events.filter((e) => e.kind === current.kind && e.side === current.side);

  function switchTab(key: TypeKey) {
    setType(key);
    setPendingShot(null);
    setSaved(false);
    setError(null);
    setAddToScore(true);
    setFromButton(false);
  }

  // +1 in the score row: open that side's goal tab and bring the goal into view.
  const { onPlaceRequest } = score;
  useEffect(() => {
    onPlaceRequest((side: ScoreSide) => {
      setType(side === "for" ? "shot-for" : "shot-against");
      setPendingShot(null);
      setSaved(false);
      setError(null);
      setAddToScore(false);
      setFromButton(true);
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => onPlaceRequest(null);
  }, [onPlaceRequest]);

  function pointFrom(e: MouseEvent<SVGSVGElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * VIEW_W;
    return fromSvg(keeperView ? VIEW_W - sx : sx, ((e.clientY - rect.top) / rect.height) * VIEW_H);
  }

  function click(e: MouseEvent<SVGSVGElement>) {
    const p = pointFrom(e);
    setError(null);
    if (!isPenalty) return save(p, null);
    if (pendingShot) return save(pendingShot, p); // second click: the keeper
    if (saved && insideFrame(p.x, p.y)) return save(p, p); // saved: the keeper was where the ball was
    setPendingShot(p);
  }

  function save(shot: Point, gk: Point | null) {
    const outcome = shotOutcome(shot.x, shot.y, saved);
    const draft: GoalEvent = {
      id: `tmp-${++tmpId.current}`,
      kind: current.kind,
      side: current.side,
      x: shot.x,
      y: shot.y,
      outcome,
      gk_x: gk?.x ?? null,
      gk_y: gk?.y ?? null,
    };
    setPendingShot(null);
    setSaved(false);
    if (addToScore && !score.linked && outcome === "goal") score.bump(current.side, 1);
    setAddToScore(true);
    setFromButton(false);
    setEvents((list) => [...list, draft]);
    if (demo) return;
    startTransition(async () => {
      const res = await addGoalEvent({ matchId, kind: draft.kind, side: draft.side, x: shot.x, y: shot.y, saved, gk });
      if (res.error || !res.id) {
        setError(res.error ?? "Erro ao salvar.");
        setEvents((list) => list.filter((ev) => ev.id !== draft.id));
      } else {
        setEvents((list) => list.map((ev) => (ev.id === draft.id ? { ...ev, id: res.id! } : ev)));
      }
    });
  }

  function remove(ev: GoalEvent) {
    setEvents((list) => list.filter((x) => x.id !== ev.id));
    if (demo || ev.id.startsWith("tmp-")) return;
    startTransition(async () => {
      const res = await removeGoalEvent(ev.id);
      if (res.error) {
        setError(res.error);
        setEvents((list) => [...list, ev]);
      }
    });
  }

  const count = (kind: string, side: string) => events.filter((e) => e.kind === kind && e.side === side).length;
  const goalsMarked = shown.filter((e) => e.outcome === "goal").length;
  const scoreTotal = current.side === "for" ? score.gf : score.ga;

  return (
    <div className="goal-tabs" ref={rootRef}>
      <menu role="tablist" aria-label="O que marcar">
        {EVENT_TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={type === t.key}
            aria-controls="goal-panel"
            onClick={() => switchTab(t.key)}
          >
            <InlineMark kind={t.kind} side={t.side} outcome="goal" />
            {t.label} ({count(t.kind, t.side)})
          </button>
        ))}
      </menu>

      <div className="window" role="tabpanel" id="goal-panel">
        <div className="window-body stack">
          {/* Fixed height so the goal doesn't move between tabs and steps. */}
          <div className="goal-instructions">
            {!pendingShot && (
              <div className="field-row goal-options">
                <input type="checkbox" id="shot-saved" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
                <label htmlFor="shot-saved">Goleiro defendeu</label>
                {!score.linked && !saved && (
                  <>
                    <input
                      type="checkbox"
                      id="add-to-score"
                      checked={addToScore}
                      onChange={(e) => {
                        setAddToScore(e.target.checked);
                        setFromButton(false);
                      }}
                    />
                    <label
                      htmlFor="add-to-score"
                      title={isPenalty ? "Só conta se for gol. Desmarque na disputa de pênaltis." : "Só conta se for gol."}
                    >
                      Somar no placar
                    </label>
                    {fromButton && <span className="muted">(já somado pelo +1)</span>}
                  </>
                )}
                <span className="muted">·</span>
                {fromButton && !saved ? (
                  <b>Clique onde a bola entrou.</b>
                ) : (
                  <span className="muted">
                    {saved
                      ? "Clique onde o goleiro defendeu."
                      : `${isPenalty ? "1º clique: onde" : "Clique onde"} a bola foi (fora da trave = pra fora).`}
                  </span>
                )}
                {!isPenalty && (
                  <span className="muted">
                    Gols marcados: {goalsMarked}
                    {scoreTotal == null ? "" : ` de ${scoreTotal}`}.
                  </span>
                )}
              </div>
            )}
            {isPenalty && pendingShot && (
              <div className="field-row goal-options">
                <InlineKeeper />
                <b>2º clique: onde o goleiro foi.</b>
                <button type="button" onClick={() => save(pendingShot, null)}>
                  Não sei
                </button>
                <button type="button" onClick={() => setPendingShot(null)}>
                  Cancelar
                </button>
              </div>
            )}
          </div>

          <div className="field-row">
            <button
              type="button"
              className="view-toggle"
              aria-pressed={keeperView}
              onClick={() => setKeeperView((v) => !v)}
              title="Inverte o gol para marcar do jeito que o goleiro viu (de frente para quem chutou). Salva igual."
            >
              <InlineKeeper />
              Visão do goleiro
            </button>
            <span className="muted">
              {keeperView ? "Gol visto pelo goleiro, de frente para quem chutou." : "Gol visto de trás de quem chutou."}
            </span>
          </div>

          <svg
            className="goal-svg"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            onClick={click}
            role="img"
            aria-label={`${current.label}: clique para marcar${keeperView ? " (visão do goleiro)" : ""}`}
          >
            {/* The drawing is symmetric around its middle, so mirroring it in place flips left and right. */}
            <g transform={keeperView ? `translate(${VIEW_W} 0) scale(-1 1)` : undefined}>
              <GoalBackground />
              {shown.map((ev) => (
                <EventMarks key={ev.id} ev={ev} />
              ))}
              {pendingShot && (
                <g transform={`translate(${toSvg(pendingShot.x, pendingShot.y).cx} ${toSvg(pendingShot.x, pendingShot.y).cy})`}>
                  <ShotMarker kind="penalty" side={current.side} outcome={insideFrame(pendingShot.x, pendingShot.y) ? "goal" : "missed"} />
                  <circle r={10} className="pending-ring" />
                </g>
              )}
            </g>
          </svg>

          <div className="field-row">
            {pending && <span className="muted">Salvando...</span>}
            {error && <span className="error-text">{error}</span>}
          </div>

          {shown.length > 0 && (
            <ul className="tree-view goal-list">
              {shown.map((ev, i) => (
                <li key={ev.id}>
                  {i + 1}. {zoneLabel(shownX(ev.x), ev.y)}
                  {ev.outcome && ev.outcome !== "goal" && ` (${OUTCOME_LABELS[ev.outcome]})`}
                  {keeperText(ev, shownX)}{" "}
                  <button type="button" className="link-button" onClick={() => remove(ev)}>
                    remover
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function GoalBackground() {
  return (
    <>
      <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="goal-sky" />
      <rect x={0} y={GROUND_Y} width={VIEW_W} height={VIEW_H - GROUND_Y} className="goal-grass" />
      <rect x={PAD_X} y={GROUND_Y - GOAL_H} width={GOAL_W} height={GOAL_H} className="goal-net" />
      {[1, 2].map((i) => (
        <line key={i} x1={PAD_X + (GOAL_W * i) / 3} x2={PAD_X + (GOAL_W * i) / 3} y1={GROUND_Y - GOAL_H} y2={GROUND_Y} className="goal-grid" />
      ))}
      <line x1={PAD_X} x2={PAD_X + GOAL_W} y1={GROUND_Y - GOAL_H / 2} y2={GROUND_Y - GOAL_H / 2} className="goal-grid" />
      <path d={`M ${PAD_X} ${GROUND_Y} V ${GROUND_Y - GOAL_H} H ${PAD_X + GOAL_W} V ${GROUND_Y}`} className="goal-frame" />
    </>
  );
}

// Side words follow the view on screen (mirrored in "Visão do goleiro").
function keeperText(ev: GoalEvent, shownX: (x: number) => number) {
  const k = keeperPoint(ev);
  return k ? `, goleiro foi: ${GK_SIDE_LABELS[gkSide(shownX(k.x))]}` : "";
}

// A shot, and for penalties the keeper with a dashed line to the ball.
function EventMarks({ ev }: { ev: GoalEvent }) {
  const shot = toSvg(ev.x, ev.y);
  const k = keeperPoint(ev);
  const gk = k ? toSvg(k.x, k.y) : null;
  const apart = gk != null && Math.hypot(gk.cx - shot.cx, gk.cy - shot.cy) > 1; // a save puts both on one spot
  return (
    <g>
      {gk && apart && <line x1={shot.cx} y1={shot.cy} x2={gk.cx} y2={gk.cy} className="keeper-link" />}
      {gk && (
        <g transform={`translate(${gk.cx} ${gk.cy})`}>
          <KeeperIcon />
        </g>
      )}
      <g transform={`translate(${shot.cx} ${shot.cy})`}>
        <ShotMarker kind={ev.kind} side={ev.side} outcome={ev.outcome} />
      </g>
    </g>
  );
}
