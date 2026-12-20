import test from 'node:test';
import assert from 'node:assert/strict';
import katex from 'katex';
import { createTestEnv, callHandler, makeRequest, applyMigrations } from './helpers/test-env.mjs';

const USER_A = { id: 1, username: 'xiaoming' };
const USER_B = { id: 2, username: 'xiaohong' };

test('E2E Checklist: fresh install and 0005->0009 upgrade both pass foreign_key_check and preserve data', async () => {
  const fresh = createTestEnv({ withSeed: true });
  try {
    assert.equal(fresh.db.sqlite.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(fresh.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM knowledge_points').get().cnt, 30);
    assert.equal(fresh.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM practice_variants').get().cnt, 17);
    assert.equal(fresh.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM textbook_entries').get().cnt, 17);
  } finally {
    fresh.db.close();
  }

  const upg = createTestEnv({ upToMigration: 5, withSeed: true });
  try {
    applyMigrations(upg.db, { from: 6 });
    assert.equal(upg.db.sqlite.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(upg.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM knowledge_points').get().cnt, 30);
    assert.equal(upg.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM practice_variants').get().cnt, 17);
    assert.equal(upg.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM textbook_entries').get().cnt, 17);
    assert.equal(upg.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM mistakes WHERE user_id = 1').get().cnt, 4);
  } finally {
    upg.db.close();
  }
});

test('E2E Checklist: variants 104, 107, 114, 117 decode cleanly via API, render in KaTeX with throwOnError, and 104 parabola matches vertex (1, 2)', async () => {
  const { db, env } = createTestEnv({ withSeed: true });
  try {
    const detailApi = await import('../functions/api/practice/variants/[id].ts');
    const { compileMathExpr } = await import('../src/mathEval.ts');

    for (const id of [104, 107, 114, 117]) {
      const r = await callHandler(detailApi.onRequestGet, {
        env,
        user: USER_A,
        params: { id: String(id) },
        request: makeRequest(`/api/practice/variants/${id}`),
      });
      assert.equal(r.status, 200);
      const stem = r.json.variant.stem;
      assert.ok(!stem.includes('\\\\'), `variant ${id} API stem must not have double backslash`);
      // Render every $...$ math segment with strict KaTeX throwOnError: true
      const matches = [...stem.matchAll(/\$([^$\n]+?)\$/g)];
      assert.ok(matches.length > 0, `variant ${id} should contain LaTeX formula`);
      for (const m of matches) {
        const html = katex.renderToString(m[1], { throwOnError: true, strict: 'ignore' });
        assert.ok(html.includes('katex'));
      }
    }

    // Verify 104 visual curve key points
    const v104 = db.sqlite.prepare('SELECT explain_json FROM practice_variants WHERE id = 104').get();
    const explain104 = JSON.parse(v104.explain_json);
    const fn = compileMathExpr(explain104.visual.curves[0].expr);
    assert.ok(fn);
    assert.equal(fn(0), 1);
    assert.equal(fn(1), 2);
    assert.equal(fn(2), 1);
  } finally {
    db.close();
  }
});

test('E2E Checklist: retest boundary at 23h59m vs 24h00m vs 25h00m', async () => {
  const { db, env } = createTestEnv({ envOverrides: { DEEPSEEK_API_KEY: 'test-key' } });
  try {
    const { recordIdeaCheckAttemptAndUpdateMastery } = await import('../server/archive.ts');
    const v103 = db.sqlite.prepare('SELECT * FROM practice_variants WHERE id = 103').get();
    const v104 = db.sqlite.prepare('SELECT * FROM practice_variants WHERE id = 104').get();
    const vNew1 = db.sqlite
      .prepare(
        `INSERT INTO practice_variants (kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
         VALUES (3, ?, 'followup', 'basic', '24h新题', '题干', '[]', '[]', '', '{}', 'ai') RETURNING *`,
      )
      .get(USER_B.id);
    const vNew2 = db.sqlite
      .prepare(
        `INSERT INTO practice_variants (kp_id, user_id, variant_kind, tier, title, stem, steps_json, hints_json, explain_json, rubric_json, origin)
         VALUES (3, ?, 'followup', 'basic', '25h新题', '题干', '[]', '[]', '', '{}', 'ai') RETURNING *`,
      )
      .get(USER_B.id);

    // First independent pass on 103 -> consolidating
    const rFirst = await recordIdeaCheckAttemptAndUpdateMastery(env, USER_B.id, v103, {
      passed: true,
      usedGuide: false,
    });
    assert.equal(rFirst.mastery.to_state, 'consolidating');

    // 23h 59m elapsed -> must NOT upgrade yet
    db.sqlite
      .prepare("UPDATE kp_mastery SET first_independent_at = datetime('now', '-23 hours', '-59 minutes') WHERE user_id = ? AND kp_id = 3")
      .run(USER_B.id);
    const r2359 = await recordIdeaCheckAttemptAndUpdateMastery(env, USER_B.id, v104, {
      passed: true,
      usedGuide: false,
    });
    assert.equal(r2359.mastery.to_state, 'consolidating', '23h59m must stay consolidating');

    // Exactly 24h 00m elapsed on unseen vNew1 -> upgrades to mastered
    db.sqlite
      .prepare("UPDATE kp_mastery SET first_independent_at = datetime('now', '-24 hours') WHERE user_id = ? AND kp_id = 3")
      .run(USER_B.id);
    const r2400 = await recordIdeaCheckAttemptAndUpdateMastery(env, USER_B.id, vNew1, {
      passed: true,
      usedGuide: false,
    });
    assert.equal(r2400.mastery.to_state, 'mastered', '24h00m on unseen variant must upgrade to mastered');

    // Reset back to consolidating at -25h to verify 25h also upgrades cleanly
    db.sqlite
      .prepare("UPDATE kp_mastery SET state = 'consolidating', first_independent_variant_id = 103, first_independent_at = datetime('now', '-25 hours') WHERE user_id = ? AND kp_id = 3")
      .run(USER_B.id);
    const r2500 = await recordIdeaCheckAttemptAndUpdateMastery(env, USER_B.id, vNew2, {
      passed: true,
      usedGuide: false,
    });
    assert.equal(r2500.mastery.to_state, 'mastered', '25h00m on unseen variant must upgrade to mastered');
  } finally {
    db.close();
  }
});
