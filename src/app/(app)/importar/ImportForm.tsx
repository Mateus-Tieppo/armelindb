"use client";

import { useActionState } from "react";
import Link from "next/link";
import { importEaMatches, type ImportItem, type ImportState } from "./actions";
import { mergeMatches, type FormState } from "../partidas/actions";
import { formatDateTime as formatDate } from "@/lib/format";

const STATUS_LABEL: Record<ImportItem["status"], string> = {
  imported: "Importada",
  merged: "Juntada com as anotações",
  duplicate: "Já existia",
  not_ours: "Não é do Armelin",
  invalid: "Inválida",
};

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
            <strong>{state.result.imported}</strong> importada(s) · <strong>{state.result.merged}</strong> juntada(s)
            com anotações · {state.result.duplicate} já existia(m) ·{" "}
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
                    <td>
                      {item.row_id ? <Link href={`/partidas/${item.row_id}`}>{item.opponent}</Link> : (item.opponent ?? "—")}
                    </td>
                    <td>
                      {item.goals_for ?? "?"} x {item.goals_against ?? "?"}
                    </td>
                    <td>
                      {STATUS_LABEL[item.status]}
                      {item.previous_score && (
                        <div className="muted">Placar anotado era {item.previous_score}; ficou o do EA.</div>
                      )}
                      {item.suggest_merge && item.row_id && (
                        <MergeSuggestion eaRowId={item.row_id} suggestion={item.suggest_merge} />
                      )}
                    </td>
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

// An unlinked manual match of another name was open at that kickoff: offer to merge it into the EA match.
function MergeSuggestion({
  eaRowId,
  suggestion,
}: {
  eaRowId: string;
  suggestion: NonNullable<ImportItem["suggest_merge"]>;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(mergeMatches, null);
  if (state?.savedAt) return <div className="muted">Juntada.</div>;

  return (
    <form action={action} className="field-row">
      <input type="hidden" name="into" value={eaRowId} />
      <input type="hidden" name="from" value={suggestion.match_id} />
      <span>&quot;{suggestion.opponent}&quot; é este time?</span>
      <button type="submit" disabled={pending}>
        {pending ? "Juntando..." : "Juntar"}
      </button>
      {state?.error && <span className="error-text">{state.error}</span>}
    </form>
  );
}
