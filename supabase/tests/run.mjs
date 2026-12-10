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

console.log(`${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
