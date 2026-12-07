import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import Hls from 'hls.js';
import {
  Compass,
  Disc3,
  Info,
  ListMusic,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  SkipBack,
  SkipForward,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CitySearchResult,
  MediaCommandPayload,
  MediaItem,
  MediaMode,
  TouristSpotItem,
} from '../types/hologram';
import { FloatingGpsWidget } from './FloatingGpsWidget';
import { FloatingTvShowcaseWidget } from './FloatingTvShowcaseWidget';

export type MediaPlayerTab = MediaMode | 'tourism';

export interface IncomingMediaCommand {
  seq: number;
  payload: MediaCommandPayload;
}

export interface MediaTourismProps {
  userLocation: { lat: number; lng: number } | null;
  citySearch: CitySearchResult | null;
  onUpdateUserLocation: (coords: { lat: number; lng: number }) => void;
  onUpdateCitySearch: (result: CitySearchResult) => void;
  onOpenGpsTab: () => void;
  onAskJhonAboutSpot?: (spot: TouristSpotItem) => void;
  onBeforePlaceSearch?: () => Promise<boolean>;
}

interface MediaRadioTvPlayerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMinimizedChange?: (minimized: boolean) => void;
  incomingCommand: IncomingMediaCommand | null;
  requestedTab?: { seq: number; tab: MediaPlayerTab } | null;
  isRobotBusySpeaking: boolean;
  onBeforeSearch?: () => Promise<boolean>;
  tourismProps?: MediaTourismProps;
  onShowFloatingTv?: () => void;
}

const MODE_PRESETS: Record<MediaMode, Array<{ label: string; query: string }>> = {
  radio: [
    { label: 'Brasil Top FM', query: 'Brasil FM' },
    { label: 'Sertanejo', query: 'sertanejo' },
    { label: 'Pop & Hits', query: 'jovem pan' },
    { label: 'Notícias', query: 'noticias' },
    { label: 'Gospel', query: 'gospel' },
    { label: 'Jazz / Lo-Fi', query: 'lofi' },
  ],
  music: [
    { label: 'Sertanejo', query: 'sertanejo brasil' },
    { label: 'Pagode & Samba', query: 'pagode samba' },
    { label: 'MPB Clássica', query: 'mpb brasil' },
    { label: 'Pop / Eletrônica', query: 'alok pop brasil' },
    { label: 'Gospel', query: 'louvor gospel brasil' },
    { label: 'Rock Nacional', query: 'rock nacional brasil' },
  ],
  tv: [
    { label: 'TV Aberta BR', query: 'TV Aberta' },
    { label: 'Gospel YouTube', query: 'youtube musica gospel ao vivo' },
    { label: 'YouTube Vídeos', query: 'youtube brasil' },
    { label: 'CNN Brasil', query: 'CNN Brasil' },
    { label: 'Notícias', query: 'noticias' },
    { label: 'Filmes', query: 'filmes' },
    { label: 'Educação & Cultura', query: 'cultura' },
  ],
};

function parseSearchIntoOrderedQueue(raw: string): {
  query: string;
  orderedQueue?: string[];
} {
  const parts = raw
    .split(/\s*(?:,|;|\bdepois\b|\bem seguida\b|\bna sequ[eê]ncia\b)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  if (parts.length > 1) {
    return {
      query: parts[0],
      orderedQueue: parts.slice(0, 10),
    };
  }
  return { query: raw.trim() };
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function MediaRadioTvPlayer({
  open,
  onOpenChange,
  onMinimizedChange,
  incomingCommand,
  requestedTab,
  isRobotBusySpeaking,
  onBeforeSearch,
  tourismProps,
  onShowFloatingTv,
}: MediaRadioTvPlayerProps) {
  const [minimized, setMinimized] = useState(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [mode, setMode] = useState<MediaMode>('radio');
  const [playerTab, setPlayerTab] = useState<MediaPlayerTab>('radio');
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [orderedSteps, setOrderedSteps] = useState<string[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [pendingDeferredPlay, setPendingDeferredPlay] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchDraft, setSearchDraft] = useState('');
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [autoDuckOnSpeech, setAutoDuckOnSpeech] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showApiInfo, setShowApiInfo] = useState(false);
  const [hasYoutubeKey, setHasYoutubeKey] = useState(false);
  const [providersUsed, setProvidersUsed] = useState<string[]>([]);
  const [audioProgress, setAudioProgress] = useState({ current: 0, duration: 0 });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastHandledCmdSeqRef = useRef<number>(0);
  const lastRequestedTabSeqRef = useRef<number>(0);
  const consecutiveErrorSkipsRef = useRef<number>(0);
  const radioReconnectAttemptsRef = useRef<number>(0);
  const stallTimerRef = useRef<number | null>(null);
  const effectiveVolumeRef = useRef<number>(0.85);
  const mutedRef = useRef<boolean>(false);
  const hasInitialLoadedRef = useRef<Record<MediaMode, boolean>>({
    radio: false,
    music: false,
    tv: false,
  });

  const currentItem = queue[currentIndex] ?? null;

  useEffect(() => {
    onMinimizedChange?.(minimized);
  }, [minimized, onMinimizedChange]);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const stopAllPlaybackElements = useCallback(() => {
    clearStallTimer();
    setIsBuffering(false);
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore cleanup error
      }
      hlsRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
      } catch {
        // Ignore cleanup error
      }
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
        audioRef.current.load();
      } catch {
        // Ignore cleanup error
      }
    }
  }, [clearStallTimer]);

  const fetchMediaQueue = useCallback(
    async (params: {
      targetMode: MediaMode;
      query?: string;
      orderedQueue?: string[];
      autoPlay?: boolean;
      deferPlay?: boolean;
      skipQuotaCheck?: boolean;
    }) => {
      if (!params.skipQuotaCheck && onBeforeSearch) {
        const allowed = await onBeforeSearch();
        if (!allowed) return;
      }

      setLoading(true);
      setStatusNotice(null);
      try {
        const res = await fetch('/api/media/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: params.targetMode,
            query: params.query || undefined,
            orderedQueue: params.orderedQueue,
          }),
        });
        const data = (await res.json()) as {
          mode?: MediaMode;
          items?: MediaItem[];
          providersUsed?: string[];
          hasYoutubeKey?: boolean;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || 'Falha ao carregar mídia.');
        }

        const nextItems = Array.isArray(data.items) ? data.items : [];
        setHasYoutubeKey(Boolean(data.hasYoutubeKey));
        setProvidersUsed(Array.isArray(data.providersUsed) ? data.providersUsed : []);
        setOrderedSteps(params.orderedQueue ?? []);
        consecutiveErrorSkipsRef.current = 0;

        if (nextItems.length === 0) {
          setQueue([]);
          setCurrentIndex(0);
          setIsPlaying(false);
          setStatusNotice(
            'Nenhum resultado reproduzível encontrado para essa busca. Tente outro termo ou estilo.',
          );
          return;
        }

        hasInitialLoadedRef.current[params.targetMode] = true;
        setQueue(nextItems);
        setCurrentIndex(0);
        if (params.autoPlay) {
          if (params.deferPlay) {
            setPendingDeferredPlay(true);
            setIsPlaying(false);
          } else {
            setPendingDeferredPlay(false);
            setIsPlaying(true);
          }
        }
      } catch (err) {
        setStatusNotice(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar as estações ou faixas agora.',
        );
      } finally {
        setLoading(false);
      }
    },
    [onBeforeSearch],
  );

  // Handle explicit external tab request (e.g. open 'tourism' directly)
  useEffect(() => {
    if (!requestedTab || requestedTab.seq === lastRequestedTabSeqRef.current) {
      return;
    }
    lastRequestedTabSeqRef.current = requestedTab.seq;
    onOpenChange(true);
    setMinimized(false);
    setPlayerTab(requestedTab.tab);
    if (requestedTab.tab !== 'tourism') {
      setMode(requestedTab.tab);
    }
  }, [requestedTab, onOpenChange]);

  // Load default catalog when opened manually for the first time on current mode
  useEffect(() => {
    if (
      !open ||
      playerTab === 'tourism' ||
      queue.length > 0 ||
      loading ||
      hasInitialLoadedRef.current[mode]
    ) {
      return;
    }
    void fetchMediaQueue({
      targetMode: mode,
      autoPlay: false,
      skipQuotaCheck: true,
    });
  }, [open, playerTab, mode, queue.length, loading, fetchMediaQueue]);

  // Handle voice / robot incoming commands from App.tsx
  useEffect(() => {
    if (!incomingCommand || incomingCommand.seq === lastHandledCmdSeqRef.current) {
      return;
    }
    lastHandledCmdSeqRef.current = incomingCommand.seq;
    const cmd = incomingCommand.payload;

    if (cmd.action === 'close') {
      setIsPlaying(false);
      setPendingDeferredPlay(false);
      stopAllPlaybackElements();
      onOpenChange(false);
      return;
    }

    if (cmd.action === 'stop') {
      setIsPlaying(false);
      setPendingDeferredPlay(false);
      stopAllPlaybackElements();
      return;
    }

    if (cmd.action === 'pause') {
      setPendingDeferredPlay(false);
      setIsPlaying(false);
      return;
    }

    if (cmd.action === 'resume') {
      onOpenChange(true);
      setMinimized(false);
      if (queue.length > 0) {
        setIsPlaying(true);
      }
      return;
    }

    if (cmd.action === 'mute') {
      setMuted(true);
      return;
    }

    if (cmd.action === 'unmute') {
      setMuted(false);
      return;
    }

    if (cmd.action === 'volume_up') {
      setMuted(false);
      setVolume((v) => Math.min(1, Number((v + 0.15).toFixed(2))));
      return;
    }

    if (cmd.action === 'volume_down') {
      setVolume((v) => Math.max(0.1, Number((v - 0.15).toFixed(2))));
      return;
    }

    if (cmd.action === 'next') {
      if (queue.length > 0) {
        setCurrentIndex((prev) => (prev + 1) % queue.length);
        setIsPlaying(true);
      }
      return;
    }

    if (cmd.action === 'previous') {
      if (queue.length > 0) {
        setCurrentIndex((prev) => (prev - 1 + queue.length) % queue.length);
        setIsPlaying(true);
      }
      return;
    }

    // Action is 'play' or 'open'
    onOpenChange(true);
    setMinimized(false);
    setMode(cmd.mode);
    setPlayerTab(cmd.mode);
    setStatusNotice(null);
    consecutiveErrorSkipsRef.current = 0;

    if (typeof cmd.hasYoutubeKey === 'boolean') {
      setHasYoutubeKey(cmd.hasYoutubeKey);
    }
    if (Array.isArray(cmd.providersUsed)) {
      setProvidersUsed(cmd.providersUsed);
    }

    if (Array.isArray(cmd.items) && cmd.items.length > 0) {
      hasInitialLoadedRef.current[cmd.mode] = true;
      setQueue(cmd.items);
      setCurrentIndex(0);
      setOrderedSteps(cmd.orderedQueue ?? []);
      if (cmd.autoPlay !== false) {
        if (isRobotBusySpeaking) {
          setPendingDeferredPlay(true);
          setIsPlaying(false);
        } else {
          setPendingDeferredPlay(false);
          setIsPlaying(true);
        }
      }
    } else {
      void fetchMediaQueue({
        targetMode: cmd.mode,
        query: cmd.query,
        orderedQueue: cmd.orderedQueue,
        autoPlay: cmd.autoPlay !== false,
        deferPlay: isRobotBusySpeaking,
        skipQuotaCheck: true,
      });
    }
  }, [
    incomingCommand,
    isRobotBusySpeaking,
    fetchMediaQueue,
    onOpenChange,
    queue.length,
    stopAllPlaybackElements,
  ]);

  // Release deferred play as soon as Jhon finishes speaking confirmation (or max 4.2s safety)
  useEffect(() => {
    if (!pendingDeferredPlay) return;
    if (!isRobotBusySpeaking) {
      const t = window.setTimeout(() => {
        setPendingDeferredPlay(false);
        setIsPlaying(true);
      }, 180);
      return () => window.clearTimeout(t);
    }
    const maxWait = window.setTimeout(() => {
      setPendingDeferredPlay(false);
      setIsPlaying(true);
    }, 4200);
    return () => window.clearTimeout(maxWait);
  }, [pendingDeferredPlay, isRobotBusySpeaking]);

  // Apply effective volume & auto-ducking whenever Jhon talks or user speaks
  const effectiveVolume = useMemo(() => {
    if (muted) return 0;
    if (autoDuckOnSpeech && isRobotBusySpeaking) {
      return Math.max(0.05, Number((volume * 0.16).toFixed(2)));
    }
    return volume;
  }, [muted, autoDuckOnSpeech, isRobotBusySpeaking, volume]);

  useEffect(() => {
    effectiveVolumeRef.current = effectiveVolume;
    mutedRef.current = muted;
    if (audioRef.current) {
      audioRef.current.volume = effectiveVolume;
      audioRef.current.muted = muted;
    }
    if (videoRef.current) {
      videoRef.current.volume = effectiveVolume;
      videoRef.current.muted = muted;
    }
  }, [effectiveVolume, muted]);

  const handleTrackErrorAndSkip = useCallback(
    (reason: string) => {
      clearStallTimer();
      setIsBuffering(false);
      if (queue.length > 1 && consecutiveErrorSkipsRef.current < 4) {
        consecutiveErrorSkipsRef.current += 1;
        setStatusNotice(`${reason} Sintonizando próxima opção...`);
        setCurrentIndex((prev) => (prev + 1) % queue.length);
      } else {
        setIsPlaying(false);
        setStatusNotice(
          `${reason} Escolha outro canal, rádio ou música na lista abaixo.`,
        );
      }
    },
    [queue.length, clearStallTimer],
  );

  const handleTrackErrorAndSkipRef = useRef(handleTrackErrorAndSkip);
  useEffect(() => {
    handleTrackErrorAndSkipRef.current = handleTrackErrorAndSkip;
  }, [handleTrackErrorAndSkip]);

  // Sync HTML5 <audio> and <video> (with tuned hls.js) ONLY when active item or play/pause changes
  useEffect(() => {
    const item = currentItem;
    clearStallTimer();
    radioReconnectAttemptsRef.current = 0;

    if (!item) {
      stopAllPlaybackElements();
      return;
    }

    if (item.streamType === 'youtube') {
      setIsBuffering(false);
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // Ignore
        }
        hlsRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      return;
    }

    const isAudioHls = item.streamType === 'hls' && item.type === 'radio';

    if (item.streamType === 'hls') {
      const targetMediaEl: HTMLMediaElement | null = isAudioHls
        ? audioRef.current
        : videoRef.current;

      if (!isAudioHls && audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      if (isAudioHls && videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
      }

      if (!targetMediaEl) return;

      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // Ignore
        }
        hlsRef.current = null;
      }

      if (!isPlaying) {
        setIsBuffering(false);
        targetMediaEl.pause();
        return;
      }

      setIsBuffering(true);

      if (Hls.isSupported()) {
        // Lightweight ABR config: starts fast at lowest level, adapts up smoothly, prevents stutter & RAM bloat
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          startLevel: 0,
          capLevelToPlayerSize: true,
          capLevelOnFPSDrop: true,
          maxBufferLength: 16,
          maxMaxBufferLength: 32,
          backBufferLength: 10,
          liveSyncDurationCount: 3,
          liveMaxLatencyDurationCount: 8,
          maxBufferHole: 0.6,
          fragLoadingMaxRetry: 4,
          fragLoadingRetryDelay: 700,
          manifestLoadingMaxRetry: 3,
          levelLoadingMaxRetry: 3,
        });
        hlsRef.current = hls;
        let networkRecoveries = 0;
        let mediaRecoveries = 0;

        hls.loadSource(item.streamUrl);
        hls.attachMedia(targetMediaEl);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          consecutiveErrorSkipsRef.current = 0;
          targetMediaEl.volume = effectiveVolumeRef.current;
          targetMediaEl.muted = mutedRef.current;
          void targetMediaEl.play().catch(() => {
            setIsBuffering(false);
            setStatusNotice('Toque em Play para liberar o áudio no navegador.');
            setIsPlaying(false);
          });
        });

        hls.on(Hls.Events.FRAG_BUFFERED, () => {
          setIsBuffering(false);
        });

        hls.on(Hls.Events.ERROR, (_ev, data) => {
          if (!data.fatal) return;

          const detailsStr = String(data.details || '');
          const isCodecIncompatible =
            detailsStr.includes('Codec') ||
            detailsStr.includes('manifestIncompatibleCodecsError') ||
            detailsStr.includes('bufferAddCodecError');

          if (!isCodecIncompatible && data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveries < 2) {
            networkRecoveries += 1;
            setIsBuffering(true);
            hls.startLoad();
            return;
          }
          if (!isCodecIncompatible && data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 2) {
            mediaRecoveries += 1;
            setIsBuffering(true);
            hls.recoverMediaError();
            return;
          }

          try {
            hls.destroy();
          } catch {
            // Ignore
          }
          hlsRef.current = null;
          handleTrackErrorAndSkipRef.current(
            isCodecIncompatible
              ? `Canal "${item.title}" usa codec incompatível neste navegador.`
              : `Sinal de "${item.title}" instável no momento.`,
          );
        });
      } else if (targetMediaEl.canPlayType('application/vnd.apple.mpegurl')) {
        targetMediaEl.src = item.streamUrl;
        targetMediaEl.volume = effectiveVolumeRef.current;
        targetMediaEl.muted = mutedRef.current;
        void targetMediaEl.play().catch(() => {
          setIsBuffering(false);
          setIsPlaying(false);
        });
      } else {
        setIsBuffering(false);
        setStatusNotice('Seu navegador não suporta reprodução HLS.');
      }

      return () => {
        if (hlsRef.current) {
          try {
            hlsRef.current.destroy();
          } catch {
            // Ignore
          }
          hlsRef.current = null;
        }
      };
    }

    // Standard HTML5 Audio stream (Radio Browser, iTunes, Audius, Jamendo)
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch {
        // Ignore
      }
      hlsRef.current = null;
    }
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (audioEl.src !== item.streamUrl) {
      audioEl.src = item.streamUrl;
      setAudioProgress({ current: 0, duration: 0 });
    }
    audioEl.volume = effectiveVolumeRef.current;
    audioEl.muted = mutedRef.current;

    if (isPlaying) {
      setIsBuffering(true);
      void audioEl.play().catch(() => {
        setIsBuffering(false);
        setStatusNotice('Toque em Play para iniciar o áudio no navegador.');
        setIsPlaying(false);
      });
    } else {
      setIsBuffering(false);
      audioEl.pause();
    }
  }, [
    currentItem?.id,
    currentItem?.streamUrl,
    currentItem?.streamType,
    currentItem?.type,
    isPlaying,
    clearStallTimer,
    stopAllPlaybackElements,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAllPlaybackElements();
    };
  }, [stopAllPlaybackElements]);

  const handleSwitchMode = (nextTab: MediaPlayerTab) => {
    setPlayerTab(nextTab);
    setStatusNotice(null);
    if (nextTab === 'tourism') {
      return;
    }
    setMode(nextTab);
    setOrderedSteps([]);
    void fetchMediaQueue({
      targetMode: nextTab,
      autoPlay: nextTab === 'tv' || nextTab === 'radio',
      skipQuotaCheck: true,
    });
  };

  const handleSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = searchDraft.trim();
    if (!raw || loading) return;
    const parsed = parseSearchIntoOrderedQueue(raw);
    await fetchMediaQueue({
      targetMode: mode,
      query: parsed.query,
      orderedQueue: parsed.orderedQueue,
      autoPlay: true,
    });
  };

  const handleNext = () => {
    if (queue.length === 0) return;
    consecutiveErrorSkipsRef.current = 0;
    setCurrentIndex((prev) => (prev + 1) % queue.length);
    setIsPlaying(true);
  };

  const handlePrev = () => {
    if (queue.length === 0) return;
    consecutiveErrorSkipsRef.current = 0;
    setCurrentIndex((prev) => (prev - 1 + queue.length) % queue.length);
    setIsPlaying(true);
  };

  const handleTogglePlay = () => {
    if (!currentItem) {
      void fetchMediaQueue({
        targetMode: mode,
        autoPlay: true,
        skipQuotaCheck: true,
      });
      return;
    }
    setStatusNotice(null);
    setPendingDeferredPlay(false);
    setIsPlaying((p) => !p);
  };

  const handleClose = () => {
    setIsPlaying(false);
    setPendingDeferredPlay(false);
    stopAllPlaybackElements();
    onOpenChange(false);
  };

  const handleRemoveFromQueue = (idx: number) => {
    setQueue((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        setIsPlaying(false);
        setCurrentIndex(0);
      } else if (idx < currentIndex) {
        setCurrentIndex((c) => Math.max(0, c - 1));
      } else if (idx === currentIndex) {
        setCurrentIndex((c) => Math.min(c, next.length - 1));
      }
      return next;
    });
  };

  const scheduleRadioStallRecovery = useCallback(() => {
    if (!isPlaying || !currentItem || currentItem.streamType !== 'audio') return;
    setIsBuffering(true);
    clearStallTimer();
    stallTimerRef.current = window.setTimeout(() => {
      const audioEl = audioRef.current;
      if (!audioEl || !isPlaying || !currentItem) return;
      if (radioReconnectAttemptsRef.current < 1) {
        radioReconnectAttemptsRef.current += 1;
        setStatusNotice(`Reconectando sinal de "${currentItem.title}"...`);
        try {
          audioEl.load();
          void audioEl.play().catch(() => {
            handleTrackErrorAndSkipRef.current(`Sinal de "${currentItem.title}" caiu.`);
          });
        } catch {
          handleTrackErrorAndSkipRef.current(`Sinal de "${currentItem.title}" caiu.`);
        }
      } else {
        handleTrackErrorAndSkipRef.current(
          `Estação "${currentItem.title}" ficou instável.`,
        );
      }
    }, 4500);
  }, [isPlaying, currentItem, clearStallTimer]);

  // Persistent hidden audio element so playback stays alive across minimized/expanded toggles
  const persistentAudioEl = (
    <audio
      ref={audioRef}
      preload="auto"
      onCanPlay={() => {
        clearStallTimer();
        setIsBuffering(false);
      }}
      onPlaying={() => {
        clearStallTimer();
        setIsBuffering(false);
        consecutiveErrorSkipsRef.current = 0;
        radioReconnectAttemptsRef.current = 0;
        setStatusNotice(null);
      }}
      onWaiting={scheduleRadioStallRecovery}
      onStalled={scheduleRadioStallRecovery}
      onTimeUpdate={(e) => {
        const el = e.currentTarget;
        setAudioProgress({
          current: el.currentTime || 0,
          duration: Number.isFinite(el.duration) ? el.duration : 0,
        });
      }}
      onEnded={() => {
        clearStallTimer();
        if (queue.length > 1) {
          setCurrentIndex((prev) => (prev + 1) % queue.length);
          setIsPlaying(true);
        } else {
          setIsPlaying(false);
        }
      }}
      onError={() => {
        clearStallTimer();
        if (isPlaying && currentItem?.streamType === 'audio') {
          handleTrackErrorAndSkipRef.current(
            `Não foi possível sintonizar "${currentItem.title}".`,
          );
        }
      }}
    />
  );

  if (!open) {
    return persistentAudioEl;
  }

  // Minimized background playback bar (positioned neatly above bottom controls)
  if (minimized) {
    return (
      <>
        {persistentAudioEl}
        <aside
          aria-label="Mini Player Rádio, Música e TV"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 w-[calc(100vw-1.5rem)] max-w-[440px] rounded-2xl bg-[#060c1a]/95 border border-sky-400/40 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3 py-2 flex items-center justify-between gap-2.5 backdrop-blur-md"
        >
          <div className="min-w-0 flex-1 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shrink-0 overflow-hidden">
              {currentItem?.artworkUrl ? (
                <img
                  src={currentItem.artworkUrl}
                  alt={currentItem.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : mode === 'tv' ? (
                <Tv className="w-4 h-4 text-sky-300" aria-hidden="true" />
              ) : mode === 'radio' ? (
                <Radio className="w-4 h-4 text-emerald-300" aria-hidden="true" />
              ) : (
                <Music2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-xs font-semibold text-white truncate">
                {currentItem?.title || 'Player Rádio, Música & TV'}
              </p>
              <p className="text-[11px] text-slate-300 truncate">
                {currentItem
                  ? `${currentItem.subtitle} · ${currentItem.source}`
                  : 'Pronto para tocar'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              disabled={queue.length <= 1}
              aria-label="Anterior"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-35 transition-colors"
            >
              <SkipBack className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pausar' : 'Tocar'}
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/45 text-white transition-colors"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={queue.length <= 1}
              aria-label="Próxima"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-35 transition-colors"
            >
              <SkipForward className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized(false)}
              title="Expandir Player"
              aria-label="Expandir Player"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-sky-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              title="Fechar Player"
              aria-label="Fechar Player"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-200 hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      </>
    );
  }

  const containerSizeClass = theaterMode
    ? 'fixed inset-3 md:inset-8 z-40'
    : 'fixed inset-x-3 top-14 bottom-24 sm:inset-auto sm:top-16 sm:left-1/2 sm:-translate-x-1/2 sm:w-[680px] sm:max-w-[calc(100vw-2rem)] sm:max-h-[calc(100vh-8.5rem)] z-30';

  const isVideoItem =
    currentItem?.type === 'tv' ||
    currentItem?.streamType === 'youtube' ||
    (currentItem?.streamType === 'hls' && currentItem?.type !== 'radio');

  return (
    <>
      {persistentAudioEl}
      <aside
        aria-label="Player de Música, Rádio e TV ao Vivo"
        className={`${containerSizeClass} flex flex-col rounded-2xl bg-[#060c1a]/98 border border-sky-400/35 shadow-[0_24px_80px_rgba(0,0,0,0.88)] overflow-hidden text-left`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#040814]">
          <div className="min-w-0 flex items-center gap-2.5">
            {playerTab === 'tourism' ? (
              <Compass className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
            ) : mode === 'tv' ? (
              <Tv className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
            ) : mode === 'radio' ? (
              <Radio className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
            ) : (
              <Disc3
                className={`w-4 h-4 text-sky-300 shrink-0 ${
                  isPlaying ? 'animate-spin' : ''
                }`}
                style={{ animationDuration: '6s' }}
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Rádio, Música, TV & Pontos Turísticos
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Mídia ao vivo, YouTube e turismo 3D organizados em abas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowApiInfo((v) => !v)}
              aria-expanded={showApiInfo}
              title="APIs e Tokens do Player"
              className={`inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                showApiInfo
                  ? 'bg-sky-500/25 border-sky-400/50 text-sky-100'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
              }`}
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">APIs</span>
            </button>
            <button
              type="button"
              onClick={() => setTheaterMode((t) => !t)}
              title={theaterMode ? 'Tamanho compacto' : 'Expandir tela'}
              aria-label={theaterMode ? 'Tamanho compacto' : 'Expandir tela'}
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized(true)}
              title="Minimizar mantendo som ligado"
              aria-label="Minimizar player"
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
            >
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              title="Fechar player"
              aria-label="Fechar player"
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-300 hover:text-rose-200 transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mode Switcher Tabs + Search */}
        <div className="px-4 py-2.5 border-b border-white/10 space-y-2.5 bg-[#050a16]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10">
              {(
                [
                  { id: 'radio', label: 'Rádio ao Vivo', icon: Radio },
                  { id: 'music', label: 'Música & Fila', icon: Music2 },
                  { id: 'tv', label: 'TV ao Vivo', icon: Tv },
                  ...(tourismProps
                    ? [{ id: 'tourism' as const, label: 'Pontos Turísticos', icon: Compass }]
                    : []),
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = playerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSwitchMode(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? tab.id === 'tourism'
                          ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/45'
                          : 'bg-sky-500/25 text-white border border-sky-400/45'
                        : 'text-slate-300 hover:text-white border border-transparent hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {playerTab !== 'tourism' && (
              <button
                type="button"
                onClick={() => setAutoDuckOnSpeech((v) => !v)}
                aria-pressed={autoDuckOnSpeech}
                className={`px-2.5 min-h-[34px] rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  autoDuckOnSpeech
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
                title="Reduz o som da música/TV automaticamente quando você ou o Jhon falarem"
              >
                {autoDuckOnSpeech
                  ? 'Abaixa som ao falar: Ativo'
                  : 'Abaixa som ao falar: Desligado'}
              </button>
            )}
          </div>

          {playerTab !== 'tourism' && (
            <>
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchDraft}
                    onChange={(e) => setSearchDraft(e.target.value)}
                    placeholder={
                      mode === 'radio'
                        ? 'Buscar rádio FM/AM ou estilo (ex: Jovem Pan, sertanejo)...'
                        : mode === 'tv'
                          ? 'Buscar canal de TV ou vídeo no YouTube (ex: Gospel YouTube, louvor, filmes)...'
                          : 'Música, artista ou sequência separada por vírgula (ex: Gusttavo Lima, Alok)...'
                    }
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#03060f] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || !searchDraft.trim()}
                  className="h-10 px-4 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-45 border border-sky-400/45 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {loading ? 'Buscando...' : 'Tocar'}
                </button>
              </form>

              {/* Preset Filter Controls */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {MODE_PRESETS[mode].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setSearchDraft(preset.query);
                      void fetchMediaQueue({
                        targetMode: mode,
                        query: preset.query,
                        autoPlay: true,
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 hover:border-sky-400/40 text-[11px] font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {showApiInfo && (
            <div className="rounded-xl border border-sky-400/30 bg-[#0b1326] p-3.5 space-y-1.5 text-xs text-slate-200">
              <p className="font-semibold text-white">
                Fontes & APIs do Player (Pronto sem precisar pagar nada)
              </p>
              <p className="text-slate-300 leading-relaxed">
                Rádios ao Vivo (Radio Browser), Músicas (iTunes BR & Audius), TV Aberta e Busca no YouTube funcionam automaticamente sem token.
              </p>
              <p className="text-slate-300 leading-relaxed">
                YouTube Data API v3:{' '}
                <span className="font-semibold text-sky-300">
                  {hasYoutubeKey
                    ? 'Ativo via YOUTUBE_API_KEY na Vercel'
                    : 'Busca nativa do YouTube ativa na TV — opcionalmente adicione YOUTUBE_API_KEY na Vercel para cota oficial extra'}
                </span>
                .
              </p>
              {providersUsed.length > 0 && (
                <p className="text-[11px] text-slate-400">
                  Provedores ativos nesta fila: {providersUsed.join(' · ')}
                </p>
              )}
            </div>
          )}

          {playerTab === 'tourism' && tourismProps ? (
            <FloatingGpsWidget
              variant="embedded"
              userLocation={tourismProps.userLocation}
              citySearch={tourismProps.citySearch}
              onUpdateUserLocation={tourismProps.onUpdateUserLocation}
              onUpdateCitySearch={tourismProps.onUpdateCitySearch}
              onOpenGpsTab={() => {
                onOpenChange(false);
                tourismProps.onOpenGpsTab();
              }}
              onAskJhonAboutSpot={tourismProps.onAskJhonAboutSpot}
              onBeforePlaceSearch={tourismProps.onBeforePlaceSearch}
            />
          ) : (
            <>
              {playerTab === 'tv' && (
                <FloatingTvShowcaseWidget
                  variant="embedded"
                  onToggleFloatingRequest={onShowFloatingTv}
                  onSelectChannel={(nextMode, nextQuery) => {
                    setPlayerTab(nextMode);
                    setMode(nextMode);
                    setSearchDraft(nextQuery);
                    void fetchMediaQueue({
                      targetMode: nextMode,
                      query: nextQuery,
                      autoPlay: true,
                    });
                  }}
                />
              )}

              {/* Active Stage: Video (TV / YouTube) OR Audio Deck (Radio / Music) */}
              {(isVideoItem && currentItem) || (mode === 'tv' && loading) ? (
            <div className="space-y-2.5">
              <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10">
                {loading && !currentItem ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs text-sky-200">
                    <Tv className="w-8 h-8 text-sky-400" aria-hidden="true" />
                    <span>Sintonizando TV ao Vivo...</span>
                  </div>
                ) : currentItem?.streamType === 'youtube' && currentItem.youtubeId ? (
                  <iframe
                    key={currentItem.youtubeId}
                    title={currentItem.title}
                    src={`https://www.youtube.com/embed/${currentItem.youtubeId}?autoplay=${
                      isPlaying ? '1' : '0'
                    }&rel=0&playsinline=1&modestbranding=1`}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      preload="auto"
                      controls
                      onWaiting={() => setIsBuffering(true)}
                      onPlaying={() => setIsBuffering(false)}
                      onCanPlay={() => setIsBuffering(false)}
                      className="w-full h-full object-contain bg-black"
                    />
                    {isPlaying && isBuffering && (
                      <div className="pointer-events-none absolute top-2.5 right-2.5 rounded-lg bg-black/75 border border-sky-400/40 px-2.5 py-1 text-[11px] font-medium text-sky-200">
                        Carregando sinal leve...
                      </div>
                    )}
                  </>
                )}
              </div>

              {currentItem && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {currentItem.title}
                  </p>
                  <p className="text-xs text-slate-400 truncate">
                    {currentItem.subtitle} · {currentItem.source}
                    {currentItem.isLive ? ' · Ao Vivo' : ''}
                  </p>
                </div>
              </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-[#0a1122] p-4 flex flex-col sm:flex-row items-center gap-4">
              <div className="w-20 h-20 rounded-xl bg-[#040814] border border-sky-400/25 flex items-center justify-center shrink-0 overflow-hidden">
                {currentItem?.artworkUrl ? (
                  <img
                    src={currentItem.artworkUrl}
                    alt={currentItem.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : mode === 'radio' ? (
                  <Radio className="w-8 h-8 text-emerald-300" aria-hidden="true" />
                ) : mode === 'tv' ? (
                  <Tv className="w-8 h-8 text-sky-300" aria-hidden="true" />
                ) : (
                  <Music2 className="w-8 h-8 text-sky-300" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 flex-1 w-full text-center sm:text-left space-y-1.5">
                <p className="text-xs text-sky-300 font-medium">
                  {pendingDeferredPlay
                    ? 'Aguardando Jhon concluir a fala...'
                    : isPlaying
                      ? isBuffering
                        ? 'Sintonizando sinal estável...'
                        : currentItem?.isLive
                          ? 'Transmitindo ao vivo · Sintonia estável'
                          : 'Reproduzindo na sequência'
                      : 'Pausado'}
                  {currentItem?.requestedStep
                    ? ` · ${currentItem.requestedStep}`
                    : ''}
                </p>
                <h3 className="text-base font-semibold text-white truncate">
                  {currentItem?.title || 'Selecione ou peça uma música, rádio ou TV'}
                </h3>
                <p className="text-xs text-slate-400 truncate">
                  {currentItem
                    ? `${currentItem.subtitle} · ${currentItem.source}`
                    : 'Diga por exemplo: "Jhon, ativa o som de rádio" ou "toca Sertanejo depois Alok"'}
                </p>

                {!currentItem?.isLive && audioProgress.duration > 0 && (
                  <div className="pt-1 space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            (audioProgress.current / audioProgress.duration) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
                      <span>{formatSeconds(audioProgress.current)}</span>
                      <span>{formatSeconds(audioProgress.duration)}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Transport & Volume Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrev}
                disabled={queue.length <= 1}
                aria-label="Faixa ou estação anterior"
                className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/12 border border-white/10 text-slate-200 disabled:opacity-35 transition-colors"
              >
                <SkipBack className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={loading}
                aria-label={isPlaying ? 'Pausar reprodução' : 'Iniciar reprodução'}
                className="h-10 px-5 rounded-xl inline-flex items-center gap-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4" aria-hidden="true" />
                    <span>Pausar</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" aria-hidden="true" />
                    <span>Tocar</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={queue.length <= 1}
                aria-label="Próxima faixa ou estação"
                className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/12 border border-white/10 text-slate-200 disabled:opacity-35 transition-colors"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Ativar som' : 'Silenciar'}
                className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/12 border border-white/10 text-slate-200 transition-colors"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-rose-300" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setMuted(val === 0);
                  setVolume(val);
                }}
                aria-label="Volume do player"
                className="holo-slider w-24 sm:w-32"
              />
              <span className="text-[11px] font-mono tabular-nums text-slate-400 w-9 text-right">
                {muted ? '0%' : `${Math.round(volume * 100)}%`}
              </span>
            </div>
          </div>

          {statusNotice && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-2">
              {statusNotice}
            </p>
          )}

          {/* Ordered Queue Banner */}
          {orderedSteps.length > 1 && (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
              <span className="font-semibold">Ordem solicitada: </span>
              <span>
                {orderedSteps.map((s, i) => `${i + 1}. ${s}`).join(' · ')}
              </span>
            </div>
          )}

          {/* Playlist / Stations / Channels Queue */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                <ListMusic className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>
                  {mode === 'radio'
                    ? 'Estações de Rádio'
                    : mode === 'tv'
                      ? 'Canais de TV ao Vivo'
                      : 'Fila de Músicas na Ordem'}
                </span>
              </span>
              <span className="font-mono tabular-nums">
                {queue.length} {queue.length === 1 ? 'opção' : 'opções'}
              </span>
            </div>

            {loading ? (
              <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-xs text-slate-300">
                Buscando estações, faixas e canais ao vivo...
              </div>
            ) : queue.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-6 text-center text-xs text-slate-400">
                Nenhuma mídia na fila. Use a busca acima ou peça por voz ao robô.
              </div>
            ) : (
              <div className="space-y-1.5">
                {queue.map((item, idx) => {
                  const isCurrent = idx === currentIndex;
                  return (
                    <div
                      key={`${item.id}_${idx}`}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
                        isCurrent
                          ? 'bg-sky-500/18 border-sky-400/50'
                          : 'bg-[#091020] border-white/8 hover:border-white/20'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          consecutiveErrorSkipsRef.current = 0;
                          setCurrentIndex(idx);
                          setIsPlaying(true);
                          setStatusNotice(null);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left"
                      >
                        <span
                          className={`text-xs font-mono tabular-nums w-6 shrink-0 ${
                            isCurrent ? 'text-sky-300 font-bold' : 'text-slate-500'
                          }`}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>

                        {item.artworkUrl ? (
                          <img
                            src={item.artworkUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-lg object-cover border border-white/10 shrink-0"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                            {item.type === 'tv' ? (
                              <Tv className="w-4 h-4 text-sky-300" aria-hidden="true" />
                            ) : item.type === 'radio' ? (
                              <Radio className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                            ) : (
                              <Music2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-white truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {item.requestedStep ? `${item.requestedStep} · ` : ''}
                            {item.subtitle} · {item.source}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRemoveFromQueue(idx)}
                        aria-label={`Remover ${item.title} da fila`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-300 hover:bg-white/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
