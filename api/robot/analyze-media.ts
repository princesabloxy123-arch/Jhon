import { analyzeUploadedMedia } from '../_lib/geminiRobot.js';

interface ReqLike {
  method?: string;
  body?: {
    imageBase64?: unknown;
    mimeType?: unknown;
    instruction?: unknown;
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
    const { imageBase64, mimeType, instruction } = req.body ?? {};
    if (
      typeof imageBase64 !== 'string' ||
      imageBase64.length < 32 ||
      imageBase64.length > 10_000_000
    ) {
      return res.status(400).json({ error: 'Imagem inválida ou muito grande.' });
    }

    const result = await analyzeUploadedMedia({
      imageBase64,
      mimeType: typeof mimeType === 'string' ? mimeType : 'image/png',
      instruction: typeof instruction === 'string' ? instruction : undefined,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Vercel analyze-media error:', error);
    const msg =
      error instanceof Error
        ? error.message
        : 'Erro ao analisar mídia com Jhon.';
    return res.status(500).json({ error: msg });
  }
}
