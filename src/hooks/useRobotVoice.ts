import { useCallback, useEffect, useRef, useState } from 'react';
import type { RobotActivityState } from '../types/hologram';

interface UseRobotVoiceOptions {
  activityState: RobotActivityState;
  onSpeechCaptured: (audioBase64: string, mimeType: string) => Promise<void>;
}

const MIN_SPEECH_START_RMS = 0.0065;
const MIN_SPEECH_CONTINUE_RMS = 0.0042;
const BOOST_SPEECH_START_RMS = 0.0022;
const BOOST_SPEECH_CONTINUE_RMS = 0.0014;
const SILENCE_HANGOVER_MS = 950;
const MIN_UTTERANCE_MS = 320;
const MAX_UTTERANCE_MS = 18000;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Falha ao converter áudio.'));
        return;
      }
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Erro de leitura.'));
    reader.readAsDataURL(blob);
  });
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
  onSpeechCaptured,
}: UseRobotVoiceOptions) {
  const [micEnabled, setMicEnabled] = useState(true);
  const [highSensitivity, setHighSensitivity] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [micReady, setMicReady] = useState(false);
  const [micPermissionGranted, setMicPermissionGranted] = useState<
    boolean | null
  >(null);
  const [isHearingSpeech, setIsHearingSpeech] = useState(false);

  const audioLevelRef = useRef<number>(0);
  const micEnabledRef = useRef<boolean>(true);
  const highSensitivityRef = useRef<boolean>(true);
  const speakerEnabledRef = useRef<boolean>(true);
  const activityStateRef = useRef<RobotActivityState>(activityState);
  const onSpeechCapturedRef = useRef(onSpeechCaptured);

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

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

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

  const stopMicPipeline = useCallback(() => {
    if (vadRafRef.current) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = 0;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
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
    boostedStreamRef.current = null;
    gainNodeRef.current = null;
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    setMicReady(false);
    setIsHearingSpeech(false);
    if (activityStateRef.current !== 'speaking') {
      audioLevelRef.current = 0;
    }
  }, []);

  const startMicPipeline = useCallback(async () => {
    if (!micEnabledRef.current) return;
    if (streamRef.current || startingMicRef.current) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setMicPermissionGranted(false);
      return;
    }

    startingMicRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (!micEnabledRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      streamRef.current = stream;
      setMicPermissionGranted(true);
      setMicReady(true);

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
      let noiseFloor = 0.003;
      let chunks: BlobPart[] = [];

      const beginUtterance = () => {
        const recordStream =
          (highSensitivityRef.current ? boostedStreamRef.current : null) ??
          streamRef.current;
        if (isRecording || !recordStream) return;
        try {
          const recorder = preferredMime
            ? new MediaRecorder(recordStream, { mimeType: preferredMime })
            : new MediaRecorder(recordStream);
          const actualMime = recorder.mimeType || preferredMime || 'audio/webm';
          chunks = [];

          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) {
              chunks.push(e.data);
            }
          };
          recorder.onstop = async () => {
            const duration = performance.now() - recordStartedAt;
            const recordedChunks = chunks;
            chunks = [];
            isRecording = false;
            recorderRef.current = null;
            setIsHearingSpeech(false);

            if (
              !micEnabledRef.current ||
              duration < MIN_UTTERANCE_MS ||
              recordedChunks.length === 0
            ) {
              return;
            }

            const blob = new Blob(recordedChunks, { type: actualMime });
            if (blob.size < 800) return;

            try {
              const b64 = await blobToBase64(blob);
              await onSpeechCapturedRef.current(b64, actualMime);
            } catch (err) {
              console.error('Speech capture error:', err);
            }
          };

          recorder.start(200);
          recorderRef.current = recorder;
          isRecording = true;
          recordStartedAt = performance.now();
          lastSpeechAt = recordStartedAt;
          setIsHearingSpeech(true);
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

          if (activityStateRef.current === 'listening') {
            audioLevelRef.current = normalized;
          }

          if (!isRecording) {
            // Adapt background noise floor slowly
            noiseFloor = noiseFloor * 0.96 + Math.min(rms, 0.02) * 0.04;
            const boosted = highSensitivityRef.current;
            const startThreshold = Math.max(
              boosted ? BOOST_SPEECH_START_RMS : MIN_SPEECH_START_RMS,
              noiseFloor * (boosted ? 1.55 : 2.6),
            );
            if (rms > startThreshold) {
              beginUtterance();
            }
          } else {
            const boosted = highSensitivityRef.current;
            const continueThreshold = Math.max(
              boosted ? BOOST_SPEECH_CONTINUE_RMS : MIN_SPEECH_CONTINUE_RMS,
              noiseFloor * (boosted ? 1.25 : 1.7),
            );
            const now = performance.now();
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
                recorderRef.current.stop();
              }
            }
          }
        } else if (
          isRecording &&
          recorderRef.current &&
          recorderRef.current.state === 'recording'
        ) {
          recorderRef.current.stop();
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
  }, []);

  useEffect(() => {
    if (micEnabled) {
      void startMicPipeline();
    } else {
      stopMicPipeline();
    }
    return () => {
      stopMicPipeline();
    };
  }, [micEnabled, startMicPipeline, stopMicPipeline]);

  // Unlock AudioContexts and start microphone on any first user gesture
  useEffect(() => {
    const unlockAll = () => {
      unlockOutputAudio();
      if (micEnabledRef.current && !streamRef.current) {
        void startMicPipeline();
      }
    };
    window.addEventListener('pointerdown', unlockAll, { passive: true });
    window.addEventListener('keydown', unlockAll, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAll);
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

              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              source.connect(analyser);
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

        // Secondary fallback via HTML5 <audio> element
        try {
          await new Promise<void>((resolve, reject) => {
            const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
            currentHtmlAudioRef.current = audio;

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

      // Tertiary fallback via Web Speech API synthesis
      if (
        speakerEnabledRef.current &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        fallbackText.trim()
      ) {
        await new Promise<void>((resolve) => {
          const utter = new SpeechSynthesisUtterance(fallbackText);
          utter.lang = 'pt-BR';
          utter.rate = 1.02;
          utter.pitch = 0.94;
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

  const toggleMic = useCallback(() => {
    unlockOutputAudio();

    // If mic is enabled logically but stream hasn't been granted/started yet, activate it now
    if (micEnabledRef.current && !streamRef.current) {
      void startMicPipeline();
      return;
    }

    // If currently recording an utterance, stop immediately to send it right away
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
      return;
    }

    setMicEnabled((prev) => !prev);
  }, [startMicPipeline, unlockOutputAudio]);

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
      setMicEnabled(true);
      setHighSensitivity(true);
      return;
    }
    if (!streamRef.current) {
      setHighSensitivity(true);
      void startMicPipeline();
      return;
    }
    setHighSensitivity((prev) => !prev);
  }, [startMicPipeline, unlockOutputAudio]);

  return {
    micEnabled,
    highSensitivity,
    speakerEnabled,
    micReady,
    micPermissionGranted,
    isHearingSpeech,
    audioLevelRef,
    toggleMic,
    toggleHighSensitivity,
    toggleSpeaker,
    playRobotAudio,
    stopOutputAudio,
  };
}
