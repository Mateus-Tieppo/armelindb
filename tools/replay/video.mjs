// ffmpeg side of the replay reader: scoreboard samples and still frames from a local recording.
import { spawn, execFileSync } from "node:child_process";
import { CROP_FILTER, W, H, hasScoreboard, readFrame } from "./hud.mjs";
import { readMatch, splitMatches } from "./timeline.mjs";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const FFPROBE = process.env.FFPROBE || "ffprobe";

// Full recordings are huge (3440x1440 at 120 fps), so only their keyframes are decoded.
// Light copies made at 2 fps or less are read whole.
function frameRate(file) {
  const out = execFileSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate", "-of", "csv=p=0", file], { encoding: "utf8" });
  const [a, b] = out.trim().split(",")[0].split("/").map(Number);
  return b ? a / b : a;
}

function readSamples(file, keyframesOnly) {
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

// { stats, readable, matches } of one recording. `side` forces our scoreboard row (0 top, 1 bottom).
export async function readReplay(file, { side = null, everyFrame = false } = {}) {
  const { stats, samples } = await readSamples(file, !everyFrame && frameRate(file) > 2);
  return {
    stats,
    readable: samples.filter((s) => s && s.clock !== null && s.scores !== null).length,
    matches: splitMatches(samples).map((m) => readMatch(m, side)),
  };
}

// One JPEG of the game area (16:9) at second `t`.
export function still(file, t, width = 960) {
  return execFileSync(FFMPEG, [
    "-v", "error", "-ss", String(Math.max(0, t)), "-i", file, "-frames:v", "1",
    "-vf", `crop='min(iw,ih*16/9)':ih,scale=${width}:-2`, "-q:v", "4", "-f", "mjpeg", "-",
  ], { maxBuffer: 1 << 26 });
}
