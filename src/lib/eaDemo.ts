// Synthetic EA match in the real response shape, for the dev-only sample pages (no Supabase). Us = "1", them = "77".

const player = (name: string, pos: string, goals: number, rating: number, events: string) => ({
  playername: name, pos, goals: String(goals), assists: "0", shots: "3", passesmade: "20", passattempts: "26",
  tacklesmade: "3", tackleattempts: "7", redcards: "0", rating: String(rating),
  reflexSaves: pos === "goalkeeper" ? "2" : "0", parrySaves: pos === "goalkeeper" ? "1" : "0",
  match_event_aggregate_0: `215:20,216:6,217:2,218:1,214:${goals},${events}`,
});

export function demoEaMatch(gf: number, ga: number, humanGk: boolean) {
  return {
    matchId: "1000000000001",
    clubs: { "1": { goals: String(gf), winnerByDnf: "0" }, "77": { goals: String(ga), winnerByDnf: "0" } },
    players: {
      "1": {
        x: player("Armelin_9", "forward", gf, 8.4, "13:2,19:1,24:15,26:4,28:1,152:3,107:4,106:1,110:2,109:1"),
        y: player("Armelin_5", "defender", 0, 6.9, "13:1,18:1,14:1,24:12,26:6,28:2,105:1,106:2,108:6,109:2,6:4"),
      },
      "77": {
        a: player("Zagueiro_Bravo", "defender", 0, 6.8, "18:2,19:1,24:10,26:6,28:4,105:3,106:2,108:5,109:1,6:3"),
        b: player("CamisaDez", "forward", ga, 7.9, "13:2,14:1,24:13,26:4,28:1,36:2,37:4,152:5,106:3,107:6,110:1"),
        ...(humanGk ? { c: player("Paredão", "goalkeeper", 0, 7.1, "24:9,28:11") } : {}),
      },
    },
  };
}
