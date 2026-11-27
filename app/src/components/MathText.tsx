import katex from 'katex';
import { useMemo } from 'react';

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** 把含 $...$ / $$...$$ 的文本渲染成 HTML：普通文字转义，公式交给 KaTeX（trust 关闭）。 */
export function renderMath(text: string): string {
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
  return parts
    .map((part) => {
      const display = part.startsWith('$$') && part.endsWith('$$') && part.length > 4;
      const inline = !display && part.startsWith('$') && part.endsWith('$') && part.length > 2;
      if (!display && !inline) return escapeHtml(part);
      const tex = display ? part.slice(2, -2) : part.slice(1, -1);
      return katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: 'ignore' });
    })
    .join('');
}

export function MathText({ text, className = '' }: { text: string; className?: string }) {
  const html = useMemo(() => renderMath(text), [text]);
  return <div className={`math-text ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
