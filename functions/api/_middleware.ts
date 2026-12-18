import { error, userFromSession, type Handler } from '../../server/lib';

const PUBLIC = new Set(['/api/auth/login', '/api/auth/register']);

function isLocalRequest(request: Request): boolean {
  const host = new URL(request.url).hostname;
  return host === '127.0.0.1' || host === 'localhost';
}

export const onRequest: Handler = async ({ request, env, data, next }) => {
  const path = new URL(request.url).pathname;
  try {
    if (PUBLIC.has(path)) return await next();
    if (path.startsWith('/api/agent/')) {
      const auth = request.headers.get('authorization') ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      const expected = env.AGENT_TOKEN || (isLocalRequest(request) ? 'local' : '');
      if (!expected || token !== expected) return error('任务代理认证失败', 401);
      return await next();
    }
    const user = await userFromSession(env, request);
    if (!user) return error('请先登录', 401);
    data.user = user;
    return await next();
  } catch (e) {
    console.error(e);
    return error('服务器出错了，请稍后再试', 500);
  }
};
