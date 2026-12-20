import { error, json, readJson, requireUser, type Handler } from '../../../server/lib';
import { createJob, isJobStaleForMistake, jobView, latestJob, parseJobKind } from '../../../server/jobs';
import { findOwnMistake } from '../../../server/mistakes';

const JOB_NAME = { solve: '解题与讲解', transcribe: '识别' } as const;

export const onRequestGet: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const params = new URL(request.url).searchParams;
  const mistakeId = Number(params.get('mistake_id'));
  if (!Number.isInteger(mistakeId) || mistakeId <= 0) return error('mistake_id 不正确');
  const kind = parseJobKind(params.get('kind'));
  if (!kind) return error('任务类型不正确');
  const job = await latestJob(env, user.id, mistakeId, kind);
  if (!job) return json({ job: null });
  if (kind === 'solve') {
    const m = await env.DB.prepare('SELECT stem_version FROM mistakes WHERE id = ? AND user_id = ?')
      .bind(mistakeId, user.id)
      .first<{ stem_version: number }>();
    const stale = m ? isJobStaleForMistake(job, m.stem_version) : false;
    return json({ job: jobView(job, { is_stale: stale }) });
  }
  return json({ job: jobView(job) });
};

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const body = await readJson<{ mistake_id?: unknown; kind?: unknown }>(request);
  const mistakeId = Number(body?.mistake_id);
  if (!Number.isInteger(mistakeId) || mistakeId <= 0) return error('mistake_id 不正确');
  const kind = parseJobKind(body?.kind);
  if (!kind) return error('任务类型不正确');
  const mistake = await findOwnMistake(env, user.id, mistakeId);
  if (!mistake) return error('没有找到这道错题', 404);
  if (kind === 'transcribe' && mistake.image_ids.length === 0) return error('请先上传并保存题目照片');
  if (kind === 'solve' && !mistake.stem.trim()) return error('这道题还没有题干，请先识别或填写题干');

  const created = await createJob(env, user.id, mistakeId, kind, kind === 'solve' ? mistake.stem_version : undefined);
  if (!created) return error(`创建${JOB_NAME[kind]}任务失败`, 500);

  const nextState = kind === 'transcribe' ? 'transcribing' : 'solving';
  await env.DB.prepare(
    `UPDATE mistakes SET pipeline_state = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
  )
    .bind(nextState, mistakeId, user.id)
    .run();

  return json({ job: jobView(created.job), created: created.created }, created.created ? 201 : 200);
};
