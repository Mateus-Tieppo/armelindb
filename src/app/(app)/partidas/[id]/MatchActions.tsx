"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteMatch, mergeMatches, type FormState } from "../actions";
import type { EaRefreshFailure, EaRefreshResponse, EaRefreshSummary } from "@/lib/eaRefreshTypes";

export type EaCandidate = { id: string; label: string };

const matchTypeLabels: Record<string, string> = {
  leagueMatch: "Liga",
  playoffMatch: "Playoffs",
  friendlyMatch: "Amistosos",
};

const failureMessages: Record<string, string> = {
  ea_refused: "EA recusou temporariamente",
  ea_busy: "limite de solicitações atingido",
  ea_quota_unavailable: "controle de limite indisponível",
  ea_timeout: "tempo limite do EA",
  ea_not_found: "clube não encontrado no EA",
  ea_unreachable: "EA indisponível",
  ea_bad_response: "resposta inesperada do EA",
};

export function RefreshEaButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  function refresh() {
    startTransition(async () => {
      setMessage("Consultando as partidas recentes do EA…");
      try {
        const response = await fetch("/api/pro-clubs/matches/import", {
          method: "POST",
          headers: { Accept: "application/json" },
        });
        const body: unknown = await response.json().catch(() => null);
        if (!isEaRefreshResponse(body)) {
          setMessage("Não foi possível concluir a consulta. Tente novamente em instantes.");
          return;
        }
        const result = body;
        if ("status" in result) {
          const { imported, duplicate } = result.summary;
          const details = [
            `Consulta concluída: ${imported} nova(s), ${duplicate} já importada(s).`,
            result.failures.length
              ? `Falhas em: ${formatFailures(result.failures)}.`
              : "",
            result.staleTypes.length
              ? `Dados temporários em cache: ${result.staleTypes.map((type) => matchTypeLabels[type] ?? type).join(", ")}.`
              : "",
          ].filter(Boolean);
          setMessage(details.join(" "));
          return;
        }
        if (result.error === "integration_unavailable") {
          setMessage("A integração com o EA ainda não está configurada.");
          return;
        }
        if (result.error === "authentication_required" || result.error === "membership_required" || result.error === "forbidden") {
          setMessage("Não foi possível iniciar a importação do EA.");
          return;
        }
        if (result.error === "rate_limited") {
          setMessage(`Aguarde ${response.headers.get("Retry-After") ?? "um pouco"}s antes de tentar novamente.`);
          return;
        }
        if (result.error === "refresh_failed") {
          setMessage("Não foi possível concluir a consulta. Tente novamente em instantes.");
          return;
        }
        if (result.error === "ea_unavailable") {
          setMessage(`Não foi possível consultar o EA: ${formatFailures(result.failures)}`);
          return;
        }
        if (result.error === "import_failed") {
          setMessage("As partidas foram consultadas, mas não puderam ser salvas.");
          return;
        }
      } catch {
        setMessage("Não foi possível concluir a consulta. Tente novamente em instantes.");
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

function formatFailures(failures: EaRefreshFailure[]) {
  return failures.map((failure) => {
    const label = matchTypeLabels[failure.type] ?? failure.type;
    const reason = failureMessages[failure.error] ?? failure.error;
    const details = [
      failure.status ? `HTTP ${failure.status}` : "",
      failure.retryAfterSeconds ? `aguarde ${failure.retryAfterSeconds}s` : "",
    ].filter(Boolean);
    return `${label}: ${reason}${details.length ? ` (${details.join("; ")})` : ""}`;
  }).join("; ");
}

function isEaRefreshResponse(value: unknown): value is EaRefreshResponse {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const response = value as Record<string, unknown>;
  if (response.status === "completed") {
    return isEaRefreshSummary(response.summary) && isEaRefreshFailures(response.failures) &&
      isStringArray(response.staleTypes);
  }
  if (response.error === "ea_unavailable" || response.error === "import_failed") {
    return isEaRefreshFailures(response.failures) && isStringArray(response.staleTypes);
  }
  return ["integration_unavailable", "authentication_required", "membership_required",
    "forbidden", "rate_limited", "refresh_failed"].includes(String(response.error));
}

function isEaRefreshSummary(value: unknown): value is EaRefreshSummary {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  return ["imported", "duplicate", "not_ours", "invalid", "teams_created"]
    .every((key) => typeof (value as Record<string, unknown>)[key] === "number");
}

function isEaRefreshFailures(value: unknown): value is EaRefreshFailure[] {
  const errors = ["ea_refused", "ea_busy", "ea_quota_unavailable", "ea_timeout", "ea_not_found",
    "ea_unreachable", "ea_bad_response"];
  return Array.isArray(value) && value.every((item: unknown) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return false;
    const failure = item as Record<string, unknown>;
    return typeof failure.type === "string" && typeof failure.error === "string" &&
      errors.includes(failure.error) && typeof failure.retryAfterSeconds === "number" &&
      Number.isInteger(failure.retryAfterSeconds) &&
      (failure.status === undefined || failure.status === 403 || failure.status === 429);
  });
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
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
