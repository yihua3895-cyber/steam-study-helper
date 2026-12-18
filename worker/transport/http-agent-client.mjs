export class JobLostError extends Error {
  constructor(message = '任务已不在处理中（可能已超时或被取消）') {
    super(message);
    this.name = 'JobLostError';
  }
}

export function createHttpAgentClient({ appUrl, token, timeoutMs = 15_000 }) {
  const baseUrl = appUrl.replace(/\/$/, '');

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
      return data.job ?? null;
    },

    async reportProgress(jobId, { stage, progress, log }) {
      let res;
      try {
        res = await request(`/jobs/${jobId}/progress`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ stage, progress, log }),
        });
      } catch (err) {
        console.error(`[worker] 上报进度失败（任务 #${jobId}）：${err instanceof Error ? err.message : String(err)}`);
        return;
      }
      if (res.status === 409) {
        throw new JobLostError(`任务 #${jobId} 已失去所有权（HTTP 409）`);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error(`[worker] 上报进度返回 HTTP ${res.status}（任务 #${jobId}）：${detail.slice(0, 160)}`);
      }
    },

    async finish(jobId, { status, result = '', error = '', outputs }) {
      const body = { status, result, error };
      if (outputs !== undefined) body.outputs = outputs;
      const res = await request(`/jobs/${jobId}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 409) {
        throw new JobLostError(`回传任务 #${jobId} 被拒绝（HTTP 409）`);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`回传任务失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
    },

    async getImage(jobId, imageId) {
      const res = await request(`/jobs/${jobId}/images/${imageId}`);
      if (res.status === 409) {
        throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      }
      if (!res.ok) {
        throw new Error(`读取图片 #${imageId} 失败：HTTP ${res.status}`);
      }
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      const buffer = Buffer.from(await res.arrayBuffer());
      return { buffer, contentType };
    },

    async getPaperPage(jobId, pageId) {
      const res = await request(`/jobs/${jobId}/pages/${pageId}`);
      if (res.status === 409) {
        throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      }
      if (!res.ok) {
        throw new Error(`读取试卷页 #${pageId} 失败：HTTP ${res.status}`);
      }
      const contentType = res.headers.get('content-type') || 'image/jpeg';
      const buffer = Buffer.from(await res.arrayBuffer());
      return { buffer, contentType };
    },

    async uploadNormalizedPage(jobId, pageId, { buffer, rotation = 0, width = 0, height = 0 }) {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'image/jpeg' }), `page_${pageId}.jpg`);
      form.append('rotation', String(rotation));
      form.append('width', String(width));
      form.append('height', String(height));
      const res = await request(`/jobs/${jobId}/pages/${pageId}/normalized`, {
        method: 'PUT',
        body: form,
      });
      if (res.status === 409) throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`上传摆正页 #${pageId} 失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
    },

    async uploadCandidate(jobId, { buffer, meta }) {
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'image/jpeg' }), 'crop.jpg');
      form.append('meta', JSON.stringify(meta));
      const res = await request(`/jobs/${jobId}/candidates`, {
        method: 'POST',
        body: form,
      });
      if (res.status === 409) throw new JobLostError(`任务 #${jobId} 已不在处理中`);
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(`上传候选题失败：HTTP ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ''}`);
      }
      return res.json();
    },
  };
}
