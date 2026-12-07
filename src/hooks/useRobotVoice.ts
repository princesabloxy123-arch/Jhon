import { useCallback, useEffect, useRef, useState } from 'react';
import type { RobotActivityState } from '../types/hologram';

export interface SpeechCaptureMeta {
  seqId: number;
  speechDurationMs: number;
  transcriptHint?: string;
}

interface SpeechRecognitionAltLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAltLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike | undefined;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

interface UseRobotVoiceOptions {
  activityState: RobotActivityState;
  isTurnBusy?: boolean;
  apiInCooldown?: boolean;
  onSpeechCaptured: (
    audioBase64: string,
    mimeType: string,
    meta: SpeechCaptureMeta,
  ) => Promise<void>;
}

const MIN_SPEECH_START_RMS = 0.011;
const MIN_SPEECH_CONTINUE_RMS = 0.005;
const BOOST_SPEECH_START_RMS = 0.0085;
const BOOST_SPEECH_CONTINUE_RMS = 0.0036;
const SILENCE_HANGOVER_MS = 360;
const MIN_UTTERANCE_MS = 240;
const MAX_UTTERANCE_MS = 45000;
const IDLE_MIC_RELEASE_MS = 25000;
const VIBRATION_WAKE_DELTA = 1.8;

function pickPortugueseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find(
      (v) =>
        v.lang.toLowerCase() === 'pt-br' &&
        /google|luciana|daniel|felipe|maria|fernanda|natural/i.test(v.name),
    ) ||
    voices.find((v) => v.lang.toLowerCase() === 'pt-br') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('pt')) ||
    null
  );
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

export function useRobotVoice({
  activityState,
  isTurnBusy = false,
  apiInCooldown = false,
  onSpeechCaptured,
}: UseRobotVoiceOptions) {
  const [micEnabled, setMicEnabled] = useState(true);
  const [highSensitivity, setHighSensitivity] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [micReady, setMicReady] = useState(false);
  const [micStandby, setMicStandby] = useState(false);
  const [micPaused, setMicPaused] = useState(false);
  const [autoStandbyEnabled, setAutoStandbyEnabled] = useState(true);
  const [micPermissionGranted, setMicPermissionGranted] = useState<
    boolean | null
  >(null);
  const [isHearingSpeech, setIsHearingSpeech] = useState(false);

  const audioLevelRef = useRef<number>(0);
  const micEnabledRef = useRef<boolean>(true);
  const micStandbyRef = useRef<boolean>(false);
  const micPausedRef = useRef<boolean>(false);
  const isTurnBusyRef = useRef<boolean>(isTurnBusy);
  const turnProcessingRef = useRef<boolean>(false);
  const reactivateTimerRef = useRef<number | null>(null);
  const autoStandbyEnabledRef = useRef<boolean>(true);
  const highSensitivityRef = useRef<boolean>(true);
  const speakerEnabledRef = useRef<boolean>(true);
  const activityStateRef = useRef<RobotActivityState>(activityState);
  const onSpeechCapturedRef = useRef(onSpeechCaptured);
  const utteranceSeqRef = useRef<number>(0);

  const streamRef = useRef<MediaStream | null>(null);
  const boostedStreamRef = useRef<MediaStream | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const currentHtmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const synthAnimRef = useRef<number>(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const vadRafRef = useRef<number>(0);
  const startingMicRef = useRef<boolean>(false);
  const suppressCaptureRef = useRef<boolean>(false);
  const preferRawStreamRef = useRef<boolean>(false);
  const apiInCooldownRef = useRef<boolean>(apiInCooldown);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const speechRecActiveRef = useRef<boolean>(false);
  const speechRecFinalRef = useRef<string>('');
  const speechRecInterimRef = useRef<string>('');
  const lastMicActivityRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : 0,
  );

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    micStandbyRef.current = micStandby;
  }, [micStandby]);

  useEffect(() => {
    autoStandbyEnabledRef.current = autoStandbyEnabled;
    if (!autoStandbyEnabled && typeof performance !== 'undefined') {
      lastMicActivityRef.current = performance.now();
    }
  }, [autoStandbyEnabled]);

  useEffect(() => {
    highSensitivityRef.current = highSensitivity;
    if (gainNodeRef.current && inputCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        highSensitivity ? 3.2 : 1.0,
        inputCtxRef.current.currentTime,
        0.05,
      );
    }
  }, [highSensitivity]);

  useEffect(() => {
    speakerEnabledRef.current = speakerEnabled;
  }, [speakerEnabled]);

  useEffect(() => {
    activityStateRef.current = activityState;
    if (typeof performance !== 'undefined') {
      lastMicActivityRef.current = performance.now();
    }
  }, [activityState]);

  useEffect(() => {
    onSpeechCapturedRef.current = onSpeechCaptured;
  }, [onSpeechCaptured]);

  const unlockOutputAudio = useCallback(() => {
    const AudioCtx = getAudioContextCtor();
    if (AudioCtx) {
      if (!outputCtxRef.current || outputCtxRef.current.state === 'closed') {
        outputCtxRef.current = new AudioCtx();
      }
      if (outputCtxRef.current.state === 'suspended') {
        void outputCtxRef.current.resume().catch(() => {});
      }
    }
    if (inputCtxRef.current?.state === 'suspended') {
      void inputCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const stopOutputAudio = useCallback(() => {
    if (currentSourceRef.current) {
      try {
        currentSourceRef.current.stop();
        currentSourceRef.current.disconnect();
      } catch {
        // Ignore already stopped
      }
      currentSourceRef.current = null;
    }
    if (currentHtmlAudioRef.current) {
      try {
        currentHtmlAudioRef.current.pause();
        currentHtmlAudioRef.current.src = '';
      } catch {
        // Ignore
      }
      currentHtmlAudioRef.current = null;
    }
    if (synthAnimRef.current) {
      cancelAnimationFrame(synthAnimRef.current);
      synthAnimRef.current = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    currentUtteranceRef.current = null;
    audioLevelRef.current = 0;
  }, []);

  const setInputTracksEnabled = useCallback((enabled: boolean) => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.enabled = enabled;
      }
    }
  }, []);

  const stopSilentSpeechRecognition = useCallback(() => {
    speechRecActiveRef.current = false;
    const rec = speechRecRef.current;
    speechRecRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore already stopped
      }
    }
  }, []);

  const startSilentSpeechRecognition = useCallback(() => {
    if (speechRecActiveRef.current || speechRecRef.current) return;
    if (
      !micEnabledRef.current ||
      micStandbyRef.current ||
      micPausedRef.current ||
      isTurnBusyRef.current ||
      turnProcessingRef.current ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      return;
    }
    if (isMobileBrowser() && !apiInCooldownRef.current) {
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.lang = 'pt-BR';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const text = res?.[0]?.transcript || '';
          if (!res || !text) continue;
          if (res.isFinal) {
            speechRecFinalRef.current = `${speechRecFinalRef.current} ${text}`.trim();
          } else {
            interim += `${text} `;
          }
        }
        speechRecInterimRef.current = interim.trim();
      };

      let recBlocked = false;
      rec.onerror = (ev?: { error?: string }) => {
        speechRecActiveRef.current = false;
        speechRecRef.current = null;
        if (
          ev?.error === 'not-allowed' ||
          ev?.error === 'service-not-allowed'
        ) {
          recBlocked = true;
        }
      };

      rec.onend = () => {
        speechRecActiveRef.current = false;
        speechRecRef.current = null;
        if (
          !recBlocked &&
          micEnabledRef.current &&
          !micStandbyRef.current &&
          !micPausedRef.current &&
          !isTurnBusyRef.current &&
          !turnProcessingRef.current &&
          (!isMobileBrowser() || apiInCooldownRef.current) &&
          typeof document !== 'undefined' &&
          !document.hidden
        ) {
          window.setTimeout(() => {
            startSilentSpeechRecognition();
          }, 75);
        }
      };

      speechRecRef.current = rec;
      speechRecActiveRef.current = true;
      rec.start();
    } catch {
      speechRecActiveRef.current = false;
      speechRecRef.current = null;
    }
  }, []);

  const consumeSilentTranscriptHint = useCallback((): string | undefined => {
    const combined = `${speechRecFinalRef.current} ${speechRecInterimRef.current}`
      .replace(/\s+/g, ' ')
      .trim();
    speechRecFinalRef.current = '';
    speechRecInterimRef.current = '';
    return combined || undefined;
  }, []);

  const syncTurnMicGate = useCallback(() => {
    if (reactivateTimerRef.current) {
      window.clearTimeout(reactivateTimerRef.current);
      reactivateTimerRef.current = null;
    }

    const locked = isTurnBusyRef.current || turnProcessingRef.current;
    if (locked) {
      micPausedRef.current = true;
      setMicPaused(true);
      setInputTracksEnabled(false);
      stopSilentSpeechRecognition();
      if (activityStateRef.current !== 'speaking') {
        audioLevelRef.current = 0;
      }
      return;
    }

    if (!micEnabledRef.current || micStandbyRef.current) {
      micPausedRef.current = false;
      setMicPaused(false);
      stopSilentSpeechRecognition();
      return;
    }

    // Minimal echo-guard delay (85ms) after Jhon stops speaking for near-instant turn-taking
    reactivateTimerRef.current = window.setTimeout(() => {
      reactivateTimerRef.current = null;
      if (
        isTurnBusyRef.current ||
        turnProcessingRef.current ||
        !micEnabledRef.current ||
        micStandbyRef.current ||
        (typeof document !== 'undefined' && document.hidden)
      ) {
        return;
      }
      setInputTracksEnabled(true);
      if (inputCtxRef.current?.state === 'suspended') {
        void inputCtxRef.current.resume().catch(() => {});
      }
      lastMicActivityRef.current = performance.now();
      micPausedRef.current = false;
      setMicPaused(false);
      speechRecFinalRef.current = '';
      speechRecInterimRef.current = '';
      startSilentSpeechRecognition();
    }, 85);
  }, [
    setInputTracksEnabled,
    startSilentSpeechRecognition,
    stopSilentSpeechRecognition,
  ]);

  useEffect(() => {
    apiInCooldownRef.current = apiInCooldown;
    if (apiInCooldown) {
      startSilentSpeechRecognition();
    } else if (isMobileBrowser()) {
      stopSilentSpeechRecognition();
    }
  }, [apiInCooldown, startSilentSpeechRecognition, stopSilentSpeechRecognition]);

  useEffect(() => {
    isTurnBusyRef.current = isTurnBusy;
    if (typeof performance !== 'undefined') {
      lastMicActivityRef.current = performance.now();
    }
    syncTurnMicGate();
  }, [isTurnBusy, syncTurnMicGate]);

  useEffect(() => {
    return () => {
      if (reactivateTimerRef.current) {
        window.clearTimeout(reactivateTimerRef.current);
      }
    };
  }, []);

  const stopMicPipeline = useCallback(
    (mode: 'manual' | 'standby' = 'manual') => {
      if (reactivateTimerRef.current) {
        window.clearTimeout(reactivateTimerRef.current);
        reactivateTimerRef.current = null;
      }
      if (vadRafRef.current) {
        cancelAnimationFrame(vadRafRef.current);
        vadRafRef.current = 0;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        suppressCaptureRef.current = true;
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      recorderRef.current = null;
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (boostedStreamRef.current) {
        for (const track of boostedStreamRef.current.getTracks()) {
          track.stop();
        }
        boostedStreamRef.current = null;
      }
      gainNodeRef.current = null;
      if (inputCtxRef.current) {
        void inputCtxRef.current.close().catch(() => {});
        inputCtxRef.current = null;
      }
      stopSilentSpeechRecognition();
      setMicReady(false);
      setIsHearingSpeech(false);
      micPausedRef.current = false;
      setMicPaused(false);
      const shouldStandby = mode === 'standby' && micEnabledRef.current;
      micStandbyRef.current = shouldStandby;
      setMicStandby(shouldStandby);
      if (activityStateRef.current !== 'speaking') {
        audioLevelRef.current = 0;
      }
    },
    [stopSilentSpeechRecognition],
  );

  const startMicPipeline = useCallback(async () => {
    if (!micEnabledRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (streamRef.current || startingMicRef.current) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMicPermissionGranted(false);
      return;
    }

    startingMicRef.current = true;
    suppressCaptureRef.current = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (
        !micEnabledRef.current ||
        (typeof document !== 'undefined' && document.hidden)
      ) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      streamRef.current = stream;
      const shouldLockNow = isTurnBusyRef.current || turnProcessingRef.current;
      for (const track of stream.getTracks()) {
        track.enabled = !shouldLockNow;
      }
      lastMicActivityRef.current = performance.now();
      micStandbyRef.current = false;
      setMicStandby(false);
      micPausedRef.current = shouldLockNow;
      setMicPaused(shouldLockNow);
      setMicPermissionGranted(true);
      setMicReady(true);
      if (!shouldLockNow) {
        speechRecFinalRef.current = '';
        speechRecInterimRef.current = '';
        startSilentSpeechRecognition();
      }

      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) return;

      const inputCtx = new AudioCtx();
      inputCtxRef.current = inputCtx;

      if (inputCtx.state === 'suspended') {
        await inputCtx.resume().catch(() => {});
      }

      const source = inputCtx.createMediaStreamSource(stream);
      const gainNode = inputCtx.createGain();
      gainNode.gain.value = highSensitivityRef.current ? 3.2 : 1.0;
      gainNodeRef.current = gainNode;

      const compressor = inputCtx.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.2;

      const analyser = inputCtx.createAnalyser();
      analyser.fftSize = 1024;

      const mediaDest = inputCtx.createMediaStreamDestination();
      source.connect(gainNode);
      gainNode.connect(compressor);
      compressor.connect(analyser);
      compressor.connect(mediaDest);
      boostedStreamRef.current = mediaDest.stream;

      const timeData = new Float32Array(analyser.fftSize);
      const preferredMime = getSupportedAudioMimeType();

      let isRecording = false;
      let recordStartedAt = 0;
      let lastSpeechAt = 0;
      let currentMimeType = preferredMime || 'audio/webm';
      let noiseFloor = 0.004;
      let speechFrames = 0;
      let chunks: BlobPart[] = [];

      const beginUtterance = () => {
        const recordStream =
          (!preferRawStreamRef.current && highSensitivityRef.current
            ? boostedStreamRef.current
            : null) ?? streamRef.current;
        if (isRecording || !recordStream) return;
        const usedBoosted =
          Boolean(boostedStreamRef.current) &&
          recordStream === boostedStreamRef.current;
        try {
          let recorder: MediaRecorder;
          try {
            recorder = preferredMime
              ? new MediaRecorder(recordStream, {
                  mimeType: preferredMime,
                  audioBitsPerSecond: 24000,
                })
              : new MediaRecorder(recordStream, { audioBitsPerSecond: 24000 });
          } catch {
            recorder = preferredMime
              ? new MediaRecorder(recordStream, { mimeType: preferredMime })
              : new MediaRecorder(recordStream);
          }
          const actualMime = recorder.mimeType || preferredMime || 'audio/webm';
          currentMimeType = actualMime;
          const seqId = ++utteranceSeqRef.current;
          chunks = [];

          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              chunks.push(e.data);
            }
          };
          recorder.onstop = async () => {
            const duration = performance.now() - recordStartedAt;
            const speechDurationMs = Math.max(
              300,
              Math.round(lastSpeechAt - recordStartedAt),
            );
            const recordedChunks = chunks;
            chunks = [];
            isRecording = false;
            recorderRef.current = null;
            setIsHearingSpeech(false);

            const shouldSuppress = suppressCaptureRef.current;
            suppressCaptureRef.current = false;

            if (
              shouldSuppress ||
              !micEnabledRef.current ||
              duration < MIN_UTTERANCE_MS ||
              recordedChunks.length === 0
            ) {
              if (usedBoosted && recordedChunks.length === 0 && !shouldSuppress) {
                preferRawStreamRef.current = true;
              }
              turnProcessingRef.current = false;
              syncTurnMicGate();
              return;
            }

            const blob = new Blob(recordedChunks, { type: actualMime });
            if (blob.size < 800) {
              if (usedBoosted) {
                preferRawStreamRef.current = true;
              }
              turnProcessingRef.current = false;
              syncTurnMicGate();
              return;
            }

            const transcriptHint = consumeSilentTranscriptHint();
            stopSilentSpeechRecognition();

            // Pause hardware microphone cleanly AFTER question is finalized
            turnProcessingRef.current = true;
            micPausedRef.current = true;
            setMicPaused(true);
            setInputTracksEnabled(false);

            try {
              const b64 = await blobToBase64(blob);
              await onSpeechCapturedRef.current(b64, actualMime, {
                seqId,
                speechDurationMs,
                transcriptHint,
              });
            } catch (err) {
              console.error('Speech capture error:', err);
            } finally {
              turnProcessingRef.current = false;
              syncTurnMicGate();
            }
          };

          recorder.start(60);
          recorderRef.current = recorder;
          isRecording = true;
          recordStartedAt = performance.now();
          lastSpeechAt = recordStartedAt;
          setIsHearingSpeech(true);
          startSilentSpeechRecognition();
        } catch (err) {
          console.error('MediaRecorder start error:', err);
        }
      };

      const monitor = () => {
        if (!micEnabledRef.current || !streamRef.current) return;

        // If input AudioContext is still suspended, skip VAD without failing
        if (inputCtx.state === 'suspended') {
          vadRafRef.current = requestAnimationFrame(monitor);
          return;
        }

        const busy =
          isTurnBusyRef.current ||
          turnProcessingRef.current ||
          micPausedRef.current ||
          activityStateRef.current === 'speaking' ||
          activityStateRef.current === 'thinking';

        if (!busy) {
          analyser.getFloatTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            sumSq += timeData[i] * timeData[i];
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const normalized = Math.min(rms * 8.0, 1.0);
          const now = performance.now();

          if (activityStateRef.current === 'listening') {
            audioLevelRef.current = normalized;
          }

          if (!isRecording) {
            // Adapt background noise floor slowly
            noiseFloor = noiseFloor * 0.96 + Math.min(rms, 0.02) * 0.04;
            const boosted = highSensitivityRef.current;
            const startThreshold = Math.max(
              boosted ? BOOST_SPEECH_START_RMS : MIN_SPEECH_START_RMS,
              noiseFloor * (boosted ? 1.85 : 2.8),
            );
            if (rms > startThreshold) {
              speechFrames++;
              if (speechFrames >= 2) {
                speechFrames = 0;
                lastMicActivityRef.current = now;
                beginUtterance();
              }
            } else {
              speechFrames = 0;
              if (
                autoStandbyEnabledRef.current &&
                now - lastMicActivityRef.current > IDLE_MIC_RELEASE_MS
              ) {
                stopMicPipeline('standby');
                return;
              }
            }
          } else {
            lastMicActivityRef.current = now;
            const boosted = highSensitivityRef.current;
            const continueThreshold = Math.max(
              boosted ? BOOST_SPEECH_CONTINUE_RMS : MIN_SPEECH_CONTINUE_RMS,
              noiseFloor * (boosted ? 1.3 : 1.7),
            );
            if (rms > continueThreshold) {
              lastSpeechAt = now;
            }

            if (
              now - lastSpeechAt > SILENCE_HANGOVER_MS ||
              now - recordStartedAt > MAX_UTTERANCE_MS
            ) {
              if (
                recorderRef.current &&
                recorderRef.current.state === 'recording'
              ) {
                // Lock mic gate only once question speech has completely finished
                turnProcessingRef.current = true;
                micPausedRef.current = true;
                setMicPaused(true);
                recorderRef.current.stop();
              }
            }
          }
        } else {
          lastMicActivityRef.current = performance.now();
          if (
            isRecording &&
            recorderRef.current &&
            recorderRef.current.state === 'recording'
          ) {
            suppressCaptureRef.current = true;
            recorderRef.current.stop();
          }
        }

        vadRafRef.current = requestAnimationFrame(monitor);
      };

      vadRafRef.current = requestAnimationFrame(monitor);
    } catch {
      setMicPermissionGranted(false);
      setMicReady(false);
    } finally {
      startingMicRef.current = false;
    }
  }, [
    consumeSilentTranscriptHint,
    setInputTracksEnabled,
    startSilentSpeechRecognition,
    stopMicPipeline,
    stopSilentSpeechRecognition,
    syncTurnMicGate,
  ]);

  useEffect(() => {
    if (micEnabled) {
      if (typeof document === 'undefined' || !document.hidden) {
        void startMicPipeline();
      }
    } else {
      stopMicPipeline('manual');
    }
    return () => {
      stopMicPipeline('manual');
    };
  }, [micEnabled, startMicPipeline, stopMicPipeline]);

  // Auto-release hardware microphone on tab hide / close / background (avoids conflicts with external apps)
  // Auto-reactivate when returning to tab or when physical vibration / motion / touch occurs
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopOutputAudio();
        if (outputCtxRef.current?.state === 'running') {
          void outputCtxRef.current.suspend().catch(() => {});
        }
        if (micEnabledRef.current) {
          stopMicPipeline('standby');
        }
      } else if (micEnabledRef.current && !streamRef.current) {
        void startMicPipeline();
      }
    };

    const handlePageExit = () => {
      stopOutputAudio();
      if (micEnabledRef.current) {
        stopMicPipeline('standby');
      }
    };

    const handleFocus = () => {
      if (
        !document.hidden &&
        micEnabledRef.current &&
        !streamRef.current
      ) {
        void startMicPipeline();
      }
    };

    let lastAccel: { x: number; y: number; z: number } | null = null;
    let lastMotionCheckAt = 0;

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      if (
        document.hidden ||
        !micEnabledRef.current ||
        !micStandbyRef.current ||
        streamRef.current
      ) {
        return;
      }

      const now = performance.now();
      if (now - lastMotionCheckAt < 180) return;
      lastMotionCheckAt = now;

      const accel = event.acceleration ?? event.accelerationIncludingGravity;
      if (!accel) return;
      const x = accel.x ?? 0;
      const y = accel.y ?? 0;
      const z = accel.z ?? 0;

      if (!lastAccel) {
        lastAccel = { x, y, z };
        return;
      }

      const delta =
        Math.abs(x - lastAccel.x) +
        Math.abs(y - lastAccel.y) +
        Math.abs(z - lastAccel.z);
      lastAccel = { x, y, z };

      if (delta > VIBRATION_WAKE_DELTA) {
        void startMicPipeline();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('devicemotion', handleDeviceMotion, {
      passive: true,
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('devicemotion', handleDeviceMotion);
    };
  }, [startMicPipeline, stopMicPipeline, stopOutputAudio]);

  // Unlock AudioContexts and wake microphone on any gesture on the active tab
  useEffect(() => {
    const unlockAll = () => {
      unlockOutputAudio();
      if (
        !document.hidden &&
        micEnabledRef.current &&
        !streamRef.current &&
        !isTurnBusyRef.current
      ) {
        void startMicPipeline();
      } else if (streamRef.current) {
        lastMicActivityRef.current = performance.now();
      }
    };
    window.addEventListener('pointerdown', unlockAll, { passive: true });
    window.addEventListener('touchstart', unlockAll, { passive: true });
    window.addEventListener('click', unlockAll, { passive: true });
    window.addEventListener('keydown', unlockAll, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAll);
      window.removeEventListener('touchstart', unlockAll);
      window.removeEventListener('click', unlockAll);
      window.removeEventListener('keydown', unlockAll);
    };
  }, [startMicPipeline, unlockOutputAudio]);

  const playRobotAudio = useCallback(
    async (audioBase64: string | null, fallbackText: string): Promise<void> => {
      stopOutputAudio();
      if (!speakerEnabledRef.current) return;

      if (audioBase64) {
        try {
          const AudioCtx = getAudioContextCtor();
          if (AudioCtx) {
            if (
              !outputCtxRef.current ||
              outputCtxRef.current.state === 'closed'
            ) {
              outputCtxRef.current = new AudioCtx();
            }
            const ctx = outputCtxRef.current;
            if (ctx.state === 'suspended') {
              await ctx.resume();
            }

            if (ctx.state === 'running') {
              const binary = atob(audioBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
              }

              const audioBuffer = await ctx.decodeAudioData(
                bytes.buffer.slice(0),
              );
              if (!speakerEnabledRef.current) return;

              const source = ctx.createBufferSource();
              source.buffer = audioBuffer;

              // Boost speaker output volume (2.8x) with crisp DynamicsCompressor limiter
              const outputGain = ctx.createGain();
              outputGain.gain.value = 2.8;

              const outputLimiter = ctx.createDynamicsCompressor();
              outputLimiter.threshold.value = -10;
              outputLimiter.knee.value = 10;
              outputLimiter.ratio.value = 10;
              outputLimiter.attack.value = 0.002;
              outputLimiter.release.value = 0.14;

              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(outputGain);
              outputGain.connect(outputLimiter);
              outputLimiter.connect(analyser);
              analyser.connect(ctx.destination);
              currentSourceRef.current = source;

              const dataArr = new Uint8Array(analyser.frequencyBinCount);
              let active = true;

              const pumpLevel = () => {
                if (!active || !speakerEnabledRef.current) {
                  audioLevelRef.current = 0;
                  return;
                }
                analyser.getByteTimeDomainData(dataArr);
                let sum = 0;
                for (let i = 0; i < dataArr.length; i++) {
                  const v = (dataArr[i] - 128) / 128;
                  sum += v * v;
                }
                const rms = Math.sqrt(sum / dataArr.length);
                audioLevelRef.current = Math.min(rms * 3.8, 1.0);
                synthAnimRef.current = requestAnimationFrame(pumpLevel);
              };

              await new Promise<void>((resolve) => {
                source.onended = () => {
                  active = false;
                  audioLevelRef.current = 0;
                  currentSourceRef.current = null;
                  resolve();
                };
                source.start(0);
                pumpLevel();
              });
              return;
            }
          }
        } catch (err) {
          console.warn('WebAudio WAV playback fallback to HTMLAudio:', err);
        }

        // Secondary fallback via HTML5 <audio> element (amplified when AudioContext is available)
        try {
          await new Promise<void>((resolve, reject) => {
            const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
            audio.volume = 1.0;
            currentHtmlAudioRef.current = audio;

            try {
              const AudioCtx = getAudioContextCtor();
              if (AudioCtx) {
                if (
                  !outputCtxRef.current ||
                  outputCtxRef.current.state === 'closed'
                ) {
                  outputCtxRef.current = new AudioCtx();
                }
                const ctx = outputCtxRef.current;
                if (ctx.state === 'suspended') {
                  void ctx.resume().catch(() => {});
                }
                const mediaSource = ctx.createMediaElementSource(audio);
                const gainNode = ctx.createGain();
                gainNode.gain.value = 2.6;
                const limiter = ctx.createDynamicsCompressor();
                limiter.threshold.value = -10;
                limiter.knee.value = 10;
                limiter.ratio.value = 10;
                limiter.attack.value = 0.002;
                limiter.release.value = 0.14;
                mediaSource.connect(gainNode);
                gainNode.connect(limiter);
                limiter.connect(ctx.destination);
              }
            } catch {
              // Fallback to native HTMLAudio volume = 1.0
            }

            let active = true;
            const start = performance.now();
            const animateMouth = () => {
              if (!active || !speakerEnabledRef.current) {
                audioLevelRef.current = 0;
                return;
              }
              const t = (performance.now() - start) * 0.013;
              audioLevelRef.current =
                0.35 + 0.45 * Math.abs(Math.sin(t) * Math.cos(t * 0.71));
              synthAnimRef.current = requestAnimationFrame(animateMouth);
            };

            audio.onplay = () => animateMouth();
            audio.onended = () => {
              active = false;
              audioLevelRef.current = 0;
              currentHtmlAudioRef.current = null;
              resolve();
            };
            audio.onerror = () => {
              active = false;
              audioLevelRef.current = 0;
              currentHtmlAudioRef.current = null;
              reject(new Error('HTMLAudio playback failed'));
            };
            audio.play().catch(reject);
          });
          return;
        } catch (err) {
          console.warn('HTMLAudio fallback to browser speech:', err);
        }
      }

      // Tertiary fallback via Web Speech API synthesis (strict pt-BR voice + max volume)
      if (
        speakerEnabledRef.current &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        fallbackText.trim()
      ) {
        await new Promise<void>((resolve) => {
          const utter = new SpeechSynthesisUtterance(fallbackText);
          const ptVoice = pickPortugueseVoice();
          if (ptVoice) {
            utter.voice = ptVoice;
            utter.lang = ptVoice.lang || 'pt-BR';
          } else {
            utter.lang = 'pt-BR';
          }
          utter.volume = 1.0;
          utter.rate = 1.15;
          utter.pitch = 1.0;
          currentUtteranceRef.current = utter;

          let active = true;
          const start = performance.now();
          const animateMouth = () => {
            if (!active || !speakerEnabledRef.current) {
              audioLevelRef.current = 0;
              return;
            }
            const t = (performance.now() - start) * 0.012;
            audioLevelRef.current =
              0.35 + 0.45 * Math.abs(Math.sin(t) * Math.cos(t * 0.73));
            synthAnimRef.current = requestAnimationFrame(animateMouth);
          };

          utter.onstart = () => animateMouth();
          utter.onend = () => {
            active = false;
            audioLevelRef.current = 0;
            resolve();
          };
          utter.onerror = () => {
            active = false;
            audioLevelRef.current = 0;
            resolve();
          };
          window.speechSynthesis.speak(utter);
        });
      }
    },
    [stopOutputAudio],
  );

  const wakeMic = useCallback(() => {
    unlockOutputAudio();
    micStandbyRef.current = false;
    setMicStandby(false);
    lastMicActivityRef.current = performance.now();
    if (!micEnabledRef.current) {
      setMicEnabled(true);
      return;
    }
    if (!streamRef.current) {
      void startMicPipeline();
    }
  }, [startMicPipeline, unlockOutputAudio]);

  const toggleMic = useCallback(() => {
    unlockOutputAudio();

    if (!micEnabledRef.current) {
      micStandbyRef.current = false;
      setMicStandby(false);
      setMicEnabled(true);
      return;
    }

    // If mic is in standby or stream hasn't started yet, wake it up immediately
    if (micStandbyRef.current || !streamRef.current) {
      micStandbyRef.current = false;
      setMicStandby(false);
      lastMicActivityRef.current = performance.now();
      void startMicPipeline();
      return;
    }

    // If currently recording an utterance, stop cleanly to send it right away
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      suppressCaptureRef.current = false;
      turnProcessingRef.current = true;
      micPausedRef.current = true;
      setMicPaused(true);
      recorderRef.current.stop();
      return;
    }

    micStandbyRef.current = false;
    setMicStandby(false);
    setMicEnabled(false);
  }, [startMicPipeline, unlockOutputAudio]);

  const toggleAutoStandby = useCallback(() => {
    setAutoStandbyEnabled((prev) => !prev);
  }, []);

  const toggleSpeaker = useCallback(() => {
    unlockOutputAudio();
    setSpeakerEnabled((prev) => {
      const next = !prev;
      if (!next) {
        stopOutputAudio();
      }
      return next;
    });
  }, [stopOutputAudio, unlockOutputAudio]);

  const toggleHighSensitivity = useCallback(() => {
    unlockOutputAudio();
    if (!micEnabledRef.current) {
      micStandbyRef.current = false;
      setMicStandby(false);
      setMicEnabled(true);
      setHighSensitivity(true);
      return;
    }
    if (micStandbyRef.current || !streamRef.current) {
      micStandbyRef.current = false;
      setMicStandby(false);
      setHighSensitivity(true);
      void startMicPipeline();
      return;
    }
    setHighSensitivity((prev) => !prev);
  }, [startMicPipeline, unlockOutputAudio]);

  const finishSpeakingNow = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      suppressCaptureRef.current = false;
      turnProcessingRef.current = true;
      micPausedRef.current = true;
      setMicPaused(true);
      recorderRef.current.stop();
    }
  }, []);

  return {
    micEnabled,
    highSensitivity,
    speakerEnabled,
    micReady,
    micStandby,
    micPaused,
    autoStandbyEnabled,
    micPermissionGranted,
    isHearingSpeech,
    audioLevelRef,
    toggleMic,
    wakeMic,
    finishSpeakingNow,
    toggleAutoStandby,
    toggleHighSensitivity,
    toggleSpeaker,
    playRobotAudio,
    stopOutputAudio,
  };
}
