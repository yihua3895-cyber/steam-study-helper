import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnv, callHandler, makeRequest, applyMigrations } from './helpers/test-env.mjs';

const USER_A = { id: 1, username: 'xiaoming' };

async function seedPaperWithCandidates(db, files, candidateSpecs) {
  const pIns = db.sqlite
    .prepare("INSERT INTO paper_imports (user_id, title, status, page_count) VALUES (?, '周测', 'awaiting_selection', 1)")
    .run(USER_A.id);
  const paperId = Number(pIns.lastInsertRowid);
  const pgIns = db.sqlite
    .prepare("INSERT INTO paper_pages (paper_id, user_id, page_no, r2_key, content_type) VALUES (?, ?, 1, ?, 'image/jpeg')")
    .run(paperId, USER_A.id, `u1/papers/${paperId}/p1.jpg`);
  const pageId = Number(pgIns.lastInsertRowid);

  const candidateIds = [];
  for (let i = 0; i < candidateSpecs.length; i++) {
    const spec = candidateSpecs[i];
    const key = `u1/papers/${paperId}/crop_${i + 1}.jpg`;
    if (spec.withFile !== false) {
      await files.put(key, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { httpMetadata: { contentType: 'image/jpeg' } });
    }
    const cIns = db.sqlite
      .prepare(
        `INSERT INTO paper_candidates (paper_id, page_id, user_id, label, bbox, crop_r2_key, suspected_wrong)
         VALUES (?, ?, ?, ?, '[0,0,100,100]', ?, 1)`,
      )
      .run(paperId, pageId, USER_A.id, spec.label, key);
    candidateIds.push(Number(cIns.lastInsertRowid));
  }
  return { paperId, pageId, candidateIds };
}

test('B10: concurrent select of the same candidate creates only 1 mistake, 1 image, and 1 transcribe job', async () => {
  const { db, files, env } = createTestEnv();
  try {
    const selectApi = await import('../functions/api/papers/[id]/select.ts');
    const { paperId, candidateIds } = await seedPaperWithCandidates(db, files, [{ label: '第5题', withFile: true }]);

    const [r1, r2] = await Promise.all([
      callHandler(selectApi.onRequestPost, {
        env,
        user: USER_A,
        params: { id: String(paperId) },
        request: makeRequest(`/api/papers/${paperId}/select`, {
          method: 'POST',
          body: { candidate_ids: candidateIds },
        }),
      }),
      callHandler(selectApi.onRequestPost, {
        env,
        user: USER_A,
        params: { id: String(paperId) },
        request: makeRequest(`/api/papers/${paperId}/select`, {
          method: 'POST',
          body: { candidate_ids: candidateIds },
        }),
      }),
    ]);

    assert.ok(r1.status === 200 || r1.status === 201);
    assert.ok(r2.status === 200 || r2.status === 201);
    assert.deepEqual(r1.json.mistake_ids, r2.json.mistake_ids);

    const mistakes = db.sqlite
      .prepare('SELECT id FROM mistakes WHERE paper_candidate_id = ?')
      .all(candidateIds[0]);
    assert.equal(mistakes.length, 1, 'must create exactly 1 mistake');

    const jobs = db.sqlite
      .prepare("SELECT id FROM ai_jobs WHERE mistake_id = ? AND kind = 'transcribe'")
      .all(mistakes[0].id);
    assert.equal(jobs.length, 1, 'must create exactly 1 transcribe job');

    const imgs = db.sqlite
      .prepare('SELECT r2_key FROM mistake_images WHERE mistake_id = ?')
      .all(mistakes[0].id);
    assert.equal(imgs.length, 1, 'must store exactly 1 mistake image');

    // No orphan uploaded R2 keys left behind
    const userMistakeKeys = [...files.store.keys()].filter((k) => k.startsWith('u1/') && !k.includes('/papers/'));
    assert.equal(userMistakeKeys.length, 1, 'orphan R2 file from losing concurrent request must be cleaned up');
  } finally {
    db.close();
  }
});

test('B11: missing crop image fails clearly instead of returning 201 done with 0 mistakes; partial import keeps awaiting_selection', async () => {
  const { db, files, env } = createTestEnv();
  try {
    const selectApi = await import('../functions/api/papers/[id]/select.ts');

    // Case 1: Only candidate has missing crop file -> must fail (4xx) and NOT mark paper done
    const p1 = await seedPaperWithCandidates(db, files, [{ label: '第1题', withFile: false }]);
    const allMissing = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(p1.paperId) },
      request: makeRequest(`/api/papers/${p1.paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: p1.candidateIds },
      }),
    });
    assert.ok(allMissing.status >= 400 && allMissing.status < 500, `expected 4xx on all-missing, got ${allMissing.status}`);
    const p1Row = db.sqlite.prepare('SELECT status FROM paper_imports WHERE id = ?').get(p1.paperId);
    assert.equal(p1Row.status, 'awaiting_selection');

    // Case 2: Mixed 1 valid + 1 missing -> reports per-item results, does NOT mark paper done, allows retry after file restored
    const p2 = await seedPaperWithCandidates(db, files, [
      { label: '第2题', withFile: true },
      { label: '第3题', withFile: false },
    ]);
    const partial = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(p2.paperId) },
      request: makeRequest(`/api/papers/${p2.paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: p2.candidateIds },
      }),
    });
    assert.equal(partial.json.mistake_ids.length, 1);
    assert.equal(partial.json.failed_count, 1);
    assert.equal(partial.json.results.length, 2);
    assert.equal(db.sqlite.prepare('SELECT status FROM paper_imports WHERE id = ?').get(p2.paperId).status, 'awaiting_selection');

    // Restore missing crop and resubmit both -> already-imported is reused (no duplicate), missing one imports, paper becomes done
    const missingKey = db.sqlite.prepare('SELECT crop_r2_key FROM paper_candidates WHERE id = ?').get(p2.candidateIds[1]).crop_r2_key;
    await files.put(missingKey, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { httpMetadata: { contentType: 'image/jpeg' } });
    const retry = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(p2.paperId) },
      request: makeRequest(`/api/papers/${p2.paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: p2.candidateIds },
      }),
    });
    assert.equal(retry.status, 201);
    assert.equal(retry.json.failed_count, 0);
    assert.equal(retry.json.mistake_ids.length, 2);
    assert.equal(db.sqlite.prepare('SELECT status FROM paper_imports WHERE id = ?').get(p2.paperId).status, 'done');
  } finally {
    db.close();
  }
});

test('B19: transcribe with empty source preserves paper title/label and user-maintained source, fills blank source', async () => {
  const { db, files, env } = createTestEnv();
  try {
    const selectApi = await import('../functions/api/papers/[id]/select.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');

    const { paperId, candidateIds } = await seedPaperWithCandidates(db, files, [{ label: '第5题', withFile: true }]);
    const sel = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: candidateIds },
      }),
    });
    const mistakeId = sel.json.mistake_ids[0];
    assert.equal(db.sqlite.prepare('SELECT source FROM mistakes WHERE id = ?').get(mistakeId).source, '周测 · 第5题');

    const claim = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    const job = claim.json.job;

    // OCR returns empty source
    const fin = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(job.id) },
      request: makeRequest(`/api/agent/jobs/${job.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': job.claim_token },
        body: {
          status: 'done',
          result: JSON.stringify({ source: '', stem: '已知 $x > 0$，求 $x + 1/x$ 最小值', kp_ids: [9] }),
          error: '',
        },
      }),
    });
    assert.equal(fin.status, 200);
    assert.equal(db.sqlite.prepare('SELECT source FROM mistakes WHERE id = ?').get(mistakeId).source, '周测 · 第5题');

    // Case 2: Blank initial source gets filled from non-empty OCR source
    const blankIns = db.sqlite
      .prepare("INSERT INTO mistakes (user_id, source, pipeline_state) VALUES (?, '', 'transcribing')")
      .run(USER_A.id);
    const blankMid = Number(blankIns.lastInsertRowid);
    db.sqlite
      .prepare("INSERT INTO ai_jobs (user_id, mistake_id, kind, status) VALUES (?, ?, 'transcribe', 'pending')")
      .run(USER_A.id, blankMid);
    const claim2 = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(claim2.json.job.id) },
      request: makeRequest(`/api/agent/jobs/${claim2.json.job.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': claim2.json.job.claim_token },
        body: {
          status: 'done',
          result: JSON.stringify({ source: '期中卷 第8题', stem: '解方程 $x^2=4$', kp_ids: [] }),
          error: '',
        },
      }),
    });
    assert.equal(db.sqlite.prepare('SELECT source FROM mistakes WHERE id = ?').get(blankMid).source, '期中卷 第8题');

    // Case 3: User-maintained source is preserved even when OCR guesses a different source
    db.sqlite.prepare("UPDATE mistakes SET source = '手动标注来源' WHERE id = ?").run(blankMid);
    db.sqlite
      .prepare("INSERT INTO ai_jobs (user_id, mistake_id, kind, status) VALUES (?, ?, 'transcribe', 'pending')")
      .run(USER_A.id, blankMid);
    const claim3 = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(claim3.json.job.id) },
      request: makeRequest(`/api/agent/jobs/${claim3.json.job.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': claim3.json.job.claim_token },
        body: {
          status: 'done',
          result: JSON.stringify({ source: 'AI误猜来源', stem: '解方程 $x^2=4$', kp_ids: [] }),
          error: '',
        },
      }),
    });
    assert.equal(db.sqlite.prepare('SELECT source FROM mistakes WHERE id = ?').get(blankMid).source, '手动标注来源');
  } finally {
    db.close();
  }
});

test('B27: polling backoff continues after transient error and stops after max retries', async () => {
  const { computePollBackoffMs } = await import('../src/pollBackoff.ts');
  assert.equal(computePollBackoffMs(1200, 0), 1200);
  assert.equal(computePollBackoffMs(1200, 1), 2400);
  assert.equal(computePollBackoffMs(1200, 2), 4800);
  assert.ok(computePollBackoffMs(1200, 5) !== null && computePollBackoffMs(1200, 5) <= 15000);
  assert.equal(computePollBackoffMs(1200, 6), null, 'stops polling after max consecutive transient errors');
});

test('B29: text and vision model channels are determined independently across all 4 config combinations', async () => {
  const { resolveChannelsFromEnv } = await import('../worker/config.mjs');

  // 1. Neither configured -> both offline mock
  const none = resolveChannelsFromEnv({});
  assert.equal(none.HAS_TEXT_MODEL, false);
  assert.equal(none.HAS_VISION_MODEL, false);
  assert.equal(none.IS_TEXT_MOCK, true);
  assert.equal(none.IS_VISION_MOCK, true);

  // 2. Vision ONLY configured -> vision is REAL (not mock!), text stays mock
  const visionOnly = resolveChannelsFromEnv({
    VISION_API_KEY: 'vk-123',
    VISION_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    VISION_MODEL: 'qwen-vl-max',
  });
  assert.equal(visionOnly.HAS_TEXT_MODEL, false);
  assert.equal(visionOnly.HAS_VISION_MODEL, true);
  assert.equal(visionOnly.IS_VISION_MOCK, false);
  assert.equal(visionOnly.IS_TEXT_MOCK, true);

  // 3. Text ONLY configured (DeepSeek) -> text is REAL, vision is unavailable (NOT mock!)
  const textOnly = resolveChannelsFromEnv({
    DEEPSEEK_API_KEY: 'ds-123',
  });
  assert.equal(textOnly.HAS_TEXT_MODEL, true);
  assert.equal(textOnly.HAS_VISION_MODEL, false);
  assert.equal(textOnly.IS_TEXT_MOCK, false);
  assert.equal(textOnly.IS_VISION_MOCK, false);

  // 4. Both configured -> both REAL
  const both = resolveChannelsFromEnv({
    DEEPSEEK_API_KEY: 'ds-123',
    VISION_API_KEY: 'vk-123',
    VISION_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    VISION_MODEL: 'qwen-vl-max',
  });
  assert.equal(both.HAS_TEXT_MODEL, true);
  assert.equal(both.HAS_VISION_MODEL, true);
  assert.equal(both.IS_TEXT_MOCK, false);
  assert.equal(both.IS_VISION_MOCK, false);

  // 5. DeepSeek explicitly configured as both text and vision -> both REAL
  const deepseekMultimodal = resolveChannelsFromEnv({
    DEEPSEEK_API_KEY: 'ds-123',
    DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
    DEEPSEEK_MODEL: 'deepseek-chat',
    VISION_API_KEY: 'ds-123',
    VISION_BASE_URL: 'https://api.deepseek.com',
    VISION_MODEL: 'deepseek-chat',
  });
  assert.equal(deepseekMultimodal.HAS_TEXT_MODEL, true);
  assert.equal(deepseekMultimodal.HAS_VISION_MODEL, true);
  assert.equal(deepseekMultimodal.IS_TEXT_MOCK, false);
  assert.equal(deepseekMultimodal.IS_VISION_MOCK, false);

  // Verify handleTranscribe throws clear project-root .dev.vars message when text-only is configured
  const { handleTranscribe } = await import('../worker/pipeline/handlers.mjs');
  const saved = {
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
    LLM_API_KEY: process.env.LLM_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    VISION_API_KEY: process.env.VISION_API_KEY,
  };
  try {
    process.env.DEEPSEEK_API_KEY = 'ds-only';
    delete process.env.LLM_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.VISION_API_KEY;
    await assert.rejects(
      () => handleTranscribe({ job: { id: 1, mistake: { image_ids: [1] } }, transport: {} }),
      /项目根目录 \.dev\.vars/,
    );
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('Migration 0009 upgrade: preserves legacy duplicate mistakes while enforcing future uniqueness', async () => {
  const { db, files } = createTestEnv({ upToMigration: 8, withSeed: true });
  try {
    const { candidateIds } = await seedPaperWithCandidates(db, files, [{ label: '第1题', withFile: true }]);
    const cid = candidateIds[0];
    // Simulate legacy duplicate mistakes pointing to the same candidate
    const m1 = db.sqlite
      .prepare("INSERT INTO mistakes (user_id, source, stem, pipeline_state, paper_candidate_id) VALUES (1, '旧1', '用户编辑1', 'manual', ?)")
      .run(cid);
    const m2 = db.sqlite
      .prepare("INSERT INTO mistakes (user_id, source, stem, pipeline_state, paper_candidate_id) VALUES (1, '旧2', '用户编辑2', 'manual', ?)")
      .run(cid);
    db.sqlite.prepare('UPDATE paper_candidates SET mistake_id = ? WHERE id = ?').run(m2.lastInsertRowid, cid);

    applyMigrations(db, { from: 9, to: 9 });

    // Both user-edited mistakes still exist (no data deleted)
    assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM mistakes WHERE id IN (?, ?)').get(m1.lastInsertRowid, m2.lastInsertRowid).cnt, 2);
    // Only canonical m2 remains bound to cid
    assert.equal(db.sqlite.prepare('SELECT paper_candidate_id FROM mistakes WHERE id = ?').get(m1.lastInsertRowid).paper_candidate_id, null);
    assert.equal(db.sqlite.prepare('SELECT paper_candidate_id FROM mistakes WHERE id = ?').get(m2.lastInsertRowid).paper_candidate_id, cid);
  } finally {
    db.close();
  }
});

