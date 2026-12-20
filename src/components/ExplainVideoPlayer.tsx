import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExplainStep, ExplainVisual } from '../api';
import { compileMathExpr } from '../mathEval';
import { computePlayAction, locateSegment } from './explainPlayerLogic';

const W = 960;
const H = 600;
const DEFAULT_DUR = 5.5;

interface ThemeColors {
  ground: string;
  main: string;
  muted: string;
  dim: string;
  grid: string;
  axis: string;
  accent: string;
  pill: string;
  fill: string;
}

function readThemeColors(el: HTMLElement | null): ThemeColors {
  const cs = getComputedStyle(el ?? document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    ground: v('--v-ground', '#faf9f5'),
    main: v('--v-main', '#141413'),
    muted: v('--v-muted', '#6c6a64'),
    dim: v('--v-dim', '#c9c2b6'),
    grid: v('--v-grid', '#ebe6df'),
    axis: v('--v-axis', '#8e8b82'),
    accent: v('--v-accent', '#c06a4e'),
    pill: v('--v-pill', 'rgba(20,20,19,.06)'),
    fill: v('--v-fill', 'rgba(204,120,92,.32)'),
  };
}

function easeOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function formatSec(s: number): string {
  const sec = Math.max(0, Math.floor(s));
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function drawTextPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { size?: number; color: string; align?: CanvasTextAlign; weight?: string; bg?: string },
) {
  const size = opts.size ?? 22;
  ctx.save();
  ctx.font = `${opts.weight ?? '500'} ${size}px Inter, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = 'middle';
  if (opts.bg) {
    const metrics = ctx.measureText(text);
    const padX = 14;
    const padY = 8;
    const bw = metrics.width + padX * 2;
    const bh = size + padY * 2;
    const bx = ctx.textAlign === 'center' ? x - bw / 2 : ctx.textAlign === 'right' ? x - bw : x;
    const by = y - bh / 2;
    ctx.fillStyle = opts.bg;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 999);
    ctx.fill();
  }
  ctx.fillStyle = opts.color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawVisualFrame(
  ctx: CanvasRenderingContext2D,
  visual: ExplainVisual,
  C: ThemeColors,
  segIndex: number,
  segSec: number,
  compiledCurves: (((x: number) => number) | null)[],
) {
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W, H);

  const k = (seg: number, from = 0, len = 1.1) => {
    if (segIndex > seg) return 1;
    if (segIndex < seg) return 0;
    return easeOut((segSec - from) / Math.max(0.05, len));
  };

  if (visual.kind === 'numberline') {
    if (!Array.isArray(visual.range) || visual.range.length !== 2) return;
    const [xmin, xmax] = visual.range;
    const span = Math.max(1e-6, xmax - xmin);
    const px0 = 96;
    const px1 = W - 96;
    const y0 = 370;
    const toX = (v: number) => px0 + ((v - xmin) / span) * (px1 - px0);

    // 数轴主线
    const axisAlpha = k(0, 0, 0.7);
    ctx.save();
    ctx.globalAlpha = axisAlpha;
    ctx.strokeStyle = C.axis;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px0 - 20, y0);
    ctx.lineTo(px1 + 24, y0);
    ctx.stroke();
    // 箭头
    ctx.beginPath();
    ctx.moveTo(px1 + 14, y0 - 7);
    ctx.lineTo(px1 + 26, y0);
    ctx.lineTo(px1 + 14, y0 + 7);
    ctx.stroke();

    // 刻度
    const ticks =
      visual.ticks && visual.ticks.length > 0
        ? visual.ticks
        : Array.from({ length: Math.min(13, Math.floor(xmax - xmin) + 1) }, (_, idx) => Math.round(xmin + idx));
    ctx.font = '500 18px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const tv of ticks) {
      if (tv < xmin || tv > xmax) continue;
      const tx = toX(tv);
      ctx.strokeStyle = C.axis;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, y0 - 7);
      ctx.lineTo(tx, y0 + 7);
      ctx.stroke();
      ctx.fillStyle = C.muted;
      ctx.fillText(String(tv), tx, y0 + 14);
    }
    ctx.restore();

    // 区间条
    const intervals = Array.isArray(visual.intervals) ? visual.intervals : [];
    for (const iv of intervals) {
      const p = k(iv.seg, 0.2, 1.2);
      if (p <= 0) continue;
      const xStart = iv.from === null || iv.left === 'inf' ? px0 - 12 : toX(iv.from);
      const xEnd = iv.to === null || iv.right === 'inf' ? px1 + 12 : toX(iv.to);
      const curEnd = xStart + (xEnd - xStart) * p;
      const ry = y0 + iv.row;
      const color = iv.accent ? C.accent : C.main;

      ctx.save();
      ctx.globalAlpha = Math.min(1, p * 1.4);
      // 阴影填充
      ctx.fillStyle = iv.accent ? C.fill : C.pill;
      ctx.fillRect(Math.min(xStart, curEnd), ry, Math.abs(curEnd - xStart), Math.abs(iv.row));

      // 折线框
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      if (iv.left !== 'inf') {
        ctx.moveTo(xStart, y0);
        ctx.lineTo(xStart, ry);
      } else {
        ctx.moveTo(xStart, ry);
      }
      ctx.lineTo(curEnd, ry);
      if (iv.right !== 'inf' && p > 0.92) {
        ctx.lineTo(xEnd, y0);
      }
      ctx.stroke();

      // 端点圆点
      const drawEnd = (ex: number, kind: 'open' | 'closed' | 'inf') => {
        if (kind === 'inf') return;
        ctx.beginPath();
        ctx.arc(ex, y0, 7, 0, Math.PI * 2);
        if (kind === 'closed') {
          ctx.fillStyle = color;
          ctx.fill();
        } else {
          ctx.fillStyle = C.ground;
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      };
      drawEnd(xStart, iv.left);
      if (p > 0.9) drawEnd(xEnd, iv.right);

      // 标签
      if (iv.label && p > 0.4) {
        drawTextPill(ctx, iv.label, (xStart + xEnd) / 2, ry - 26, {
          size: 19,
          color,
          bg: C.pill,
        });
      }
      ctx.restore();
    }

    if (visual.note) {
      const np = k(visual.note.seg, 0.4, 0.8);
      if (np > 0) {
        ctx.save();
        ctx.globalAlpha = np;
        drawTextPill(ctx, visual.note.text, W / 2, 62, {
          size: 22,
          color: C.accent,
          bg: C.pill,
          weight: '600',
        });
        ctx.restore();
      }
    }
    return;
  }

  // function 坐标系可视化
  if (!Array.isArray(visual.xr) || visual.xr.length !== 2 || !Array.isArray(visual.yr) || visual.yr.length !== 2) return;
  const [xmin, xmax] = visual.xr;
  const [ymin, ymax] = visual.yr;
  const box = { x: 100, y: 90, w: W - 180, h: H - 170 };
  const toX = (x: number) => box.x + ((x - xmin) / Math.max(1e-6, xmax - xmin)) * box.w;
  const toY = (y: number) => box.y + box.h - ((y - ymin) / Math.max(1e-6, ymax - ymin)) * box.h;

  const axisP = k(0, 0, 0.7);
  ctx.save();
  ctx.globalAlpha = axisP;

  // 网格
  ctx.strokeStyle = C.grid;
  ctx.lineWidth = 1;
  const xStep = Math.max(1, Math.round((xmax - xmin) / 8));
  const yStep = Math.max(1, Math.round((ymax - ymin) / 6));
  for (let x = Math.ceil(xmin / xStep) * xStep; x <= xmax; x += xStep) {
    const px = toX(x);
    ctx.beginPath();
    ctx.moveTo(px, box.y);
    ctx.lineTo(px, box.y + box.h);
    ctx.stroke();
  }
  for (let y = Math.ceil(ymin / yStep) * yStep; y <= ymax; y += yStep) {
    const py = toY(y);
    ctx.beginPath();
    ctx.moveTo(box.x, py);
    ctx.lineTo(box.x + box.w, py);
    ctx.stroke();
  }

  // 坐标轴
  ctx.strokeStyle = C.axis;
  ctx.lineWidth = 2;
  const axisY = ymin <= 0 && ymax >= 0 ? toY(0) : box.y + box.h;
  const axisX = xmin <= 0 && xmax >= 0 ? toX(0) : box.x;
  ctx.beginPath();
  ctx.moveTo(box.x, axisY);
  ctx.lineTo(box.x + box.w + 18, axisY);
  ctx.moveTo(axisX, box.y + box.h);
  ctx.lineTo(axisX, box.y - 18);
  ctx.stroke();

  // 轴名
  ctx.fillStyle = C.muted;
  ctx.font = '500 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(visual.xl || 'x', box.x + box.w + 26, axisY);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(visual.yl || 'y', axisX, box.y - 24);
  ctx.restore();

  // 竖/横辅助虚线
  for (const vl of visual.vlines ?? []) {
    const p = k(vl.seg, 0.2, 0.8);
    if (p <= 0) continue;
    const px = toX(vl.x);
    ctx.save();
    ctx.globalAlpha = p;
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = C.dim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, box.y);
    ctx.lineTo(px, box.y + box.h);
    ctx.stroke();
    ctx.setLineDash([]);
    if (vl.label) drawTextPill(ctx, vl.label, px, box.y + 18, { size: 17, color: C.muted, bg: C.pill });
    ctx.restore();
  }
  for (const hl of visual.hlines ?? []) {
    const p = k(hl.seg, 0.2, 0.8);
    if (p <= 0) continue;
    const py = toY(hl.y);
    ctx.save();
    ctx.globalAlpha = p;
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = C.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(box.x, py);
    ctx.lineTo(box.x + box.w, py);
    ctx.stroke();
    ctx.setLineDash([]);
    if (hl.label) drawTextPill(ctx, hl.label, box.x + box.w - 40, py - 20, { size: 17, color: C.accent, bg: C.pill });
    ctx.restore();
  }

  // 函数曲线
  const curves = Array.isArray(visual.curves) ? visual.curves : [];
  curves.forEach((curve, idx) => {
    const fn = compiledCurves[idx];
    const p = k(curve.seg, 0.15, 1.4);
    if (!fn || p <= 0) return;
    const samples = 260;
    const maxSample = Math.floor(samples * p);
    ctx.save();
    ctx.strokeStyle = curve.accent ? C.accent : C.main;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    let drawing = false;
    let lastX = box.x;
    let lastY = box.y;
    for (let s = 0; s <= maxSample; s++) {
      const xv = xmin + ((xmax - xmin) * s) / samples;
      const yv = fn(xv);
      if (!Number.isFinite(yv) || yv < ymin - (ymax - ymin) * 0.4 || yv > ymax + (ymax - ymin) * 0.4) {
        drawing = false;
        continue;
      }
      const px = toX(xv);
      const py = toY(yv);
      if (!drawing) {
        ctx.moveTo(px, py);
        drawing = true;
      } else {
        ctx.lineTo(px, py);
      }
      lastX = px;
      lastY = py;
    }
    ctx.stroke();
    if (curve.label && p > 0.7) {
      drawTextPill(ctx, curve.label, Math.min(box.x + box.w - 50, Math.max(box.x + 60, lastX)), Math.max(box.y + 24, lastY - 24), {
        size: 18,
        color: curve.accent ? C.accent : C.main,
        bg: C.pill,
      });
    }
    ctx.restore();
  });

  // 关键点
  for (const pt of visual.points ?? []) {
    const p = k(pt.seg, 0.3, 0.7);
    if (p <= 0) continue;
    const px = toX(pt.x);
    const py = toY(pt.y);
    const color = pt.accent ? C.accent : C.main;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    if (pt.open) {
      ctx.fillStyle = C.ground;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
    if (pt.label) {
      drawTextPill(ctx, pt.label, px, py - 26, { size: 17, color, bg: C.pill });
    }
    ctx.restore();
  }

  if (visual.note) {
    const np = k(visual.note.seg, 0.4, 0.8);
    if (np > 0) {
      ctx.save();
      ctx.globalAlpha = np;
      drawTextPill(ctx, visual.note.text, W / 2, 42, {
        size: 21,
        color: C.accent,
        bg: C.pill,
        weight: '600',
      });
      ctx.restore();
    }
  }
}

export function ExplainVideoPlayer(props: {
  visual: ExplainVisual;
  steps: ExplainStep[];
  activeStep: number;
  onStepChange: (index: number) => void;
  themeKey: string;
}) {
  const { visual, steps, activeStep, onStepChange, themeKey } = props;
  const segs = useMemo(
    () =>
      steps.map((s) => ({
        dur: s.dur ?? DEFAULT_DUR,
        cap: s.cap || s.t,
      })),
    [steps],
  );

  const offsets = useMemo(() => {
    const arr: number[] = [];
    let acc = 0;
    for (const s of segs) {
      arr.push(acc);
      acc += s.dur;
    }
    return { starts: arr, total: acc };
  }, [segs]);

  const compiledCurves = useMemo(() => {
    if (visual.kind !== 'function' || !Array.isArray(visual.curves)) return [];
    return visual.curves.map((c) => (c && typeof c.expr === 'string' ? compileMathExpr(c.expr) : null));
  }, [visual]);

  // 初始停在第 1 段末的预览帧（不自动播放）
  const [time, setTime] = useState(() => Math.max(0, (segs[0]?.dur ?? DEFAULT_DUR) - 0.001));
  const [playing, setPlaying] = useState(false);
  const [everPlayed, setEverPlayed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const playTargetEndRef = useRef<number>(segs[0]?.dur ?? DEFAULT_DUR);
  const timeRef = useRef(time);
  timeRef.current = time;

  const locate = useCallback(
    (t: number) => locateSegment(t, segs, offsets, DEFAULT_DUR),
    [segs, offsets],
  );

  // 外部点击步骤列表时，跳到该段开头并播放这一段
  const lastExternalStep = useRef(activeStep);
  useEffect(() => {
    if (activeStep !== lastExternalStep.current) {
      lastExternalStep.current = activeStep;
      const start = offsets.starts[activeStep] ?? 0;
      const end = start + (segs[activeStep]?.dur ?? DEFAULT_DUR);
      playTargetEndRef.current = end;
      setTime(start);
      setEverPlayed(true);
      setPlaying(true);
    }
  }, [activeStep, offsets, segs]);

  // 动画主循环
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const nextT = timeRef.current + dt;
      const stopAt = playTargetEndRef.current - 0.001;
      if (nextT >= stopAt) {
        setTime(stopAt);
        setPlaying(false);
        return;
      }
      setTime(nextT);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // 绘制画布
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colors = readThemeColors(stageRef.current);
    const { seg, sec } = locate(time);
    drawVisualFrame(ctx, visual, colors, seg, sec, compiledCurves);
  }, [time, visual, compiledCurves, locate, themeKey]);

  const togglePlay = useCallback(() => {
    const next = computePlayAction({
      playing,
      everPlayed,
      time: timeRef.current,
      segs,
      offsets,
    });
    if (next.action === 'pause') {
      setPlaying(false);
      return;
    }
    setEverPlayed(true);
    playTargetEndRef.current = next.targetEnd;
    if (next.stepChanged) {
      lastExternalStep.current = next.seg;
      onStepChange(next.seg);
    }
    setTime(next.startTime);
    setPlaying(true);
  }, [playing, everPlayed, segs, offsets, onStepChange]);

  // 键盘快捷键：Space 播放/暂停，← → 切换步骤
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        const next = Math.min(segs.length - 1, activeStep + 1);
        if (next !== activeStep) onStepChange(next);
      } else if (e.key === 'ArrowLeft') {
        const prev = Math.max(0, activeStep - 1);
        if (prev !== activeStep) onStepChange(prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, activeStep, segs.length, onStepChange]);

  const loc = locate(time);
  const atEnd = everPlayed && !playing && time >= loc.end - 0.05;
  const isLast = loc.seg === segs.length - 1;
  const caption = atEnd
    ? isLast
      ? `${segs[loc.seg].cap} · 讲解结束`
      : `${segs[loc.seg].cap} · 点「下一步」继续`
    : segs[loc.seg].cap;

  return (
    <div className="ex-media" ref={stageRef}>
      <div className="ex-stage">
        <canvas ref={canvasRef} onClick={togglePlay} aria-label="2D 讲解短片画布" />
        {!playing && !everPlayed && (
          <button type="button" className="ex-big-play" onClick={togglePlay} aria-label="播放讲解短片">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5v14l11-7z" />
            </svg>
          </button>
        )}
      </div>

      <p className="ex-vcap">{caption}</p>

      <div className="ex-vbar">
        <button
          type="button"
          className="ex-icon-btn"
          onClick={togglePlay}
          aria-label={playing ? '暂停' : '播放'}
          data-state={playing ? 'pause' : 'play'}
        >
          {playing ? (
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <div className="ex-scrubwrap">
          <input
            type="range"
            className="ex-scrub"
            min={0}
            max={offsets.total}
            step={0.05}
            value={time}
            aria-label="播放进度"
            onChange={(e) => {
              const v = Number(e.target.value);
              setPlaying(false);
              setEverPlayed(true);
              setTime(v);
              const target = locate(v).seg;
              if (target !== activeStep) {
                lastExternalStep.current = target;
                onStepChange(target);
              }
            }}
          />
          <div className="ex-ticks" aria-hidden="true">
            {offsets.starts.slice(1).map((st, idx) => (
              <i key={idx} style={{ left: `${(st / offsets.total) * 100}%` }} />
            ))}
          </div>
        </div>

        <span className="ex-vtime">
          {formatSec(time)} / {formatSec(offsets.total)}
        </span>
      </div>
    </div>
  );
}
