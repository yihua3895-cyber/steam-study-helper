import { error, json, requireTeacher, type Handler } from '../../../server/lib';

/** 供教师快速从内置沪教版预置变式题库中选题发作业。 */
export const onRequestGet: Handler = async ({ env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可访问题库', 403);

  const { results } = await env.DB.prepare(
    `SELECT v.id, v.kp_id, v.title, v.stem, v.tier, v.rubric_json, v.hints_json,
            k.chapter, k.section_code, k.section_name, k.name AS kp_name
     FROM practice_variants v
     JOIN knowledge_points k ON k.id = v.kp_id
     WHERE v.user_id IS NULL
     ORDER BY k.sort_order, v.id`,
  ).all<{
    id: number;
    kp_id: number;
    title: string;
    stem: string;
    tier: string;
    rubric_json: string;
    hints_json: string;
    chapter: string;
    section_code: string;
    section_name: string;
    kp_name: string;
  }>();

  const items = results.map((r) => {
    let solution = '';
    let hint = '';
    try {
      const rub = JSON.parse(r.rubric_json || '{}') as { reference_solution?: string };
      solution = rub.reference_solution || '';
    } catch {
      solution = '';
    }
    try {
      const hints = JSON.parse(r.hints_json || '[]') as { content?: string }[];
      hint = hints[0]?.content || '';
    } catch {
      hint = '';
    }
    return {
      id: r.id,
      kp_id: r.kp_id,
      title: r.title,
      stem: r.stem,
      difficulty: r.tier === 'deep' ? 'medium' : 'basic',
      solution,
      answer: solution ? solution.split(/[，。；]/).pop()?.trim() || '' : '',
      hint,
      chapter: r.chapter,
      section_code: r.section_code,
      section_name: r.section_name,
      kp_name: r.kp_name,
    };
  });

  return json({ items });
};
