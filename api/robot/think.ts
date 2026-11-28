import { runRobotMind, type HistoryTurn } from '../_lib/geminiRobot.js';

interface ReqLike {
  method?: string;
  body?: {
    message?: unknown;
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
    const { message, history, speak, userLocation, robotConfig } = req.body ?? {};
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.length > 8000
    ) {
      return res.status(400).json({ error: 'Mensagem inválida.' });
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
          .slice(-20)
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
      message,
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
