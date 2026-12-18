import { json, requireUser, type Handler } from '../../../server/lib';
import { buildArchiveSummary } from '../../../server/archive';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  const summary = await buildArchiveSummary(env, user.id);
  return json(summary);
};
