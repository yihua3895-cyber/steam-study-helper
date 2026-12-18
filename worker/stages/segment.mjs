import { chatJson } from '../llm/gemini.mjs';
import { cropNormalizedImage, normalizeImage } from './preprocess.mjs';

const SEGMENT_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'segment_paper_page',
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        rotation: { type: 'integer' },
        questions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              box_2d: {
                type: 'array',
                items: { type: 'integer' },
              },
              suspected_wrong: { type: 'boolean' },
              wrong_evidence: { type: 'string' },
              continues_next: { type: 'boolean' },
            },
            required: ['label', 'box_2d', 'suspected_wrong', 'wrong_evidence', 'continues_next'],
            additionalProperties: false,
          },
        },
      },
      required: ['title', 'rotation', 'questions'],
      additionalProperties: false,
    },
  },
};

function normalizeRotation(deg) {
  const n = ((Number(deg) || 0) % 360 + 360) % 360;
  return n === 90 || n === 180 || n === 270 ? n : 0;
}

function boxArea([ymin, xmin, ymax, xmax]) {
  return Math.max(0, ymax - ymin) * Math.max(0, xmax - xmin);
}

function boxIoU(a, b) {
  const y0 = Math.max(a[0], b[0]);
  const x0 = Math.max(a[1], b[1]);
  const y1 = Math.min(a[2], b[2]);
  const x1 = Math.min(a[3], b[3]);
  const inter = Math.max(0, y1 - y0) * Math.max(0, x1 - x0);
  if (inter <= 0) return 0;
  const union = boxArea(a) + boxArea(b) - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * 清洗并按阅读顺序排序模型返回的题目边界框：
 * - 坐标钳位到 [0, 1000]
 * - 丢弃宽高 < 15 或面积 < 1% 的噪声框
 * - 合并 IoU > 0.65 的高度重叠框
 * - 按从上到下（行容差 30）、从左到右排序
 */
export function cleanAndSortBoxes(rawQuestions) {
  const list = [];
  for (const q of Array.isArray(rawQuestions) ? rawQuestions : []) {
    if (!q || !Array.isArray(q.box_2d) || q.box_2d.length < 4) continue;
    const raw = q.box_2d.slice(0, 4).map((n) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0))));
    const ymin = Math.min(raw[0], raw[2]);
    const ymax = Math.max(raw[0], raw[2]);
    const xmin = Math.min(raw[1], raw[3]);
    const xmax = Math.max(raw[1], raw[3]);
    const w = xmax - xmin;
    const h = ymax - ymin;
    if (w < 15 || h < 15 || w * h < 10_000) continue;

    list.push({
      label: typeof q.label === 'string' ? q.label.trim().slice(0, 60) : '',
      box_2d: [ymin, xmin, ymax, xmax],
      suspected_wrong: Boolean(q.suspected_wrong),
      wrong_evidence: typeof q.wrong_evidence === 'string' ? q.wrong_evidence.trim().slice(0, 200) : '',
      continues_next: Boolean(q.continues_next),
    });
  }

  const merged = [];
  for (const item of list) {
    const existing = merged.find((m) => boxIoU(m.box_2d, item.box_2d) > 0.65);
    if (!existing) {
      merged.push(item);
    } else {
      existing.box_2d = [
        Math.min(existing.box_2d[0], item.box_2d[0]),
        Math.min(existing.box_2d[1], item.box_2d[1]),
        Math.max(existing.box_2d[2], item.box_2d[2]),
        Math.max(existing.box_2d[3], item.box_2d[3]),
      ];
      if (!existing.label && item.label) existing.label = item.label;
      if (item.suspected_wrong) existing.suspected_wrong = true;
      if (!existing.wrong_evidence && item.wrong_evidence) existing.wrong_evidence = item.wrong_evidence;
      if (item.continues_next) existing.continues_next = true;
    }
  }

  merged.sort((a, b) => {
    if (Math.abs(a.box_2d[0] - b.box_2d[0]) > 30) return a.box_2d[0] - b.box_2d[0];
    return a.box_2d[1] - b.box_2d[1];
  });

  return merged;
}

export async function runSegmentPage(ctx, { rawBuffer, page }) {
  let rotation = 0;
  let norm = await normalizeImage(rawBuffer, 0);

  const callModel = async (dataUrl, extraHint = '') => {
    const userText = [
      `这是整份试卷的第 ${page.page_no} 页。请定位本页中所有独立的试题区域。`,
      extraHint,
    ]
      .filter(Boolean)
      .join('\n');

    const { data, usage } = await chatJson({
      temperature: 0,
      maxTokens: 4096,
      reasoningEffort: 'low',
      responseFormat: SEGMENT_SCHEMA,
      messages: [
        {
          role: 'system',
          content: [
            '你是高中数学试卷版面分析与切题助手。',
            '请分析试卷页面，只输出一个 JSON 对象，不要输出其他文字。字段如下：',
            '- title：如果页眉能看到试卷名称，填写试卷名称，否则为空字符串；',
            '- rotation：当前页面要摆正成正常阅读方向，还需要顺时针旋转的角度（0 / 90 / 180 / 270）；',
            '- questions：本页所有试题的数组，每项包含：',
            '  - label：题号（如 "1"、"12"、"22(2)"）；',
            '  - box_2d：[ymin, xmin, ymax, xmax]，0~1000 归一化整数坐标，完整框住题干、配图、选项及学生作答区域；',
            '  - suspected_wrong：如果看到红叉、半对、扣分、圈错或明显批改订正痕迹则为 true，否则 false；',
            '  - wrong_evidence：判断疑似错题的简短依据（如 "红叉"、"扣 3 分"、"红笔订正"），没有则为空字符串；',
            '  - continues_next：如果该题在页底被截断、疑似跨到下一页则为 true，否则 false。',
          ].join('\n'),
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: userText },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    });
    ctx.recordUsage(usage);
    return data;
  };

  let raw = await callModel(norm.dataUrl);
  const detectedRot = normalizeRotation(raw?.rotation);
  if (detectedRot !== 0) {
    rotation = detectedRot;
    norm = await normalizeImage(rawBuffer, rotation);
    raw = await callModel(norm.dataUrl, '页面已按你的指示摆正，请重新输出摆正后坐标系下的所有题目边界框。');
  }

  await ctx.transport.uploadNormalizedPage(ctx.job.id, page.id, {
    buffer: norm.buffer,
    rotation,
    width: norm.width,
    height: norm.height,
  });

  const cleaned = cleanAndSortBoxes(raw?.questions);
  for (let i = 0; i < cleaned.length; i++) {
    const q = cleaned[i];
    const cropBuf = await cropNormalizedImage(norm.buffer, q.box_2d, { padding: 0.02 });
    await ctx.transport.uploadCandidate(ctx.job.id, {
      buffer: cropBuf,
      meta: {
        page_id: page.id,
        label: q.label || `第 ${page.page_no}-${i + 1} 题`,
        bbox: q.box_2d,
        suspected_wrong: q.suspected_wrong,
        wrong_evidence: q.wrong_evidence,
        continues_next: q.continues_next,
      },
    });
  }

  return {
    title: typeof raw?.title === 'string' ? raw.title.trim().slice(0, 120) : '',
    count: cleaned.length,
  };
}
