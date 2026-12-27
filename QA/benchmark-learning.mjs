// Run node QA/check-learning.mjs --benchmark against the in-memory PGlite fixture only.
import { randomBytes } from "node:crypto";
import { strict as assert } from "node:assert";

export async function benchmark(db) {
  const hash = () => randomBytes(12).toString("hex");
  const size = async () => Number((await db.query(
    "select pg_total_relation_size('search_learning_runs') bytes")).rows[0].bytes);
  const initial = await size();
  const owners = (await db.query(`
    with fresh as (insert into profiles(user_id) select gen_random_uuid() from generate_series(1,9) returning user_id)
    insert into preferences(user_id) select user_id from fresh returning user_id, learning_revision
  `)).rows;
  const writes = [], reads = [];
  for (const owner of owners) {
    const channels = Array.from({length:8},hash);
    const companies = Array.from({length:37},hash);
    const scope = hash();
    for (let turn=0; turn<30; turn++) {
      const signals = JSON.stringify({scope,hits:Array.from({length:100},(_,i) =>
        [hash(),companies[i%companies.length],channels[i%channels.length]])});
      const run = (await db.query("insert into runs(user_id,status) values($1,'success') returning id",
        [owner.user_id])).rows[0].id;
      const start = performance.now();
      await db.query("insert into search_learning_runs(user_id,revision,run_id,healthy,moves,signals) values($1,$2,$3,true,0,$4) returning *",
        [owner.user_id,owner.learning_revision,run,signals]);
      writes.push(performance.now()-start);
    }
  }
  for (let i=0;i<90;i++) {
    const owner = owners[i%9];
    const start = performance.now();
    const result = await db.query(`select run_id,user_id,revision,signals from search_learning_runs
      where user_id=$1 and revision=$2 and healthy and created_at>=now()-interval '30 days'
      order by created_at desc limit 30`, [owner.user_id,owner.learning_revision]);
    reads.push(performance.now()-start);
    assert.equal(result.rows.length,30);
  }
  const report = times => {
    times.sort((a,b)=>a-b);
    return {n:times.length, median_ms:times[times.length/2].toFixed(2),
      p95_ms:times[Math.ceil(times.length*.95)-1].toFixed(2)};
  };
  console.log({owners:9,rows:270,hits:27000,storage_growth_bytes:await size()-initial,
    writes:report(writes),reads:report(reads)});
}
