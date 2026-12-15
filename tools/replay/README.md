# Replay reader and report

Reads a Pro Clubs recording on the PC that has it, tells when each goal happened, and writes a draft report. Nothing is
uploaded. No AI model is needed: the scoreboard always has the same font and position, so each digit is compared with a
template, and the report's sentences are written by code.

## Report

1. Open the EA link that the program prints and save the page as `ea.json` in the video's folder. Without it the report
   only has the goals. EA keeps the last 10 league matches.
2. **Windows**: drag the video onto `relatorio.cmd`. **Terminal**: `node tools/replay/report.mjs "replay.mp4"`.

It creates the folder `<video> - relatorio` with one Markdown file per match, the same content as JSON, and four stills
before each goal. The EA match is found by time, so the file must keep NVIDIA's name (date and hour) or you pass
`--inicio "2026-12-14 20:48"`.

What counts as good or bad for us (everything else goes to "Outros números"):

| Signal | Limit |
|---|---|
| Shots | 3 or more of difference |
| Their shots from inside our box | 70% or more is bad, 40% or less is good |
| Pass accuracy | 5 points of difference |
| Through balls | 8 of difference |
| Interceptions | 5 of difference |
| Balls lost in our defence | 3 or more is bad |
| Balls won in attack | 3 or more is good, 0 is bad |

These limits are a starting point, not something measured. Change them in `facts.mjs`.

### Where AI is used

`--ver-lances` shows the stills of each goal to a vision model in Ollama (default `qwen2.5vl:7b`) and asks four closed
questions, twice. Answers that repeat are added as "Palpite da IA, sem conferência". **Its accuracy hasn't been measured
yet**, so it is off by default.

Wording by a model was tried and dropped (2026-12-15): in 7 real answers on a GTX 1660 Super, `qwen2.5:7b` always added
something false, such as "dois gols nos minutos extras" when one was at 68'.

## Timeline only

Needs Node 22.18+ and ffmpeg (on Windows: `winget install Gyan.FFmpeg`, then open a new terminal).

- **Windows**: drag the video onto `ler-replay.cmd`. It saves `<video>.timeline.json` next to the video.
- **Terminal**: `node tools/replay/read-replay.mjs "replay.mp4" --json timeline.json`

| Option | Effect |
|---|---|
| `--nos=cima` / `--nos=baixo` | Which scoreboard row is ours, when `AFC` isn't found |
| `--tudo` | Decode every frame instead of only keyframes (slow) |

`FFMPEG` and `FFPROBE` can point to the programs when they aren't in the PATH.

## How it works

1. `read-replay.mjs`: ffmpeg decodes the keyframes (about one per second in NVIDIA recordings) and crops the scoreboard.
2. `hud.mjs`: checks that the scoreboard is there, then reads the clock and both scores. Unsure means `null`.
3. `timeline.mjs`: splits the file into matches and turns score changes into goals.

## Checked against real matches (2026-12-14)

Five recordings, six matches. Every score equals the goals in EA's player events, including the two matches the
opponent quit (EA records those as 3 x 0). The 15 goals found were checked by score; minutes agree with the
post-match panel where we had it.

## Limits

- Digits 4 to 9 in the score come from the clock's font and haven't been seen in a recording yet (it warns).
- Only recordings at 3440x1440 were tested. 16:9 should work, because the HUD is cut from a centred 16:9 area.
- Goals from before the recording starts can't be found (it warns).
- The minute is the clock just before the score changed, so it can differ by one from the game's panel.
- It doesn't know who scored. That comes from EA's data.
