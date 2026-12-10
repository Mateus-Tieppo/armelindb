import { Window } from "@/components/Window";

export default function TeamsPage() {
  return (
    <Window title="Times adversários" status={["0 times", "0 partidas"]}>
      <div className="stack">
        <div className="field-row">
          <label htmlFor="team-search">Buscar time:</label>
          <input id="team-search" type="search" placeholder="Nome do time" disabled />
        </div>
        <p className="muted">Nenhum time cadastrado ainda. (Em construção.)</p>
      </div>
    </Window>
  );
}
