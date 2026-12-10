"use client";

import { useState, useTransition, type MouseEvent } from "react";
import { addGoalEvent, removeGoalEvent } from "../actions";
import {
  DIVE_LABELS,
  EVENT_TYPES,
  GOAL_H,
  GOAL_W,
  GROUND_Y,
  OUTCOME_LABELS,
  PAD_X,
  VIEW_H,
  VIEW_W,
  fromSvg,
  insideFrame,
  toSvg,
  zoneLabel,
  type GkDive,
  type GoalEvent,
} from "@/lib/goal";

type TypeKey = (typeof EVENT_TYPES)[number]["key"];

// Click where the ball went in. Each click is saved right away; the list below lets you undo.
// In dev without Supabase (`demo`), clicks only change local state.
export function GoalPlacement({
  matchId,
  initial,
  goalsFor,
  goalsAgainst,
  demo = false,
}: {
  matchId: string;
  initial: GoalEvent[];
  goalsFor: number | null;
  goalsAgainst: number | null;
  demo?: boolean;
}) {
  const [events, setEvents] = useState(initial);
  const [type, setType] = useState<TypeKey>("goal-for");
  const [saved, setSaved] = useState(false); // penalty inside the frame: goal (default) or saved
  const [dive, setDive] = useState<GkDive | "">("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const current = EVENT_TYPES.find((t) => t.key === type)!;
  const isPenalty = current.kind === "penalty";

  function place(e: MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const { x, y } = fromSvg(
      ((e.clientX - rect.left) / rect.width) * VIEW_W,
      ((e.clientY - rect.top) / rect.height) * VIEW_H,
    );
    if (!isPenalty && !insideFrame(x, y)) {
      setError("Gol tem que ser dentro da trave.");
      return;
    }
    const draft: GoalEvent = {
      id: `tmp-${Date.now()}`,
      kind: current.kind,
      side: current.side,
      x,
      y,
      outcome: isPenalty ? (insideFrame(x, y) ? (saved ? "saved" : "goal") : "missed") : null,
      gk_dive: isPenalty && current.side === "for" && dive ? dive : null,
    };
    setError(null);
    setEvents((list) => [...list, draft]);
    if (demo) return;
    startTransition(async () => {
      const res = await addGoalEvent({
        matchId,
        kind: draft.kind,
        side: draft.side,
        x,
        y,
        outcome: draft.outcome,
        gkDive: draft.gk_dive,
      });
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

  return (
    <div className="stack">
      <div className="field-row goal-types" role="radiogroup" aria-label="O que marcar">
        {EVENT_TYPES.map((t) => (
          <span key={t.key} className="field-row">
            <input
              type="radio"
              id={`gt-${t.key}`}
              name="goal-type"
              checked={type === t.key}
              onChange={() => setType(t.key)}
            />
            <label htmlFor={`gt-${t.key}`}>
              <Marker kind={t.kind} side={t.side} outcome={t.kind === "penalty" ? "goal" : null} inline />
              {t.label}
            </label>
          </span>
        ))}
      </div>

      {/* Always rendered so the goal doesn't jump when the type changes. */}
      <div className="field-row goal-options">
        {isPenalty && (
          <>
          <input type="checkbox" id="pen-saved" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          <label htmlFor="pen-saved">Goleiro defendeu</label>
          {current.side === "for" && (
            <>
              <span className="muted">· Goleiro deles pulou:</span>
              {(["", "left", "center", "right"] as const).map((d) => (
                <span key={d || "none"} className="field-row">
                  <input type="radio" id={`dive-${d || "none"}`} name="dive" checked={dive === d} onChange={() => setDive(d)} />
                  <label htmlFor={`dive-${d || "none"}`}>{d ? DIVE_LABELS[d] : "?"}</label>
                </span>
              ))}
            </>
          )}
          </>
        )}
      </div>

      <p className="muted">
        Clique onde a bola foi, visto de trás de quem chutou.
        {isPenalty && " Fora da trave conta como pênalti perdido."}
      </p>

      <svg
        className="goal-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        onClick={place}
        role="img"
        aria-label="Gol: clique para marcar"
      >
        <rect x={0} y={0} width={VIEW_W} height={VIEW_H} className="goal-sky" />
        <rect x={0} y={GROUND_Y} width={VIEW_W} height={VIEW_H - GROUND_Y} className="goal-grass" />
        <rect x={PAD_X} y={GROUND_Y - GOAL_H} width={GOAL_W} height={GOAL_H} className="goal-net" />
        {[1, 2].map((i) => (
          <line key={`v${i}`} x1={PAD_X + (GOAL_W * i) / 3} x2={PAD_X + (GOAL_W * i) / 3} y1={GROUND_Y - GOAL_H} y2={GROUND_Y} className="goal-grid" />
        ))}
        <line x1={PAD_X} x2={PAD_X + GOAL_W} y1={GROUND_Y - GOAL_H / 2} y2={GROUND_Y - GOAL_H / 2} className="goal-grid" />
        <path
          d={`M ${PAD_X} ${GROUND_Y} V ${GROUND_Y - GOAL_H} H ${PAD_X + GOAL_W} V ${GROUND_Y}`}
          className="goal-frame"
        />
        {events.map((ev) => {
          const { cx, cy } = toSvg(ev.x, ev.y);
          return (
            <g key={ev.id} transform={`translate(${cx} ${cy})`}>
              <Marker kind={ev.kind} side={ev.side} outcome={ev.outcome} />
            </g>
          );
        })}
      </svg>

      <div className="field-row">
        <span className="muted">
          Marcados: gols {count("goal", "for")}
          {goalsFor != null && ` de ${goalsFor}`} x {count("goal", "against")}
          {goalsAgainst != null && ` de ${goalsAgainst}`} · pênaltis {count("penalty", "for")} x {count("penalty", "against")}
        </span>
        {pending && <span className="muted">Salvando...</span>}
        {error && <span className="error-text">{error}</span>}
      </div>

      {events.length > 0 && (
        <ul className="tree-view goal-list">
          {events.map((ev, i) => (
            <li key={ev.id}>
              {i + 1}. {EVENT_TYPES.find((t) => t.kind === ev.kind && t.side === ev.side)?.label}: {zoneLabel(ev.x, ev.y)}
              {ev.outcome && ev.outcome !== "goal" && ` (${OUTCOME_LABELS[ev.outcome]})`}
              {ev.gk_dive && `, goleiro: ${DIVE_LABELS[ev.gk_dive]}`}{" "}
              <button type="button" className="link-button" onClick={() => remove(ev)}>
                remover
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Circle = open-play goal, square = penalty. Green = Armelin, red = opponent.
// Saved penalty is hollow; missed penalty is a cross.
function Marker({
  kind,
  side,
  outcome,
  inline = false,
}: {
  kind: string;
  side: string;
  outcome: string | null;
  inline?: boolean;
}) {
  const cls = `marker marker-${side}`;
  const shape =
    outcome === "missed" ? (
      <path d="M -6 -6 L 6 6 M -6 6 L 6 -6" className={`${cls} marker-cross`} />
    ) : kind === "penalty" ? (
      <rect x={-6} y={-6} width={12} height={12} className={`${cls}${outcome === "saved" ? " marker-hollow" : ""}`} />
    ) : (
      <circle r={6} className={cls} />
    );
  if (!inline) return shape;
  return (
    <svg width={14} height={14} viewBox="-8 -8 16 16" className="marker-inline" aria-hidden="true">
      {shape}
    </svg>
  );
}
