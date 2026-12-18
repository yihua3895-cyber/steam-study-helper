import type { Env } from './lib';

export type TextbookEntryType = 'definition' | 'theorem' | 'example' | 'caution' | 'summary';

export interface TextbookEntry {
  id: number;
  book: string;
  chapter_code: string;
  chapter_name: string;
  section_code: string;
  section_name: string;
  kp_id: number | null;
  entry_type: TextbookEntryType;
  title: string;
  content: string;
  page_ref: string;
  scope_guard: string;
  sort_order: number;
}

const ENTRY_TYPE_LABEL: Record<TextbookEntryType, string> = {
  definition: '教材定义',
  theorem: '定理公式',
  example: '经典例题',
  caution: '教学范围与易错点',
  summary: '内容提要',
};

export async function getTextbookForKps(env: Env, kpIds: number[]): Promise<TextbookEntry[]> {
  const ids = [...new Set(kpIds.filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) return [];
  const marks = ids.map(() => '?').join(',');

  const direct = await env.DB.prepare(
    `SELECT id, book, chapter_code, chapter_name, section_code, section_name, kp_id,
            entry_type, title, content, page_ref, scope_guard, sort_order
     FROM textbook_entries
     WHERE kp_id IN (${marks})
     ORDER BY sort_order, id LIMIT 10`,
  )
    .bind(...ids)
    .all<TextbookEntry>();

  if (direct.results.length >= 2) return direct.results;

  // 若直接绑定的条目较少，按同一沪教版小节补全权威定义与范围约束
  const sections = await env.DB.prepare(
    `SELECT DISTINCT section_code FROM knowledge_points WHERE id IN (${marks}) AND trim(section_code) != ''`,
  )
    .bind(...ids)
    .all<{ section_code: string }>();

  if (sections.results.length === 0) return direct.results;
  const secMarks = sections.results.map(() => '?').join(',');
  const secRows = await env.DB.prepare(
    `SELECT id, book, chapter_code, chapter_name, section_code, section_name, kp_id,
            entry_type, title, content, page_ref, scope_guard, sort_order
     FROM textbook_entries
     WHERE section_code IN (${secMarks})
     ORDER BY sort_order, id LIMIT 10`,
  )
    .bind(...sections.results.map((s) => s.section_code))
    .all<TextbookEntry>();

  const seen = new Set<number>();
  const merged: TextbookEntry[] = [];
  for (const row of [...direct.results, ...secRows.results]) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }
  return merged.slice(0, 8);
}

const MATH_HINTS = [
  '空集', '子集', '互异性', '集合', '充分', '必要', '充要', '韦达', '判别式',
  '根的分布', '分式', '绝对值', '基本不等式', '均值', '对勾函数', '分数指数',
  '换底', '对数', '幂函数', '指数函数', '定义域', '单调', '奇偶', '零点', '二分法', '反函数',
];

function extractSearchTerms(q: string): string[] {
  const cleaned = q.replace(/[？?！!。，,、；;：:（）()【】[\]「」"'`]/g, ' ').trim();
  const terms: string[] = [];
  for (const kw of MATH_HINTS) {
    if (cleaned.includes(kw)) terms.push(kw);
  }
  if (terms.length > 0) return terms.slice(0, 4);
  const parts = cleaned.split(/\s+/).filter((p) => p.length >= 2 && p.length <= 16);
  if (parts.length > 0) return parts.slice(0, 3);
  return cleaned ? [cleaned.slice(0, 16)] : [];
}

export async function searchTextbook(
  env: Env,
  opts: { q?: string; book?: string; sectionCode?: string; kpId?: number; limit?: number } = {},
): Promise<TextbookEntry[]> {
  const limit = Math.max(1, Math.min(50, opts.limit ?? 30));
  const q = (opts.q || '').trim();

  if (opts.kpId && Number.isInteger(opts.kpId) && opts.kpId > 0) {
    return getTextbookForKps(env, [opts.kpId]);
  }

  if (q) {
    const terms = extractSearchTerms(q);
    const collected: TextbookEntry[] = [];
    const seen = new Set<number>();

    // 1) FTS5 精确检索（过滤中英文标点，避免语法报错）
    const safeFts = q.replace(/["'*^():\-？?！!。，,、；;（）【】「」]/g, ' ').trim();
    if (safeFts && safeFts.length <= 40) {
      try {
        const ftsRes = await env.DB.prepare(
          `SELECT t.id, t.book, t.chapter_code, t.chapter_name, t.section_code, t.section_name, t.kp_id,
                  t.entry_type, t.title, t.content, t.page_ref, t.scope_guard, t.sort_order
           FROM textbook_entries_fts f
           JOIN textbook_entries t ON t.id = f.rowid
           WHERE textbook_entries_fts MATCH ?
           ORDER BY rank, t.sort_order LIMIT ?`,
        )
          .bind(safeFts, limit)
          .all<TextbookEntry>();
        for (const r of ftsRes.results) {
          seen.add(r.id);
          collected.push(r);
        }
      } catch {
        // FTS 语法不匹配时平滑回落到 instr 检索
      }
    }

    // 2) 使用 SQLite instr() 替代 LIKE（无 D1 50 字节长度限制，且支持自然语言问句中的关键词召回）
    for (const term of terms) {
      if (collected.length >= limit) break;
      const needle = term.toLowerCase();
      const res = await env.DB.prepare(
        `SELECT id, book, chapter_code, chapter_name, section_code, section_name, kp_id,
                entry_type, title, content, page_ref, scope_guard, sort_order
         FROM textbook_entries
         WHERE instr(lower(title), ?) > 0
            OR instr(lower(content), ?) > 0
            OR instr(lower(section_name), ?) > 0
            OR instr(lower(chapter_name), ?) > 0
            OR instr(lower(scope_guard), ?) > 0
         ORDER BY sort_order, id LIMIT ?`,
      )
        .bind(needle, needle, needle, needle, needle, limit)
        .all<TextbookEntry>();
      for (const r of res.results) {
        if (!seen.has(r.id) && collected.length < limit) {
          seen.add(r.id);
          collected.push(r);
        }
      }
    }
    return collected;
  }

  const where: string[] = [];
  const args: (string | number)[] = [];
  if (opts.book?.trim()) {
    where.push('book = ?');
    args.push(opts.book.trim());
  }
  if (opts.sectionCode?.trim()) {
    where.push('section_code = ?');
    args.push(opts.sectionCode.trim());
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const res = await env.DB.prepare(
    `SELECT id, book, chapter_code, chapter_name, section_code, section_name, kp_id,
            entry_type, title, content, page_ref, scope_guard, sort_order
     FROM textbook_entries ${whereSql}
     ORDER BY sort_order, id LIMIT ?`,
  )
    .bind(...args, limit)
    .all<TextbookEntry>();
  return res.results;
}

export function formatTextbookPrompt(entries: TextbookEntry[]): string {
  if (!entries || entries.length === 0) {
    return '教学范围要求：严格遵循上海教育出版社《普通高中教科书·数学 必修第一册》（2020 版），高一上阶段尚未学习导数，严禁使用求导法解题。';
  }
  const lines = [
    '沪教版教材权威依据（必须遵循本教材定义、符号约定与教学范围，严禁使用超纲方法如高一求导）：',
  ];
  for (const e of entries.slice(0, 5)) {
    const tag = ENTRY_TYPE_LABEL[e.entry_type] || e.entry_type;
    lines.push(`- [${e.book} ${e.section_code} ${e.section_name} · ${tag}] ${e.title}：${e.content}`);
    if (e.scope_guard) {
      lines.push(`  ※ 范围约束：${e.scope_guard}`);
    }
  }
  return lines.join('\n');
}
