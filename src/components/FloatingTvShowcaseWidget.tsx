import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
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
  Youtube,
} from 'lucide-react';
import type { MediaItem, MediaMode } from '../types/hologram';

export interface ShowcaseChannelItem {
  id: string;
  categoryLabel: string;
  menuMode: MediaMode;
  searchQuery: string;
  title: string;
  subtitle: string;
  streamType: 'hls' | 'youtube' | 'visual';
  streamUrl?: string;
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
    streamType: 'hls',
    streamUrl: 'https://d25usgadhphvwi.cloudfront.net/hls/main.m3u8',
    accentClass: 'from-rose-950/95 via-slate-900 to-sky-950/90',
    kind: 'jornal',
  },
  {
    id: 'show-classique-filmes',
    categoryLabel: 'FILMES & CINEMA',
    menuMode: 'tv',
    searchQuery: 'filmes',
    title: 'Classique TV • Filmes',
    subtitle: 'Cinema clássico e filmes sem parar',
    streamType: 'hls',
    streamUrl: 'https://stmv1.srvif.com/classique/classique/playlist.m3u8',
    accentClass: 'from-amber-950/95 via-stone-900 to-rose-950/90',
    kind: 'filme',
  },
  {
    id: 'show-canal-gov',
    categoryLabel: 'TV ABERTA • JORNAL',
    menuMode: 'tv',
    searchQuery: 'TV Aberta',
    title: 'Canal Gov • EBC Brasil',
    subtitle: 'Transmissão nacional em HD',
    streamType: 'hls',
    streamUrl: 'https://canalgov-stream.ebc.com.br/index.m3u8',
    accentClass: 'from-emerald-950/95 via-slate-900 to-sky-950/90',
    kind: 'jornal',
  },
  {
    id: 'show-cindie-cinema',
    categoryLabel: 'FILMES & SÉRIES',
    menuMode: 'tv',
    searchQuery: 'filmes',
    title: 'CINDIE TV • Cinema',
    subtitle: 'Filmes e séries em Full HD',
    streamType: 'hls',
    streamUrl: 'https://cc-hqw8u5r1nshjc.akamaized.net/scheduler/scheduleMaster/352.m3u8',
    accentClass: 'from-indigo-950/95 via-slate-900 to-purple-950/90',
    kind: 'filme',
  },
  {
    id: 'show-youtube-gospel',
    categoryLabel: 'VÍDEOS YOUTUBE',
    menuMode: 'tv',
    searchQuery: 'youtube musica gospel ao vivo',
    title: 'TV Gospel • Vídeos 24h',
    subtitle: 'Clipes e louvores no YouTube',
    streamType: 'youtube',
    artworkUrl: 'https://i.ytimg.com/vi/qK5WIFzPdJo/hqdefault.jpg',
    accentClass: 'from-sky-950/95 via-slate-900 to-indigo-950/90',
    kind: 'gospel',
  },
  {
    id: 'show-amazon-sat',
    categoryLabel: 'CULTURA & NATUREZA',
    menuMode: 'tv',
    searchQuery: 'cultura',
    title: 'Amazon Sat TV',
    subtitle: 'Documentários, turismo e Amazônia',
    streamType: 'hls',
    streamUrl: 'https://amazonsat.brasilstream.com.br/hls/amazonsat/index.m3u8',
    accentClass: 'from-emerald-950/95 via-teal-950 to-slate-950',
    kind: 'cultura',
  },
  {
    id: 'show-aratu-noticias',
    categoryLabel: 'TV REGIONAL • JORNAL',
    menuMode: 'tv',
    searchQuery: 'noticias',
    title: 'Aratu On TV • Variedades',
    subtitle: 'Jornalismo local e entretenimento',
    streamType: 'hls',
    streamUrl:
      'https://cdn.live.br1.jmvstream.com/w/LVW-9359/LVW9359_XSyReL0QVf/playlist.m3u8',
    accentClass: 'from-sky-950/95 via-slate-900 to-cyan-950/90',
    kind: 'video',
  },
  {
    id: 'show-canal-educacao',
    categoryLabel: 'EDUCAÇÃO & DOCUMENTÁRIO',
    menuMode: 'tv',
    searchQuery: 'cultura',
    title: 'Canal Educação • EBC',
    subtitle: 'Ciência, aulas e documentários',
    streamType: 'hls',
    streamUrl: 'https://canaleducacao-stream.ebc.com.br/index.m3u8',
    accentClass: 'from-cyan-950/95 via-slate-900 to-blue-950/90',
    kind: 'cultura',
  },
  {
    id: 'show-youtube-videos',
    categoryLabel: 'VÍDEOS & SHOWS',
    menuMode: 'tv',
    searchQuery: 'youtube brasil',
    title: 'YouTube Vídeos Brasil',
    subtitle: 'Destaques, clipes e canais em alta',
    streamType: 'visual',
    accentClass: 'from-rose-950/95 via-slate-900 to-amber-950/90',
    kind: 'video',
  },
  {
    id: 'show-radio-fm',
    categoryLabel: 'RÁDIO & MÚSICA',
    menuMode: 'radio',
    searchQuery: 'Brasil FM',
    title: 'Rádio Brasil Top FM',
    subtitle: 'Sertanejo, Pop, Notícias e Hits',
    streamType: 'visual',
    accentClass: 'from-emerald-950/95 via-slate-900 to-teal-950/90',
    kind: 'radio',
  },
  {
    id: 'show-musica-brasil',
    categoryLabel: 'MÚSICA • CLIPES',
    menuMode: 'music',
    searchQuery: 'sertanejo brasil',
    title: 'Top Músicas & Playlists',
    subtitle: 'Sertanejo, Pagode, MPB e Gospel',
    streamType: 'visual',
    accentClass: 'from-violet-950/95 via-slate-900 to-sky-950/90',
    kind: 'musica',
  },
];

interface FloatingTvShowcaseWidgetProps {
  hidden?: boolean;
  onSelectChannel: (mode: MediaMode, query: string) => void;
}

export function FloatingTvShowcaseWidget({
  hidden = false,
  onSelectChannel,
}: FloatingTvShowcaseWidgetProps) {
  const [items, setItems] = useState<ShowcaseChannelItem[]>(BUILTIN_SHOWCASE_ITEMS);
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.floor(Math.random() * BUILTIN_SHOWCASE_ITEMS.length),
  );
  const [minimized, setMinimized] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [cycleTick, setCycleTick] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const currentItem = items[currentIndex] ?? items[0];

  // Pick a random next item different from current
  const pickNextRandom = useCallback(() => {
    setItems((pool) => {
      if (pool.length <= 1) return pool;
      setCurrentIndex((prev) => {
        let next = Math.floor(Math.random() * pool.length);
        let guard = 0;
        while (next === prev && guard < 8) {
          next = Math.floor(Math.random() * pool.length);
          guard += 1;
        }
        return next;
      });
      return pool;
    });
    setCycleTick((t) => t + 1);
  }, []);

  // Rotate randomly every 10 seconds across all menus (TV, Films, Jornal, Videos, Music, Radio)
  useEffect(() => {
    if (hidden || minimized) return;
    const timer = window.setInterval(() => {
      pickNextRandom();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [hidden, minimized, pickNextRandom]);

  // Background enrichment from /api/media/search (quota-free showcase preview)
  useEffect(() => {
    let active = true;
    const loadExtra = async () => {
      try {
        const res = await fetch('/api/media/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'tv', query: 'filmes noticias' }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: MediaItem[] };
        if (!active || !Array.isArray(data.items) || data.items.length === 0) return;

        const extras: ShowcaseChannelItem[] = data.items
          .slice(0, 6)
          .filter((item) => item.title && (item.artworkUrl || item.streamType === 'hls'))
          .map((item, idx) => ({
            id: `dyn-${item.id}-${idx}`,
            categoryLabel: item.streamType === 'youtube' ? 'VÍDEO YOUTUBE' : 'TV AO VIVO',
            menuMode: 'tv',
            searchQuery: item.title,
            title: item.title,
            subtitle: item.subtitle || item.source || 'Canal disponível no player',
            streamType: item.streamType === 'hls' ? 'hls' : item.artworkUrl ? 'youtube' : 'visual',
            streamUrl: item.streamType === 'hls' ? item.streamUrl : undefined,
            artworkUrl: item.artworkUrl,
            accentClass: 'from-sky-950/95 via-slate-900 to-indigo-950/90',
            kind: 'video',
          }));

        if (extras.length > 0) {
          setItems((prev) => {
            const seen = new Set(prev.map((x) => x.title.toLowerCase()));
            const merged = [...prev];
            for (const ex of extras) {
              if (!seen.has(ex.title.toLowerCase())) {
                seen.add(ex.title.toLowerCase());
                merged.push(ex);
              }
            }
            return merged;
          });
        }
      } catch {
        // Keep built-in showcase items seamlessly
      }
    };
    void loadExtra();
    return () => {
      active = false;
    };
  }, []);

  // Attach silent live HLS video preview when active item is HLS & visible
  useEffect(() => {
    setVideoReady(false);

    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore
      }
      hlsRef.current = null;
    }

    const videoEl = videoRef.current;
    if (
      hidden ||
      minimized ||
      !videoEl ||
      currentItem?.streamType !== 'hls' ||
      !currentItem.streamUrl
    ) {
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.removeAttribute('src');
          videoEl.load();
        } catch {
          // Ignore
        }
      }
      return;
    }

    let cancelled = false;
    const url = currentItem.streamUrl;

    const markReady = () => {
      if (!cancelled) setVideoReady(true);
    };

    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.addEventListener('playing', markReady);
    videoEl.addEventListener('loadeddata', markReady);

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        maxBufferLength: 6,
        maxMaxBufferLength: 10,
      });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!cancelled) {
          videoEl.play().catch(() => {});
        }
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (data.fatal && !cancelled) {
          setVideoReady(false);
          try {
            hls.destroy();
          } catch {
            // Ignore
          }
          if (hlsRef.current === hls) hlsRef.current = null;
        }
      });
    } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = url;
      videoEl.play().catch(() => {});
    }

    return () => {
      cancelled = true;
      videoEl.removeEventListener('playing', markReady);
      videoEl.removeEventListener('loadeddata', markReady);
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // Ignore
        }
        hlsRef.current = null;
      }
      try {
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch {
        // Ignore
      }
    };
  }, [currentItem?.id, currentItem?.streamType, currentItem?.streamUrl, hidden, minimized]);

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

  if (minimized) {
    return (
      <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#070d1c]/92 border border-sky-400/45 px-2.5 py-1.5 shadow-[0_0_20px_rgba(56,189,248,0.28)] backdrop-blur-md">
        <button
          type="button"
          onClick={() => onSelectChannel(currentItem.menuMode, currentItem.searchQuery)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-100 hover:text-white"
        >
          <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
          <Tv className="w-3.5 h-3.5 text-sky-300" />
          <span>TV ao Vivo</span>
        </button>
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Expandir miniatura da TV ao Vivo"
          title="Expandir miniatura da TV"
          className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return (
    <div className="w-[186px] sm:w-[258px] rounded-2xl border border-sky-400/45 bg-[#070d1c]/92 backdrop-blur-md shadow-[0_12px_36px_rgba(2,6,23,0.75)] overflow-hidden transition-all">
      {/* Mini Screen 16:9 Live Preview */}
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
        className="group relative aspect-video w-full bg-slate-950 overflow-hidden cursor-pointer"
      >
        {/* Animated Studio Fallback Backdrop */}
        <div
          className={`absolute inset-0 bg-gradient-to-br ${currentItem.accentClass} flex flex-col items-center justify-center p-3 text-center transition-opacity duration-300 ${
            videoReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {currentItem.artworkUrl ? (
            <img
              src={currentItem.artworkUrl}
              alt={currentItem.title}
              className="absolute inset-0 w-full h-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-700"
            />
          ) : (
            <div className="flex flex-col items-center gap-1.5 opacity-85">
              <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-sky-200 shadow-inner">
                <KindIcon className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold tracking-wider uppercase text-sky-100/90 px-2 py-0.5 rounded bg-black/35">
                {currentItem.categoryLabel}
              </span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#050914] via-transparent to-black/45" />
        </div>

        {/* Real Live Muted Video Layer (for HLS open TV & cinema channels) */}
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Top Overlays: AO VIVO + Category + Quick Controls */}
        <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1 z-10">
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-600/90 text-[9px] font-bold tracking-wide text-white shadow">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span>{currentItem.categoryLabel}</span>
          </span>

          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={pickNextRandom}
              aria-label="Trocar canal na miniatura"
              title="Trocar prévia aleatória agora"
              className="w-6 h-6 rounded-md bg-black/60 hover:bg-sky-500/75 text-white flex items-center justify-center border border-white/15 transition-colors"
            >
              <Shuffle className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              aria-label="Minimizar miniatura de TV"
              title="Minimizar"
              className="w-6 h-6 rounded-md bg-black/60 hover:bg-white/25 text-white flex items-center justify-center border border-white/15 transition-colors"
            >
              <Minimize2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Center Play Prompt on Hover */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-10 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-500/90 text-slate-950 font-bold text-[11px] shadow-lg">
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Abrir com Som</span>
          </span>
        </div>

        {/* Bottom 10s Progress Indicator */}
        <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/15 z-10">
          <div
            key={cycleTick}
            className="h-full bg-sky-400 origin-left animate-[tvShowcaseBar_10s_linear_1]"
          />
        </div>
      </div>

      {/* Bottom Channel Info & CTA */}
      <button
        type="button"
        onClick={() => onSelectChannel(currentItem.menuMode, currentItem.searchQuery)}
        className="w-full px-2.5 py-2 text-left hover:bg-sky-500/10 transition-colors flex items-center justify-between gap-2"
      >
        <div className="min-w-0 flex-1">
          <p className="text-[11px] sm:text-xs font-semibold text-white truncate flex items-center gap-1">
            <KindIcon className="w-3 h-3 text-sky-300 shrink-0" />
            <span className="truncate">{currentItem.title}</span>
          </p>
          <p className="text-[10px] text-slate-400 truncate mt-0.5">
            {currentItem.subtitle}
          </p>
        </div>
        <span className="shrink-0 px-2 py-1 rounded-lg bg-sky-500/20 border border-sky-400/40 text-[10px] font-semibold text-sky-200 whitespace-nowrap">
          Assistir
        </span>
      </button>
    </div>
  );
}
