import { json, type Handler } from '../../server/lib';
import { listKnowledgePoints } from '../../server/mistakes';

export const onRequestGet: Handler = async ({ env }) => {
  return json({ items: await listKnowledgePoints(env) });
};
