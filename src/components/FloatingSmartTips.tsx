import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Globe,
  Minimize2,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import type { PreviewSubMode, WorkspaceTabMode } from '../types/hologram';

export interface SmartFloatingTip {
  id: string;
  category: 'opcoes' | 'mundo';
  badge: string;
  title: string;
  description: string;
  actionLabel: string;
  prompt?: string;
  openTab?: { tab: WorkspaceTabMode; subMode?: PreviewSubMode };
}

const SMART_TIPS: SmartFloatingTip[] = [
  {
    id: 'tip-site-builder',
    category: 'opcoes',
    badge: 'Opção do App',
    title: 'Crie um site ou painel completo em segundos',
    description:
      'Peça por voz ou texto e o robô gera o código, publica link editável e abre no Preview.',
    actionLabel: 'Criar site agora',
    prompt: 'Crie uma página moderna de apresentação profissional para minha empresa.',
  },
  {
    id: 'tip-world-tech',
    category: 'mundo',
    badge: 'Mundo & Internet',
    title: 'Tendências de Inteligência Artificial hoje',
    description:
      'Explore ferramentas reais na web que automatizam vendas, atendimento e produção digital.',
    actionLabel: 'Pesquisar na web',
    prompt:
      'Pesquise na internet as principais novidades e ferramentas de inteligência artificial úteis para negócios hoje.',
  },
  {
    id: 'tip-gps-search',
    category: 'opcoes',
    badge: 'Opção do App',
    title: 'Busca ao vivo por GPS, endereço ou CEP',
    description:
      'Localize endereços, coordenadas e calcule a distância exata a partir do seu GPS.',
    actionLabel: 'Abrir Busca GPS',
    openTab: { tab: 'preview', subMode: 'gps' },
  },
  {
    id: 'tip-world-curiosity',
    category: 'mundo',
    badge: 'Mundo & Internet',
    title: 'Curiosidades incríveis do universo e ciência',
    description:
      'Descubra descobertas espaciais recentes e fenômenos cósmicos pesquisados em tempo real.',
    actionLabel: 'Descobrir agora',
    prompt:
      'Pesquise uma descoberta fascinante recente sobre o universo e explique de forma interativa.',
  },
  {
    id: 'tip-mgmt-systems',
    category: 'opcoes',
    badge: 'Opção do App',
    title: 'Sistemas PDV, Ponto Eletrônico e Folha',
    description:
      'Monte seu sistema gerencial com mais de 10.000 combinações de módulos editáveis.',
    actionLabel: 'Ver modelos',
    openTab: { tab: 'templates' },
  },
  {
    id: 'tip-world-business',
    category: 'mundo',
    badge: 'Mundo & Internet',
    title: 'Ideias práticas para atrair clientes online',
    description:
      'Veja estratégias atuais da internet para aumentar agendamentos, vendas e presença digital.',
    actionLabel: 'Gerar ideias',
    prompt:
      'Busque na internet 5 estratégias práticas e atuais para atrair clientes pelo WhatsApp e redes sociais.',
  },
  {
    id: 'tip-studio-media',
    category: 'opcoes',
    badge: 'Opção do App',
    title: 'Estúdio de análise e edição de fotos e vídeos',
    description:
      'Envie uma imagem ou vídeo para receber ajustes visuais, ideias criativas e análise instantânea.',
    actionLabel: 'Abrir Estúdio',
    openTab: { tab: 'studio' },
  },
  {
    id: 'tip-world-travel',
    category: 'mundo',
    badge: 'Mundo & Internet',
    title: 'Roteiros e destinos turísticos pelo mundo',
    description:
      'Peça sugestões de viagens, pontos históricos ou clima em qualquer lugar do planeta.',
    actionLabel: 'Explorar destinos',
    prompt:
      'Pesquise 3 destinos turísticos incríveis no Brasil com dicas rápidas do que visitar.',
  },
  {
    id: 'tip-world-challenge',
    category: 'mundo',
    badge: 'Interatividade',
    title: 'Desafio rápido de conhecimentos com o Jhon',
    description:
      'Que tal um quiz interativo ou charada inteligente para testar seu raciocínio agora?',
    actionLabel: 'Iniciar desafio',
    prompt:
      'Crie um desafio rápido e interativo de perguntas e curiosidades sobre tecnologia e mundo para eu responder.',
  },
  {
    id: 'tip-world-health',
    category: 'mundo',
    badge: 'Mundo & Internet',
    title: 'Receitas práticas e bem-estar no dia a dia',
    description:
      'Consulte sugestões saudáveis, receitas rápidas ou rotinas de produtividade na internet.',
    actionLabel: 'Ver sugestão',
    prompt:
      'Pesquise uma receita rápida, prática e saudável para preparar em menos de 15 minutos.',
  },
  {
    id: 'tip-media-radio-tv',
    category: 'opcoes',
    badge: 'Opção do App',
    title: 'Ative som de Rádio FM ou TV ao Vivo por voz',
    description:
      'Peça "abre a TV", "ativa o som de rádio" ou "toca música na ordem" que o player inicia na hora.',
    actionLabel: 'Ligar Rádio/TV',
    prompt: 'Jhon, ativa o som de rádio ao vivo para mim.',
  },
  {
    id: 'tip-media-ordered-music',
    category: 'opcoes',
    badge: 'Interatividade',
    title: 'Toque músicas na ordem exata que você pedir',
    description:
      'Diga vários cantores ou estilos em sequência (ex: Sertanejo, depois Pagode, depois Alok).',
    actionLabel: 'Tocar sequência',
    prompt: 'Toca música seguindo esta ordem: Sertanejo, depois Pagode e depois Alok.',
  },
];

interface FloatingSmartTipsProps {
  robotName: string;
  hidden?: boolean;
  onTriggerPrompt: (prompt: string) => void;
  onOpenTab: (tab: WorkspaceTabMode, subMode?: PreviewSubMode) => void;
}

export function FloatingSmartTips({
  robotName,
  hidden = false,
  onTriggerPrompt,
  onOpenTab,
}: FloatingSmartTipsProps) {
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (hidden || minimized || paused) return;
    const timer = window.setInterval(() => {
      setFeaturedIndex((prev) => (prev + 1) % SMART_TIPS.length);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [hidden, minimized, paused]);

  if (hidden) return null;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        aria-label={`Mostrar barra rolante de dicas de ${robotName}`}
        className="fixed bottom-[310px] left-2 md:bottom-5 md:left-[86px] z-10 inline-flex items-center gap-2 px-3 py-2 rounded-full bg-transparent hover:bg-sky-500/15 border border-sky-400/35 text-xs font-medium text-sky-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] transition-colors"
      >
        <Sparkles className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
        <span>Dicas ao vivo</span>
      </button>
    );
  }

  const tickerItems = [...SMART_TIPS, ...SMART_TIPS];

  return (
    <aside
      aria-label={`Barra rolante interativa de ${robotName}`}
      className="fixed bottom-[310px] left-2 md:bottom-5 md:left-[86px] z-10 w-[228px] md:w-[270px] lg:w-[295px] h-[142px] md:h-[248px] flex flex-col rounded-2xl bg-transparent border border-sky-400/20 overflow-hidden text-left"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-transparent shrink-0">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
          <Sparkles className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
          <span>Dicas {robotName} • Opções & Web</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            title={paused ? 'Retomar rolagem' : 'Pausar rolagem'}
            aria-label={paused ? 'Retomar rolagem das dicas' : 'Pausar rolagem das dicas'}
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            {paused ? (
              <Play className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Pause className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title="Minimizar dicas"
            aria-label="Minimizar dicas"
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Vertical Bottom-to-Top Slow Scrolling Feed */}
      <div className="jhon-vertical-ticker-wrap relative flex-1 min-h-0 overflow-hidden bg-transparent">
        <div
          className={`px-2.5 py-2 space-y-2.5 ${
            paused ? '' : 'jhon-vertical-ticker'
          }`}
        >
          {tickerItems.map((tip, idx) => {
            const realIndex = idx % SMART_TIPS.length;
            const isFeatured = realIndex === featuredIndex;
            return (
              <button
                key={`${tip.id}_${idx}`}
                type="button"
                onClick={() => {
                  if (tip.openTab) {
                    onOpenTab(tip.openTab.tab, tip.openTab.subMode);
                  } else if (tip.prompt) {
                    onTriggerPrompt(tip.prompt);
                  }
                }}
                className={`w-full text-left rounded-xl border p-2.5 transition-colors space-y-1.5 group bg-transparent ${
                  isFeatured
                    ? 'border-sky-400/50 bg-sky-500/10'
                    : 'border-white/15 hover:border-sky-400/40 hover:bg-sky-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                      tip.category === 'opcoes'
                        ? 'bg-sky-500/15 border-sky-400/35 text-sky-200'
                        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                    }`}
                  >
                    {tip.category === 'opcoes' ? (
                      <Compass className="w-2.5 h-2.5" aria-hidden="true" />
                    ) : (
                      <Globe className="w-2.5 h-2.5" aria-hidden="true" />
                    )}
                    <span>{tip.badge}</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-sky-300 group-hover:text-sky-200">
                    <span>{tip.actionLabel}</span>
                    <ArrowRight className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                </div>

                <h4 className="text-[11px] font-semibold text-white leading-snug drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  {tip.title}
                </h4>
                <p className="text-[10px] text-slate-200 leading-relaxed line-clamp-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                  {tip.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
