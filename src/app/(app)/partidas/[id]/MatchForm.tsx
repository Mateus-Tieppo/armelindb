"use client";

import { useActionState, useState } from "react";
import { saveMatch, type FormState } from "../actions";
import { FORMATIONS, GK_TYPES, SQUADS, TAG_GROUPS } from "@/lib/tags";

export type MatchFormData = {
  id: string;
  opponent: string;
  linkedToEa: boolean;
  goals_for: number | null;
  goals_against: number | null;
  penalties_for: number | null;
  penalties_against: number | null;
  formation: string | null;
  gk_type: string | null;
  squad: string | null;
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
        <div className="form-grid">
          <div className="field-row-stacked">
            <label htmlFor="formation">Formação</label>
            <select id="formation" name="formation" defaultValue={match.formation ?? ""}>
              <option value="">—</option>
              {FORMATIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <RadioGroup name="gk_type" label="Goleiro" options={GK_TYPES} value={match.gk_type} />
          <RadioGroup name="squad" label="Elenco" options={SQUADS} value={match.squad} />
        </div>
      </fieldset>

      <div className="tag-grid">
        {TAG_GROUPS.map((group) => (
          <fieldset key={group.key}>
            <legend>{group.label}</legend>
            {group.tags.map((tag) => {
              const id = `${group.key}.${tag.key}`;
              return (
                <div className="field-row" key={id}>
                  <input type="checkbox" id={`tag-${id}`} name="tags" value={id} defaultChecked={tags.has(id)} />
                  <label htmlFor={`tag-${id}`}>{tag.label}</label>
                </div>
              );
            })}
          </fieldset>
        ))}
      </div>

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
