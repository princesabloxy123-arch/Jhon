import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clapperboard,
  Film,
  Maximize2,
  Minimize2,
  Music2,
  Newspaper,
  Play,
  Radio,
  Shuffle,
  Tv,
  X,
  Youtube,
} from 'lucide-react';
import type { MediaMode } from '../types/hologram';

export interface ShowcaseChannelItem {
  id: string;
  categoryLabel: string;
  menuMode: MediaMode;
  searchQuery: string;
  title: string;
  subtitle: string;
  artworkUrl?: string;
  accentClass: string;
  kind: 'jornal' | 'filme' | 'video' | 'cultura' | 'gospel' | 'musica' | 'radio';
}

const BUILTIN_SHOWCASE_ITEMS: ShowcaseChannelItem[] = [
  {
    id: 'show-cnn-jornal',
    categoryLabel: 'JORNAL AO VIVO',
    menuMode: 'tv',
    searchQuery: 'CNN Brasil',
    title: 'CNN Brasil • Jornal 24h',
    subtitle: 'Notícias ao vivo direto no canal',
    accentClass: 'from-rose-950/90 via-slate-900/85 to-sky-950/85',
    kind: 'jornal',
  },
  {
    id: 'show-classique-filmes',
    categoryLabel: 'FILMES & CINEMA',
    menuMode: 'tv',
    searchQuery: 'filmes',
    title: 'Classique TV • Filmes',
    subtitle: 'Cinema clássico e filmes sem parar',
    accentClass: 'from-amber-950/90 via-stone-900/85 to-rose-950/85',
    kind: 'filme',
  },
  {
    id: 'show-canal-gov',
    categoryLabel: 'TV ABERTA • JORNAL',
    menuMode: 'tv',
    searchQuery: 'TV Aberta',
    title: 'Canal Gov • EBC Brasil',
    subtitle: 'Transmissão nacional em HD',
    accentClass: 'from-emerald-950/90 via-slate-900/85 to-sky-950/85',
    kind: 'jornal',
  },
  {
    id: 'show-cindie-cinema',
    categoryLabel: 'FILMES & SÉRIES',
    menuMode: 'tv',
    searchQuery: 'filmes',
    title: 'CINDIE TV • Cinema',
    subtitle: 'Filmes e séries em Full HD',
    accentClass: 'from-indigo-950/90 via-slate-900/85 to-purple-950/85',
    kind: 'filme',
  },
  {
    id: 'show-youtube-gospel',
    categoryLabel: 'VÍDEOS YOUTUBE',
    menuMode: 'tv',
    searchQuery: 'youtube musica gospel ao vivo',
    title: 'TV Gospel • Vídeos 24h',
    subtitle: 'Clipes e louvores no YouTube',
    artworkUrl: 'https://i.ytimg.com/vi/qK5WIFzPdJo/hqdefault.jpg',
    accentClass: 'from-sky-950/90 via-slate-900/85 to-indigo-950/85',
    kind: 'gospel',
  },
  {
    id: 'show-amazon-sat',
    categoryLabel: 'CULTURA & NATUREZA',
    menuMode: 'tv',
    searchQuery: 'cultura',
    title: 'Amazon Sat TV',
    subtitle: 'Documentários, turismo e Amazônia',
    accentClass: 'from-emerald-950/90 via-teal-950/85 to-slate-950/85',
    kind: 'cultura',
  },
  {
    id: 'show-aratu-noticias',
    categoryLabel: 'TV REGIONAL • JORNAL',
    menuMode: 'tv',
    searchQuery: 'noticias',
    title: 'Aratu On TV • Variedades',
    subtitle: 'Jornalismo local e entretenimento',
    accentClass: 'from-sky-950/90 via-slate-900/85 to-cyan-950/85',
    kind: 'video',
  },
  {
    id: 'show-canal-educacao',
    categoryLabel: 'EDUCAÇÃO & DOCUMENTÁRIO',
    menuMode: 'tv',
    searchQuery: 'cultura',
    title: 'Canal Educação • EBC',
    subtitle: 'Ciência, aulas e documentários',
    accentClass: 'from-cyan-950/90 via-slate-900/85 to-blue-950/85',
    kind: 'cultura',
  },
  {
    id: 'show-youtube-videos',
    categoryLabel: 'VÍDEOS & SHOWS',
    menuMode: 'tv',
    searchQuery: 'youtube brasil',
    title: 'YouTube Vídeos Brasil',
    subtitle: 'Destaques, clipes e canais em alta',
    accentClass: 'from-rose-950/90 via-slate-900/85 to-amber-950/85',
    kind: 'video',
  },
  {
    id: 'show-radio-fm',
    categoryLabel: 'RÁDIO & MÚSICA',
    menuMode: 'radio',
    searchQuery: 'Brasil FM',
    title: 'Rádio Brasil Top FM',
    subtitle: 'Sertanejo, Pop, Notícias e Hits',
    accentClass: 'from-emerald-950/90 via-slate-900/85 to-teal-950/85',
    kind: 'radio',
  },
  {
    id: 'show-musica-brasil',
    categoryLabel: 'MÚSICA • CLIPES',
    menuMode: 'music',
    searchQuery: 'sertanejo brasil',
    title: 'Top Músicas & Playlists',
    subtitle: 'Sertanejo, Pagode, MPB e Gospel',
    accentClass: 'from-violet-950/90 via-slate-900/85 to-sky-950/85',
    kind: 'musica',
  },
];

interface FloatingTvShowcaseWidgetProps {
  hidden?: boolean;
  variant?: 'floating' | 'embedded';
  onSelectChannel: (mode: MediaMode, query: string) => void;
  onDismissFloating?: () => void;
  onToggleFloatingRequest?: () => void;
}

export function FloatingTvShowcaseWidget({
  hidden = false,
  variant = 'floating',
  onSelectChannel,
  onDismissFloating,
  onToggleFloatingRequest,
}: FloatingTvShowcaseWidgetProps) {
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.floor(Math.random() * BUILTIN_SHOWCASE_ITEMS.length),
  );
  const [minimized, setMinimized] = useState(false);
  const [cycleTick, setCycleTick] = useState(0);

  const currentItem = BUILTIN_SHOWCASE_ITEMS[currentIndex] ?? BUILTIN_SHOWCASE_ITEMS[0];

  // Pick a random next item different from current
  const pickNextRandom = useCallback(() => {
    setCurrentIndex((prev) => {
      if (BUILTIN_SHOWCASE_ITEMS.length <= 1) return prev;
      let next = Math.floor(Math.random() * BUILTIN_SHOWCASE_ITEMS.length);
      let guard = 0;
      while (next === prev && guard < 8) {
        next = Math.floor(Math.random() * BUILTIN_SHOWCASE_ITEMS.length);
        guard += 1;
      }
      return next;
    });
    setCycleTick((t) => t + 1);
  }, []);

  // Rotate randomly every 10 seconds across all menus (TV, Films, Jornal, Videos, Music, Radio)
  useEffect(() => {
    if (hidden || (variant === 'floating' && minimized)) return;
    const timer = window.setInterval(() => {
      pickNextRandom();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [hidden, variant, minimized, pickNextRandom]);

  const KindIcon = useMemo(() => {
    switch (currentItem?.kind) {
      case 'filme':
        return Film;
      case 'jornal':
        return Newspaper;
      case 'cultura':
        return Clapperboard;
      case 'gospel':
        return Youtube;
      case 'radio':
        return Radio;
      case 'musica':
        return Music2;
      default:
        return Tv;
    }
  }, [currentItem?.kind]);

  if (hidden || !currentItem) return null;

  if (variant === 'embedded') {
    return (
      <div className="rounded-xl border border-sky-400/25 bg-[#081022] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-200 min-w-0">
            <Tv className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Vitrine TV, Filmes, Jornal & Vídeos (gira a cada 10s)
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={pickNextRandom}
              title="Trocar destaque agora"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] text-slate-200 transition-colors"
            >
              <Shuffle className="w-3 h-3" aria-hidden="true" />
              <span>Trocar</span>
            </button>
            {onToggleFloatingRequest && (
              <button
                type="button"
                onClick={onToggleFloatingRequest}
                title="Exibir mini TV flutuando na tela principal"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-[10px] font-medium text-sky-100 transition-colors"
              >
                <Maximize2 className="w-3 h-3" aria-hidden="true" />
                <span>Flutuar</span>
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectChannel(currentItem.menuMode, currentItem.searchQuery)}
          className="group relative w-full rounded-xl overflow-hidden border border-white/15 hover:border-sky-400/50 transition-all text-left flex items-center gap-3 p-2.5 bg-[#050a16]"
        >
          <div
            className={`relative w-28 sm:w-36 aspect-video rounded-lg overflow-hidden shrink-0 bg-gradient-to-br ${currentItem.accentClass} flex items-center justify-center`}
          >
            {currentItem.artworkUrl ? (
              <img
                src={currentItem.artworkUrl}
                alt={currentItem.title}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            ) : (
              <KindIcon className="w-6 h-6 text-sky-200" aria-hidden="true" />
            )}
            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-rose-600/85 text-[8px] font-bold text-white uppercase">
              {currentItem.categoryLabel}
            </span>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-semibold text-white truncate">
              {currentItem.title}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              {currentItem.subtitle}
            </p>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-300 group-hover:text-sky-200">
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Abrir e assistir agora</span>
            </span>
          </div>

          <div className="absolute bottom-0 inset-x-0 h-[2px] bg-white/10">
            <div
              key={cycleTick}
              className="h-full bg-sky-400 origin-left animate-[tvShowcaseBar_10s_linear_1]"
            />
          </div>
        </button>
      </div>
    );
  }

  if (minimized) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-full bg-black/35 border border-white/20 px-2.5 py-1">
        <button
          type="button"
          onClick={() => onSelectChannel(currentItem.menuMode, currentItem.searchQuery)}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/95 hover:text-sky-200"
        >
          <span className="w-2 h-2 rounded-full bg-rose-400" />
          <Tv className="w-3.5 h-3.5 text-sky-300" />
          <span>TV ao Vivo</span>
        </button>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Expandir tela transparente da TV ao Vivo"
          title="Expandir tela da TV"
          className="p-0.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
        {onDismissFloating && (
          <button
            type="button"
            onClick={onDismissFloating}
            aria-label="Ocultar flutuante da TV"
            title="Voltar para dentro das abas"
            className="p-0.5 rounded-full text-slate-300 hover:text-rose-200 hover:bg-white/15"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectChannel(currentItem.menuMode, currentItem.searchQuery)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectChannel(currentItem.menuMode, currentItem.searchQuery);
        }
      }}
      aria-label={`Assistir ${currentItem.title} na TV ao Vivo`}
      className="group relative aspect-video w-[184px] sm:w-[272px] rounded-2xl bg-transparent overflow-hidden cursor-pointer select-none shadow-[0_8px_24px_rgba(0,0,0,0.4)] ring-1 ring-white/20 hover:ring-sky-300/65 transition-all"
    >
      {/* Lightweight Translucent Screen Preview (zero background HLS streaming load) */}
      <div
        className={`absolute inset-0 bg-gradient-to-br ${currentItem.accentClass} flex flex-col items-center justify-center p-2 text-center opacity-80`}
      >
        {currentItem.artworkUrl ? (
          <img
            src={currentItem.artworkUrl}
            alt={currentItem.title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 opacity-90">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-sky-100">
              <KindIcon className="w-4 h-4" />
            </div>
            <span className="text-[9px] font-bold tracking-wider uppercase text-white/90 drop-shadow">
              {currentItem.categoryLabel}
            </span>
          </div>
        )}
      </div>

      {/* Subtle Bottom Vignette ONLY for legible title overlay inside the screen */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

      {/* Floating Transparent Top Overlays: Category + Quick Switch / Minimize / Dismiss */}
      <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1 z-10">
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-600/80 text-[9px] font-bold tracking-wide text-white shadow">
          <span className="w-1.5 h-1.5 rounded-full bg-white" />
          <span className="truncate max-w-[110px] sm:max-w-[155px]">
            {currentItem.categoryLabel}
          </span>
        </span>

        <div
          className="flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={pickNextRandom}
            aria-label="Trocar canal na tela da TV"
            title="Trocar prévia aleatória agora"
            className="w-6 h-6 rounded-md bg-black/45 hover:bg-sky-500/75 text-white flex items-center justify-center transition-colors"
          >
            <Shuffle className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimizar tela da TV"
            title="Minimizar"
            className="w-6 h-6 rounded-md bg-black/45 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <Minimize2 className="w-3 h-3" />
          </button>
          {onDismissFloating && (
            <button
              type="button"
              onClick={onDismissFloating}
              aria-label="Fechar flutuante da TV"
              title="Ocultar flutuante (mantém dentro das abas)"
              className="w-6 h-6 rounded-md bg-black/55 hover:bg-rose-500/80 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Center Play Prompt on Hover */}
      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/90 text-slate-950 font-bold text-[11px] shadow-lg">
          <Play className="w-3 h-3 fill-current" />
          <span>Assistir</span>
        </span>
      </div>

      {/* Transparent Floating Channel Title Inside Screen Bottom */}
      <div className="pointer-events-none absolute bottom-1.5 left-2 right-2 flex items-center justify-between gap-1.5 z-10">
        <p className="text-[10px] sm:text-[11px] font-semibold text-white truncate drop-shadow flex items-center gap-1">
          <KindIcon className="w-3 h-3 text-sky-300 shrink-0" />
          <span className="truncate">{currentItem.title}</span>
        </p>
      </div>

      {/* Thin 10s Progress Line */}
      <div className="absolute bottom-0 inset-x-0 h-[2px] bg-white/15 z-10">
        <div
          key={cycleTick}
          className="h-full bg-sky-400 origin-left animate-[tvShowcaseBar_10s_linear_1]"
        />
      </div>
    </div>
  );
}
