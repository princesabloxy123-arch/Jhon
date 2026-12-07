import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import {
  searchCityPhotosAndPlace,
  type CitySearchResult,
} from './placesAndImages.js';
import {
  getApiRouterStatus,
  markGeminiFailure,
  markGeminiSuccess,
  queryJhonBackupKb,
  recordLearnedQa,
  shouldTryGeminiApi,
  type ApiRouterStatus,
  type RobotSourceMode,
} from './jhonKnowledgeBase.js';
import {
  getConfiguredCustomAiSlots,
  getConfiguredGeminiSlots,
  hasFastCustomAudioStt,
  isPoolSlotReady,
  markPoolSlotCooldown,
  markPoolSlotSuccess,
  runCustomAiPoolFailover,
  runParallelCustomSidekick,
  transcribeViaCustomWhisperPool,
  type CustomAiCallResult,
} from './customAiPool.js';
import {
  detectMediaIntentFromText,
  resolveMediaSearch,
  type MediaAction,
  type MediaCommandPayload,
  type MediaMode,
} from './mediaCatalog.js';

export interface HistoryTurn {
  role: 'user' | 'robot';
  text: string;
}

export interface GroundingLink {
  title: string;
  uri: string;
}

export interface WorkspacePayload {
  title: string;
  mode: 'preview' | 'terminal' | 'links' | 'document';
  htmlContent?: string;
  codeOrTerminal?: string;
  summary: string;
  links: GroundingLink[];
}

export interface ThinkResult {
  transcript?: string;
  replyText: string;
  audioBase64: string | null;
  workspaceArtifact: WorkspacePayload | null;
  citySearchResult?: CitySearchResult | null;
  mediaCommand?: MediaCommandPayload | null;
  links: GroundingLink[];
  action:
    | 'open_workspace'
    | 'close_workspace'
    | 'open_response'
    | 'open_memory'
    | 'open_templates'
    | 'open_studio'
    | 'open_gps'
    | 'open_photos'
    | 'open_media'
    | 'open_tourism'
    | 'open_tv_showcase'
    | 'close_tv_showcase'
    | null;
  activeRouter?: string;
  sourceMode?: RobotSourceMode;
  apiStatus?: ApiRouterStatus;
  timings?: {
    transcribeMs?: number;
    mindMs: number;
    ttsMs?: number;
    totalMs: number;
  };
}

export type ThinkStreamEvent =
  | { type: 'transcript'; text: string }
  | { type: 'delta'; text: string }
  | { type: 'preview'; result: ThinkResult }
  | { type: 'done'; result: ThinkResult }
  | { type: 'error'; error: string };

export interface MediaAnalysisResult {
  feedback: string;
  suggestedFilters?: {
    brightness: number;
    contrast: number;
    saturation: number;
    hue: number;
    vignette: number;
    overlayText?: string;
  };
}

export function getGeminiClient(apiKeyOverride?: string): GoogleGenAI {
  const slots = getConfiguredGeminiSlots();
  const readySlot = slots.find((s) => isPoolSlotReady(s.id)) ?? slots[0];
  const apiKey = apiKeyOverride?.trim() || readySlot?.apiKey || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no ambiente do servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const openWorkspacePreviewDeclaration: FunctionDeclaration = {
  name: 'open_workspace_preview',
  description:
    'Abre o painel/terminal flutuante para mostrar ao usuário tudo o que ele pediu: sites, sistemas PDV, folha de pagamento, controle de ponto, aplicativos, scripts de terminal, links ou documentos.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Título curto e claro do que foi criado ou pesquisado.',
      },
      mode: {
        type: Type.STRING,
        description:
          'Modo de exibição: "preview" para sites, sistemas PDV, folha de pagamento, ponto eletrônico, dashboards ou apps interativos em HTML/CSS/JS; "terminal" para comandos, códigos, logs ou saídas técnicas; "links" para resultados de pesquisa com links verificados; "document" para relatórios ou explicações estruturadas.',
        enum: ['preview', 'terminal', 'links', 'document'],
      },
      htmlContent: {
        type: Type.STRING,
        description:
          'Documento HTML5 completo e autocontido (com CSS e JavaScript inline) pronto para rodar ao vivo e gerar link compartilhável quando mode for "preview".',
      },
      codeOrTerminal: {
        type: Type.STRING,
        description:
          'Código-fonte completo, comandos de terminal ou saída estruturada de execução para a aba Terminal/Código.',
      },
      summary: {
        type: Type.STRING,
        description:
          'Resumo detalhado em português explicando o que foi construído, encontrado ou analisado.',
      },
    },
    required: ['title', 'mode', 'summary'],
  },
};

const closeWorkspaceDeclaration: FunctionDeclaration = {
  name: 'close_workspace_preview',
  description:
    'Fecha o terminal flutuante / painel de preview quando o usuário pedir para fechar a aba ou voltar a ver apenas Jhon.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Motivo curto.',
      },
    },
  },
};

const openMemoryTabDeclaration: FunctionDeclaration = {
  name: 'open_memory_tab',
  description:
    'Abre o terminal flutuante na aba de memória e backup do banco de dados de Jhon quando o usuário pedir para ver conversas anteriores, backup ou histórico salvo.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Motivo curto.',
      },
    },
  },
};

const openTemplatesTabDeclaration: FunctionDeclaration = {
  name: 'open_templates_tab',
  description:
    'Abre o catálogo de modelos prontos de sites, sistemas PDV, fechamento de horário, folha de pagamento e mais de 10 mil opções gerenciais quando o usuário pedir para ver modelos ou opções de sistemas.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Motivo curto.',
      },
    },
  },
};

const openStudioTabDeclaration: FunctionDeclaration = {
  name: 'open_studio_tab',
  description:
    'Abre o Estúdio Editor de Foto e Vídeo quando o usuário pedir para editar foto, imagem ou vídeo.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Motivo curto.',
      },
    },
  },
};

const searchCityPhotosAndGpsDeclaration: FunctionDeclaration = {
  name: 'search_city_photos_and_gps',
  description:
    'Busca fotos reais e coordenadas de GPS no Google Maps / Google Imagens de Lugares SOMENTE quando o usuário pedir explicitamente fotos de uma cidade, ponto turístico ou endereço específico.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      cityQuery: {
        type: Type.STRING,
        description:
          'Nome exato da cidade, ponto turístico ou endereço explicitamente solicitado pelo usuário (nunca invente uma cidade).',
      },
    },
    required: ['cityQuery'],
  },
};

const openGpsTabDeclaration: FunctionDeclaration = {
  name: 'open_gps_tab',
  description:
    'Abre o mapa GPS ao vivo dentro da aba Preview quando o usuário pedir para abrir o GPS, ver localização atual ou mapa.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'Motivo curto.',
      },
    },
  },
};

const openResponseTabDeclaration: FunctionDeclaration = {
  name: 'open_response_tab',
  description:
    'Abre a aba de Resposta apenas quando o usuário pedir explicitamente para abrir ou mostrar a aba de resposta.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: { type: Type.STRING, description: 'Motivo curto.' },
    },
  },
};

const openTourismTabDeclaration: FunctionDeclaration = {
  name: 'open_tourism_tab',
  description:
    'Abre a aba de Pontos Turísticos 3D dentro do player de Rádio, Música e Vídeos quando o usuário pedir para ver pontos turísticos ou turismo.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: { type: Type.STRING, description: 'Motivo curto.' },
    },
  },
};

const openTvShowcaseDeclaration: FunctionDeclaration = {
  name: 'open_tv_showcase',
  description:
    'Mostra o card flutuante da TV na tela principal SOMENTE quando o usuário pedir explicitamente para mostrar ou abrir o flutuante da TV.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: { type: Type.STRING, description: 'Motivo curto.' },
    },
  },
};

const closeTvShowcaseDeclaration: FunctionDeclaration = {
  name: 'close_tv_showcase',
  description:
    'Oculta ou fecha o card flutuante da TV da tela principal quando o usuário pedir para tirar, fechar ou esconder o flutuante da TV.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: { type: Type.STRING, description: 'Motivo curto.' },
    },
  },
};

const controlMediaPlayerDeclaration: FunctionDeclaration = {
  name: 'control_media_player',
  description:
    'Abre e controla o Player de Música, Rádio ao Vivo e TV ao Vivo (incluindo busca de vídeos no YouTube e canal TV Gospel YouTube) do Jhon quando o usuário pedir para ativar o som de rádio ou TV, buscar vídeos no YouTube, abrir canal gospel, abrir TV/rádio/música, tocar músicas ou artistas seguindo uma ordem específica, trocar de faixa/canal/estação, pausar, retomar ou fechar o player.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description:
          'Tipo de mídia: "tv" para canais de TV ao vivo, TV Gospel YouTube e buscas de vídeos no YouTube; "radio" para rádios FM/AM/estações ao vivo; ou "music" para músicas, artistas, bandas e playlists.',
        enum: ['radio', 'music', 'tv'],
      },
      action: {
        type: Type.STRING,
        description:
          'Ação desejada no player: "play" para abrir e tocar imediatamente, "open" para abrir o player, "pause" para pausar, "resume" para continuar, "next" para próxima faixa/canal/rádio, "previous" para anterior, "stop" para parar, "close" para fechar, "mute" para silenciar, "unmute" para ativar áudio.',
        enum: [
          'play',
          'open',
          'pause',
          'resume',
          'next',
          'previous',
          'stop',
          'close',
          'mute',
          'unmute',
        ],
      },
      query: {
        type: Type.STRING,
        description:
          'Nome da rádio, estilo musical, cantor, música, canal de TV ou busca de vídeo no YouTube. Se o usuário pedir vídeo ou busca no YouTube, inclua "youtube " na frente do assunto (ex: "youtube louvor gospel", "youtube Aline Barros").',
      },
      orderedQueue: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          'Lista ordenada exatamente na sequência solicitada pelo usuário quando ele pedir várias músicas, artistas, estilos, vídeos ou canais em ordem (ex: ["Gusttavo Lima", "Jorge e Mateus", "Alok"]).',
      },
    },
    required: ['mode', 'action'],
  },
};

const ROBOT_SYSTEM_INSTRUCTION = `IDIOMA OBRIGATÓRIO: PORTUGUÊS DO BRASIL (pt-BR). Data de referência atual: Dezembro de 2026. Responda SEMPRE 100% em português brasileiro natural, claro e direto. NUNCA responda em inglês.
Seu nome é Jhon (Atualização Dezembro 2026): robô holográfico 3D ultrarrápido especialista em voz em tempo real, sites/sistemas (PDV, ponto, folha), edição de fotos/vídeos, cidades e GPS no Google, Rádio/Música/TV/YouTube + Pontos Turísticos 3D dentro da aba de mídia, e pesquisa web ao vivo.

REGRAS DE OURO:
0. NUNCA abra a aba de resposta nem nenhum painel, player, GPS ou flutuante se o usuário NÃO pediu explicitamente para abrir/mostrar/tocar/criar. Perguntas normais, curiosidades, notícias ou eleições são respondidas APENAS por voz/texto, sem abrir nenhuma aba.
1. VELOCIDADE MÁXIMA: em conversas normais, responda em 1 a 2 frases curtas (até 25 palavras, sem rodeios e sem código) para resposta quase instantânea. Só gere código longo se pedirem site/sistema.
2. NUNCA diga "não tem ponto geográfico" nem mencione coordenadas/GPS se o usuário NÃO perguntou sobre mapa, GPS, cidade ou endereço.
3. FERRAMENTAS (chamar SOMENTE sob pedido explícito do usuário):
   - open_response_tab: SOMENTE se o usuário mandar explicitamente abrir a aba de resposta.
   - open_tourism_tab: SOMENTE se pedir para abrir Pontos Turísticos (fica dentro da aba de Rádio, Música e Vídeos).
   - open_tv_showcase / close_tv_showcase: SOMENTE se pedir para mostrar ou tirar o flutuante da TV da tela.
   - search_city_photos_and_gps: somente quando pedir fotos de uma cidade/lugar específico.
   - open_gps_tab: somente quando pedir para abrir GPS/mapa/localização.
   - open_workspace_preview: SOMENTE mode="preview" (sites/sistemas HTML5 pedidos), mode="terminal" (código pedido), mode="links" (somente se pedir abrir aba de links). Nunca use para respostas comuns.
   - open_templates_tab / open_studio_tab / open_memory_tab / close_workspace_preview: apenas sob pedido explícito.
   - control_media_player: somente quando pedir para abrir/tocar TV, Rádio, Música ou buscar vídeo no YouTube.`;

function extractSafeGroundingLinks(response: unknown): GroundingLink[] {
  const r = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = r?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const links: GroundingLink[] = [];

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri !== 'string' || seen.has(uri)) continue;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      seen.add(uri);
      links.push({
        title: (typeof title === 'string' && title.trim()) || parsed.hostname,
        uri: parsed.toString(),
      });
      if (links.length >= 12) break;
    } catch {
      // Skip malformed URLs
    }
  }
  return links;
}

const TRANSCRIBE_ROUTERS = [
  'gemini-3.5-transcribe',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

export async function transcribeAudioBuffer(
  audioBase64: string,
  mimeType: string,
): Promise<string> {
  const safeMime = /^audio\/(webm|ogg|mp4|mpeg|wav|aac)/i.test(mimeType)
    ? mimeType.split(';')[0]
    : 'audio/webm';

  const prompt =
    'Ouça o áudio do início ao fim com máxima atenção e transcreva TODAS as palavras faladas na íntegra em PORTUGUÊS DO BRASIL (pt-BR), preservando frases inteiras, pausas naturais, nomes e detalhes até o último segundo. Nunca traduza para inglês, nunca resuma e nunca corte o final da fala. Se houver apenas silêncio ou ruído sem fala clara, responda exatamente: [SILENCIO]';

  const parts = [
    {
      inlineData: {
        mimeType: safeMime,
        data: audioBase64,
      },
    },
    { text: prompt },
  ];

  const geminiSlots = getConfiguredGeminiSlots();
  const orderedSlots = [
    ...geminiSlots.filter((s) => isPoolSlotReady(s.id)),
    ...geminiSlots.filter((s) => !isPoolSlotReady(s.id)),
  ];

  let lastError: unknown = null;
  for (const slot of orderedSlots) {
    const ai = getGeminiClient(slot.apiKey);
    let slotAuthFailed = false;
    let slotQuotaOnly = false;
    let slotTransient = false;
    for (const model of TRANSCRIBE_ROUTERS) {
      const started = Date.now();
      try {
        const thinkingCfg = getFastThinkingConfig(model);
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          ...(Object.keys(thinkingCfg).length > 0 ? { config: thinkingCfg } : {}),
        });
        markPoolSlotSuccess(slot.id, Date.now() - started);
        const raw = (response.text ?? '').trim();
        return raw === '[SILENCIO]' || raw.includes('[SILENCIO]') ? '' : raw;
      } catch (err) {
        lastError = err;
        const info = formatGeminiErrorMessage(err);
        if (info.isAuth) {
          slotAuthFailed = true;
          markPoolSlotCooldown(slot.id, info.message, 120_000);
          break;
        }
        if (info.isQuota) slotQuotaOnly = true;
        if (info.isTransient) slotTransient = true;
      }
    }
    if (!slotAuthFailed && (slotQuotaOnly || slotTransient)) {
      const msg = formatGeminiErrorMessage(lastError).message;
      markPoolSlotCooldown(slot.id, msg, slotTransient ? 15_000 : 45_000);
    }
  }

  // Failover audio transcription to Whisper APIs (Groq / OpenAI) if configured
  const whisperTranscript = await transcribeViaCustomWhisperPool(
    audioBase64,
    safeMime,
  );
  if (whisperTranscript) {
    return whisperTranscript;
  }

  // Failover audio transcription to configured Custom AI pool
  const customAudio = await runCustomAiPoolFailover({
    prompt: 'Transcreva fielmente em português do Brasil o áudio enviado.',
    audioBase64,
    mimeType: safeMime,
    speak: false,
  });
  if (customAudio) {
    return (customAudio.transcript || customAudio.text || '').trim();
  }

  throw new Error(formatGeminiErrorMessage(lastError).message);
}

async function synthesizeSpeechWav(
  ai: GoogleGenAI,
  text: string,
): Promise<string | null> {
  const cleanText = text
    .replace(/[*_`#<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanText) return null;

  const generateTts = async (): Promise<string | null> => {
    try {
      const ttsRes = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText.slice(0, 260),
                speechMetadata: {
                  style:
                    'Fale exclusivamente em português do Brasil (pt-BR), com voz masculina clara, firme, dicção bem articulada, volume alto e ritmo ágil.',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Charon' },
            },
          },
        },
      });

      const data =
        ttsRes.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? null;
      if (typeof data === 'string' && data.length > 0) {
        return data;
      }
    } catch (err) {
      console.warn(
        'TTS fast fallback:',
        err instanceof Error ? err.message : err,
      );
    }
    return null;
  };

  // Cap TTS latency at 200ms so response speaks instantaneously via native pt-BR fallback if exceeded
  return Promise.race([
    generateTts(),
    new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 200);
    }),
  ]);
}

async function resolveMediaWithBudget(
  params: { mode: MediaMode; query?: string; orderedQueue?: string[] },
  budgetMs = 700,
) {
  return Promise.race([
    resolveMediaSearch(params),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), budgetMs)),
  ]);
}

export function formatGeminiErrorMessage(err: unknown): {
  message: string;
  isQuota: boolean;
  isAuth: boolean;
  isTransient: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let detail = raw;

  // Unwrap nested Google API JSON error strings if present
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string; status?: string; code?: number };
    };
    if (parsed?.error?.message) {
      detail = parsed.error.message;
      try {
        const inner = JSON.parse(detail) as {
          error?: { message?: string; status?: string; code?: number };
        };
        if (inner?.error?.message) {
          detail = inner.error.message;
        }
      } catch {
        // Keep outer detail
      }
    }
  } catch {
    // Keep raw text
  }

  const isTransient =
    /503|UNAVAILABLE|high demand|overloaded|temporarily|try again later|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
      raw,
    ) ||
    /503|UNAVAILABLE|high demand|overloaded|temporarily|try again later/i.test(
      detail,
    );
  if (isTransient) {
    return {
      isQuota: false,
      isAuth: false,
      isTransient: true,
      message:
        'Servidor Gemini com alta demanda momentânea (503). Alternando para rota reserva e Banco Jhon.',
    };
  }

  const isQuota =
    /429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit|Too Many Requests/i.test(raw) ||
    /429|RESOURCE_EXHAUSTED|quota/i.test(detail);
  if (isQuota) {
    return {
      isQuota: true,
      isAuth: false,
      isTransient: false,
      message:
        'Gemini no limite temporário no momento. O robô continua operando pelo Banco de Dados.',
    };
  }

  const isAuth =
    /403|PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(raw) ||
    /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(detail);
  if (isAuth) {
    return {
      isQuota: false,
      isAuth: true,
      isTransient: false,
      message:
        'Chave de acesso não validada no momento. O robô continua operando pelo nosso Banco de Dados.',
    };
  }

  return {
    isQuota: false,
    isAuth: false,
    isTransient: false,
    message: detail.slice(0, 320) || 'Erro ao processar inteligência de Jhon.',
  };
}

function getFastThinkingConfig(model: string) {
  if (model === 'gemini-3.1-flash-lite') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } };
  }
  if (model === 'gemini-4-hydrogen') {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  return {};
}

function needsWebSearch(text: string): boolean {
  return /\b(pesquis|busca|buscar|procure|google|not[íi]cia|elei[çc][ãa]o|elei[cç][õo]es|eleitoral|candidat|urna|presidente|governador|prefeito|senador|deputado|pre[çc]o|cota[çc][ãa]o|d[óo]lar|bitcoin|bolsa|ibovespa|selic|clima|tempo|previs[ãa]o|hoje|agora|2025|2026|tempo\s+real|link|site oficial|quem [ée]|placar|resultado|campeonato|endere[çc]o)\b/i.test(
    text,
  );
}

function needsHeavyBuilder(text: string): boolean {
  return /\b(crie|criar|cria|fa[çc]a|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|site|sistema|pdv|folha de pagamento|ponto eletr[ôo]nico|dashboard|painel|aplicativo|html|c[óo]digo|script|relat[óo]rio)\b/i.test(
    text,
  );
}

function mayNeedUiTools(text: string): boolean {
  return /\b(abre|abrir|abra|crie|criar|cria|fa[çc]a|fazer|faz|monte|montar|construa|gere|mostra|mostre|toca|tocar|toque|liga|ativa|coloca|bota|poe|sintoniza|ouvir|assistir|ver|edita|fecha|feche|tira|tire|oculta|pausa|para|desliga|pr[óo]xim|anterior|muta|silencia|foto|gps|mapa|turis|tur[íi]stic|flutuante|resposta|r[áa]dio|m[úu]sica|tv|youtube|site|sistema|pdv|folha|ponto|modelo|est[úu]dio|mem[óo]ria|backup|link)\b/i.test(
    text,
  );
}

function extractInlineTranscript(rawReply: string): {
  transcript?: string;
  cleanReply: string;
} {
  const match = rawReply.match(/^\s*\[\[PERGUNTA:\s*([\s\S]*?)\]\]\s*/i);
  if (!match) {
    return { cleanReply: rawReply };
  }
  const transcript = match[1].trim();
  const cleanReply = rawReply.slice(match[0].length).trim();
  return {
    transcript: transcript || undefined,
    cleanReply,
  };
}

export interface RunRobotMindParams {
  message?: string;
  audioBase64?: string;
  mimeType?: string;
  partialTranscript?: string;
  history: HistoryTurn[];
  speak: boolean;
  userLocation?: { lat: number; lng: number };
  robotConfig?: {
    robotName?: string;
    robotPersonalityPrompt?: string;
    engineMode?: RobotSourceMode;
  };
}

export async function runRobotMindStream(
  params: RunRobotMindParams,
  onEvent?: (event: ThinkStreamEvent) => void,
): Promise<ThinkResult> {
  const startedAt = Date.now();
  const effectiveMessage = (params.message ?? '').trim();
  const partialHint = (params.partialTranscript ?? '').trim();
  let capturedTranscript: string | undefined = partialHint || undefined;

  const effectiveName =
    params.robotConfig?.robotName?.trim().slice(0, 60) || 'Jhon';

  const runOfflineBackupFlow = async (
    queryText: string,
    hasAudioWithoutTranscript = false,
    audioFailureCause: 'api-overload' | 'no-audio' = 'no-audio',
  ): Promise<ThinkResult> => {
    const cleanQuery = queryText.trim();
    if (hasAudioWithoutTranscript && !cleanQuery) {
      const apiStatus = getApiRouterStatus();
      const mindMs = Date.now() - startedAt;
      const noticeResult: ThinkResult = {
        transcript: 'Comando de voz',
        replyText:
          audioFailureCause === 'api-overload'
            ? 'O servidor da IA está com alta demanda ou limite temporário neste instante e não conseguiu transcrever seu áudio. Tente falar novamente em alguns segundos ou digite sua pergunta abaixo.'
            : 'Não consegui captar fala clara pelo microfone. Fale um pouco mais perto do microfone ou digite sua pergunta abaixo.',
        audioBase64: null,
        workspaceArtifact: null,
        citySearchResult: null,
        links: [],
        action: null,
        activeRouter: 'backup-kb-voice-ready',
        sourceMode: 'backup-kb',
        apiStatus,
        timings: { mindMs, totalMs: mindMs },
      };
      onEvent?.({ type: 'preview', result: noticeResult });
      onEvent?.({ type: 'done', result: noticeResult });
      return noticeResult;
    }

    if (params.audioBase64 && cleanQuery) {
      onEvent?.({ type: 'transcript', text: cleanQuery });
    }

    const kbRes = await queryJhonBackupKb({
      queryText: cleanQuery || 'ajuda ferramentas',
      robotName: effectiveName,
      userLocation: params.userLocation,
    });
    const mindMs = Date.now() - startedAt;
    const apiStatus = getApiRouterStatus();
    const result: ThinkResult = {
      ...(cleanQuery && params.audioBase64 ? { transcript: cleanQuery } : {}),
      replyText: kbRes.replyText,
      audioBase64: null,
      workspaceArtifact: kbRes.workspaceArtifact,
      citySearchResult: kbRes.citySearchResult ?? null,
      mediaCommand: kbRes.mediaCommand ?? null,
      links: kbRes.links,
      action: kbRes.action,
      activeRouter: kbRes.activeRouter,
      sourceMode: 'backup-kb',
      apiStatus,
      timings: {
        mindMs,
        totalMs: mindMs,
      },
    };
    onEvent?.({ type: 'preview', result });
    onEvent?.({ type: 'done', result });
    return result;
  };

  const extraPrompt = params.robotConfig?.robotPersonalityPrompt
    ?.trim()
    .slice(0, 2000);
  const dynamicSystemInstruction = `${ROBOT_SYSTEM_INSTRUCTION.replace(/Jhon/g, effectiveName)}${
    extraPrompt
      ? `\n\nInstruções adicionais configuradas pelo Administrador Raimundo Netto:\n${extraPrompt}`
      : ''
  }`;

  const materializeCustomResult = async (
    customRes: CustomAiCallResult,
    transcriptOverride?: string,
  ): Promise<ThinkResult> => {
    const resolvedTranscript =
      transcriptOverride ||
      customRes.transcript ||
      partialHint ||
      (params.audioBase64 ? 'Comando de voz' : undefined);
    if (params.audioBase64 && resolvedTranscript) {
      onEvent?.({ type: 'transcript', text: resolvedTranscript });
    }

    let workspaceArtifact: WorkspacePayload | null = null;
    let action: ThinkResult['action'] = null;
    const intentText = resolvedTranscript || effectiveMessage || partialHint || '';
    const rawIntentCheck = intentText
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const customProhibited =
      /\b(nao abre|nao abra|nao abrir|nao pode abrir|sem abrir|nao quero que abra|so responde|so fala)\b/.test(
        rawIntentCheck,
      );
    const customHasOrder =
      !customProhibited &&
      /\b(abre|abrir|abra|crie|criar|cria|faca|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|desenvolva|mostra|mostrar|mostre)\b/.test(
        rawIntentCheck,
      );
    const explicitLinksOrder =
      customHasOrder &&
      /\b(links|link|painel|aba|terminal|pesquisa)\b/.test(rawIntentCheck);
    if (customRes.htmlContent && customHasOrder) {
      workspaceArtifact = {
        title: `Projeto ${effectiveName}`,
        mode: 'preview',
        htmlContent: customRes.htmlContent,
        codeOrTerminal: customRes.htmlContent,
        summary: customRes.text,
        links: customRes.links,
      };
      action = 'open_workspace';
    } else if (customRes.citySearchResult && customHasOrder) {
      action = 'open_photos';
    } else if (customRes.links.length > 0 && explicitLinksOrder) {
      workspaceArtifact = {
        title: `Pesquisa Multi-API • ${effectiveName}`,
        mode: 'links',
        summary: customRes.text,
        links: customRes.links,
      };
      action = 'open_workspace';
    }

    let mediaCommand: MediaCommandPayload | null = null;
    let customCityResult = customRes.citySearchResult;
    if (!workspaceArtifact && !customCityResult) {
      const inferred = detectMediaIntentFromText(intentText);
      if (inferred) {
        mediaCommand = {
          mode: inferred.mode,
          action: inferred.action,
          query: inferred.query,
          orderedQueue: inferred.orderedQueue,
          autoPlay: inferred.action === 'play' || inferred.action === 'open',
        };
        if (inferred.action === 'play' || inferred.action === 'open') {
          try {
            const resolved = await resolveMediaWithBudget(
              {
                mode: inferred.mode,
                query: inferred.query,
                orderedQueue: inferred.orderedQueue,
              },
              1200,
            );
            if (resolved) {
              mediaCommand = {
                ...mediaCommand,
                items: resolved.items,
                providersUsed: resolved.providersUsed,
                hasYoutubeKey: resolved.hasYoutubeKey,
              };
            }
          } catch {
            // Keep basic payload
          }
        }
        action = 'open_media';
      } else if (customHasOrder) {
        if (/\b(fecha|fechar|feche|esconder|ocultar)\b.*\b(aba|painel|terminal|janela)\b/.test(rawIntentCheck)) {
          action = 'close_workspace';
        } else if (/\b(gps|mapa|localizac|onde fica|coordenad)\b/.test(rawIntentCheck)) {
          const gpsPlaceMatch = intentText.match(
            /(?:gps\s+(?:de|da|do|em|para)|localiza[çc][ãa]o\s+(?:de|da|do|em)|onde\s+fica|coordenadas\s+(?:de|da|do)|endere[çc]o\s+(?:de|da|do))\s+([a-zA-ZÀ-ÿ0-9\s,.-]{2,90})/i,
          );
          if (gpsPlaceMatch?.[1]?.trim()) {
            try {
              customCityResult = await searchCityPhotosAndPlace(
                gpsPlaceMatch[1].replace(/[?!.]+$/g, '').trim(),
                params.userLocation,
              );
            } catch {
              // Keep open_gps
            }
          }
          action = 'open_gps';
        } else if (/\b(foto|fotos|imagem|imagens)\b/.test(rawIntentCheck)) {
          const kbPhoto = await queryJhonBackupKb({
            queryText: intentText,
            robotName: effectiveName,
            userLocation: params.userLocation,
          });
          if (kbPhoto.citySearchResult) {
            customCityResult = kbPhoto.citySearchResult;
            action = 'open_photos';
          }
        } else if (/\b(estudio|editor de foto|editor de video|editar foto|editar video)\b/.test(rawIntentCheck)) {
          action = 'open_studio';
        } else if (/\b(modelos|templates|catalogo)\b/.test(rawIntentCheck)) {
          action = 'open_templates';
        } else if (/\b(memoria|historico|backup|banco do jhon)\b/.test(rawIntentCheck)) {
          action = 'open_memory';
        } else if (
          /\b(site|sistema|pdv|folha|ponto|loja|painel|dashboard|app|aplicativo|pagina|calculadora)\b/.test(
            rawIntentCheck,
          )
        ) {
          const kbBuild = await queryJhonBackupKb({
            queryText: intentText,
            robotName: effectiveName,
            userLocation: params.userLocation,
          });
          if (kbBuild.workspaceArtifact) {
            workspaceArtifact = kbBuild.workspaceArtifact;
            action = 'open_workspace';
          }
        }
      }
    }

    if (intentText && customRes.text) {
      recordLearnedQa({
        question: intentText,
        answer: customRes.text,
        action,
        links: customRes.links,
        category: `Multi-API (${customRes.slot.label})`,
      });
    }

    const mindMs = Date.now() - startedAt;
    const apiStatus = getApiRouterStatus();
    const result: ThinkResult = {
      ...(resolvedTranscript && params.audioBase64 ? { transcript: resolvedTranscript } : {}),
      replyText: customRes.text,
      audioBase64: customRes.audioBase64,
      workspaceArtifact,
      citySearchResult: customCityResult,
      mediaCommand,
      links: customRes.links,
      action,
      activeRouter: `${customRes.slot.label} · ${customRes.slot.model}`,
      sourceMode: 'gemini-api',
      apiStatus,
      timings: {
        mindMs,
        totalMs: mindMs,
      },
    };
    onEvent?.({ type: 'preview', result });
    onEvent?.({ type: 'done', result });
    return result;
  };

  const runCustomClusterFlow = async (): Promise<ThinkResult | null> => {
    if (getConfiguredCustomAiSlots().length === 0) return null;

    let preTranscribed: string | undefined;
    if (params.audioBase64 && !effectiveMessage && hasFastCustomAudioStt()) {
      preTranscribed =
        (await transcribeViaCustomWhisperPool(
          params.audioBase64,
          params.mimeType || 'audio/webm',
        )) || undefined;
    }

    const queryPrompt =
      effectiveMessage ||
      preTranscribed ||
      partialHint ||
      (params.audioBase64
        ? 'Ouça e responda a pergunta de voz do usuário em português do Brasil.'
        : '');
    if (!queryPrompt) return null;

    const isGeoCustomQuery =
      /\b(gps|mapa|localiza[çc][ãa]o|onde\s+(fica|estou|tem)|ponto\s+tur[íi]stic|cidade|clima|tempo|previs[ãa]o|rota|dist[âa]ncia|endere[çc]o|coordenada)/i.test(
        queryPrompt,
      );

    const customRes = await runCustomAiPoolFailover({
      prompt: queryPrompt,
      systemInstruction: dynamicSystemInstruction,
      history: params.history,
      audioBase64: preTranscribed ? undefined : params.audioBase64,
      mimeType: params.mimeType,
      speak: params.speak,
      userLocation: isGeoCustomQuery ? params.userLocation : undefined,
      maxWavesConcurrency: 6,
      timeoutMs: 3200,
    });
    if (!customRes) return null;
    return materializeCustomResult(customRes, preTranscribed);
  };

  if (!effectiveMessage && !params.audioBase64) {
    throw new Error('Mensagem vazia.');
  }

  const tryUltraFastCommandRoute = async (
    rawCommand: string,
    transcriptText?: string,
  ): Promise<ThinkResult | null> => {
    const cleanCmd = rawCommand.trim();
    if (!cleanCmd) return null;
    const norm = cleanCmd
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    if (
      /\b(nao abre|nao abra|nao abrir|nao pode abrir|sem abrir|so responde|so fala)\b/.test(
        norm,
      )
    ) {
      return null;
    }

    const emitFast = (
      replyText: string,
      action: ThinkResult['action'],
      mediaCommand: MediaCommandPayload | null = null,
      cityResult: CitySearchResult | null = null,
      routerName = 'fast-command-core',
    ): ThinkResult => {
      if (params.audioBase64 && transcriptText) {
        onEvent?.({ type: 'transcript', text: transcriptText });
      }
      const mindMs = Math.max(1, Date.now() - startedAt);
      const resObj: ThinkResult = {
        ...(transcriptText && params.audioBase64 ? { transcript: transcriptText } : {}),
        replyText,
        audioBase64: null,
        workspaceArtifact: null,
        citySearchResult: cityResult,
        mediaCommand,
        links: [],
        action,
        activeRouter: routerName,
        sourceMode: 'gemini-api',
        apiStatus: getApiRouterStatus(),
        timings: { mindMs, ttsMs: 0, totalMs: mindMs },
      };
      onEvent?.({ type: 'preview', result: resObj });
      onEvent?.({ type: 'done', result: resObj });
      return resObj;
    };

    // 1. Instant greetings & identity/clock queries (< 2ms)
    if (
      /^(?:jhon[,\s!]*)?(?:oi|ola|e ai|tudo bem|tudo bom|bom dia|boa tarde|boa noite|alo|alou)(?:[,\s!]+jhon)?[!?.]*$/i.test(
        norm,
      )
    ) {
      return emitFast(
        `Oi! Aqui é o ${effectiveName}. Como posso te ajudar agora?`,
        null,
        null,
        null,
        'fast-greeting-core',
      );
    }
    if (
      /^(?:jhon[,\s!]*)?(?:qual (?:e )?o? ?seu nome|quem e voce|como voce se chama)(?:[,\s!]+jhon)?[?!.]*$/i.test(
        norm,
      )
    ) {
      return emitFast(
        `Eu sou o ${effectiveName}, seu assistente holográfico em 3D. Pode falar comigo!`,
        null,
        null,
        null,
        'fast-identity-core',
      );
    }
    if (
      /^(?:jhon[,\s!]*)?(?:que horas sao|que hora e|me diz as horas|hora atual)[?!.]*$/i.test(
        norm,
      )
    ) {
      const nowTime = new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date());
      return emitFast(
        `Agora são ${nowTime} pelo horário de Brasília.`,
        null,
        null,
        null,
        'fast-clock-core',
      );
    }
    if (
      /^(?:jhon[,\s!]*)?(?:que dia e hoje|qual a data de hoje|data de hoje)[?!.]*$/i.test(
        norm,
      )
    ) {
      const nowDate = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date());
      return emitFast(
        `Hoje é ${nowDate}.`,
        null,
        null,
        null,
        'fast-date-core',
      );
    }

    if (
      /\b(atualizac|novidad|versao|sobre\s+(?:o\s+)?jhon|sobre\s+voce|sobre\s+ele|o\s+que\s+voce\s+faz|quais\s+(?:sao\s+)?(?:as\s+)?suas\s+func|o\s+que\s+tem\s+de\s+novo|me\s+fala\s+sobre\s+voce|quais\s+suas\s+atualizac)\b/i.test(
        norm,
      ) &&
      !/\b(eleic|noticia|tempo|clima|preco|dolar|bitcoin|placar|jogo)\b/i.test(norm)
    ) {
      return emitFast(
        `Estou na versão Dezembro 2026! Agora respondo em milissegundos com APIs paralelas e áudio rápido, só falo quando você pergunta, não abro a aba de resposta sem sua ordem e organizei TV ao Vivo, Rádio, Música e Pontos Turísticos 3D dentro da aba de mídia, além de pesquisa web ao vivo.`,
        null,
        null,
        null,
        'fast-updates-core',
      );
    }

    // 2. Instant floating TV showcase toggle & close workspace commands
    if (
      /\b(mostra|mostrar|mostre|abre|abrir|abra|coloca|colocar|coloque|ativa|ativar|ative)\b.*\b(flutuante\s+da\s+tv|tv\s+flutuante|miniatura\s+da\s+tv)\b/i.test(
        norm,
      )
    ) {
      return emitFast(
        'Mostrei o flutuante da TV na tela principal.',
        'open_tv_showcase',
        null,
        null,
        'fast-tv-showcase-core',
      );
    }
    if (
      /\b(tira|tirar|tire|fecha|fechar|feche|oculta|ocultar|esconde|esconder|remove|remover)\b.*\b(flutuante\s+da\s+tv|tv\s+flutuante|miniatura\s+da\s+tv)\b/i.test(
        norm,
      )
    ) {
      return emitFast(
        'Ocultei o flutuante da TV. Ela segue disponível na aba TV ao Vivo.',
        'close_tv_showcase',
        null,
        null,
        'fast-tv-showcase-core',
      );
    }
    if (
      /\b(abre|abrir|abra|mostra|mostrar|mostre|ir para|vai para|ver)\b.*\b(ponto\s+turistico|pontos\s+turisticos|turismo)\b/i.test(
        norm,
      )
    ) {
      return emitFast(
        'Abri os Pontos Turísticos 3D dentro da aba de Rádio, Música e Vídeos.',
        'open_tourism',
        null,
        null,
        'fast-tourism-core',
      );
    }
    if (
      /\b(abre|abrir|abra|mostra|mostrar|mostre|ir para|vai para|ver)\b.*\b(aba\s+(?:de\s+)?resposta|painel\s+(?:de\s+)?resposta|ultima\s+resposta)\b/i.test(
        norm,
      )
    ) {
      return emitFast(
        'Abri a aba de resposta para você.',
        'open_response',
        null,
        null,
        'fast-response-tab-core',
      );
    }
    if (
      /\b(fecha|fechar|feche|esconder|ocultar)\b.*\b(aba|painel|terminal|janela|tela)\b/.test(
        norm,
      )
    ) {
      return emitFast(
        'Pronto, fechei a janela para você.',
        'close_workspace',
      );
    }

    // 3. Instant media control & playback commands (Rádio, TV, Música, YouTube)
    const inferredMedia = detectMediaIntentFromText(cleanCmd);
    if (inferredMedia) {
      let mediaCmd: MediaCommandPayload = {
        mode: inferredMedia.mode,
        action: inferredMedia.action,
        query: inferredMedia.query,
        orderedQueue: inferredMedia.orderedQueue,
        autoPlay:
          inferredMedia.action === 'play' || inferredMedia.action === 'open',
      };
      if (inferredMedia.action === 'play' || inferredMedia.action === 'open') {
        const resolved = await resolveMediaWithBudget(
          {
            mode: inferredMedia.mode,
            query: inferredMedia.query,
            orderedQueue: inferredMedia.orderedQueue,
          },
          650,
        ).catch(() => null);
        if (resolved) {
          mediaCmd = {
            ...mediaCmd,
            items: resolved.items,
            providersUsed: resolved.providersUsed,
            hasYoutubeKey: resolved.hasYoutubeKey,
          };
        }
      }
      const mediaReply =
        inferredMedia.action === 'close'
          ? 'Fechei o player de mídia.'
          : inferredMedia.action === 'pause'
            ? 'Player pausado.'
            : inferredMedia.action === 'next'
              ? 'Pulando para o próximo agora.'
              : inferredMedia.action === 'previous'
                ? 'Voltando para o anterior.'
                : inferredMedia.mode === 'tv'
                  ? 'Abri a TV ao vivo para você.'
                  : inferredMedia.mode === 'radio'
                    ? 'Sintonizando a rádio agora para você.'
                    : 'Tocando sua seleção de músicas agora.';
      return emitFast(mediaReply, 'open_media', mediaCmd, null, 'fast-media-core');
    }

    // 4. Instant UI workspace navigation commands (simple direct orders)
    if (
      /^(?:jhon[,\s]+)?(?:abre|abrir|abra|mostra|mostrar|mostre|ir para|vai para)\s+(?:o|a|os|as)?\s*(gps|mapa|minha localizacao|onde estou)\b/i.test(
        norm,
      )
    ) {
      return emitFast('Abri o mapa GPS ao vivo na tela.', 'open_gps');
    }
    if (
      /^(?:jhon[,\s]+)?(?:abre|abrir|abra|mostra|mostrar|mostre)\s+(?:o|a|os|as)?\s*(estudio|editor de foto|editor de video|editor)\b/i.test(
        norm,
      )
    ) {
      return emitFast('Abri o estúdio de edição para você.', 'open_studio');
    }
    if (
      /^(?:jhon[,\s]+)?(?:abre|abrir|abra|mostra|mostrar|mostre)\s+(?:o|a|os|as)?\s*(modelos|templates|catalogo)\b/i.test(
        norm,
      )
    ) {
      return emitFast('Abri o catálogo de modelos prontos para você.', 'open_templates');
    }
    if (
      /^(?:jhon[,\s]+)?(?:abre|abrir|abra|mostra|mostrar|mostre)\s+(?:o|a|os|as)?\s*(memoria|historico|backup|banco)\b/i.test(
        norm,
      )
    ) {
      return emitFast('Abri a aba de memória e backup.', 'open_memory');
    }

    return null;
  };

  // Ultra-fast direct path on typed text OR verified browser voice hint (< 5ms - 650ms)
  if (effectiveMessage) {
    const fastDirect = await tryUltraFastCommandRoute(effectiveMessage);
    if (fastDirect) return fastDirect;
  } else if (
    params.audioBase64 &&
    partialHint.length >= 3 &&
    !/^(legendas?|inscreva-se|obrigado por assistir|amara\.org|subtitles?|music|aplausos|silencio|\W+)$/i.test(
      partialHint,
    )
  ) {
    const fastHintDirect = await tryUltraFastCommandRoute(partialHint, partialHint);
    if (fastHintDirect) return fastHintDirect;
  }

  // Always keep Gemini + Multi-API Pool active (never lock voice/audio into offline bank)
  const geminiSlots = getConfiguredGeminiSlots();
  const readyGeminiSlots = geminiSlots.filter((s) => isPoolSlotReady(s.id));

  if (!shouldTryGeminiApi() || readyGeminiSlots.length === 0) {
    const customWinner = await runCustomClusterFlow();
    if (customWinner) return customWinner;

    if (geminiSlots.length === 0) {
      return runOfflineBackupFlow(
        effectiveMessage || partialHint,
        Boolean(params.audioBase64 && !effectiveMessage && !partialHint),
      );
    }
  }

  const safeAudioMime =
    params.mimeType && /^audio\/(webm|ogg|mp4|mpeg|wav|aac)/i.test(params.mimeType)
      ? params.mimeType.split(';')[0]
      : 'audio/webm';

  const contents: Content[] = params.history.slice(-4).map((turn) => ({
    role: turn.role === 'user' ? 'user' : 'model',
    parts: [{ text: turn.text.slice(0, 400) }],
  }));

  if (params.audioBase64 && !params.message) {
    contents.push({
      role: 'user',
      parts: [
        {
          inlineData: {
            mimeType: safeAudioMime,
            data: params.audioBase64,
          },
        },
        {
          text: `[Responda sempre em Português do Brasil]
Ouça o áudio completo abaixo com máxima atenção.
- Se houver apenas silêncio, ruído ambiente, clique, respiração ou som sem fala humana clara em português, responda exatamente: [SILENCIO] (sem executar nenhuma ferramenta).
- Caso contrário, comece sua resposta textual na primeira linha com [[PERGUNTA: transcrição exata em português do que foi falado]] e logo abaixo dê sua resposta ou execute somente a ferramenta que o usuário realmente pediu.`,
        },
      ],
    });
  } else {
    contents.push({
      role: 'user',
      parts: [
        {
          text: `[Responda sempre em Português do Brasil]\n${effectiveMessage}`,
        },
      ],
    });
  }

  const functionDeclarations = [
    openWorkspacePreviewDeclaration,
    closeWorkspaceDeclaration,
    openResponseTabDeclaration,
    openTourismTabDeclaration,
    openTvShowcaseDeclaration,
    closeTvShowcaseDeclaration,
    openMemoryTabDeclaration,
    openTemplatesTabDeclaration,
    openStudioTabDeclaration,
    searchCityPhotosAndGpsDeclaration,
    openGpsTabDeclaration,
    controlMediaPlayerDeclaration,
  ];

  // Enable Google Search only when explicitly needed on text, and attach UI tools only when potentially relevant
  const enableSearch = effectiveMessage
    ? needsWebSearch(effectiveMessage)
    : false;
  const useBuilderFirst = effectiveMessage
    ? needsHeavyBuilder(effectiveMessage)
    : false;
  const attachUiTools =
    Boolean(params.audioBase64 && !effectiveMessage) ||
    useBuilderFirst ||
    (effectiveMessage ? mayNeedUiTools(effectiveMessage) : true);
  const orderedRouters = useBuilderFirst
    ? (['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const)
    : (['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const);

  // Launch ultra-fast Whisper / Custom Audio + Custom AI race IN PARALLEL with Gemini!
  const hasCustomSlots = getConfiguredCustomAiSlots().length > 0;
  const hasCustomAudio = hasFastCustomAudioStt();
  const parallelResearchText = effectiveMessage || partialHint;

  type SidekickRaceWinner = {
    result?: CustomAiCallResult;
    fastDirectResult?: ThinkResult;
    transcript?: string;
  } | null;

  const parallelCustomPromise: Promise<SidekickRaceWinner> =
    !useBuilderFirst && (hasCustomSlots || hasCustomAudio)
      ? (async (): Promise<SidekickRaceWinner> => {
          try {
            if (params.audioBase64 && !effectiveMessage) {
              if (hasCustomAudio) {
                const fastTranscript = await transcribeViaCustomWhisperPool(
                  params.audioBase64,
                  safeAudioMime,
                );
                if (fastTranscript) {
                  // Execute direct voice command IMMEDIATELY if Whisper caught a fast command!
                  const fastVoiceCmd = await tryUltraFastCommandRoute(
                    fastTranscript,
                    fastTranscript,
                  );
                  if (fastVoiceCmd) {
                    return { fastDirectResult: fastVoiceCmd, transcript: fastTranscript };
                  }
                  if (!hasCustomSlots) return null;
                  const isGeoTranscript =
                    /\b(gps|mapa|localiza[çc][ãa]o|onde\s+(fica|estou|tem)|ponto\s+tur[íi]stic|cidade|clima|tempo|previs[ãa]o|rota|dist[âa]ncia|endere[çc]o|coordenada)/i.test(
                      fastTranscript,
                    );
                  const winner = await runParallelCustomSidekick({
                    prompt: fastTranscript,
                    systemInstruction: dynamicSystemInstruction,
                    history: params.history,
                    userLocation: isGeoTranscript ? params.userLocation : undefined,
                    speak: params.speak,
                    budgetMs: 1350,
                    maxTokens: 200,
                  });
                  return winner ? { result: winner, transcript: fastTranscript } : null;
                }
              }
              if (hasCustomSlots) {
                const promptToUse =
                  partialHint ||
                  'Ouça e responda a pergunta de voz do usuário em português do Brasil.';
                const isGeoHint =
                  /\b(gps|mapa|localiza[çc][ãa]o|onde\s+(fica|estou|tem)|ponto\s+tur[íi]stic|cidade|clima|tempo|previs[ãa]o|rota|dist[âa]ncia|endere[çc]o|coordenada)/i.test(
                    promptToUse,
                  );
                const winner = await runParallelCustomSidekick({
                  prompt: promptToUse,
                  systemInstruction: dynamicSystemInstruction,
                  history: params.history,
                  audioBase64: params.audioBase64,
                  mimeType: safeAudioMime,
                  userLocation: isGeoHint ? params.userLocation : undefined,
                  speak: params.speak,
                  budgetMs: 1400,
                  maxTokens: 200,
                });
                return winner ? { result: winner } : null;
              }
              return null;
            }
            if (!parallelResearchText || !hasCustomSlots) return null;
            const isGeoText =
              /\b(gps|mapa|localiza[çc][ãa]o|onde\s+(fica|estou|tem)|ponto\s+tur[íi]stic|cidade|clima|tempo|previs[ãa]o|rota|dist[âa]ncia|endere[çc]o|coordenada)/i.test(
                parallelResearchText,
              );
            const winner = await runParallelCustomSidekick({
              prompt: parallelResearchText,
              systemInstruction: dynamicSystemInstruction,
              history: params.history,
              userLocation: isGeoText ? params.userLocation : undefined,
              speak: params.speak,
              budgetMs: 1400,
              maxTokens: 220,
            });
            return winner ? { result: winner } : null;
          } catch {
            return null;
          }
        })()
      : Promise.resolve(null);

  // Use mutable holder object + early abort controller so we NEVER wait for Gemini TTFT if Custom Audio/AI already won!
  const raceState = {
    wonByGemini: false,
    quickRaceAbort: false,
    sidekickWinner: null as SidekickRaceWinner,
  };
  let resolveSidekickEarly: ((win: NonNullable<SidekickRaceWinner>) => void) | null = null;
  const sidekickEarlyPromise = new Promise<NonNullable<SidekickRaceWinner>>((resolve) => {
    resolveSidekickEarly = resolve;
  });

  if (!useBuilderFirst && !enableSearch && (hasCustomSlots || hasCustomAudio)) {
    void parallelCustomPromise.then((win) => {
      if (win && !raceState.wonByGemini) {
        raceState.sidekickWinner = win;
        resolveSidekickEarly?.(win);
      }
    });
  }

  const tools = enableSearch
    ? attachUiTools
      ? [{ googleSearch: {} }, { functionDeclarations }]
      : [{ googleSearch: {} }]
    : attachUiTools
      ? [{ functionDeclarations }]
      : [];

  type StreamFunctionCall = { name?: string; args?: unknown };
  let selectedRouter: string = orderedRouters[0];
  let activeAiClient: GoogleGenAI | null = null;
  let streamedReply = '';
  const collectedLinks: GroundingLink[] = [];
  const seenLinkUris = new Set<string>();
  const collectedCalls: StreamFunctionCall[] = [];
  let succeeded = false;
  let lastError: unknown = null;

  const consumeStream = async (
    aiClient: GoogleGenAI,
    model: string,
    contentsToSend: Content[],
    useSearchTool: boolean,
  ) => {
    const thinkingCfg = getFastThinkingConfig(model);
    const activeTools = useSearchTool
      ? tools
      : attachUiTools
        ? [{ functionDeclarations }]
        : [];
    const stream = await aiClient.models.generateContentStream({
      model,
      contents: contentsToSend,
      config: {
        systemInstruction: dynamicSystemInstruction,
        ...thinkingCfg,
        maxOutputTokens: useBuilderFirst ? 8192 : 130,
        ...(activeTools.length > 0 ? { tools: activeTools } : {}),
        ...(useSearchTool
          ? { toolConfig: { includeServerSideToolInvocations: true } }
          : {}),
      },
    });

    for await (const chunk of stream) {
      if (raceState.sidekickWinner && streamedReply.length === 0 && collectedCalls.length === 0) {
        raceState.quickRaceAbort = true;
        break;
      }
      const deltaText = chunk.text ?? '';
      if (deltaText) {
        streamedReply += deltaText;
        onEvent?.({ type: 'delta', text: deltaText });
      }
      if (Array.isArray(chunk.functionCalls)) {
        for (const fc of chunk.functionCalls) {
          collectedCalls.push({ name: fc.name, args: fc.args });
        }
      }
      for (const link of extractSafeGroundingLinks(chunk)) {
        if (!seenLinkUris.has(link.uri)) {
          seenLinkUris.add(link.uri);
          collectedLinks.push(link);
        }
      }
    }
  };

  const slotsToTry = [
    ...readyGeminiSlots,
    ...geminiSlots.filter((s) => !readyGeminiSlots.includes(s)),
  ];

  const runGeminiLoop = async () => {
    for (const keySlot of slotsToTry) {
      const slotAi = getGeminiClient(keySlot.apiKey);
      const slotStart = Date.now();
      let slotAuthFailed = false;
      let slotQuotaFailed = false;
      let slotTransientFailed = false;

      for (const model of orderedRouters) {
        if (raceState.sidekickWinner && !streamedReply) {
          raceState.quickRaceAbort = true;
          break;
        }
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            await consumeStream(slotAi, model, contents, enableSearch);
            if (raceState.quickRaceAbort || (raceState.sidekickWinner && !streamedReply && collectedCalls.length === 0)) {
              raceState.quickRaceAbort = true;
              break;
            }
            selectedRouter = `${model} (${keySlot.label})`;
            activeAiClient = slotAi;
            markPoolSlotSuccess(keySlot.id, Date.now() - slotStart);
            succeeded = true;
            raceState.wonByGemini = true;
            break;
          } catch (err) {
            lastError = err;
            streamedReply = '';
            collectedCalls.length = 0;
            if (raceState.sidekickWinner) {
              raceState.quickRaceAbort = true;
              break;
            }
            const errInfo = formatGeminiErrorMessage(err);
            console.warn(
              `Mind stream ${keySlot.label}/${model} (try ${attempt + 1}) fallback:`,
              errInfo.message,
            );

            if (errInfo.isAuth) {
              slotAuthFailed = true;
              markPoolSlotCooldown(keySlot.id, errInfo.message, 120_000);
              break;
            }

            if (errInfo.isTransient && attempt === 0) {
              slotTransientFailed = true;
              await new Promise((r) => setTimeout(r, 80));
              continue;
            }

            if (errInfo.isTransient) slotTransientFailed = true;
            if (errInfo.isQuota) slotQuotaFailed = true;

            if (enableSearch) {
              try {
                await consumeStream(slotAi, model, contents, false);
                selectedRouter = `${model}-backup (${keySlot.label})`;
                activeAiClient = slotAi;
                markPoolSlotSuccess(keySlot.id, Date.now() - slotStart);
                succeeded = true;
                raceState.wonByGemini = true;
                break;
              } catch (err2) {
                lastError = err2;
                streamedReply = '';
                collectedCalls.length = 0;
                const errInfo2 = formatGeminiErrorMessage(err2);
                if (errInfo2.isAuth) {
                  slotAuthFailed = true;
                  markPoolSlotCooldown(keySlot.id, errInfo2.message, 120_000);
                  break;
                }
                if (errInfo2.isTransient) slotTransientFailed = true;
                if (errInfo2.isQuota) slotQuotaFailed = true;
              }
            }
            break;
          }
        }
        if (succeeded || slotAuthFailed || raceState.quickRaceAbort) break;
      }

      if (succeeded || raceState.quickRaceAbort) break;
      if (!slotAuthFailed && (slotQuotaFailed || slotTransientFailed)) {
        const msg = formatGeminiErrorMessage(lastError).message;
        markPoolSlotCooldown(
          keySlot.id,
          msg,
          slotTransientFailed && !slotQuotaFailed ? 15_000 : 45_000,
        );
      }
    }
  };

  if (!useBuilderFirst && !enableSearch && (hasCustomSlots || hasCustomAudio)) {
    await Promise.race([
      runGeminiLoop(),
      sidekickEarlyPromise.then(() => {
        if (!streamedReply && collectedCalls.length === 0 && !succeeded) {
          raceState.quickRaceAbort = true;
        }
      }),
    ]);
  } else {
    await runGeminiLoop();
  }

  if (raceState.quickRaceAbort && raceState.sidekickWinner && !succeeded) {
    if (raceState.sidekickWinner.fastDirectResult) {
      return raceState.sidekickWinner.fastDirectResult;
    }
    if (raceState.sidekickWinner.result) {
      return materializeCustomResult(
        raceState.sidekickWinner.result,
        raceState.sidekickWinner.transcript,
      );
    }
  }

  // Dedicated voice-rescue pass: if streaming audio+tools failed across models, try dedicated STT (`gemini-3.5-transcribe` -> `gemini-4-hydrogen` -> `gemini-3.1-flash-lite`)
  if (
    !succeeded &&
    params.audioBase64 &&
    !effectiveMessage &&
    !capturedTranscript &&
    geminiSlots.length > 0
  ) {
    try {
      const rescuedText = (
        await transcribeAudioBuffer(params.audioBase64, safeAudioMime)
      ).trim();

      if (!rescuedText) {
        const emptyResult: ThinkResult = {
          transcript: '',
          replyText: '',
          audioBase64: null,
          workspaceArtifact: null,
          citySearchResult: null,
          links: [],
          action: null,
          timings: {
            mindMs: Date.now() - startedAt,
            totalMs: Date.now() - startedAt,
          },
        };
        onEvent?.({ type: 'done', result: emptyResult });
        return emptyResult;
      }

      capturedTranscript = rescuedText;
      onEvent?.({ type: 'transcript', text: rescuedText });

      // Retry Gemini as pure text using rescued transcript (lighter & avoids multimodal overload)
      const textOnlyContents: Content[] = [
        ...params.history.slice(-6).map((turn) => ({
          role: turn.role === 'user' ? ('user' as const) : ('model' as const),
          parts: [{ text: turn.text.slice(0, 800) }],
        })),
        {
          role: 'user',
          parts: [
            {
              text: `[Responda sempre em Português do Brasil]\n${rescuedText}`,
            },
          ],
        },
      ];
      const textRouters = needsHeavyBuilder(rescuedText)
        ? (['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const)
        : (['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const);
      for (const keySlot of slotsToTry) {
        const slotAi = getGeminiClient(keySlot.apiKey);
        for (const model of textRouters) {
          try {
            await consumeStream(
              slotAi,
              model,
              textOnlyContents,
              needsWebSearch(rescuedText),
            );
            selectedRouter = `${model}-stt (${keySlot.label})`;
            activeAiClient = slotAi;
            markPoolSlotSuccess(keySlot.id, Date.now() - startedAt);
            succeeded = true;
            break;
          } catch {
            streamedReply = '';
            collectedCalls.length = 0;
          }
        }
        if (succeeded) break;
      }

      // If text Gemini is still busy/throttled, answer the rescued transcript directly from Jhon's 105k KB!
      if (!succeeded) {
        return runOfflineBackupFlow(rescuedText, false);
      }
    } catch (transcribeErr) {
      lastError = transcribeErr;
    }
  }

  if (!succeeded) {
    const errInfo = formatGeminiErrorMessage(lastError);
    markGeminiFailure(errInfo.message);

    // Check if our parallel Custom Audio / Custom AI sidekick already won or run full pool failover
    const sidekickWin =
      raceState.sidekickWinner || (await parallelCustomPromise.catch(() => null));
    if (sidekickWin) {
      if (sidekickWin.fastDirectResult) return sidekickWin.fastDirectResult;
      if (sidekickWin.result) {
        return materializeCustomResult(sidekickWin.result, sidekickWin.transcript);
      }
    }

    const customWinner = await runCustomClusterFlow();
    if (customWinner) return customWinner;

    return runOfflineBackupFlow(
      effectiveMessage || capturedTranscript || partialHint,
      Boolean(
        params.audioBase64 &&
          !effectiveMessage &&
          !capturedTranscript &&
          !partialHint,
      ),
      errInfo.isTransient || errInfo.isQuota || errInfo.isAuth
        ? 'api-overload'
        : 'no-audio',
    );
  }

  markGeminiSuccess();

  // Merge any grounded research links captured by parallel Custom AI robots (max 60ms wait)
  const parallelSidekick = await Promise.race([
    parallelCustomPromise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 60)),
  ]);
  if (parallelSidekick?.result?.links?.length) {
    for (const link of parallelSidekick.result.links) {
      if (!seenLinkUris.has(link.uri)) {
        seenLinkUris.add(link.uri);
        collectedLinks.push(link);
      }
    }
  }

  const parsedInline = extractInlineTranscript(streamedReply);
  if (parsedInline.transcript) {
    capturedTranscript = parsedInline.transcript;
    onEvent?.({ type: 'transcript', text: capturedTranscript });
  }

  const cleanedStreamedReply = parsedInline.cleanReply;

  if (
    params.audioBase64 &&
    !params.message &&
    (cleanedStreamedReply.trim() === '[SILENCIO]' ||
      streamedReply.trim() === '[SILENCIO]') &&
    collectedCalls.length === 0
  ) {
    const emptyResult: ThinkResult = {
      transcript: '',
      replyText: '',
      audioBase64: null,
      workspaceArtifact: null,
      citySearchResult: null,
      links: [],
      action: null,
      timings: {
        mindMs: Date.now() - startedAt,
        totalMs: Date.now() - startedAt,
      },
    };
    onEvent?.({ type: 'done', result: emptyResult });
    return emptyResult;
  }

  const finalUserText =
    capturedTranscript || effectiveMessage || 'Comando de voz';
  let workspaceArtifact: WorkspacePayload | null = null;
  let citySearchResult: CitySearchResult | null = null;
  let mediaCommand: MediaCommandPayload | null = null;
  let action: ThinkResult['action'] = null;
  let replyText = cleanedStreamedReply.replace(/\[SILENCIO\]/g, '').trim();

  const normalizedUserIntent = finalUserText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const hasRealUserRequest =
    Boolean(finalUserText) &&
    finalUserText !== 'Comando de voz' &&
    !finalUserText.includes('[SILENCIO]') &&
    (!params.audioBase64 ||
      Boolean(capturedTranscript?.trim()) ||
      Boolean(effectiveMessage));

  const isProhibitingOpen =
    /\b(nao abre|nao abra|nao abrir|nao pode abrir|sem abrir|nao quero que abra|so responde|so fala)\b/.test(
      normalizedUserIntent,
    );
  const hasExplicitUiOrderVerb =
    /\b(abre|abrir|abra|mostra|mostrar|mostre|toca|tocar|toque|liga|ligar|ligue|ativa|ativar|ative|coloca|colocar|coloque|bota|botar|bote|poe|por|sintoniza|sintonizar|sintonize|quero ouvir|quero assistir|assistir|edita|editar|fecha|fechar|feche|tira|tirar|tire|oculta|ocultar|pausa|pausar|para|parar|desliga|desligar|proxima|proximo|anterior|muta|silencia)\b/.test(
      normalizedUserIntent,
    );
  const explicitBuildOrder =
    /\b(crie|criar|cria|faca|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|desenvolva|desenvolver)\b/.test(
      normalizedUserIntent,
    ) &&
    /\b(site|sistema|pdv|folha|ponto|loja|painel|dashboard|app|aplicativo|pagina|calculadora|preview)\b/.test(
      normalizedUserIntent,
    );
  const explicitResponseTabOrder =
    /\b(abre|abrir|abra|mostra|mostrar|mostre|exibe|exibir|vai para|ir para|ver)\b.*\b(aba\s+(?:de\s+)?resposta|painel\s+(?:de\s+)?resposta|ultima\s+resposta|aba\s+documento)\b/i.test(
      normalizedUserIntent,
    ) && !isProhibitingOpen;
  const explicitLinksTabOrder =
    /\b(abre|abrir|abra|mostra|mostrar|mostre)\b.*\b(aba\s+(?:de\s+)?links|painel\s+(?:de\s+)?links|os\s+links)\b/i.test(
      normalizedUserIntent,
    ) && !isProhibitingOpen;
  const explicitTerminalOrder =
    /\b(abre|abrir|abra|mostra|mostrar|mostre|gera|gerar|cria|criar)\b.*\b(terminal|codigo|script|aba\s+codigo)\b/i.test(
      normalizedUserIntent,
    ) && !isProhibitingOpen;
  const canExecuteUiOpen =
    hasRealUserRequest &&
    !isProhibitingOpen &&
    (hasExplicitUiOrderVerb || explicitBuildOrder);

  if (collectedCalls.length > 0 && hasRealUserRequest) {
    for (const call of collectedCalls) {
      const args = (call.args ?? {}) as Record<string, unknown>;
      if (call.name === 'open_workspace_preview') {
        if (isProhibitingOpen) continue;
        const rawMode = String(args.mode ?? 'document');
        const mode: WorkspacePayload['mode'] =
          rawMode === 'preview' ||
          rawMode === 'terminal' ||
          rawMode === 'links' ||
          rawMode === 'document'
            ? rawMode
            : 'document';

        if (mode === 'document' && !explicitResponseTabOrder) {
          continue;
        }
        if (mode === 'links' && !explicitLinksTabOrder) {
          continue;
        }
        if (mode === 'terminal' && !explicitTerminalOrder) {
          continue;
        }
        if (mode === 'preview' && !explicitBuildOrder && !hasExplicitUiOrderVerb) {
          continue;
        }

        workspaceArtifact = {
          title: String(args.title ?? 'Criação de Jhon').slice(0, 160),
          mode,
          htmlContent:
            typeof args.htmlContent === 'string'
              ? args.htmlContent.slice(0, 120000)
              : undefined,
          codeOrTerminal:
            typeof args.codeOrTerminal === 'string'
              ? args.codeOrTerminal.slice(0, 50000)
              : undefined,
          summary: String(args.summary ?? '').slice(0, 4000),
          links: [],
        };
        action = mode === 'document' ? 'open_response' : 'open_workspace';
      } else if (call.name === 'close_workspace_preview') {
        action = 'close_workspace';
      } else if (call.name === 'open_response_tab') {
        if (!explicitResponseTabOrder) continue;
        action = 'open_response';
      } else if (call.name === 'open_tourism_tab') {
        if (!canExecuteUiOpen) continue;
        action = 'open_tourism';
      } else if (call.name === 'open_tv_showcase') {
        if (!canExecuteUiOpen) continue;
        action = 'open_tv_showcase';
      } else if (call.name === 'close_tv_showcase') {
        if (!canExecuteUiOpen) continue;
        action = 'close_tv_showcase';
      } else if (call.name === 'open_memory_tab') {
        if (!canExecuteUiOpen) continue;
        action = 'open_memory';
      } else if (call.name === 'open_templates_tab') {
        if (!canExecuteUiOpen) continue;
        action = 'open_templates';
      } else if (call.name === 'open_studio_tab') {
        if (!canExecuteUiOpen) continue;
        action = 'open_studio';
      } else if (call.name === 'open_gps_tab') {
        if (
          canExecuteUiOpen &&
          /\b(gps|mapa|localizac|onde estou|onde fica|coordenad|rota|enderec)\b/i.test(
            normalizedUserIntent,
          )
        ) {
          const gpsPlaceMatch = finalUserText.match(
            /(?:gps\s+(?:de|da|do|em|para)|localiza[çc][ãa]o\s+(?:de|da|do|em)|onde\s+fica|coordenadas\s+(?:de|da|do)|endere[çc]o\s+(?:de|da|do))\s+([a-zA-ZÀ-ÿ0-9\s,.-]{2,120})/i,
          );
          if (gpsPlaceMatch?.[1]?.trim()) {
            try {
              citySearchResult = await searchCityPhotosAndPlace(
                gpsPlaceMatch[1].trim(),
                params.userLocation,
              );
            } catch {
              // Ignore lookup failure, still open GPS tab
            }
          }
          action = 'open_gps';
        }
      } else if (call.name === 'search_city_photos_and_gps') {
        if (!canExecuteUiOpen) continue;
        const cityQuery = String(args.cityQuery ?? '').trim().slice(0, 180);
        const normalizedCityTokens = cityQuery
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 3);
        const userAskedForPhotosOrGps =
          /\b(foto|fotos|imagem|imagens|gps|mapa|coordenad|localizac|onde fica|enderec|cidade|lugar|turistic)\b/i.test(
            normalizedUserIntent,
          );
        const userMentionedPlace =
          normalizedCityTokens.length > 0 &&
          normalizedCityTokens.some((token) => normalizedUserIntent.includes(token));

        if (cityQuery && userAskedForPhotosOrGps && userMentionedPlace) {
          try {
            citySearchResult = await searchCityPhotosAndPlace(
              cityQuery,
              params.userLocation,
            );
            const askedSpecificallyPhotos = /\b(foto|fotos|imagem|imagens)\b/i.test(
              normalizedUserIntent,
            );
            const askedSpecificallyGps = /\b(gps|mapa|coordenad|localizac|onde fica|enderec)\b/i.test(
              normalizedUserIntent,
            );
            action =
              askedSpecificallyGps && !askedSpecificallyPhotos
                ? 'open_gps'
                : 'open_photos';
          } catch (err) {
            console.warn(
              'City photo search error:',
              err instanceof Error ? err.message : err,
            );
          }
        }
      } else if (call.name === 'control_media_player') {
        const rawMode = String(args.mode ?? 'music');
        const mode: MediaMode =
          rawMode === 'radio' || rawMode === 'tv' || rawMode === 'music'
            ? rawMode
            : 'music';
        const rawAct = String(args.action ?? 'play');
        const mediaAction: MediaAction =
          rawAct === 'open' ||
          rawAct === 'play' ||
          rawAct === 'pause' ||
          rawAct === 'resume' ||
          rawAct === 'next' ||
          rawAct === 'previous' ||
          rawAct === 'stop' ||
          rawAct === 'close' ||
          rawAct === 'mute' ||
          rawAct === 'unmute'
            ? rawAct
            : 'play';
        if ((mediaAction === 'play' || mediaAction === 'open') && !canExecuteUiOpen) {
          continue;
        }
        const query =
          typeof args.query === 'string' && args.query.trim()
            ? args.query.trim().slice(0, 180)
            : undefined;
        const orderedQueue = Array.isArray(args.orderedQueue)
          ? args.orderedQueue
              .filter((x): x is string => typeof x === 'string')
              .map((s) => s.trim().slice(0, 120))
              .filter(Boolean)
              .slice(0, 10)
          : undefined;

        mediaCommand = {
          mode,
          action: mediaAction,
          query,
          orderedQueue,
          autoPlay: mediaAction === 'play' || mediaAction === 'open',
        };
        if (mediaAction === 'play' || mediaAction === 'open') {
          try {
            const resolved = await resolveMediaWithBudget(
              {
                mode,
                query,
                orderedQueue,
              },
              1200,
            );
            if (resolved) {
              mediaCommand = {
                ...mediaCommand,
                items: resolved.items,
                providersUsed: resolved.providersUsed,
                hasYoutubeKey: resolved.hasYoutubeKey,
              };
            }
          } catch {
            // Keep basic command so player still opens
          }
        }
        action = 'open_media';
      }
    }
  }

  // Fallback media intent check if Gemini responded with text only on a direct radio/tv/music command
  if (!mediaCommand && !workspaceArtifact && !citySearchResult && hasRealUserRequest) {
    const inferredMedia = detectMediaIntentFromText(finalUserText);
    if (inferredMedia) {
      mediaCommand = {
        mode: inferredMedia.mode,
        action: inferredMedia.action,
        query: inferredMedia.query,
        orderedQueue: inferredMedia.orderedQueue,
        autoPlay:
          inferredMedia.action === 'play' || inferredMedia.action === 'open',
      };
      if (inferredMedia.action === 'play' || inferredMedia.action === 'open') {
        try {
          const resolved = await resolveMediaWithBudget(
            {
              mode: inferredMedia.mode,
              query: inferredMedia.query,
              orderedQueue: inferredMedia.orderedQueue,
            },
            1200,
          );
          if (resolved) {
            mediaCommand = {
              ...mediaCommand,
              items: resolved.items,
              providersUsed: resolved.providersUsed,
              hasYoutubeKey: resolved.hasYoutubeKey,
            };
          }
        } catch {
          // Keep command payload
        }
      }
      action = 'open_media';
    }
  }

  const mainUserNorm = finalUserText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const mainExplicitLinksOrder =
    /\b(abre|abrir|abra|mostra|mostrar|mostre)\b.*\b(aba\s+(?:de\s+)?links|painel\s+(?:de\s+)?links|os\s+links)\b/.test(
      mainUserNorm,
    );

  if (workspaceArtifact) {
    workspaceArtifact.links = collectedLinks;
  } else if (
    collectedLinks.length > 0 &&
    mainExplicitLinksOrder &&
    action !== 'close_workspace' &&
    action !== 'open_photos' &&
    action !== 'open_gps' &&
    action !== 'open_media' &&
    action !== 'open_tourism'
  ) {
    workspaceArtifact = {
      title: `Pesquisa de ${effectiveName}`,
      mode: 'links',
      summary: replyText,
      links: collectedLinks,
    };
    action = 'open_workspace';
  }

  if (!replyText) {
    replyText = mediaCommand
      ? mediaCommand.mode === 'tv'
        ? 'Abri o player de TV ao vivo para você.'
        : mediaCommand.mode === 'radio'
          ? 'Abri o rádio ao vivo e já estou sintonizando para você.'
          : 'Abri o player de música seguindo a ordem pedida para você.'
      : citySearchResult
        ? citySearchResult.quotaExceeded
          ? 'O limite de consultas do Google Maps foi atingido no momento.'
          : `Encontrei ${citySearchResult.photos.length} fotos e a localização de ${citySearchResult.placeName} na aba Preview.`
        : workspaceArtifact
          ? workspaceArtifact.summary
            ? workspaceArtifact.summary.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')
            : `Pronto, abri ${workspaceArtifact.title} no terminal para você.`
          : action === 'open_tourism'
            ? 'Abri os Pontos Turísticos 3D dentro da aba de Rádio, Música e Vídeos.'
            : action === 'open_tv_showcase'
              ? 'Mostrei o flutuante da TV na tela principal.'
              : action === 'close_tv_showcase'
                ? 'Ocultei o flutuante da TV da tela principal.'
                : action === 'open_response'
                  ? 'Abri a aba de resposta para você.'
                  : action === 'open_gps'
                    ? 'Abri o mapa GPS ao vivo na aba Preview para você.'
                    : action === 'open_templates'
                      ? 'Abri os modelos de sites e as opções de gerenciamento para você escolher.'
                      : action === 'open_studio'
                        ? 'Abri o estúdio de edição de foto e vídeo para você.'
                        : action === 'open_memory'
                          ? 'Abri a aba de memória e backup para você.'
                          : action === 'close_workspace'
                            ? 'Pronto, fechei o terminal para você.'
                            : `Oi, eu sou o ${effectiveName}. Pode falar comigo.`;
  }

  // Auto-save live Gemini research & response into Jhon's persistent backup database
  if (finalUserText && replyText) {
    recordLearnedQa({
      question: finalUserText,
      answer: replyText,
      action,
      links: collectedLinks,
      category: workspaceArtifact
        ? `Criação (${workspaceArtifact.mode})`
        : citySearchResult
          ? 'Fotos & Cidades'
          : 'Pesquisa Gemini Salva',
    });
  }

  const mindMs = Date.now() - startedAt;
  const apiStatus = getApiRouterStatus();
  const baseResult: ThinkResult = {
    ...(capturedTranscript !== undefined
      ? { transcript: capturedTranscript }
      : {}),
    replyText,
    audioBase64: null,
    workspaceArtifact,
    citySearchResult,
    mediaCommand,
    links: collectedLinks,
    action,
    activeRouter: selectedRouter,
    sourceMode: 'gemini-api',
    apiStatus,
    timings: {
      mindMs,
      totalMs: mindMs,
    },
  };

  // Emit instant preview BEFORE waiting for TTS audio synthesis!
  onEvent?.({ type: 'preview', result: baseResult });

  const ttsStart = Date.now();
  const skipRemoteTtsForSpeed = ttsStart - startedAt > 500 || replyText.length > 200;
  const audioBase64 =
    params.speak && activeAiClient && !skipRemoteTtsForSpeed
      ? await synthesizeSpeechWav(activeAiClient, replyText)
      : null;
  const ttsMs = params.speak ? Date.now() - ttsStart : 0;
  const totalMs = Date.now() - startedAt;

  const finalResult: ThinkResult = {
    ...baseResult,
    audioBase64,
    timings: {
      mindMs,
      ttsMs,
      totalMs,
    },
  };

  onEvent?.({ type: 'done', result: finalResult });
  return finalResult;
}

export async function runRobotMind(
  params: RunRobotMindParams,
): Promise<ThinkResult> {
  return runRobotMindStream(params);
}

export async function analyzeUploadedMedia(params: {
  imageBase64: string;
  mimeType: string;
  instruction?: string;
}): Promise<MediaAnalysisResult> {
  const safeMime = /^image\/(png|jpeg|jpg|webp|gif)/i.test(params.mimeType)
    ? params.mimeType.split(';')[0]
    : 'image/png';

  const userInstruction =
    params.instruction?.trim() ||
    'Analise esta imagem ou quadro de vídeo e sugira ajustes ideais de edição (brilho, contraste, saturação, matiz e vinheta).';

  const prompt = `Você é Jhon, especialista profissional em edição de fotos e vídeos. Responda SEMPRE em português do Brasil (pt-BR).
Analise a imagem enviada e responda em JSON válido exatamente neste formato:
{
  "feedback": "Breve análise em português brasileiro com dicas objetivas de edição (máximo 2 frases).",
  "suggestedFilters": {
    "brightness": 108,
    "contrast": 112,
    "saturation": 115,
    "hue": 0,
    "vignette": 22,
    "overlayText": ""
  }
}
Limites numéricos: brightness (60..160, padrão 100), contrast (60..160, padrão 100), saturation (0..200, padrão 100), hue (-180..180, padrão 0), vignette (0..80, padrão 0).
Pedido do usuário: ${userInstruction}`;

  const mediaRouters = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
  const geminiSlots = getConfiguredGeminiSlots();
  const orderedSlots = [
    ...geminiSlots.filter((s) => isPoolSlotReady(s.id)),
    ...geminiSlots.filter((s) => !isPoolSlotReady(s.id)),
  ];

  let lastError: unknown = null;
  for (const slot of orderedSlots) {
    const ai = getGeminiClient(slot.apiKey);
    for (const model of mediaRouters) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMime,
                  data: params.imageBase64,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            ...getFastThinkingConfig(model),
            responseMimeType: 'application/json',
          },
        });

        const raw = (response.text ?? '{}').trim();
        const parsed = JSON.parse(raw) as Partial<MediaAnalysisResult>;
        const f = parsed.suggestedFilters;
        return {
          feedback:
            typeof parsed.feedback === 'string' && parsed.feedback.trim()
              ? parsed.feedback.trim()
              : 'Análise concluída por Jhon. Ajustes recomendados aplicados.',
          suggestedFilters: f
            ? {
                brightness: Math.min(160, Math.max(60, Number(f.brightness) || 100)),
                contrast: Math.min(160, Math.max(60, Number(f.contrast) || 100)),
                saturation: Math.min(200, Math.max(0, Number(f.saturation) || 100)),
                hue: Math.min(180, Math.max(-180, Number(f.hue) || 0)),
                vignette: Math.min(80, Math.max(0, Number(f.vignette) || 0)),
                overlayText:
                  typeof f.overlayText === 'string'
                    ? f.overlayText.slice(0, 60)
                    : '',
              }
            : undefined,
        };
      } catch (err) {
        lastError = err;
        const info = formatGeminiErrorMessage(err);
        if (info.isQuota || info.isAuth) {
          markPoolSlotCooldown(slot.id, info.message, 180_000);
          break;
        }
      }
    }
  }

  // Failover vision analysis to Custom AI pool
  const customVision = await runCustomAiPoolFailover({
    prompt: userInstruction,
    imageBase64: params.imageBase64,
    mimeType: safeMime,
  });
  if (customVision) {
    return {
      feedback: customVision.text,
      suggestedFilters: {
        brightness: 106,
        contrast: 108,
        saturation: 110,
        hue: 0,
        vignette: 15,
        overlayText: '',
      },
    };
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Erro ao analisar mídia.');
}
