import { checkLatex } from '../tools/latex.mjs';
import { compileMathExpr } from '../tools/math.mjs';

function isValidSeg(seg, stepCount) {
  return Number.isInteger(seg) && seg >= 0 && seg < stepCount;
}

function isRangeTuple(arr) {
  return (
    Array.isArray(arr) &&
    arr.length === 2 &&
    typeof arr[0] === 'number' &&
    typeof arr[1] === 'number' &&
    Number.isFinite(arr[0]) &&
    Number.isFinite(arr[1]) &&
    arr[0] < arr[1]
  );
}

/**
 * 校验 exam-explainer 讲解页数据结构、LaTeX 语法及可视化配置。
 * 返回 { issues, textIssues, visualIssues }。
 */
export function validateExplainPage(page) {
  const textIssues = [];
  const visualIssues = [];

  if (!page || typeof page !== 'object') {
    textIssues.push('讲解结果不是有效对象');
    return { issues: [...textIssues], textIssues, visualIssues };
  }

  const steps = Array.isArray(page.steps) ? page.steps : [];
  if (steps.length === 0) {
    textIssues.push('讲解缺少步骤（steps 为空）');
  }

  textIssues.push(...checkLatex(page.stem || '', '题干'));
  textIssues.push(...checkLatex(page.ans || '', '最终答案'));
  steps.forEach((step, idx) => {
    textIssues.push(...checkLatex(step?.d || '', `第 ${idx + 1} 步`));
  });

  const visual = page.visual;
  if (visual) {
    const stepCount = steps.length;
    if (visual.note && visual.note.seg !== undefined && !isValidSeg(visual.note.seg, stepCount)) {
      visualIssues.push(`visual.note.seg (${visual.note.seg}) 超出步骤范围 [0, ${stepCount - 1}]`);
    }

    if (visual.kind === 'function') {
      if (!isRangeTuple(visual.xr)) visualIssues.push('function visual.xr 必须是 [xmin, xmax] 且 xmin < xmax');
      if (!isRangeTuple(visual.yr)) visualIssues.push('function visual.yr 必须是 [ymin, ymax] 且 ymin < ymax');

      if (!Array.isArray(visual.curves) || visual.curves.length === 0) {
        visualIssues.push('function visual.curves 必须是非空数组');
      }
      if (visual.points !== undefined && !Array.isArray(visual.points)) {
        visualIssues.push('function visual.points 必须是数组');
      }
      if (visual.vlines !== undefined && !Array.isArray(visual.vlines)) {
        visualIssues.push('function visual.vlines 必须是数组');
      }
      if (visual.hlines !== undefined && !Array.isArray(visual.hlines)) {
        visualIssues.push('function visual.hlines 必须是数组');
      }

      const curves = Array.isArray(visual.curves) ? visual.curves : [];
      const compiledCurves = [];
      const [xmin, xmax] = isRangeTuple(visual.xr) ? visual.xr : [-5, 5];
      const [ymin, ymax] = isRangeTuple(visual.yr) ? visual.yr : [-5, 5];
      const ySpan = Math.max(1e-6, ymax - ymin);

      curves.forEach((c, idx) => {
        if (!isValidSeg(c?.seg, stepCount)) {
          visualIssues.push(`curves[${idx}].seg (${c?.seg}) 超出步骤范围`);
        }
        let compiled;
        try {
          compiled = compileMathExpr(c?.expr);
        } catch (err) {
          visualIssues.push(`curves[${idx}].expr (${c?.expr}) 无法编译：${err instanceof Error ? err.message : String(err)}`);
          return;
        }
        compiledCurves.push(compiled);

        const sampleCount = 50;
        let finiteCount = 0;
        for (let i = 0; i < sampleCount; i++) {
          const x = xmin + ((xmax - xmin) * i) / (sampleCount - 1);
          try {
            const val = compiled.evaluate({ x });
            if (typeof val === 'number' && Number.isFinite(val)) finiteCount++;
          } catch {
            // 忽略奇点
          }
        }
        if (finiteCount / sampleCount < 0.6) {
          visualIssues.push(`curves[${idx}].expr (${c.expr}) 在区间 [${xmin}, ${xmax}] 有效采样点不足 60%`);
        }
      });

      const points = Array.isArray(visual.points) ? visual.points : [];
      points.forEach((p, idx) => {
        if (!isValidSeg(p?.seg, stepCount)) {
          visualIssues.push(`points[${idx}].seg (${p?.seg}) 超出步骤范围`);
        }
        if (p?.accent && compiledCurves.length > 0 && typeof p.x === 'number' && typeof p.y === 'number') {
          const tol = 0.05 * ySpan;
          const onAnyCurve = compiledCurves.some((compiled) => {
            try {
              const val = compiled.evaluate({ x: p.x });
              return typeof val === 'number' && Number.isFinite(val) && Math.abs(val - p.y) <= tol;
            } catch {
              return false;
            }
          });
          if (!onAnyCurve) {
            visualIssues.push(`accent 关键点 (${p.x}, ${p.y}) 不在任何已定义函数曲线上`);
          }
        }
      });

      (Array.isArray(visual.vlines) ? visual.vlines : []).forEach((v, idx) => {
        if (!isValidSeg(v?.seg, stepCount)) visualIssues.push(`vlines[${idx}].seg (${v?.seg}) 超出步骤范围`);
      });
      (Array.isArray(visual.hlines) ? visual.hlines : []).forEach((h, idx) => {
        if (!isValidSeg(h?.seg, stepCount)) visualIssues.push(`hlines[${idx}].seg (${h?.seg}) 超出步骤范围`);
      });
    } else if (visual.kind === 'numberline') {
      if (!isRangeTuple(visual.range)) visualIssues.push('numberline visual.range 必须是 [min, max] 且 min < max');
      if (!Array.isArray(visual.intervals) || visual.intervals.length === 0) {
        visualIssues.push('numberline visual.intervals 必须是非空数组');
      }
      if (visual.ticks !== undefined && !Array.isArray(visual.ticks)) {
        visualIssues.push('numberline visual.ticks 必须是数组');
      }
      const intervals = Array.isArray(visual.intervals) ? visual.intervals : [];
      intervals.forEach((iv, idx) => {
        if (!isValidSeg(iv?.seg, stepCount)) visualIssues.push(`intervals[${idx}].seg (${iv?.seg}) 超出步骤范围`);
        if (iv?.from !== null && (typeof iv?.from !== 'number' || !Number.isFinite(iv.from))) {
          visualIssues.push(`intervals[${idx}].from 必须是数字或 null`);
        }
        if (iv?.to !== null && (typeof iv?.to !== 'number' || !Number.isFinite(iv.to))) {
          visualIssues.push(`intervals[${idx}].to 必须是数字或 null`);
        }
      });
    } else {
      visualIssues.push(`不支持的 visual.kind：${String(visual.kind)}`);
    }
  }

  return {
    issues: [...textIssues, ...visualIssues],
    textIssues,
    visualIssues,
  };
}
