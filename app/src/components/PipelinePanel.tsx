import type { AiJob, PipelineState } from '../api';

export const STAGE_LABEL: Record<string, string> = {
  preprocess: '预处理图片',
  transcribe: '识别题干',
  solve: '解题验算',
  explain: '生成讲解',
  validate: '校验讲解',
};

const STEPS = ['识别题干', '核对题干', '解题验算', '生成讲解', '完成'] as const;

function currentStepIndex(pipelineState: PipelineState, job: AiJob | null): number {
  if (pipelineState === 'transcribing') return 0;
  if (pipelineState === 'needs_review') return 1;
  if (pipelineState === 'solving') {
    if (job?.stage === 'explain' || job?.stage === 'validate') return 3;
    return 2;
  }
  if (pipelineState === 'ready') return 4;
  return 0;
}

export function PipelinePanel({ pipelineState, job }: { pipelineState: PipelineState; job: AiJob | null }) {
  const activeIdx = currentStepIndex(pipelineState, job);
  const progress =
    typeof job?.progress === 'number' && job.progress > 0
      ? Math.min(100, job.progress)
      : job?.status === 'pending'
        ? 5
        : 12;

  const statusText =
    job?.status === 'pending'
      ? '等待本地 worker 领取…'
      : job?.stage && STAGE_LABEL[job.stage]
        ? `当前阶段：${STAGE_LABEL[job.stage]}`
        : pipelineState === 'transcribing'
          ? '正在识别题目照片…'
          : '正在解题并生成互动讲解…';

  return (
    <section className="card pipeline-panel stack">
      <div className="row">
        <h2 className="title-md">{pipelineState === 'transcribing' ? 'Agent 正在识别题目' : 'Agent 正在解题与生成讲解'}</h2>
        <span className="spacer" />
        <span className="caption">{progress}%</span>
      </div>

      <div className="pipeline-steps" role="list">
        {STEPS.map((label, idx) => {
          const state = idx < activeIdx ? 'done' : idx === activeIdx ? 'active' : 'todo';
          return (
            <div key={label} role="listitem" className={`pipeline-step ${state}`}>
              <span className="pipeline-step-dot">{idx < activeIdx ? '✓' : idx + 1}</span>
              <span>{label}</span>
            </div>
          );
        })}
      </div>

      <div className="pipeline-bar" aria-label="任务进度">
        <div className="pipeline-bar-fill" style={{ width: `${progress}%` }} />
      </div>

      <p className="muted body-sm" style={{ margin: 0 }}>
        {statusText}（完成后页面会自动更新，请确保本地 <code>npm run ai:worker</code> 已启动）
      </p>
    </section>
  );
}
