import { json, type Handler } from '../../server/lib';

export const onRequestGet: Handler = async ({ env }) => {
  const { results } = await env.DB.prepare('SELECT id, chapter, name FROM knowledge_points ORDER BY id').all();
  return json({ items: results });
};
