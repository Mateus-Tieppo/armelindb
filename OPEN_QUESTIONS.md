# Open questions

Answered items move into [CONTEXT.md](CONTEXT.md).

## Round 2

1. **Old-school look**: which reference? e.g. a 2000s Brazilian football portal/forum
   (tables, Verdana 11px, gradient header bars, tiny crest GIFs), Windows 98/XP style, or
   GeoCities-style Web 1.0. A link or screenshot would help. Does Armelin FC have a crest/colors?
2. **Autocomplete vs. suggestions**: "no suggestions" means no "did you mean…?" for typos.
   Can the name field still list existing teams **as you type** (prefix/contains match)?
   That's how the lookup during matchmaking would work.
3. **Minimum match form**: opponent, score, date (auto), penalties yes/no + shootout score.
   Anything else that should always be filled in?
4. **Placement events.** Which of these should be recorded (all optional per match)?
   - a. Their penalty takers: where on the goal plus the result (goal/saved/missed).
   - b. Their GK on our penalties: which way he dove plus where we shot plus the result.
   - c. Open-play goals **we scored**: where on the goal (shows their GK's weak spots).
   - d. Open-play goals **we conceded**: where on the goal.
   - e. Where on the **pitch** shots/goals came from (pitch map, not goal map).
   - f. Where they attack/defend: pitch zones, or a free-form drawing on the pitch?
5. **The point from Q19** that you said you'd bring later.
6. **Tags/formation workshop**: should I draft a first catalog (`TAGS.md`) for you to cut down,
   or do you want to send yours first?
7. **Platform you play on**. This is only relevant for recording replays and for the EA endpoints below;
   it still isn't a field on teams.
8. **EA Pro Clubs endpoints**: in past FC editions, EA's Pro Clubs site has used unofficial,
   undocumented JSON endpoints listing a club's recent matches (opponent name, score,
   player stats). If they exist for FC 27, matches could be **auto-created** and you'd only add
   the scouting info. Risks: unofficial (can break or block server requests), only the last few
   matches, needs a platform parameter. Should I run a spike on this?

## Answers to your questions

- **Q12 (our side)**: I meant logging our lineup/scorers per match. You want the focus on the
  opponent, so it's dropped.
- **Q13 (screenshot)**: FC has a post-match stats screen (possession, shots, xG, passes…).
  Getting a screenshot off the console means going through the PS/Xbox app, so it's slow.
  Options: (a) an optional image attachment, nothing typed; (b) later, AI reads the numbers from the image.
  If the EA endpoints work, they may already give us these stats for free.
- **Replay AI analysis**:
  - FC doesn't export full replays as files, so someone has to **record** the match (console
    capture, PC capture/OBS, or a capture card).
  - Files are hundreds of MB to a few GB. Supabase free storage is 1 GB, so we'd store a link
    (unlisted YouTube/Drive) or keep files on the notebook.
  - Realistic output: qualitative summaries ("they build up through the left, press high
    after losing the ball, the CDM drops between the CBs"). Exact pass counts or pass networks from
    broadcast video are research-level hard and unreliable.
  - Long-running and costs per match, so it goes in a background worker (notebook), not Vercel.
  - Plan: leave room for it in the data model now; build it after v1 is in use.
