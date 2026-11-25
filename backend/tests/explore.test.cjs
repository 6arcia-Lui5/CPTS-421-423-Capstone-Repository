const assert = require("node:assert/strict");
const test = require("node:test");
const { Pool } = require("pg");
const { exploreQuery } = require("../dist/research/explore");
const { withCatalogAccess } = require("../dist/research/access");

test("explorer validates roles, regions, years and pagination before constructing queries", () => {
  for (const params of [{ role: "museum" }, { region: "unknown" }, { dateFrom: "24 BCE" }, { dateTo: "50", dateFrom: "70" }, { page: "0" }, { place: ["Italy"] }]) {
    assert.throws(() => exploreQuery(params, "owner"), { status: 400 });
  }
  const q = exploreQuery({ role: "findspot", region: "ITA", place: "Rome", dateFrom: "-50" }, "owner");
  assert.ok(q.sql.includes("r.findspot") && !q.sql.includes("Rome"));
  assert.ok(q.values.includes("owner") && q.values.includes("Rome"));
});

test("explorer keeps regional counts, permissions, date overlap and record links consistent", { skip: !process.env.EXPLORE_TEST_DATABASE_URL }, async () => {
  const pool = new Pool({ connectionString: process.env.EXPLORE_TEST_DATABASE_URL });
  try {
    const run = async (params, access = { role: "contributor", userId: "owner" }) => {
      const q = withCatalogAccess(access, () => exploreQuery(params, access.userId));
      // Substitute a relation of literal fixtures. This exercises PostgreSQL without writing, even in a temporary table.
      const sql = q.sql.replace("WITH candidates AS", `WITH sample(id,item_name,user_id,moderation_status,production_place,findspot,museum_name,date_culture_period,date_start,date_end) AS (
        VALUES ('a','A','someone','approved','Rome, Italy','Greece','Egypt',null::text,-100,-50),
               ('b','B','owner','pending','Unlocated island','Italy','Spain',null,-50,3),
               ('c','C','someone','pending','Italy','Egypt','Romania',null,-100,100),
               ('d','D','owner','pending',null,null,'Italy',null,null,null),
               ('e','E','owner','approved','Italy','Tomi, Dobrogea, Romania','Spain',null,301,400),
               ('f','F','museum-owner','pending','Cologne, Nordrhein, Germany','New findspot','Egypt',null,100,200),
               ('g','G','owner','pending','Tarragona, Spain',null,'Spain',null,null,null),
               ('h','H','owner','pending','Italy; Egypt',null,'Spain',null,null,null)
      ), records AS (
        SELECT *, CASE WHEN id IN ('d','e') THEN 'edh' WHEN id='f' THEN 'met' ELSE 'chicago' END AS source_provider,
               CASE id WHEN 'a' THEN '{"attribution":{"ids":[42,52,42],"primaryId":42,"primaryName":"Roman"}}'::jsonb
                       WHEN 'b' THEN '{"attribution":{"ids":[52],"primaryName":"Workshop B"}}'::jsonb
                       WHEN 'c' THEN '{"attribution":{"ids":[84],"primaryName":"Private artist"}}'::jsonb
                       WHEN 'f' THEN '{"geography":{"productionPlaceAsImported":"Cologne, Nordrhein, Germany","findspotAsImported":"Old findspot","country":"Germany"}}'::jsonb
                       ELSE '{"findspotCountry":"Romania","ancientFindspot":"Tomi","findspotRegion":"Dobrogea"}'::jsonb END AS source_provenance
        FROM sample
      ), candidates AS`);
      return (await pool.query(sql, q.values)).rows[0];
    };
    const all = await run({});
    // "Tarragona, Spain" maps through its country segment; conflicting segments stay unmapped.
    assert.deepEqual(all.counts, { ESP: 1, ITA: 2, unmapped: 3 });
    assert.equal(all.total, 6);
    assert.equal(all.attributedCount, 2);
    assert.deepEqual(all.attributions, [{ id: "52", name: "Workshop B", count: 2 }, { id: "42", name: "Roman", count: 1 }]);
    const crossing = await run({ role: "findspot", dateFrom: "-50", dateTo: "-50", region: "ITA" });
    assert.deepEqual(crossing.counts, { GRC: 1, ITA: 1 });
    assert.deepEqual(crossing.items.map(r => r.id), ["b"]);
    const scoped = await run({ chicagoArtist: "52", dateFrom: "-50", dateTo: "-50", role: "findspot", region: "GRC" });
    assert.deepEqual(scoped.items.map(r => r.id), ["a"]);
    assert.equal(scoped.attributedCount, 1);
    assert.deepEqual(scoped.attributions.find(a => a.id === "52"), { id: "52", name: null, count: 1 });
    const unmapped = await run({ region: "unmapped" });
    assert.deepEqual(unmapped.items.map(r => r.id), ["b", "d", "h"]);
    assert.deepEqual((await run({ region: "ESP" })).items.map(r => r.id), ["g"]);
    assert.equal((await run({ place: "ISLAND" })).total, 1);
    assert.equal((await run({ page: "2" })).items.length, 0);
    assert.deepEqual((await run({ role: "findspot", region: "ROU" })).items.map(r => r.id), ["e"]);
    const owner = { role: "contributor", userId: "museum-owner" };
    assert.deepEqual((await run({ region: "DEU" }, owner)).items.map(r => r.id), ["f"]);
    assert.equal((await run({ role: "findspot", region: "DEU" }, owner)).total, 0);
    assert.equal((await run({}, { role: "reviewer", userId: "review" })).total, 8);
  } finally {
    await pool.end();
  }
});
