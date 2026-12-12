// Decodes the per-player `match_event_aggregate_0..3` counters from EA's clubs/matches response
// ("215:21,216:5,30:8": event id, then count) into named stats.
//
// Ported from fc27-clubs-api (src/fc_clubs_api/events.py, MIT License, Copyright (c) 2025 Erkan Dogan,
// https://github.com/1erkandogan/fc27-clubs-api), which takes the mapping from the community research at
// https://github.com/Interactive-63/eafc-pro-clubs-api-research. Only the mappings that research rates as
// confirmed / high confidence are listed. EA does not document these ids, so they may change.

type EventStat = readonly [name: string, add: readonly number[], subtract?: readonly number[]];

export const EVENT_STATS: readonly EventStat[] = [
  // Passing
  ["passesCompleted", [215]],
  ["passesFailed", [216]],
  ["passesCompletedForward", [30]],
  ["passesCompletedBackward", [32]],
  ["passesCompletedSideways", [34]],
  ["passesCompletedDirectionUnknown", [215], [30, 32, 34]],
  ["passesCompletedShort", [24]],
  ["passesCompletedMedium", [26]],
  ["passesCompletedLong", [28]],
  ["passesCompletedCross", [36]],
  ["passesCompletedLengthUnknown", [215], [24, 26, 28, 36]],
  ["passesFailedForward", [31]],
  ["passesFailedBackward", [33]],
  ["passesFailedSideways", [35]],
  ["passesFailedDirectionUnknown", [216], [31, 33, 35]],
  ["passesFailedShort", [25]],
  ["passesFailedMedium", [27]],
  ["passesFailedLong", [29]],
  ["passesFailedCross", [37]],
  ["passesFailedLengthUnknown", [216], [25, 27, 29, 37]],
  ["firstTimePasses", [143]],
  ["switchesOfPlay", [144]],
  ["flairPasses", [147]],
  ["throughPasses", [152]],
  ["offsidePasses", [153]],
  // Shooting and goals
  ["shots", [217, 218]],
  ["shotsOnTarget", [217]],
  ["shotsOnTargetInsideBox", [13]],
  ["shotsOnTargetOutsideBox", [18]],
  ["shotsOffTarget", [218]],
  ["shotsOffTargetInsideBox", [14]],
  ["shotsOffTargetOutsideBox", [19]],
  ["shotsSaved", [202]],
  ["goals", [214]],
  ["goalsFirstTime", [128]],
  ["goalsWeakFoot", [131]],
  ["goalsOffPost", [136]],
  ["assists", [11]],
  ["secondAssists", [115]],
  ["throughBallAssists", [118]],
  // Dribbling
  ["dribblesCompleted", [174]],
  ["dribblesCarried", [97]],
  ["dribblesBeat", [112], [38]],
  ["dribblesSkillMoveBeat", [38]],
  // Defending
  ["tacklesWon", [0]],
  ["tacklesLost", [1]],
  ["standingTacklesWon", [229]],
  ["slidingTacklesWon", [230]],
  ["cleanTackles", [164]],
  ["dangerousTackles", [163]],
  ["interceptions", [6]],
  ["opponentsDispossessed", [158]],
  ["crossesBlocked", [156]],
  ["aerialDuelsWonAttacking", [265]],
  ["aerialDuelsWonDefending", [266]],
  ["goodDirectionSaves", [267]],
  // Possession
  ["possessionLostDefensiveThird", [105]],
  ["possessionLostMiddleThird", [106]],
  ["possessionLostAttackingThird", [107]],
  ["possessionWonDefensiveThird", [108]],
  ["possessionWonMiddleThird", [109]],
  ["possessionWonAttackingThird", [110]],
  // Discipline and set pieces
  ["foulsConceded", [2, 3]],
  ["foulsConcededDefensiveThird", [3]],
  ["foulsWon", [4]],
  ["yellowCards", [95, 213]],
  ["yellowCardsImmediate", [95]],
  ["yellowCardsDelayed", [213]],
  ["penaltiesConceded", [94]],
  ["cornersConceded", [10]],
  ["cornersTaken", [145]],
  // Positioning and in-game feedback
  ["inPosition", [111]],
  ["outOfPosition", [219]],
  ["outOfPositionSeverity1", [99]],
  ["outOfPositionSeverity2", [100]],
  ["outOfPositionSeverity3", [101]],
  ["outOfPositionSeverity4", [102]],
  ["outOfPositionSeverity5", [103]],
  ["feedbackUseTheBall", [212]],
  ["feedbackPickYourPass", [207]],
  ["feedbackNoGoodOption", [175]],
  ["feedbackGoodOptionTaken", [176]],
  ["feedbackBestOptionTaken", [177]],
  ["feedbackShouldHavePassedElsewhere", [182]],
  ["feedbackChoseToPass", [183]],
];

const AGGREGATE_PREFIX = "match_event_aggregate_";

// Merges a raw player's aggregate strings into {eventId: count}. Malformed pairs are skipped and ids that
// appear in several buckets are summed.
export function parseEventAggregates(player: Record<string, unknown>): Map<number, number> {
  const counts = new Map<number, number>();
  for (const [key, value] of Object.entries(player)) {
    if (!key.startsWith(AGGREGATE_PREFIX) || typeof value !== "string") continue;
    for (const pair of value.split(",")) {
      const match = /^(\d{1,6}):(\d{1,9})$/.exec(pair.trim());
      if (!match) continue;
      const event = Number(match[1]);
      counts.set(event, (counts.get(event) ?? 0) + Number(match[2]));
    }
  }
  return counts;
}

// Every stat in EVENT_STATS for one raw player. Remainder stats (with `subtract`) are floored at 0.
export function decodeEvents(player: Record<string, unknown>): Record<string, number> {
  const counts = parseEventAggregates(player);
  const total = (events: readonly number[]) => events.reduce((sum, event) => sum + (counts.get(event) ?? 0), 0);
  return Object.fromEntries(EVENT_STATS.map(([name, add, subtract]) => [
    name,
    subtract ? Math.max(0, total(add) - total(subtract)) : total(add),
  ]));
}
