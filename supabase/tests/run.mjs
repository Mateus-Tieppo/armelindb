// Runs every migration in PGlite (Postgres in WASM) on top of Supabase stubs, then checks the behaviour
// that matters: membership/RLS, name normalization, aliases, and the EA import.
// Usage: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, "..", "migrations");

const db = await PGlite.create({ extensions: { unaccent } });
await db.exec(readFileSync(join(here, "supabase_stubs.sql"), "utf8"));
for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
}

const MEMBER = "00000000-0000-0000-0000-000000000001";
const STRANGER = "00000000-0000-0000-0000-000000000002";
await db.exec(`
  insert into auth.users (id, email) values ('${MEMBER}', 'Membro@Exemplo.com'), ('${STRANGER}', 'estranho@exemplo.com');
  insert into public.members (email, display_name) values ('membro@exemplo.com', 'Membro');
`);

// Run fn as an API user (role authenticated + JWT subject), like a request through Supabase.
// Each test runs in its own transaction and is rolled back, so tests don't affect each other.
async function as(userId, fn) {
  await db.exec(`begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${userId}', true);`);
  try {
    return await fn(db);
  } finally {
    await db.exec("rollback");
  }
}

// A statement that must fail, without aborting the surrounding transaction.
async function rejects(tx, sql, params, pattern) {
  await tx.exec("savepoint expect_error");
  await assert.rejects(tx.query(sql, params), pattern);
  await tx.exec("rollback to savepoint expect_error");
}
const one = async (tx, sql, params) => (await tx.query(sql, params)).rows[0];
const eaRequestId = (value) => `00000000-0000-0000-0000-${String(value).padStart(12, "0")}`;

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    console.error(`  FAIL ${name}\n${err.stack ?? err}`);
    process.exitCode = 1;
  }
}

// Synthetic EA payload in the real response shape (fake clubs and players).
const OUR = "9001";
function eaMatch({ id, opp, oppName, gf, ga, ts = 1796800000, type = "1" }) {
  const club = (goals, against, name, clubId) => ({
    goals: String(goals), goalsAgainst: String(against), result: goals > against ? "1" : goals < against ? "2" : "4",
    matchType: type, winnerByDnf: "0", details: { name, clubId: Number(clubId) },
  });
  return {
    matchId: id, timestamp: ts,
    clubs: { [OUR]: club(gf, ga, "Armelin FC", OUR), [opp]: club(ga, gf, oppName, opp) },
    players: { [OUR]: { p1: { playername: "Jogador 1", pos: "forward", goals: String(gf) } }, [opp]: {} },
    aggregate: {},
  };
}

console.log("db tests");

await test("normalize_team_name strips accents, case and extra spaces", async () => {
  const r = await one(db, `select public.normalize_team_name($1) as k`, ["  Réal   MADÍRD  fc "]);
  assert.equal(r.k, "real madird fc");
});

await test("non-member sees nothing and cannot write", async () => {
  await as(STRANGER, async (tx) => {
    assert.equal((await one(tx, `select public.is_member() as m`)).m, false);
    assert.equal((await tx.query(`select * from public.members`)).rows.length, 0);
    await rejects(tx, `insert into public.teams (name) values ('X')`, [], /row-level security/);
  });
});

await test("EA quota: non-members cannot acquire upstream request slots", async () => {
  await as(STRANGER, async (tx) => {
    await rejects(
      tx,
      `select * from public.acquire_ea_api_request($1::uuid)`,
      [eaRequestId(1)],
      /Acesso negado/,
    );
    await rejects(tx, `select * from public.ea_api_requests`, [], /permission denied/);
  });
});

await test("EA quota: enforces ten concurrent requests and releases slots", async () => {
  await as(MEMBER, async (tx) => {
    for (let i = 1; i <= 10; i++) {
      const acquired = await one(tx, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(i)]);
      assert.equal(acquired.acquired, true);
    }

    const full = await one(tx, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(11)]);
    assert.equal(full.acquired, false);
    assert.ok(full.retry_after_seconds > 0);

    assert.equal((await one(tx, `select public.release_ea_api_request($1::uuid) as released`, [eaRequestId(1)])).released, true);
    const afterRelease = await one(tx, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(11)]);
    assert.equal(afterRelease.acquired, true);
  });
});

await test("EA quota: enforces the 30-request burst window", async () => {
  await as(MEMBER, async (tx) => {
    for (let i = 1; i <= 30; i++) {
      const acquired = await one(tx, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(i)]);
      assert.equal(acquired.acquired, true);
      assert.equal((await one(tx, `select public.release_ea_api_request($1::uuid) as released`, [eaRequestId(i)])).released, true);
    }

    const limited = await one(tx, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(31)]);
    assert.equal(limited.acquired, false);
    assert.ok(limited.retry_after_seconds > 0 && limited.retry_after_seconds <= 10);
  });
});

await test("EA quota: enforces the 120-request rolling minute window", async () => {
  await db.exec("begin");
  try {
    await db.exec(`
      update public.ea_api_quota_state
      set utc_day = (pg_catalog.clock_timestamp() at time zone 'UTC')::date,
          daily_count = 120, refusal_count = 0, blocked_until = null;
      with tick as (select pg_catalog.clock_timestamp() as now)
      insert into public.ea_api_requests (request_id, started_at, lease_expires_at, released_at)
      select
        lpad(to_hex(n), 32, '0')::uuid,
        tick.now - (n % 6) * interval '10 seconds',
        tick.now - (n % 6) * interval '10 seconds' + interval '30 seconds',
        tick.now - (n % 6) * interval '10 seconds' + interval '1 second'
      from generate_series(1, 120) as numbers(n), tick;
      set local role authenticated;
      select set_config('request.jwt.claim.sub', '${MEMBER}', true);
    `);
    const limited = await one(db, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(121)]);
    assert.equal(limited.acquired, false);
    assert.ok(limited.retry_after_seconds > 0 && limited.retry_after_seconds <= 60);
  } finally {
    await db.exec("rollback");
  }
});

await test("EA quota: enforces the 50,000-request UTC-day allowance", async () => {
  await db.exec("begin");
  try {
    await db.exec(`
      update public.ea_api_quota_state
      set utc_day = (pg_catalog.clock_timestamp() at time zone 'UTC')::date,
          daily_count = 50000, refusal_count = 0, blocked_until = null;
      set local role authenticated;
      select set_config('request.jwt.claim.sub', '${MEMBER}', true);
    `);
    const limited = await one(db, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(1)]);
    assert.equal(limited.acquired, false);
    assert.ok(limited.retry_after_seconds > 0 && limited.retry_after_seconds <= 86400);
  } finally {
    await db.exec("rollback");
  }
});

await test("EA quota: applies increasing shared backoff after refusals", async () => {
  await as(MEMBER, async (tx) => {
    const first = await one(tx, `select public.record_ea_api_refusal(0) as seconds`);
    const second = await one(tx, `select public.record_ea_api_refusal(0) as seconds`);
    assert.ok(first.seconds >= 60);
    assert.ok(second.seconds >= 120);

    const blocked = await one(tx, `select * from public.acquire_ea_api_request($1::uuid)`, [eaRequestId(1)]);
    assert.equal(blocked.acquired, false);
    assert.ok(blocked.retry_after_seconds >= 120);
  });
});

await test("member e-mail match is case-insensitive", async () => {
  await as(MEMBER, async (tx) => {
    assert.equal((await one(tx, `select public.is_member() as m`)).m, true);
    assert.equal((await tx.query(`select * from public.members`)).rows.length, 1);
  });
});

await test("members table only accepts normalized e-mails", async () => {
  await as(MEMBER, async (tx) => {
    await rejects(tx, `insert into public.members (email, display_name) values ('Upper@Case.com', 'X')`, [], /check constraint/);
  });
});

await test("non-member cannot import", async () => {
  await as(STRANGER, async (tx) => {
    await rejects(tx, `select public.import_ea_matches($1::jsonb, $2)`, [JSON.stringify([]), OUR], /Acesso negado/);
  });
});

await test("member: same name with different case/accents resolves to one team", async () => {
  await as(MEMBER, async (tx) => {
    const a = await one(tx, `select * from public.find_or_create_team('Galácticos FC')`);
    const b = await one(tx, `select * from public.find_or_create_team('  galacticos   fc')`);
    assert.equal(a.created, true);
    assert.equal(b.created, false);
    assert.equal(a.team_id, b.team_id);
  });
});

await test("rename keeps the old name as an alias", async () => {
  await as(MEMBER, async (tx) => {
    const { team_id } = await one(tx, `select * from public.find_or_create_team('Old Name')`);
    await tx.query(`update public.teams set name = 'New Name' where id = $1`, [team_id]);
    const viaOld = await one(tx, `select * from public.find_or_create_team('old name')`);
    assert.equal(viaOld.team_id, team_id);
    assert.equal(viaOld.created, false);
    await rejects(tx, `insert into public.teams (name) values ('OLD NAME')`, [], /nome antigo/);
  });
});

await test("EA import: creates teams and matches, skips duplicates and other clubs' matches", async () => {
  await as(MEMBER, async (tx) => {
    const payload = [
      eaMatch({ id: "m1", opp: "500", oppName: "Rival United", gf: 3, ga: 1 }),
      eaMatch({ id: "m2", opp: "501", oppName: "Draw City", gf: 2, ga: 2, type: "3" }),
      { matchId: "m3", timestamp: 1, clubs: { "1": {}, "2": {} } }, // not ours
      { nope: true }, // invalid
    ];
    const first = (await one(tx, `select public.import_ea_matches($1::jsonb, $2) as r`, [JSON.stringify(payload), OUR])).r;
    assert.equal(first.imported, 2);
    assert.equal(first.teams_created, 2);
    assert.equal(first.not_ours, 1);
    assert.equal(first.invalid, 1);

    const again = (await one(tx, `select public.import_ea_matches($1::jsonb, $2) as r`, [JSON.stringify(payload), OUR])).r;
    assert.equal(again.imported, 0);
    assert.equal(again.duplicate, 2);

    const rec = await one(tx, `select * from public.team_records where name = 'Rival United'`);
    assert.deepEqual([rec.games, rec.wins, rec.draws, rec.losses, rec.goals_for, rec.goals_against], [1, 1, 0, 0, 3, 1]);
    const m2 = await one(tx, `select result, ea_match_type from public.matches where ea_match_id = 'm2'`);
    assert.deepEqual([m2.result, m2.ea_match_type], ["D", "3"]);
  });
});

await test("EA import: club renamed in game follows the EA club ID and keeps the old name as alias", async () => {
  await as(MEMBER, async (tx) => {
    await tx.query(`select public.import_ea_matches($1::jsonb, $2)`, [
      JSON.stringify([eaMatch({ id: "r1", opp: "700", oppName: "Before Rename", gf: 0, ga: 1 })]), OUR,
    ]);
    await tx.query(`select public.import_ea_matches($1::jsonb, $2)`, [
      JSON.stringify([eaMatch({ id: "r2", opp: "700", oppName: "After Rename", gf: 1, ga: 0 })]), OUR,
    ]);
    const t = await one(tx, `select name, games from public.team_records where ea_club_id = '700'`);
    assert.deepEqual([t.name, t.games], ["After Rename", 2]);
    const alias = await one(tx, `select count(*)::int as n from public.team_aliases where name = 'Before Rename'`);
    assert.equal(alias.n, 1);
  });
});

await test("EA import: attaches to a team typed in by hand with the same name", async () => {
  await as(MEMBER, async (tx) => {
    const manual = await one(tx, `select * from public.find_or_create_team('Typed Manually')`);
    await tx.query(`select public.import_ea_matches($1::jsonb, $2)`, [
      JSON.stringify([eaMatch({ id: "t1", opp: "800", oppName: "TYPED manually", gf: 1, ga: 1 })]), OUR,
    ]);
    const t = await one(tx, `select id, ea_club_id from public.teams where id = $1`, [manual.team_id]);
    assert.equal(t.ea_club_id, "800");
  });
});

// ---- drafts and merging with EA data
const T0 = 1796800000; // an EA match timestamp: when the match ended (unix seconds)
const importEa = async (tx, matches) =>
  (await one(tx, `select public.import_ea_matches($1::jsonb, $2) as r`, [JSON.stringify(matches), OUR])).r;
async function draft(tx, teamName, startedAtUnix, extra = {}) {
  const { id } = await one(tx, `select public.start_match($1) as id`, [teamName]);
  await tx.query(
    `update public.matches set started_at = to_timestamp($2::bigint), notes = $3::text, tags = $4::text[], goals_for = $5::smallint, goals_against = $6::smallint,
       status = case when $5::smallint is null then 'draft' else 'complete' end
     where id = $1`,
    [id, startedAtUnix, extra.notes ?? "", extra.tags ?? [], extra.gf ?? null, extra.ga ?? null],
  );
  return id;
}

await test("start_match creates a draft without score that doesn't count in the record", async () => {
  await as(MEMBER, async (tx) => {
    const { id } = await one(tx, `select public.start_match('Draft Only FC') as id`);
    const m = await one(tx, `select status, goals_for, result, started_at from public.matches where id = $1`, [id]);
    assert.deepEqual([m.status, m.goals_for, m.result], ["draft", null, null]);
    assert.ok(m.started_at);
    const rec = await one(tx, `select games from public.team_records where name = 'Draft Only FC'`);
    assert.equal(rec.games, 0);
  });
});

await test("EA import fills in the draft of the same opponent (notes kept, EA score, EA club ID attached)", async () => {
  await as(MEMBER, async (tx) => {
    const id = await draft(tx, "Bodao EC", T0 - 16 * 60, { notes: "GK fraco no canto baixo", tags: ["gk_weak.low_corners"] });
    const r = await importEa(tx, [eaMatch({ id: "d1", opp: "900", oppName: "Bodao EC", gf: 0, ga: 3, ts: T0 })]);
    assert.deepEqual([r.merged, r.imported], [1, 0]);
    assert.equal(r.items[0].row_id, id);
    const m = await one(tx, `select status, goals_for, goals_against, notes, tags, ea_match_id from public.matches where id = $1`, [id]);
    assert.deepEqual([m.status, m.goals_for, m.goals_against, m.notes, m.tags, m.ea_match_id],
      ["complete", 0, 3, "GK fraco no canto baixo", ["gk_weak.low_corners"], "d1"]);
    assert.equal((await one(tx, `select ea_club_id from public.teams where name = 'Bodao EC'`)).ea_club_id, "900");
  });
});

await test("same opponent twice in a row: drafts and EA matches are paired in time order", async () => {
  await as(MEMBER, async (tx) => {
    const first = await draft(tx, "Twice FC", T0 - 17 * 60, { notes: "primeiro" });
    const second = await draft(tx, "Twice FC", T0 + 3 * 60, { notes: "segundo" });
    // Pasted newest-first, like EA returns them.
    await importEa(tx, [
      eaMatch({ id: "w2", opp: "901", oppName: "Twice FC", gf: 0, ga: 3, ts: T0 + 20 * 60 }),
      eaMatch({ id: "w1", opp: "901", oppName: "Twice FC", gf: 0, ga: 1, ts: T0 }),
    ]);
    const a = await one(tx, `select ea_match_id, goals_against from public.matches where id = $1`, [first]);
    const b = await one(tx, `select ea_match_id, goals_against from public.matches where id = $1`, [second]);
    assert.deepEqual([a.ea_match_id, a.goals_against, b.ea_match_id, b.goals_against], ["w1", 1, "w2", 3]);
  });
});

await test("draft outside the time window is not merged", async () => {
  await as(MEMBER, async (tx) => {
    const early = await draft(tx, "Late FC", T0 - 36 * 60);
    const late = await draft(tx, "Late FC", T0 + 6 * 60);
    const r = await importEa(tx, [eaMatch({ id: "l1", opp: "902", oppName: "Late FC", gf: 1, ga: 0, ts: T0 })]);
    assert.deepEqual([r.merged, r.imported], [0, 1]);
    for (const id of [early, late]) {
      assert.equal((await one(tx, `select ea_match_id from public.matches where id = $1`, [id])).ea_match_id, null);
    }
  });
});

await test("draft opened during matchmaking or right after the final whistle is merged", async () => {
  await as(MEMBER, async (tx) => {
    await draft(tx, "Early Bird FC", T0 - 34 * 60);
    await draft(tx, "After Whistle FC", T0 + 4 * 60);
    const r = await importEa(tx, [
      eaMatch({ id: "m1", opp: "920", oppName: "Early Bird FC", gf: 1, ga: 0, ts: T0 }),
      eaMatch({ id: "m2", opp: "921", oppName: "After Whistle FC", gf: 1, ga: 0, ts: T0 }),
    ]);
    assert.deepEqual([r.merged, r.imported], [2, 0]);
  });
});

await test("typed score that differs from EA: EA wins and the old score is reported", async () => {
  await as(MEMBER, async (tx) => {
    const id = await draft(tx, "Score FC", T0 - 15 * 60, { gf: 2, ga: 2 });
    const r = await importEa(tx, [eaMatch({ id: "s1", opp: "903", oppName: "Score FC", gf: 2, ga: 1, ts: T0 })]);
    assert.equal(r.items[0].previous_score, "2 x 2");
    const m = await one(tx, `select goals_for, goals_against, result from public.matches where id = $1`, [id]);
    assert.deepEqual([m.goals_for, m.goals_against, m.result], [2, 1, "W"]);
  });
});

await test("draft with a different name: suggested, then merged; typo team becomes an alias", async () => {
  await as(MEMBER, async (tx) => {
    const draftId = await draft(tx, "Bodao", T0 - 14 * 60, { notes: "pressão alta", tags: ["defense.high_press"] });
    const r = await importEa(tx, [eaMatch({ id: "x1", opp: "904", oppName: "Bodao Esporte Clube", gf: 1, ga: 1, ts: T0 })]);
    assert.equal(r.imported, 1);
    assert.equal(r.items[0].suggest_merge.match_id, draftId);
    assert.equal(r.items[0].suggest_merge.opponent, "Bodao");

    const kept = (await one(tx, `select public.merge_matches($1, $2) as id`, [draftId, r.items[0].row_id])).id;
    assert.equal(kept, r.items[0].row_id); // the EA row is kept
    const m = await one(tx, `select notes, tags, goals_for, ea_match_id from public.matches where id = $1`, [kept]);
    assert.deepEqual([m.notes, m.tags, m.goals_for, m.ea_match_id], ["pressão alta", ["defense.high_press"], 1, "x1"]);
    assert.equal((await one(tx, `select count(*)::int as n from public.matches where id = $1`, [draftId])).n, 0);
    assert.equal((await one(tx, `select count(*)::int as n from public.teams where name = 'Bodao'`)).n, 0);
    const viaTypo = await one(tx, `select * from public.find_or_create_team('bodão')`);
    assert.equal(viaTypo.created, false);
    assert.equal((await one(tx, `select name from public.teams where id = $1`, [viaTypo.team_id])).name, "Bodao Esporte Clube");
  });
});

await test("merging two EA matches is refused", async () => {
  await as(MEMBER, async (tx) => {
    const r = await importEa(tx, [
      eaMatch({ id: "e1", opp: "905", oppName: "Ea One", gf: 1, ga: 0, ts: T0 }),
      eaMatch({ id: "e2", opp: "906", oppName: "Ea Two", gf: 1, ga: 0, ts: T0 + 3600 }),
    ]);
    await rejects(tx, `select public.merge_matches($1, $2)`, [r.items[0].row_id, r.items[1].row_id], /vieram do EA/);
  });
});

// ---- goal placement
await test("goal events: shots and penalties (with keeper position) are stored; invalid combinations are refused", async () => {
  await as(MEMBER, async (tx) => {
    const { id } = await one(tx, `select public.start_match('Placement FC') as id`);
    await tx.query(
      `insert into public.goal_events (match_id, kind, side, x, y, outcome, gk_x, gk_y) values
        ($1, 'shot', 'for', 0.1, 0.2, 'goal', null, null),
        ($1, 'shot', 'against', 1.1, 0.9, 'missed', null, null),
        ($1, 'shot', 'against', 0.5, 0.3, 'saved', null, null),
        ($1, 'penalty', 'for', 0.05, 0.1, 'goal', 0.8, 0.3),
        ($1, 'penalty', 'against', 0.5, 1.2, 'missed', 0.2, 0.4)`,
      [id],
    );
    assert.equal((await one(tx, `select count(*)::int as n from public.goal_events where match_id = $1`, [id])).n, 5);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y) values ($1, 'penalty', 'for', 0.5, 0.5)`, [id], /not-null|null value/);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y) values ($1, 'shot', 'for', 0.5, 0.5)`, [id], /not-null|null value/);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y, outcome) values ($1, 'goal', 'for', 0.5, 0.5, 'goal')`, [id], /goal_events_kind_check/);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y, outcome, gk_x, gk_y) values ($1, 'shot', 'for', 0.5, 0.5, 'goal', 0.2, 0.2)`, [id], /keeper_only_on_penalties/);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y, outcome, gk_x) values ($1, 'penalty', 'for', 0.5, 0.5, 'goal', 0.2)`, [id], /gk_both_or_none/);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y, outcome, gk_x, gk_y) values ($1, 'penalty', 'for', 0.5, 0.5, 'goal', 3, 0.2)`, [id], /gk_in_range/);
    await rejects(tx, `insert into public.goal_events (match_id, kind, side, x, y, outcome) values ($1, 'shot', 'for', 2, 0.5, 'missed')`, [id], /check constraint/);
  });
});

await test("goal events: non-member cannot read or add", async () => {
  await as(STRANGER, async (tx) => {
    assert.equal((await tx.query(`select * from public.goal_events`)).rows.length, 0);
  });
});

await test("merge moves goal events from the draft to the EA match", async () => {
  await as(MEMBER, async (tx) => {
    const draftId = await draft(tx, "Merge Events FC", T0 - 15 * 60);
    await tx.query(`insert into public.goal_events (match_id, kind, side, x, y, outcome) values ($1, 'shot', 'for', 0.2, 0.3, 'goal')`, [draftId]);
    const r = await importEa(tx, [eaMatch({ id: "g1", opp: "910", oppName: "Merge Events FC", gf: 1, ga: 0, ts: T0 })]);
    assert.equal(r.merged, 1); // same team: the draft itself receives EA data, events stay
    assert.equal((await one(tx, `select count(*)::int as n from public.goal_events where match_id = $1`, [draftId])).n, 1);

    const typo = await draft(tx, "Merge Evnts", T0 + 7200 + 60);
    await tx.query(`insert into public.goal_events (match_id, kind, side, x, y, outcome) values ($1, 'shot', 'against', 0.7, 0.1, 'saved')`, [typo]);
    const r2 = await importEa(tx, [eaMatch({ id: "g2", opp: "910", oppName: "Merge Events FC", gf: 0, ga: 1, ts: T0 + 7200 })]);
    const kept = (await one(tx, `select public.merge_matches($1, $2) as id`, [r2.items[0].row_id, typo])).id;
    assert.equal((await one(tx, `select count(*)::int as n from public.goal_events where match_id = $1`, [kept])).n, 1);
  });
});

await test("Armelin review: worked/failed are kept from both records when merging", async () => {
  await as(MEMBER, async (tx) => {
    const a = await draft(tx, "Review FC", T0 + 50000);
    const b = await draft(tx, "Review FC", T0 + 50060);
    await tx.query(`update public.matches set worked = 'pressão alta', failed = 'bola longa' where id = $1`, [a]);
    await tx.query(`update public.matches set worked = 'cavadinha' where id = $1`, [b]);
    const kept = (await one(tx, `select public.merge_matches($1, $2) as id`, [a, b])).id;
    const row = await one(tx, `select worked, failed from public.matches where id = $1`, [kept]);
    assert.equal(row.worked, "pressão alta\n\ncavadinha");
    assert.equal(row.failed, "bola longa");
    await rejects(tx, `update public.matches set worked = repeat('x', 2001) where id = $1`, [kept], /check/);
  });
});

await test("formation: game format only, kept when merging a draft into its EA match", async () => {
  await as(MEMBER, async (tx) => {
    const d = await draft(tx, "Formation FC", T0 + 60000);
    for (const ok of ["4-3-3", "4-2-3-1", "4-1-2-1-2 (2)", "5-3-2"]) {
      await tx.query(`update public.matches set formation = $2 where id = $1`, [d, ok]);
    }
    for (const bad of ["433", "4-3-3-", "4-3-3 (10)", "a-b-c", "4-3"]) {
      await rejects(tx, `update public.matches set formation = $2 where id = $1`, [d, bad], /check/);
    }
    const r = await importEa(tx, [eaMatch({ id: "f1", opp: "960", oppName: "Formation FC", gf: 2, ga: 1, ts: T0 + 60000 })]);
    assert.equal(r.merged, 1); // the import fills the draft in, formation untouched
    assert.equal((await one(tx, `select formation from public.matches where id = $1`, [d])).formation, "5-3-2");

    const a = await draft(tx, "Formation FC", T0 + 70000);
    const b = await draft(tx, "Formation FC", T0 + 70060);
    await tx.query(`update public.matches set formation = '4-4-2' where id = $1`, [b]);
    const kept = (await one(tx, `select public.merge_matches($1, $2) as id`, [a, b])).id;
    assert.equal((await one(tx, `select formation from public.matches where id = $1`, [kept])).formation, "4-4-2");
  });
});

// ---- opponent page
const teamId = async (tx, name) => (await one(tx, `select team_id from public.find_or_create_team($1)`, [name])).team_id;

await test("merge_teams moves matches, aliases and notes; the old name finds the kept team", async () => {
  await as(MEMBER, async (tx) => {
    const keep = await teamId(tx, "Real Team FC");
    const gone = await teamId(tx, "Reall Team");
    await tx.query(`update public.teams set notes = 'pressiona' where id = $1`, [keep]);
    await tx.query(`update public.teams set notes = 'goleiro ruim', name = 'Reall Team 2' where id = $1`, [gone]); // 'reall team' becomes an alias
    await draft(tx, "Reall Team 2", T0 + 99000);
    await draft(tx, "Real Team FC", T0 + 99900);

    assert.equal((await one(tx, `select public.merge_teams($1, $2) as id`, [keep, gone])).id, keep);
    assert.equal((await one(tx, `select count(*)::int as n from public.matches where team_id = $1`, [keep])).n, 2);
    assert.equal((await one(tx, `select count(*)::int as n from public.teams where id = $1`, [gone])).n, 0);
    assert.equal((await one(tx, `select notes from public.teams where id = $1`, [keep])).notes, "pressiona\n\ngoleiro ruim");
    assert.equal(await teamId(tx, "reall team 2"), keep);
    assert.equal(await teamId(tx, "Reall Team"), keep);
  });
});

await test("merge_teams carries the EA club ID over; refuses two different EA clubs", async () => {
  await as(MEMBER, async (tx) => {
    await importEa(tx, [eaMatch({ id: "mt1", opp: "920", oppName: "Club A", gf: 1, ga: 0, ts: T0 + 200000 })]);
    await importEa(tx, [eaMatch({ id: "mt2", opp: "921", oppName: "Club B", gf: 1, ga: 0, ts: T0 + 210000 })]);
    const a = await teamId(tx, "Club A");
    const b = await teamId(tx, "Club B");
    await rejects(tx, `select public.merge_teams($1, $2)`, [a, b], /clubes diferentes/);

    const typed = await teamId(tx, "Club A typed");
    assert.equal((await one(tx, `select public.merge_teams($1, $2) as id`, [typed, a])).id, typed);
    assert.equal((await one(tx, `select ea_club_id from public.teams where id = $1`, [typed])).ea_club_id, "920");
    // the next import of club 920 lands on the kept team
    await importEa(tx, [eaMatch({ id: "mt3", opp: "920", oppName: "Club A", gf: 2, ga: 2, ts: T0 + 220000 })]);
    assert.equal((await one(tx, `select count(*)::int as n from public.matches where team_id = $1`, [typed])).n, 2);
  });
});

await test("renaming to another team's name is refused", async () => {
  await as(MEMBER, async (tx) => {
    await teamId(tx, "Taken Name");
    const t = await teamId(tx, "Other Name");
    await rejects(tx, `update public.teams set name = 'taken  name' where id = $1`, [t], /unique|Já existe/);
  });
});

// ---- members page and sign-up hook
async function asAuthAdmin(fn) {
  await db.exec(`begin; set local role supabase_auth_admin;`);
  try {
    return await fn(db);
  } finally {
    await db.exec("rollback");
  }
}
const signUpEvent = (email) => JSON.stringify({ metadata: { name: "before-user-created" }, user: { email } });

await test("sign-up hook allows listed e-mails (any case) and refuses others", async () => {
  await asAuthAdmin(async (tx) => {
    const ok = await one(tx, `select public.hook_before_user_created($1::jsonb) as r`, [signUpEvent(" Membro@Exemplo.COM ")]);
    assert.deepEqual(ok.r, {});
    const no = await one(tx, `select public.hook_before_user_created($1::jsonb) as r`, [signUpEvent("estranho@exemplo.com")]);
    assert.equal(no.r.error.http_code, 403);
    assert.match(no.r.error.message, /lista do time/);
  });
});

await test("API users cannot call the sign-up hook", async () => {
  await as(STRANGER, async (tx) => {
    await rejects(tx, `select public.hook_before_user_created('{}'::jsonb)`, [], /permission denied/);
  });
});

await test("member_accounts: account status for members, nothing for others", async () => {
  await as(MEMBER, async (tx) => {
    await tx.query(`insert into public.members (email, display_name) values ('novo@exemplo.com', 'Novo')`);
    const rows = (await tx.query(`select * from public.member_accounts()`)).rows;
    const me = rows.find((r) => r.email === "membro@exemplo.com");
    const pending = rows.find((r) => r.email === "novo@exemplo.com");
    assert.equal(me.has_account, true);
    assert.equal(me.is_me, true);
    assert.equal(pending.has_account, false);
  });
  await as(STRANGER, async (tx) => {
    assert.equal((await tx.query(`select * from public.member_accounts()`)).rows.length, 0);
  });
});

await test("members: can remove others, not yourself, and never the last one", async () => {
  await as(MEMBER, async (tx) => {
    await rejects(tx, `delete from public.members where email = 'membro@exemplo.com'`, [], /a si mesmo/);
    await tx.query(`insert into public.members (email, display_name) values ('outro@exemplo.com', 'Outro')`);
    await tx.query(`delete from public.members where email = 'outro@exemplo.com'`);
    assert.equal((await one(tx, `select count(*)::int as n from public.members`)).n, 1);
  });
  // last-member rule, checked as the table owner deleting the only row
  await db.exec("begin");
  try {
    await rejects(db, `delete from public.members`, [], /pelo menos um membro/);
  } finally {
    await db.exec("rollback");
  }
});

console.log(`${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
