import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestEnv, callHandler, makeRequest, applyMigrations } from './helpers/test-env.mjs';

const USER_A = { id: 1, username: 'xiaoming' };

test('Unified capture: expandAndCleanCandidates splits sub-questions, preserves overlapping distinct labels, validates parent containment & single-sub evidence', async () => {
  const { expandAndCleanCandidates, formatSubQuestionLabel } = await import('../worker/stages/segment.mjs');

  assert.equal(formatSubQuestionLabel('20', '(1)'), '20(1)');
  assert.equal(formatSubQuestionLabel('20', '2'), '20(2)');
  assert.equal(formatSubQuestionLabel('第 17 题', '（3）'), '第 17 题（3）');

  const rawQuestions = [
    {
      label: '1',
      box_2d: [20, 30, 220, 960],
      preview_stem: '集合交集选择题',
      suspected_wrong: false,
      wrong_evidence: '',
      continues_next: false,
      sub_questions: [],
    },
    // P1-5: 两个高度重叠的父框分别含 (1)(2) 与 (2)(3)，合并后不能丢失 (3)
    {
      label: '20',
      box_2d: [260, 30, 950, 960],
      preview_stem: '含参二次不等式综合题',
      suspected_wrong: true,
      wrong_evidence: '第(2)问扣分',
      continues_next: false,
      sub_questions: [
        // 故意倒序 + 高 IoU 重叠但不同编号 (1) / (2)，均必须保留
        {
          sub_label: '(2)',
          box_2d: [420, 40, 820, 950],
          preview_stem: '若在 $[0,2]$ 恒成立，求 $a$ 的范围',
          suspected_wrong: true,
          wrong_evidence: '红叉',
          continues_next: false,
        },
        {
          sub_label: '(1)',
          box_2d: [380, 40, 780, 950],
          preview_stem: '若解集为 $(\\frac{1}{2},1)$，求 $a$',
          suspected_wrong: false,
          wrong_evidence: '',
          continues_next: false,
        },
        // P1-6: 落在父框外的错归属小问应被过滤
        {
          sub_label: '(alien)',
          box_2d: [10, 10, 120, 300],
          preview_stem: '相邻题误归属',
          suspected_wrong: true,
          wrong_evidence: '',
          continues_next: false,
        },
      ],
    },
    {
      label: '20',
      box_2d: [270, 35, 945, 955],
      preview_stem: '',
      suspected_wrong: false,
      wrong_evidence: '',
      continues_next: false,
      sub_questions: [
        {
          sub_label: '（2）',
          box_2d: [425, 45, 815, 945],
          preview_stem: '',
          suspected_wrong: false,
          wrong_evidence: '',
          continues_next: false,
        },
        // 轻微越出父框底部 (965 > 950)，应被保留且扩展有效父框至 965
        {
          sub_label: '(3)',
          box_2d: [820, 40, 965, 950],
          preview_stem: '求最值',
          suspected_wrong: false,
          wrong_evidence: '',
          continues_next: false,
        },
      ],
    },
    {
      // P2-2: 单小问退化为普通整题时，必须保留小问的错题标记与证据
      label: '21',
      box_2d: [20, 30, 200, 300],
      preview_stem: '单问计算题',
      suspected_wrong: false,
      wrong_evidence: '',
      continues_next: false,
      sub_questions: [
        {
          sub_label: '(1)',
          box_2d: [40, 40, 180, 280],
          preview_stem: '唯一一问',
          suspected_wrong: true,
          wrong_evidence: '红笔打叉',
          continues_next: true,
        },
      ],
    },
  ];

  const split = expandAndCleanCandidates(rawQuestions, { splitSubquestions: true });
  // 第 1 题 + 第 20 题 (1)(2)(3) + 第 21 题（退化整题） = 5 条
  assert.equal(split.length, 5);
  const sub1 = split.find((c) => c.label === '20(1)');
  const sub2 = split.find((c) => c.label === '20(2)');
  const sub3 = split.find((c) => c.label === '20(3)');
  assert.ok(sub1 && sub2 && sub3, 'must preserve (1), (2) despite high IoU and merge (3) from overlapping parent');
  assert.equal(sub1.parent_box_2d[2], 965, 'parent_box_2d must expand to fully cover sub-question (3)');
  assert.ok(split.indexOf(sub1) < split.indexOf(sub2) && split.indexOf(sub2) < split.indexOf(sub3));

  const q21 = split.find((c) => c.label === '21');
  assert.ok(q21);
  assert.equal(q21.sub_label, '');
  assert.equal(q21.suspected_wrong, true, 'single-sub degradation must preserve suspected_wrong');
  assert.equal(q21.wrong_evidence, '红笔打叉');
  assert.equal(q21.continues_next, true);

  const unsplit = expandAndCleanCandidates(rawQuestions, { splitSubquestions: false });
  assert.equal(unsplit.length, 3);
  assert.equal(unsplit.every((c) => c.sub_label === '' && c.parent_box_2d === null), true);
});

test('Unified capture E2E: upload, retry guards, reset_page idempotency, shared parent validation, targeted import & unimported retry cleanup', async () => {
  const { db, files, env } = createTestEnv();
  try {
    const papersApi = await import('../functions/api/papers/index.ts');
    const paperDetailApi = await import('../functions/api/papers/[id]/index.ts');
    const candidatesApi = await import('../functions/api/agent/jobs/[id]/candidates.ts');
    const candidateImageApi = await import('../functions/api/papers/[id]/candidates/[cid]/image.ts');
    const selectApi = await import('../functions/api/papers/[id]/select.ts');
    const retryApi = await import('../functions/api/papers/[id]/retry.ts');
    const nextApi = await import('../functions/api/agent/next.ts');
    const finishApi = await import('../functions/api/agent/jobs/[id].ts');

    // 1. 统一上传
    const form = new FormData();
    form.append('title', '高一上月考');
    form.append('split_subquestions', '1');
    form.append('error_causes', JSON.stringify(['审题错误', '不存在的错因']));
    form.append('error_note', '漏掉 a = 0');
    form.append('files', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'p1.jpg', { type: 'image/jpeg' }));

    const upRes = await callHandler(papersApi.onRequestPost, {
      env,
      user: USER_A,
      request: new Request('http://127.0.0.1:8788/api/papers', { method: 'POST', body: form }),
    });
    assert.equal(upRes.status, 201);
    const paperId = upRes.json.paper.id;
    assert.equal(upRes.json.paper.split_subquestions, true);
    assert.deepEqual(upRes.json.paper.default_error_causes, ['审题错误']);
    assert.equal(upRes.json.paper.default_error_note, '漏掉 a = 0');

    // 2. Worker 领取 segment 任务
    const nextRes = await callHandler(nextApi.onRequestGet, {
      env,
      request: makeRequest('/api/agent/next'),
    });
    const job = nextRes.json.job;
    assert.equal(job.kind, 'segment');
    const pageId = job.pages[0].id;

    // P1-1: processing 中调用 retry 必须返回 409，不能删旧候选题或复用旧任务
    const busyRetry = await callHandler(retryApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/retry`, { method: 'POST', body: { split_subquestions: false } }),
    });
    assert.equal(busyRetry.status, 409);

    // P2-3: 伪造跨用户或不存在的 parent_crop_r2_key 必须返回 400
    const badForm = new FormData();
    badForm.append('file', new File([new Uint8Array([1, 2])], 'x.jpg', { type: 'image/jpeg' }));
    badForm.append(
      'meta',
      JSON.stringify({
        page_id: pageId,
        label: '20(1)',
        parent_crop_r2_key: 'u999/papers/999/parent_00000000-0000-0000-0000-000000000000.jpg',
        bbox: [0, 0, 100, 100],
      }),
    );
    const badRes = await callHandler(candidatesApi.onRequestPost, {
      env,
      params: { id: String(job.id) },
      request: new Request(`http://127.0.0.1:8788/api/agent/jobs/${job.id}/candidates`, {
        method: 'POST',
        headers: { 'x-claim-token': job.claim_token },
        body: badForm,
      }),
    });
    assert.equal(badRes.status, 400);

    // P1-3: 先上传一条半成品候选题，再模拟 worker 整页重试（reset_page: true），验证不产生重复候选题
    const partialForm = new FormData();
    partialForm.append('file', new File([new Uint8Array([9, 9])], 'stale.jpg', { type: 'image/jpeg' }));
    partialForm.append('meta', JSON.stringify({ page_id: pageId, label: 'stale', bbox: [0, 0, 50, 50] }));
    const staleRes = await callHandler(candidatesApi.onRequestPost, {
      env,
      params: { id: String(job.id) },
      request: new Request(`http://127.0.0.1:8788/api/agent/jobs/${job.id}/candidates`, {
        method: 'POST',
        headers: { 'x-claim-token': job.claim_token },
        body: partialForm,
      }),
    });
    assert.equal(staleRes.status, 201);

    // 3. 正式上传小问 (1)（reset_page: true 清掉半成品 + 上传 parent_file）
    const sub1Bytes = new Uint8Array([1, 2, 3, 4]);
    const parentBytes = new Uint8Array([9, 8, 7, 6, 5]);
    const c1Form = new FormData();
    c1Form.append('file', new File([sub1Bytes], 'sub1.jpg', { type: 'image/jpeg' }));
    c1Form.append('parent_file', new File([parentBytes], 'parent.jpg', { type: 'image/jpeg' }));
    c1Form.append(
      'meta',
      JSON.stringify({
        page_id: pageId,
        reset_page: true,
        label: '20(1)',
        parent_label: '20',
        sub_label: '(1)',
        preview_stem: '求实数 $a$ 的值',
        bbox: [380, 40, 600, 950],
        suspected_wrong: false,
        wrong_evidence: '',
        continues_next: false,
      }),
    );

    const c1Res = await callHandler(candidatesApi.onRequestPost, {
      env,
      params: { id: String(job.id) },
      request: new Request(`http://127.0.0.1:8788/api/agent/jobs/${job.id}/candidates`, {
        method: 'POST',
        headers: { 'x-claim-token': job.claim_token },
        body: c1Form,
      }),
    });
    assert.equal(c1Res.status, 201);
    const sharedParentKey = c1Res.json.candidate.parent_crop_r2_key;
    assert.ok(sharedParentKey && sharedParentKey.includes(`/papers/${paperId}/parent_`));

    // 4. 上传小问 (2)（复用 sharedParentKey）
    const sub2Bytes = new Uint8Array([4, 5, 6, 7]);
    const c2Form = new FormData();
    c2Form.append('file', new File([sub2Bytes], 'sub2.jpg', { type: 'image/jpeg' }));
    c2Form.append(
      'meta',
      JSON.stringify({
        page_id: pageId,
        label: '20(2)',
        parent_label: '20',
        sub_label: '(2)',
        preview_stem: '求恒成立时 $a$ 的范围',
        parent_crop_r2_key: sharedParentKey,
        bbox: [620, 40, 920, 950],
        suspected_wrong: true,
        wrong_evidence: '红叉',
        continues_next: false,
      }),
    );
    const c2Res = await callHandler(candidatesApi.onRequestPost, {
      env,
      params: { id: String(job.id) },
      request: new Request(`http://127.0.0.1:8788/api/agent/jobs/${job.id}/candidates`, {
        method: 'POST',
        headers: { 'x-claim-token': job.claim_token },
        body: c2Form,
      }),
    });
    assert.equal(c2Res.status, 201);
    const cid2 = c2Res.json.candidate.id;

    // 5. 正常完成 segment 任务
    const finRes = await callHandler(finishApi.onRequestPut, {
      env,
      params: { id: String(job.id) },
      request: makeRequest(`/api/agent/jobs/${job.id}`, {
        method: 'PUT',
        headers: { 'x-claim-token': job.claim_token },
        body: { status: 'done', result: JSON.stringify({ candidate_count: 2 }) },
      }),
    });
    assert.equal(finRes.status, 200);

    // 6. 验证详情接口仅含 2 条（半成品已清理），并校验 sub vs parent 图片读取
    const detailRes = await callHandler(paperDetailApi.onRequestGet, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}`),
    });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.json.candidates.length, 2);
    assert.equal(detailRes.json.candidates[1].has_parent_image, true);

    const subImgResp = await candidateImageApi.onRequestGet({
      env,
      data: { user: USER_A },
      params: { id: String(paperId), cid: String(cid2) },
      request: makeRequest(`/api/papers/${paperId}/candidates/${cid2}/image`),
    });
    assert.deepEqual(new Uint8Array(await subImgResp.arrayBuffer()), sub2Bytes);

    const parentImgResp = await candidateImageApi.onRequestGet({
      env,
      data: { user: USER_A },
      params: { id: String(paperId), cid: String(cid2) },
      request: makeRequest(`/api/papers/${paperId}/candidates/${cid2}/image?variant=parent`),
    });
    assert.deepEqual(new Uint8Array(await parentImgResp.arrayBuffer()), parentBytes);

    // 7. 仅勾选小问 (2) 导入错题本
    const selRes = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: [cid2] },
      }),
    });
    assert.equal(selRes.status, 201);
    assert.equal(selRes.json.mistake_ids.length, 1);

    const mistakeId = selRes.json.mistake_ids[0];
    const mRow = db.sqlite
      .prepare('SELECT source, error_causes, error_note, ai_meta FROM mistakes WHERE id = ?')
      .get(mistakeId);
    assert.equal(mRow.source, '高一上月考 · 20(2)');
    assert.deepEqual(JSON.parse(mRow.error_causes), ['审题错误']);
    assert.equal(mRow.error_note, '漏掉 a = 0');
    const aiMeta = JSON.parse(mRow.ai_meta);
    assert.deepEqual(aiMeta.transcribe_target, {
      is_subquestion: true,
      parent_label: '20',
      sub_label: '(2)',
      preview_stem: '求恒成立时 $a$ 的范围',
      image_scope: 'full_parent',
    });

    const imgRow = db.sqlite.prepare('SELECT r2_key FROM mistake_images WHERE mistake_id = ?').get(mistakeId);
    const savedObj = await files.get(imgRow.r2_key);
    assert.deepEqual(new Uint8Array(await savedObj.arrayBuffer()), parentBytes);

    // P1-2: 已有候选题导入错题本后调用 retry 必须返回 409，且不删除已导入错题的图片
    const importedRetry = await callHandler(retryApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/retry`, { method: 'POST', body: { split_subquestions: false } }),
    });
    assert.equal(importedRetry.status, 409);
    assert.ok(await files.get(imgRow.r2_key), 'imported mistake image must remain intact');

    // 8. 另建一个未导入批次，验证 retry 切换 split_subquestions=false 并清理共享父图与局部图
    const p2Ins = db.sqlite
      .prepare("INSERT INTO paper_imports (user_id, title, status, page_count, split_subquestions) VALUES (?, '可重切卷', 'awaiting_selection', 1, 1)")
      .run(USER_A.id);
    const paper2Id = Number(p2Ins.lastInsertRowid);
    const pg2Id = Number(
      db.sqlite
        .prepare("INSERT INTO paper_pages (paper_id, user_id, page_no, r2_key, content_type) VALUES (?, ?, 1, ?, 'image/jpeg')")
        .run(paper2Id, USER_A.id, `u1/papers/${paper2Id}/p1.jpg`).lastInsertRowid,
    );
    const p2ParentKey = `u1/papers/${paper2Id}/parent_11111111-1111-1111-1111-111111111111.jpg`;
    const p2CropKey = `u1/papers/${paper2Id}/crop_22222222-2222-2222-2222-222222222222.jpg`;
    await files.put(p2ParentKey, parentBytes, { httpMetadata: { contentType: 'image/jpeg' } });
    await files.put(p2CropKey, sub1Bytes, { httpMetadata: { contentType: 'image/jpeg' } });
    db.sqlite
      .prepare(
        `INSERT INTO paper_candidates (paper_id, page_id, user_id, label, parent_label, sub_label, bbox, crop_r2_key, parent_crop_r2_key)
         VALUES (?, ?, ?, '20(1)', '20', '(1)', '[0,0,100,100]', ?, ?)`,
      )
      .run(paper2Id, pg2Id, USER_A.id, p2CropKey, p2ParentKey);

    const retryOk = await callHandler(retryApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paper2Id) },
      request: makeRequest(`/api/papers/${paper2Id}/retry`, { method: 'POST', body: { split_subquestions: false } }),
    });
    assert.equal(retryOk.status, 200);
    assert.equal(retryOk.json.paper.split_subquestions, false);
    assert.equal(await files.get(p2ParentKey), null, 'shared parent crop must be deleted on retry');
    assert.equal(await files.get(p2CropKey), null, 'sub crop must be deleted on retry');
  } finally {
    db.close();
  }
});

test('Unified capture safety: atomic rollback on ai_jobs failure (P0-1), strict parent image requirement (P1-7), and missing candidate ID reporting (P1-8)', async () => {
  const { db, files, env } = createTestEnv();
  try {
    const selectApi = await import('../functions/api/papers/[id]/select.ts');

    const paperId = Number(
      db.sqlite
        .prepare("INSERT INTO paper_imports (user_id, title, status, page_count) VALUES (?, '安全测试卷', 'awaiting_selection', 1)")
        .run(USER_A.id).lastInsertRowid,
    );
    const pageId = Number(
      db.sqlite
        .prepare("INSERT INTO paper_pages (paper_id, user_id, page_no, r2_key, content_type) VALUES (?, ?, 1, ?, 'image/jpeg')")
        .run(paperId, USER_A.id, `u1/papers/${paperId}/p1.jpg`).lastInsertRowid,
    );

    // 候选题 A：大题小问且父图存在
    const parentKeyA = `u1/papers/${paperId}/parent_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg`;
    const cropKeyA = `u1/papers/${paperId}/crop_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg`;
    await files.put(parentKeyA, new Uint8Array([7, 7, 7]), { httpMetadata: { contentType: 'image/jpeg' } });
    await files.put(cropKeyA, new Uint8Array([1, 1, 1]), { httpMetadata: { contentType: 'image/jpeg' } });
    const cidA = Number(
      db.sqlite
        .prepare(
          `INSERT INTO paper_candidates (paper_id, page_id, user_id, label, parent_label, sub_label, bbox, crop_r2_key, parent_crop_r2_key)
           VALUES (?, ?, ?, '20(1)', '20', '(1)', '[0,0,100,100]', ?, ?)`,
        )
        .run(paperId, pageId, USER_A.id, cropKeyA, parentKeyA).lastInsertRowid,
    );

    // 候选题 B：大题小问但父图缺失（仅局部图存在）
    const missingParentKeyB = `u1/papers/${paperId}/parent_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg`;
    const cropKeyB = `u1/papers/${paperId}/crop_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg`;
    await files.put(cropKeyB, new Uint8Array([2, 2, 2]), { httpMetadata: { contentType: 'image/jpeg' } });
    const cidB = Number(
      db.sqlite
        .prepare(
          `INSERT INTO paper_candidates (paper_id, page_id, user_id, label, parent_label, sub_label, bbox, crop_r2_key, parent_crop_r2_key)
           VALUES (?, ?, ?, '20(2)', '20', '(2)', '[0,0,100,100]', ?, ?)`,
        )
        .run(paperId, pageId, USER_A.id, cropKeyB, missingParentKeyB).lastInsertRowid,
    );

    // P1-7: 缺少父图的小问必须返回 422 失败，而不是静默用局部图创建错题
    const missingParentRes = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: [cidB] },
      }),
    });
    assert.equal(missingParentRes.status, 422);
    assert.equal(missingParentRes.json.failed_count, 1);
    assert.match(missingParentRes.json.results[0].error, /大题完整图片缺失/);

    // P1-7 (NULL key): 大题小问 parent_crop_r2_key 为 NULL 时同样必须返回 422，绝不静默回退局部图
    const cropKeyC = `u1/papers/${paperId}/crop_cccccccc-cccc-cccc-cccc-cccccccccccc.jpg`;
    await files.put(cropKeyC, new Uint8Array([3, 3, 3]), { httpMetadata: { contentType: 'image/jpeg' } });
    const cidC = Number(
      db.sqlite
        .prepare(
          `INSERT INTO paper_candidates (paper_id, page_id, user_id, label, parent_label, sub_label, bbox, crop_r2_key, parent_crop_r2_key)
           VALUES (?, ?, ?, '20(3)', '20', '(3)', '[0,0,100,100]', ?, NULL)`,
        )
        .run(paperId, pageId, USER_A.id, cropKeyC).lastInsertRowid,
    );
    const nullParentRes = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: [cidC] },
      }),
    });
    assert.equal(nullParentRes.status, 422);
    assert.equal(nullParentRes.json.failed_count, 1);

    // P1-1: retry 时若 ai_jobs 插入失败，整个重切事务回滚：不删旧候选题、不删 R2、状态不卡在 uploaded
    const retryApi = await import('../functions/api/papers/[id]/retry.ts');
    db.sqlite.exec(`
      CREATE TRIGGER fail_retry_job_insert
      BEFORE INSERT ON ai_jobs
      BEGIN
        SELECT RAISE(ABORT, 'injected retry job failure');
      END;
    `);
    const failedRetryRes = await callHandler(retryApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/retry`, {
        method: 'POST',
        body: { split_subquestions: false },
      }),
    });
    db.sqlite.exec('DROP TRIGGER fail_retry_job_insert;');
    assert.equal(failedRetryRes.status, 500);
    assert.equal(
      db.sqlite.prepare('SELECT status FROM paper_imports WHERE id = ?').get(paperId).status,
      'awaiting_selection',
      'paper status must roll back instead of getting stuck in uploaded',
    );
    assert.ok(await files.get(parentKeyA), 'parent R2 object must remain when retry rolls back');

    // P1-3: reset_page 清理时不能误删仍被已导入候选题引用的共享父图，且拒绝 reset_page + parent_crop_r2_key 复用
    const candidatesApi = await import('../functions/api/agent/jobs/[id]/candidates.ts');
    const segJobId = Number(
      db.sqlite
        .prepare("INSERT INTO ai_jobs (user_id, paper_id, kind, status, claim_token) VALUES (?, ?, 'segment', 'processing', 'tok-reset')")
        .run(USER_A.id, paperId).lastInsertRowid,
    );
    // 模拟 cidA 已绑定错题，新增同页未导入兄弟候选题 cidSibling 共享 parentKeyA
    const fakeMistakeId = Number(
      db.sqlite.prepare("INSERT INTO mistakes (user_id, source, stem) VALUES (?, 't', 's')").run(USER_A.id).lastInsertRowid,
    );
    db.sqlite.prepare('UPDATE paper_candidates SET mistake_id = ? WHERE id = ?').run(fakeMistakeId, cidA);
    const sibCropKey = `u1/papers/${paperId}/crop_dddddddd-dddd-dddd-dddd-dddddddddddd.jpg`;
    await files.put(sibCropKey, new Uint8Array([4, 4, 4]), { httpMetadata: { contentType: 'image/jpeg' } });
    db.sqlite
      .prepare(
        `INSERT INTO paper_candidates (paper_id, page_id, user_id, label, parent_label, sub_label, bbox, crop_r2_key, parent_crop_r2_key)
         VALUES (?, ?, ?, '20(4)', '20', '(4)', '[0,0,100,100]', ?, ?)`,
      )
      .run(paperId, pageId, USER_A.id, sibCropKey, parentKeyA);

    // 禁止 reset_page 与 parent_crop_r2_key 同时传
    const badResetForm = new FormData();
    badResetForm.append('file', new File([new Uint8Array([5, 5])], 'r.jpg', { type: 'image/jpeg' }));
    badResetForm.append('meta', JSON.stringify({ page_id: pageId, reset_page: true, parent_crop_r2_key: parentKeyA, label: 'x', bbox: [0, 0, 50, 50] }));
    const badResetRes = await callHandler(candidatesApi.onRequestPost, {
      env,
      params: { id: String(segJobId) },
      request: new Request(`http://127.0.0.1:8788/api/agent/jobs/${segJobId}/candidates`, {
        method: 'POST',
        headers: { 'x-claim-token': 'tok-reset' },
        body: badResetForm,
      }),
    });
    assert.equal(badResetRes.status, 400);

    // 正常 reset_page：清掉未导入 sibCropKey，但绝不能误删 cidA 仍引用的 parentKeyA
    const okResetForm = new FormData();
    okResetForm.append('file', new File([new Uint8Array([6, 6])], 'r2.jpg', { type: 'image/jpeg' }));
    okResetForm.append('meta', JSON.stringify({ page_id: pageId, reset_page: true, label: 'new1', bbox: [0, 0, 50, 50] }));
    const okResetRes = await callHandler(candidatesApi.onRequestPost, {
      env,
      params: { id: String(segJobId) },
      request: new Request(`http://127.0.0.1:8788/api/agent/jobs/${segJobId}/candidates`, {
        method: 'POST',
        headers: { 'x-claim-token': 'tok-reset' },
        body: okResetForm,
      }),
    });
    assert.equal(okResetRes.status, 201);
    assert.equal(await files.get(sibCropKey), null, 'unimported sibling crop should be cleaned up');
    assert.ok(await files.get(parentKeyA), 'shared parent still referenced by imported candidate must NOT be deleted');

    // 恢复 cidA 未绑定状态供下方 P0-1 & P1-8 测试使用
    db.sqlite.prepare('UPDATE paper_candidates SET mistake_id = NULL WHERE id = ?').run(cidA);
    db.sqlite.prepare('DELETE FROM mistakes WHERE id = ?').run(fakeMistakeId);
    db.sqlite.prepare('DELETE FROM ai_jobs WHERE id = ?').run(segJobId);

    // P0-1: 注入 ai_jobs 插入异常，验证整笔事务回滚（不留损坏错题、不返 201、不留孤儿 R2 图片）
    db.sqlite.exec(`
      CREATE TRIGGER fail_ai_jobs_insert
      BEFORE INSERT ON ai_jobs
      BEGIN
        SELECT RAISE(ABORT, 'injected ai_jobs failure');
      END;
    `);
    const beforeR2Count = files.store.size;
    const failJobRes = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: [cidA] },
      }),
    });
    db.sqlite.exec('DROP TRIGGER fail_ai_jobs_insert;');

    assert.equal(failJobRes.status, 422, 'must not return false 201 when ai_jobs insert fails');
    assert.equal(failJobRes.json.imported_count, 0);
    assert.equal(failJobRes.json.reused_count, 0);
    assert.equal(failJobRes.json.failed_count, 1);
    assert.equal(
      db.sqlite.prepare('SELECT count(*) AS c FROM mistakes WHERE paper_candidate_id = ?').get(cidA).c,
      0,
      'transaction must roll back mistake row',
    );
    assert.equal(files.store.size, beforeR2Count, 'rolled-back R2 copy must be cleaned up');

    // P1-8: 勾选 1 个有效候选题 + 1 个不存在的候选 ID，必须报告 partial=true 且不把批次置为 done
    const partialRes = await callHandler(selectApi.onRequestPost, {
      env,
      user: USER_A,
      params: { id: String(paperId) },
      request: makeRequest(`/api/papers/${paperId}/select`, {
        method: 'POST',
        body: { candidate_ids: [cidA, 999999] },
      }),
    });
    assert.equal(partialRes.status, 200);
    assert.equal(partialRes.json.partial, true);
    assert.equal(partialRes.json.imported_count, 1);
    assert.equal(partialRes.json.failed_count, 1);
    assert.equal(
      db.sqlite.prepare('SELECT status FROM paper_imports WHERE id = ?').get(paperId).status,
      'awaiting_selection',
      'paper must remain awaiting_selection when any requested candidate ID failed',
    );
  } finally {
    db.close();
  }
});

test('Migration 0010 upgrade: preserves existing papers/candidates and passes foreign_key_check', async () => {
  const { db } = createTestEnv({ upToMigration: 9, withSeed: true });
  try {
    const pIns = db.sqlite
      .prepare("INSERT INTO paper_imports (user_id, title, status, page_count) VALUES (1, '旧试卷', 'awaiting_selection', 1)")
      .run();
    const paperId = Number(pIns.lastInsertRowid);
    const pgIns = db.sqlite
      .prepare("INSERT INTO paper_pages (paper_id, user_id, page_no, r2_key, content_type) VALUES (?, 1, 1, 'u1/legacy/p1.jpg', 'image/jpeg')")
      .run(paperId);
    db.sqlite
      .prepare("INSERT INTO paper_candidates (paper_id, page_id, user_id, label, bbox, crop_r2_key) VALUES (?, ?, 1, '第1题', '[0,0,100,100]', 'u1/legacy/c1.jpg')")
      .run(paperId, Number(pgIns.lastInsertRowid));

    applyMigrations(db, { from: 10, to: 10 });

    const fk = db.sqlite.prepare('PRAGMA foreign_key_check').all();
    assert.deepEqual(fk, []);

    const paper = db.sqlite
      .prepare('SELECT title, split_subquestions, default_error_causes, default_error_note FROM paper_imports WHERE id = ?')
      .get(paperId);
    assert.equal(paper.title, '旧试卷');
    assert.equal(paper.split_subquestions, 1);
    assert.equal(paper.default_error_causes, '[]');
    assert.equal(paper.default_error_note, '');

    const cand = db.sqlite
      .prepare('SELECT label, parent_label, sub_label, preview_stem, parent_crop_r2_key FROM paper_candidates WHERE paper_id = ?')
      .get(paperId);
    assert.equal(cand.label, '第1题');
    assert.equal(cand.parent_label, '');
    assert.equal(cand.sub_label, '');
    assert.equal(cand.preview_stem, '');
    assert.equal(cand.parent_crop_r2_key, null);
  } finally {
    db.close();
  }
});
