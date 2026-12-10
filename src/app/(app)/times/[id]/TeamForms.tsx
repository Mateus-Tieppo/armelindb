"use client";

import { useActionState } from "react";
import { mergeTeams, renameTeam, saveTeamNotes } from "../actions";
import type { FormState } from "../../partidas/actions";

function Feedback({ state, ok }: { state: FormState; ok: string }) {
  if (state?.error) return <span className="error-text">{state.error}</span>;
  if (state?.savedAt)
    return (
      <span className="muted">
        {ok} às {new Date(state.savedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
      </span>
    );
  return null;
}

export function TeamNotesForm({ teamId, notes }: { teamId: string; notes: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveTeamNotes, null);
  return (
    <form action={action} className="stack">
      <input type="hidden" name="id" value={teamId} />
      <textarea
        name="notes"
        rows={5}
        maxLength={10000}
        defaultValue={notes}
        aria-label="Anotações gerais do time"
        placeholder="O que vale lembrar contra esse time, em geral (as anotações de cada partida ficam na lista abaixo)."
      />
      <div className="field-row">
        <button type="submit" disabled={pending}>
          {pending ? "Salvando..." : "Salvar"}
        </button>
        <Feedback state={state} ok="Salvo" />
      </div>
    </form>
  );
}

export function RenameTeamForm({ teamId, name }: { teamId: string; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameTeam, null);
  return (
    <form action={action} className="field-row">
      <input type="hidden" name="id" value={teamId} />
      <label htmlFor="rename">Novo nome:</label>
      <input id="rename" name="name" defaultValue={name} maxLength={60} required />
      <button type="submit" disabled={pending}>
        {pending ? "Renomeando..." : "Renomear"}
      </button>
      <Feedback state={state} ok="Renomeado" />
    </form>
  );
}

export function MergeTeamForm({
  teamId,
  teamName,
  others,
}: {
  teamId: string;
  teamName: string;
  others: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(mergeTeams, null);
  if (others.length === 0) return <p className="muted">Não há outros times.</p>;
  return (
    <form
      action={action}
      className="field-row"
      onSubmit={(e) => {
        const select = e.currentTarget.elements.namedItem("from") as HTMLSelectElement;
        const other = select.selectedOptions[0]?.text ?? "";
        if (!confirm(`Juntar "${other}" em "${teamName}"? As partidas e anotações passam para "${teamName}" e "${other}" vira nome antigo.`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="into" value={teamId} />
      <label htmlFor="merge-from">Trazer para este time:</label>
      <select id="merge-from" name="from" required defaultValue="">
        <option value="" disabled>
          Escolha...
        </option>
        {others.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      <button type="submit" disabled={pending}>
        {pending ? "Juntando..." : "Juntar"}
      </button>
      <Feedback state={state} ok="Juntado" />
    </form>
  );
}
