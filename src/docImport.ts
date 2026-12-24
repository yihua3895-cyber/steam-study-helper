import { unzipSync, strFromU8 } from 'fflate';
import type { SourceFormat } from './api';

export interface ExtractedDocument {
  kind: 'text' | 'images';
  source_format: SourceFormat;
  filename: string;
  text?: string;
  images?: File[];
  note?: string;
}

/** 将 Word 原生 OMML 数学节点 (<m:oMath>) 尽量保留为可读 LaTeX，避免公式信息丢失。 */
function ommlNodeToLatex(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  const local = el.localName || el.nodeName.replace(/^.*:/, '');

  const childBy = (name: string) =>
    Array.from(el.children).find((c) => (c.localName || c.nodeName.replace(/^.*:/, '')) === name);
  const childrenText = (parent: Element | undefined) =>
    parent ? Array.from(parent.childNodes).map(ommlNodeToLatex).join('') : '';

  switch (local) {
    case 'f': {
      const num = childrenText(childBy('num')).trim();
      const den = childrenText(childBy('den')).trim();
      return `\\dfrac{${num}}{${den}}`;
    }
    case 'sSup': {
      const base = childrenText(childBy('e')).trim();
      const sup = childrenText(childBy('sup')).trim();
      return `${base}^{${sup}}`;
    }
    case 'sSub': {
      const base = childrenText(childBy('e')).trim();
      const sub = childrenText(childBy('sub')).trim();
      return `${base}_{${sub}}`;
    }
    case 'sSubSup': {
      const base = childrenText(childBy('e')).trim();
      const sub = childrenText(childBy('sub')).trim();
      const sup = childrenText(childBy('sup')).trim();
      return `${base}_{${sub}}^{${sup}}`;
    }
    case 'rad': {
      const deg = childrenText(childBy('deg')).trim();
      const body = childrenText(childBy('e')).trim();
      return deg ? `\\sqrt[${deg}]{${body}}` : `\\sqrt{${body}}`;
    }
    case 'd': {
      const dPr = childBy('dPr');
      const beg = dPr ? childByAttr(dPr, 'begChr', 'val') || '(' : '(';
      const end = dPr ? childByAttr(dPr, 'endChr', 'val') || ')' : ')';
      const inner = Array.from(el.children)
        .filter((c) => (c.localName || c.nodeName.replace(/^.*:/, '')) === 'e')
        .map((c) => childrenText(c))
        .join(', ');
      return `${beg}${inner}${end}`;
    }
    case 't':
      return el.textContent || '';
    default:
      return Array.from(el.childNodes).map(ommlNodeToLatex).join('');
  }
}

function childByAttr(parent: Element, childLocal: string, attrLocal: string): string {
  const child = Array.from(parent.children).find((c) => (c.localName || c.nodeName.replace(/^.*:/, '')) === childLocal);
  if (!child) return '';
  for (const attr of Array.from(child.attributes)) {
    const ln = attr.localName || attr.name.replace(/^.*:/, '');
    if (ln === attrLocal) return attr.value;
  }
  return '';
}

function extractParagraphText(p: Element): string {
  const parts: string[] = [];
  for (const child of Array.from(p.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const local = el.localName || el.nodeName.replace(/^.*:/, '');
    if (local === 'oMath' || local === 'oMathPara') {
      const tex = ommlNodeToLatex(el).trim();
      if (tex) parts.push(`$${tex}$`);
    } else if (local === 'r') {
      for (const rc of Array.from(el.childNodes)) {
        if (rc.nodeType !== Node.ELEMENT_NODE) continue;
        const rEl = rc as Element;
        const rLocal = rEl.localName || rEl.nodeName.replace(/^.*:/, '');
        if (rLocal === 't') parts.push(rEl.textContent || '');
        else if (rLocal === 'tab') parts.push(' ');
        else if (rLocal === 'br') parts.push('\n');
      }
    } else if (local === 'hyperlink' || local === 'smartTag' || local === 'ins') {
      parts.push(extractParagraphText(el));
    }
  }
  return parts.join('');
}

/** 浏览器端解析 Word (.docx)：提取段落正文并自动把 Word 原生公式 (OMML) 转为 LaTeX。 */
export async function extractDocxText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const unzipped = unzipSync(buf, { filter: entry => entry.name === 'word/document.xml' && entry.originalSize <= 16 * 1024 * 1024 });
  const docEntry = unzipped['word/document.xml'];
  if (!docEntry) throw new Error('未能读取 Word 文档正文（请确认是标准 .docx 文件）');

  const xmlText = strFromU8(docEntry);
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Word 正文 XML 无法解析');
  const paragraphs = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => (el.localName || el.nodeName.replace(/^.*:/, '')) === 'p',
  );

  const lines: string[] = [];
  for (const p of paragraphs) {
    const line = extractParagraphText(p).trim();
    if (line) lines.push(line);
  }
  return lines.join('\n');
}

/** 浏览器端解析 PDF：优先提取文字层；若为扫描件或强制图像切题，则逐页渲染为 PNG 交由视觉切题管线。 */
export async function extractPdfDocument(
  file: File,
  opts: { forceImageMode?: boolean } = {},
): Promise<ExtractedDocument> {
  const pdfjs = await import('pdfjs-dist');
  const workerUrlMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  try {
    return await extractPdfPages(await task.promise, file, opts);
  } finally {
    await task.destroy();
  }
}

async function extractPdfPages(
  pdf: import('pdfjs-dist').PDFDocumentProxy,
  file: File,
  opts: { forceImageMode?: boolean },
): Promise<ExtractedDocument> {
  const maxPages = Math.min(pdf.numPages, 8);

  if (!opts.forceImageMode) {
    const pageTexts: string[] = [];
    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      for (const item of tc.items) {
        if (!('str' in item)) continue;
        const chunk = item.str;
        currentLine += chunk;
        if (item.hasEOL) {
          lines.push(currentLine.trim());
          currentLine = '';
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());
      pageTexts.push(lines.join('\n'));
    }
    const combined = pageTexts.join('\n\n').trim();
    if (combined.replace(/\s+/g, '').length >= 30) {
      return {
        kind: 'text',
        source_format: 'pdf',
        filename: file.name,
        text: combined,
        note: `已从文字版 PDF 提取前 ${maxPages} 页内容（共 ${pdf.numPages} 页）`,
      };
    }
  }

  // 扫描版 PDF 或老师强制使用视觉切题：将页面渲染为 PNG 图片
  const images: File[] = [];
  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      images.push(new File([blob], `${file.name.replace(/\.pdf$/i, '')}_p${i}.png`, { type: 'image/png' }));
    }
  }

  return {
    kind: 'images',
    source_format: 'pdf',
    filename: file.name,
    images,
    note: `检测到扫描版/公式图版 PDF，已将 ${images.length} 页转为高清图片进入自动切题`,
  };
}

/** 统一文件导入分发器：支持 .docx / .pdf / .md / .txt / .tex / 图片。 */
export async function extractAssignmentFile(
  file: File,
  opts: { forcePdfImage?: boolean } = {},
): Promise<ExtractedDocument> {
  const lower = file.name.toLowerCase();

  if (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(lower)) {
    return {
      kind: 'images',
      source_format: 'image',
      filename: file.name,
      images: [file],
      note: '已识别为作业照片，可进入整卷自动切题',
    };
  }

  if (lower.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const text = await extractDocxText(file);
    return {
      kind: 'text',
      source_format: 'docx',
      filename: file.name,
      text,
      note: '已解析 Word (.docx) 正文与原生公式',
    };
  }

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return await extractPdfDocument(file, { forceImageMode: opts.forcePdfImage });
  }

  if (/\.(md|txt|tex|markdown)$/i.test(lower) || file.type.startsWith('text/')) {
    const text = await file.text();
    return {
      kind: 'text',
      source_format: 'text',
      filename: file.name,
      text,
      note: '已读取电子文本文件',
    };
  }

  throw new Error('暂不支持该文件格式，请上传 Word (.docx)、PDF (.pdf)、Markdown/文本 (.md/.txt/.tex) 或图片');
}
