export interface PlayerSegment {
  dur: number;
  cap: string;
}

export interface PlayerOffsets {
  starts: number[];
  total: number;
}

export function locateSegment(
  time: number,
  segs: PlayerSegment[],
  offsets: PlayerOffsets,
  defaultDur = 5.5,
): { seg: number; sec: number; end: number } {
  for (let i = 0; i < segs.length; i++) {
    const end = offsets.starts[i] + segs[i].dur;
    if (time < end || i === segs.length - 1) {
      return { seg: i, sec: Math.max(0, time - offsets.starts[i]), end };
    }
  }
  return { seg: 0, sec: 0, end: segs[0]?.dur ?? defaultDur };
}

export type PlayAction =
  | { action: 'pause' }
  | { action: 'play'; seg: number; startTime: number; targetEnd: number; stepChanged: boolean };

/**
 * 计算点击播放/暂停后的状态迁移（B30）：
 * - 首次播放（!everPlayed）始终从第 0 秒、第 1 段开始，不把初始预览帧误判为已播完；
 * - 已经播放过后再点击：若位于当前段末则进入下一段（末段则回到第 0 段），否则从当前位置继续播至本段末。
 */
export function computePlayAction(params: {
  playing: boolean;
  everPlayed: boolean;
  time: number;
  segs: PlayerSegment[];
  offsets: PlayerOffsets;
}): PlayAction {
  const { playing, everPlayed, time, segs, offsets } = params;
  if (playing) return { action: 'pause' };
  if (segs.length === 0) {
    return { action: 'play', seg: 0, startTime: 0, targetEnd: 0, stepChanged: false };
  }

  if (!everPlayed) {
    return {
      action: 'play',
      seg: 0,
      startTime: 0,
      targetEnd: segs[0].dur,
      stepChanged: true,
    };
  }

  const { seg, end } = locateSegment(time, segs, offsets);
  const atSegEnd = time >= end - 0.05;
  if (atSegEnd) {
    const nextSeg = seg + 1 < segs.length ? seg + 1 : 0;
    const start = offsets.starts[nextSeg] ?? 0;
    return {
      action: 'play',
      seg: nextSeg,
      startTime: start,
      targetEnd: start + segs[nextSeg].dur,
      stepChanged: true,
    };
  }

  return {
    action: 'play',
    seg,
    startTime: time,
    targetEnd: end,
    stepChanged: false,
  };
}
