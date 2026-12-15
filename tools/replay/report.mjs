// Writes a draft report of each match in a recording: goals with their video time, what worked and what went wrong.
// Runs on the PC that has the video. Needs Node 22.18+, ffmpeg. Ollama is only used by --ver-lances.
//
//   node tools/replay/report.mjs "replay.mp4" [--ea ea.json] [--inicio "2026-12-14 20:48"] [--nos=cima|baixo]
//                                [--ver-lances[=qwen2.5vl:7b]]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, parse } from "node:path";
import { parseArgs } from "node:util";
import { CLIP_LABELS, CLIP_SCHEMA, agree, clipPrompt } from "./clips.mjs";
import { buildFacts, findEaMatch, startFromName, videoRange } from "./facts.mjs";
import { ask, installedModels } from "./ollama.mjs";
import { formatClock, minuteLabel } from "./timeline.mjs";
import { readReplay, still } from "./video.mjs";

const CLUB_ID = process.env.NEXT_PUBLIC_EA_CLUB_ID || "622407"; // Armelin FC, see CONTEXT.md
const EA_LINK = `https://proclubs.ea.com/api/fc/clubs/matches?platform=common-gen5&clubIds=${CLUB_ID}&matchType=leagueMatch&maxResultCount=10`;
const CLIP_SECONDS = [10, 7, 4, 2]; // stills this long before the score changed

function options() {
  const argv = process.argv.slice(2).map((a) => (a === "--ver-lances" ? "--ver-lances=qwen2.5vl:7b" : a));
  const { values, positionals } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      ea: { type: "string" }, inicio: { type: "string" }, nos: { type: "string" }, "ver-lances": { type: "string" },
    },
  });
  if (positionals.length !== 1) throw new Error('Uso: node tools/replay/report.mjs "replay.mp4" [--ea ea.json]');
  if (values.nos && !["cima", "baixo"].includes(values.nos)) throw new Error("--nos aceita cima ou baixo");
  return { file: positionals[0], ...values };
}

function loadEa(path) {
  if (!existsSync(path)) return null;
  const data = JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
  if (!Array.isArray(data) || data.some((m) => !m?.matchId)) throw new Error(`${basename(path)} não é a lista de partidas da EA`);
  return data;
}

// Two rounds with different seeds; only answers that repeat are kept.
async function describeGoal(model, frames) {
  const rounds = [];
  for (const seed of [1, 2]) {
    const answer = await ask(model, { prompt: clipPrompt(frames.length), schema: CLIP_SCHEMA, images: frames, seed, unload: seed === 2 });
    if (answer) rounds.push(answer);
  }
  return { rounds, seen: agree(rounds) };
}

function markdown({ match, facts, clips, video }) {
  const list = (items) => items.map((x) => `- ${x}`).join("\n");
  const section = (title, items) => (items.length ? `## ${title}\n\n${list(items)}\n\n` : "");
  const score = [...match.startScore];
  const goals = match.goals.map((g, i) => {
    score[g.side === "for" ? 0 : 1]++;
    const seen = Object.entries(clips[i].seen ?? {}).map(([k, v]) => CLIP_LABELS[k][v]).filter(Boolean);
    const images = clips[i].files.map((f) => `![](${encodeURI(f)})`).join("\n");
    return `### ${minuteLabel(g)} ${g.side === "for" ? "Gol nosso" : "Gol deles"}, ${score.join(" x ")}\n\nVídeo: ${videoRange(g)}${seen.length ? `\n\nPalpite da IA, sem conferência: ${seen.join("; ")}.` : ""}\n\n${images}\n\n`;
  });
  return `# Armelin ${match.score.join(" x ")} ${facts.opponent}

Rascunho automático de \`${video}\`, ${formatClock(match.videoStart)} a ${formatClock(match.videoEnd)}.

${section("O que funcionou", facts.worked)}${section("O que deu errado", facts.failed)}${section("Sobre o adversário", facts.rival)}${goals.length ? `## Gols\n\n${goals.join("")}` : ""}${section("Outros números", facts.info)}${section("Avisos", match.warnings)}`.trimEnd() + "\n";
}

try {
  const opt = options();
  if (!existsSync(opt.file)) throw new Error(`Não achei o vídeo ${opt.file}`);
  const name = parse(opt.file).name;
  const folder = join(dirname(opt.file), `${name} - relatorio`);
  const ea = loadEa(opt.ea ?? join(dirname(opt.file), "ea.json"));
  if (opt.ea && !ea) throw new Error(`Não achei ${opt.ea}`);
  if (!ea) console.log(`Sem dados da EA: o relatório fica só com os gols. Para completar, abra o link abaixo no navegador e salve como ea.json na pasta do vídeo:\n${EA_LINK}\n`);
  const start = opt.inicio ? startFromName(opt.inicio) : startFromName(name);
  if (ea && !start) console.log('O nome do vídeo não tem data e hora. Informe com --inicio "2026-12-14 20:48" para ligar aos dados da EA.\n');

  const vision = opt["ver-lances"] && (await installedModels())?.includes(opt["ver-lances"]) ? opt["ver-lances"] : null;
  if (opt["ver-lances"] && !vision) console.log(`O Ollama não está aberto ou não tem o ${opt["ver-lances"]}: não vou olhar os lances.\n`);

  console.log("Lendo o placar do vídeo...");
  const { matches } = await readReplay(opt.file, { side: opt.nos ? (opt.nos === "cima" ? 0 : 1) : null });
  if (!matches.length) throw new Error("Nenhuma partida encontrada. O placar está visível na gravação?");
  mkdirSync(folder, { recursive: true });

  for (const [index, match] of matches.entries()) {
    const n = index + 1;
    const facts = buildFacts(match, ea ? findEaMatch(ea, start, match) : null, CLUB_ID);
    if (ea && start && !facts.eaMatchId) match.warnings.push("Nenhuma partida da EA termina perto do fim desta gravação");
    console.log(`Partida ${n}: Armelin ${match.score.join(" x ")} ${facts.opponent}`);

    const clips = [];
    for (const [g, goal] of match.goals.entries()) {
      const frames = CLIP_SECONDS.map((s) => still(opt.file, goal.videoTo - s));
      const files = frames.map((jpeg, i) => {
        const file = `partida-${n}-gol-${g + 1}-${i + 1}.jpg`;
        writeFileSync(join(folder, file), jpeg);
        return file;
      });
      if (vision) console.log(`  olhando o gol ${g + 1} de ${match.goals.length}...`);
      clips.push({ files, ...(vision ? await describeGoal(vision, frames) : {}) });
    }

    const video = basename(opt.file);
    writeFileSync(join(folder, `partida-${n}.md`), markdown({ match, facts, clips, video }));
    writeFileSync(join(folder, `partida-${n}.json`), `${JSON.stringify({ version: 1, video, match, facts, clips, vision }, null, 2)}\n`);
  }
  console.log(`\nPronto: ${folder}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
