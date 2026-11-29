import { verifyScopeToken } from '../_lib/accessControl.js';
import { formatGeminiErrorMessage, getGeminiClient } from '../_lib/geminiRobot.js';
import {
  addCustomKbEntry,
  build100kBackupNdjsonBuffer,
  getApiRouterStatus,
  listRecentCacheEntries,
  markGeminiFailure,
  markGeminiSuccess,
  setManualBankMode,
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
  try {
    const ai = getGeminiClient();
    const res = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: 'Responda apenas: OK',
    });
    if ((res.text ?? '').trim()) {
      setManualBankMode(false);
      markGeminiSuccess();
      return {
        ok: true,
        message:
          'Gemini ativado! Pesquisas de texto e microfone reconectadas ao Gemini.',
      };
    }
    throw new Error('Sem resposta do Gemini no momento.');
  } catch (err) {
    const info = formatGeminiErrorMessage(err);
    markGeminiFailure(info.message);
    return {
      ok: false,
      message:
        'Gemini ainda não respondeu no momento. O robô continua operando normalmente no nosso Banco de Dados.',
    };
  }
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

    if (body.action === 'probe') {
      const probe = await probeGeminiConnection();
      return res.status(200).json({
        ...probe,
        status: getApiRouterStatus(),
      });
    }

    if (body.action === 'set_engine') {
      const token = extractBearerToken(req);
      if (!token || !verifyScopeToken(token, 'admin')) {
        return res
          .status(401)
          .json({ error: 'Acesso restrito ao administrador autenticado.' });
      }
      if (body.engine === 'backup-kb') {
        const status = setManualBankMode(true);
        return res.status(200).json({
          ok: true,
          message:
            'Robô conectado ao nosso Banco de Dados para pesquisas de texto e microfone.',
          status,
        });
      }
      if (body.engine === 'gemini-api') {
        const probe = await probeGeminiConnection();
        return res.status(200).json({
          ...probe,
          status: getApiRouterStatus(),
        });
      }
      return res.status(400).json({ error: 'Modo de conexão inválido.' });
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
