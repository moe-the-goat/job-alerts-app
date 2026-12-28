/** Disposable PostgreSQL check. Run with node QA/run_all.mjs inventory. */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { strict as assert } from "node:assert";

const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table profiles(user_id uuid primary key);
    create table runs(id bigserial primary key, user_id uuid references profiles, status text);
    grant select on runs to service_role;
    insert into profiles values (gen_random_uuid()),(gen_random_uuid());
    insert into runs(user_id,status) select user_id,'success' from profiles;
  `);
  const writeTurn = (run, n, scored) => db.query(
    "insert into open_role_turns(run_id,user_id,admitted,scored) " +
    "select id,user_id,$2::text[],$3::text[] from runs where id=$1",
    [run, Array.from({ length: n }, (_, i) => String(i)), scored]);
  for (const name of ["0032_employer_inventory", "0033_open_role_turns", "0034_expand_open_role_turns"]) {
    const sql = readFileSync(new URL("../migrations/" + name + ".sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
    if (name === "0033_open_role_turns") {
      await assert.rejects(writeTurn(2, 11, []), /check constraint/);
      await writeTurn(2, 10, ["0"]);
    }
  }
  assert.equal((await db.query("select cardinality(admitted) as n from open_role_turns")).rows[0].n, 10);
  await db.exec("update open_role_turns set created_at=now()-interval '31 days'");
  const listing = {title:"Engineer",canonical_url:"https://example.org/123",date_posted:"2026-01-01",
    description_hash:"v1",evidence:{quality:"source"}};
  const observe = (n,status,rows,hash="v1") => db.query(
    "select observe_employer_board('example',$1,now() + $2::integer * interval '1 second',$3,null,$4,$5)",
    [String(n),n,status,hash,rows === null ? null : JSON.stringify(rows)]);
  for (const role of ["anon","authenticated"]) {
    await db.exec("set role " + role);
    for (const name of ["employer_boards","employer_openings","open_role_turns"]) {
      await assert.rejects(db.query("select * from " + name), /permission denied/);
    }
    await assert.rejects(writeTurn(1, 20, []), /permission denied/);
    await assert.rejects(observe(1,"ok",[listing]), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  await observe(1,"ok",[listing]);
  await observe(2,"ok",null);
  const history = async () => (await db.query("select * from employer_openings")).rows;
  const [first] = await history();
  assert(first.last_seen > first.first_seen);
  await observe(3,"failed",[]);
  await observe(4,"empty",[]);
  assert.deepEqual(await history(),[first]);
  await observe(6,"ok",[{...listing,description_hash:"v2",date_posted:""}],"v2");
  await observe(5,"ok",[listing]);
  await assert.rejects(observe(7,"ok",null,"v1"));
  const [latest] = await history();
  assert.equal(latest.description_hash,"v2");
  assert.equal(latest.first_publication,listing.date_posted);
  assert.equal((await db.query("select listings from employer_boards")).rows[0].listings[0].date_posted,
    listing.date_posted);
  assert.deepEqual(latest.first_seen,first.first_seen);
  assert(latest.last_seen > first.last_seen);
  const turn = "insert into open_role_turns(run_id,user_id,admitted,scored) select 1,user_id,'{a,b}','{b}' from runs where id=";
  await assert.rejects(db.query(turn+"2"), /belonging/);
  await assert.rejects(writeTurn(1, 0, []), /check constraint/);
  await assert.rejects(writeTurn(1, 21, []), /check constraint/);
  await assert.rejects(writeTurn(1, 20, ["20"]), /check constraint/);
  await assert.rejects(writeTurn(1, 20, Array(21).fill("0")), /check constraint/);
  await writeTurn(1, 20, Array.from({ length: 20 }, (_, i) => String(i)));
  await assert.rejects(writeTurn(1, 20, []), /duplicate key/);
  // The retained legacy turn has expired and the successful insert pruned it.
  assert.deepEqual((await db.query("select cardinality(scored) as n from open_role_turns")).rows, [{ n: 20 }]);
  await writeTurn(2, 11, ["0", "10"]);
  await db.exec("reset role; delete from runs where id in (1,2);");
  assert.equal((await db.query("select * from open_role_turns")).rows.length,0);
  const dispatch = readFileSync(new URL("../migrations/0035_review_dispatch.sql", import.meta.url), "utf8");
  await db.exec(dispatch);
  await db.exec(dispatch);
  const reserve = async (scope, units) => (await db.query(
    "select reserve_review_call(gen_random_uuid(),$1,'fixture',$2) as result", [scope, units])).rows[0].result;
  for (const role of ["anon","authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(reserve("groq", 100), /permission denied/);
    for (const table of ["review_calls","review_circuits","review_work","review_decisions"])
      await assert.rejects(db.query("select * from " + table), /permission denied/);
    await db.exec("reset role");
  }
  await db.exec("grant select on profiles to service_role; grant update on runs to service_role; insert into runs(user_id,status) select user_id,'success' from profiles; insert into runs(user_id,status) select user_id,'running' from profiles limit 1");
  await db.exec("set role service_role");
  await assert.rejects(db.exec("insert into review_work(run_id,user_id,lease,leased_until,remaining,payload) select id,user_id,gen_random_uuid(),now(),1,'{}' from runs where status='success'"), /running search/);
  await assert.rejects(db.exec("insert into review_work(run_id,user_id,lease,leased_until,remaining,payload) select id,p.user_id,gen_random_uuid(),now(),1,'{}' from runs r join profiles p on p.user_id<>r.user_id where status='running'"), /running search/);
  await db.exec("insert into review_work(run_id,user_id,lease,leased_until,remaining,payload) select id,user_id,gen_random_uuid(),now(),17,'{}' from runs where status='running'");
  assert.equal((await db.query("select pending_reviews as n from runs where status='running'")).rows[0].n,17);
  await db.exec("update runs set status='success' where status='running'");
  assert.equal((await db.query("select * from review_work")).rows.length,0);
  assert.equal((await reserve("groq",6500)).reason,"oversize");
  assert.equal((await reserve("groq",5000)).allowed,true);
  assert.equal((await reserve("groq",5000)).reason,"minute");
  assert.equal((await reserve("workers",7999999999)).allowed,true);
  assert.equal((await reserve("workers",2)).reason,"daily");
  const settle = async (scope,amount,status) => (await db.query(
    "select finish_review_call(id,$2,$3,0) as ok from review_calls where scope=$1 order by started desc limit 1",[scope,amount,status])).rows[0].ok;
  assert.equal(await settle("workers",500,"ok"),true);
  assert.equal(await settle("workers",2,"ok"),false);
  assert.equal(await settle("groq",null,"disabled"),true);
  assert.equal((await reserve("groq",100)).reason,"disabled");
  assert.equal((await db.query("select units from review_calls where scope='groq'")).rows[0].units,5000);
  await db.exec("update review_calls set started=now()-interval '65 seconds' where scope='workers'");
  assert.equal((await reserve("workers",2000)).allowed,true);
  assert.equal((await reserve("public_embedding",24001)).reason,"oversize");
  assert.equal((await reserve("public_text",500)).allowed,true);
  await db.exec("reset role");
  console.log("Inventory, rotation and review dispatch SQL checks passed");
} finally {
  await db.close();
}

await import("./employer-leads.mjs");
