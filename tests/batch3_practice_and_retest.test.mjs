import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnv, callHandler, makeRequest, applyMigrations } from './helpers/test-env.mjs';

const USER_A = { id: 1, username: 'xiaoming' };
const USER_B = { id: 2, username: 'xiaohong' };

async function withMockedLlmPass(fn) {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                verdict: 'pass',
                reply: '核心思路与边界都到位，通过！',
                covered_points: ['核心思路'],
                missing_points: [],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  try {
    return await fn();
  } finally {
    globalThis.fetch = origFetch;
  }
}

test('B08: viewing solution then resetting dialog must not grant independent mastery upgrade', async () => {
  const { db, env } = createTestEnv({ envOverrides: { DEEPSEEK_API_KEY: 'test-key' } });
  try {
    const chatApi = await import('../functions/api/practice/variants/[id]/chat.ts');

    // Clean account B independently passes 103 (KP 3)
    await withMockedLlmPass(async () => {
      const r1 = await callHandler(chatApi.onRequestPost, {
        env,
        user: USER_B,
        params: { id: '103' },
        request: makeRequest('/api/practice/variants/103/chat', {
          method: 'POST',
          body: { message: '开口向上，两根分居2两侧等价于f(2)<0' },
        }),
      });
      assert.equal(r1.status, 200);
      assert.equal(r1.json.mastery.to_state, 'consolidating');
    });

    // Simulate 25 hours elapsed
    db.sqlite
      .prepare("UPDATE kp_mastery SET first_independent_at = datetime('now', '-25 hours') WHERE user_id = ? AND kp_id = 3")
      .run(USER_B.id);

    // On variant 104 (same KP 3), user B clicks give_up to see solution
    const giveUp = await callHandler(chatApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '104' },
      request: makeRequest('/api/practice/variants/104/chat', {
        method: 'POST',
        body: { action: 'give_up' },
      }),
    });
    assert.equal(giveUp.status, 200);

    // Then resets dialog and submits passing answer on 104
    await callHandler(chatApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '104' },
      request: makeRequest('/api/practice/variants/104/chat', {
        method: 'POST',
        body: { action: 'reset' },
      }),
    });

    await withMockedLlmPass(async () => {
      const retryPass = await callHandler(chatApi.onRequestPost, {
        env,
        user: USER_B,
        params: { id: '104' },
        request: makeRequest('/api/practice/variants/104/chat', {
          method: 'POST',
          body: { message: '开口向下，所以g(1)>0，代入得2>0恒成立' },
        }),
      });
      assert.equal(retryPass.status, 200);
      assert.equal(retryPass.json.mastery.to_state, 'consolidating', 'must NOT upgrade to mastered after give_up + reset');
    });

    // All attempts on 104 must have is_independent_success = 0
    const attempts104 = db.sqlite
      .prepare('SELECT is_independent_success FROM practice_attempts WHERE user_id = ? AND variant_id = 104 ORDER BY id')
      .all(USER_B.id);
    assert.equal(attempts104.length, 2);
    assert.equal(attempts104[0].is_independent_success, 0);
    assert.equal(attempts104[1].is_independent_success, 0);

    // Passing a brand-new unseen variant on KP 3 independently SHOULD upgrade to mastered
    const newVar = db.sqlite
      .prepare(
        `INSERT INTO practice_variants (kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
         VALUES (3, ?, 'followup', 'basic', '新变式', '已知两根分居 3 两侧', '[]', '[]', '', '{"key_ideas":["f(3)<0"]}', 'ai')`,
      )
      .run(USER_B.id);

    await withMockedLlmPass(async () => {
      const freshPass = await callHandler(chatApi.onRequestPost, {
        env,
        user: USER_B,
        params: { id: String(newVar.lastInsertRowid) },
        request: makeRequest(`/api/practice/variants/${newVar.lastInsertRowid}/chat`, {
          method: 'POST',
          body: { message: '开口向上，直接令f(3)<0即可' },
        }),
      });
      assert.equal(freshPass.status, 200);
      assert.equal(freshPass.json.mastery.to_state, 'mastered');
    });
  } finally {
    db.close();
  }
});

test('B09: due_retest must not recommend the same or already-exposed variant; returns null when no unseen variant exists', async () => {
  const { db, env } = createTestEnv({ envOverrides: { DEEPSEEK_API_KEY: 'test-key' } });
  try {
    const chatApi = await import('../functions/api/practice/variants/[id]/chat.ts');
    const archiveApi = await import('../functions/api/archive/index.ts');

    // KP 14 only has ONE preset variant (107). Pass 107 cleanly and simulate 25h elapsed.
    await withMockedLlmPass(async () => {
      await callHandler(chatApi.onRequestPost, {
        env,
        user: USER_B,
        params: { id: '107' },
        request: makeRequest('/api/practice/variants/107/chat', {
          method: 'POST',
          body: { message: '商转积并排除分母零点x不等于-2' },
        }),
      });
    });

    db.sqlite
      .prepare("UPDATE kp_mastery SET first_independent_at = datetime('now', '-25 hours') WHERE user_id = ? AND kp_id = 14")
      .run(USER_B.id);

    const arch = await callHandler(archiveApi.onRequestGet, {
      env,
      user: USER_B,
      request: makeRequest('/api/archive'),
    });
    assert.equal(arch.status, 200);
    const rec14 = arch.json.recommendations.find((r) => r.kp_id === 14);
    assert.ok(rec14);
    assert.equal(rec14.priority_kind, 'due_retest');
    assert.equal(rec14.recommended_variant_id, null, 'must return null so UI shows Generate New Variant button');

    // Now add an unseen AI variant on KP 14 -> should recommend that new variant
    const ins = db.sqlite
      .prepare(
        `INSERT INTO practice_variants (kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
         VALUES (14, ?, 'followup', 'deep', '分式不等式隔日新题', '解分式不等式', '[]', '[]', '', '{}', 'ai')`,
      )
      .run(USER_B.id);
    const arch2 = await callHandler(archiveApi.onRequestGet, {
      env,
      user: USER_B,
      request: makeRequest('/api/archive'),
    });
    const rec14b = arch2.json.recommendations.find((r) => r.kp_id === 14);
    assert.equal(rec14b.recommended_variant_id, Number(ins.lastInsertRowid));
  } finally {
    db.close();
  }
});

test('B13: give_up state, outcome, reference solution, and explain_page survive page reload', async () => {
  const { db, env } = createTestEnv({ envOverrides: { DEEPSEEK_API_KEY: 'test-key' } });
  try {
    const chatApi = await import('../functions/api/practice/variants/[id]/chat.ts');
    const detailApi = await import('../functions/api/practice/variants/[id].ts');

    const gu = await callHandler(chatApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '103' },
      request: makeRequest('/api/practice/variants/103/chat', {
        method: 'POST',
        body: { action: 'give_up' },
      }),
    });
    assert.equal(gu.status, 200);
    assert.equal(gu.json.finished, true);
    assert.ok(gu.json.explain_page);

    // Reload variant detail
    const detail = await callHandler(detailApi.onRequestGet, {
      env,
      user: USER_B,
      params: { id: '103' },
      request: makeRequest('/api/practice/variants/103'),
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.session_status, 'gave_up');
    assert.equal(detail.json.finished, true);
    assert.ok(detail.json.explain_page, 'explain_page must persist after reload');
    assert.ok(detail.json.last_outcome?.reference_solution, 'last_outcome must persist after reload');
    assert.equal(detail.json.last_outcome?.verdict, 'gave_up');
  } finally {
    db.close();
  }
});

test('B14: long dialog (>30 turns) returns latest turns in ascending order and preserves pass/explain state', async () => {
  const { db, env } = createTestEnv({ envOverrides: { DEEPSEEK_API_KEY: 'test-key' } });
  try {
    const chatApi = await import('../functions/api/practice/variants/[id]/chat.ts');
    const detailApi = await import('../functions/api/practice/variants/[id].ts');

    // Insert 16 user/assistant pairs (32 turns) directly, ending with a pass
    const origFetch = globalThis.fetch;
    let callIdx = 0;
    globalThis.fetch = async () => {
      callIdx++;
      const isLast = callIdx === 16;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  verdict: isLast ? 'pass' : 'partial',
                  reply: isLast ? '第16轮通过！' : `第${callIdx}轮追问`,
                  covered_points: [],
                  missing_points: [],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    try {
      for (let i = 1; i <= 16; i++) {
        const res = await callHandler(chatApi.onRequestPost, {
          env,
          user: USER_B,
          params: { id: '103' },
          request: makeRequest('/api/practice/variants/103/chat', {
            method: 'POST',
            body: { message: `测试思路${i}` },
          }),
        });
        assert.equal(res.status, 200);
      }
    } finally {
      globalThis.fetch = origFetch;
    }

    const detail = await callHandler(detailApi.onRequestGet, {
      env,
      user: USER_B,
      params: { id: '103' },
      request: makeRequest('/api/practice/variants/103'),
    });
    assert.equal(detail.status, 200);
    const turns = detail.json.dialog_turns;
    assert.equal(turns.length, 30);
    // Ascending order and includes the latest pass turn at the end
    assert.ok(turns[0].id < turns[turns.length - 1].id);
    assert.equal(turns[turns.length - 1].verdict, 'pass');
    assert.equal(turns[turns.length - 1].content, '第16轮通过！');
    assert.equal(detail.json.finished, true);
    assert.ok(detail.json.explain_page, 'explain_page must be available after 32 turns');
    assert.equal(detail.json.has_more_turns, true);
  } finally {
    db.close();
  }
});

test('B15: preset quick_chips do not leak final numerical answers or conclusions before solving', async () => {
  const { db, env } = createTestEnv();
  try {
    const detailApi = await import('../functions/api/practice/variants/[id].ts');
    const forbidden = {
      101: ['= 3', '=3'],
      102: ['m = 9', 'm=9', 'log₃m = 2'],
      104: ['恒大于 0', '恒成立'],
      108: ['≥ 6', 'x = 3'],
      109: ['x=3', 'x=4'],
      110: ['无解', 'Δ < 0'],
      112: ['最小为 4', 'a ≤ 4'],
      113: ['x ≠ 2'],
      115: ['a > b > c'],
      116: ['(1/2, 3)'],
      117: ['y ≥ 2', 'x ≥ 2'],
    };
    for (const [vid, leaks] of Object.entries(forbidden)) {
      const r = await callHandler(detailApi.onRequestGet, {
        env,
        user: USER_B,
        params: { id: vid },
        request: makeRequest(`/api/practice/variants/${vid}`),
      });
      assert.equal(r.status, 200);
      const chipsText = (r.json.variant.quick_chips ?? []).join(' | ');
      for (const leak of leaks) {
        assert.ok(!chipsText.includes(leak), `variant ${vid} quick_chips leaked "${leak}": ${chipsText}`);
      }
    }
  } finally {
    db.close();
  }
});

test('B16: offline mock judge does not pollute real mastery/archive; mock variant & explain stay consistent', async () => {
  const { db, env } = createTestEnv(); // No LLM keys -> mock mode
  try {
    const chatApi = await import('../functions/api/practice/variants/[id]/chat.ts');
    const archiveApi = await import('../functions/api/archive/index.ts');

    const beforeMastery = db.sqlite
      .prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = 14')
      .get(USER_B.id);
    assert.equal(beforeMastery, undefined);

    const mockRes = await callHandler(chatApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '107' },
      request: makeRequest('/api/practice/variants/107/chat', {
        method: 'POST',
        body: { message: 'ABCDEFGHIJK' },
      }),
    });
    assert.equal(mockRes.status, 200);
    assert.equal(mockRes.json.is_mock, true);

    // Real mastery table must NOT be updated by mock judge
    const afterMastery = db.sqlite
      .prepare('SELECT * FROM kp_mastery WHERE user_id = ? AND kp_id = 14')
      .get(USER_B.id);
    assert.equal(afterMastery, undefined, 'mock judge must not write into real kp_mastery');

    const arch = await callHandler(archiveApi.onRequestGet, {
      env,
      user: USER_B,
      request: makeRequest('/api/archive'),
    });
    assert.equal(arch.json.overview.total_attempts, 0, 'mock attempts must not inflate real total_attempts');

    // Mock generate_variant for KP 30 (反函数) must produce matching stem, answer, and explain_page
    const { mockGenerateVariant } = await import('../worker/mock/index.mjs');
    const kp30 = db.sqlite.prepare('SELECT id, chapter, name FROM knowledge_points WHERE id = 30').get();
    const gen = await mockGenerateVariant({
      job: {
        id: 1,
        knowledge_point: kp30,
        variant_request: { tier: 'deep', variant_kind: 'followup' },
        learner_context: {},
      },
      transport: { reportProgress: async () => {} },
    });
    const parsed = JSON.parse(gen.result);
    assert.ok(parsed.stem.includes('反函数'), `expected inverse function stem for KP 30, got: ${parsed.stem}`);
    assert.ok(parsed.explain_page, 'deep mock variant should include explain_page');
    assert.ok(
      parsed.explain_page.stem.includes('反函数') || parsed.explain_page.title.includes('反函数'),
      `explain_page must match inverse function problem, got: ${parsed.explain_page.title}`,
    );
  } finally {
    db.close();
  }
});

test('B25: legacy attempt endpoint returns 4xx on dialog-only variants and invalid option indices without creating attempts', async () => {
  const { db, env } = createTestEnv();
  try {
    const attemptApi = await import('../functions/api/practice/variants/[id]/attempt.ts');

    // Dialog-only variant 113 (steps_json = '[]') must return 400 (not throw 500)
    const rDialog = await callHandler(attemptApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '113' },
      request: makeRequest('/api/practice/variants/113/attempt', {
        method: 'POST',
        body: { selected_indices: [0, 0] },
      }),
    });
    assert.ok(rDialog.status >= 400 && rDialog.status < 500, `expected 4xx, got ${rDialog.status}`);

    // Out-of-range option index on choice variant 101 must return 400
    const rOutRange = await callHandler(attemptApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '101' },
      request: makeRequest('/api/practice/variants/101/attempt', {
        method: 'POST',
        body: { selected_indices: [0, 9] },
      }),
    });
    assert.equal(rOutRange.status, 400);

    // Wrong step count on 3-step variant 103 must return 400
    const rWrongCount = await callHandler(attemptApi.onRequestPost, {
      env,
      user: USER_B,
      params: { id: '103' },
      request: makeRequest('/api/practice/variants/103/attempt', {
        method: 'POST',
        body: { selected_indices: [0, 0] },
      }),
    });
    assert.equal(rWrongCount.status, 400);

    const attempts = db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM practice_attempts WHERE user_id = ?').get(USER_B.id);
    assert.equal(attempts.cnt, 0, 'invalid attempt requests must not insert attempts');
  } finally {
    db.close();
  }
});
