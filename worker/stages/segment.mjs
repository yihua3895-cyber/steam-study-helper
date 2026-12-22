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
              preview_stem: { type: 'string' },
              suspected_wrong: { type: 'boolean' },
              wrong_evidence: { type: 'string' },
              continues_next: { type: 'boolean' },
              sub_questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    sub_label: { type: 'string' },
                    box_2d: {
                      type: 'array',
                      items: { type: 'integer' },
                    },
                    preview_stem: { type: 'string' },
                    suspected_wrong: { type: 'boolean' },
                    wrong_evidence: { type: 'string' },
                    continues_next: { type: 'boolean' },
                  },
                  required: ['sub_label', 'box_2d', 'preview_stem', 'suspected_wrong', 'wrong_evidence', 'continues_next'],
                  additionalProperties: false,
                },
              },
            },
            required: ['label', 'box_2d', 'preview_stem', 'suspected_wrong', 'wrong_evidence', 'continues_next', 'sub_questions'],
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

function boxIntersectionArea(a, b) {
  const y0 = Math.max(a[0], b[0]);
  const x0 = Math.max(a[1], b[1]);
  const y1 = Math.min(a[2], b[2]);
  const x1 = Math.min(a[3], b[3]);
  return Math.max(0, y1 - y0) * Math.max(0, x1 - x0);
}

function boxIoU(a, b) {
  const inter = boxIntersectionArea(a, b);
  if (inter <= 0) return 0;
  const union = boxArea(a) + boxArea(b) - inter;
  return union > 0 ? inter / union : 0;
}

function boxContainment(inner, outer) {
  const area = boxArea(inner);
  if (area <= 0) return 0;
  return boxIntersectionArea(inner, outer) / area;
}

function unionBox(a, b) {
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

function clampBox(rawBox, { minW = 15, minH = 15, minArea = 10_000 } = {}) {
  if (!Array.isArray(rawBox) || rawBox.length < 4) return null;
  const raw = rawBox.slice(0, 4).map((n) => Math.max(0, Math.min(1000, Math.round(Number(n) || 0))));
  const ymin = Math.min(raw[0], raw[2]);
  const ymax = Math.max(raw[0], raw[2]);
  const xmin = Math.min(raw[1], raw[3]);
  const xmax = Math.max(raw[1], raw[3]);
  const w = xmax - xmin;
  const h = ymax - ymin;
  if (w < minW || h < minH || w * h < minArea) return null;
  return [ymin, xmin, ymax, xmax];
}

/** 规范化小问编号，用于去重比较（例如 "（1）" / "1" / "( 1 )" -> "(1)"）。 */
function canonicalSubLabel(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  const half = s
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '')
    .toLowerCase();
  if (/^\d+$/.test(half)) return `(${half})`;
  return half;
}

export function formatSubQuestionLabel(parentLabel, subLabel) {
  const parent = typeof parentLabel === 'string' ? parentLabel.trim() : '';
  let sub = typeof subLabel === 'string' ? subLabel.trim() : '';
  if (sub && /^\d+$/.test(sub)) sub = `(${sub})`;
  if (!parent) return sub;
  if (!sub) return parent;
  if (sub.startsWith(parent)) return sub.slice(0, 60);
  return `${parent}${sub.startsWith('(') || sub.startsWith('（') ? '' : ' '}${sub}`.slice(0, 60);
}

/**
 * 清洗并按阅读顺序排序模型返回的题目边界框：
 * - 坐标钳位到 [0, 1000]
 * - 丢弃宽高 < 15 或面积 < 1% 的噪声框
 * - 合并 IoU > 0.65 的高度重叠框（合并小问集合而非覆盖，防止丢问）
 * - 按从上到下（行容差 30）、从左到右排序
 */
export function cleanAndSortBoxes(rawQuestions) {
  const list = [];
  for (const q of Array.isArray(rawQuestions) ? rawQuestions : []) {
    if (!q) continue;
    const box = clampBox(q.box_2d, { minW: 15, minH: 15, minArea: 10_000 });
    if (!box) continue;

    list.push({
      label: typeof q.label === 'string' ? q.label.trim().slice(0, 60) : '',
      box_2d: box,
      preview_stem: typeof q.preview_stem === 'string' ? q.preview_stem.trim().slice(0, 240) : '',
      suspected_wrong: Boolean(q.suspected_wrong),
      wrong_evidence: typeof q.wrong_evidence === 'string' ? q.wrong_evidence.trim().slice(0, 200) : '',
      continues_next: Boolean(q.continues_next),
      sub_questions: Array.isArray(q.sub_questions) ? [...q.sub_questions] : [],
    });
  }

  const merged = [];
  for (const item of list) {
    const existing = merged.find((m) => boxIoU(m.box_2d, item.box_2d) > 0.65);
    if (!existing) {
      merged.push(item);
    } else {
      existing.box_2d = unionBox(existing.box_2d, item.box_2d);
      if (!existing.label && item.label) existing.label = item.label;
      if (!existing.preview_stem && item.preview_stem) existing.preview_stem = item.preview_stem;
      if (item.suspected_wrong) existing.suspected_wrong = true;
      if (!existing.wrong_evidence && item.wrong_evidence) existing.wrong_evidence = item.wrong_evidence;
      if (item.continues_next) existing.continues_next = true;
      // P1-5: 合并两侧小问集合，由 cleanSubQuestions 统一去重，避免丢弃部分重叠父框中的小问
      if (item.sub_questions.length > 0) {
        existing.sub_questions = [...existing.sub_questions, ...item.sub_questions];
      }
    }
  }

  merged.sort((a, b) => {
    if (Math.abs(a.box_2d[0] - b.box_2d[0]) > 30) return a.box_2d[0] - b.box_2d[0];
    return a.box_2d[1] - b.box_2d[1];
  });

  return merged;
}

/**
 * 清洗同一大题下的小问列表：
 * - P1-6: 过滤明显落在父题框之外（覆盖率 < 0.35）的错归属小问，轻微越界的小问后续并入父框；
 * - P1-5: 明确编号不同的小问绝不因 IoU 重叠而被吞并；仅在同编号或无编号且高度重叠时去重合并。
 */
function cleanSubQuestions(rawSubs, parentBox) {
  const list = [];
  for (const sq of Array.isArray(rawSubs) ? rawSubs : []) {
    if (!sq) continue;
    const box = clampBox(sq.box_2d, { minW: 15, minH: 12, minArea: 4_000 });
    if (!box) continue;
    if (parentBox && boxContainment(box, parentBox) < 0.35) continue;

    list.push({
      sub_label: typeof sq.sub_label === 'string' ? sq.sub_label.trim().slice(0, 40) : '',
      canon_label: canonicalSubLabel(sq.sub_label),
      box_2d: box,
      preview_stem: typeof sq.preview_stem === 'string' ? sq.preview_stem.trim().slice(0, 240) : '',
      suspected_wrong: Boolean(sq.suspected_wrong),
      wrong_evidence: typeof sq.wrong_evidence === 'string' ? sq.wrong_evidence.trim().slice(0, 200) : '',
      continues_next: Boolean(sq.continues_next),
    });
  }

  const merged = [];
  for (const item of list) {
    const existing = merged.find((m) => {
      const sameCanon = m.canon_label && item.canon_label && m.canon_label === item.canon_label;
      const diffCanon = m.canon_label && item.canon_label && m.canon_label !== item.canon_label;
      // 明确编号不同的小问绝不合并（即使共享作答区域导致 IoU 较高）
      if (diffCanon) return false;
      if (sameCanon) return true;
      return boxIoU(m.box_2d, item.box_2d) > 0.65;
    });
    if (!existing) {
      merged.push(item);
    } else {
      existing.box_2d = unionBox(existing.box_2d, item.box_2d);
      if (!existing.sub_label && item.sub_label) {
        existing.sub_label = item.sub_label;
        existing.canon_label = item.canon_label;
      }
      if (!existing.preview_stem && item.preview_stem) existing.preview_stem = item.preview_stem;
      if (item.suspected_wrong) existing.suspected_wrong = true;
      if (!existing.wrong_evidence && item.wrong_evidence) existing.wrong_evidence = item.wrong_evidence;
      if (item.continues_next) existing.continues_next = true;
    }
  }

  merged.sort((a, b) => {
    if (Math.abs(a.box_2d[0] - b.box_2d[0]) > 25) return a.box_2d[0] - b.box_2d[0];
    return a.box_2d[1] - b.box_2d[1];
  });

  return merged;
}

/**
 * 将清洗后的题目列表展开为最终独立候选题：
 * - 当 splitSubquestions=true 且某大题包含 >= 2 个合法小问时，拆成多张独立小问卡片并共享覆盖全部小问的 parent_box_2d；
 * - 当大题只有 1 个有效小问时，退化为普通整题并合并该小问的错题标记与证据（P2-2）；
 * - 当关闭拆分或无小问时，按普通单题输出。
 */
export function expandAndCleanCandidates(rawQuestions, { splitSubquestions = true } = {}) {
  const parents = cleanAndSortBoxes(rawQuestions);
  const candidates = [];

  parents.forEach((parent, groupIdx) => {
    const subs = splitSubquestions ? cleanSubQuestions(parent.sub_questions, parent.box_2d) : [];
    if (subs.length >= 2) {
      const parentLabel = parent.label || `第 ${groupIdx + 1} 大题`;
      // P1-6: 扩展大题父框以完整覆盖所有有效小问，避免大题原图漏掉边缘小问
      const effectiveParentBox = subs.reduce((acc, sq) => unionBox(acc, sq.box_2d), parent.box_2d);
      subs.forEach((sq, subIdx) => {
        const subLabel = sq.sub_label || `(${subIdx + 1})`;
        candidates.push({
          group_id: groupIdx,
          label: formatSubQuestionLabel(parentLabel, subLabel),
          parent_label: parentLabel.slice(0, 40),
          sub_label: subLabel.slice(0, 40),
          preview_stem: sq.preview_stem || parent.preview_stem,
          box_2d: sq.box_2d,
          parent_box_2d: effectiveParentBox,
          suspected_wrong: sq.suspected_wrong,
          wrong_evidence: sq.wrong_evidence,
          continues_next: sq.continues_next || parent.continues_next,
        });
      });
      return;
    }

    // P2-2: 单小问退化为普通整题时，保留该小问的错题标记、批改依据与跨页信息
    const onlySub = subs.length === 1 ? subs[0] : null;
    candidates.push({
      group_id: groupIdx,
      label: parent.label,
      parent_label: '',
      sub_label: '',
      preview_stem: parent.preview_stem || onlySub?.preview_stem || '',
      box_2d: onlySub ? unionBox(parent.box_2d, onlySub.box_2d) : parent.box_2d,
      parent_box_2d: null,
      suspected_wrong: Boolean(parent.suspected_wrong || onlySub?.suspected_wrong),
      wrong_evidence: parent.wrong_evidence || onlySub?.wrong_evidence || '',
      continues_next: Boolean(parent.continues_next || onlySub?.continues_next),
    });
  });

  return candidates;
}

export async function runSegmentPage(ctx, { rawBuffer, page, splitSubquestions = true }) {
  let rotation = 0;
  let norm = await normalizeImage(rawBuffer, 0);

  const callModel = async (dataUrl, extraHint = '') => {
    const userText = [
      `这是本次拍照上传的第 ${page.page_no} 页（可能是单道题、一道多小问大题，或整页试卷）。请定位本页中所有试题区域。`,
      splitSubquestions
        ? '当前已开启【自动拆大题小问】：凡是包含 2 个及以上明确编号小问的大题（例如 (1)(2)(3)、①②③、解答题多问、计算大题多小题），请用外层 box_2d 完整框住整道大题（含公共题干、图形和全部小问），同时在 sub_questions 中列出每一道小问的局部 box_2d 与一句话摘要。'
        : '当前已关闭【自动拆大题小问】：请按完整题目切分，所有题目的 sub_questions 均返回空数组 []。',
      extraHint,
    ]
      .filter(Boolean)
      .join('\n');

    const { data, usage } = await chatJson({
      temperature: 0,
      maxTokens: 8192,
      reasoningEffort: 'low',
      responseFormat: SEGMENT_SCHEMA,
      messages: [
        {
          role: 'system',
          content: [
            '你是高中数学试卷与题目版面分析、切题助手。',
            '请分析图片页面，只输出一个 JSON 对象，不要输出其他文字。字段如下：',
            '- title：如果页眉能看到试卷或作业名称，填写名称，否则为空字符串；',
            '- rotation：当前页面要摆正成正常阅读方向，还需要顺时针旋转的角度（0 / 90 / 180 / 270）；',
            '- questions：本页所有试题的数组，每项包含：',
            '  - label：大题/题号（如 "1"、"12"、"20"）；',
            '  - box_2d：[ymin, xmin, ymax, xmax]，0~1000 归一化整数坐标，完整框住该题公共题干、配图、选项及全部作答区域；',
            '  - preview_stem：不超过 40 字的一句话题目核心内容摘要（可用简短 $...$ 数学公式），方便学生确认；',
            '  - suspected_wrong：如果看到红叉、半对、扣分、圈错或明显批改订正痕迹则为 true，否则 false；',
            '  - wrong_evidence：判断疑似错题的简短依据（如 "红叉"、"扣 3 分"、"红笔订正"），没有则为空字符串；',
            '  - continues_next：如果该题在页底被截断、疑似跨到下一页则为 true，否则 false；',
            '  - sub_questions：小问数组（没有多小问或未开启拆分时返回 []）。仅当一道大题下包含 2 个及以上明确编号的小问（如 (1)(2)(3)、（1）（2）、①②③、计算/化简大题的多道小题）时填写；',
            '    **严格禁止**把选择题的 A/B/C/D 选项拆成 sub_questions，也**不要**把同一小题一句话里的多个填空拆成 sub_questions。',
            '    每项 sub_questions 包含：',
            '    - sub_label：小问编号（如 "(1)"、"(2)"、"(3)"）；',
            '    - box_2d：[ymin, xmin, ymax, xmax]，框住该小问文字及对应的学生作答/批改区域，且必须位于对应大题框内；',
            '    - preview_stem：不超过 40 字的本小问核心要求摘要（如 "求实数 $a$ 的取值范围"），便于学生一眼区分各小问；',
            '    - suspected_wrong：该小问本身是否疑似做错（看红叉、扣分、空白或红笔订正）；',
            '    - wrong_evidence：该小问疑似做错的简短依据，没有则为空字符串；',
            '    - continues_next：该小问是否在页底截断跨页。',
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
    raw = await callModel(norm.dataUrl, '页面已按你的指示摆正，请重新输出摆正后坐标系下的所有题目与小问边界框。');
  }

  await ctx.transport.uploadNormalizedPage(ctx.job.id, page.id, {
    buffer: norm.buffer,
    rotation,
    width: norm.width,
    height: norm.height,
  });

  const expanded = expandAndCleanCandidates(raw?.questions, { splitSubquestions });
  const parentKeyByGroup = new Map();

  for (let i = 0; i < expanded.length; i++) {
    const q = expanded[i];
    const cropBuf = await cropNormalizedImage(norm.buffer, q.box_2d, { padding: 0.02 });

    let parentBuffer;
    let parentCropKey;
    if (q.parent_box_2d) {
      if (parentKeyByGroup.has(q.group_id)) {
        parentCropKey = parentKeyByGroup.get(q.group_id);
      } else {
        parentBuffer = await cropNormalizedImage(norm.buffer, q.parent_box_2d, { padding: 0.02 });
      }
    }

    const uploaded = await ctx.transport.uploadCandidate(ctx.job.id, {
      buffer: cropBuf,
      parentBuffer,
      meta: {
        page_id: page.id,
        reset_page: i === 0,
        label: q.label || `第 ${page.page_no}-${i + 1} 题`,
        parent_label: q.parent_label,
        sub_label: q.sub_label,
        preview_stem: q.preview_stem,
        parent_crop_r2_key: parentCropKey,
        bbox: q.box_2d,
        suspected_wrong: q.suspected_wrong,
        wrong_evidence: q.wrong_evidence,
        continues_next: q.continues_next,
      },
    });

    if (q.parent_box_2d && !parentKeyByGroup.has(q.group_id) && uploaded?.candidate?.parent_crop_r2_key) {
      parentKeyByGroup.set(q.group_id, uploaded.candidate.parent_crop_r2_key);
    }
  }

  return {
    title: typeof raw?.title === 'string' ? raw.title.trim().slice(0, 120) : '',
    count: expanded.length,
  };
}
