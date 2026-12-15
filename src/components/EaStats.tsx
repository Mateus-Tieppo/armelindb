import type { ReactNode } from "react";
import { Stat } from "@/components/Scouting";
import type { EaMatchSide, EaPlayStyle, Thirds } from "@/lib/eaStats";
import { formatDecimal } from "@/lib/format";

// Views over EA's per-player event counters (src/lib/eaEvents.ts): how a side shoots, passes and where it wins
// and loses the ball. Only human players are counted, because EA doesn't list the AI ones.

const share = (part: number, total: number) => (total ? `${Math.round((part / total) * 100)}%` : "—");
const THIRDS = [
  { key: "defensive", label: "Defesa" },
  { key: "middle", label: "Meio" },
  { key: "attacking", label: "Ataque" },
] as const;

// Opponent page: their habits over every imported match against us.
export function PlayStyle({ style }: { style: EaPlayStyle }) {
  const perGame = (total: number) => formatDecimal(total / style.games);
  const passes = style.passesShort + style.passesMedium + style.passesLong + style.crosses;
  return (
    <div className="stack">
      <div className="record">
        <Stat label="Chutes no alvo" value={share(style.shotsOnTarget, style.shots)} hint={`${style.shotsOnTarget} de ${style.shots} chutes`} />
        <Stat label="Chutes de dentro da área" value={share(style.shotsInsideBox, style.shotsInsideBox + style.shotsOutsideBox)} hint={`${style.shotsInsideBox} de dentro, ${style.shotsOutsideBox} de fora`} />
        <Stat label="Passes longos" value={share(style.passesLong, passes)} hint={`Entre os passes certos: ${style.passesShort} curtos, ${style.passesMedium} médios, ${style.passesLong} longos`} />
        <Stat label="Enfiadas por jogo" value={perGame(style.throughPasses)} />
        <Stat label="Cruzamentos por jogo" value={perGame(style.crossTries)} hint={`${style.crosses} certos de ${style.crossTries}`} />
        <Stat label="Interceptações por jogo" value={perGame(style.interceptions)} />
      </div>
      <div className="sunken-panel compact-panel">
        <table className="compact">
          <thead>
            <tr>
              <th>Posse de bola</th>
              {THIRDS.map((t) => <th key={t.key}>{t.label} deles</th>)}
            </tr>
          </thead>
          <tbody>
            <ThirdsRow label="Onde perdem" thirds={style.lost} />
            <ThirdsRow label="Onde recuperam" thirds={style.won} />
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ThirdsRow({ label, thirds }: { label: string; thirds: Thirds }) {
  const total = thirds.defensive + thirds.middle + thirds.attacking;
  return (
    <tr>
      <td>{label}</td>
      {THIRDS.map((t) => <td key={t.key}>{share(thirds[t.key], total)} ({thirds[t.key]})</td>)}
    </tr>
  );
}

// Match page: both sides next to each other, then every human player.
export function MatchStats({ us, them, opponent }: { us: EaMatchSide; them: EaMatchSide; opponent: string }) {
  const a = us.style;
  const b = them.style;
  const rows: [string, (s: EaPlayStyle) => ReactNode][] = [
    ["Chutes (no alvo)", (s) => `${s.shots} (${s.shotsOnTarget})`],
    ["Chutes de dentro / fora da área", (s) => `${s.shotsInsideBox} / ${s.shotsOutsideBox}`],
    ["Passes certos curtos / médios / longos", (s) => `${s.passesShort} / ${s.passesMedium} / ${s.passesLong}`],
    ["Cruzamentos certos", (s) => `${s.crosses} de ${s.crossTries}`],
    ["Enfiadas", (s) => s.throughPasses],
    ["Interceptações", (s) => s.interceptions],
    ["Bolas perdidas: defesa / meio / ataque", (s) => `${s.lost.defensive} / ${s.lost.middle} / ${s.lost.attacking}`],
    ["Bolas recuperadas: defesa / meio / ataque", (s) => `${s.won.defensive} / ${s.won.middle} / ${s.won.attacking}`],
  ];
  return (
    <div className="stack">
      {(us.quit || them.quit) && (
        <p>
          <b>{them.quit ? `${opponent} saiu` : "O Armelin saiu"} antes do fim.</b> O placar acima é o que a EA registrou. Gols de
          jogadores humanos até a saída: Armelin {us.humanGoals} x {them.humanGoals} {opponent}.
        </p>
      )}
      {a && b && (
        <div className="sunken-panel compact-panel">
          <table className="compact">
            <thead>
              <tr>
                <th></th>
                <th>Armelin</th>
                <th>{opponent}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Jogadores humanos</td>
                <td>{us.players.length}</td>
                <td>{them.players.length}</td>
              </tr>
              {rows.map(([label, value]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{value(a)}</td>
                  <td>{value(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="ea-sides">
        <Players title="Armelin" side={us} />
        <Players title={opponent} side={them} />
      </div>
    </div>
  );
}

function Players({ title, side }: { title: string; side: EaMatchSide }) {
  if (side.players.length === 0) return null;
  return (
    <div className="sunken-panel compact-panel">
      <table className="compact">
        <thead>
          <tr>
            <th>{title}</th>
            <th title="Posição">Pos.</th>
            <th>Nota</th>
            <th>Gols</th>
            <th title="Assistências">Ass.</th>
            <th>Chutes</th>
            <th>Passes</th>
          </tr>
        </thead>
        <tbody>
          {side.players.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.pos}</td>
              <td>{p.rating == null ? "—" : formatDecimal(p.rating)}</td>
              <td>{p.goals}</td>
              <td>{p.assists}</td>
              <td>{p.shots}</td>
              <td>{p.passes} de {p.passTries}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
