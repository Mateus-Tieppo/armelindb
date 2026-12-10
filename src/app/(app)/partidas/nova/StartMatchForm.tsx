"use client";

import { useActionState } from "react";
import { startMatch, type FormState } from "../actions";

export function StartMatchForm({ teamNames }: { teamNames: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(startMatch, null);

  return (
    <form action={action} className="stack">
      <div className="field-row">
        <label htmlFor="opponent">Adversário:</label>
        <input
          id="opponent"
          name="opponent"
          list="team-names"
          autoComplete="off"
          maxLength={60}
          placeholder="Nome do time"
          required
          autoFocus
        />
        <datalist id="team-names">
          {teamNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button type="submit" disabled={pending}>
          {pending ? "Criando..." : "Começar"}
        </button>
      </div>
      {state?.error && <p className="error-text">{state.error}</p>}
    </form>
  );
}
