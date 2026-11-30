import { ThinkingLevel, Type } from '@google/genai';
import {
  formatGeminiErrorMessage,
  getGeminiClient,
} from './geminiRobot.js';
import {
  getConfiguredGeminiSlots,
  isPoolSlotReady,
  markPoolSlotCooldown,
  runCustomAiPoolFailover,
} from './customAiPool.js';

export interface VoiceConfigCurrentState {
  robotName: string;
  robotPersonalityPrompt: string;
  palette: 'cyan' | 'violet' | 'amber' | 'emerald';
  expression: 'contemplation' | 'analysis' | 'pulse';
  universeSpeed: number;
  holoDensity: number;
  autoOrbit: boolean;
  maxFreeSearches: number;
  adminWhatsapp: string;
  adminOwnerName: string;
  pixKey: string;
  pixBank: string;
}

export interface VoiceConfigPatch {
  robotName?: string;
  palette?: 'cyan' | 'violet' | 'amber' | 'emerald';
  expression?: 'contemplation' | 'analysis' | 'pulse';
  universeSpeed?: number;
  holoDensity?: number;
  autoOrbit?: boolean;
  maxFreeSearches?: number;
  adminWhatsapp?: string;
  adminOwnerName?: string;
  pixKey?: string;
  pixBank?: string;
  personalityUpdateMode: 'append' | 'replace' | 'clear' | 'none';
  personalityInstruction?: string;
}

export interface VoiceConfigResult {
  transcript: string;
  summary: string;
  patch: VoiceConfigPatch;
}

export async function interpretRobotVoiceConfig(params: {
  audioBase64?: string;
  mimeType?: string;
  commandText?: string;
  currentConfig: VoiceConfigCurrentState;
}): Promise<VoiceConfigResult> {
  const systemInstruction = `Você é o configurador administrativo do robô holográfico "${params.currentConfig.robotName}".
O administrador vai falar (ou digitar) comandos para atualizar o banco de dados do robô no Firebase em tempo real.

Estado atual no banco de dados do robô:
- robotName: "${params.currentConfig.robotName}"
- palette (cores 3D): "${params.currentConfig.palette}" (opções válidas: "cyan" = ciano/azul, "violet" = violeta/roxo, "amber" = âmbar/dourado/laranja, "emerald" = esmeralda/verde)
- expression (expressão 3D): "${params.currentConfig.expression}" (opções válidas: "contemplation" = contemplação/calmo, "analysis" = análise profunda/focado, "pulse" = pulso cósmico/energético)
- universeSpeed: ${params.currentConfig.universeSpeed} (0.3 a 2.5)
- holoDensity: ${params.currentConfig.holoDensity} (0.4 a 2.0)
- autoOrbit: ${params.currentConfig.autoOrbit} (true/false para órbita/rotação 3D automática)
- maxFreeSearches: ${params.currentConfig.maxFreeSearches} (1 a 1000)
- adminOwnerName: "${params.currentConfig.adminOwnerName}"
- adminWhatsapp: "${params.currentConfig.adminWhatsapp}"
- pixKey: "${params.currentConfig.pixKey}"
- pixBank: "${params.currentConfig.pixBank}"
- robotPersonalityPrompt atual: "${params.currentConfig.robotPersonalityPrompt || '(vazio)'}"

Regras obrigatórias:
1. Transcreva exatamente o que o administrador pediu em "transcript" (em português do Brasil).
2. Preencha apenas os campos que o administrador pediu para mudar (não altere campos não mencionados).
3. Para novas regras de comportamento, personalidade, atendimento, especialidade, preços, produtos, forma de falar, idioma ou conhecimento permanente do robô:
   - Use personalityUpdateMode: "append" (padrão quando o admin adiciona uma nova regra/comportamento), "replace" (se pedir explicitamente para substituir/trocar tudo), "clear" (se pedir para limpar/apagar instruções), ou "none" (se não mexer na personalidade/regras).
   - Em personalityInstruction, escreva a regra de forma clara e direta na 2ª pessoa ("Sempre...", "Você agora...") pronta para o cérebro do robô obedecer.
4. Responda em JSON válido seguindo o schema, com "summary" claro em português do Brasil explicando o que foi atualizado no banco de dados do robô.`;

  const safeMime =
    params.mimeType && /^audio\/(webm|ogg|mp4|mpeg|wav|aac)/i.test(params.mimeType)
      ? params.mimeType.split(';')[0]
      : 'audio/webm';

  const contentsPayload = params.audioBase64
    ? [
        {
          role: 'user' as const,
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: params.audioBase64,
              },
            },
            {
              text: 'Ouça o comando do administrador em português, transcreva e gere as atualizações exatas para o banco de dados do robô.',
            },
          ],
        },
      ]
    : [
        {
          role: 'user' as const,
          parts: [
            {
              text: `Comando do administrador: ${params.commandText || ''}`,
            },
          ],
        },
      ];

  const routers = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
  const geminiSlots = getConfiguredGeminiSlots();
  const orderedSlots = [
    ...geminiSlots.filter((s) => isPoolSlotReady(s.id)),
    ...geminiSlots.filter((s) => !isPoolSlotReady(s.id)),
  ];

  let rawText = '{}';
  let lastError: unknown = null;
  let succeeded = false;

  for (const slot of orderedSlots) {
    const ai = getGeminiClient(slot.apiKey);
    for (const model of routers) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: contentsPayload,
          config: {
            systemInstruction,
            thinkingConfig: {
              thinkingLevel:
                model === 'gemini-3.1-flash-lite'
                  ? ThinkingLevel.MINIMAL
                  : ThinkingLevel.LOW,
            },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                transcript: {
                  type: Type.STRING,
                  description:
                    'Transcrição exata do áudio ou comando do administrador em pt-BR.',
                },
                summary: {
                  type: Type.STRING,
                  description:
                    'Resumo curto em pt-BR das alterações aplicadas no banco de dados do robô.',
                },
                robotName: { type: Type.STRING },
                palette: {
                  type: Type.STRING,
                  enum: ['cyan', 'violet', 'amber', 'emerald'],
                },
                expression: {
                  type: Type.STRING,
                  enum: ['contemplation', 'analysis', 'pulse'],
                },
                universeSpeed: { type: Type.NUMBER },
                holoDensity: { type: Type.NUMBER },
                autoOrbit: { type: Type.BOOLEAN },
                maxFreeSearches: { type: Type.INTEGER },
                adminWhatsapp: { type: Type.STRING },
                adminOwnerName: { type: Type.STRING },
                pixKey: { type: Type.STRING },
                pixBank: { type: Type.STRING },
                personalityUpdateMode: {
                  type: Type.STRING,
                  enum: ['append', 'replace', 'clear', 'none'],
                },
                personalityInstruction: { type: Type.STRING },
              },
              required: ['transcript', 'summary', 'personalityUpdateMode'],
            },
          },
        });
        rawText = response.text?.trim() || '{}';
        succeeded = true;
        break;
      } catch (err) {
        lastError = err;
        const info = formatGeminiErrorMessage(err);
        if (info.isQuota || info.isAuth) {
          markPoolSlotCooldown(slot.id, info.message, 180_000);
          break;
        }
      }
    }
    if (succeeded) break;
  }

  if (!succeeded) {
    const customVoice = await runCustomAiPoolFailover({
      prompt: `Responda SOMENTE em JSON válido com {"transcript":"...","summary":"...","personalityUpdateMode":"append|replace|clear|none","personalityInstruction":"..."} para este comando administrativo: ${params.commandText || 'Comando de voz'}`,
      systemInstruction,
      audioBase64: params.audioBase64,
      mimeType: safeMime,
    });
    if (customVoice) {
      const jsonMatch = customVoice.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        rawText = jsonMatch[0];
        succeeded = true;
      }
    }
  }

  if (!succeeded) {
    throw new Error(formatGeminiErrorMessage(lastError).message);
  }
  const parsed = JSON.parse(rawText) as {
    transcript?: string;
    summary?: string;
    robotName?: string;
    palette?: string;
    expression?: string;
    universeSpeed?: number;
    holoDensity?: number;
    autoOrbit?: boolean;
    maxFreeSearches?: number;
    adminWhatsapp?: string;
    adminOwnerName?: string;
    pixKey?: string;
    pixBank?: string;
    personalityUpdateMode?: string;
    personalityInstruction?: string;
  };

  const patch: VoiceConfigPatch = {
    personalityUpdateMode:
      parsed.personalityUpdateMode === 'append' ||
      parsed.personalityUpdateMode === 'replace' ||
      parsed.personalityUpdateMode === 'clear'
        ? parsed.personalityUpdateMode
        : 'none',
  };

  if (typeof parsed.robotName === 'string' && parsed.robotName.trim()) {
    patch.robotName = parsed.robotName.trim().slice(0, 60);
  }
  if (
    parsed.palette === 'cyan' ||
    parsed.palette === 'violet' ||
    parsed.palette === 'amber' ||
    parsed.palette === 'emerald'
  ) {
    patch.palette = parsed.palette;
  }
  if (
    parsed.expression === 'contemplation' ||
    parsed.expression === 'analysis' ||
    parsed.expression === 'pulse'
  ) {
    patch.expression = parsed.expression;
  }
  if (
    typeof parsed.universeSpeed === 'number' &&
    Number.isFinite(parsed.universeSpeed)
  ) {
    patch.universeSpeed = Math.min(2.5, Math.max(0.3, parsed.universeSpeed));
  }
  if (
    typeof parsed.holoDensity === 'number' &&
    Number.isFinite(parsed.holoDensity)
  ) {
    patch.holoDensity = Math.min(2.0, Math.max(0.4, parsed.holoDensity));
  }
  if (typeof parsed.autoOrbit === 'boolean') {
    patch.autoOrbit = parsed.autoOrbit;
  }
  if (
    typeof parsed.maxFreeSearches === 'number' &&
    Number.isFinite(parsed.maxFreeSearches)
  ) {
    patch.maxFreeSearches = Math.max(
      1,
      Math.min(1000, Math.round(parsed.maxFreeSearches)),
    );
  }
  if (typeof parsed.adminWhatsapp === 'string' && parsed.adminWhatsapp.trim()) {
    patch.adminWhatsapp = parsed.adminWhatsapp.trim().slice(0, 40);
  }
  if (typeof parsed.adminOwnerName === 'string' && parsed.adminOwnerName.trim()) {
    patch.adminOwnerName = parsed.adminOwnerName.trim().slice(0, 80);
  }
  if (typeof parsed.pixKey === 'string' && parsed.pixKey.trim()) {
    patch.pixKey = parsed.pixKey.trim().slice(0, 80);
  }
  if (typeof parsed.pixBank === 'string' && parsed.pixBank.trim()) {
    patch.pixBank = parsed.pixBank.trim().slice(0, 80);
  }
  if (
    typeof parsed.personalityInstruction === 'string' &&
    parsed.personalityInstruction.trim()
  ) {
    patch.personalityInstruction = parsed.personalityInstruction.trim().slice(0, 1200);
  }

  return {
    transcript:
      (parsed.transcript || params.commandText || '').trim() ||
      'Comando de voz administrativo',
    summary:
      (parsed.summary || '').trim() ||
      'Configuração interpretada e pronta para salvar no banco de dados do robô.',
    patch,
  };
}
