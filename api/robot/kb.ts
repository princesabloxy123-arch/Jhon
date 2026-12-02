import { verifyScopeToken } from '../_lib/accessControl.js';
import { formatGeminiErrorMessage, getGeminiClient } from '../_lib/geminiRobot.js';
import {
  getConfiguredCustomAiSlots,
  getConfiguredGeminiSlots,
  invokeCustomAiSlot,
  markPoolSlotCooldown,
  markPoolSlotSuccess,
} from '../_lib/customAiPool.js';
import {
  addCustomKbEntry,
  build100kBackupNdjsonBuffer,
  forceResetApiCooldown,
  getApiRouterStatus,
  listRecentCacheEntries,
  markGeminiFailure,
  markGeminiSuccess,
} from '../_lib/jhonKnowledgeBase.js';

interface ReqLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ResLike {
  setHeader?: (name: string, value: string) => void;
  status: (code: number) => {
    json: (body: unknown) => void;
    send?: (body: unknown) => void;
  };
}

function extractBearerToken(req: ReqLike): string {
  const raw = req.headers?.authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

export async function probeGeminiConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  forceResetApiCooldown();
  const geminiSlots = getConfiguredGeminiSlots();
  const customSlots = getConfiguredCustomAiSlots();

  let geminiOnlineCount = 0;
  let lastErrorMsg = '';

  for (const slot of geminiSlots.slice(0, 6)) {
    const ai = getGeminiClient(slot.apiKey);
    let slotOk = false;
    let slotSawAuth = false;
    let slotLastInfo = { message: '', isQuota: false, isTransient: false };

    for (const model of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const) {
      const started = Date.now();
      try {
        const res = await ai.models.generateContent({
          model,
          contents: 'Responda apenas: OK',
        });
        if ((res.text ?? '').trim()) {
          markPoolSlotSuccess(slot.id, Date.now() - started);
          geminiOnlineCount += 1;
          slotOk = true;
          break;
        }
      } catch (err) {
        const info = formatGeminiErrorMessage(err);
        lastErrorMsg = info.message;
        slotLastInfo = info;
        if (info.isAuth) {
          slotSawAuth = true;
          markPoolSlotCooldown(slot.id, info.message, 120_000);
          break;
        }
      }
    }

    if (!slotOk && !slotSawAuth && slotLastInfo.message) {
      markPoolSlotCooldown(
        slot.id,
        slotLastInfo.message,
        slotLastInfo.isTransient && !slotLastInfo.isQuota ? 15_000 : 45_000,
      );
    }
  }

  let customOnlineCount = 0;
  if (customSlots.length > 0) {
    const probeResults = await Promise.allSettled(
      customSlots.slice(0, 6).map((slot) =>
        invokeCustomAiSlot(slot, {
          prompt: 'Responda apenas: OK',
          speak: false,
          timeoutMs: 6500,
        }),
      ),
    );
    customOnlineCount = probeResults.filter(
      (r) => r.status === 'fulfilled',
    ).length;
  }

  if (geminiOnlineCount > 0) {
    markGeminiSuccess();
    return {
      ok: true,
      message:
        customOnlineCount > 0
          ? `Conectado ao Gemini (${geminiOnlineCount} chave${geminiOnlineCount > 1 ? 's' : ''}) + ${customOnlineCount} API(s) Customizada(s) operando em conjunto!`
          : `Gemini conectado e ativo (${geminiOnlineCount} chave${geminiOnlineCount > 1 ? 's' : ''})!`,
    };
  }

  if (customOnlineCount > 0) {
    markGeminiFailure(lastErrorMsg || 'Gemini em pausa temporária.');
    return {
      ok: true,
      message: `Cluster Custom Ativo! ${customOnlineCount} API(s) customizada(s) responderam online em failover automático.`,
    };
  }

  markGeminiFailure(lastErrorMsg || 'Nenhuma API respondeu no teste.');
  return {
    ok: false,
    message:
      'Nenhuma API externa respondeu neste teste. Adicione GEMINI_API_KEY ou CUSTOM_AI_API_KEY/URL na Vercel e tente novamente.',
  };
}

export default async function handler(req: ReqLike, res: ResLike) {
  if (req.method === 'GET') {
    const rawAction = req.query?.action;
    const action = Array.isArray(rawAction) ? rawAction[0] : rawAction || 'status';

    if (action === 'backup100k') {
      const buf = build100kBackupNdjsonBuffer();
      const dateTag = new Date().toISOString().slice(0, 10);
      res.setHeader?.('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader?.(
        'Content-Disposition',
        `attachment; filename="jhon-backup-100k-perguntas-respostas-${dateTag}.ndjson"`,
      );
      const st = res.status(200);
      if (typeof st.send === 'function') {
        return st.send(buf);
      }
      return st.json(buf.toString('utf8'));
    }

    const status = getApiRouterStatus();
    const recent = listRecentCacheEntries(25);
    return res.status(200).json({ status, recent });
  }

  if (req.method === 'POST') {
    const body = (req.body || {}) as {
      action?: unknown;
      engine?: unknown;
      question?: unknown;
      answer?: unknown;
      category?: unknown;
    };

    if (body.action === 'probe' || body.action === 'set_engine') {
      const probe = await probeGeminiConnection();
      return res.status(200).json({
        ...probe,
        status: getApiRouterStatus(),
      });
    }

    if (body.action === 'add') {
      const token = extractBearerToken(req);
      if (!token || !verifyScopeToken(token, 'admin')) {
        return res
          .status(401)
          .json({ error: 'Acesso restrito ao administrador autenticado.' });
      }
      const question = typeof body.question === 'string' ? body.question : '';
      const answer = typeof body.answer === 'string' ? body.answer : '';
      const category = typeof body.category === 'string' ? body.category : undefined;
      if (!question.trim() || !answer.trim()) {
        return res
          .status(400)
          .json({ error: 'Pergunta e resposta são obrigatórias.' });
      }
      const entry = addCustomKbEntry({ question, answer, category });
      return res.status(200).json({
        ok: true,
        entry,
        status: getApiRouterStatus(),
      });
    }

    return res.status(400).json({ error: 'Ação inválida.' });
  }

  return res.status(405).json({ error: 'Método não permitido.' });
}
