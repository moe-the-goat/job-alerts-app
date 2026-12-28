import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql as
      $$ select current_setting('test.uid')::uuid $$;
    create table profiles(user_id uuid primary key, cv_text text, github_summary text);
    create table preferences(user_id uuid primary key references profiles on delete cascade,
      preference_note text, paths text[], experience_level text, api_hours_old int, frequency_hours int default 24,
      willing_to_travel boolean, willing_to_relocate boolean, needs_visa_sponsorship boolean);
    create table search_queries(id serial primary key, user_id uuid references profiles on delete cascade, search_term text);
    create table runs(id bigserial primary key, user_id uuid references profiles on delete cascade,
      started_at timestamptz default now(), status text, email_status text);
    grant select on runs,preferences to service_role;
    insert into profiles values (gen_random_uuid()),(gen_random_uuid());
    insert into preferences(user_id) select user_id from profiles;
  `);
  const initial = readFileSync(new URL("../migrations/0001_initial_schema.sql", import.meta.url),"utf8");
  await db.exec(initial.match(/create or replace function public\.touch_updated_at\(\)[\s\S]*?\$\$;/)[0]);
  await db.exec(readFileSync(new URL("../migrations/0004_search_queries_updated_at.sql",import.meta.url),"utf8"));
  const sql = readFileSync(new URL("../migrations/0037_search_learning.sql",import.meta.url),"utf8");
  await db.exec(sql);
  await db.exec(sql);
  assert.equal((await db.query("select to_regprocedure('public.discovery_leads(bigint)') as fn")).rows[0].fn,null);
  const prefs = async () => (await db.query("select * from preferences order by user_id")).rows;
  const [a,b] = await prefs();
  await db.exec(`
    alter table runs add column ai_evaluated int default 1;
    create table job_results(id serial,run_id bigint,user_id uuid,job_url text,title text,company text,
      location text,description_excerpt text,ai_verdict text,ai_evaluated boolean default true,
      is_valid boolean default true,match_percentage int default 85,tech_fit int default 80,
      experience_fit int default 70,logistics_fit int default 100,suspicious boolean default false,
      pre_flagged_low_quality boolean default false);
    create table feedback(user_id uuid,job_url text,company text,feedback_type text);
    grant select on job_results,feedback to service_role;
  `);
  const seedSql = readFileSync(new URL("../migrations/0038_learning_baseline.sql",import.meta.url),"utf8");
  // Match the original migration epoch at microsecond precision.
  const epoch = (await db.query("select learning_changed_at::text t from preferences limit 1")).rows[0].t;
  const migration = seedSql.replaceAll("2026-12-27 02:59:08.747395+00",epoch);
  await db.exec(migration);
  await db.exec(migration);
  const sample = async (owner,age,status="success") => {
    const id = (await db.query("insert into runs(user_id,status,started_at) values($1,$2,now()-$3*interval '1 day') returning id",
      [owner.user_id,status,age])).rows[0].id;
    await db.query(`insert into job_results(run_id,user_id,job_url,company,title,location,description_excerpt,ai_verdict)
      values($1,$2,'https://example.org/'||$1::bigint::text,'Team','Backend Engineer','Remote',repeat('Python ',20),
      'The posting advertises worldwide remote work.')`,[id,owner.user_id]);
    return id;
  };
  const seeded = await sample(a,1);
  await sample(a,35);
  await sample(a,2,"failed");
  await sample(b,1);
  const seeds = async () => {
    await db.exec("set role service_role");
    try {
      return (await db.query("select run_id from learning_seed_candidates where user_id=$1",[a.user_id])).rows.map(r=>r.run_id);
    } finally { await db.exec("reset role"); }
  };
  assert.deepEqual(await seeds(),[seeded]);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select * from learning_seed_candidates"));
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select * from learning_seed_owners"));
  await db.exec("reset role");
  await db.query("insert into feedback values($1,'other','Team','block_company')",[a.user_id]);
  assert.deepEqual(await seeds(),[]);
  await db.exec("delete from feedback");
  assert.equal(a.search_learning_enabled,true);
  assert.notEqual(a.learning_revision,b.learning_revision);
  const run = async (owner,status="success") => (await db.query(
    "insert into runs(user_id,status) values($1,$2) returning id",[owner.user_id,status])).rows[0].id;
  const save = (owner,id) => db.query(
    "insert into search_learning_runs(user_id,run_id,revision,signals,healthy,moves) values($1,$2,$3,'{}',true,0)",
    [owner.user_id,id,owner.learning_revision]);
  const one = await run(a), two = await run(b), failed = await run(a,"failed");
  await db.exec("set role service_role");
  await assert.rejects(save(a,two));
  await assert.rejects(save(a,failed));
  await save(a,one);
  await assert.rejects(save(a,one));
  await save(b,two);
  await db.exec("reset role");
  await db.exec(`reset role; set test.uid='${a.user_id}'; set role authenticated`);
  assert.equal((await db.query("select run_id from search_learning_runs")).rows.length,1);
  await assert.rejects(db.query("select signals from search_learning_runs"));
  await assert.rejects(db.query("delete from search_learning_runs"));
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select run_id from search_learning_runs"));
  await db.exec("reset role");
  const change = sql => db.query("update preferences set "+sql+" where user_id=$1",[a.user_id]);
  for (const hours of [1,24,48,168]) {
    await change("frequency_hours="+hours);
    const [p] = await prefs();
    assert.equal(p.learning_window_days, hours===168 ? 90 : 30);
    assert.ok(p.learning_window_days*24 > 10*hours);
    assert.equal(p.learning_revision,a.learning_revision);
  }
  await db.exec("update search_learning_runs set created_at=now()-interval '70 days'");
  const fresh = await run(a);
  await save(a,fresh);
  assert.deepEqual((await db.query("select run_id from search_learning_runs order by run_id")).rows.map(r=>r.run_id),[one,fresh]);
  await db.query("delete from runs where id=$1",[fresh]);
  const nextB = await run(b);
  await save(b,nextB);
  const count = async () => (await db.query("select count(*)::int n from search_learning_runs")).rows[0].n;
  const inFlight = await run(a);
  await change("search_learning_enabled=false");
  assert.deepEqual(await seeds(),[]);
  await assert.rejects(save(a,await run(a)));
  await change("search_learning_enabled=true");
  assert.equal((await seeds()).length,2);
  await assert.rejects(save(a,inFlight));
  assert.equal(await count(),2);
  await change("learning_revision=gen_random_uuid()");
  await db.exec(migration);
  assert.deepEqual(await seeds(),[]);
  assert.equal(await count(),1);
  await assert.rejects(save(a,await run(a)));
  const [reset] = await prefs();
  await save(reset,await run(reset));
  await db.query("update profiles set cv_text='edited' where user_id=$1",[a.user_id]);
  assert.equal(await count(),1);
  const [edited] = await prefs();
  await save(edited,await run(edited));
  await db.query("insert into search_queries(user_id,search_term) values($1,'Android')",[a.user_id]);
  assert.equal(await count(),1);
  const [afterInsert] = await prefs();
  await save(afterInsert,await run(afterInsert));
  await db.query("update search_queries set search_term=search_term where user_id=$1",[a.user_id]);
  assert.equal((await prefs())[0].learning_revision,afterInsert.learning_revision);
  assert.equal(await count(),2);
  await db.query("update search_queries set search_term='Firmware' where user_id=$1",[a.user_id]);
  assert.notEqual((await prefs())[0].learning_revision,afterInsert.learning_revision);
  assert.equal(await count(),1);
  await change("preference_note='Keep remote'");
  assert.notEqual((await prefs())[0].learning_revision,edited.learning_revision);
  assert.equal((await prefs())[1].learning_revision,b.learning_revision);
  await db.query("delete from profiles where user_id=$1",[b.user_id]);
  const countrySql = readFileSync(new URL("../migrations/0039_home_country.sql", import.meta.url), "utf8");
  await db.exec(countrySql);
  await db.exec(countrySql);
  const beforeCountry = (await prefs())[0];
  assert.equal(beforeCountry.home_country, null);
  await change("home_country='PS'");
  const updatedCountry = (await prefs())[0];
  assert.notEqual(updatedCountry.learning_revision, beforeCountry.learning_revision);
  await change("home_country='PS'");
  assert.equal((await prefs())[0].learning_revision, updatedCountry.learning_revision);
  const watch = readFileSync(new URL("../migrations/0041_followed_boards.sql", import.meta.url), "utf8");
  await db.exec(watch);
  await db.exec(watch);
  assert.deepEqual((await prefs())[0].followed_boards, []);
  await change("followed_boards=array['ashby:example']");
  const followed = (await prefs())[0];
  assert.notEqual(followed.learning_revision, updatedCountry.learning_revision);
  await change("followed_boards=array['ashby:example']");
  assert.equal((await prefs())[0].learning_revision, followed.learning_revision);
  await assert.rejects(change("followed_boards=array['https://example.com']"), /check constraint/);
  await assert.rejects(change("followed_boards=array['ashby:one,lever:two']"), /check constraint/);
  await assert.rejects(change("followed_boards=array['ashby:a','ashby:b','ashby:c','ashby:d']"), /check constraint/);
  const health = readFileSync(new URL("../migrations/0040_source_health.sql", import.meta.url), "utf8");
  await db.exec(health);
  await db.exec(health);
  const permit = async (seconds = 0) => Number((await db.query(
    "select source_permit('example.org',$1) as delay", [seconds])).rows[0].delay);
  await db.exec("set role authenticated");
  await assert.rejects(permit(), /permission denied/);
  await db.exec("reset role; set role service_role");
  assert.equal(await permit(), 0);
  assert.equal(await permit(600), 600);
  assert.ok(await permit(1) > 590);
  await db.exec("update source_health set retry_at=now()-interval '1 second'");
  const ticket = await permit();
  assert.ok(ticket < 0);
  assert.ok(await permit() > 0);
  await db.query("select source_recovered('example.org',$1)", [ticket - 1]);
  assert.ok(await permit() > 0);
  await db.query("select source_recovered('example.org',$1)", [ticket]);
  assert.equal(await permit(), 0);
  assert.equal(await permit(-1), 86400);
  assert.equal(await permit(60), 86400);
  await db.query("select source_recovered('example.org',$1)", [ticket]);
  assert.equal(await permit(), 86400);
  await db.exec("delete from source_health where host='example.org'");
  assert.equal(await permit(), 0);
  await db.exec("reset role");
  assert.equal(await count(),0);
  console.log("Private search learning checks passed");
  if (process.argv.includes("--benchmark")) {
    const { benchmark } = await import("./benchmark-learning.mjs");
    await benchmark(db);
  }
} finally {
  await db.close();
}
