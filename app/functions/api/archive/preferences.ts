import { json, readJson, requireUser, type Handler } from '../../../server/lib';
import { getPreferences, savePreferences } from '../../../server/archive';

export const onRequestGet: Handler = async ({ env, data }) => {
  const user = requireUser(data);
  return json({ preferences: await getPreferences(env, user.id) });
};

export const onRequestPut: Handler = async ({ request, env, data }) => {
  const user = requireUser(data);
  const body = (await readJson<{ explain_style?: unknown; daily_goal?: unknown }>(request)) ?? {};
  const preferences = await savePreferences(env, user.id, body);
  return json({ preferences });
};
