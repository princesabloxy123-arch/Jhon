import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Film,
  FlipHorizontal,
  FlipVertical,
  ImagePlus,
  Loader2,
  Pause,
  Play,
  RotateCw,
  Scissors,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type { UploadedMedia } from '../types/hologram';

interface MediaStudioProps {
  media: UploadedMedia | null;
  onRequestUpload: () => void;
  onRobotAnalysisFeedback?: (feedbackText: string) => void;
}

interface FilterState {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  blur: number;
  vignette: number;
  rotateDeg: number;
  flipH: boolean;
  flipV: boolean;
  aspect: 'free' | '16:9' | '1:1' | '4:5' | '9:16';
  overlayText: string;
  overlayColor: string;
}

const DEFAULT_FILTERS: FilterState = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hue: 0,
  blur: 0,
  vignette: 0,
  rotateDeg: 0,
  flipH: false,
  flipV: false,
  aspect: 'free',
  overlayText: '',
  overlayColor: '#ffffff',
};

const LUT_PRESETS: Array<{
  id: string;
  label: string;
  values: Partial<FilterState>;
}> = [
  {
    id: 'original',
    label: 'Original',
    values: { brightness: 100, contrast: 100, saturation: 100, hue: 0, vignette: 0 },
  },
  {
    id: 'cinema',
    label: 'Cinema',
    values: { brightness: 96, contrast: 122, saturation: 92, hue: -6, vignette: 35 },
  },
  {
    id: 'neon',
    label: 'Neon Cósmico',
    values: { brightness: 105, contrast: 126, saturation: 148, hue: 14, vignette: 24 },
  },
  {
    id: 'pb',
    label: 'P&B Alto Contraste',
    values: { brightness: 104, contrast: 135, saturation: 0, hue: 0, vignette: 28 },
  },
  {
    id: 'quente',
    label: 'Solar Quente',
    values: { brightness: 108, contrast: 108, saturation: 125, hue: -12, vignette: 14 },
  },
  {
    id: 'nitido',
    label: 'Estúdio Nítido',
    values: { brightness: 106, contrast: 118, saturation: 112, hue: 0, vignette: 8 },
  },
];

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  rotateDeg: number,
  aspect: FilterState['aspect'],
): { w: number; h: number } {
  const rotated = rotateDeg % 180 !== 0;
  const baseW = rotated ? srcH : srcW;
  const baseH = rotated ? srcW : srcH;

  if (aspect === 'free') {
    return { w: baseW, h: baseH };
  }

  const ratioMap: Record<Exclude<FilterState['aspect'], 'free'>, number> = {
    '16:9': 16 / 9,
    '1:1': 1,
    '4:5': 4 / 5,
    '9:16': 9 / 16,
  };
  const targetRatio = ratioMap[aspect];
  const currentRatio = baseW / baseH;

  if (currentRatio > targetRatio) {
    return { w: Math.round(baseH * targetRatio), h: baseH };
  }
  return { w: baseW, h: Math.round(baseW / targetRatio) };
}

function drawFilteredFrame(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  f: FilterState,
) {
  ctx.save();
  ctx.clearRect(0, 0, outW, outH);

  ctx.filter = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturation}%) hue-rotate(${f.hue}deg) blur(${f.blur}px)`;

  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((f.rotateDeg * Math.PI) / 180);
  ctx.scale(f.flipH ? -1 : 1, f.flipV ? -1 : 1);

  const rotated = f.rotateDeg % 180 !== 0;
  const drawTargetW = rotated ? outH : outW;
  const drawTargetH = rotated ? outW : outH;
  const scale = Math.max(drawTargetW / srcW, drawTargetH / srcH);
  const renderW = srcW * scale;
  const renderH = srcH * scale;

  ctx.drawImage(source, -renderW / 2, -renderH / 2, renderW, renderH);
  ctx.restore();

  if (f.vignette > 0) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      outW / 2,
      outH / 2,
      Math.min(outW, outH) * 0.25,
      outW / 2,
      outH / 2,
      Math.max(outW, outH) * 0.72,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${(f.vignette / 100).toFixed(2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  if (f.overlayText.trim()) {
    ctx.save();
    const fontSize = Math.max(18, Math.round(Math.min(outW, outH) * 0.055));
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = f.overlayColor || '#ffffff';
    ctx.fillText(f.overlayText.trim(), outW / 2, outH - Math.max(16, fontSize * 0.65));
    ctx.restore();
  }
}

export function MediaStudio({
  media,
  onRequestUpload,
  onRobotAnalysisFeedback,
}: MediaStudioProps) {
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [aiPrompt, setAiPrompt] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisText, setAnalysisText] = useState<string | null>(null);

  // Video specific state
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoTime, setVideoTime] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);

  const photoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const filtersRef = useRef<FilterState>(filters);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  // Reset filters when switching media
  useEffect(() => {
    setFilters(DEFAULT_FILTERS);
    setAnalysisText(null);
    setTrimStart(0);
    setTrimEnd(0);
    setVideoDuration(0);
    setVideoTime(0);
    setIsPlaying(false);
    setPlaybackRate(1);
  }, [media?.id]);

  const renderPhoto = useCallback(() => {
    const canvas = photoCanvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img || !img.naturalWidth) return;

    const { w, h } = computeTargetDimensions(
      img.naturalWidth,
      img.naturalHeight,
      filters.rotateDeg,
      filters.aspect,
    );
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawFilteredFrame(
      ctx,
      img,
      img.naturalWidth,
      img.naturalHeight,
      canvas.width,
      canvas.height,
      filters,
    );
  }, [filters]);

  // Load image when media type is image
  useEffect(() => {
    if (!media || media.type !== 'image') {
      loadedImageRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      renderPhoto();
    };
    img.src = media.url;
  }, [media, renderPhoto]);

  useEffect(() => {
    if (media?.type === 'image') {
      renderPhoto();
    }
  }, [media?.type, renderPhoto]);

  // Video live canvas render loop
  useEffect(() => {
    if (!media || media.type !== 'video') return;
    let rafId = 0;

    const tick = () => {
      const vid = videoRef.current;
      const canvas = videoCanvasRef.current;
      if (vid && canvas && vid.videoWidth > 0 && vid.videoHeight > 0) {
        const f = filtersRef.current;
        const { w, h } = computeTargetDimensions(
          vid.videoWidth,
          vid.videoHeight,
          f.rotateDeg,
          f.aspect,
        );
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const outW = Math.max(1, Math.round(w * scale));
        const outH = Math.max(1, Math.round(h * scale));

        if (canvas.width !== outW || canvas.height !== outH) {
          canvas.width = outW;
          canvas.height = outH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          drawFilteredFrame(
            ctx,
            vid,
            vid.videoWidth,
            vid.videoHeight,
            outW,
            outH,
            f,
          );
        }

        if (trimEnd > trimStart && vid.currentTime >= trimEnd && !vid.paused) {
          vid.currentTime = trimStart;
        }
        setVideoTime(vid.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [media, trimEnd, trimStart]);

  const handleTogglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      if (vid.currentTime < trimStart || (trimEnd > 0 && vid.currentTime >= trimEnd)) {
        vid.currentTime = trimStart;
      }
      vid.playbackRate = playbackRate;
      void vid.play();
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  };

  const handleSpeedChange = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const handleDownloadCanvasImage = (format: 'image/png' | 'image/jpeg') => {
    const canvas =
      media?.type === 'video' ? videoCanvasRef.current : photoCanvasRef.current;
    if (!canvas) return;
    const ext = format === 'image/png' ? 'png' : 'jpg';
    const dataUrl = canvas.toDataURL(format, 0.94);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `jhon-edicao-${Date.now()}.${ext}`;
    link.click();
  };

  const handleExportTrimmedVideo = async () => {
    const vid = videoRef.current;
    const canvas = videoCanvasRef.current;
    if (!vid || !canvas || exportingVideo) return;

    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      setAnalysisText('Seu navegador não suporta exportação direta WebM.');
      return;
    }

    setExportingVideo(true);
    try {
      const start = Math.max(0, trimStart);
      const end = trimEnd > start ? trimEnd : vid.duration || 5;
      vid.pause();
      vid.currentTime = start;
      vid.playbackRate = playbackRate;

      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `jhon-video-editado-${Date.now()}.webm`;
          a.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          resolve();
        };
      });

      recorder.start(150);
      await vid.play();
      setIsPlaying(true);

      const watchInterval = window.setInterval(() => {
        if (vid.currentTime >= end || vid.ended) {
          window.clearInterval(watchInterval);
          vid.pause();
          setIsPlaying(false);
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }
      }, 100);

      await donePromise;
    } catch (err) {
      setAnalysisText(
        err instanceof Error ? err.message : 'Erro ao exportar vídeo.',
      );
    } finally {
      setExportingVideo(false);
    }
  };

  const handleAnalyzeWithJhon = async () => {
    const canvas =
      media?.type === 'video' ? videoCanvasRef.current : photoCanvasRef.current;
    if (!canvas || analyzing) return;

    setAnalyzing(true);
    try {
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const base64 = dataUrl.split(',')[1] ?? '';
      const res = await fetch('/api/robot/analyze-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: 'image/jpeg',
          instruction: aiPrompt.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        feedback?: string;
        suggestedFilters?: {
          brightness: number;
          contrast: number;
          saturation: number;
          hue: number;
          vignette: number;
          overlayText?: string;
        };
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao analisar mídia.');
      }

      if (data.suggestedFilters) {
        setFilters((prev) => ({
          ...prev,
          brightness: data.suggestedFilters!.brightness,
          contrast: data.suggestedFilters!.contrast,
          saturation: data.suggestedFilters!.saturation,
          hue: data.suggestedFilters!.hue,
          vignette: data.suggestedFilters!.vignette,
          overlayText: data.suggestedFilters!.overlayText || prev.overlayText,
        }));
      }

      const msg = data.feedback || 'Ajustes aplicados por Jhon.';
      setAnalysisText(msg);
      onRobotAnalysisFeedback?.(msg);
    } catch (err) {
      setAnalysisText(
        err instanceof Error ? err.message : 'Erro ao conectar com Jhon.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  if (!media) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10 gap-4">
        <div className="w-16 h-16 rounded-2xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-sky-300">
          <ImagePlus className="w-8 h-8" aria-hidden="true" />
        </div>
        <div className="space-y-1.5 max-w-sm">
          <h3 className="text-base font-semibold text-white">
            Estúdio Editor de Foto & Vídeo do Jhon
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Envie qualquer foto ou vídeo pelo botão de upload abaixo do Jhon ou clique aqui para aplicar filtros, recortar, inserir legendas, cortar trechos e exportar em alta qualidade.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequestUpload}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/45 text-sm font-medium text-white transition-colors"
        >
          <ImagePlus className="w-4 h-4" aria-hidden="true" />
          <span>Enviar Foto ou Vídeo</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {media.type === 'video' ? (
            <Film className="w-4 h-4 text-sky-400 shrink-0" />
          ) : (
            <Camera className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span className="text-xs font-medium text-slate-200 truncate max-w-[220px]">
            {media.name}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRequestUpload}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/12 text-xs text-slate-200"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Trocar mídia</span>
          </button>
          <button
            type="button"
            onClick={() => setFilters(DEFAULT_FILTERS)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/12 text-xs text-slate-300"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Resetar</span>
          </button>
        </div>
      </div>

      {/* Canvas Preview Stage */}
      <div className="rounded-xl border border-white/12 bg-[#03050c] p-3 flex flex-col items-center justify-center min-h-[240px] max-h-[380px] overflow-hidden">
        {media.type === 'image' ? (
          <canvas
            ref={photoCanvasRef}
            className="max-w-full max-h-[340px] object-contain rounded-lg"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              src={media.url}
              playsInline
              className="hidden"
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration || 0;
                setVideoDuration(dur);
                setTrimStart(0);
                setTrimEnd(dur);
              }}
              onEnded={() => setIsPlaying(false)}
            />
            <canvas
              ref={videoCanvasRef}
              className="max-w-full max-h-[320px] object-contain rounded-lg"
            />
          </>
        )}
      </div>

      {/* Video Timeline & Trim Controls */}
      {media.type === 'video' && (
        <div className="rounded-xl border border-white/10 bg-[#0b1120] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/40 text-xs font-medium text-white"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pausar</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Reproduzir</span>
                  </>
                )}
              </button>
              <span className="font-mono text-xs text-slate-400">
                {videoTime.toFixed(1)}s / {videoDuration.toFixed(1)}s
              </span>
            </div>

            <div className="flex items-center gap-1">
              {[0.5, 1, 1.5, 2].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleSpeedChange(r)}
                  className={`px-2 py-1 rounded text-xs font-mono border ${
                    playbackRate === r
                      ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                      : 'bg-white/4 border-white/10 text-slate-400'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="flex items-center gap-1 text-slate-400">
                <Scissors className="w-3 h-3" /> Início corte ({trimStart.toFixed(1)}s)
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, videoDuration - 0.2)}
                step={0.1}
                value={trimStart}
                onChange={(e) => {
                  const val = Math.min(Number(e.target.value), Math.max(0, trimEnd - 0.2));
                  setTrimStart(val);
                  if (videoRef.current) videoRef.current.currentTime = val;
                }}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="space-y-1">
              <span className="flex items-center gap-1 text-slate-400">
                <Scissors className="w-3 h-3" /> Fim corte ({trimEnd.toFixed(1)}s)
              </span>
              <input
                type="range"
                min={Math.min(videoDuration, trimStart + 0.2)}
                max={Math.max(0.2, videoDuration)}
                step={0.1}
                value={trimEnd}
                onChange={(e) => setTrimEnd(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </label>
          </div>
        </div>
      )}

      {/* AI Vision Assistant (Jhon) */}
      <div className="rounded-xl border border-sky-400/25 bg-sky-500/8 p-3.5 space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Diga a Jhon como editar (ex: estilo cinema, mais luz, título...)"
            className="flex-1 h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
          />
          <button
            type="button"
            disabled={analyzing}
            onClick={handleAnalyzeWithJhon}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-50 border border-sky-400/45 text-xs font-medium text-white shrink-0"
          >
            {analyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{analyzing ? 'Analisando...' : 'Editar com Jhon'}</span>
          </button>
        </div>
        {analysisText && (
          <p className="text-xs text-sky-100 leading-relaxed">{analysisText}</p>
        )}
      </div>

      {/* LUT Presets & Geometry */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b1120] p-3.5">
        <div className="flex flex-wrap gap-1.5">
          {LUT_PRESETS.map((lut) => (
            <button
              key={lut.id}
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, ...lut.values }))}
              className="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-sky-500/20 border border-white/10 hover:border-sky-400/40 text-xs text-slate-200 transition-colors"
            >
              {lut.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({ ...f, rotateDeg: (f.rotateDeg + 90) % 360 }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-slate-200"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Girar</span>
            </button>
            <button
              type="button"
              onClick={() => setFilters((f) => ({ ...f, flipH: !f.flipH }))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-slate-200"
            >
              <FlipHorizontal className="w-3.5 h-3.5" />
              <span>Espelhar H</span>
            </button>
            <button
              type="button"
              onClick={() => setFilters((f) => ({ ...f, flipV: !f.flipV }))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-xs text-slate-200"
            >
              <FlipVertical className="w-3.5 h-3.5" />
              <span>Espelhar V</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(['free', '16:9', '1:1', '4:5', '9:16'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setFilters((f) => ({ ...f, aspect: ratio }))}
                className={`px-2 py-1 rounded text-xs border ${
                  filters.aspect === ratio
                    ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                    : 'bg-white/4 border-white/10 text-slate-400'
                }`}
              >
                {ratio === 'free' ? 'Livre' : ratio}
              </button>
            ))}
          </div>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1">
          <label className="space-y-1">
            <span className="text-slate-400">Brilho ({filters.brightness}%)</span>
            <input
              type="range"
              min={60}
              max={160}
              value={filters.brightness}
              onChange={(e) =>
                setFilters((f) => ({ ...f, brightness: Number(e.target.value) }))
              }
              className="w-full accent-sky-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Contraste ({filters.contrast}%)</span>
            <input
              type="range"
              min={60}
              max={160}
              value={filters.contrast}
              onChange={(e) =>
                setFilters((f) => ({ ...f, contrast: Number(e.target.value) }))
              }
              className="w-full accent-sky-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Saturação ({filters.saturation}%)</span>
            <input
              type="range"
              min={0}
              max={200}
              value={filters.saturation}
              onChange={(e) =>
                setFilters((f) => ({ ...f, saturation: Number(e.target.value) }))
              }
              className="w-full accent-sky-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Matiz ({filters.hue}°)</span>
            <input
              type="range"
              min={-180}
              max={180}
              value={filters.hue}
              onChange={(e) =>
                setFilters((f) => ({ ...f, hue: Number(e.target.value) }))
              }
              className="w-full accent-sky-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Desfoque ({filters.blur}px)</span>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={filters.blur}
              onChange={(e) =>
                setFilters((f) => ({ ...f, blur: Number(e.target.value) }))
              }
              className="w-full accent-sky-400"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Vinheta ({filters.vignette}%)</span>
            <input
              type="range"
              min={0}
              max={80}
              value={filters.vignette}
              onChange={(e) =>
                setFilters((f) => ({ ...f, vignette: Number(e.target.value) }))
              }
              className="w-full accent-sky-400"
            />
          </label>
        </div>

        {/* Text / Watermark Overlay */}
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={filters.overlayText}
            onChange={(e) =>
              setFilters((f) => ({ ...f, overlayText: e.target.value }))
            }
            placeholder="Legenda ou marca d'água na foto/vídeo..."
            className="flex-1 h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white placeholder:text-slate-500"
          />
          <input
            type="color"
            value={filters.overlayColor}
            onChange={(e) =>
              setFilters((f) => ({ ...f, overlayColor: e.target.value }))
            }
            aria-label="Cor do texto"
            className="w-9 h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
          />
        </div>
      </div>

      {/* Export Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleDownloadCanvasImage('image/png')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-100"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{media.type === 'video' ? 'Capturar Frame PNG' : 'Exportar PNG'}</span>
        </button>

        {media.type === 'image' && (
          <button
            type="button"
            onClick={() => handleDownloadCanvasImage('image/jpeg')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-medium text-slate-200"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar JPG</span>
          </button>
        )}

        {media.type === 'video' && (
          <button
            type="button"
            disabled={exportingVideo}
            onClick={handleExportTrimmedVideo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-50 border border-sky-400/45 text-xs font-medium text-white"
          >
            {exportingVideo ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Film className="w-3.5 h-3.5" />
            )}
            <span>{exportingVideo ? 'Renderizando WebM...' : 'Exportar Vídeo Editado (WebM)'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
