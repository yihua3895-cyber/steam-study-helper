import { error, userFromSession, type Handler } from '../../server/lib';

const PUBLIC = new Set(['/api/auth/login', '/api/auth/register']);

export const onRequest: Handler = async ({ request, env, data, next }) => {
  const path = new URL(request.url).pathname;
  try {
    if (PUBLIC.has(path)) return await next();
    const user = await userFromSession(env, request);
    if (!user) return error('请先登录', 401);
    data.user = user;
    return await next();
  } catch (e) {
    console.error(e);
    return error('服务器出错了，请稍后再试', 500);
  }
};
