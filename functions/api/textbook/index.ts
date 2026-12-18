import { json, requireUser, type Handler } from '../../../server/lib';
import { searchTextbook } from '../../../server/textbook';

export const onRequestGet: Handler = async ({ request, env, data }) => {
  requireUser(data);
  const sp = new URL(request.url).searchParams;
  const q = sp.get('q') ?? '';
  const book = sp.get('book') ?? '';
  const sectionCode = sp.get('section') ?? '';
  const kpId = Number(sp.get('kp_id'));

  const items = await searchTextbook(env, {
    q,
    book,
    sectionCode,
    kpId: Number.isInteger(kpId) && kpId > 0 ? kpId : undefined,
    limit: 40,
  });

  return json({ items });
};
