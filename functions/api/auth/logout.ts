import { clearSessionCookie, json, readSessionToken, sha256, type Handler } from '../../../server/lib';

export const onRequestPost: Handler = async ({ request, env }) => {
  const token = readSessionToken(request);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(request) });
};
