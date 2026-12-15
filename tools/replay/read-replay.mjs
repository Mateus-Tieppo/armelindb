// Reads a match recording and prints its timeline: matches, score, and when each goal happened.
// Runs on the PC that has the video; nothing is uploaded. Needs Node 20+ and ffmpeg.
//
//   node tools/replay/read-replay.mjs "C:\caminho\replay.mp4" [--json saida.json] [--nos=cima|baixo] [--tudo]
import { spawn, execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { CROP_FILTER, W, H, hasScoreboard, readFrame } from "./hud.mjs";
import { formatClock, minuteLabel, readMatch, splitMatches } from "./timeline.mjs";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";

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

// Full recordings are huge (3440x1440 at 120 fps), so only their keyframes are decoded.
// Light copies made at 2 fps or less are read whole.
function frameRate() {
  const out = execFileSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8" });
  const [a, b] = out.trim().split(",")[0].split("/").map(Number);
  return b ? a / b : a;
}

function readSamples(keyframesOnly) {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(FFMPEG, [
      "-hide_banner", "-nostats", "-loglevel", "info", ...(keyframesOnly ? ["-skip_frame", "nokey"] : []),
      "-i", file, "-map", "0:v:0", "-vf", `${CROP_FILTER},showinfo`, "-fps_mode", "passthrough", "-f", "rawvideo", "-",
    ], { stdio: ["ignore", "pipe", "pipe"] });
    const size = W * H;
    const frames = [];
    const times = [];
    const stats = { frames: 0, scoreboard: 0 };
    let pending = Buffer.alloc(0);
    let log = "";
    let tail = "";
    ffmpeg.stdout.on("data", (chunk) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= size) {
        const frame = pending.subarray(0, size);
        pending = pending.subarray(size);
        stats.frames++;
        if (hasScoreboard(frame)) stats.scoreboard++;
        frames.push(readFrame(frame));
      }
    });
    ffmpeg.stderr.setEncoding("utf8");
    ffmpeg.stderr.on("data", (chunk) => {
      log += chunk;
      const lines = log.split("\n");
      log = lines.pop();
      for (const line of lines) {
        const time = /showinfo.*\bpts_time:\s*(-?[\d.]+)/.exec(line);
        if (time) times.push(Number(time[1]));
        else if (!line.includes("showinfo")) tail = `${tail}\n${line}`.slice(-1500);
      }
    });
    ffmpeg.on("error", (e) => reject(e.code === "ENOENT" ? new Error("ffmpeg não encontrado. Instale ou aponte com a variável FFMPEG.") : e));
    ffmpeg.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg falhou:${tail}`));
      if (times.length !== frames.length) return reject(new Error(`ffmpeg devolveu ${frames.length} quadros e ${times.length} tempos`));
      resolve({ stats, samples: frames.map((f, i) => (f ? { t: times[i], ...f } : null)) });
    });
  });
}

const started = Date.now();
try {
  const keyframesOnly = !everyFrame && frameRate() > 2;
  const { stats, samples } = await readSamples(keyframesOnly);
  const side = sideArg ? (sideArg === "cima" ? 0 : 1) : null;
  const matches = splitMatches(samples).map((m) => readMatch(m, side));
  const readable = samples.filter((s) => s && s.clock !== null && s.scores !== null).length;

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
