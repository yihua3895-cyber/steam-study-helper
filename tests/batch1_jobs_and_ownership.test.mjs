import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnv, callHandler, makeRequest, applyMigrations } from './helpers/test-env.mjs';

const USER_A = { id: 1, username: 'xiaoming' };
const USER_B = { id: 2, username: 'xiaohong' };

test('B01: personalized explain_variant must not leak across accounts via shared preset row', async () => {
  const { db, env } = createTestEnv();
  try {
    const generateApi = await import('../functions/api/practice/generate.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');
    const variantDetailApi = await import('../functions/api/practice/variants/[id].ts');
    const chatApi = await import('../functions/api/practice/variants/[id]/chat.ts');

    // Account A creates explain_variant on preset variant 101
    const genA = await callHandler(generateApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/practice/generate', {
        method: 'POST',
        body: { kind: 'explain_variant', variant_id: 101 },
      }),
    });
    assert.equal(genA.status, 201);

    const claimA = await callHandler(nextApi.onRequestGet, {
      env,
      user: null,
      request: makeRequest('/api/agent/next'),
    });
    assert.equal(claimA.status, 200);
    const jobA = claimA.json.job;
    assert.equal(jobA.kind, 'explain_variant');

    const payloadA = JSON.stringify({
      version: 1,
      title: '测试标记-A',
      type: 'solve',
      steps: [{ t: '步骤1', d: 'A 专属讲解', cap: 'A', dur: 4 }],
      visual: null,
    });
    const finA = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(jobA.id) },
      request: makeRequest(`/api/agent/jobs/${jobA.id}`, {
        method: 'PUT',
        headers: jobA.claim_token ? { 'x-claim-token': jobA.claim_token } : {},
        body: { status: 'done', result: payloadA, error: '' },
      }),
    });
    assert.equal(finA.status, 200);

    // Account A finishes 101 (pass or already passed in seed) and reads detail
    const detailA = await callHandler(variantDetailApi.onRequestGet, {
      env,
      user: USER_A,
      params: { id: '101' },
      request: makeRequest('/api/practice/variants/101'),
    });
    assert.equal(detailA.status, 200);
    // Give A a pass turn if needed so detail exposes explain_page
    await callHandler(chatApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: '101' },
      request: makeRequest('/api/practice/variants/101/chat', {
        method: 'POST',
        body: { message: '用换底公式统一化为常用对数后交叉约分得 log2(8)=3' },
      }),
    });
    const detailA2 = await callHandler(variantDetailApi.onRequestGet, {
      env,
      user: USER_A,
      params: { id: '101' },
      request: makeRequest('/api/practice/variants/101'),
    });
    assert.equal(detailA2.json.explain_page?.title, '测试标记-A');

    // Account B completes 101 and reads detail: must NOT see Account A's explain
    const chatB = await callHandler(chatApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '101' },
      request: makeRequest('/api/practice/variants/101/chat', {
        method: 'POST',
        body: { message: '用换底公式统一化为常用对数后交叉约分得 log2(8)=3' },
      }),
    });
    assert.equal(chatB.status, 200);
    assert.equal(chatB.json.outcome?.explain_page ?? null, null);

    const detailB = await callHandler(variantDetailApi.onRequestGet, {
      env,
      user: USER_B,
      params: { id: '101' },
      request: makeRequest('/api/practice/variants/101'),
    });
    assert.equal(detailB.status, 200);
    assert.equal(detailB.json.explain_page, null);
    assert.equal(detailB.json.variant.has_video, false);

    // Public preset row itself must remain untouched
    const sharedRow = db.sqlite.prepare('SELECT explain_json FROM practice_variants WHERE id = 101').get();
    assert.equal(sharedRow.explain_json, '');
  } finally {
    db.close();
  }
});

test('B06: invalid or failing business output must not mark job done and must allow retry without duplicates', async () => {
  const { db, env } = createTestEnv();
  try {
    const generateApi = await import('../functions/api/practice/generate.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');
    const getJobApi = await import('../functions/api/jobs/[id].ts');

    // Case 1: empty object `{}` for generate_variant
    const g1 = await callHandler(generateApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/practice/generate', {
        method: 'POST',
        body: { kind: 'generate_variant', kp_id: 5, tier: 'basic', variant_kind: 'immediate' },
      }),
    });
    assert.equal(g1.status, 201);

    const c1 = await callHandler(nextApi.onRequestGet, {
      env,
      user: null,
      request: makeRequest('/api/agent/next'),
    });
    const job1 = c1.json.job;

    const badEmpty = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(job1.id) },
      request: makeRequest(`/api/agent/jobs/${job1.id}`, {
        method: 'PUT',
        headers: job1.claim_token ? { 'x-claim-token': job1.claim_token } : {},
        body: { status: 'done', result: '{}', error: '' },
      }),
    });
    assert.notEqual(badEmpty.status, 200);
    const jobAfterEmpty = db.sqlite.prepare('SELECT status, variant_id FROM ai_jobs WHERE id = ?').get(job1.id);
    assert.equal(jobAfterEmpty.status, 'processing');
    assert.equal(jobAfterEmpty.variant_id, null);

    // Case 2: nonexistent kp_id causing FK violation must not mark job done
    const badFk = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(job1.id) },
      request: makeRequest(`/api/agent/jobs/${job1.id}`, {
        method: 'PUT',
        headers: job1.claim_token ? { 'x-claim-token': job1.claim_token } : {},
        body: {
          status: 'done',
          result: JSON.stringify({ kp_id: 999999, title: '坏题', stem: '求 $x$' }),
          error: '',
        },
      }),
    });
    assert.notEqual(badFk.status, 200);
    const jobAfterFk = db.sqlite.prepare('SELECT status, variant_id FROM ai_jobs WHERE id = ?').get(job1.id);
    assert.equal(jobAfterFk.status, 'processing');

    // Retry with valid payload succeeds and PUT response includes variant_id matching GET /api/jobs/:id
    const goodRes = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(job1.id) },
      request: makeRequest(`/api/agent/jobs/${job1.id}`, {
        method: 'PUT',
        headers: job1.claim_token ? { 'x-claim-token': job1.claim_token } : {},
        body: {
          status: 'done',
          result: JSON.stringify({
            kp_id: 5,
            tier: 'basic',
            variant_kind: 'immediate',
            title: '集合子集变式',
            stem: '已知 $A=[a,2a]$，$B=[1,6]$，$A \\subseteq B$，求 $a$。',
            rubric: { key_ideas: ['分空集和非空'], reference_solution: '$a \\le 0$ 或 $1 \\le a \\le 3$' },
          }),
          error: '',
        },
      }),
    });
    assert.equal(goodRes.status, 200);
    assert.equal(goodRes.json.job.status, 'done');
    assert.ok(Number.isInteger(goodRes.json.job.variant_id) && goodRes.json.job.variant_id > 0);

    const polled = await callHandler(getJobApi.onRequestGet, {
      env,
      user: USER_A,
      params: { id: String(job1.id) },
      request: makeRequest(`/api/jobs/${job1.id}`),
    });
    assert.equal(polled.status, 200);
    assert.equal(polled.json.job.variant_id, goodRes.json.job.variant_id);

    const createdVariants = db.sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM practice_variants WHERE user_id = ? AND origin = 'ai'")
      .get(USER_A.id);
    assert.equal(createdVariants.cnt, 1);
  } finally {
    db.close();
  }
});

test('B07: stale worker after timeout reclaim cannot report progress or finish job', async () => {
  const { db, env } = createTestEnv();
  try {
    const generateApi = await import('../functions/api/practice/generate.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const progressApi = await import('../functions/api/agent/jobs/[id]/progress.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');

    await callHandler(generateApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/practice/generate', {
        method: 'POST',
        body: { kind: 'generate_variant', kp_id: 5, tier: 'basic', variant_kind: 'immediate' },
      }),
    });

    const firstClaim = await callHandler(nextApi.onRequestGet, {
      env,
      user: null,
      request: makeRequest('/api/agent/next'),
    });
    const oldJob = firstClaim.json.job;
    assert.ok(oldJob.claim_token, 'claimed job must carry a claim_token');

    // Push claimed_at 6 minutes back so a second worker reclaims it
    db.sqlite
      .prepare("UPDATE ai_jobs SET claimed_at = datetime('now', '-6 minutes') WHERE id = ?")
      .run(oldJob.id);

    const secondClaim = await callHandler(nextApi.onRequestGet, {
      env,
      user: null,
      request: makeRequest('/api/agent/next'),
    });
    const newJob = secondClaim.json.job;
    assert.equal(newJob.id, oldJob.id);
    assert.ok(newJob.claim_token && newJob.claim_token !== oldJob.claim_token);

    // Old worker tries progress and finish -> both must be rejected with 409
    const oldProg = await callHandler(progressApi.onRequestPost, {
      env,
      user: null,
      params: { id: String(oldJob.id) },
      request: makeRequest(`/api/agent/jobs/${oldJob.id}/progress`, {
        method: 'POST',
        headers: { 'x-claim-token': oldJob.claim_token },
        body: { stage: 'generate_variant', progress: 50 },
      }),
    });
    assert.equal(oldProg.status, 409);

    const oldFin = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(oldJob.id) },
      request: makeRequest(`/api/agent/jobs/${oldJob.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': oldJob.claim_token },
        body: {
          status: 'done',
          result: JSON.stringify({ kp_id: 5, title: '旧轮次题目', stem: '旧轮次题干内容足够长' }),
          error: '',
        },
      }),
    });
    assert.equal(oldFin.status, 409);

    // New worker finishes -> succeeds with 200 and only new variant exists
    const newFin = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(newJob.id) },
      request: makeRequest(`/api/agent/jobs/${newJob.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': newJob.claim_token },
        body: {
          status: 'done',
          result: JSON.stringify({ kp_id: 5, title: '新轮次题目', stem: '新轮次题干内容足够长' }),
          error: '',
        },
      }),
    });
    assert.equal(newFin.status, 200);
    const variants = db.sqlite.prepare("SELECT title FROM practice_variants WHERE origin = 'ai'").all();
    assert.equal(variants.length, 1);
    assert.equal(variants[0].title, '新轮次题目');
  } finally {
    db.close();
  }
});

test('B05: editing stem invalidates old answer/explain and blocks stale solve job writeback; editing note alone keeps answer', async () => {
  const { db, env } = createTestEnv();
  try {
    const jobsApi = await import('../functions/api/jobs/index.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');
    const mistakeApi = await import('../functions/api/mistakes/[id]/index.ts');

    // 1. Editing error_note alone must NOT invalidate existing answer
    const noteOnly = await callHandler(mistakeApi.onRequestPut, {
      env,
      user: USER_A,
      params: { id: '901' },
      request: makeRequest('/api/mistakes/901', {
        method: 'PUT',
        body: { error_note: '只改备注不改题干' },
      }),
    });
    assert.equal(noteOnly.status, 200);
    assert.equal(noteOnly.json.item.correct_answer, '$a > 3$');

    // 2. Start and claim a solve job on mistake 901
    const createSolve = await callHandler(jobsApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/jobs', {
        method: 'POST',
        body: { mistake_id: 901, kind: 'solve' },
      }),
    });
    assert.equal(createSolve.status, 201);

    const claimed = await callHandler(nextApi.onRequestGet, {
      env,
      user: null,
      request: makeRequest('/api/agent/next'),
    });
    const oldSolveJob = claimed.json.job;

    // 3. User edits stem while solve job is in flight
    const editStem1 = await callHandler(mistakeApi.onRequestPut, {
      env,
      user: USER_A,
      params: { id: '901' },
      request: makeRequest('/api/mistakes/901', {
        method: 'PUT',
        body: { stem: '计算 $1+1$' },
      }),
    });
    assert.equal(editStem1.status, 200);
    assert.equal(editStem1.json.item.correct_answer, '');
    assert.equal(editStem1.json.item.correction, '');
    assert.notEqual(editStem1.json.item.pipeline_state, 'ready');

    // 4. Stale solve job finishes -> must NOT overwrite new stem's answer/state
    await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(oldSolveJob.id) },
      request: makeRequest(`/api/agent/jobs/${oldSolveJob.id}`, {
        method: 'PUT',
        headers: oldSolveJob.claim_token ? { 'x-claim-token': oldSolveJob.claim_token } : {},
        body: {
          status: 'done',
          result: JSON.stringify({ version: 1, title: '旧题讲解', type: 'solve', steps: [{ t: 's1', d: 'd1', cap: 'c1', dur: 4 }], visual: null }),
          error: '',
          outputs: { final_answer: '$a > 3$', correction: '旧订正' },
        },
      }),
    });

    const afterStale = await callHandler(mistakeApi.onRequestGet, {
      env,
      user: USER_A,
      params: { id: '901' },
      request: makeRequest('/api/mistakes/901'),
    });
    assert.equal(afterStale.json.item.stem, '计算 $1+1$');
    assert.equal(afterStale.json.item.correct_answer, '');
    assert.notEqual(afterStale.json.item.pipeline_state, 'ready');

    // GET /api/jobs?mistake_id=901&kind=solve must not present stale solve as current ready explanation
    const latestSolve = await callHandler(jobsApi.onRequestGet, {
      env,
      user: USER_A,
      request: makeRequest('/api/jobs?mistake_id=901&kind=solve'),
    });
    assert.ok(latestSolve.json.job === null || latestSolve.json.job.is_stale === true);
  } finally {
    db.close();
  }
});

test('B17: basic/immediate and deep/followup generate_variant are not merged and preserve request_meta across progress & reclaim', async () => {
  const { db, env } = createTestEnv();
  try {
    const generateApi = await import('../functions/api/practice/generate.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const progressApi = await import('../functions/api/agent/jobs/[id]/progress.ts');

    const r1 = await callHandler(generateApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/practice/generate', {
        method: 'POST',
        body: { kind: 'generate_variant', kp_id: 5, tier: 'basic', variant_kind: 'immediate' },
      }),
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.json.created, true);

    // Same params should dedupe
    const r1Dup = await callHandler(generateApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/practice/generate', {
        method: 'POST',
        body: { kind: 'generate_variant', kp_id: 5, tier: 'basic', variant_kind: 'immediate' },
      }),
    });
    assert.equal(r1Dup.json.created, false);
    assert.equal(r1Dup.json.job.id, r1.json.job.id);

    // Different tier/variant_kind must create a separate job
    const r2 = await callHandler(generateApi.onRequestPost, {
      env,
      user: USER_A,
      request: makeRequest('/api/practice/generate', {
        method: 'POST',
        body: { kind: 'generate_variant', kp_id: 5, tier: 'deep', variant_kind: 'followup' },
      }),
    });
    assert.equal(r2.status, 201);
    assert.equal(r2.json.created, true);
    assert.notEqual(r2.json.job.id, r1.json.job.id);

    // Claim first (basic), then claim second (deep/followup)
    const claim1 = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    assert.equal(claim1.json.job.variant_request.tier, 'basic');
    const claim2 = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    assert.equal(claim2.json.job.variant_request.tier, 'deep');
    assert.equal(claim2.json.job.variant_request.variant_kind, 'followup');

    // Report progress with log on deep job, then timeout & reclaim -> variant_request must remain deep/followup
    await callHandler(progressApi.onRequestPost, {
      env,
      user: null,
      params: { id: String(claim2.json.job.id) },
      request: makeRequest(`/api/agent/jobs/${claim2.json.job.id}/progress`, {
        method: 'POST',
        headers: claim2.json.job.claim_token ? { 'x-claim-token': claim2.json.job.claim_token } : {},
        body: { stage: 'generate_variant', progress: 40, log: { stage: 'generate_variant', msg: 'working' } },
      }),
    });
    db.sqlite
      .prepare("UPDATE ai_jobs SET claimed_at = datetime('now', '-6 minutes') WHERE id = ?")
      .run(claim2.json.job.id);

    const reclaim2 = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    assert.equal(reclaim2.json.job.id, claim2.json.job.id);
    assert.equal(reclaim2.json.job.variant_request.tier, 'deep');
    assert.equal(reclaim2.json.job.variant_request.variant_kind, 'followup');
  } finally {
    db.close();
  }
});

test('B18: explain_variant JSON boundary 49999/50000 succeed cleanly; 50001 fails cleanly and keeps existing valid explain', async () => {
  const { db, env } = createTestEnv();
  try {
    const generateApi = await import('../functions/api/practice/generate.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');

    const makeJsonOfExactLength = (targetLen) => {
      const base = { version: 1, title: '', type: 'solve', steps: [{ t: '1', d: 'ok', cap: '1', dur: 4 }], visual: null };
      const emptyLen = JSON.stringify(base).length;
      base.title = 'a'.repeat(targetLen - emptyLen);
      const s = JSON.stringify(base);
      assert.equal(s.length, targetLen);
      return s;
    };

    const runExplainWithLen = async (len) => {
      await callHandler(generateApi.onRequestPost, {
        env,
        user: USER_A,
        request: makeRequest('/api/practice/generate', {
          method: 'POST',
          body: { kind: 'explain_variant', variant_id: 101 },
        }),
      });
      const claim = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
      const job = claim.json.job;
      const res = await callHandler(finishApi.onRequestPut, {
        env,
        user: null,
        params: { id: String(job.id) },
        request: makeRequest(`/api/agent/jobs/${job.id}`, {
          method: 'PUT',
          headers: job.claim_token ? { 'x-claim-token': job.claim_token } : {},
          body: { status: 'done', result: makeJsonOfExactLength(len), error: '' },
        }),
      });
      return { job, res };
    };

    // 49,999 succeeds and both job.result and stored explain are valid JSON
    const r49999 = await runExplainWithLen(49_999);
    assert.equal(r49999.res.status, 200);
    assert.equal(db.sqlite.prepare('SELECT json_valid(result) AS ok FROM ai_jobs WHERE id = ?').get(r49999.job.id).ok, 1);

    // 50,000 succeeds and both job.result and stored explain are valid JSON
    const r50000 = await runExplainWithLen(50_000);
    assert.equal(r50000.res.status, 200);
    assert.equal(db.sqlite.prepare('SELECT json_valid(result) AS ok FROM ai_jobs WHERE id = ?').get(r50000.job.id).ok, 1);

    // 50,001 must NOT corrupt JSON or mark done; previous valid explain (50,000) must be preserved
    const r50001 = await runExplainWithLen(50_001);
    assert.notEqual(r50001.res.status, 200);
    const j50001 = db.sqlite.prepare('SELECT status, result FROM ai_jobs WHERE id = ?').get(r50001.job.id);
    assert.notEqual(j50001.status, 'done');

    const stored = db.sqlite
      .prepare('SELECT explain_json, json_valid(explain_json) AS ok FROM variant_user_explains WHERE user_id = ? AND variant_id = 101')
      .get(USER_A.id);
    assert.equal(stored.ok, 1);
    assert.equal(stored.explain_json.length, 50_000);
  } finally {
    db.close();
  }
});

test('Migration 0006 upgrade: cleans polluted preset explain, migrates user explain & legacy stage_log request_meta', async () => {
  const { db } = createTestEnv({ upToMigration: 5, withSeed: true });
  try {
    const pollutedJson = JSON.stringify({
      version: 1,
      title: '旧库污染-A',
      type: 'solve',
      steps: [{ t: 's', d: 'd', cap: 'c', dur: 4 }],
      visual: null,
    });
    // Simulate pre-0006 bug where user 1 overwrote shared preset 101
    db.sqlite.prepare('UPDATE practice_variants SET explain_json = ? WHERE id = 101').run(pollutedJson);
    db.sqlite
      .prepare(
        `INSERT INTO ai_jobs (user_id, kp_id, variant_id, kind, status, result, finished_at)
         VALUES (1, 1, 101, 'explain_variant', 'done', ?, datetime('now'))`,
      )
      .run(pollutedJson);
    // Simulate pre-0006 generate_variant pending job storing request params in stage_log
    const ins = db.sqlite
      .prepare(
        `INSERT INTO ai_jobs (user_id, kp_id, kind, status, stage_log)
         VALUES (1, 5, 'generate_variant', 'pending', '{"tier":"deep","variant_kind":"followup"}')`,
      )
      .run();

    applyMigrations(db, { from: 6, to: 6 });

    // Shared preset 101 must be cleared
    const shared = db.sqlite.prepare('SELECT explain_json FROM practice_variants WHERE id = 101').get();
    assert.equal(shared.explain_json, '');
    // User 1's valid personalized explain migrated to variant_user_explains
    const migrated = db.sqlite
      .prepare('SELECT explain_json FROM variant_user_explains WHERE user_id = 1 AND variant_id = 101')
      .get();
    assert.equal(migrated.explain_json, pollutedJson);
    // Presets that were never overwritten (e.g. 103, 104) remain intact
    const preset104 = db.sqlite.prepare('SELECT length(explain_json) AS len FROM practice_variants WHERE id = 104').get();
    assert.ok(preset104.len > 500);
    // Legacy stage_log object migrated to request_meta
    const legacyJob = db.sqlite.prepare('SELECT request_meta, stage_log FROM ai_jobs WHERE id = ?').get(ins.lastInsertRowid);
    assert.equal(JSON.parse(legacyJob.request_meta).tier, 'deep');
    assert.equal(legacyJob.stage_log, '[]');
    assert.equal(db.sqlite.prepare('PRAGMA foreign_key_check').all().length, 0);
  } finally {
    db.close();
  }
});

