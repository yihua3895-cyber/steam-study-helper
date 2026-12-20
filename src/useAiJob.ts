import { useCallback, useEffect, useState } from 'react';
import { api, type AiJob, type AiJobKind } from './api';
import { computePollBackoffMs } from './pollBackoff';

export const isActiveJob = (job: AiJob | null) => job?.status === 'pending' || job?.status === 'processing';

/** 读取某道错题最近一次指定类型的任务，任务未结束时自动轮询。 */
export function useAiJob(mistakeId: number | undefined, kind: AiJobKind) {
  const [job, setJob] = useState<AiJob | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pollErrors, setPollErrors] = useState(0);
  const [pollTick, setPollTick] = useState(0);

  const refresh = useCallback(async () => {
    if (!mistakeId || !Number.isInteger(mistakeId)) return null;
    try {
      const r = await api<{ job: AiJob | null }>(`/jobs?mistake_id=${mistakeId}&kind=${kind}`);
      setJob(r.job);
      setError('');
      return r.job;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, [mistakeId, kind]);

  useEffect(() => {
    setJob(null);
    setError('');
    if (!mistakeId || !Number.isInteger(mistakeId)) return;
    let cancelled = false;
    api<{ job: AiJob | null }>(`/jobs?mistake_id=${mistakeId}&kind=${kind}`).then(
      (r) => !cancelled && setJob(r.job),
      (e) => !cancelled && setError((e as Error).message),
    );
    return () => {
      cancelled = true;
    };
  }, [mistakeId, kind]);

  useEffect(() => {
    if (!job || !isActiveJob(job)) return;
    const delay = computePollBackoffMs(1200, pollErrors);
    if (delay === null) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const r = await api<{ job: AiJob }>(`/jobs/${job.id}`);
        if (cancelled) return;
        setJob(r.job);
        setError('');
        setPollErrors(0);
      } catch (e) {
        if (cancelled) return;
        setError((e as Error).message);
        setPollErrors((n) => n + 1);
      } finally {
        if (!cancelled) setPollTick((n) => n + 1);
      }
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [job, pollErrors, pollTick]);

  const start = useCallback(
    async (targetId = mistakeId) => {
      setBusy(true);
      setError('');
      try {
        const r = await api<{ job: AiJob }>('/jobs', { method: 'POST', json: { mistake_id: targetId, kind } });
        setJob(r.job);
        return r.job;
      } catch (e) {
        setError((e as Error).message);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [mistakeId, kind],
  );

  return { job, error, busy, start, refresh, setJob };
}
