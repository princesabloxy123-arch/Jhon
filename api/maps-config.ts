import { getGoogleMapsApiKey } from './_lib/placesAndImages.js';

interface ReqLike {
  method?: string;
}

interface ResLike {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }
  return res.status(200).json({
    apiKey: getGoogleMapsApiKey(),
  });
}
