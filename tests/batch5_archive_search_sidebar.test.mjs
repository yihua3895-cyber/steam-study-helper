import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnv, callHandler, makeRequest } from './helpers/test-env.mjs';

const USER_A = { id: 1, username: 'xiaoming' };
const USER_B = { id: 2, username: 'xiaohong' };

test('B20: merging duplicate evidence does not promote observing memory fact to recurring; distinct evidence does', async () => {
  const { db, env } = createTestEnv();
  try {
    const { applyConsolidationOutputs } = await import('../server/memory.ts');

    // Seed fact 903 for user 1 has 1 evidence: mistake 904, seen_count=1, confidence='observing'
    const before = db.sqlite
      .prepare('SELECT seen_count, confidence, evidence_json FROM learner_memory_facts WHERE id = 903')
      .get();
    assert.equal(before.seen_count, 1);
    assert.equal(before.confidence, 'observing');

    // Merge the EXACT same evidence (mistake 904) again -> must stay seen_count=1, observing
    await applyConsolidationOutputs(
      env,
      USER_A.id,
      JSON.stringify({
        operations: [
          {
            action: 'merge',
            fact_id: 903,
            evidence: [{ type: 'mistake', id: 904, label: '高一上周练 第17(3)题' }],
          },
        ],
      }),
    );

    const afterDup = db.sqlite
      .prepare('SELECT seen_count, confidence, evidence_json FROM learner_memory_facts WHERE id = 903')
      .get();
    assert.equal(afterDup.seen_count, 1, 'duplicate evidence must not increment seen_count');
    assert.equal(afterDup.confidence, 'observing', 'duplicate evidence must not promote to recurring');

    // Also test add with duplicate items in the same batch -> only 1 distinct evidence -> observing
    await applyConsolidationOutputs(
      env,
      USER_A.id,
      JSON.stringify({
        operations: [
          {
            action: 'add',
            kp_id: 9,
            category: 'habit',
            statement: '同批重复证据测试',
            evidence: [
              { type: 'mistake', id: 901, label: '题1' },
              { type: 'mistake', id: 901, label: '题1' },
            ],
          },
        ],
      }),
    );
    const added = db.sqlite
      .prepare("SELECT seen_count, confidence FROM learner_memory_facts WHERE statement = '同批重复证据测试'")
      .get();
    assert.equal(added.seen_count, 1);
    assert.equal(added.confidence, 'observing');

    // Now merge a genuinely NEW distinct evidence (attempt 904) into 903 -> promotes to seen_count=2, recurring
    await applyConsolidationOutputs(
      env,
      USER_A.id,
      JSON.stringify({
        operations: [
          {
            action: 'merge',
            fact_id: 903,
            evidence: [{ type: 'attempt', id: 904, label: '基本不等式变式' }],
          },
        ],
      }),
    );
    const afterDistinct = db.sqlite
      .prepare('SELECT seen_count, confidence FROM learner_memory_facts WHERE id = 903')
      .get();
    assert.equal(afterDistinct.seen_count, 2);
    assert.equal(afterDistinct.confidence, 'recurring');
  } finally {
    db.close();
  }
});

test('B21: new L1 records added while consolidation is running are preserved instead of zeroed out', async () => {
  const { db, env } = createTestEnv();
  try {
    const { bumpPendingL1AndMaybeConsolidate } = await import('../server/memory.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');

    // 3 bumps trigger consolidation job for USER_B
    await bumpPendingL1AndMaybeConsolidate(env, USER_B.id);
    await bumpPendingL1AndMaybeConsolidate(env, USER_B.id);
    await bumpPendingL1AndMaybeConsolidate(env, USER_B.id);

    // Worker claims consolidate_memory job
    const claim = await callHandler(nextApi.onRequestGet, { env, user: null, request: makeRequest('/api/agent/next') });
    assert.equal(claim.json.job.kind, 'consolidate_memory');
    const job = claim.json.job;

    // 1 new record arrives while job is running
    await bumpPendingL1AndMaybeConsolidate(env, USER_B.id);

    // Old batch finishes consolidation
    const fin = await callHandler(finishApi.onRequestPut, {
      env,
      user: null,
      params: { id: String(job.id) },
      request: makeRequest(`/api/agent/jobs/${job.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': job.claim_token },
        body: {
          status: 'done',
          result: JSON.stringify({
            operations: [],
            synthesis: { summary_text: '画像更新', focus_points: ['边界'], recent_wins: ['进步'] },
          }),
          error: '',
        },
      }),
    });
    assert.equal(fin.status, 200);

    // The 1 record added during the run MUST remain in pending_l1_count
    const syn = db.sqlite
      .prepare('SELECT pending_l1_count FROM learner_profile_synthesis WHERE user_id = ?')
      .get(USER_B.id);
    assert.equal(syn.pending_l1_count, 1, 'pending_l1_count must preserve incremental records added during consolidation');
  } finally {
    db.close();
  }
});

test('B22: archive stats aggregate beyond 200 attempts and compute first-round independent rate accurately', async () => {
  const { db, env } = createTestEnv();
  try {
    const archiveApi = await import('../functions/api/archive/index.ts');

    // Insert 201 real attempts today for USER_B on variant 101:
    // First attempt on variant 101 is NOT independent (0), remaining 200 are independent (1).
    const stmt = db.sqlite.prepare(
      `INSERT INTO practice_attempts
        (user_id, variant_id, kp_id, selected_indices_json, step_results_json, key_steps_correct, final_correct, used_hints, is_independent_success, is_mock, created_at)
       VALUES (?, 101, 1, '[]', '[true]', 1, 1, ?, ?, 0, datetime('now'))`,
    );
    stmt.run(USER_B.id, 1, 0); // first attempt on 101 -> NOT independent
    for (let i = 0; i < 200; i++) {
      stmt.run(USER_B.id, 0, 1);
    }

    const arch = await callHandler(archiveApi.onRequestGet, {
      env,
      user: USER_B,
      request: makeRequest('/api/archive'),
    });
    assert.equal(arch.status, 200);
    assert.equal(arch.json.overview.total_attempts, 201, 'total_attempts must not be capped at 200');
    assert.equal(arch.json.overview.today_attempts, 201, 'today_attempts must not be capped at 200');
    // Variant 101's FIRST attempt failed independence -> first-round independent rate must be 0%, not ~99.5%
    assert.equal(arch.json.overview.independent_rate, 0, 'first-round independent rate must only count first attempt per variant');

    // Add a second variant (102) whose first attempt IS independent -> 1 of 2 variants = 50%
    db.sqlite
      .prepare(
        `INSERT INTO practice_attempts
          (user_id, variant_id, kp_id, selected_indices_json, step_results_json, key_steps_correct, final_correct, used_hints, is_independent_success, is_mock, created_at)
         VALUES (?, 102, 1, '[]', '[true]', 1, 1, 0, 1, 0, datetime('now'))`,
      )
      .run(USER_B.id);
    const arch2 = await callHandler(archiveApi.onRequestGet, {
      env,
      user: USER_B,
      request: makeRequest('/api/archive'),
    });
    assert.equal(arch2.json.overview.independent_rate, 50);
  } finally {
    db.close();
  }
});

test('B23: mistakes and practice variants support pagination with total count and reach all 201 mistakes & 101 AI + 17 preset variants without duplicates', async () => {
  const { db, env } = createTestEnv();
  try {
    const mistakesApi = await import('../functions/api/mistakes/index.ts');
    const variantsApi = await import('../functions/api/practice/variants/index.ts');

    // Insert 201 mistakes for USER_B
    const insM = db.sqlite.prepare("INSERT INTO mistakes (user_id, source, stem) VALUES (?, ?, ?)");
    for (let i = 1; i <= 201; i++) {
      insM.run(USER_B.id, `错题 ${i}`, `题干 ${i}`);
    }

    const seenMistakes = new Set();
    let page = 1;
    let totalMistakes = 0;
    while (true) {
      const r = await callHandler(mistakesApi.onRequestGet, {
        env,
        user: USER_B,
        request: makeRequest(`/api/mistakes?page=${page}&limit=50`),
      });
      assert.equal(r.status, 200);
      totalMistakes = r.json.total;
      for (const item of r.json.items) {
        assert.ok(!seenMistakes.has(item.id), `duplicate mistake id ${item.id}`);
        seenMistakes.add(item.id);
      }
      if (!r.json.has_more) break;
      page++;
    }
    assert.equal(totalMistakes, 201);
    assert.equal(seenMistakes.size, 201);

    // Insert 101 AI variants for USER_B alongside 17 preset variants = 118 total
    const insV = db.sqlite.prepare(
      `INSERT INTO practice_variants (kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
       VALUES (1, ?, 'immediate', 'basic', ?, '题干', '[]', '[]', '', '{}', 'ai')`,
    );
    for (let i = 1; i <= 101; i++) {
      insV.run(USER_B.id, `AI 变式 ${i}`);
    }

    const seenVariants = new Set();
    let presetSeen = 0;
    let vPage = 1;
    let totalVariants = 0;
    while (true) {
      const r = await callHandler(variantsApi.onRequestGet, {
        env,
        user: USER_B,
        request: makeRequest(`/api/practice/variants?page=${vPage}&limit=50`),
      });
      assert.equal(r.status, 200);
      totalVariants = r.json.total;
      for (const item of r.json.items) {
        assert.ok(!seenVariants.has(item.id), `duplicate variant id ${item.id}`);
        seenVariants.add(item.id);
        if (item.origin === 'preset') presetSeen++;
      }
      if (!r.json.has_more) break;
      vPage++;
    }
    assert.equal(totalVariants, 118);
    assert.equal(seenVariants.size, 118);
    assert.equal(presetSeen, 17, 'all 17 preset variants must remain reachable');
  } finally {
    db.close();
  }
});

test('B24: textbook keyword search respects book and section filters across FTS, instr, and kp fallback', async () => {
  const { db, env } = createTestEnv();
  try {
    const textbookApi = await import('../functions/api/textbook/index.ts');
    const { getTextbookForKps } = await import('../server/textbook.ts');

    // Search "对数" constrained to section 1.1 -> must return 0 items (no 3.2/4.3/etc. leaks)
    const rNone = await callHandler(textbookApi.onRequestGet, {
      env,
      user: USER_A,
      request: makeRequest('/api/textbook?q=%E5%AF%B9%E6%95%B0&section=1.1'),
    });
    assert.equal(rNone.status, 200);
    assert.equal(rNone.json.items.length, 0, 'q=对数&section=1.1 must not return entries from other sections');

    // Search "对数" constrained to section 3.2 -> only section 3.2 entries
    const r32 = await callHandler(textbookApi.onRequestGet, {
      env,
      user: USER_A,
      request: makeRequest('/api/textbook?q=%E5%AF%B9%E6%95%B0&section=3.2'),
    });
    assert.equal(r32.status, 200);
    assert.ok(r32.json.items.length >= 1);
    assert.ok(r32.json.items.every((it) => it.section_code === '3.2'));

    // Add an entry with same section_code '1.1' in a DIFFERENT book -> getTextbookForKps must not mix books
    db.sqlite
      .prepare(
        `INSERT INTO textbook_entries (book, chapter_code, chapter_name, section_code, section_name, kp_id, entry_type, title, content, page_ref, scope_guard, sort_order)
         VALUES ('沪教版·必修第二册', '第1章', '三角', '1.1', '任意角', NULL, 'definition', '异册同号节', '任意角与弧度制', '', '', 1)`,
      )
      .run();

    // KP 6 is in book='沪教版·必修第一册', section='1.1' and has 0 direct textbook_entries -> triggers section fallback
    const kp6Entries = await getTextbookForKps(env, [6]);
    assert.ok(kp6Entries.length > 0);
    assert.ok(
      kp6Entries.every((e) => e.book === '沪教版·必修第一册'),
      'kp section fallback must match both book and section_code',
    );
  } finally {
    db.close();
  }
});

test('B28: AskAi context resets on route/user change and saves memory under message origin kpId', async () => {
  const logic = await import('../src/askAiLogic.ts');

  // Context stamped for /practice/101 must NOT leak onto /mistakes or /profile
  const ctxPractice = { route: '/practice/101', pageTitle: '讲思路', variantId: 101, kpId: 1 };
  assert.deepEqual(logic.resolveEffectivePageContext(ctxPractice, '/practice/101'), ctxPractice);
  assert.deepEqual(logic.resolveEffectivePageContext(ctxPractice, '/mistakes'), {});
  assert.deepEqual(logic.resolveEffectivePageContext(ctxPractice, '/profile'), {});

  // Saving an older message answered under KP 1 while currently viewing KP 5 must use KP 1
  const oldMsgOrigin = { kpId: 1, pageTitle: '讲思路：换底公式', route: '/practice/101' };
  assert.equal(logic.resolveMessageSaveKpId(oldMsgOrigin), 1);
  assert.equal(logic.resolveMessageSaveKpId({ kpId: null, pageTitle: '错题本', route: '/mistakes' }), null);

  // User account switch / logout triggers full reset
  assert.equal(logic.shouldResetAskAiForUser(1, 2), true);
  assert.equal(logic.shouldResetAskAiForUser(1, null), true);
  assert.equal(logic.shouldResetAskAiForUser(1, 1), false);
});
