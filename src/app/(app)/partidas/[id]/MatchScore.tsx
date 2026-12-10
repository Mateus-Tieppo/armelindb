"use client";

import { createContext, useCallback, useContext, useRef, useState, useTransition, type ReactNode } from "react";
import { setScore } from "../actions";

// The match score, shared by the form (score row, +1/− buttons) and the goal panel (marking a goal can add it to
// the score). The +1 buttons also ask the goal panel to open that side's goal tab, so the goal can be placed.

export type ScoreSide = "for" | "against";
type Score = { gf: number | null; ga: number | null };

type MatchScore = Score & {
  linked: boolean; // EA data linked: EA's score wins, nothing here changes it
  pending: boolean;
  message: { error?: string; saved?: boolean } | null;
  setTyped: (side: ScoreSide, value: number | null) => void; // typing in the boxes (saved with "Salvar")
  bump: (side: ScoreSide, delta: 1 | -1) => void; // saved right away
  requestPlace: (side: ScoreSide) => void; // +1 clicked: open that goal tab (the goal is already counted)
  onPlaceRequest: (handler: ((side: ScoreSide) => void) | null) => void;
};

const Ctx = createContext<MatchScore | null>(null);

export function useMatchScore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useMatchScore needs <MatchScoreProvider>");
  return ctx;
}

export function MatchScoreProvider({
  matchId,
  initial,
  linked,
  demo = false,
  children,
}: {
  matchId: string;
  initial: Score;
  linked: boolean;
  demo?: boolean;
  children: ReactNode;
}) {
  const [score, setScoreState] = useState<Score>(initial);
  const latest = useRef(score); // bumps can come from two components in a row; always start from the newest
  const [message, setMessage] = useState<MatchScore["message"]>(null);
  const [pending, startTransition] = useTransition();
  const placeHandler = useRef<((side: ScoreSide) => void) | null>(null);

  const update = useCallback((next: Score) => {
    latest.current = next;
    setScoreState(next);
  }, []);

  const setTyped = useCallback(
    (side: ScoreSide, value: number | null) => update({ ...latest.current, [side === "for" ? "gf" : "ga"]: value }),
    [update],
  );

  // An empty score counts as 0 x 0 on the first click.
  const bump = useCallback(
    (side: ScoreSide, delta: 1 | -1) => {
      if (linked) return;
      const next = { gf: latest.current.gf ?? 0, ga: latest.current.ga ?? 0 };
      const key = side === "for" ? "gf" : "ga";
      next[key] = Math.min(99, Math.max(0, next[key] + delta));
      update(next);
      setMessage(null);
      if (demo) return;
      startTransition(async () => {
        const res = await setScore(matchId, next.gf, next.ga);
        setMessage(res.error ? { error: res.error } : { saved: true });
      });
    },
    [demo, linked, matchId, update],
  );

  const requestPlace = useCallback((side: ScoreSide) => placeHandler.current?.(side), []);
  const onPlaceRequest = useCallback((handler: ((side: ScoreSide) => void) | null) => {
    placeHandler.current = handler;
  }, []);

  return (
    <Ctx.Provider value={{ ...score, linked, pending, message, setTyped, bump, requestPlace, onPlaceRequest }}>
      {children}
    </Ctx.Provider>
  );
}
