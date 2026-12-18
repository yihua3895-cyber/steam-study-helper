import katex from 'katex';

const MATH_SPLIT_RE = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;

/**
 * 检查含 $...$ / $$...$$ 的文本中所有 LaTeX 公式是否能被 KaTeX 正常解析，
 * 以及是否存在未闭合的 $ 符号。返回问题列表（空数组表示通过）。
 */
export function checkLatex(text, label = '文本') {
  const issues = [];
  if (typeof text !== 'string' || !text) return issues;

  const parts = text.split(MATH_SPLIT_RE);
  for (const part of parts) {
    const display = part.startsWith('$$') && part.endsWith('$$') && part.length > 4;
    const inline = !display && part.startsWith('$') && part.endsWith('$') && part.length > 2;
    if (display || inline) {
      const tex = display ? part.slice(2, -2) : part.slice(1, -1);
      try {
        katex.renderToString(tex, {
          displayMode: display,
          throwOnError: true,
          trust: false,
          strict: 'ignore',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        issues.push(`${label}公式语法错误（${tex.slice(0, 40)}）：${msg}`);
      }
    } else if (/(^|[^\\])\$/.test(part)) {
      issues.push(`${label}存在未闭合的 $ 符号`);
    }
  }
  return issues;
}
