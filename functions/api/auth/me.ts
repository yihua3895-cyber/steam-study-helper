import { json, requireUser, type Handler } from '../../../server/lib';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const profile = await env.DB.prepare('SELECT nickname FROM profiles WHERE user_id = ?')
    .bind(user.id)
    .first<{ nickname: string }>();
  return json({ user: { ...user, nickname: profile?.nickname || user.username } });
};
