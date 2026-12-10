"use client";

import { useActionState, useState, useTransition } from "react";
import { saveMatch, setScore, type FormState } from "../actions";
import { GK_TYPES, TAGS } from "@/lib/tags";

export type MatchFormData = {
  id: string;
  opponent: string;
  linkedToEa: boolean;
  goals_for: number | null;
  goals_against: number | null;
  penalties_for: number | null;
  penalties_against: number | null;
  gk_type: string | null;
  tags: string[];
  notes: string;
  worked: string;
  failed: string;
};

export function MatchForm({
  match,
  teamNames,
  demo = false,
}: {
  match: MatchFormData;
  teamNames: string[];
  demo?: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveMatch, null);
  const [score, setScoreState] = useState({ gf: match.goals_for, ga: match.goals_against });
  const [scoreMsg, setScoreMsg] = useState<{ error?: string; saved?: boolean } | null>(null);
  const [scorePending, startScore] = useTransition();

  // +/- buttons: an empty score counts as 0 x 0 on the first click; saved right away.
  function bump(side: "gf" | "ga", delta: 1 | -1) {
    const next = { gf: score.gf ?? 0, ga: score.ga ?? 0 };
    next[side] = Math.min(99, Math.max(0, next[side] + delta));
    setScoreState(next);
    setScoreMsg(null);
    if (demo) return;
    startScore(async () => {
      const res = await setScore(match.id, next.gf, next.ga);
      setScoreMsg(res.error ? { error: res.error } : { saved: true });
    });
  }
  const [shootout, setShootout] = useState(match.penalties_for != null);
  const tags = new Set(match.tags);

  return (
    <form action={action} className="stack match-form">
      <input type="hidden" name="id" value={match.id} />

      <fieldset>
        <legend>Jogo</legend>
        <div className="stack">
          <div className="field-row">
            <label htmlFor="opponent">Adversário:</label>
            <input
              id="opponent"
              name="opponent"
              list="team-names"
              defaultValue={match.opponent}
              maxLength={60}
              readOnly={match.linkedToEa}
              title={match.linkedToEa ? "Definido pelo EA" : undefined}
              required
            />
            <datalist id="team-names">
              {teamNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>

          <div className="field-row score-row">
            <label htmlFor="goals_for">Placar:</label>
            <span className="score-side">
              <span className="score-team">Armelin</span>
              <ScoreButtons disabled={match.linkedToEa || scorePending} onBump={(d) => bump("gf", d)} label="Armelin" />
              <input
                id="goals_for"
                name="goals_for"
                className="score"
                type="number"
                min={0}
                max={99}
                value={score.gf ?? ""}
                onChange={(e) => setScoreState((s) => ({ ...s, gf: e.target.value === "" ? null : Number(e.target.value) }))}
                disabled={match.linkedToEa}
                aria-label="Gols do Armelin"
              />
            </span>
            <span>x</span>
            <span className="score-side">
              <input
                name="goals_against"
                className="score"
                type="number"
                min={0}
                max={99}
                value={score.ga ?? ""}
                onChange={(e) => setScoreState((s) => ({ ...s, ga: e.target.value === "" ? null : Number(e.target.value) }))}
                disabled={match.linkedToEa}
                aria-label="Gols do adversário"
              />
              <ScoreButtons disabled={match.linkedToEa || scorePending} onBump={(d) => bump("ga", d)} label="adversário" />
              <span className="score-team">{match.opponent || "Adversário"}</span>
            </span>
            <span className="muted">
              {match.linkedToEa
                ? "(placar do EA)"
                : scorePending
                  ? "Salvando..."
                  : scoreMsg?.error
                    ? ""
                    : scoreMsg?.saved
                      ? "Placar salvo"
                      : "(os botões salvam na hora)"}
            </span>
            {scoreMsg?.error && <span className="error-text">{scoreMsg.error}</span>}
          </div>

          <div className="field-row">
            <input
              id="shootout"
              name="shootout"
              type="checkbox"
              checked={shootout}
              onChange={(e) => setShootout(e.target.checked)}
            />
            <label htmlFor="shootout">Teve disputa de pênaltis:</label>
            <input
              name="penalties_for"
              className="score"
              type="number"
              min={0}
              max={99}
              defaultValue={match.penalties_for ?? ""}
              disabled={!shootout}
              aria-label="Pênaltis convertidos pelo Armelin"
            />
            <span>x</span>
            <input
              name="penalties_against"
              className="score"
              type="number"
              min={0}
              max={99}
              defaultValue={match.penalties_against ?? ""}
              disabled={!shootout}
              aria-label="Pênaltis convertidos pelo adversário"
            />
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Adversário</legend>
        <div className="stack">
          <RadioGroup name="gk_type" label="Goleiro deles" options={GK_TYPES} value={match.gk_type} />
          <div className="tag-list">
            {TAGS.map((tag) => (
              <span className="field-row" key={tag.id}>
                <input type="checkbox" id={`tag-${tag.id}`} name="tags" value={tag.id} defaultChecked={tags.has(tag.id)} />
                <label htmlFor={`tag-${tag.id}`}>{tag.label}</label>
              </span>
            ))}
            {match.tags
              .filter((t) => !TAGS.some((x) => x.id === t))
              .map((t) => (
                // Tags from the old, longer list: kept unless unticked.
                <span className="field-row" key={t}>
                  <input type="checkbox" id={`tag-${t}`} name="tags" value={t} defaultChecked />
                  <label htmlFor={`tag-${t}`}>{t}</label>
                </span>
              ))}
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>Armelin</legend>
        <div className="stack">
          <div className="field-row-stacked">
            <label htmlFor="worked">O que funcionou contra eles</label>
            <textarea id="worked" name="worked" rows={3} maxLength={2000} defaultValue={match.worked} />
          </div>
          <div className="field-row-stacked">
            <label htmlFor="failed">O que deu errado</label>
            <textarea id="failed" name="failed" rows={3} maxLength={2000} defaultValue={match.failed} />
          </div>
        </div>
      </fieldset>

      <div className="field-row-stacked">
        <label htmlFor="notes">Anotações</label>
        <textarea id="notes" name="notes" rows={6} maxLength={5000} defaultValue={match.notes} />
      </div>

      <div className="field-row">
        <button type="submit" disabled={pending}>
          {pending ? "Salvando..." : "Salvar"}
        </button>
        {state?.error && <span className="error-text">{state.error}</span>}
        {state?.savedAt && !state.error && (
          <span className="muted">
            Salvo às {new Date(state.savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
      </div>
    </form>
  );
}

function ScoreButtons({ disabled, onBump, label }: { disabled: boolean; onBump: (d: 1 | -1) => void; label: string }) {
  return (
    <span className="score-buttons">
      <button type="button" disabled={disabled} onClick={() => onBump(1)} aria-label={`Gol do ${label}`} title={`+1 gol do ${label}`}>
        +1
      </button>
      <button type="button" disabled={disabled} onClick={() => onBump(-1)} aria-label={`Tirar gol do ${label}`} title="Desfazer um gol">
        −
      </button>
    </span>
  );
}

function RadioGroup({
  name,
  label,
  options,
  value,
}: {
  name: string;
  label: string;
  options: readonly { key: string; label: string }[];
  value: string | null;
}) {
  return (
    <div className="field-row-stacked">
      <span>{label}</span>
      <div className="field-row">
        <input type="radio" id={`${name}-none`} name={name} value="" defaultChecked={!value} />
        <label htmlFor={`${name}-none`}>?</label>
        {options.map((o) => (
          <span key={o.key} className="field-row">
            <input type="radio" id={`${name}-${o.key}`} name={name} value={o.key} defaultChecked={value === o.key} />
            <label htmlFor={`${name}-${o.key}`}>{o.label}</label>
          </span>
        ))}
      </div>
    </div>
  );
}
