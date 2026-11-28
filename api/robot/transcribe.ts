import { transcribeAudioBuffer } from '../_lib/geminiRobot.js';

interface ReqLike {
  method?: string;
  body?: { audioBase64?: unknown; mimeType?: unknown };
}

interface ResLike {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const { audioBase64, mimeType } = req.body ?? {};
    if (
      typeof audioBase64 !== 'string' ||
      audioBase64.length < 16 ||
      audioBase64.length > 15_000_000
    ) {
      return res.status(400).json({ error: 'Áudio inválido ou muito grande.' });
    }

    const text = await transcribeAudioBuffer(
      audioBase64,
      typeof mimeType === 'string' ? mimeType : 'audio/webm',
    );
    return res.status(200).json({ text });
  } catch (error) {
    console.error('Vercel transcribe error:', error);
    const msg =
      error instanceof Error ? error.message : 'Erro ao transcrever áudio.';
    return res.status(500).json({ error: msg });
  }
}
