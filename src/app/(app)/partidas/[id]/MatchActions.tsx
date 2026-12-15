"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteMatch, mergeMatches, type FormState } from "../actions";
import { checkEaRefresh, startEaRefresh } from "../refreshEa";

export type EaCandidate = { id: string; label: string };

const POLL_INTERVAL_MS = 4_000;
const POLL_TIMEOUT_MS = 100_000;

export function RefreshEaButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  function refresh() {
    startTransition(async () => {
      setMessage("Consultando as partidas recentes do EA…");
      try {
        const result = await startEaRefresh();
        if (result.status === "unavailable") {
          setMessage("A importação imediata ainda não foi configurada. A lista mostra o que já foi importado.");
          return;
        }
        if (result.status === "forbidden") {
          setMessage("Não foi possível iniciar a importação do EA.");
          return;
        }
        if (result.status === "failed") {
          setMessage(`Falha ao iniciar a importação: ${result.reason}`);
          return;
        }

        const deadline = Date.now() + POLL_TIMEOUT_MS;
        while (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
          const status = await checkEaRefresh(result.runId);
          if (status === "success" || status === "failed") {
            setMessage(status === "success"
              ? "Consulta concluída. Se a partida já estiver disponível no EA, confira a lista abaixo."
              : "A importação encontrou um erro. A lista inclui as partidas que já chegaram.");
            return;
          }
          if (status === "unavailable") {
            setMessage("Não foi possível consultar o status da importação. Atualize a página em instantes.");
            return;
          }
        }
        setMessage("A importação ainda não foi confirmada. Atualize novamente em instantes.");
      } catch {
        setMessage("Não foi possível confirmar a importação. Tente novamente em instantes.");
      } finally {
        router.refresh();
      }
    });
  }

  return (
    <div className="field-row">
      <button type="button" onClick={refresh} disabled={pending}>
        {pending ? "Atualizando…" : "Atualizar partidas do EA"}
      </button>
      <span className="muted" role="status">{message}</span>
    </div>
  );
}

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
