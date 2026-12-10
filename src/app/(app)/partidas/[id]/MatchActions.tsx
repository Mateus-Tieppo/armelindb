"use client";

import { useActionState } from "react";
import { deleteMatch, mergeMatches, type FormState } from "../actions";

export type EaCandidate = { id: string; label: string };

// "Vincular à partida do EA": merge this manual record into an already imported EA match.
export function LinkEaForm({ matchId, candidates }: { matchId: string; candidates: EaCandidate[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mergeMatches, null);

  if (candidates.length === 0) {
    return <p className="muted">Nenhuma partida importada do EA sem anotações nos 2 dias em volta desta.</p>;
  }

  return (
    <form action={action} className="field-row">
      <input type="hidden" name="from" value={matchId} />
      <input type="hidden" name="redirect" value="1" />
      <label htmlFor="link-into">Partida do EA:</label>
      <select id="link-into" name="into" required defaultValue="">
        <option value="" disabled>
          Escolha...
        </option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <button type="submit" disabled={pending}>
        {pending ? "Vinculando..." : "Vincular"}
      </button>
      {state?.error && <span className="error-text">{state.error}</span>}
    </form>
  );
}

export function DeleteMatchButton({ matchId }: { matchId: string }) {
  return (
    <form
      action={deleteMatch}
      onSubmit={(e) => {
        if (!confirm("Excluir esta partida? As anotações dela serão perdidas.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={matchId} />
      <button type="submit">Excluir partida</button>
    </form>
  );
}
