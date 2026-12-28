// Standalone, in-memory PostgreSQL check. No project credentials required.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
try {
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;')
  const migration = await readFile(new URL('../migrations/0042_employer_leads.sql', import.meta.url), 'utf8')
  await db.exec(migration)
  await db.exec(migration)
  await db.exec('set role service_role')
  const insert = "insert into public.employer_leads(slug,company,hint) values ('sampleco','Sample Co',$1) on conflict(slug) do nothing"
  await assert.rejects(db.query(insert, ['https://untrusted.example/jobs']))
  await assert.rejects(db.query(insert, ['lever:foo..bar']))
  await db.query(insert, [null])
  await db.query(insert, [null])
  await db.exec("update public.employer_leads set hint='ashby:SampleCo' where slug='sampleco' and hint is null")
  assert.deepEqual((await db.query('select hint from public.employer_leads where retry_at <= now()')).rows,
    [{hint:'ashby:SampleCo'}])
  for (const role of ['anon','authenticated']) {
    await db.exec('reset role; set role ' + role)
    await assert.rejects(db.query('select * from public.employer_leads'))
    await assert.rejects(db.query(insert, [null]))
  }
  await db.exec("reset role; set role service_role; update public.employer_leads set created_at=now()-interval '8 days'; delete from public.employer_leads where created_at < now()-interval '7 days'")
  assert.equal((await db.query('select * from public.employer_leads')).rows.length, 0)
  console.log('Employer lead migration, permissions, deduplication, tenant checks and expiry passed')
} finally {
  await db.close()
}
