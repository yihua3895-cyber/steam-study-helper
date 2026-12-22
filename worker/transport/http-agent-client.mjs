export class JobLostError extends Error {
  constructor(message = '任务已不在处理中（可能已超时或被取消）') {
    super(message);
    this.name = 'JobLostError';
  }
}

export function createHttpAgentClient({ appUrl, token, timeoutMs = 15_000 }) {
  const baseUrl = appUrl.replace(/\/$/, '');
  const claimTokens = new Map();

  function tokenHeaders(jobId, explicitToken) {
    const claimToken = explicitToken ?? claimTokens.get(jobId);
    return claimToken ? { 'x-claim-token': claimToken } : {};
  }

  async function request(path, init = {}) {
    return fetch(`${baseUrl}/api/agent${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.headers || {}),
      },
    });
  }

  return {
    async nextJob() {
      const res = await request('/next');
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`领取任务失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
      const data = await res.json();
      const job = data.job ?? null;
      if (job?.id && job.claim_token) {
        claimTokens.set(job.id, job.claim_token);
      }
      return job;
    },

    async reportProgress(jobId, { stage, progress, log, claimToken }) {
      let res;
      try {
        res = await request(`/jobs/${jobId}/progress`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...tokenHeaders(jobId, claimToken) },
          body: JSON.stringify({ stage, progress, log }),
        });
      } catch (err) {
        console.error(`[worker] 上报进度失败（任务 #${jobId}）：${err instanceof Error ? err.message : String(err)}`);
        return;
      }
      if (res.status === 409) {
        claimTokens.delete(jobId);
        throw new JobLostError(`任务 #${jobId} 已失去所有权（HTTP 409）`);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error(`[worker] 上报进度返回 HTTP ${res.status}（任务 #${jobId}）：${detail.slice(0, 160)}`);
      }
    },

    async finish(jobId, { status, result = '', error = '', outputs, claimToken }) {
      const body = { status, result, error };
      if (outputs !== undefined) body.outputs = outputs;
      const res = await request(`/jobs/${jobId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...tokenHeaders(jobId, claimToken) },
        body: JSON.stringify(body),
      });
      if (res.status === 409) {
        claimTokens.delete(jobId);
        throw new JobLostError(`回传任务 #${jobId} 被拒绝（HTTP 409）`);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`回传任务失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
      claimTokens.delete(jobId);
    },

    async getImage(jobId, imageId, claimToken) {
      const res = await request(`/jobs/${jobId}/images/${imageId}`, {
        headers: tokenHeaders(jobId, claimToken),
      });
      if (res.status === 409) {
        claimTokens.delete(jobId);
        throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      }
      if (!res.ok) {
        throw new Error(`读取图片 #${imageId} 失败：HTTP ${res.status}`);
      }
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      const buffer = Buffer.from(await res.arrayBuffer());
      return { buffer, contentType };
    },

    async getPaperPage(jobId, pageId, claimToken) {
      const res = await request(`/jobs/${jobId}/pages/${pageId}`, {
        headers: tokenHeaders(jobId, claimToken),
      });
      if (res.status === 409) {
        claimTokens.delete(jobId);
        throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      }
      if (!res.ok) {
        throw new Error(`读取试卷页 #${pageId} 失败：HTTP ${res.status}`);
      }
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      const buffer = Buffer.from(await res.arrayBuffer());
      return { buffer, contentType };
    },

    async uploadNormalizedPage(jobId, pageId, { buffer, rotation = 0, width = 0, height = 0, claimToken }) {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'image/jpeg' }), `page_${pageId}.jpg`);
      form.append('rotation', String(rotation));
      form.append('width', String(width));
      form.append('height', String(height));
      const res = await request(`/jobs/${jobId}/pages/${pageId}/normalized`, {
        method: 'PUT',
        headers: tokenHeaders(jobId, claimToken),
        body: form,
      });
      if (res.status === 409) {
        claimTokens.delete(jobId);
        throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`上传摆正页 #${pageId} 失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
    },

    async uploadCandidate(jobId, { buffer, parentBuffer, meta, claimToken }) {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'image/jpeg' }), 'crop.jpg');
      if (parentBuffer) {
        form.append('parent_file', new Blob([parentBuffer], { type: 'image/jpeg' }), 'parent.jpg');
      }
      form.append('meta', JSON.stringify(meta));
      const res = await request(`/jobs/${jobId}/candidates`, {
        method: 'POST',
        headers: tokenHeaders(jobId, claimToken),
        body: form,
      });
      if (res.status === 409) {
        claimTokens.delete(jobId);
        throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`上传候选题失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
      return res.json();
    },
  };
}
