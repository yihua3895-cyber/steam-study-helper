import { error, json, readJson, requireTeacher, str, type Handler } from '../../../../server/lib';
import { parseQuestionsFromText, type SourceFormat } from '../../../../server/teacher';

export const onRequestPost: Handler = async ({ request, env, data }) => {
  const teacher = await requireTeacher(env, data);
  if (!teacher) return error('仅教师账号可解析导入电子作业', 403);

  const body =
    (await readJson<{ text?: string; filename?: string; source_format?: SourceFormat }>(request)) ?? {};
  const text = str(body.text, 30000).trim();
  if (!text) return error('未提取到可解析的文本内容，请检查文件或直接粘贴题目');

  const result = await parseQuestionsFromText(env, {
    text,
    filename: str(body.filename, 160).trim(),
    sourceFormat: body.source_format || 'text',
  });

  return json(result);
};
