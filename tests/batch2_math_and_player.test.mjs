import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnv, applyMigrations } from './helpers/test-env.mjs';

test('B02: compileMathExpr respects unary minus vs exponent precedence and requires balanced parens', async () => {
  const { compileMathExpr } = await import('../src/mathEval.ts');

  // Variant 104 curve: -x^2 + 2*x + 1 -> vertex at (1, 2), opens downward
  const f104 = compileMathExpr('-x^2 + 2*x + 1');
  assert.ok(f104, 'expression should compile');
  assert.equal(f104(0), 1);
  assert.equal(f104(1), 2);
  assert.equal(f104(2), 1);
  assert.equal(f104(3), -2);

  // Precedence checks at x = 2
  const negPow = compileMathExpr('-x^2');
  assert.equal(negPow(2), -4);
  const parenNegPow = compileMathExpr('(-x)^2');
  assert.equal(parenNegPow(2), 4);
  const negExp = compileMathExpr('2^-2');
  assert.equal(negExp(0), 0.25);
  const rightAssoc = compileMathExpr('2^3^2');
  assert.equal(rightAssoc(0), 512);

  // Unclosed parentheses must be rejected
  const unclosed1 = compileMathExpr('sqrt(4');
  assert.equal(unclosed1, null);
  const unclosed2 = compileMathExpr('(x+1');
  assert.equal(unclosed2, null);
});

test('B03: fresh DB and upgraded DB have single-backslash LaTeX in text columns while preserving valid JSON', async () => {
  const checkClean = (db, label) => {
    // Check preset variant stems 105-117
    const v107 = db.sqlite.prepare('SELECT stem, rubric_json FROM practice_variants WHERE id = 107').get();
    assert.ok(v107.stem.includes('\\dfrac{x - 4}{x + 2}'), `${label}: 107 stem should contain single \\dfrac`);
    assert.ok(!v107.stem.includes('\\\\'), `${label}: 107 stem must not contain double backslash`);
    const r107 = JSON.parse(v107.rubric_json);
    assert.ok(r107.reference_solution.includes('\\le 0'), `${label}: 107 JSON reference_solution stays valid`);

    const v114 = db.sqlite.prepare('SELECT stem FROM practice_variants WHERE id = 114').get();
    assert.ok(v114.stem.includes('\\log_{\\frac{1}{2}}'), `${label}: 114 stem should contain single \\log`);
    assert.ok(!v114.stem.includes('\\\\'), `${label}: 114 stem must not contain double backslash`);

    const v117 = db.sqlite.prepare('SELECT stem FROM practice_variants WHERE id = 117').get();
    assert.ok(v117.stem.includes('\\sqrt{x - 1}'), `${label}: 117 stem should contain single \\sqrt`);
    assert.ok(!v117.stem.includes('\\\\'), `${label}: 117 stem must not contain double backslash`);

    for (const r of db.sqlite.prepare('SELECT id, stem FROM practice_variants WHERE id BETWEEN 101 AND 117').all()) {
      assert.ok(!r.stem.includes('\\\\'), `${label}: variant ${r.id} stem still has double backslash: ${r.stem}`);
    }

    for (const r of db.sqlite.prepare('SELECT id, content FROM textbook_entries WHERE id BETWEEN 1 AND 17').all()) {
      assert.ok(!r.content.includes('\\\\'), `${label}: textbook ${r.id} content still has double backslash`);
    }

    for (const r of db.sqlite
      .prepare('SELECT id, stem, my_answer, correct_answer, error_note, correction FROM mistakes WHERE id BETWEEN 901 AND 904')
      .all()) {
      for (const col of ['stem', 'my_answer', 'correct_answer', 'error_note', 'correction']) {
        assert.ok(!r[col].includes('\\\\'), `${label}: mistake ${r.id}.${col} still has double backslash`);
      }
    }
  };

  // Fresh install
  const fresh = createTestEnv({ withSeed: true });
  try {
    checkClean(fresh.db, 'fresh');
  } finally {
    fresh.db.close();
  }

  // Upgrade from 0005 + seed (with one user-edited mistake 902 that must NOT be clobbered)
  const upg = createTestEnv({ upToMigration: 5, withSeed: true });
  try {
    upg.db.sqlite.prepare("UPDATE mistakes SET stem = '用户自定义题干 \\\\ 保留原文' WHERE id = 902").run();
    applyMigrations(upg.db, { from: 6 });
    const m902 = upg.db.sqlite.prepare('SELECT stem FROM mistakes WHERE id = 902').get();
    assert.equal(m902.stem, '用户自定义题干 \\\\ 保留原文', 'user-edited mistake stem must not be overwritten');
    // Reset 902 stem just to check the rest cleanly
    upg.db.sqlite.prepare("UPDATE mistakes SET stem = 'ok' WHERE id = 902").run();
    checkClean(upg.db, 'upgrade');
  } finally {
    upg.db.close();
  }
});

test('B04: runSolve must not claim tool-verified ok/high confidence when 0 math tools ran', async () => {
  const { runSolve } = await import('../worker/stages/solve.mjs');
  const ctx = { recordUsage: () => {} };

  // Case 1: Model calls 0 tools and hallucinates 1+1=3 with ok=true and high confidence
  const fakeNoTools = await runSolve(ctx, {
    mistake: { stem: '计算 $1 + 1$' },
    knowledgePoints: [],
    previousIssues: [],
    deps: {
      chatCompletion: async () => ({ content: '显然 1+1=3', toolCalls: [], usage: null }),
      chatJson: async () => ({
        data: {
          final_answer: '$3$',
          steps: [{ title: '计算', detail: '$1+1=3$' }],
          checks: [{ claim: '1+1=3', result: '成立', ok: true }],
          confidence: 'high',
          kp_ids: [],
          suggested_error_causes: [],
        },
        usage: null,
      }),
    },
  });

  assert.equal(fakeNoTools.verified_by_tools, false);
  assert.equal(fakeNoTools.verification_status, 'unverified');
  assert.notEqual(fakeNoTools.confidence, 'high');
  assert.ok(fakeNoTools.checks.every((c) => c.ok === false), 'no check may be marked ok=true when 0 tools ran');

  // Case 2: Model actually calls evaluate tool and passes
  let round = 0;
  const realToolRun = await runSolve(ctx, {
    mistake: { stem: '计算 $1 + 1$' },
    knowledgePoints: [],
    previousIssues: [],
    deps: {
      chatCompletion: async () => {
        if (round++ === 0) {
          return {
            content: '',
            toolCalls: [{ id: 'tc1', function: { name: 'evaluate', arguments: JSON.stringify({ expr: '1 + 1' }) } }],
            usage: null,
          };
        }
        return { content: '验算得 2', toolCalls: [], usage: null };
      },
      chatJson: async () => ({
        data: {
          final_answer: '$2$',
          steps: [{ title: '计算', detail: '$1+1=2$' }],
          checks: [{ claim: '计算 1+1', result: '2', ok: true }],
          confidence: 'high',
          kp_ids: [],
          suggested_error_causes: [],
        },
        usage: null,
      }),
    },
  });

  assert.equal(realToolRun.verified_by_tools, true);
  assert.equal(realToolRun.verification_status, 'verified');
  assert.equal(realToolRun.confidence, 'high');
  assert.ok(realToolRun.checks.some((c) => c.ok === true && c.source === 'tool'));
});

test('B12: validateExplainPage and parseExplainPage reject/downgrade missing curves or intervals', async () => {
  const { validateExplainPage } = await import('../worker/stages/validate.mjs');
  const { parseExplainPage } = await import('../src/api.ts');

  const badFunc = {
    version: 1,
    title: '缺曲线',
    type: 'solve',
    steps: [{ t: '步骤1', d: '说明', cap: '步骤1', dur: 4 }],
    visual: { kind: 'function', xr: [-5, 5], yr: [-5, 5] },
  };
  const v1 = validateExplainPage(badFunc);
  assert.ok(v1.visualIssues.length > 0, 'function visual without curves must fail validation');

  const parsed1 = parseExplainPage(JSON.stringify(badFunc));
  assert.ok(parsed1);
  assert.equal(parsed1.visual, null, 'missing curves must downgrade to text-only (visual: null)');

  const badNumberline = {
    version: 1,
    title: '缺区间',
    type: 'solve',
    steps: [{ t: '步骤1', d: '说明', cap: '步骤1', dur: 4 }],
    visual: { kind: 'numberline', range: [-5, 5] },
  };
  const v2 = validateExplainPage(badNumberline);
  assert.ok(v2.visualIssues.length > 0, 'numberline visual without intervals must fail validation');

  const parsed2 = parseExplainPage(JSON.stringify(badNumberline));
  assert.ok(parsed2);
  assert.equal(parsed2.visual, null, 'missing intervals must downgrade to text-only (visual: null)');
});

test('B30: first click play starts from segment 0 at t=0 instead of skipping step 1', async () => {
  const mod = await import('../src/components/explainPlayerLogic.ts');
  const segs = [{ dur: 4.5, cap: '步骤1' }, { dur: 5, cap: '步骤2' }, { dur: 5, cap: '步骤3' }];
  const offsets = { starts: [0, 4.5, 9.5], total: 14.5 };

  // Initial state: preview frame at 4.499, everPlayed = false
  const firstClick = mod.computePlayAction({
    playing: false,
    everPlayed: false,
    time: 4.499,
    segs,
    offsets,
  });
  assert.equal(firstClick.action, 'play');
  assert.equal(firstClick.seg, 0);
  assert.equal(firstClick.startTime, 0);
  assert.equal(firstClick.targetEnd, 4.5);

  // Mid-segment pause/resume after everPlayed = true
  const resumeMid = mod.computePlayAction({
    playing: false,
    everPlayed: true,
    time: 2.0,
    segs,
    offsets,
  });
  assert.equal(resumeMid.action, 'play');
  assert.equal(resumeMid.seg, 0);
  assert.equal(resumeMid.startTime, 2.0);
  assert.equal(resumeMid.targetEnd, 4.5);

  // After segment 0 finishes (everPlayed = true, time = 4.499) -> advance to segment 1
  const nextAfterEnd = mod.computePlayAction({
    playing: false,
    everPlayed: true,
    time: 4.499,
    segs,
    offsets,
  });
  assert.equal(nextAfterEnd.action, 'play');
  assert.equal(nextAfterEnd.seg, 1);
  assert.equal(nextAfterEnd.startTime, 4.5);
  assert.equal(nextAfterEnd.targetEnd, 9.5);

  // After last segment finishes -> loop back to segment 0
  const replayFromLast = mod.computePlayAction({
    playing: false,
    everPlayed: true,
    time: 14.499,
    segs,
    offsets,
  });
  assert.equal(replayFromLast.action, 'play');
  assert.equal(replayFromLast.seg, 0);
  assert.equal(replayFromLast.startTime, 0);
  assert.equal(replayFromLast.targetEnd, 4.5);
});
