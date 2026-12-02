import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  analyzeUploadedMedia,
  runRobotMind,
  runRobotMindStream,
  transcribeAudioBuffer,
  type HistoryTurn,
} from './api/_lib/geminiRobot.js';
import {
  discoverTouristSpots,
  getGoogleMapsApiKey,
  searchCityPhotosAndPlace,
} from './api/_lib/placesAndImages.js';
import {
  resolveMediaSearch,
  type MediaMode,
} from './api/_lib/mediaCatalog.js';
import {
  issueScopeToken,
  verifyScopeToken,
  verifyServerPasscode,
  type PasscodeScope,
} from './api/_lib/accessControl.js';
import {
  buildVercelZipBuffer,
  getProjectManifest,
  readAllowlistedProjectFile,
} from './api/_lib/vercelExporter.js';
import {
  interpretRobotVoiceConfig,
  type VoiceConfigCurrentState,
} from './api/_lib/robotVoiceConfig.js';
import {
  addCustomKbEntry,
  build100kBackupNdjsonBuffer,
  getApiRouterStatus,
  listRecentCacheEntries,
} from './api/_lib/jhonKnowledgeBase.js';
import { probeGeminiConnection } from './api/robot/kb.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/access/verify', (req, res) => {
    const { scope, passcode } = req.body as {
      scope?: unknown;
      passcode?: unknown;
    };
    const validScope: PasscodeScope | null =
      scope === 'bank' || scope === 'admin' || scope === 'pwa_install'
        ? scope
        : null;

    if (!validScope || typeof passcode !== 'string' || !passcode.trim()) {
      return res.status(400).json({ error: 'Dados de verificação inválidos.' });
    }

    if (!verifyServerPasscode(validScope, passcode)) {
      return res.status(401).json({ ok: false, error: 'Senha incorreta.' });
    }

    const token = issueScopeToken(validScope);
    return res.json({ ok: true, scope: validScope, token });
  });

  app.get('/api/admin/export', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
    if (!token || !verifyScopeToken(token, 'admin')) {
      return res
        .status(401)
        .json({ error: 'Acesso restrito ao administrador autenticado.' });
    }

    const action =
      typeof req.query.action === 'string' ? req.query.action : 'manifest';
    const projectRoot = process.cwd();

    if (action === 'zip') {
      const zipBuffer = buildVercelZipBuffer(projectRoot);
      const dateTag = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="jhon-ia-vercel-${dateTag}.zip"`,
      );
      return res.status(200).send(zipBuffer);
    }

    if (action === 'file') {
      const filePath =
        typeof req.query.path === 'string' ? req.query.path : '';
      const file = readAllowlistedProjectFile(projectRoot, filePath);
      if (!file) {
        return res
          .status(404)
          .json({ error: 'Arquivo não encontrado ou não permitido.' });
      }
      return res.json(file);
    }

    return res.json(getProjectManifest(projectRoot));
  });

  app.post('/api/admin/voice-config', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : '';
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
        return res.status(400).json({
          error: 'Envie um áudio ou comando de configuração válido.',
        });
      }

      const rawCfg = (body.currentConfig ||
        {}) as Partial<VoiceConfigCurrentState>;
      const currentConfig: VoiceConfigCurrentState = {
        robotName: String(rawCfg.robotName || 'Jhon').slice(0, 60),
        robotPersonalityPrompt: String(
          rawCfg.robotPersonalityPrompt || '',
        ).slice(0, 2000),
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
        adminWhatsapp: String(rawCfg.adminWhatsapp || '96 98115-3517').slice(
          0,
          40,
        ),
        adminOwnerName: String(
          rawCfg.adminOwnerName || 'Raimundo Netto',
        ).slice(0, 80),
        pixKey: String(rawCfg.pixKey || '330.048.558.44').slice(0, 80),
        pixBank: String(
          rawCfg.pixBank || 'Conta Caixa (Caixa Econômica Federal)',
        ).slice(0, 80),
      };

      const result = await interpretRobotVoiceConfig({
        audioBase64: hasAudio ? (body.audioBase64 as string) : undefined,
        mimeType:
          typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm',
        commandText: hasText ? (body.commandText as string).trim() : undefined,
        currentConfig,
      });

      return res.json(result);
    } catch (error) {
      console.error('Admin voice-config error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Erro ao interpretar comando de configuração do robô.';
      return res.status(500).json({ error: msg });
    }
  });

  app.get('/api/maps-config', (_req, res) => {
    const apiKey = getGoogleMapsApiKey();
    res.json({
      enabled: Boolean(apiKey),
      apiKey,
    });
  });

  app.post('/api/places/search', async (req, res) => {
    try {
      const { query, lat, lng } = req.body as {
        query?: unknown;
        lat?: unknown;
        lng?: unknown;
      };

      if (typeof query !== 'string' || !query.trim() || query.length > 200) {
        return res.status(400).json({ error: 'Consulta de cidade ou local inválida.' });
      }

      const userLatLng =
        typeof lat === 'number' &&
        typeof lng === 'number' &&
        Number.isFinite(lat) &&
        Number.isFinite(lng)
          ? { lat, lng }
          : undefined;

      const result = await searchCityPhotosAndPlace(query, userLatLng);
      if (result.quotaExceeded) {
        return res.status(429).json(result);
      }
      return res.json(result);
    } catch (error) {
      console.error('Places search error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Erro ao buscar fotos e localização no Google Maps.';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/places/tourism', async (req, res) => {
    try {
      const { query, lat, lng, cycle } = req.body as {
        query?: unknown;
        lat?: unknown;
        lng?: unknown;
        cycle?: unknown;
      };

      const validLat =
        typeof lat === 'number' && Number.isFinite(lat) ? lat : undefined;
      const validLng =
        typeof lng === 'number' && Number.isFinite(lng) ? lng : undefined;
      const validQuery =
        typeof query === 'string' && query.trim()
          ? query.trim().slice(0, 180)
          : undefined;
      const validCycle =
        typeof cycle === 'number' && Number.isFinite(cycle) ? cycle : 0;

      const result = await discoverTouristSpots({
        lat: validLat,
        lng: validLng,
        query: validQuery,
        cycle: validCycle,
      });

      if (result.quotaExceeded) {
        return res.status(429).json(result);
      }
      return res.json(result);
    } catch (error) {
      console.error('Places tourism error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Erro ao buscar pontos turísticos.';
      return res.status(500).json({ error: msg });
    }
  });

  app.all('/api/media/search', async (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') {
      return res.status(405).json({ error: 'Método não permitido.' });
    }
    try {
      const rawMode =
        req.method === 'GET' ? req.query.mode : req.body?.mode;
      const mode: MediaMode =
        rawMode === 'radio' || rawMode === 'tv' || rawMode === 'music'
          ? rawMode
          : 'music';

      const rawQuery =
        req.method === 'GET' ? req.query.q : req.body?.query;
      const query =
        typeof rawQuery === 'string' ? rawQuery.trim().slice(0, 200) : '';

      const rawQueue = req.body?.orderedQueue;
      const orderedQueue = Array.isArray(rawQueue)
        ? rawQueue
            .filter((item): item is string => typeof item === 'string')
            .map((s) => s.trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 10)
        : undefined;

      const result = await resolveMediaSearch({
        mode,
        query,
        orderedQueue,
      });
      return res.json(result);
    } catch (error) {
      console.error('Media search error:', error);
      return res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao buscar rádios, músicas ou canais de TV.',
      });
    }
  });

  app.post('/api/robot/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType } = req.body as {
        audioBase64?: unknown;
        mimeType?: unknown;
      };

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
      return res.json({ text });
    } catch (error) {
      console.error('Transcribe error:', error);
      const msg =
        error instanceof Error ? error.message : 'Erro ao transcrever áudio.';
      return res.status(500).json({ error: msg });
    }
  });

  app.get('/api/robot/kb', (req, res) => {
    const action =
      typeof req.query.action === 'string' ? req.query.action : 'status';

    if (action === 'backup100k') {
      const buf = build100kBackupNdjsonBuffer();
      const dateTag = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="jhon-backup-100k-perguntas-respostas-${dateTag}.ndjson"`,
      );
      return res.status(200).send(buf);
    }

    const status = getApiRouterStatus();
    const recent = listRecentCacheEntries(25);
    return res.json({ status, recent });
  });

  app.post('/api/robot/kb', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        action?: unknown;
        engine?: unknown;
        question?: unknown;
        answer?: unknown;
        category?: unknown;
      };

      if (body.action === 'probe' || body.action === 'set_engine') {
        const probe = await probeGeminiConnection();
        return res.json({
          ...probe,
          status: getApiRouterStatus(),
        });
      }

      if (body.action === 'add') {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ')
          ? authHeader.slice('Bearer '.length).trim()
          : '';
        if (!token || !verifyScopeToken(token, 'admin')) {
          return res
            .status(401)
            .json({ error: 'Acesso restrito ao administrador autenticado.' });
        }
        const question = typeof body.question === 'string' ? body.question : '';
        const answer = typeof body.answer === 'string' ? body.answer : '';
        const category =
          typeof body.category === 'string' ? body.category : undefined;
        if (!question.trim() || !answer.trim()) {
          return res
            .status(400)
            .json({ error: 'Pergunta e resposta são obrigatórias.' });
        }
        const entry = addCustomKbEntry({ question, answer, category });
        return res.json({
          ok: true,
          entry,
          status: getApiRouterStatus(),
        });
      }

      return res.status(400).json({ error: 'Ação inválida.' });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Erro ao gerenciar banco de dados Jhon.';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/robot/think', async (req, res) => {
    try {
      const {
        message,
        audioBase64,
        mimeType,
        partialTranscript,
        stream,
        history,
        speak,
        userLocation,
        robotConfig,
      } = req.body as {
        message?: unknown;
        audioBase64?: unknown;
        mimeType?: unknown;
        partialTranscript?: unknown;
        stream?: unknown;
        history?: unknown;
        speak?: unknown;
        userLocation?: unknown;
        robotConfig?: unknown;
      };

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
        | {
            robotName?: unknown;
            robotPersonalityPrompt?: unknown;
            engineMode?: unknown;
          }
        | undefined;
      const safeRobotConfig = cfgObj
        ? {
            robotName:
              typeof cfgObj.robotName === 'string' ? cfgObj.robotName : undefined,
            robotPersonalityPrompt:
              typeof cfgObj.robotPersonalityPrompt === 'string'
                ? cfgObj.robotPersonalityPrompt
                : undefined,
            engineMode:
              cfgObj.engineMode === 'backup-kb' || cfgObj.engineMode === 'gemini-api'
                ? (cfgObj.engineMode as 'backup-kb' | 'gemini-api')
                : undefined,
          }
        : undefined;

      const mindParams = {
        message: hasMessage ? (message as string) : undefined,
        audioBase64: hasAudio ? (audioBase64 as string) : undefined,
        mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
        partialTranscript:
          typeof partialTranscript === 'string'
            ? partialTranscript.slice(0, 4000)
            : undefined,
        history: safeHistory,
        speak: speak === true,
        userLocation: safeLocation,
        robotConfig: safeRobotConfig,
      };

      if (stream === true) {
        res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();

        try {
          await runRobotMindStream(mindParams, (ev) => {
            res.write(`${JSON.stringify(ev)}\n`);
          });
        } catch (streamErr) {
          const msg =
            streamErr instanceof Error
              ? streamErr.message
              : 'Erro ao processar inteligência de Jhon.';
          res.write(`${JSON.stringify({ type: 'error', error: msg })}\n`);
        } finally {
          res.end();
        }
        return;
      }

      const result = await runRobotMind(mindParams);
      return res.json(result);
    } catch (error) {
      console.error('Think error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Erro ao processar inteligência de Jhon.';
      if (res.headersSent) {
        res.write(`${JSON.stringify({ type: 'error', error: msg })}\n`);
        res.end();
        return;
      }
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/robot/analyze-media', async (req, res) => {
    try {
      const { imageBase64, mimeType, instruction } = req.body as {
        imageBase64?: unknown;
        mimeType?: unknown;
        instruction?: unknown;
      };

      if (
        typeof imageBase64 !== 'string' ||
        imageBase64.length < 32 ||
        imageBase64.length > 10_000_000
      ) {
        return res
          .status(400)
          .json({ error: 'Imagem inválida ou muito grande.' });
      }

      const result = await analyzeUploadedMedia({
        imageBase64,
        mimeType: typeof mimeType === 'string' ? mimeType : 'image/png',
        instruction: typeof instruction === 'string' ? instruction : undefined,
      });

      return res.json(result);
    } catch (error) {
      console.error('Analyze media error:', error);
      const msg =
        error instanceof Error ? error.message : 'Erro ao analisar mídia.';
      return res.status(500).json({ error: msg });
    }
  });

  app.use(
    '/assets/aistudio',
    express.static(path.resolve(__dirname, 'public/assets/aistudio'), {
      acceptRanges: true,
      maxAge: '1d',
    }),
  );

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
