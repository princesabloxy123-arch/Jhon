import { verifyScopeToken } from '../_lib/accessControl.js';
import {
  interpretRobotVoiceConfig,
  type VoiceConfigCurrentState,
} from '../_lib/robotVoiceConfig.js';

interface ReqLike {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ResLike {
  status: (code: number) => {
    json: (body: unknown) => void;
  };
}

function extractBearerToken(req: ReqLike): string {
  const raw = req.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  const token = extractBearerToken(req);
  if (!token || !verifyScopeToken(token, 'admin')) {
    return res
      .status(401)
      .json({ error: 'Acesso restrito ao administrador autenticado.' });
  }

  try {
    const body = (req.body || {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      commandText?: unknown;
      currentConfig?: unknown;
    };

    const hasAudio =
      typeof body.audioBase64 === 'string' &&
      body.audioBase64.length >= 16 &&
      body.audioBase64.length <= 15_000_000;
    const hasText =
      typeof body.commandText === 'string' &&
      body.commandText.trim().length > 0 &&
      body.commandText.length <= 4000;

    if (!hasAudio && !hasText) {
      return res
        .status(400)
        .json({ error: 'Envie um áudio ou comando de configuração válido.' });
    }

    const rawCfg = (body.currentConfig || {}) as Partial<VoiceConfigCurrentState>;
    const currentConfig: VoiceConfigCurrentState = {
      robotName: String(rawCfg.robotName || 'Jhon').slice(0, 60),
      robotPersonalityPrompt: String(rawCfg.robotPersonalityPrompt || '').slice(
        0,
        2000,
      ),
      palette:
        rawCfg.palette === 'violet' ||
        rawCfg.palette === 'amber' ||
        rawCfg.palette === 'emerald'
          ? rawCfg.palette
          : 'cyan',
      expression:
        rawCfg.expression === 'analysis' || rawCfg.expression === 'pulse'
          ? rawCfg.expression
          : 'contemplation',
      universeSpeed: Number(rawCfg.universeSpeed) || 1.0,
      holoDensity: Number(rawCfg.holoDensity) || 1.0,
      autoOrbit: Boolean(rawCfg.autoOrbit),
      maxFreeSearches: Math.max(1, Number(rawCfg.maxFreeSearches) || 50),
      adminWhatsapp: String(rawCfg.adminWhatsapp || '96 98115-3517').slice(0, 40),
      adminOwnerName: String(rawCfg.adminOwnerName || 'Raimundo Netto').slice(
        0,
        80,
      ),
      pixKey: String(rawCfg.pixKey || '330.048.558.44').slice(0, 80),
      pixBank: String(
        rawCfg.pixBank || 'Conta Caixa (Caixa Econômica Federal)',
      ).slice(0, 80),
    };

    const result = await interpretRobotVoiceConfig({
      audioBase64: hasAudio ? (body.audioBase64 as string) : undefined,
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm',
      commandText: hasText ? (body.commandText as string).trim() : undefined,
      currentConfig,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error('Admin voice-config error:', error);
    const msg =
      error instanceof Error
        ? error.message
        : 'Erro ao interpretar comando de configuração do robô.';
    return res.status(500).json({ error: msg });
  }
}
