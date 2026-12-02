import { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';

const INTRO_VIDEO_COOKIE_NAME = 'jhon_intro_video_seen';

export function hasSeenIntroVideoOnDevice(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const cookieMatch = document.cookie
      .split(';')
      .some((part) => part.trim().startsWith(`${INTRO_VIDEO_COOKIE_NAME}=1`));
    if (cookieMatch) return true;
  } catch {
    // Ignore cookie read restriction
  }
  try {
    return window.localStorage.getItem(INTRO_VIDEO_COOKIE_NAME) === '1';
  } catch {
    return false;
  }
}

export function markIntroVideoSeenOnDevice(): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${INTRO_VIDEO_COOKIE_NAME}=1; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // Ignore cookie write restriction
  }
  try {
    window.localStorage.setItem(INTRO_VIDEO_COOKIE_NAME, '1');
  } catch {
    // Ignore storage quota error
  }
}

interface FloatingIntroVideoWidgetProps {
  src: string;
  poster?: string;
  hidden?: boolean;
  isRobotSpeaking?: boolean;
  stacked?: boolean;
  forceMinimizeSeq?: number;
  onActiveChange?: (active: boolean) => void;
}

export function FloatingIntroVideoWidget({
  src,
  poster,
  hidden = false,
  isRobotSpeaking = false,
  stacked = true,
  forceMinimizeSeq = 0,
  onActiveChange,
}: FloatingIntroVideoWidgetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasAttemptedInitialPlayRef = useRef(false);
  const lastForceSeqRef = useRef(forceMinimizeSeq);

  // If this device has already seen/minimized the intro video (cookie/storage), start minimized immediately
  const [minimized, setMinimized] = useState<boolean>(() =>
    hasSeenIntroVideoOnDevice(),
  );
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ended, setEnded] = useState(false);

  // Notify parent ONLY while the video is actually visible and playing so mic stays free whenever paused/minimized/idle
  const isVideoVisibleAndActive = !hidden && !minimized && playing;
  useEffect(() => {
    onActiveChange?.(isVideoVisibleAndActive);
  }, [isVideoVisibleAndActive, onActiveChange]);

  useEffect(() => {
    return () => {
      onActiveChange?.(false);
    };
  }, [onActiveChange]);

  // Allow mic tap in parent to immediately pause and minimize the intro video
  useEffect(() => {
    if (forceMinimizeSeq > lastForceSeqRef.current) {
      lastForceSeqRef.current = forceMinimizeSeq;
      markIntroVideoSeenOnDevice();
      const video = videoRef.current;
      if (video && !video.paused) {
        video.pause();
      }
      setPlaying(false);
      setMinimized(true);
    }
  }, [forceMinimizeSeq]);

  // First visit on this device: autoplay immediately upon entering the main screen (tries audio first, falls back to muted)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || hidden || minimized) return;

    if (!hasAttemptedInitialPlayRef.current) {
      hasAttemptedInitialPlayRef.current = true;
      const timer = window.setTimeout(() => {
        const startAutoplay = async () => {
          try {
            video.muted = false;
            await video.play();
            setMuted(false);
            setPlaying(true);
          } catch {
            try {
              video.muted = true;
              setMuted(true);
              await video.play();
              setPlaying(true);
            } catch {
              setPlaying(false);
            }
          }
        };
        void startAutoplay();
      }, 60);

      return () => window.clearTimeout(timer);
    }
  }, [hidden, minimized]);

  // Pause automatically whenever hidden (e.g. drawer/TV open) or minimized
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hidden || minimized) {
      if (!video.paused) {
        video.pause();
        setPlaying(false);
      }
    }
  }, [hidden, minimized]);

  // Keep video muted if Jhon robot voice itself is speaking
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted || isRobotSpeaking;
  }, [muted, isRobotSpeaking]);

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;

    if (ended) {
      video.currentTime = 0;
      setEnded(false);
    }

    if (video.paused || video.ended) {
      try {
        video.muted = muted || isRobotSpeaking;
        await video.play();
        setPlaying(true);
      } catch {
        video.muted = true;
        setMuted(true);
        await video.play().catch(() => {});
        setPlaying(!video.paused);
      }
    } else {
      video.pause();
      setPlaying(false);
    }
  };

  const handleToggleMute = async () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !muted;
    video.muted = nextMuted || isRobotSpeaking;
    setMuted(nextMuted);
    if (!nextMuted && video.readyState >= 2) {
      try {
        // Re-anchor Chromium audio/video clock cleanly when transitioning from muted to unmuted
        video.currentTime = video.currentTime;
      } catch {
        // Ignore seek errors on unbuffered streams
      }
    }
    if (video.paused && !ended) {
      try {
        await video.play();
        setPlaying(true);
      } catch {
        // Keep current play state if blocked
      }
    }
  };

  const handleMinimize = () => {
    markIntroVideoSeenOnDevice();
    const video = videoRef.current;
    if (video && !video.paused) {
      video.pause();
      setPlaying(false);
    }
    setMinimized(true);
  };

  const handleRestore = async () => {
    setMinimized(false);
    hasAttemptedInitialPlayRef.current = true;
    const video = videoRef.current;
    if (!video) return;
    if (ended) {
      video.currentTime = 0;
      setEnded(false);
    }
    try {
      video.muted = isRobotSpeaking;
      setMuted(false);
      await video.play();
      setPlaying(true);
    } catch {
      video.muted = true;
      setMuted(true);
      await video.play().catch(() => {});
      setPlaying(!video.paused);
    }
  };

  const positionClass = stacked
    ? 'pointer-events-auto relative'
    : 'fixed bottom-[274px] right-1.5 sm:bottom-[288px] sm:right-3 z-10';

  return (
    <>
      {!hidden && minimized && (
        <button
          type="button"
          onClick={() => void handleRestore()}
          aria-label="Abrir vídeo de apresentação"
          className={`${positionClass} inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#060c1a]/95 hover:bg-sky-500/20 border border-sky-400/45 text-[11px] font-medium text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.28)] transition-colors`}
        >
          <Video className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
          <span>Vídeo • Jhon</span>
          <Maximize2 className="w-3 h-3 text-sky-300/80" aria-hidden="true" />
        </button>
      )}

      <aside
        aria-label="Vídeo de apresentação da plataforma"
        className={`${positionClass} w-[104px] sm:w-[122px] flex-col rounded-2xl bg-[#060c1a]/95 border border-sky-400/45 shadow-[0_0_24px_rgba(56,189,248,0.3)] overflow-hidden ${
          hidden || minimized ? 'hidden' : 'flex'
        }`}
      >
        {/* Compact Top Bar */}
        <div className="flex items-center justify-between gap-1 px-2 py-1 border-b border-white/10 bg-[#040814]">
          <div className="flex items-center gap-1 min-w-0 text-[10px] font-semibold text-sky-200">
            <Video className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="truncate">Jhon IA</span>
          </div>
          <button
            type="button"
            onClick={handleMinimize}
            title="Minimizar vídeo e liberar microfone"
            aria-label="Minimizar vídeo e liberar microfone"
            className="p-0.5 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <Minimize2 className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        {/* Compact Portrait Video Viewport */}
        <div className="relative w-full aspect-[9/14] bg-black overflow-hidden">
          <video
            ref={videoRef}
            poster={poster}
            playsInline
            muted={muted || isRobotSpeaking}
            preload="auto"
            onClick={() => void handleTogglePlay()}
            onPlay={() => {
              setPlaying(true);
              setEnded(false);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              markIntroVideoSeenOnDevice();
              setPlaying(false);
              setEnded(true);
              setMinimized(true);
            }}
            className="w-full h-full object-cover object-top cursor-pointer"
          >
            <source src={src} type="video/mp4" />
          </video>

          {/* Quick 1-tap unmute hint if browser started muted autoplay */}
          {muted && !ended && (
            <button
              type="button"
              onClick={() => void handleToggleMute()}
              aria-label="Ativar som do vídeo"
              className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sky-500/90 hover:bg-sky-400 text-[9px] font-semibold text-white shadow transition-colors"
            >
              <VolumeX className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Som</span>
            </button>
          )}

          {/* Compact Bottom Overlay Controls */}
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 px-1.5 py-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
            <button
              type="button"
              onClick={() => void handleTogglePlay()}
              aria-label={ended ? 'Repetir vídeo' : playing ? 'Pausar vídeo' : 'Reproduzir vídeo'}
              title={ended ? 'Repetir' : playing ? 'Pausar' : 'Reproduzir'}
              className="p-1 rounded-full bg-black/55 hover:bg-sky-500/40 text-white border border-white/15 transition-colors"
            >
              {ended ? (
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
              ) : playing ? (
                <Pause className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Play className="w-3 h-3" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleToggleMute()}
              aria-label={muted ? 'Ativar som' : 'Silenciar vídeo'}
              title={muted ? 'Ativar som' : 'Silenciar'}
              className={`p-1 rounded-full border transition-colors ${
                muted
                  ? 'bg-black/55 hover:bg-sky-500/40 text-amber-200 border-amber-400/40'
                  : 'bg-sky-500/35 hover:bg-sky-500/55 text-white border-sky-300/50'
              }`}
            >
              {muted ? (
                <VolumeX className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3 h-3" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
