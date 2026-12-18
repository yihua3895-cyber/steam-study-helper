import { chatJson } from '../llm/gemini.mjs';

const stripBold = (s) => (typeof s === 'string' ? s.replace(/\*\*/g, '').trim() : '');

export async function runConsolidateMemory(
  ctx,
  { existingFacts = [], currentSynthesis = null, recentMistakes = [], recentAttempts = [], knowledgePoints = [] },
) {
  const kpMap = new Map(knowledgePoints.map((k) => [k.id, `${k.section_code || ''} ${k.name}`.trim()]));

  const factLines =
    existingFacts.length > 0
      ? existingFacts
          .map(
            (f) =>
              `- id=${f.id} | status=${f.status} | conf=${f.confidence} | seen=${f.seen_count} | kp_id=${f.kp_id ?? 'null'} | ${f.category}: ${f.statement}`,
          )
          .join('\n')
      : '（暂无已有记忆卡片）';

  const mistakeLines =
    recentMistakes.length > 0
      ? recentMistakes
          .slice(0, 12)
          .map((m) => {
            const kps = (m.kp_ids || '')
              .split(',')
              .filter(Boolean)
              .map((id) => `${id}(${kpMap.get(Number(id)) || ''})`)
              .join('、');
            return `- mistake#${m.id} [${m.source || '错题'}] kp=${kps || '未标'} | 错因=${m.error_causes} | 原答案=${m.my_answer || '无'} | 卡点=${m.error_note || '无'} | 题干=${String(m.stem || '').slice(0, 100)}`;
          })
          .join('\n')
      : '（暂无近期错题）';

  const attemptLines =
    recentAttempts.length > 0
      ? recentAttempts
          .slice(0, 12)
          .map(
            (a) =>
              `- attempt#${a.id} kp=${a.kp_id}(${a.kp_name}) | 变式="${a.variant_title}" | 关键步=${a.key_steps_correct ? '对' : '错'} | 独立=${a.is_independent_success ? '是' : '否'}`,
          )
          .join('\n')
      : '（暂无近期变式记录）';

  const { data, usage } = await chatJson({
    temperature: 0.2,
    maxTokens: 2048,
    responseFormat: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: [
          '你是严谨的学习档案记忆整理器（Memory Consolidator），负责从高中生的近期错题与变式练习痕迹（L1）中提炼、去重合并个人易错习惯（L2），并生成简短综合画像（L3）。',
          '严格遵守克制断言原则（Hedged Claims）：',
          '1. 严禁把单次失误写成“总是不会”之类的绝对贬低，用具体可改进的行为表述（如“含参子集题容易漏讨论 A = ∅ 分支”）。',
          '2. 若新错题与已有 L2 卡片语义高度相似，优先输出 action="merge"（合并到原 fact_id 并追加 evidence），避免重复刷屏。',
          '3. 若某 L2 卡片对应的知识点近期已有连续无提示独立通过记录，可输出 action="resolve" 标记为已克服。',
          '4. 每次最多输出 5 条增量操作，L3 摘要控制在 120–220 字，聚焦沪教版高中数学核心能力、2–3 个当前最需留意的盲区与 1–2 个近期进步点。',
          '只输出一个 JSON 对象，严禁使用 ** 加粗：',
          '{ "operations": [{ "action": "add"|"merge"|"resolve", "fact_id": 123, "kp_id": 5, "category": "misconception"|"habit"|"strength", "statement": "具体习惯/误区描述(≤60字)", "evidence": [{"type":"mistake"|"attempt","id":902,"label":"来源简述"}] }], "synthesis": { "summary_text": "L3 综合画像", "focus_points": ["..."], "recent_wins": ["..."] } }',
        ].join('\n'),
      },
      {
        role: 'user',
        content: [
          `【已有 L2 记忆卡片】\n${factLines}`,
          currentSynthesis?.summary_text ? `【上一版 L3 画像】\n${currentSynthesis.summary_text}` : '',
          `【近期 L1 错题记录】\n${mistakeLines}`,
          `【近期 L1 变式练习记录】\n${attemptLines}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
    ],
  });
  ctx.recordUsage(usage);

  const operations = Array.isArray(data?.operations)
    ? data.operations.slice(0, 6).map((op) => ({
        action: op?.action === 'merge' || op?.action === 'resolve' ? op.action : 'add',
        fact_id: Number.isInteger(Number(op?.fact_id)) ? Number(op.fact_id) : undefined,
        kp_id: Number.isInteger(Number(op?.kp_id)) ? Number(op.kp_id) : undefined,
        category: op?.category === 'habit' || op?.category === 'strength' ? op.category : 'misconception',
        statement: stripBold(op?.statement || '').slice(0, 180),
        evidence: Array.isArray(op?.evidence)
          ? op.evidence
              .filter((e) => e && typeof e.label === 'string')
              .slice(0, 4)
              .map((e) => ({
                type: e.type === 'attempt' ? 'attempt' : 'mistake',
                id: Number.isInteger(Number(e.id)) ? Number(e.id) : undefined,
                label: stripBold(e.label).slice(0, 80),
              }))
          : [],
      }))
    : [];

  const synthesis = {
    summary_text: stripBold(data?.synthesis?.summary_text || currentSynthesis?.summary_text || ''),
    focus_points: Array.isArray(data?.synthesis?.focus_points)
      ? data.synthesis.focus_points.map(stripBold).filter(Boolean).slice(0, 4)
      : [],
    recent_wins: Array.isArray(data?.synthesis?.recent_wins)
      ? data.synthesis.recent_wins.map(stripBold).filter(Boolean).slice(0, 4)
      : [],
  };

  return { operations, synthesis };
}
