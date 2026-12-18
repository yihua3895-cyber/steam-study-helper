import { chatJson } from '../llm/gemini.mjs';
import { ValidationError } from '../pipeline/run-stage.mjs';
import { checkLatex } from '../tools/latex.mjs';
import { normalizeImage } from './preprocess.mjs';

const TRANSCRIBE_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'transcribe_mistake',
    schema: {
      type: 'object',
      properties: {
        source: { type: 'string' },
        stem: { type: 'string' },
        my_answer: { type: 'string' },
        printed_answer: { type: 'string' },
        kp_ids: { type: 'array', items: { type: 'integer' } },
        uncertain: { type: 'array', items: { type: 'string' } },
        is_multi_question: { type: 'boolean' },
        rotations: { type: 'array', items: { type: 'integer' } },
      },
      required: ['source', 'stem', 'my_answer', 'printed_answer', 'kp_ids', 'uncertain', 'is_multi_question', 'rotations'],
      additionalProperties: false,
    },
  },
};

function sanitizeDraft(raw, knowledgePoints) {
  const validIds = new Set(knowledgePoints.map((item) => item.id));
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const uncertain = Array.isArray(raw?.uncertain)
    ? raw.uncertain
        .filter((x) => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim().slice(0, 300))
        .slice(0, 20)
    : [];
  const kpIds = Array.isArray(raw?.kp_ids)
    ? [...new Set(raw.kp_ids.map(Number))].filter((id) => validIds.has(id)).slice(0, 3)
    : [];
  return {
    source: str(raw?.source).slice(0, 120),
    stem: str(raw?.stem).slice(0, 5000),
    my_answer: str(raw?.my_answer).slice(0, 2000),
    printed_answer: str(raw?.printed_answer).slice(0, 2000),
    kp_ids: kpIds,
    uncertain,
    is_multi_question: Boolean(raw?.is_multi_question),
  };
}

function normalizeRotation(deg) {
  const n = ((Number(deg) || 0) % 360 + 360) % 360;
  return n === 90 || n === 180 || n === 270 ? n : 0;
}

export async function runTranscribe(ctx, { rawImages, preparedImages, knowledgePoints, previousIssues }) {
  const catalog = knowledgePoints.map((item) => `${item.id}：${item.chapter} · ${item.name}`).join('\n');

  const callModel = async (images, extraHint = '') => {
    const userLines = [
      `学生已填写的题目来源：${ctx.job.mistake.source || '无'}`,
      `知识点列表：\n${catalog || '无'}`,
      `共 ${images.length} 张图片，rotations 数组长度必须为 ${images.length}。`,
    ];
    if (previousIssues && previousIssues.length > 0) {
      userLines.push(`上一次识别未通过校验，请修正以下问题：\n- ${previousIssues.join('\n- ')}`);
    }
    if (extraHint) userLines.push(extraHint);

    const { data, usage } = await chatJson({
      temperature: 0,
      maxTokens: 4096,
      reasoningEffort: 'low',
      responseFormat: TRANSCRIBE_SCHEMA,
      messages: [
        {
          role: 'system',
          content: [
            '你是高中数学错题照片识别助手。照片中通常是一道学生做错的题，可能分布在多张照片里。',
            '请直接识别并只输出一个 JSON 对象，不要输出其他文字。字段如下：',
            '- source：照片中能看到的试卷名称和题号，看不到则为空字符串；',
            '- stem：逐字转写完整题干（包含选项，选项各占一行），数学公式用 $...$ 写成规范 LaTeX；不要使用 ** 加粗符号；',
            '- my_answer：学生写下或勾选的答案与过程，看不到则为空字符串；',
            '- printed_answer：照片上明确印出或红笔批改给出的参考答案/标准答案，不要自己解题，看不到则为空字符串；',
            '- kp_ids：从知识点列表中选择最相关的不超过 3 个数字 id；',
            '- uncertain：字符串数组，列出看不清或不确定的字迹、分式、上下标、根号、区间端点或正负号；没有则为空数组；',
            '- is_multi_question：如果照片明显是包含多道无关题目的整页试卷（而非一道题含若干小问），设为 true，否则 false；',
            '- rotations：长度等于图片数的整数数组，表示每张图要摆正还需顺时针旋转的角度（0 / 90 / 180 / 270）。',
            '严禁编造照片中没有的内容。',
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: userLines.join('\n\n') },
            ...images.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
          ],
        },
      ],
    });
    ctx.recordUsage(usage);
    return data;
  };

  let raw = await callModel(preparedImages);

  const rotations = Array.isArray(raw?.rotations) ? raw.rotations.map(normalizeRotation) : [];
  const needRotate = rotations.some((deg) => deg !== 0);
  if (needRotate && rawImages.length === preparedImages.length) {
    const rerotated = [];
    for (let i = 0; i < rawImages.length; i++) {
      const deg = rotations[i] || 0;
      if (deg !== 0) {
        rerotated.push(await normalizeImage(rawImages[i].buffer, deg));
      } else {
        rerotated.push(preparedImages[i]);
      }
    }
    raw = await callModel(rerotated, '图片已按你的指示摆正，请重新精读题干和公式。');
  }

  const draft = sanitizeDraft(raw, knowledgePoints);
  const issues = [];
  if (!draft.stem) issues.push('没有从照片中识别出题干');
  issues.push(...checkLatex(draft.stem, '题干'));
  if (issues.length > 0) throw new ValidationError(issues);

  return draft;
}
