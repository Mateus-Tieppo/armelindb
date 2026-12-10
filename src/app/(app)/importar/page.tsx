import { Window } from "@/components/Window";
import { EA_MATCH_TYPES, eaClubSearchUrl, eaMatchesUrl, getEaClubId } from "@/lib/ea";
import { ImportForm } from "./ImportForm";

export default function ImportPage() {
  const clubId = getEaClubId();

  if (!clubId) {
    return (
      <Window title="Importar do EA">
        <div className="stack">
          <p>
            Falta configurar o ID do clube no EA (<code>NEXT_PUBLIC_EA_CLUB_ID</code>).
          </p>
          <p>
            Para descobrir: abra{" "}
            <a href={eaClubSearchUrl("Armelin")} target="_blank" rel="noreferrer">
              a busca de clubes do EA
            </a>{" "}
            e procure o <code>&quot;clubId&quot;</code> ao lado do nome do time.
          </p>
        </div>
      </Window>
    );
  }

  return (
    <Window title="Importar do EA" status={[`Clube EA nº ${clubId}`, "Últimas 5 partidas por tipo"]}>
      <div className="stack">
        <ol className="steps">
          <li>
            Abra a página do EA:{" "}
            {EA_MATCH_TYPES.map((t, i) => (
              <span key={t.type}>
                {i > 0 && " · "}
                <a href={eaMatchesUrl(clubId, t.type)} target="_blank" rel="noreferrer">
                  {t.label}
                </a>
              </span>
            ))}
          </li>
          <li>
            Na página que abrir: <kbd>Ctrl</kbd>+<kbd>A</kbd> e depois <kbd>Ctrl</kbd>+<kbd>C</kbd>.
          </li>
          <li>Cole abaixo e clique em Importar. Partidas repetidas são ignoradas.</li>
        </ol>
        <p className="muted">
          O EA só mostra as últimas 5 partidas de cada tipo, então importe depois de cada sessão de jogos.
        </p>
        <ImportForm />
      </div>
    </Window>
  );
}
