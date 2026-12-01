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
  ) => {
    if (slots.length >= MAX_CUSTOM_SLOTS) return;
    const url = normalizeSafeEndpointUrl(rawUrl || undefined);
    const apiKey = (rawKey || '').trim();
    if (!url || !apiKey) return;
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
  if (defaultUrl && defaultKey) {
    pushCustomSlot('Custom Principal', defaultUrl, defaultKey, defaultModel);
  }

  // 2. Indexed slots 1..30 (covers CUSTOM_AI_API_URL_1..10 and open _1..30)
  for (let i = 1; i <= MAX_CUSTOM_SLOTS; i++) {
    const idxUrl =
      process.env[`CUSTOM_AI_API_URL_${i}`]?.trim() ||
      defaultUrl ||
      '';
    const idxKey =
      process.env[`CUSTOM_AI_API_KEY_${i}`]?.trim() ||
      (process.env[`CUSTOM_AI_API_URL_${i}`]?.trim() ? defaultKey : '');
    const idxModel =
      process.env[`CUSTOM_AI_MODEL_${i}`]?.trim() || defaultModel;

    if (idxUrl && idxKey) {
      pushCustomSlot(`Custom #${i}`, idxUrl, idxKey, idxModel);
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
    pushCustomSlot(`Custom Lista #${i + 1}`, u, k, m);
  }

  // 4. Optional OpenAI-compatible open APIs if configured on Vercel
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
    'OpenRouter API',
    'https://openrouter.ai/api/v1/chat/completions',
    process.env.OPENROUTER_API_KEY,
    process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
  );
  pushCustomSlot(
    'DeepSeek API',
    'https://api.deepseek.com/chat/completions',
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  );
  pushCustomSlot(
    'Together API',
    'https://api.together.xyz/v1/chat/completions',
    process.env.TOGETHER_API_KEY,
    process.env.TOGETHER_MODEL || 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo',
  );

  return slots;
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
  },
): Promise<CustomAiCallResult> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 12000);

  try {
    const historyMsgs = (params.history ?? []).slice(-6).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      content: h.text.slice(0, 800),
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
      /api\.openai\.com|api\.groq\.com|openrouter\.ai|api\.deepseek\.com|api\.together\.xyz/i.test(
        slot.url,
      );

    const requestBody = isStandardOpenAi
      ? {
          model: slot.model,
          messages: messagesPayload,
          temperature: 0.5,
        }
      : {
          model: slot.model,
          prompt: params.prompt,
          message: params.prompt,
          systemInstruction: params.systemInstruction,
          messages: messagesPayload,
          language: 'pt-BR',
          speak: Boolean(params.speak),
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
          ...(params.userLocation ? { userLocation: params.userLocation } : {}),
        };

    const res = await fetch(slot.url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${slot.apiKey}`,
        'x-api-key': slot.apiKey,
        'x-project-name': 'Jhon-Hologram-AI',
      },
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
  const ordered = readySlots.length > 0 ? readySlots : allSlots;
  const batchSize = Math.max(1, Math.min(4, params.maxWavesConcurrency ?? 3));

  for (let i = 0; i < ordered.length; i += batchSize) {
    const batch = ordered.slice(i, i + batchSize);
    try {
      // Race healthy robots concurrently in this wave so the fastest live API wins immediately!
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
            timeoutMs: params.timeoutMs ?? 12000,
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

export async function runParallelCustomSidekick(params: {
  prompt: string;
  systemInstruction?: string;
  userLocation?: { lat: number; lng: number };
  budgetMs?: number;
}): Promise<CustomAiCallResult | null> {
  const allSlots = getConfiguredCustomAiSlots().filter((s) =>
    isPoolSlotReady(s.id),
  );
  if (allSlots.length === 0) return null;

  const raceSlots = allSlots.slice(0, 3);
  const timeoutMs = params.budgetMs ?? 5500;

  try {
    return await Promise.race([
      Promise.any(
        raceSlots.map((slot) =>
          invokeCustomAiSlot(slot, {
            prompt: params.prompt,
            systemInstruction: params.systemInstruction,
            userLocation: params.userLocation,
            speak: false,
            timeoutMs,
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
