import type { CitySearchResult } from './placesAndImages.js';

export interface PoolGroundingLink {
  title: string;
  uri: string;
}

export interface ApiNodeSummary {
  id: string;
  kind: 'gemini' | 'custom';
  label: string;
  model: string;
  host: string;
  status: 'ready' | 'cooldown';
  cooldownRemainingSec: number;
  successCount: number;
  lastLatencyMs: number | null;
}

export interface CustomAiSlot {
  id: string;
  label: string;
  url: string;
  host: string;
  apiKey: string;
  model: string;
}

export interface GeminiKeySlot {
  id: string;
  label: string;
  apiKey: string;
}

interface SlotRuntimeHealth {
  cooldownUntilMs: number;
  lastError: string | null;
  lastLatencyMs: number | null;
  successCount: number;
}

export interface CustomAiCallResult {
  slot: CustomAiSlot;
  text: string;
  transcript?: string;
  audioBase64: string | null;
  links: PoolGroundingLink[];
  citySearchResult: CitySearchResult | null;
  htmlContent?: string;
  providerUsed: string;
  latencyMs: number;
}

const MAX_GEMINI_SLOTS = 30;
const MAX_CUSTOM_SLOTS = 30;
const DEFAULT_SLOT_COOLDOWN_MS = 120_000;

const slotHealthMap = new Map<string, SlotRuntimeHealth>();

function getOrInitHealth(slotId: string): SlotRuntimeHealth {
  let h = slotHealthMap.get(slotId);
  if (!h) {
    h = {
      cooldownUntilMs: 0,
      lastError: null,
      lastLatencyMs: null,
      successCount: 0,
    };
    slotHealthMap.set(slotId, h);
  }
  return h;
}

function splitEnvList(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(/[\n,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function normalizeSafeEndpointUrl(raw?: string): string | null {
  const val = raw?.trim();
  if (!val) return null;
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getSafeHostLabel(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return 'endpoint';
  }
}

export function getConfiguredGeminiSlots(): GeminiKeySlot[] {
  const seenKeys = new Set<string>();
  const slots: GeminiKeySlot[] = [];

  const pushKey = (label: string, rawKey?: string) => {
    const key = rawKey?.trim();
    if (!key || key === 'MY_GEMINI_API_KEY' || seenKeys.has(key)) return;
    if (slots.length >= MAX_GEMINI_SLOTS) return;
    seenKeys.add(key);
    slots.push({
      id: `gemini-${slots.length + 1}`,
      label,
      apiKey: key,
    });
  };

  pushKey('Gemini Principal', process.env.GEMINI_API_KEY);

  for (let i = 1; i <= MAX_GEMINI_SLOTS; i++) {
    pushKey(`Gemini #${i}`, process.env[`GEMINI_API_KEY_${i}`]);
  }

  for (const extra of splitEnvList(process.env.GEMINI_API_KEYS)) {
    pushKey(`Gemini Pool #${slots.length + 1}`, extra);
  }

  return slots;
}

export function getConfiguredCustomAiSlots(): CustomAiSlot[] {
  const slots: CustomAiSlot[] = [];
  const seenPairs = new Set<string>();

  const defaultKey = process.env.CUSTOM_AI_API_KEY?.trim() || '';
  const defaultModel = process.env.CUSTOM_AI_MODEL?.trim() || 'Net';
  const defaultUrl = normalizeSafeEndpointUrl(process.env.CUSTOM_AI_API_URL);

  const pushCustomSlot = (
    label: string,
    rawUrl: string | undefined | null,
    rawKey: string | undefined | null,
    rawModel: string | undefined | null,
    allowKeyless = false,
  ) => {
    if (slots.length >= MAX_CUSTOM_SLOTS) return;
    const url = normalizeSafeEndpointUrl(rawUrl || undefined);
    const apiKey = (rawKey || '').trim();
    if (!url || (!apiKey && !allowKeyless)) return;
    const model = (rawModel || '').trim() || defaultModel || 'Net';
    const sig = `${url}::${apiKey}::${model}`;
    if (seenPairs.has(sig)) return;
    seenPairs.add(sig);
    slots.push({
      id: `custom-${slots.length + 1}`,
      label,
      url,
      host: getSafeHostLabel(url),
      apiKey,
      model,
    });
  };

  // 1. Primary CUSTOM_AI_API_URL + CUSTOM_AI_API_KEY + CUSTOM_AI_MODEL
  if (defaultUrl) {
    pushCustomSlot('Custom Principal', defaultUrl, defaultKey, defaultModel, true);
  }

  // 2. Indexed slots 1..30 (covers CUSTOM_AI_API_URL_1..10 and open _1..30)
  for (let i = 1; i <= MAX_CUSTOM_SLOTS; i++) {
    const rawIdxUrl = process.env[`CUSTOM_AI_API_URL_${i}`]?.trim() || '';
    const idxUrl = rawIdxUrl || defaultUrl || '';
    const idxKey =
      process.env[`CUSTOM_AI_API_KEY_${i}`]?.trim() ||
      (rawIdxUrl ? defaultKey : '');
    const idxModel =
      process.env[`CUSTOM_AI_MODEL_${i}`]?.trim() || defaultModel;

    if (rawIdxUrl || (idxUrl && idxKey)) {
      pushCustomSlot(`Custom #${i}`, idxUrl, idxKey, idxModel, Boolean(rawIdxUrl));
    }
  }

  // 3. List-based open variables (CUSTOM_AI_API_URLS / CUSTOM_AI_API_KEYS / CUSTOM_AI_MODELS)
  const listUrls = splitEnvList(process.env.CUSTOM_AI_API_URLS);
  const listKeys = splitEnvList(process.env.CUSTOM_AI_API_KEYS);
  const listModels = splitEnvList(process.env.CUSTOM_AI_MODELS);
  const listMax = Math.max(listUrls.length, listKeys.length);
  for (let i = 0; i < listMax && slots.length < MAX_CUSTOM_SLOTS; i++) {
    const u = listUrls[i] || defaultUrl || '';
    const k = listKeys[i] || defaultKey;
    const m = listModels[i] || defaultModel;
    pushCustomSlot(`Custom Lista #${i + 1}`, u, k, m, Boolean(listUrls[i]));
  }

  // 4. Optional OpenAI-compatible & Multi-Provider APIs if configured in environment
  pushCustomSlot(
    'OpenAI API',
    process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions',
    process.env.OPENAI_API_KEY,
    process.env.OPENAI_MODEL || 'gpt-4o-mini',
  );
  pushCustomSlot(
    'Groq API',
    'https://api.groq.com/openai/v1/chat/completions',
    process.env.GROQ_API_KEY,
    process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  );
  pushCustomSlot(
    'Cerebras API',
    'https://api.cerebras.ai/v1/chat/completions',
    process.env.CEREBRAS_API_KEY,
    process.env.CEREBRAS_MODEL || 'llama-3.3-70b',
  );
  pushCustomSlot(
    'Mistral API',
    'https://api.mistral.ai/v1/chat/completions',
    process.env.MISTRAL_API_KEY,
    process.env.MISTRAL_MODEL || 'mistral-small-latest',
  );
  pushCustomSlot(
    'OpenRouter API',
    'https://openrouter.ai/api/v1/chat/completions',
    process.env.OPENROUTER_API_KEY,
    process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
  );
  pushCustomSlot(
    'Perplexity API',
    'https://api.perplexity.ai/chat/completions',
    process.env.PERPLEXITY_API_KEY,
    process.env.PERPLEXITY_MODEL || 'sonar',
  );
  pushCustomSlot(
    'DeepSeek API',
    'https://api.deepseek.com/chat/completions',
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  );
  pushCustomSlot(
    'Fireworks API',
    'https://api.fireworks.ai/inference/v1/chat/completions',
    process.env.FIREWORKS_API_KEY,
    process.env.FIREWORKS_MODEL || 'accounts/fireworks/models/llama-v3p1-70b-instruct',
  );
  pushCustomSlot(
    'SambaNova API',
    'https://api.sambanova.ai/v1/chat/completions',
    process.env.SAMBANOVA_API_KEY,
    process.env.SAMBANOVA_MODEL || 'Meta-Llama-3.1-70B-Instruct',
  );
  pushCustomSlot(
    'xAI Grok API',
    'https://api.x.ai/v1/chat/completions',
    process.env.XAI_API_KEY,
    process.env.XAI_MODEL || 'grok-2-latest',
  );
  pushCustomSlot(
    'NVIDIA NIM API',
    'https://integrate.api.nvidia.com/v1/chat/completions',
    process.env.NVIDIA_API_KEY,
    process.env.NVIDIA_MODEL || 'meta/llama-3.1-70b-instruct',
  );
  pushCustomSlot(
    'Together API',
    'https://api.together.xyz/v1/chat/completions',
    process.env.TOGETHER_API_KEY,
    process.env.TOGETHER_MODEL || 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo',
  );
  pushCustomSlot(
    'HuggingFace Router',
    'https://router.huggingface.co/v1/chat/completions',
    process.env.HUGGINGFACE_API_KEY,
    process.env.HUGGINGFACE_MODEL || 'Qwen/Qwen2.5-72B-Instruct',
  );

  return slots;
}

export interface CustomAudioSlot {
  id: string;
  label: string;
  url: string;
  key: string;
  model: string;
  isWhisperCompatible: boolean;
}

export function getConfiguredCustomAudioSlots(): CustomAudioSlot[] {
  const slots: CustomAudioSlot[] = [];
  const seen = new Set<string>();

  const pushAudio = (
    id: string,
    label: string,
    rawUrl: string | undefined,
    rawKey: string | undefined,
    rawModel: string | undefined,
    allowKeyless = false,
  ) => {
    const url = normalizeSafeEndpointUrl(rawUrl);
    const key = (rawKey || '').trim();
    if (!url || (!key && !allowKeyless)) return;
    const model = (rawModel || '').trim() || 'whisper-large-v3-turbo';
    const sig = `${url}::${key}::${model}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    const isWhisperCompatible = /\/audio\/transcriptions\/?$/i.test(url);
    slots.push({ id, label, url, key, model, isWhisperCompatible });
  };

  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    pushAudio(
      'audio-groq-whisper',
      'Groq Whisper Turbo',
      'https://api.groq.com/openai/v1/audio/transcriptions',
      groqKey,
      'whisper-large-v3-turbo',
    );
  }

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    pushAudio(
      'audio-openai-whisper',
      'OpenAI Whisper',
      'https://api.openai.com/v1/audio/transcriptions',
      openAiKey,
      'whisper-1',
    );
  }

  const defaultAudioUrl = process.env.CUSTOM_AUDIO_API_URL?.trim();
  const defaultAudioKey = process.env.CUSTOM_AUDIO_API_KEY?.trim() || '';
  const defaultAudioModel =
    process.env.CUSTOM_AUDIO_MODEL?.trim() || 'whisper-large-v3-turbo';
  if (defaultAudioUrl) {
    pushAudio(
      'audio-custom-main',
      'Custom Áudio Principal',
      defaultAudioUrl,
      defaultAudioKey,
      defaultAudioModel,
      true,
    );
  }

  for (let i = 1; i <= 10; i++) {
    const u =
      process.env[`CUSTOM_AUDIO_API_URL_${i}`]?.trim() ||
      (process.env[`CUSTOM_AUDIO_API_KEY_${i}`]?.trim() ? defaultAudioUrl : '');
    const k = process.env[`CUSTOM_AUDIO_API_KEY_${i}`]?.trim() || defaultAudioKey;
    const m =
      process.env[`CUSTOM_AUDIO_MODEL_${i}`]?.trim() || defaultAudioModel;
    if (u) {
      pushAudio(`audio-custom-${i}`, `Custom Áudio #${i}`, u, k, m, true);
    }
  }

  return slots;
}

export function hasFastCustomAudioStt(): boolean {
  return getConfiguredCustomAudioSlots().length > 0;
}

export function markPoolSlotSuccess(slotId: string, latencyMs?: number): void {
  const h = getOrInitHealth(slotId);
  h.cooldownUntilMs = 0;
  h.lastError = null;
  if (typeof latencyMs === 'number' && Number.isFinite(latencyMs)) {
    h.lastLatencyMs = Math.max(1, Math.round(latencyMs));
  }
  h.successCount += 1;
}

export function markPoolSlotCooldown(
  slotId: string,
  reason: string,
  cooldownMs = DEFAULT_SLOT_COOLDOWN_MS,
): void {
  const h = getOrInitHealth(slotId);
  h.cooldownUntilMs = Date.now() + cooldownMs;
  h.lastError = reason.slice(0, 200);
}

export function resetAllPoolCooldowns(): void {
  for (const h of slotHealthMap.values()) {
    h.cooldownUntilMs = 0;
    h.lastError = null;
  }
}

export function isPoolSlotReady(slotId: string): boolean {
  const h = slotHealthMap.get(slotId);
  if (!h) return true;
  return Date.now() >= h.cooldownUntilMs;
}

export function getPoolNodesSummary(): {
  geminiKeysCount: number;
  customApisCount: number;
  totalApiNodesCount: number;
  healthyApiNodesCount: number;
  nodes: ApiNodeSummary[];
} {
  const now = Date.now();
  const geminiSlots = getConfiguredGeminiSlots();
  const customSlots = getConfiguredCustomAiSlots();
  const nodes: ApiNodeSummary[] = [];

  for (const g of geminiSlots) {
    const h = getOrInitHealth(g.id);
    const inCooldown = h.cooldownUntilMs > now;
    nodes.push({
      id: g.id,
      kind: 'gemini',
      label: g.label,
      model: 'gemini-4 / 3.1',
      host: 'generativelanguage.googleapis.com',
      status: inCooldown ? 'cooldown' : 'ready',
      cooldownRemainingSec: inCooldown
        ? Math.ceil((h.cooldownUntilMs - now) / 1000)
        : 0,
      successCount: h.successCount,
      lastLatencyMs: h.lastLatencyMs,
    });
  }

  for (const c of customSlots) {
    const h = getOrInitHealth(c.id);
    const inCooldown = h.cooldownUntilMs > now;
    nodes.push({
      id: c.id,
      kind: 'custom',
      label: c.label,
      model: c.model,
      host: c.host,
      status: inCooldown ? 'cooldown' : 'ready',
      cooldownRemainingSec: inCooldown
        ? Math.ceil((h.cooldownUntilMs - now) / 1000)
        : 0,
      successCount: h.successCount,
      lastLatencyMs: h.lastLatencyMs,
    });
  }

  const healthyApiNodesCount = nodes.filter((n) => n.status === 'ready').length;

  return {
    geminiKeysCount: geminiSlots.length,
    customApisCount: customSlots.length,
    totalApiNodesCount: nodes.length,
    healthyApiNodesCount,
    nodes,
  };
}

function sanitizeGroundingLinks(rawList: unknown): PoolGroundingLink[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const out: PoolGroundingLink[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawUri =
      (typeof obj.uri === 'string' && obj.uri) ||
      (typeof obj.url === 'string' && obj.url) ||
      (typeof obj.sourcePage === 'string' && obj.sourcePage) ||
      (typeof obj.link === 'string' && obj.link) ||
      '';
    if (!rawUri || seen.has(rawUri)) continue;
    try {
      const parsed = new URL(rawUri);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      seen.add(rawUri);
      const rawTitle =
        (typeof obj.title === 'string' && obj.title.trim()) ||
        (typeof obj.name === 'string' && obj.name.trim()) ||
        parsed.hostname;
      out.push({
        title: rawTitle.slice(0, 180),
        uri: parsed.toString(),
      });
      if (out.length >= 12) break;
    } catch {
      // Ignore malformed links
    }
  }
  return out;
}

function extractCitySearchFromCustomResponse(
  data: Record<string, unknown>,
  fallbackQuery: string,
): CitySearchResult | null {
  const rawPhotos = Array.isArray(data.photos) ? data.photos : [];
  const rawGps = Array.isArray(data.gpsLocations) ? data.gpsLocations : [];
  if (rawPhotos.length === 0 && rawGps.length === 0) return null;

  const firstGps =
    rawGps[0] && typeof rawGps[0] === 'object'
      ? (rawGps[0] as Record<string, unknown>)
      : null;

  const lat =
    firstGps && typeof firstGps.lat === 'number' && Number.isFinite(firstGps.lat)
      ? firstGps.lat
      : null;
  const lng =
    firstGps && typeof firstGps.lng === 'number' && Number.isFinite(firstGps.lng)
      ? firstGps.lng
      : null;

  const photos = rawPhotos
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => {
      const photoUri =
        (typeof p.imageUrl === 'string' && p.imageUrl) ||
        (typeof p.photoUri === 'string' && p.photoUri) ||
        '';
      if (!photoUri) return null;
      return {
        photoUri,
        placeName:
          (typeof p.title === 'string' && p.title.slice(0, 120)) ||
          fallbackQuery.slice(0, 80),
        formattedAddress:
          (typeof firstGps?.address === 'string' && firstGps.address) || '',
        googleMapsUri:
          (typeof p.sourcePage === 'string' && p.sourcePage) || photoUri,
        attributionName:
          (typeof p.origin === 'string' && p.origin) || 'Multi-API',
        attributionUri:
          (typeof p.sourcePage === 'string' && p.sourcePage) || photoUri,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 8);

  if (photos.length === 0 && (lat === null || lng === null)) {
    return null;
  }

  return {
    query: fallbackQuery.slice(0, 120),
    placeName:
      (typeof firstGps?.name === 'string' && firstGps.name) ||
      fallbackQuery.slice(0, 80),
    formattedAddress:
      (typeof firstGps?.address === 'string' && firstGps.address) || '',
    location: lat !== null && lng !== null ? { lat, lng } : null,
    googleMapsUri:
      lat !== null && lng !== null
        ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery)}`,
    photos,
  };
}

function extractTextFromCustomJson(data: Record<string, unknown>): string {
  const candidates = [
    data.text,
    data.reply,
    data.replyText,
    data.answer,
    data.output,
    data.response,
    data.message,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) {
      return c.trim();
    }
  }

  // OpenAI / Groq / DeepSeek / OpenRouter choices
  const choices = data.choices;
  if (Array.isArray(choices) && choices[0] && typeof choices[0] === 'object') {
    const first = choices[0] as {
      message?: { content?: unknown };
      text?: unknown;
    };
    if (typeof first.message?.content === 'string' && first.message.content.trim()) {
      return first.message.content.trim();
    }
    if (typeof first.text === 'string' && first.text.trim()) {
      return first.text.trim();
    }
  }

  // Anthropic style
  const content = data.content;
  if (Array.isArray(content) && content[0] && typeof content[0] === 'object') {
    const first = content[0] as { text?: unknown };
    if (typeof first.text === 'string' && first.text.trim()) {
      return first.text.trim();
    }
  }

  return '';
}

function extractHtmlBlockIfPresent(text: string): {
  htmlContent?: string;
  summaryText: string;
} {
  const fenced = text.match(/```html\s*([\s\S]*?)```/i);
  const rawHtml =
    fenced?.[1]?.trim() ||
    (/(<!DOCTYPE html|<html[\s>])/i.test(text) ? text.trim() : '');
  if (!rawHtml || rawHtml.length < 40) {
    return { summaryText: text };
  }
  const withoutFence = fenced
    ? text.replace(fenced[0], '').trim()
    : 'Sistema e layout gerados pelo cluster multi-API e exibidos na aba Preview.';
  return {
    htmlContent: rawHtml.slice(0, 120_000),
    summaryText:
      withoutFence ||
      'Pronto! Criei o projeto completo e abri na aba Preview.',
  };
}

function isGeoOrLocationQuery(text: string): boolean {
  return /\b(gps|mapa|mapas|localiza[çc][ãa]o|onde\s+(fica|estou|tem)|ponto\s+tur[íi]stic|pontos\s+tur[íi]stic|cidade|rota|rotas|dist[âa]ncia|coordenada|coordenadas|endere[çc]o|clima|tempo|previs[ãa]o|temperatura|perto\s+de\s+mim|pr[óo]xim[oa]s?)\b/i.test(
    text,
  );
}

function isInvalidGeoRefusalText(text: string): boolean {
  return /n[aã]o\s+(?:tem|h[aá]|existe|foi\s+encontrad[oa]|encontrei)\s+(?:nehum|nenhum)\s+(?:um\s+)?ponto\s+geogr[áa]fico|nenhum\s+(?:um\s+)?ponto\s+geogr[áa]fico|sem\s+(?:dados|pontos?)\s+geogr[áa]ficos?|no\s+geographic\s+point|coordenadas?\s+n[aã]o\s+encontrad/i.test(
    text,
  );
}

export async function invokeCustomAiSlot(
  slot: CustomAiSlot,
  params: {
    prompt: string;
    systemInstruction?: string;
    history?: Array<{ role: 'user' | 'robot'; text: string }>;
    audioBase64?: string;
    mimeType?: string;
    imageBase64?: string;
    speak?: boolean;
    userLocation?: { lat: number; lng: number };
    timeoutMs?: number;
    maxTokens?: number;
  },
): Promise<CustomAiCallResult> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 2600);
  const geoQuery = isGeoOrLocationQuery(params.prompt);

  try {
    const historyMsgs = (params.history ?? []).slice(-4).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      content: h.text.slice(0, 600),
    }));

    const messagesPayload: Array<{ role: string; content: string }> = [];
    if (params.systemInstruction) {
      messagesPayload.push({
        role: 'system',
        content: params.systemInstruction,
      });
    }
    messagesPayload.push(...historyMsgs);
    messagesPayload.push({
      role: 'user',
      content: params.prompt,
    });

    const isStandardOpenAi =
      /\/chat\/completions\/?$/i.test(slot.url) ||
      /api\.openai\.com|api\.groq\.com|api\.cerebras\.ai|api\.mistral\.ai|openrouter\.ai|api\.deepseek\.com|api\.perplexity\.ai|api\.fireworks\.ai|api\.sambanova\.ai|api\.x\.ai|integrate\.api\.nvidia\.com|router\.huggingface\.co|api\.together\.xyz/i.test(
        slot.url,
      );

    const requestBody = isStandardOpenAi
      ? {
          model: slot.model,
          messages: messagesPayload,
          temperature: 0.4,
          max_tokens: params.maxTokens ?? 260,
        }
      : {
          model: slot.model,
          prompt: params.prompt,
          message: params.prompt,
          systemInstruction: params.systemInstruction,
          messages: messagesPayload,
          language: 'pt-BR',
          speak: Boolean(params.speak),
          max_tokens: params.maxTokens ?? 260,
          ...(params.audioBase64
            ? {
                audioBase64: params.audioBase64,
                mimeType: params.mimeType || 'audio/webm',
              }
            : {}),
          ...(params.imageBase64
            ? {
                imageBase64: params.imageBase64,
                mimeType: params.mimeType || 'image/png',
              }
            : {}),
          ...(geoQuery && params.userLocation
            ? { userLocation: params.userLocation }
            : {}),
        };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-project-name': 'Jhon-Hologram-AI',
    };
    if (slot.apiKey) {
      headers.Authorization = `Bearer ${slot.apiKey}`;
      headers['x-api-key'] = slot.apiKey;
    }

    const res = await fetch(slot.url, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(requestBody),
    });

    const rawText = await res.text();
    let jsonData: Record<string, unknown> = {};
    try {
      jsonData = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 180)}`);
      }
      jsonData = { text: rawText };
    }

    if (!res.ok || jsonData.ok === false) {
      const errMsg =
        (typeof jsonData.error === 'string' && jsonData.error) ||
        (typeof jsonData.message === 'string' && jsonData.message) ||
        `HTTP ${res.status}`;
      throw new Error(errMsg);
    }

    const extractedText = extractTextFromCustomJson(jsonData);
    if (!extractedText) {
      throw new Error('Resposta vazia do endpoint customizado.');
    }
    if (!geoQuery && isInvalidGeoRefusalText(extractedText)) {
      throw new Error('Endpoint customizado retornou recusa geográfica fora de contexto.');
    }

    const latencyMs = Date.now() - startedAt;
    markPoolSlotSuccess(slot.id, latencyMs);

    const { htmlContent, summaryText } = extractHtmlBlockIfPresent(extractedText);
    const links = sanitizeGroundingLinks(
      jsonData.searchSources ?? jsonData.links ?? jsonData.sources,
    );
    const userAskedPhotos =
      /\b(foto|fotos|imagem|imagens|cidade|tur[íi]stic|ponto tur[íi]stico)\b/i.test(
        params.prompt,
      );
    const citySearchResult = userAskedPhotos
      ? extractCitySearchFromCustomResponse(jsonData, params.prompt)
      : null;
    const audioBase64 =
      typeof jsonData.audioBase64 === 'string' && jsonData.audioBase64.length > 0
        ? jsonData.audioBase64
        : null;
    const transcript =
      typeof jsonData.transcript === 'string' && jsonData.transcript.trim()
        ? jsonData.transcript.trim()
        : undefined;
    const providerUsed =
      typeof jsonData.providerUsed === 'string' && jsonData.providerUsed.trim()
        ? jsonData.providerUsed.trim()
        : `${slot.label} (${slot.model})`;

    return {
      slot,
      text: summaryText,
      transcript,
      audioBase64,
      links,
      citySearchResult,
      htmlContent,
      providerUsed,
      latencyMs,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const cooldownMs = /429|quota|rate|limit/i.test(msg) ? 180_000 : 90_000;
    markPoolSlotCooldown(slot.id, msg, cooldownMs);
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function runCustomAiPoolFailover(params: {
  prompt: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'robot'; text: string }>;
  audioBase64?: string;
  mimeType?: string;
  imageBase64?: string;
  speak?: boolean;
  userLocation?: { lat: number; lng: number };
  maxWavesConcurrency?: number;
  timeoutMs?: number;
}): Promise<CustomAiCallResult | null> {
  const allSlots = getConfiguredCustomAiSlots();
  if (allSlots.length === 0) return null;

  const readySlots = allSlots.filter((s) => isPoolSlotReady(s.id));
  const cooldownSlots = allSlots.filter((s) => !isPoolSlotReady(s.id));
  // Try ready nodes first, then automatically sweep remaining nodes so every unlocked API is tested if 1 fails
  const ordered = [...readySlots, ...cooldownSlots];
  const batchSize = Math.max(1, Math.min(6, params.maxWavesConcurrency ?? 6));

  for (let i = 0; i < ordered.length; i += batchSize) {
    const batch = ordered.slice(i, i + batchSize);
    try {
      // Race robots concurrently in this wave so the fastest live API wins immediately!
      const winner = await Promise.any(
        batch.map((slot) =>
          invokeCustomAiSlot(slot, {
            prompt: params.prompt,
            systemInstruction: params.systemInstruction,
            history: params.history,
            audioBase64: params.audioBase64,
            mimeType: params.mimeType,
            imageBase64: params.imageBase64,
            speak: params.speak,
            userLocation: params.userLocation,
            timeoutMs: params.timeoutMs ?? 2600,
          }),
        ),
      );
      return winner;
    } catch {
      // Wave failed; continue seamlessly to next wave of custom APIs
    }
  }

  return null;
}

export async function transcribeViaCustomWhisperPool(
  audioBase64: string,
  mimeType = 'audio/webm',
): Promise<string | null> {
  const slots = getConfiguredCustomAudioSlots();
  if (slots.length === 0) return null;

  const cleanMime = (mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
  const ext = cleanMime.includes('mp4')
    ? 'mp4'
    : cleanMime.includes('ogg')
      ? 'ogg'
      : cleanMime.includes('wav')
        ? 'wav'
        : 'webm';

  const audioBuffer = Buffer.from(audioBase64, 'base64');

  const queryOne = async (provider: CustomAudioSlot): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    try {
      if (provider.isWhisperCompatible) {
        const form = new FormData();
        form.append(
          'file',
          new Blob([audioBuffer], { type: cleanMime }),
          `voice.${ext}`,
        );
        form.append('model', provider.model);
        form.append('language', 'pt');

        const res = await fetch(provider.url, {
          method: 'POST',
          signal: controller.signal,
          headers: provider.key ? { Authorization: `Bearer ${provider.key}` } : {},
          body: form,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { text?: string };
        const text = (json.text || '').trim();
        if (!text) throw new Error('Empty transcript');
        return text;
      }

      // Custom generic audio JSON endpoint
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-project-name': 'Jhon-Hologram-AI',
      };
      if (provider.key) {
        headers.Authorization = `Bearer ${provider.key}`;
        headers['x-api-key'] = provider.key;
      }
      const res = await fetch(provider.url, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify({
          mode: 'transcribe',
          model: provider.model,
          language: 'pt-BR',
          audioBase64,
          mimeType: cleanMime,
          prompt:
            'Transcreva apenas o áudio falado em português do Brasil (pt-BR), sem comentários.',
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Record<string, unknown>;
      const text =
        (typeof json.transcript === 'string' && json.transcript.trim()) ||
        (typeof json.text === 'string' && json.text.trim()) ||
        '';
      if (!text) throw new Error('Empty custom audio transcript');
      return text;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await Promise.race([
      Promise.any(slots.map((slot) => queryOne(slot))),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
    ]);
  } catch {
    return null;
  }
}

export async function runParallelCustomSidekick(params: {
  prompt: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'robot'; text: string }>;
  userLocation?: { lat: number; lng: number };
  audioBase64?: string;
  mimeType?: string;
  speak?: boolean;
  budgetMs?: number;
  maxTokens?: number;
}): Promise<CustomAiCallResult | null> {
  const allSlots = getConfiguredCustomAiSlots().filter((s) =>
    isPoolSlotReady(s.id),
  );
  if (allSlots.length === 0) return null;

  const raceSlots = allSlots.slice(0, 8);
  const timeoutMs = params.budgetMs ?? 1400;

  try {
    return await Promise.race([
      Promise.any(
        raceSlots.map((slot) =>
          invokeCustomAiSlot(slot, {
            prompt: params.prompt,
            systemInstruction: params.systemInstruction,
            history: params.history,
            audioBase64: params.audioBase64,
            mimeType: params.mimeType,
            userLocation: params.userLocation,
            speak: params.speak ?? false,
            timeoutMs,
            maxTokens: params.maxTokens,
          }),
        ),
      ),
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } catch {
    return null;
  }
}
