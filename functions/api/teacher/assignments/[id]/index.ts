import { error, json, readJson, requireTeacher, str, type Handler } from '../../../../../server/lib';
import { buildAssignmentStats } from '../../../../../server/teacher';

const idOf = (p: string | string[] | undefined) => Number(Array.isArray(p) ? p[0] : p);

export const onRequestGet: Handler = async ({ env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可查看作业学情统计', 403);

  const id = idOf(params.id);
  if (!Number.isInteger(id) || id <= 0) return error('无效的作业 ID');

  const stats = await buildAssignmentStats(env, teacher.id, id);
  if (!stats) return error('未找到该作业', 404);
  return json(stats);
};

export const onRequestPatch: Handler = async ({ request, env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可修改作业', 403);

  const id = idOf(params.id);
  const existing = await env.DB.prepare('SELECT id FROM assignments WHERE id = ? AND teacher_id = ?')
    .bind(id, teacher.id)
    .first<{ id: number }>();
  if (!existing) return error('未找到该作业', 404);

  const body =
    (await readJson<{
      title?: string;
      description?: string;
      ai_mode?: string;
      allow_full_solution?: boolean;
      status?: string;
    }>(request)) ?? {};

  const sets: string[] = [];
  const args: (string | number)[] = [];
  if (typeof body.title === 'string' && body.title.trim()) {
    sets.push('title = ?');
    args.push(str(body.title, 120).trim());
  }
  if (typeof body.description === 'string') {
    sets.push('description = ?');
    args.push(str(body.description, 1000).trim());
  }
  if (body.ai_mode === 'guided' || body.ai_mode === 'open') {
    sets.push('ai_mode = ?');
    args.push(body.ai_mode);
  }
  if (typeof body.allow_full_solution === 'boolean') {
    sets.push('allow_full_solution = ?');
    args.push(body.allow_full_solution ? 1 : 0);
  }
  if (body.status === 'draft' || body.status === 'published' || body.status === 'closed') {
    sets.push('status = ?');
    args.push(body.status);
  }

  if (sets.length > 0) {
    sets.push("updated_at = datetime('now')");
    await env.DB.prepare(`UPDATE assignments SET ${sets.join(', ')} WHERE id = ? AND teacher_id = ?`)
      .bind(...args, id, teacher.id)
      .run();
  }

  const stats = await buildAssignmentStats(env, teacher.id, id);
  return json(stats);
};

export const onRequestDelete: Handler = async ({ env, data, params }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可删除作业', 403);

  const id = idOf(params.id);
  const res = await env.DB.prepare('DELETE FROM assignments WHERE id = ? AND teacher_id = ?')
    .bind(id, teacher.id)
    .run();
  if (!res.meta.changes) return error('未找到该作业', 404);
  return json({ deleted: true });
};
