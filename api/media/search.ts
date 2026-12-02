import {
  resolveMediaSearch,
  type MediaMode,
} from '../_lib/mediaCatalog.js';

interface ReqLike {
  method?: string;
  query?: {
    mode?: unknown;
    q?: unknown;
  };
  body?: {
    mode?: unknown;
    query?: unknown;
    orderedQueue?: unknown;
  };
}

interface ResLike {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const rawMode =
      req.method === 'GET' ? req.query?.mode : req.body?.mode;
    const mode: MediaMode =
      rawMode === 'radio' || rawMode === 'tv' || rawMode === 'music'
        ? rawMode
        : 'music';

    const rawQuery =
      req.method === 'GET' ? req.query?.q : req.body?.query;
    const query =
      typeof rawQuery === 'string' ? rawQuery.trim().slice(0, 200) : '';

    const rawQueue = req.body?.orderedQueue;
    const orderedQueue = Array.isArray(rawQueue)
      ? rawQueue
          .filter((item): item is string => typeof item === 'string')
          .map((s) => s.trim().slice(0, 120))
          .filter(Boolean)
          .slice(0, 10)
      : undefined;

    const result = await resolveMediaSearch({
      mode,
      query,
      orderedQueue,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Media search error:', error);
    return res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Erro ao buscar rádios, músicas ou canais de TV.',
    });
  }
}
