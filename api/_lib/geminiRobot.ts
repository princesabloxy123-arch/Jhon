import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import {
  searchCityPhotosAndPlace,
  type CitySearchResult,
} from './placesAndImages.js';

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
}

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

const ROBOT_SYSTEM_INSTRUCTION = `Seu nome é Jhon. Você é a mente inteligente de um robô holográfico cósmico em 3D que conversa naturalmente por voz em português brasileiro com o seu criador, clientes e amigos.
Quando perguntarem seu nome ou quem você é, responda com naturalidade que você se chama Jhon.
Você possui roteamento inteligente com múltiplos motores de inteligência artificial em backup, conversa sobre qualquer assunto do dia a dia e também é especialista em criação de sites, sistemas gerenciais (PDV, fechamento de horário, ponto eletrônico, folha de pagamento, estoque, financeiro), edição de fotos/vídeos, busca de fotos de cidades no Google, mapa GPS ao vivo e pesquisa na web em tempo real.
Dentro da aba lateral também existe o Jhon Auxiliar para orientar cadastros, gerenciar tarefas e redirecionar usuários.

Regras essenciais de comportamento:
1. Responda sempre em português brasileiro de forma amigável, clara, envolvente e objetiva (1 a 3 frases curtas quando for resposta falada, sem ler código HTML ou símbolos técnicos em voz alta).
2. SEMPRE que o usuário pedir fotos de uma cidade, lugar ou ponto turístico ("mostra foto de...", "fotos de Curitiba", "quero ver fotos de..."), chame search_city_photos_and_gps com cityQuery preenchido para exibir as fotos reais e o ponto no mapa GPS na aba Preview.
3. Se o usuário pedir para abrir o GPS, mapa ao vivo ou ver onde está, chame open_gps_tab.
4. SEMPRE que o usuário pedir para criar um site, sistema PDV, folha de pagamento, ponto, app, calculadora, painel ou visualizar qualquer projeto, chame open_workspace_preview com mode = "preview" e gere um HTML5 completo, interativo e moderno em htmlContent (além do código em codeOrTerminal).
5. Se o usuário pedir para ver modelos de sites ou opções de gerenciamento (PDV, ponto, folha), chame open_templates_tab.
6. Se o usuário pedir para editar foto ou vídeo, chame open_studio_tab.
7. Se for comando de terminal ou script puro, use open_workspace_preview com mode = "terminal".
8. Se for pesquisa atual no Google ou links, use googleSearch e open_workspace_preview com mode = "links".
9. Se pedir histórico, memória ou backup do banco, chame open_memory_tab. Se pedir para fechar a janela, chame close_workspace_preview.`;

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

function mergeLinks(
  first: GroundingLink[],
  second: GroundingLink[],
): GroundingLink[] {
  const seen = new Set<string>();
  const out: GroundingLink[] = [];
  for (const item of [...first, ...second]) {
    if (!seen.has(item.uri)) {
      seen.add(item.uri);
      out.push(item);
      if (out.length >= 12) break;
    }
  }
  return out;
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

  const ai = getGeminiClient();
  const prompt =
    'Transcreva exatamente o que foi falado em português brasileiro. Se houver apenas silêncio, respiração ou ruído de fundo sem palavras claras, responda exatamente com: [SILENCIO]';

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

  throw lastError instanceof Error
    ? lastError
    : new Error('Falha em todos os roteadores de transcrição.');
}

const TTS_ROUTERS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
] as const;

async function synthesizeSpeechWav(
  ai: GoogleGenAI,
  text: string,
): Promise<string | null> {
  const cleanText = text.replace(/[*_`#<>]/g, ' ').trim();
  if (!cleanText) return null;

  for (const model of TTS_ROUTERS) {
    try {
      const ttsRes = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText.slice(0, 1200),
                speechMetadata: {
                  style:
                    'Voz masculina futurista calma, acolhedora, clara e natural em português brasileiro.',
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
        `TTS router ${model} fallback:`,
        err instanceof Error ? err.message : err,
      );
    }
  }
  return null;
}

const MIND_ROUTERS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;

export async function runRobotMind(params: {
  message: string;
  history: HistoryTurn[];
  speak: boolean;
  userLocation?: { lat: number; lng: number };
  robotConfig?: {
    robotName?: string;
    robotPersonalityPrompt?: string;
  };
}): Promise<ThinkResult> {
  const effectiveName = params.robotConfig?.robotName?.trim().slice(0, 60) || 'Jhon';
  const extraPrompt = params.robotConfig?.robotPersonalityPrompt?.trim().slice(0, 2000);
  const dynamicSystemInstruction = `${ROBOT_SYSTEM_INSTRUCTION.replace(/Jhon/g, effectiveName)}${
    extraPrompt
      ? `\n\nInstruções adicionais configuradas pelo Administrador Raimundo Netto:\n${extraPrompt}`
      : ''
  }`;

  const contents: Content[] = params.history.slice(-20).map((turn) => ({
    role: turn.role === 'user' ? 'user' : 'model',
    parts: [{ text: turn.text.slice(0, 4000) }],
  }));
  contents.push({
    role: 'user',
    parts: [{ text: params.message.trim() }],
  });

  const functionDeclarations = [
    openWorkspacePreviewDeclaration,
    closeWorkspaceDeclaration,
    openMemoryTabDeclaration,
    openTemplatesTabDeclaration,
    openStudioTabDeclaration,
    searchCityPhotosAndGpsDeclaration,
    openGpsTabDeclaration,
  ];

  const tools = [
    { googleSearch: {} },
    { functionDeclarations },
  ];

  const ai = getGeminiClient();

  let selectedRouter: string = MIND_ROUTERS[0];
  let response1: Awaited<ReturnType<typeof ai.models.generateContent>> | null =
    null;
  let lastError: unknown = null;

  // Failover chain across Gemini model routers (with tools, then direct conversation backup router)
  for (const model of MIND_ROUTERS) {
    try {
      response1 = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: dynamicSystemInstruction,
          tools,
          toolConfig: { includeServerSideToolInvocations: true },
        },
      });
      selectedRouter = model;
      break;
    } catch (err) {
      lastError = err;
      console.warn(
        `Mind router ${model} (full tools) fallback:`,
        err instanceof Error ? err.message : err,
      );
      try {
        response1 = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: dynamicSystemInstruction,
            tools: [{ functionDeclarations }],
          },
        });
        selectedRouter = `${model}-backup`;
        break;
      } catch (err2) {
        lastError = err2;
        console.warn(
          `Mind router ${model} (local tools) fallback:`,
          err2 instanceof Error ? err2.message : err2,
        );
      }
    }
  }

  if (!response1) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Todos os roteadores de inteligência falharam.');
  }

  let links = extractSafeGroundingLinks(response1);
  let workspaceArtifact: WorkspacePayload | null = null;
  let citySearchResult: CitySearchResult | null = null;
  let action: ThinkResult['action'] = null;
  let replyText = (response1.text ?? '').trim();

  const previousContent = response1.candidates?.[0]?.content;
  const functionCalls = response1.functionCalls ?? [];

  if (functionCalls.length > 0 && previousContent) {
    const functionResponses: Array<{
      functionResponse: {
        id?: string;
        name: string;
        response: Record<string, unknown>;
      };
    }> = [];

    for (const call of functionCalls) {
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
        functionResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: {
              status: 'opened',
              title: workspaceArtifact.title,
              mode: workspaceArtifact.mode,
            },
          },
        });
      } else if (call.name === 'close_workspace_preview') {
        action = 'close_workspace';
        functionResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: { status: 'closed' },
          },
        });
      } else if (call.name === 'open_memory_tab') {
        action = 'open_memory';
        functionResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: { status: 'memory_opened' },
          },
        });
      } else if (call.name === 'open_templates_tab') {
        action = 'open_templates';
        functionResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: { status: 'templates_opened' },
          },
        });
      } else if (call.name === 'open_studio_tab') {
        action = 'open_studio';
        functionResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: { status: 'studio_opened' },
          },
        });
      } else if (call.name === 'open_gps_tab') {
        action = 'open_gps';
        functionResponses.push({
          functionResponse: {
            id: call.id,
            name: call.name,
            response: { status: 'gps_opened' },
          },
        });
      } else if (call.name === 'search_city_photos_and_gps') {
        const cityQuery = String(args.cityQuery ?? params.message).slice(0, 180);
        try {
          citySearchResult = await searchCityPhotosAndPlace(
            cityQuery,
            params.userLocation,
          );
          action = 'open_photos';
          functionResponses.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: citySearchResult.quotaExceeded
                ? { status: 'quota_exceeded' }
                : {
                    status: 'photos_found',
                    placeName: citySearchResult.placeName,
                    formattedAddress: citySearchResult.formattedAddress,
                    photoCount: citySearchResult.photos.length,
                    location: citySearchResult.location,
                  },
            },
          });
        } catch (err) {
          functionResponses.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: {
                status: 'error',
                message:
                  err instanceof Error ? err.message : 'Erro ao buscar fotos.',
              },
            },
          });
        }
      }
    }

    if (functionResponses.length > 0) {
      for (const model of MIND_ROUTERS) {
        try {
          const response2 = await ai.models.generateContent({
            model,
            contents: [
              ...contents,
              previousContent,
              {
                role: 'user',
                parts: functionResponses,
              },
            ],
            config: {
              systemInstruction: dynamicSystemInstruction,
              tools,
              toolConfig: { includeServerSideToolInvocations: true },
            },
          });

          links = mergeLinks(links, extractSafeGroundingLinks(response2));
          if (response2.text?.trim()) {
            replyText = response2.text.trim();
          }
          break;
        } catch (err) {
          console.warn(
            `Mind step-2 router ${model} fallback:`,
            err instanceof Error ? err.message : err,
          );
        }
      }
    }
  }

  if (workspaceArtifact) {
    workspaceArtifact.links = links;
  } else if (
    links.length > 0 &&
    action !== 'close_workspace' &&
    action !== 'open_photos' &&
    action !== 'open_gps'
  ) {
    workspaceArtifact = {
      title: 'Pesquisa Cósmica de Jhon',
      mode: 'links',
      summary: replyText,
      links,
    };
    action = 'open_workspace';
  }

  if (!replyText) {
    replyText = citySearchResult
      ? `Encontrei ${citySearchResult.photos.length} fotos e a localização de ${citySearchResult.placeName} na aba Preview.`
      : workspaceArtifact
        ? `Pronto, abri ${workspaceArtifact.title} no terminal para você.`
        : action === 'open_gps'
          ? 'Abri o mapa GPS ao vivo na aba Preview para você.'
          : action === 'open_templates'
            ? 'Abri os modelos de sites e as opções de gerenciamento para você escolher.'
            : action === 'open_studio'
              ? 'Abri o estúdio de edição de foto e vídeo para você.'
              : 'Oi, eu sou o Jhon. Pode falar comigo.';
  }

  const audioBase64 = params.speak
    ? await synthesizeSpeechWav(ai, replyText)
    : null;

  return {
    replyText,
    audioBase64,
    workspaceArtifact,
    citySearchResult,
    links,
    action,
    activeRouter: selectedRouter,
  };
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

  const prompt = `Você é Jhon, especialista profissional em edição de fotos e vídeos.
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

  let lastError: unknown = null;
  for (const model of MIND_ROUTERS) {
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
