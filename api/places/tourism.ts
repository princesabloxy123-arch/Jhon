import { discoverTouristSpots } from '../_lib/placesAndImages.js';

interface ReqLike {
  method?: string;
  body?: {
    query?: unknown;
    lat?: unknown;
    lng?: unknown;
    cycle?: unknown;
  };
}

interface ResLike {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const { query, lat, lng, cycle } = req.body ?? {};
    const validLat =
      typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined;
    const validLng =
      typeof lng === 'number' && Number.isFinite(lng) ? lng : undefined;
    const validQuery =
      typeof query === 'string' && query.trim() ? query.trim().slice(0, 180) : undefined;
    const validCycle =
      typeof cycle === 'number' && Number.isFinite(cycle) ? cycle : 0;

    const result = await discoverTouristSpots({
      lat: validLat,
      lng: validLng,
      query: validQuery,
      cycle: validCycle,
    });

    if (result.quotaExceeded) {
      return res.status(429).json({
        error: 'Cota diária do Google Maps atingida.',
        ...result,
      });
    }

    return res.status(200).json(result);
  } catch (error) {
    console.error('Places tourism discovery error:', error);
    return res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Erro ao buscar pontos turísticos.',
    });
  }
}
