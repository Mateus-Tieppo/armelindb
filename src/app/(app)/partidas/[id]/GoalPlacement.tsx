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
  toSvg,
  zoneLabel,
  type GoalEvent,
} from "@/lib/goal";

type TypeKey = (typeof EVENT_TYPES)[number]["key"];
type Point = { x: number; y: number };

// One tab per kind of event (our goals, their goals, our penalties, their penalties); each tab's goal shows only
// its own marks. Each event is saved right away; the list below the goal undoes.
// Penalties: tick "Goleiro defendeu" and click where he saved it (one click: keeper and ball on one spot), or
// click the shot and then where the keeper went (shown as a keeper icon). In dev without Supabase (`demo`), clicks only change local state.
// Goals and penalties: "Somar no placar" (ticked by default) also adds the goal to the score; for a penalty only
// when it went in (untick it for a shootout). The +1 buttons in the score row open
// the matching goal tab here with it unticked, since that goal is already counted.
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
  const [type, setType] = useState<TypeKey>("goal-for");
  const [addToScore, setAddToScore] = useState(true);
  const [fromButton, setFromButton] = useState(false); // opened by +1: this goal is already in the score
  const rootRef = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  const [pendingShot, setPendingShot] = useState<Point | null>(null); // penalty shot waiting for the keeper click
  const [error, setError] = useState<string | null>(null);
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
      setType(side === "for" ? "goal-for" : "goal-against");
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
    return fromSvg(((e.clientX - rect.left) / rect.width) * VIEW_W, ((e.clientY - rect.top) / rect.height) * VIEW_H);
  }

  function click(e: MouseEvent<SVGSVGElement>) {
    const p = pointFrom(e);
    setError(null);
    if (!isPenalty) {
      if (!insideFrame(p.x, p.y)) return setError("Gol tem que ser dentro da trave.");
      return save(p, null);
    }
    if (pendingShot) return save(pendingShot, p); // second click: the keeper
    if (saved && insideFrame(p.x, p.y)) return save(p, p); // saved: the keeper was where the ball was
    setPendingShot(p);
  }

  function save(shot: Point, gk: Point | null) {
    const isSaved = isPenalty && saved && insideFrame(shot.x, shot.y);
    const draft: GoalEvent = {
      id: `tmp-${++tmpId.current}`,
      kind: current.kind,
      side: current.side,
      x: shot.x,
      y: shot.y,
      outcome: isPenalty ? (insideFrame(shot.x, shot.y) ? (isSaved ? "saved" : "goal") : "missed") : null,
      gk_x: gk?.x ?? null,
      gk_y: gk?.y ?? null,
    };
    setPendingShot(null);
    setSaved(false);
    if (addToScore && !score.linked && (!isPenalty || draft.outcome === "goal")) score.bump(current.side, 1);
    setAddToScore(true);
    setFromButton(false);
    setEvents((list) => [...list, draft]);
    if (demo) return;
    startTransition(async () => {
      const res = await addGoalEvent({ matchId, kind: draft.kind, side: draft.side, x: shot.x, y: shot.y, saved: isSaved, gk });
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
  const scoreHint = (side: "for" | "against") => {
    const total = side === "for" ? score.gf : score.ga;
    return total == null ? "" : ` de ${total}`;
  };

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
            <InlineMark kind={t.kind} side={t.side} outcome={t.kind === "penalty" ? "goal" : null} />
            {t.label} ({count(t.kind, t.side)})
          </button>
        ))}
      </menu>

      <div className="window" role="tabpanel" id="goal-panel">
        <div className="window-body stack">
          {/* Fixed height so the goal doesn't move between tabs and steps. */}
          <div className="goal-instructions">
            {!isPenalty && (
              <div className="field-row goal-options">
                {fromButton ? <b>Clique onde a bola entrou.</b> : <span>Clique onde a bola entrou.</span>}
                {!score.linked && (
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
                    <label htmlFor="add-to-score">Somar no placar</label>
                    {fromButton && <span className="muted">(já somado pelo +1)</span>}
                  </>
                )}
                <span className="muted">
                  Marcados: {count(current.kind, current.side)}
                  {scoreHint(current.side)}.
                </span>
              </div>
            )}
            {isPenalty && !pendingShot && (
              <div className="field-row goal-options">
                <input type="checkbox" id="pen-saved" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
                <label htmlFor="pen-saved">Goleiro defendeu</label>
                {!score.linked && !saved && (
                  <>
                    <input type="checkbox" id="pen-add-to-score" checked={addToScore} onChange={(e) => setAddToScore(e.target.checked)} />
                    <label htmlFor="pen-add-to-score" title="Só conta se for gol. Desmarque na disputa de pênaltis.">
                      Somar no placar
                    </label>
                  </>
                )}
                <span className="muted">
                  · {saved ? "Clique onde o goleiro defendeu." : "1º clique: onde a bola foi (fora da trave = perdido)."}
                </span>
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

          <svg
            className="goal-svg"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            onClick={click}
            role="img"
            aria-label={`${current.label}: clique para marcar`}
          >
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
          </svg>

          <div className="field-row">
            {pending && <span className="muted">Salvando...</span>}
            {error && <span className="error-text">{error}</span>}
          </div>

          {shown.length > 0 && (
            <ul className="tree-view goal-list">
              {shown.map((ev, i) => (
                <li key={ev.id}>
                  {i + 1}. {zoneLabel(ev.x, ev.y)}
                  {ev.outcome && ev.outcome !== "goal" && ` (${OUTCOME_LABELS[ev.outcome]})`}
                  {keeperText(ev)}{" "}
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

function keeperText(ev: GoalEvent) {
  const k = keeperPoint(ev);
  return k ? `, goleiro foi: ${GK_SIDE_LABELS[gkSide(k.x)]}` : "";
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
