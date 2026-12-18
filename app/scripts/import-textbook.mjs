#!/usr/bin/env node
/**
 * 沪教版高中数学教材本地导入工具
 * 用法：
 *   node scripts/import-textbook.mjs <教材Markdown或纯文本路径> [--book "沪教版·必修第一册"] [--out seed/textbook-import.sql]
 *
 * 输入约定（Markdown 标题按章/节组织）：
 *   # 第1章 集合与逻辑
 *   ## 1.1 集合初步
 *   ### [定义] 子集与空集 (P12)
 *   正文内容（支持 $...$ LaTeX）...
 *
 * 生成的 SQL 可先人工核对，再用：
 *   npx wrangler d1 execute steam-db --local --file seed/textbook-import.sql
 * 导入本地 D1（触发器会自动同步 FTS5 索引）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const TYPE_MAP = {
  定义: 'definition',
  definition: 'definition',
  定理: 'theorem',
  公式: 'theorem',
  性质: 'theorem',
  theorem: 'theorem',
  例题: 'example',
  例: 'example',
  example: 'example',
  注意: 'caution',
  易错: 'caution',
  范围: 'caution',
  caution: 'caution',
  提要: 'summary',
  小结: 'summary',
  summary: 'summary',
};

const sqlStr = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;

function parseArgs(argv) {
  const args = argv.slice(2);
  let inputPath = '';
  let book = '沪教版·必修第一册';
  let outPath = 'seed/textbook-import.sql';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--book' && args[i + 1]) {
      book = args[++i];
    } else if (args[i] === '--out' && args[i + 1]) {
      outPath = args[++i];
    } else if (!args[i].startsWith('--') && !inputPath) {
      inputPath = args[i];
    }
  }
  return { inputPath, book, outPath };
}

function parseMarkdownTextbook(raw, book) {
  const lines = raw.split(/\r?\n/);
  const entries = [];
  let chapterCode = '第1章';
  let chapterName = '未命名章节';
  let sectionCode = '1.1';
  let sectionName = '未命名小节';
  let current = null;
  let sortOrder = 1000;

  const flush = () => {
    if (!current) return;
    const content = current.lines.join('\n').trim();
    if (content) {
      entries.push({ ...current, content, sortOrder: sortOrder++ });
    }
    current = null;
  };

  for (const line of lines) {
    const chMatch = line.match(/^#\s+(第\s*\d+\s*章)\s*(.+)$/);
    if (chMatch) {
      flush();
      chapterCode = chMatch[1].replace(/\s+/g, '');
      chapterName = chMatch[2].trim();
      continue;
    }

    const secMatch = line.match(/^##\s+(\d+\.\d+)\s*(.+)$/);
    if (secMatch) {
      flush();
      sectionCode = secMatch[1].trim();
      sectionName = secMatch[2].trim();
      continue;
    }

    const entryMatch = line.match(/^###\s+(?:\[([^\]]+)\]\s*)?(.+?)(?:\s*\((P\d+[^)]*)\))?\s*$/i);
    if (entryMatch) {
      flush();
      const rawTag = (entryMatch[1] || 'definition').trim().toLowerCase();
      const entryType = TYPE_MAP[entryMatch[1]?.trim()] || TYPE_MAP[rawTag] || 'definition';
      current = {
        book,
        chapterCode,
        chapterName,
        sectionCode,
        sectionName,
        entryType,
        title: entryMatch[2].trim(),
        pageRef: entryMatch[3] ? `${book.replace(/^沪教版·/, '')} ${entryMatch[3].trim()}` : `${sectionCode} 节`,
        scopeGuard: '',
        lines: [],
      };
      continue;
    }

    if (current) {
      const guardMatch = line.match(/^>\s*范围约束[:：]\s*(.+)$/);
      if (guardMatch) {
        current.scopeGuard = guardMatch[1].trim();
      } else {
        current.lines.push(line);
      }
    }
  }
  flush();
  return entries;
}

const { inputPath, book, outPath } = parseArgs(process.argv);
if (!inputPath) {
  console.error('用法：node scripts/import-textbook.mjs <教材Markdown路径> [--book "沪教版·必修第一册"] [--out seed/textbook-import.sql]');
  process.exit(1);
}

const raw = readFileSync(inputPath, 'utf8');
const entries = parseMarkdownTextbook(raw, book);
if (entries.length === 0) {
  console.error('未解析到教材条目，请确认文件包含 # 第X章 / ## X.Y / ### [定义] 标题 结构。');
  process.exit(1);
}

const sqlLines = [
  `-- 由 scripts/import-textbook.mjs 从 ${path.basename(inputPath)} 自动生成（共 ${entries.length} 条）`,
  ...entries.map(
    (e) =>
      `INSERT INTO textbook_entries (book, chapter_code, chapter_name, section_code, section_name, entry_type, title, content, page_ref, scope_guard, sort_order) VALUES (${sqlStr(e.book)}, ${sqlStr(e.chapterCode)}, ${sqlStr(e.chapterName)}, ${sqlStr(e.sectionCode)}, ${sqlStr(e.sectionName)}, ${sqlStr(e.entryType)}, ${sqlStr(e.title)}, ${sqlStr(e.content)}, ${sqlStr(e.pageRef)}, ${sqlStr(e.scopeGuard)}, ${e.sortOrder});`,
  ),
];

writeFileSync(outPath, sqlLines.join('\n') + '\n', 'utf8');
console.log(`已生成 ${entries.length} 条教材条目 -> ${outPath}`);
