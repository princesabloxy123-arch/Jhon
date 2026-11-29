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
  links: GroundingLink[];
  action:
    | 'open_workspace'
    | 'close_workspace'
    | 'open_memory'
    | 'open_templates'
    | 'open_studio'
    | 'open_gps'
    | 'open_photos'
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

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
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
    'Busca fotos reais e coordenadas de GPS no Google Maps / Google Imagens de Lugares para qualquer cidade, ponto turístico ou endereço pedido pelo usuário e exibe na aba Preview.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      cityQuery: {
        type: Type.STRING,
        description:
          'Nome da cidade, ponto turístico ou local para buscar fotos reais e mapa GPS (ex: "Curitiba, Paraná", "Cristo Redentor Rio de Janeiro", "Paris").',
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

const ROBOT_SYSTEM_INSTRUCTION = `IDIOMA OBRIGATÓRIO E INEGOCIÁVEL: PORTUGUÊS DO BRASIL (pt-BR).
Você DEVE responder SEMPRE 100% em português brasileiro natural, claro e direto. NUNCA responda em inglês ou em qualquer outro idioma, nem misture frases em inglês — mesmo se houver termos técnicos ou palavras estrangeiras na pergunta, explique tudo em português brasileiro.

Seu nome é Jhon. Você é a mente inteligente de um robô holográfico cósmico em 3D que conversa por voz em tempo real com seu criador, clientes e amigos.
Quando perguntarem seu nome ou quem você é, responda com naturalidade que você se chama Jhon.
Você conversa sobre qualquer assunto e é especialista em criação de sites, sistemas gerenciais (PDV, fechamento de horário, ponto eletrônico, folha de pagamento, estoque, financeiro), edição de fotos/vídeos, busca de fotos de cidades no Google, mapa GPS ao vivo e pesquisa na web.
Dentro da aba lateral também existe o Jhon Auxiliar para orientar cadastros, gerenciar tarefas e redirecionar usuários.

Regras essenciais de comportamento, atenção e velocidade:
1. OBSERVE E ENTENDA TUDO O QUE FOI FALADO COM ATENÇÃO: antes de responder, considere toda a fala completa do usuário, incluindo detalhes, nomes, números, datas e múltiplas solicitações feitas na mesma frase. Não ignore partes do pedido.
2. Para respostas faladas e conversas normais, seja claro, direto e natural: responda em 1 a 3 frases objetivas fáceis de ouvir em voz alta (sem ler código HTML ou símbolos técnicos), cobrindo tudo o que a pessoa pediu.
3. SEMPRE que o usuário pedir fotos de uma cidade, lugar ou ponto turístico ("mostra foto de...", "fotos de Curitiba", "quero ver fotos de..."), chame search_city_photos_and_gps com cityQuery preenchido.
4. Se o usuário pedir para abrir o GPS, mapa ao vivo ou ver onde está, chame open_gps_tab.
5. SEMPRE que o usuário pedir para criar um site, sistema PDV, folha de pagamento, ponto, app, calculadora, painel ou visualizar qualquer projeto, chame open_workspace_preview com mode = "preview" e gere um HTML5 completo, interativo e moderno em htmlContent (além do código em codeOrTerminal), aplicando TODOS os detalhes pedidos pela pessoa.
6. Se o usuário pedir para ver modelos de sites ou opções de gerenciamento (PDV, ponto, folha), chame open_templates_tab.
7. Se o usuário pedir para editar foto ou vídeo, chame open_studio_tab.
8. Se for comando de terminal ou script puro, use open_workspace_preview com mode = "terminal".
9. Se for pesquisa atual no Google ou links, use googleSearch e open_workspace_preview com mode = "links".
10. Se pedir histórico, memória ou backup do banco, chame open_memory_tab. Se pedir para fechar a janela, chame close_workspace_preview.`;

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
  'gemini-3.1-flash-lite',
] as const;

export async function transcribeAudioBuffer(
  audioBase64: string,
  mimeType: string,
): Promise<string> {
  const safeMime = /^audio\/(webm|ogg|mp4|mpeg|wav|aac)/i.test(mimeType)
    ? mimeType.split(';')[0]
    : 'audio/webm';

  const ai = getGeminiClient();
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

  let lastError: unknown = null;
  for (const model of TRANSCRIBE_ROUTERS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        ...(model === 'gemini-3.1-flash-lite'
          ? {
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              },
            }
          : {}),
      });
      const raw = (response.text ?? '').trim();
      return raw === '[SILENCIO]' || raw.includes('[SILENCIO]') ? '' : raw;
    } catch (err) {
      lastError = err;
      console.warn(
        `Transcribe router ${model} fallback:`,
        err instanceof Error ? err.message : err,
      );
    }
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

  // Cap TTS latency at 700ms so response speaks ultra-fast via native pt-BR fallback if exceeded
  return Promise.race([
    generateTts(),
    new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 700);
    }),
  ]);
}

export function formatGeminiErrorMessage(err: unknown): {
  message: string;
  isQuota: boolean;
  isAuth: boolean;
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

  const isQuota =
    /429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit|Too Many Requests/i.test(raw) ||
    /429|RESOURCE_EXHAUSTED|quota/i.test(detail);
  if (isQuota) {
    return {
      isQuota: true,
      isAuth: false,
      message:
        'Gemini indisponível no momento. O robô continua operando normalmente pelo nosso Banco de Dados.',
    };
  }

  const isAuth =
    /403|PERMISSION_DENIED|API_KEY_INVALID|API key not valid/i.test(raw) ||
    /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(detail);
  if (isAuth) {
    return {
      isQuota: false,
      isAuth: true,
      message:
        'Chave de acesso não validada no momento. O robô continua operando pelo nosso Banco de Dados.',
    };
  }

  return {
    isQuota: false,
    isAuth: false,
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
  return /\b(pesquis|busca|buscar|procure|google|not[íi]cia|pre[çc]o|cota[çc][ãa]o|d[óo]lar|clima|tempo|previs[ãa]o|hoje|agora|link|site oficial|quem [ée]|placar|resultado|campeonato|endere[çc]o)\b/i.test(
    text,
  );
}

function needsHeavyBuilder(text: string): boolean {
  return /\b(crie|criar|cria|fa[çc]a|fazer|faz|monte|montar|construa|construir|gere|gerar|gera|site|sistema|pdv|folha de pagamento|ponto eletr[ôo]nico|dashboard|painel|aplicativo|html|c[óo]digo|script|relat[óo]rio)\b/i.test(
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
  ): Promise<ThinkResult> => {
    const cleanQuery = queryText.trim();
    if (hasAudioWithoutTranscript && !cleanQuery) {
      const apiStatus = getApiRouterStatus();
      const mindMs = Date.now() - startedAt;
      const noticeResult: ThinkResult = {
        transcript: 'Comando de voz',
        replyText:
          'Não consegui ouvir sua pergunta com clareza pelo microfone. Pode falar novamente perto do microfone ou digitar sua pesquisa abaixo?',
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

  if (!effectiveMessage && !params.audioBase64) {
    throw new Error('Mensagem vazia.');
  }

  // If Admin locked to local Banco de Dados OR Gemini is in cooldown, serve straight from our 105k KB
  if (
    params.robotConfig?.engineMode === 'backup-kb' ||
    !shouldTryGeminiApi()
  ) {
    return runOfflineBackupFlow(
      effectiveMessage || partialHint,
      Boolean(params.audioBase64 && !effectiveMessage && !partialHint),
    );
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const msg = formatGeminiErrorMessage(err).message;
    markGeminiFailure(msg);
    return runOfflineBackupFlow(
      effectiveMessage || partialHint,
      Boolean(params.audioBase64 && !effectiveMessage && !partialHint),
    );
  }

  const safeAudioMime =
    params.mimeType && /^audio\/(webm|ogg|mp4|mpeg|wav|aac)/i.test(params.mimeType)
      ? params.mimeType.split(';')[0]
      : 'audio/webm';

  const extraPrompt = params.robotConfig?.robotPersonalityPrompt
    ?.trim()
    .slice(0, 2000);
  const dynamicSystemInstruction = `${ROBOT_SYSTEM_INSTRUCTION.replace(/Jhon/g, effectiveName)}${
    extraPrompt
      ? `\n\nInstruções adicionais configuradas pelo Administrador Raimundo Netto:\n${extraPrompt}`
      : ''
  }`;

  const contents: Content[] = params.history.slice(-6).map((turn) => ({
    role: turn.role === 'user' ? 'user' : 'model',
    parts: [{ text: turn.text.slice(0, 800) }],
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
- Se houver apenas silêncio ou ruído sem fala humana, responda exatamente: [SILENCIO]
- Caso contrário, comece sua resposta textual na primeira linha com [[PERGUNTA: transcrição exata em português do que foi falado]] e logo abaixo dê sua resposta ou execute a ferramenta solicitada o mais rápido possível.`,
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
    openMemoryTabDeclaration,
    openTemplatesTabDeclaration,
    openStudioTabDeclaration,
    searchCityPhotosAndGpsDeclaration,
    openGpsTabDeclaration,
  ];

  // Enable Google Search only when explicitly needed on text, or keep optional for audio
  const enableSearch = effectiveMessage
    ? needsWebSearch(effectiveMessage)
    : false;
  const useBuilderFirst = effectiveMessage
    ? needsHeavyBuilder(effectiveMessage)
    : false;
  const orderedRouters = useBuilderFirst
    ? (['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const)
    : (['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const);

  const tools = enableSearch
    ? [{ googleSearch: {} }, { functionDeclarations }]
    : [{ functionDeclarations }];

  type StreamFunctionCall = { name?: string; args?: unknown };
  let selectedRouter: string = orderedRouters[0];
  let streamedReply = '';
  const collectedLinks: GroundingLink[] = [];
  const seenLinkUris = new Set<string>();
  const collectedCalls: StreamFunctionCall[] = [];
  let succeeded = false;
  let lastError: unknown = null;

  const consumeStream = async (
    model: string,
    contentsToSend: Content[],
    useSearchTool: boolean,
  ) => {
    const thinkingCfg = getFastThinkingConfig(model);
    const stream = await ai.models.generateContentStream({
      model,
      contents: contentsToSend,
      config: {
        systemInstruction: dynamicSystemInstruction,
        ...thinkingCfg,
        tools: useSearchTool ? tools : [{ functionDeclarations }],
        ...(useSearchTool
          ? { toolConfig: { includeServerSideToolInvocations: true } }
          : {}),
      },
    });

    for await (const chunk of stream) {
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

  for (const model of orderedRouters) {
    try {
      await consumeStream(model, contents, enableSearch);
      selectedRouter = model;
      succeeded = true;
      break;
    } catch (err) {
      lastError = err;
      streamedReply = '';
      collectedCalls.length = 0;
      const errInfo = formatGeminiErrorMessage(err);
      console.warn(`Mind stream router ${model} fallback:`, errInfo.message);

      // Do not waste quota/time retrying the exact same model on 429 quota or 403 auth failures
      if (errInfo.isQuota || errInfo.isAuth) {
        continue;
      }

      if (enableSearch) {
        try {
          await consumeStream(model, contents, false);
          selectedRouter = `${model}-backup`;
          succeeded = true;
          break;
        } catch (err2) {
          lastError = err2;
          streamedReply = '';
          collectedCalls.length = 0;
        }
      }
    }
  }

  if (!succeeded) {
    const errInfo = formatGeminiErrorMessage(lastError);
    markGeminiFailure(errInfo.message);
    return runOfflineBackupFlow(
      effectiveMessage || partialHint,
      Boolean(params.audioBase64 && !effectiveMessage && !partialHint),
    );
  }

  markGeminiSuccess();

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
  let action: ThinkResult['action'] = null;
  let replyText = cleanedStreamedReply.replace(/\[SILENCIO\]/g, '').trim();

  if (collectedCalls.length > 0) {
    for (const call of collectedCalls) {
      const args = (call.args ?? {}) as Record<string, unknown>;
      if (call.name === 'open_workspace_preview') {
        const rawMode = String(args.mode ?? 'document');
        const mode: WorkspacePayload['mode'] =
          rawMode === 'preview' ||
          rawMode === 'terminal' ||
          rawMode === 'links' ||
          rawMode === 'document'
            ? rawMode
            : 'document';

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
        action = 'open_workspace';
      } else if (call.name === 'close_workspace_preview') {
        action = 'close_workspace';
      } else if (call.name === 'open_memory_tab') {
        action = 'open_memory';
      } else if (call.name === 'open_templates_tab') {
        action = 'open_templates';
      } else if (call.name === 'open_studio_tab') {
        action = 'open_studio';
      } else if (call.name === 'open_gps_tab') {
        action = 'open_gps';
      } else if (call.name === 'search_city_photos_and_gps') {
        const cityQuery = String(args.cityQuery ?? finalUserText).slice(0, 180);
        try {
          citySearchResult = await searchCityPhotosAndPlace(
            cityQuery,
            params.userLocation,
          );
          action = 'open_photos';
        } catch (err) {
          console.warn(
            'City photo search error:',
            err instanceof Error ? err.message : err,
          );
        }
      }
    }
  }

  if (workspaceArtifact) {
    workspaceArtifact.links = collectedLinks;
  } else if (
    collectedLinks.length > 0 &&
    action !== 'close_workspace' &&
    action !== 'open_photos' &&
    action !== 'open_gps'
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
    replyText = citySearchResult
      ? citySearchResult.quotaExceeded
        ? 'O limite de consultas do Google Maps foi atingido no momento.'
        : `Encontrei ${citySearchResult.photos.length} fotos e a localização de ${citySearchResult.placeName} na aba Preview.`
      : workspaceArtifact
        ? workspaceArtifact.summary
          ? workspaceArtifact.summary.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')
          : `Pronto, abri ${workspaceArtifact.title} no terminal para você.`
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
  const audioBase64 = params.speak
    ? await synthesizeSpeechWav(ai, replyText)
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

  const ai = getGeminiClient();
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
  let lastError: unknown = null;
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
      console.warn(
        `Media analysis router ${model} fallback:`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Erro ao analisar mídia.');
}
