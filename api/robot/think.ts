import { runRobotMind, type HistoryTurn } from '../_lib/geminiRobot.js';

interface ReqLike {
  method?: string;
  body?: {
    message?: unknown;
    audioBase64?: unknown;
    mimeType?: unknown;
    history?: unknown;
    speak?: unknown;
    userLocation?: unknown;
    robotConfig?: unknown;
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
    const {
      message,
      audioBase64,
      mimeType,
      history,
      speak,
      userLocation,
      robotConfig,
    } = req.body ?? {};

    const hasMessage =
      typeof message === 'string' &&
      message.trim().length > 0 &&
      message.length <= 8000;
    const hasAudio =
      typeof audioBase64 === 'string' &&
      audioBase64.length >= 16 &&
      audioBase64.length <= 15_000_000;

    if (!hasMessage && !hasAudio) {
      return res.status(400).json({ error: 'Mensagem ou áudio inválido.' });
    }

    const safeHistory: HistoryTurn[] = Array.isArray(history)
      ? history
          .filter(
            (item): item is HistoryTurn =>
              Boolean(item) &&
              typeof item === 'object' &&
              (item.role === 'user' || item.role === 'robot') &&
              typeof item.text === 'string' &&
              item.text.trim().length > 0,
          )
          .slice(-16)
      : [];

    const locObj = userLocation as { lat?: unknown; lng?: unknown } | undefined;
    const safeLocation =
      locObj &&
      typeof locObj.lat === 'number' &&
      typeof locObj.lng === 'number' &&
      Number.isFinite(locObj.lat) &&
      Number.isFinite(locObj.lng)
        ? { lat: locObj.lat, lng: locObj.lng }
        : undefined;

    const cfgObj = robotConfig as
      | { robotName?: unknown; robotPersonalityPrompt?: unknown }
      | undefined;
    const safeRobotConfig = cfgObj
      ? {
          robotName:
            typeof cfgObj.robotName === 'string' ? cfgObj.robotName : undefined,
          robotPersonalityPrompt:
            typeof cfgObj.robotPersonalityPrompt === 'string'
              ? cfgObj.robotPersonalityPrompt
              : undefined,
        }
      : undefined;

    const result = await runRobotMind({
      message: hasMessage ? (message as string) : undefined,
      audioBase64: hasAudio ? (audioBase64 as string) : undefined,
      mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
      history: safeHistory,
      speak: speak === true,
      userLocation: safeLocation,
      robotConfig: safeRobotConfig,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Vercel think error:', error);
    const msg =
      error instanceof Error
        ? error.message
        : 'Erro ao processar inteligência do robô.';
    return res.status(500).json({ error: msg });
  }
}
