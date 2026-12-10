"use client";

import { useActionState, useState } from "react";
import { saveMatch, type FormState } from "../actions";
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
};

export function MatchForm({ match, teamNames }: { match: MatchFormData; teamNames: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveMatch, null);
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

          <div className="field-row">
            <label htmlFor="goals_for">Placar:</label>
            <input
              id="goals_for"
              name="goals_for"
              className="score"
              type="number"
              min={0}
              max={99}
              defaultValue={match.goals_for ?? ""}
              disabled={match.linkedToEa}
              aria-label="Gols do Armelin"
            />
            <span>x</span>
            <input
              name="goals_against"
              className="score"
              type="number"
              min={0}
              max={99}
              defaultValue={match.goals_against ?? ""}
              disabled={match.linkedToEa}
              aria-label="Gols do adversário"
            />
            <span className="muted">{match.linkedToEa ? "(placar do EA)" : "(Armelin x adversário, pode ficar vazio)"}</span>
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
