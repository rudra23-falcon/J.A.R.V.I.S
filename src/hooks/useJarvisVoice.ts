import { useCallback, useEffect, useRef, useState } from 'react';
import type { JarvisVoice, WakeEngineType } from '../types';
import {
  detectInterruptIntent,
  parseWakeWord,
  stripLeadingWakeWord,
} from '../utils/wakeWord';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface UseJarvisVoiceOptions {
  isThinking: boolean;
  onUserCommand: (text: string) => void;
  onError: (message: string) => void;
}

interface SpeechQueueItem {
  text: string;
  messageId?: string;
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getPreferredMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Failed to encode audio recording.'));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error('Could not read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function playFeedbackTone(kind: 'wake' | 'sleep' | 'interrupt') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (kind === 'wake') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (kind === 'interrupt') {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.1);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    } else {
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.16);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Ignore audio feedback failure
  }
}

const FOLLOW_UP_WINDOW_MS = 11000;
const TTS_SAMPLE_RATE = 24000;

export function useJarvisVoice({
  isThinking,
  onUserCommand,
  onError,
}: UseJarvisVoiceOptions) {
  const [handsFreeEnabled, setHandsFreeEnabled] = useState(false);
  const [wakePhase, setWakePhase] = useState<'off' | 'standby' | 'listening'>('off');
  const [wakeEngine, setWakeEngine] = useState<WakeEngineType>('manual');
  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  const [interimTranscript, setInterimTranscript] = useState('');

  const [isManualRecording, setIsManualRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [selectedVoice, setSelectedVoice] = useState<JarvisVoice>('Charon');
  const [audioLevel, setAudioLevel] = useState(0);

  const handsFreeRef = useRef(handsFreeEnabled);
  const wakePhaseRef = useRef(wakePhase);
  const isThinkingRef = useRef(isThinking);
  const isSpeakingRef = useRef(isSpeaking);
  const voiceEnabledRef = useRef(voiceEnabled);
  const selectedVoiceRef = useRef(selectedVoice);
  const currentSpokenTextRef = useRef('');
  const speechStartedAtRef = useRef(0);
  const onUserCommandRef = useRef(onUserCommand);
  const onErrorRef = useRef(onError);

  handsFreeRef.current = handsFreeEnabled;
  wakePhaseRef.current = wakePhase;
  isThinkingRef.current = isThinking;
  isSpeakingRef.current = isSpeaking;
  voiceEnabledRef.current = voiceEnabled;
  selectedVoiceRef.current = selectedVoice;
  onUserCommandRef.current = onUserCommand;
  onErrorRef.current = onError;

  // Mic stream + meter refs
  const streamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const meterRafRef = useRef<number>(0);

  // Manual recorder refs
  const manualRecorderRef = useRef<MediaRecorder | null>(null);
  const manualChunksRef = useRef<Blob[]>([]);

  // SpeechRecognition refs
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionRestartTimerRef = useRef<number | null>(null);
  const followUpTimerRef = useRef<number | null>(null);
  const lastProcessedFinalRef = useRef<string>('');
  const lastWakeTriggerAtRef = useRef<number>(0);

  // VAD fallback refs
  const vadActiveRef = useRef(false);
  const vadSpeakingRef = useRef(false);
  const vadRecorderRef = useRef<MediaRecorder | null>(null);
  const vadChunksRef = useRef<Blob[]>([]);
  const vadSilenceSinceRef = useRef<number>(0);
  const vadSpeechStartedAtRef = useRef<number>(0);

  // Progressive Web Audio PCM playback queue refs
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextScheduledTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const speechQueueRef = useRef<SpeechQueueItem[]>([]);
  const isQueueProcessingRef = useRef(false);
  const speechGenerationIdRef = useRef(0);
  const playbackAbortRef = useRef<AbortController | null>(null);
  const playbackRafRef = useRef<number>(0);

  const unlockAudio = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      if (!playbackCtxRef.current || playbackCtxRef.current.state === 'closed') {
        playbackCtxRef.current = new AudioCtx();
      }
      if (playbackCtxRef.current.state === 'suspended') {
        void playbackCtxRef.current.resume().catch(() => {});
      }
      return playbackCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const clearFollowUpTimer = useCallback(() => {
    if (followUpTimerRef.current !== null) {
      window.clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }
  }, []);

  const scheduleFollowUpTimeout = useCallback(() => {
    clearFollowUpTimer();
    followUpTimerRef.current = window.setTimeout(() => {
      if (
        handsFreeRef.current &&
        wakePhaseRef.current === 'listening' &&
        !isThinkingRef.current &&
        !isSpeakingRef.current
      ) {
        setWakePhase('standby');
        wakePhaseRef.current = 'standby';
        setInterimTranscript('');
        playFeedbackTone('sleep');
      }
    }, FOLLOW_UP_WINDOW_MS);
  }, [clearFollowUpTimer]);

  const enterActiveListening = useCallback(
    (playTone = false) => {
      if (!handsFreeRef.current) return;
      if (playTone) playFeedbackTone('wake');
      setWakePhase('listening');
      wakePhaseRef.current = 'listening';
      setInterimTranscript('');
      scheduleFollowUpTimeout();
    },
    [scheduleFollowUpTimeout]
  );

  const stopPlaybackLoop = useCallback(() => {
    if (playbackRafRef.current) {
      cancelAnimationFrame(playbackRafRef.current);
      playbackRafRef.current = 0;
    }
    if (!handsFreeRef.current && !isManualRecording) {
      setAudioLevel(0);
    }
  }, [isManualRecording]);

  const startSpeakingAnimation = useCallback(() => {
    if (playbackRafRef.current) {
      cancelAnimationFrame(playbackRafRef.current);
    }
    let phase = 0;
    const tick = () => {
      phase += 0.14;
      const synthetic =
        0.38 + Math.abs(Math.sin(phase) * 0.42 + Math.cos(phase * 1.7) * 0.2);
      setAudioLevel(Math.min(1, synthetic));
      playbackRafRef.current = requestAnimationFrame(tick);
    };
    playbackRafRef.current = requestAnimationFrame(tick);
  }, []);

  const handleTurnSpeechFinished = useCallback(() => {
    stopPlaybackLoop();
    currentSpokenTextRef.current = '';
    setIsSpeaking(false);
    isSpeakingRef.current = false;
    setSpeakingMessageId(null);

    if (handsFreeRef.current) {
      enterActiveListening(false);
    }
  }, [enterActiveListening, stopPlaybackLoop]);

  const stopSpeaking = useCallback(
    (options?: { enterListening?: boolean }) => {
      speechGenerationIdRef.current += 1;
      speechQueueRef.current = [];
      isQueueProcessingRef.current = false;

      if (playbackAbortRef.current) {
        playbackAbortRef.current.abort();
        playbackAbortRef.current = null;
      }

      activeSourcesRef.current.forEach((source) => {
        try {
          source.onended = null;
          source.stop();
          source.disconnect();
        } catch {
          // Ignore already stopped sources
        }
      });
      activeSourcesRef.current.clear();
      nextScheduledTimeRef.current = 0;

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      stopPlaybackLoop();
      currentSpokenTextRef.current = '';
      setIsSpeaking(false);
      isSpeakingRef.current = false;
      setSpeakingMessageId(null);

      if (options?.enterListening && handsFreeRef.current) {
        enterActiveListening(false);
      }
    },
    [enterActiveListening, stopPlaybackLoop]
  );

  const speakWithBrowserFallback = useCallback(
    (text: string): Promise<void> => {
      return new Promise((resolve) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          resolve();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-GB';
        utterance.rate = 1.03;
        utterance.pitch = 0.92;

        const voices = window.speechSynthesis.getVoices();
        const britishVoice =
          voices.find(
            (v) =>
              v.lang.startsWith('en-GB') &&
              /male|daniel|george|ryan/i.test(v.name)
          ) ||
          voices.find((v) => v.lang.startsWith('en-GB')) ||
          voices.find((v) => v.lang.startsWith('en'));
        if (britishVoice) {
          utterance.voice = britishVoice;
        }

        utterance.onend = () => resolve();
        utterance.onerror = (ev) => {
          console.error('[Jarvis SpeechSynthesis error]', ev.error);
          resolve();
        };

        window.speechSynthesis.speak(utterance);
      });
    },
    []
  );

  const streamPcmSentence = useCallback(
    async (text: string, generationId: number): Promise<boolean> => {
      const ctx = unlockAudio();
      if (!ctx) {
        return false;
      }
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch (err) {
          console.error('[Jarvis AudioContext resume error]', err);
        }
      }

      const controller = new AbortController();
      playbackAbortRef.current = controller;

      try {
        const res = await fetch('/api/tts/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice: selectedVoiceRef.current,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const errText = await res.text().catch(() => '');
          console.error(`[Jarvis TTS API error] HTTP ${res.status}:`, errText);
          return false;
        }

        const reader = res.body.getReader();
        let leftoverByte: number | null = null;
        let receivedAnyAudio = false;

        const schedulePcmBytes = (bytes: Uint8Array) => {
          if (generationId !== speechGenerationIdRef.current) return;

          let merged: Uint8Array;
          if (leftoverByte !== null) {
            merged = new Uint8Array(bytes.length + 1);
            merged[0] = leftoverByte;
            merged.set(bytes, 1);
            leftoverByte = null;
          } else {
            merged = bytes;
          }

          if (merged.length % 2 === 1) {
            leftoverByte = merged[merged.length - 1];
            merged = merged.subarray(0, merged.length - 1);
          }

          const sampleCount = merged.length / 2;
          if (sampleCount === 0) return;

          const floatSamples = new Float32Array(sampleCount);
          const view = new DataView(
            merged.buffer,
            merged.byteOffset,
            merged.byteLength
          );
          for (let i = 0; i < sampleCount; i++) {
            floatSamples[i] = view.getInt16(i * 2, true) / 32768;
          }

          const audioBuffer = ctx.createBuffer(1, sampleCount, TTS_SAMPLE_RATE);
          audioBuffer.copyToChannel(floatSamples, 0);

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(ctx.destination);

          const now = ctx.currentTime;
          const startAt = Math.max(now + 0.03, nextScheduledTimeRef.current);
          nextScheduledTimeRef.current = startAt + audioBuffer.duration;

          activeSourcesRef.current.add(source);
          source.onended = () => {
            activeSourcesRef.current.delete(source);
          };
          source.start(startAt);
          receivedAnyAudio = true;
        };

        while (true) {
          const { done, value } = await reader.read();
          if (generationId !== speechGenerationIdRef.current) {
            await reader.cancel().catch(() => {});
            return true;
          }
          if (done) break;
          if (value && value.byteLength > 0) {
            schedulePcmBytes(value);
          }
        }

        return receivedAnyAudio;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return true;
        }
        console.error('[Jarvis TTS stream failure]', err);
        return false;
      } finally {
        if (playbackAbortRef.current === controller) {
          playbackAbortRef.current = null;
        }
      }
    },
    [unlockAudio]
  );

  const waitForScheduledAudioToFinish = useCallback((generationId: number) => {
    return new Promise<void>((resolve) => {
      const check = () => {
        if (generationId !== speechGenerationIdRef.current) {
          resolve();
          return;
        }
        const ctx = playbackCtxRef.current;
        if (
          activeSourcesRef.current.size === 0 &&
          (!ctx || ctx.currentTime >= nextScheduledTimeRef.current - 0.02)
        ) {
          resolve();
          return;
        }
        window.setTimeout(check, 70);
      };
      check();
    });
  }, []);

  const processSpeechQueue = useCallback(
    async (generationId: number) => {
      if (isQueueProcessingRef.current) return;
      isQueueProcessingRef.current = true;

      while (
        speechQueueRef.current.length > 0 &&
        generationId === speechGenerationIdRef.current
      ) {
        const nextItem = speechQueueRef.current.shift();
        if (!nextItem) break;

        if (nextItem.messageId) {
          setSpeakingMessageId(nextItem.messageId);
        }

        const playedViaStream = await streamPcmSentence(
          nextItem.text,
          generationId
        );
        if (generationId !== speechGenerationIdRef.current) {
          break;
        }

        if (!playedViaStream) {
          await speakWithBrowserFallback(nextItem.text);
        }
      }

      if (generationId === speechGenerationIdRef.current) {
        await waitForScheduledAudioToFinish(generationId);
      }

      isQueueProcessingRef.current = false;

      if (generationId === speechGenerationIdRef.current) {
        if (speechQueueRef.current.length > 0) {
          void processSpeechQueue(generationId);
        } else {
          handleTurnSpeechFinished();
        }
      }
    },
    [
      handleTurnSpeechFinished,
      speakWithBrowserFallback,
      streamPcmSentence,
      waitForScheduledAudioToFinish,
    ]
  );

  const enqueueSpeech = useCallback(
    (text: string, options?: { force?: boolean; messageId?: string; reset?: boolean }) => {
      const clean = text.trim();
      if (!clean) return;
      if (!options?.force && !voiceEnabledRef.current) {
        return;
      }

      if (options?.reset) {
        stopSpeaking();
      }

      if (!isSpeakingRef.current) {
        speechStartedAtRef.current = Date.now();
        currentSpokenTextRef.current = clean;
        setIsSpeaking(true);
        isSpeakingRef.current = true;
        if (options?.messageId) {
          setSpeakingMessageId(options.messageId);
        }
        startSpeakingAnimation();
      } else {
        currentSpokenTextRef.current = `${currentSpokenTextRef.current} ${clean}`.trim();
      }

      speechQueueRef.current.push({
        text: clean,
        messageId: options?.messageId,
      });

      const genId = speechGenerationIdRef.current;
      if (!isQueueProcessingRef.current) {
        void processSpeechQueue(genId);
      }
    },
    [processSpeechQueue, startSpeakingAnimation, stopSpeaking]
  );

  const speak = useCallback(
    (text: string, options?: { force?: boolean; messageId?: string }) => {
      const clean = text.trim();
      if (!clean) return;
      if (!options?.force && !voiceEnabledRef.current) {
        if (handsFreeRef.current) {
          enterActiveListening(false);
        }
        return;
      }
      enqueueSpeech(clean, {
        force: options?.force,
        messageId: options?.messageId,
        reset: true,
      });
    },
    [enqueueSpeech, enterActiveListening]
  );

  const handleContinuousTranscript = useCallback(
    (rawText: string, isFinal: boolean) => {
      const text = rawText.trim();
      if (!text) return;

      if (isSpeakingRef.current) {
        const elapsedSinceSpeak = Date.now() - speechStartedAtRef.current;
        if (elapsedSinceSpeak < 450) return;

        const interrupt = detectInterruptIntent(text, currentSpokenTextRef.current);
        if (interrupt.interrupted) {
          playFeedbackTone('interrupt');
          if (interrupt.command && isFinal) {
            stopSpeaking();
            clearFollowUpTimer();
            setInterimTranscript('');
            setWakePhase('standby');
            wakePhaseRef.current = 'standby';
            onUserCommandRef.current(interrupt.command);
          } else {
            stopSpeaking({ enterListening: true });
          }
        }
        return;
      }

      if (isThinkingRef.current) {
        return;
      }

      if (wakePhaseRef.current === 'standby') {
        const wake = parseWakeWord(text);
        if (!wake.matched) {
          return;
        }

        const now = Date.now();
        if (!isFinal && !wake.command) {
          if (now - lastWakeTriggerAtRef.current > 1500) {
            lastWakeTriggerAtRef.current = now;
            enterActiveListening(true);
          }
          return;
        }

        if (isFinal) {
          if (wake.command) {
            lastWakeTriggerAtRef.current = now;
            clearFollowUpTimer();
            setInterimTranscript('');
            onUserCommandRef.current(wake.command);
          } else if (now - lastWakeTriggerAtRef.current > 1200) {
            lastWakeTriggerAtRef.current = now;
            enterActiveListening(true);
          }
        }
        return;
      }

      if (wakePhaseRef.current === 'listening') {
        scheduleFollowUpTimeout();

        if (!isFinal) {
          const cleanedInterim = stripLeadingWakeWord(text);
          setInterimTranscript(cleanedInterim || text);
          return;
        }

        const cleaned = stripLeadingWakeWord(text);
        setInterimTranscript('');

        if (!cleaned) {
          return;
        }

        if (cleaned === lastProcessedFinalRef.current) {
          return;
        }
        lastProcessedFinalRef.current = cleaned;
        window.setTimeout(() => {
          if (lastProcessedFinalRef.current === cleaned) {
            lastProcessedFinalRef.current = '';
          }
        }, 2500);

        clearFollowUpTimer();
        setWakePhase('standby');
        wakePhaseRef.current = 'standby';
        onUserCommandRef.current(cleaned);
      }
    },
    [clearFollowUpTimer, enterActiveListening, scheduleFollowUpTimeout, stopSpeaking]
  );

  const stopSharedMicPipeline = useCallback(() => {
    if (recognitionRestartTimerRef.current !== null) {
      window.clearTimeout(recognitionRestartTimerRef.current);
      recognitionRestartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore
      }
    }
    vadActiveRef.current = false;
    if (vadRecorderRef.current && vadRecorderRef.current.state !== 'inactive') {
      try {
        vadRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    vadRecorderRef.current = null;
    vadChunksRef.current = [];
    vadSpeakingRef.current = false;

    if (meterRafRef.current) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = 0;
    }
    if (micAudioCtxRef.current) {
      micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    analyserRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startVadFallback = useCallback(
    (stream: MediaStream, analyser: AnalyserNode) => {
      setWakeEngine('vad-transcribe');
      vadActiveRef.current = true;
      vadSpeakingRef.current = false;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const mimeType = getPreferredMimeType();

      const beginClip = () => {
        if (!vadActiveRef.current || vadRecorderRef.current) return;
        try {
          const recorder = mimeType
            ? new MediaRecorder(stream, { mimeType })
            : new MediaRecorder(stream);
          vadChunksRef.current = [];
          vadSpeechStartedAtRef.current = Date.now();
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              vadChunksRef.current.push(ev.data);
            }
          };
          recorder.onstop = async () => {
            const chunks = vadChunksRef.current;
            vadChunksRef.current = [];
            vadRecorderRef.current = null;
            if (!handsFreeRef.current || chunks.length === 0) return;

            const recordedType = recorder.mimeType || mimeType || 'audio/webm';
            const blob = new Blob(chunks, { type: recordedType });
            if (blob.size < 800) return;

            try {
              const audioBase64 = await blobToBase64(blob);
              const res = await fetch('/api/transcribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ audioBase64, mimeType: recordedType }),
              });
              if (!res.ok) {
                console.error(`[Jarvis Transcribe API error] HTTP ${res.status}`);
                return;
              }
              const data = (await res.json()) as { transcript?: string };
              if (data.transcript?.trim()) {
                handleContinuousTranscript(data.transcript.trim(), true);
              }
            } catch (err) {
              console.error('[Jarvis VAD transcribe failure]', err);
            }
          };
          vadRecorderRef.current = recorder;
          recorder.start();
        } catch {
          vadRecorderRef.current = null;
        }
      };

      const finishClip = () => {
        const rec = vadRecorderRef.current;
        if (rec && rec.state !== 'inactive') {
          try {
            rec.stop();
          } catch {
            vadRecorderRef.current = null;
          }
        }
      };

      const loop = () => {
        if (!vadActiveRef.current || !handsFreeRef.current) return;
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const rms = Math.min(1, sum / dataArray.length / 150);
        if (!isSpeakingRef.current) {
          setAudioLevel(rms);
        }

        const now = Date.now();
        const onsetThreshold = isSpeakingRef.current ? 0.24 : 0.085;
        const silenceThreshold = 0.045;

        if (!isThinkingRef.current) {
          if (rms > onsetThreshold) {
            vadSilenceSinceRef.current = 0;
            if (!vadSpeakingRef.current) {
              vadSpeakingRef.current = true;
              beginClip();
            } else if (now - vadSpeechStartedAtRef.current > 10000) {
              vadSpeakingRef.current = false;
              finishClip();
            }
          } else if (vadSpeakingRef.current && rms < silenceThreshold) {
            if (!vadSilenceSinceRef.current) {
              vadSilenceSinceRef.current = now;
            } else if (now - vadSilenceSinceRef.current > 1050) {
              vadSpeakingRef.current = false;
              vadSilenceSinceRef.current = 0;
              finishClip();
            }
          }
        }

        meterRafRef.current = requestAnimationFrame(loop);
      };

      meterRafRef.current = requestAnimationFrame(loop);
    },
    [handleContinuousTranscript]
  );

  const startSpeechRecognitionLoop = useCallback(
    (stream: MediaStream, analyser: AnalyserNode) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        startVadFallback(stream, analyser);
        return;
      }

      setWakeEngine('speech-recognition');

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateVisualMeter = () => {
        if (!handsFreeRef.current) return;
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const level = Math.min(1, sum / dataArray.length / 160);
        if (!isSpeakingRef.current) {
          setAudioLevel(level);
        }
        meterRafRef.current = requestAnimationFrame(updateVisualMeter);
      };
      meterRafRef.current = requestAnimationFrame(updateVisualMeter);

      const spawnRecognition = () => {
        if (!handsFreeRef.current) return;

        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-US';
        rec.maxAlternatives = 1;

        rec.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const transcript = result[0]?.transcript ?? '';
            if (result.isFinal) {
              handleContinuousTranscript(transcript, true);
            } else {
              interim += transcript;
            }
          }
          if (interim.trim()) {
            handleContinuousTranscript(interim, false);
          }
        };

        rec.onerror = (event) => {
          if (event.error !== 'no-speech' && event.error !== 'aborted') {
            console.error('[Jarvis SpeechRecognition error]', event.error, event.message);
          }
          if (
            event.error === 'not-allowed' ||
            event.error === 'permission-denied'
          ) {
            setMicPermission('denied');
            setHandsFreeEnabled(false);
            handsFreeRef.current = false;
            setWakePhase('off');
            wakePhaseRef.current = 'off';
            stopSharedMicPipeline();
            onErrorRef.current(
              'Microphone permission was denied. Please allow microphone access in your browser settings.'
            );
            return;
          }
          if (
            event.error === 'service-not-allowed' ||
            event.error === 'language-not-supported'
          ) {
            if (recognitionRef.current === rec) {
              recognitionRef.current = null;
              rec.onend = null;
              try {
                rec.abort();
              } catch {
                // Ignore
              }
              if (meterRafRef.current) {
                cancelAnimationFrame(meterRafRef.current);
                meterRafRef.current = 0;
              }
              startVadFallback(stream, analyser);
            }
          }
        };

        rec.onend = () => {
          if (!handsFreeRef.current || vadActiveRef.current) return;
          if (recognitionRestartTimerRef.current !== null) {
            window.clearTimeout(recognitionRestartTimerRef.current);
          }
          recognitionRestartTimerRef.current = window.setTimeout(() => {
            if (handsFreeRef.current && !vadActiveRef.current) {
              spawnRecognition();
            }
          }, 260);
        };

        recognitionRef.current = rec;
        try {
          rec.start();
        } catch {
          // Will restart via onend or fallback
        }
      };

      spawnRecognition();
    },
    [handleContinuousTranscript, startVadFallback, stopSharedMicPipeline]
  );

  const enableHandsFree = useCallback(async () => {
    if (handsFreeRef.current) return;
    unlockAudio();

    if (!navigator.mediaDevices?.getUserMedia) {
      onErrorRef.current(
        'Microphone access is not available in this browser environment.'
      );
      return;
    }

    if (manualRecorderRef.current && manualRecorderRef.current.state !== 'inactive') {
      manualRecorderRef.current.stop();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      setMicPermission('granted');
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      micAudioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      analyserRef.current = analyser;

      handsFreeRef.current = true;
      setHandsFreeEnabled(true);
      setWakePhase('standby');
      wakePhaseRef.current = 'standby';
      playFeedbackTone('wake');

      startSpeechRecognitionLoop(stream, analyser);
    } catch (err) {
      console.error('[Jarvis Mic Permission error]', err);
      const domErr = err as { name?: string };
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        setMicPermission('denied');
        onErrorRef.current(
          'Microphone permission was denied. Please enable microphone access in your browser site settings to use "Hey Jarvis".'
        );
      } else if (domErr?.name === 'NotFoundError') {
        onErrorRef.current('No microphone was found on this device.');
      } else {
        onErrorRef.current(
          'Could not initialize hands-free microphone listening. Please check your device audio settings.'
        );
      }
    }
  }, [startSpeechRecognitionLoop, unlockAudio]);

  const disableHandsFree = useCallback(() => {
    clearFollowUpTimer();
    handsFreeRef.current = false;
    setHandsFreeEnabled(false);
    setWakePhase('off');
    wakePhaseRef.current = 'off';
    setWakeEngine('manual');
    setInterimTranscript('');
    stopSharedMicPipeline();
  }, [clearFollowUpTimer, stopSharedMicPipeline]);

  const toggleHandsFree = useCallback(() => {
    unlockAudio();
    if (handsFreeRef.current) {
      disableHandsFree();
    } else {
      void enableHandsFree();
    }
  }, [disableHandsFree, enableHandsFree, unlockAudio]);

  const stopManualRecording = useCallback(() => {
    const rec = manualRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setIsManualRecording(false);
  }, []);

  const startManualRecording = useCallback(async () => {
    unlockAudio();
    if (isManualRecording || isTranscribing) return;

    if (handsFreeRef.current) {
      stopSpeaking();
      if (wakePhaseRef.current === 'listening') {
        clearFollowUpTimer();
        setWakePhase('standby');
        wakePhaseRef.current = 'standby';
        setInterimTranscript('');
      } else {
        enterActiveListening(true);
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onErrorRef.current(
        'Voice recording is not supported in this browser. Please type your message instead.'
      );
      return;
    }

    stopSpeaking();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      setMicPermission('granted');
      streamRef.current = stream;
      manualChunksRef.current = [];

      const mimeType = getPreferredMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      manualRecorderRef.current = recorder;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          micAudioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const updateLevel = () => {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            setAudioLevel(Math.min(1, sum / dataArray.length / 160));
            meterRafRef.current = requestAnimationFrame(updateLevel);
          };
          meterRafRef.current = requestAnimationFrame(updateLevel);
        }
      } catch {
        // Visual meter only
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          manualChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = manualChunksRef.current;
        manualChunksRef.current = [];
        stopSharedMicPipeline();
        setIsManualRecording(false);

        if (chunks.length === 0) return;
        const recordedType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: recordedType });
        if (blob.size < 400) return;

        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType: recordedType }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok) {
            console.error('[Jarvis Transcribe API error]', res.status, data.error);
            onErrorRef.current(data.error || 'Could not transcribe voice input.');
            return;
          }
          const transcript = stripLeadingWakeWord((data.transcript ?? '').trim());
          if (!transcript) {
            onErrorRef.current('No speech detected. Tap the microphone and speak clearly.');
            return;
          }
          onUserCommandRef.current(transcript);
        } catch (err) {
          console.error('[Jarvis Transcribe network error]', err);
          onErrorRef.current(
            'Voice transcription failed. Please try again or type your message.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsManualRecording(true);
    } catch (err) {
      console.error('[Jarvis Mic access error]', err);
      const domErr = err as { name?: string };
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        setMicPermission('denied');
        onErrorRef.current(
          'Microphone access was denied. Please allow microphone permission to speak to Jarvis.'
        );
      } else {
        onErrorRef.current(
          'Unable to access your microphone. Please check your device audio settings.'
        );
      }
    }
  }, [
    clearFollowUpTimer,
    enterActiveListening,
    isManualRecording,
    isTranscribing,
    stopSharedMicPipeline,
    stopSpeaking,
    unlockAudio,
  ]);

  useEffect(() => {
    return () => {
      clearFollowUpTimer();
      handsFreeRef.current = false;
      stopSharedMicPipeline();
      stopSpeaking();
      if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
        playbackCtxRef.current.close().catch(() => {});
      }
    };
  }, [clearFollowUpTimer, stopSharedMicPipeline, stopSpeaking]);

  return {
    handsFreeEnabled,
    wakePhase,
    wakeEngine,
    micPermission,
    interimTranscript,
    isRecording: isManualRecording || wakePhase === 'listening',
    isManualRecording,
    isTranscribing,
    isSpeaking,
    speakingMessageId,
    voiceEnabled,
    setVoiceEnabled,
    selectedVoice,
    setSelectedVoice,
    audioLevel,
    unlockAudio,
    enableHandsFree,
    disableHandsFree,
    toggleHandsFree,
    enterActiveListening,
    startManualRecording,
    stopManualRecording,
    enqueueSpeech,
    speak,
    stopSpeaking,
  };
}
