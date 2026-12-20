import { json, type Handler } from '../../../server/lib';
import { agentJobView, claimNextJob, finishJob } from '../../../server/jobs';
import { findOwnMistake, listKnowledgePoints } from '../../../server/mistakes';
import { buildLearnerContext, parseVariantRubric, parseVariantSteps, type PracticeVariantRow } from '../../../server/archive';
import { getProfileSynthesis, listMemoryFacts } from '../../../server/memory';
import type { PaperImportRow } from '../../../server/papers';

export const onRequestGet: Handler = async ({ env }) => {
  const job = await claimNextJob(env);
  if (!job) return json({ job: null });

  if (job.kind === 'segment') {
    if (!job.paper_id) {
      await finishJob(env, job.id, 'failed', '', '切题任务缺少关联的试卷批次', job.claim_token);
      return json({ job: null });
    }
    const paper = await env.DB.prepare('SELECT * FROM paper_imports WHERE id = ? AND user_id = ?')
      .bind(job.paper_id, job.user_id)
      .first<PaperImportRow>();
    if (!paper) {
      await finishJob(env, job.id, 'failed', '', '试卷批次不存在或已被删除', job.claim_token);
      return json({ job: null });
    }
    const { results: pages } = await env.DB.prepare(
      'SELECT id, page_no, content_type FROM paper_pages WHERE paper_id = ? AND user_id = ? ORDER BY page_no, id',
    )
      .bind(job.paper_id, job.user_id)
      .all<{ id: number; page_no: number; content_type: string }>();

    await env.DB.prepare(
      `UPDATE paper_imports SET status = 'segmenting', updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    )
      .bind(job.paper_id, job.user_id)
      .run();

    return json({ job: { ...agentJobView(job), paper, pages } });
  }

  if (job.kind === 'consolidate_memory') {
    const [existingFacts, synthesis, mistakesRes, attemptsRes, kps] = await Promise.all([
      listMemoryFacts(env, job.user_id, { includeAll: true }),
      getProfileSynthesis(env, job.user_id),
      env.DB.prepare(
        `SELECT m.id, m.source, m.stem, m.my_answer, m.error_causes, m.error_note, m.status, m.created_at,
                GROUP_CONCAT(mk.kp_id) AS kp_ids
         FROM mistakes m
         LEFT JOIN mistake_kps mk ON mk.mistake_id = m.id
         WHERE m.user_id = ?
         GROUP BY m.id ORDER BY m.created_at DESC LIMIT 20`,
      )
        .bind(job.user_id)
        .all<{
          id: number;
          source: string;
          stem: string;
          my_answer: string;
          error_causes: string;
          error_note: string;
          status: string;
          created_at: string;
          kp_ids: string | null;
        }>(),
      env.DB.prepare(
        `SELECT a.id, a.variant_id, a.kp_id, a.key_steps_correct, a.final_correct, a.used_hints,
                a.is_independent_success, a.created_at, v.title AS variant_title, k.name AS kp_name
         FROM practice_attempts a
         JOIN practice_variants v ON v.id = a.variant_id
         JOIN knowledge_points k ON k.id = a.kp_id
         WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 20`,
      )
        .bind(job.user_id)
        .all<{
          id: number;
          variant_id: number;
          kp_id: number;
          key_steps_correct: number;
          final_correct: number;
          used_hints: number;
          is_independent_success: number;
          created_at: string;
          variant_title: string;
          kp_name: string;
        }>(),
      listKnowledgePoints(env),
    ]);

    // B21: 领取整理任务时记录本次处理的 pending_l1_count 快照，完成时仅扣减该快照值
    await env.DB.prepare(
      `UPDATE ai_jobs SET request_meta = ?
       WHERE id = ? AND status = 'processing' AND (claim_token = '' OR claim_token = ?)`,
    )
      .bind(JSON.stringify({ snapshot_pending_l1: synthesis.pending_l1_count }), job.id, job.claim_token)
      .run();

    return json({
      job: {
        ...agentJobView(job),
        existing_facts: existingFacts,
        current_synthesis: synthesis,
        recent_mistakes: mistakesRes.results,
        recent_attempts: attemptsRes.results,
        knowledge_points: kps,
      },
    });
  }

  if (job.kind === 'generate_variant') {
    const kpId = job.kp_id;
    const mistake = job.mistake_id ? await findOwnMistake(env, job.user_id, job.mistake_id) : null;
    const kp = kpId
      ? await env.DB.prepare('SELECT id, chapter, name FROM knowledge_points WHERE id = ?')
          .bind(kpId)
          .first<{ id: number; chapter: string; name: string }>()
      : mistake?.knowledge_points?.[0] ?? null;

    if (!kp) {
      await finishJob(env, job.id, 'failed', '', '变式生成任务缺少关联的知识点', job.claim_token);
      return json({ job: null });
    }
    const learner_context = await buildLearnerContext(env, job.user_id, [kp.id]);
    let requestMeta: Record<string, unknown> = {};
    try {
      const parsedMeta = JSON.parse(job.request_meta || '{}');
      if (parsedMeta && typeof parsedMeta === 'object' && !Array.isArray(parsedMeta) && Object.keys(parsedMeta).length > 0) {
        requestMeta = parsedMeta as Record<string, unknown>;
      } else {
        const legacy = JSON.parse(job.stage_log || '{}');
        if (legacy && typeof legacy === 'object' && !Array.isArray(legacy)) {
          requestMeta = legacy as Record<string, unknown>;
        }
      }
    } catch {
      requestMeta = {};
    }
    return json({
      job: {
        ...agentJobView(job),
        knowledge_point: kp,
        mistake,
        learner_context,
        variant_request: requestMeta,
      },
    });
  }

  if (job.kind === 'explain_variant') {
    if (!job.variant_id) {
      await finishJob(env, job.id, 'failed', '', '变式视频讲解任务缺少关联的变式题', job.claim_token);
      return json({ job: null });
    }
    const variant = await env.DB.prepare(
      'SELECT * FROM practice_variants WHERE id = ? AND (user_id IS NULL OR user_id = ?)',
    )
      .bind(job.variant_id, job.user_id)
      .first<PracticeVariantRow>();
    if (!variant) {
      await finishJob(env, job.id, 'failed', '', '变式题不存在或无权访问', job.claim_token);
      return json({ job: null });
    }
    const kp = await env.DB.prepare('SELECT id, chapter, name FROM knowledge_points WHERE id = ?')
      .bind(variant.kp_id)
      .first<{ id: number; chapter: string; name: string }>();
    const learner_context = await buildLearnerContext(env, job.user_id, [variant.kp_id]);
    return json({
      job: {
        ...agentJobView(job),
        variant: {
          id: variant.id,
          kp_id: variant.kp_id,
          tier: variant.tier,
          title: variant.title,
          stem: variant.stem,
          steps: parseVariantSteps(variant.steps_json),
          rubric: parseVariantRubric(variant.rubric_json, variant.steps_json),
        },
        knowledge_point: kp,
        learner_context,
      },
    });
  }

  if (!job.mistake_id) {
    await finishJob(env, job.id, 'failed', '', '任务缺少关联的错题', job.claim_token);
    return json({ job: null });
  }

  const mistake = await findOwnMistake(env, job.user_id, job.mistake_id);
  if (!mistake) {
    await finishJob(env, job.id, 'failed', '', '错题不存在或已被删除', job.claim_token);
    return json({ job: null });
  }
  const knowledge_points = await listKnowledgePoints(env);
  const learner_context =
    job.kind === 'solve' || job.kind === 'explain'
      ? await buildLearnerContext(
          env,
          job.user_id,
          mistake.knowledge_points.map((k) => k.id),
        )
      : undefined;
  return json({ job: { ...agentJobView(job), mistake, knowledge_points, learner_context } });
};
