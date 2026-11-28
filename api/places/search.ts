import { searchCityPhotosAndPlace } from '../_lib/placesAndImages.js';

interface ReqLike {
  method?: string;
  body?: {
    query?: unknown;
    lat?: unknown;
    lng?: unknown;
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
    const { query, lat, lng } = req.body ?? {};
    if (typeof query !== 'string' || !query.trim() || query.length > 200) {
      return res.status(400).json({ error: 'Consulta de local inválida.' });
    }

    const userLatLng =
      typeof lat === 'number' && typeof lng === 'number'
        ? { lat, lng }
        : undefined;

    const result = await searchCityPhotosAndPlace(query, userLatLng);
    if (result.quotaExceeded) {
      return res.status(429).json({
        error: 'Cota diária do Google Maps atingida.',
        quotaExceeded: true,
        ...result,
      });
    }
    return res.status(200).json(result);
  } catch (error) {
    console.error('Places search error:', error);
    return res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Erro ao buscar fotos e localização.',
    });
  }
}
