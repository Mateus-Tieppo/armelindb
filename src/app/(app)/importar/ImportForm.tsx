"use client";

import { useActionState } from "react";
import { importEaMatches, type ImportItem, type ImportState } from "./actions";

const STATUS_LABEL: Record<ImportItem["status"], string> = {
  imported: "Importada",
  duplicate: "Já existia",
  not_ours: "Não é do Armelin",
  invalid: "Inválida",
};

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importEaMatches, null);

  return (
    <div className="stack">
      <form action={action} className="stack">
        <div className="field-row-stacked">
          <label htmlFor="payload">Conteúdo da página do EA</label>
          <textarea
            id="payload"
            name="payload"
            rows={8}
            placeholder='[{"matchId":"...","timestamp":...,"clubs":{...}}]'
            spellCheck={false}
            required
          />
        </div>
        <div>
          <button type="submit" disabled={pending}>
            {pending ? "Importando..." : "Importar"}
          </button>
        </div>
      </form>

      {state?.error && <p className="error-text">{state.error}</p>}

      {state?.result && (
        <fieldset>
          <legend>Resultado</legend>
          <p>
            <strong>{state.result.imported}</strong> importada(s) · {state.result.duplicate} já existia(m) ·{" "}
            {state.result.teams_created} time(s) novo(s)
            {state.result.not_ours > 0 && <> · {state.result.not_ours} de outro clube</>}
            {state.result.invalid > 0 && <> · {state.result.invalid} inválida(s)</>}
          </p>
          <div className="sunken-panel">
            <table className="interactive">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Adversário</th>
                  <th>Placar</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {state.result.items.map((item, i) => (
                  <tr key={item.match_id ?? i}>
                    <td>{formatDate(item.played_at)}</td>
                    <td>{item.opponent ?? "—"}</td>
                    <td>
                      {item.goals_for ?? "?"} x {item.goals_against ?? "?"}
                    </td>
                    <td>{STATUS_LABEL[item.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
      )}
    </div>
  );
}
