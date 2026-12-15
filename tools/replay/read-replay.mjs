// Reads a match recording and prints its timeline: matches, score, and when each goal happened.
// Runs on the PC that has the video; nothing is uploaded. Needs Node 20+ and ffmpeg.
//
//   node tools/replay/read-replay.mjs "C:\caminho\replay.mp4" [--json saida.json] [--nos=cima|baixo] [--tudo]
import { writeFileSync } from "node:fs";
import { formatClock, minuteLabel } from "./timeline.mjs";
import { readReplay } from "./video.mjs";

const args = process.argv.slice(2);
const jsonAt = args.indexOf("--json");
const jsonPath = jsonAt >= 0 ? args.splice(jsonAt, 2)[1] : null;
const everyFrame = args.includes("--tudo");
const sideArg = args.find((a) => a.startsWith("--nos="))?.slice(6);
const file = args.find((a) => !a.startsWith("--"));
if (!file || (jsonAt >= 0 && !jsonPath) || (sideArg && !["cima", "baixo"].includes(sideArg))) {
  console.error('Uso: node tools/replay/read-replay.mjs "replay.mp4" [--json saida.json] [--nos=cima|baixo] [--tudo]');
  process.exit(2);
}

const started = Date.now();
try {
  const side = sideArg ? (sideArg === "cima" ? 0 : 1) : null;
  const { stats, readable, matches } = await readReplay(file, { side, everyFrame });

  console.log(`${stats.frames} quadros, ${stats.scoreboard} com placar, ${readable} lidos por completo (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  if (!matches.length) console.log("Nenhuma partida encontrada. O placar está visível na gravação?");
  matches.forEach((m, i) => {
    console.log(`\nPartida ${i + 1}: ${m.ourRow === null ? "" : "Armelin "}${m.score.join(" x ")}  vídeo ${formatClock(m.videoStart)} a ${formatClock(m.videoEnd)}, relógio ${formatClock(m.clockStart)} a ${formatClock(m.clockEnd)}${m.reachedFullTime ? "" : " (não chegou aos 90)"}`);
    for (const g of m.goals) {
      const who = g.side === "for" ? "Gol nosso " : g.side === "against" ? "Gol deles " : `Gol linha ${g.row + 1}`;
      console.log(`  ${who} ${minuteLabel(g)}  vídeo ${formatClock(g.videoFrom)} a ${formatClock(g.videoTo)}`);
    }
    for (const w of m.warnings) console.log(`  ! ${w}`);
  });
  if (jsonPath) writeFileSync(jsonPath, `${JSON.stringify({ version: 1, file: file.split(/[\\/]/).pop(), frames: stats, matches }, null, 2)}\n`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
