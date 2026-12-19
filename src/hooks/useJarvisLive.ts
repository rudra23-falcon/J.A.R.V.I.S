import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_JARVIS_VOICE,
  type HologramCommandPayload,
  type JarvisVisualState,
  type JarvisVoice,
  type VoiceHealthReport,
  type WakeSensitivity,
} from '../types';
import { RollingUtteranceBuffer, parseWakeWord } from '../utils/wakeWord';
import {
  finalizeAndSummarizeConversation,
  loadStartupMemoryContext,
  saveConversationTurn,
} from '../modules/persistentMemory';
import { getToneGuidanceForText } from '../modules/identity';
import { soundEngine } from '../modules/soundDesign';
import { buildTimeAndWeatherContext } from '../modules/timeAndWeather';
import { assessJarvisMood } from '../modules/moods';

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
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function downsampleTo16kHzInt16(
  input: Float32Array,
  inputSampleRate: number
): Int16Array {
  const targetRate = 16000;
  if (inputSampleRate === targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Sound effects are now centralized in ../modules/soundDesign (Section 9).

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 6000, 10000, 15000];

const INITIAL_HEALTH: VoiceHealthReport = {
  micPermission: 'unknown',
  micStream: 'inactive',
  wakeEngine: 'inactive',
  liveConnection: 'inactive',
  audioOutput: 'inactive',
  network: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  reconnectCount: 0,
  lastIssue: null,
  lastRecoveryAt: null,
};

export interface UseJarvisLiveOptions {
  onHologramCommand?: (cmd: HologramCommandPayload) => void;
}

export function useJarvisLive(options?: UseJarvisLiveOptions) {
  const [visualState, setVisualState] = useState<JarvisVisualState>('standby');
  const [sessionActive, setSessionActive] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [wakeSensitivity, setWakeSensitivity] = useState<WakeSensitivity>('balanced');
  const [wakeWordSupported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [selectedVoice, setSelectedVoice] = useState<JarvisVoice>(DEFAULT_JARVIS_VOICE);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveCaption, setLiveCaption] = useState('');
  const [captionSpeaker, setCaptionSpeaker] = useState<'user' | 'jarvis' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [health, setHealth] = useState<VoiceHealthReport>(INITIAL_HEALTH);
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [researchInFlight, setResearchInFlight] = useState<{
    active: boolean;
    query: string;
  } | null>(null);

  // Refs for real-time callbacks (prevent stale closures)
  const visualStateRef = useRef<JarvisVisualState>('standby');
  const sessionActiveRef = useRef(false);
  const userEndedRef = useRef(false);
  const isMutedRef = useRef(false);
  const wakeWordEnabledRef = useRef(false);
  const wakeSensitivityRef = useRef<WakeSensitivity>('balanced');
  const selectedVoiceRef = useRef<JarvisVoice>(DEFAULT_JARVIS_VOICE);
  const onHologramCommandRef = useRef(options?.onHologramCommand);

  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef(false);
  const pingIntervalRef = useRef<number | null>(null);
  const lastPongAtRef = useRef<number>(0);
  const reconnectAttemptsRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const isReconnectingRef = useRef<boolean>(false);

  // Compact sliding transcript for seamless session continuity across reconnects
  const recentContextRef = useRef<Array<{ role: 'user' | 'jarvis'; text: string }>>([]);
  const activeSessionIdRef = useRef<string | null>(null);
  const hasUnsummarizedTurnsRef = useRef<boolean>(false);
  const lastEmotionNoteAtRef = useRef<number>(0);
  const userTurnTimestampsRef = useRef<number[]>([]);
  const researchWasActiveRef = useRef<boolean>(false);

  // Mic capture refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);

  // 24kHz Output playback refs
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const turnCompletePendingRef = useRef(false);
  const interruptTimerRef = useRef<number | null>(null);
  const finishCheckTimerRef = useRef<number | null>(null);
  const userSpokeRecentlyRef = useRef(false);
  const lastVoiceAtRef = useRef(0);
  const pendingInitialTextRef = useRef<string | null>(null);
  const outputCaptionBufferRef = useRef('');
  const inputCaptionBufferRef = useRef('');
  const captionClearTimerRef = useRef<number | null>(null);

  // Wake word SpeechRecognition refs + 6-second rolling utterance buffer + stall watchdog
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionRunningRef = useRef(false);
  const recognitionRestartTimerRef = useRef<number | null>(null);
  const recognitionWatchdogRef = useRef<number | null>(null);
  const utteranceBufferRef = useRef<RollingUtteranceBuffer>(new RollingUtteranceBuffer(6000));
  const wakeDispatchTimerRef = useRef<number | null>(null);
  const lastWakeAtRef = useRef(0);

  // Keep refs synced
  isMutedRef.current = isMuted;
  selectedVoiceRef.current = selectedVoice;
  wakeWordEnabledRef.current = wakeWordEnabled;
  wakeSensitivityRef.current = wakeSensitivity;
  onHologramCommandRef.current = options?.onHologramCommand;

  const updateHealth = useCallback((patch: Partial<VoiceHealthReport>) => {
    setHealth((prev) => ({ ...prev, ...patch }));
  }, []);

  const setStateSynced = useCallback((next: JarvisVisualState) => {
    visualStateRef.current = next;
    setVisualState(next);
    if (next === 'thinking') {
      soundEngine.startThinkingShimmer();
    } else {
      soundEngine.stopThinkingShimmer();
    }
  }, []);

  const sendContextNote = useCallback((text: string) => {
    const cleaned = text.trim();
    const socket = wsRef.current;
    if (cleaned && socket && socket.readyState === WebSocket.OPEN && wsReadyRef.current) {
      try {
        socket.send(JSON.stringify({ type: 'contextNote', text: cleaned }));
      } catch {
        // Non-critical
      }
    }
  }, []);

  const pushContextTurn = useCallback((role: 'user' | 'jarvis', text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    const arr = recentContextRef.current;
    const last = arr[arr.length - 1];
    if (last && last.role === role) {
      last.text = cleaned.slice(-300);
    } else {
      arr.push({ role, text: cleaned.slice(-300) });
      if (arr.length > 8) arr.shift();
    }
    if (activeSessionIdRef.current) {
      hasUnsummarizedTurnsRef.current = true;
      void saveConversationTurn(activeSessionIdRef.current, role, cleaned);
    }
    // Before each reply, silently refresh local date, time, time zone, weather & mood cue
    if (role === 'user') {
      userTurnTimestampsRef.current = [
        ...userTurnTimestampsRef.current.slice(-11),
        Date.now(),
      ];
      const mood = assessJarvisMood(cleaned, userTurnTimestampsRef.current);
      sendContextNote(`${buildTimeAndWeatherContext()} ${mood.guidance}`);
      const cue = getToneGuidanceForText(cleaned);
      if (cue && Date.now() - lastEmotionNoteAtRef.current > 25000) {
        lastEmotionNoteAtRef.current = Date.now();
        sendContextNote(`Tone note: ${cue}`);
      }
    }
  }, [sendContextNote]);

  const scheduleCaptionFade = useCallback((delayMs = 5000) => {
    if (captionClearTimerRef.current !== null) {
      window.clearTimeout(captionClearTimerRef.current);
    }
    captionClearTimerRef.current = window.setTimeout(() => {
      setLiveCaption('');
      setCaptionSpeaker(null);
    }, delayMs);
  }, []);

  // Track real browser microphone permission status
  useEffect(() => {
    if (!navigator.permissions?.query) return;
    let statusObj: PermissionStatus | null = null;
    let cancelled = false;

    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        statusObj = status;
        updateHealth({ micPermission: status.state });
        status.onchange = () => {
          updateHealth({ micPermission: status.state });
          if (status.state === 'denied') {
            setErrorMessage(
              'Microphone permission was revoked. Please allow microphone access to continue.'
            );
            setStateSynced('unavailable');
          }
        };
      })
      .catch(() => {
        // Permissions API unsupported for microphone in some browsers
      });

    return () => {
      cancelled = true;
      if (statusObj) statusObj.onchange = null;
    };
  }, [setStateSynced, updateHealth]);

  const ensureOutputAudioCtx = useCallback(() => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      updateHealth({ audioOutput: 'error', lastIssue: 'Web Audio API unavailable' });
      return null;
    }
    if (!outputCtxRef.current || outputCtxRef.current.state === 'closed') {
      const ctx = new AudioCtx({ sampleRate: 24000 });
      ctx.onstatechange = () => {
        updateHealth({
          audioOutput: ctx.state === 'running' ? 'ok' : 'degraded',
        });
      };
      outputCtxRef.current = ctx;
    }
    if (outputCtxRef.current.state === 'suspended') {
      void outputCtxRef.current.resume().catch((err) => {
        console.error('[Jarvis] Could not resume output audio context:', err);
        updateHealth({ audioOutput: 'degraded', lastIssue: 'Audio output suspended by browser' });
      });
    }
    updateHealth({
      audioOutput: outputCtxRef.current.state === 'running' ? 'ok' : 'degraded',
    });
    return outputCtxRef.current;
  }, [updateHealth]);

  const stopOutputPlayback = useCallback(() => {
    if (finishCheckTimerRef.current !== null) {
      window.clearTimeout(finishCheckTimerRef.current);
      finishCheckTimerRef.current = null;
    }
    activeSourcesRef.current.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    });
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    turnCompletePendingRef.current = false;
  }, []);

  const triggerInterruptedVisual = useCallback(() => {
    stopOutputPlayback();
    soundEngine.playListeningStop();
    setAudioLevel(0.28);
    setStateSynced('interrupted');
    outputCaptionBufferRef.current = '';

    if (interruptTimerRef.current !== null) {
      window.clearTimeout(interruptTimerRef.current);
    }
    interruptTimerRef.current = window.setTimeout(() => {
      if (sessionActiveRef.current && wsReadyRef.current) {
        setStateSynced('listening');
      } else if (isReconnectingRef.current) {
        setStateSynced('reconnecting');
      } else {
        setStateSynced('standby');
      }
      setAudioLevel(0);
    }, 950);
  }, [setStateSynced, stopOutputPlayback]);

  const scheduleTurnCompleteCheck = useCallback(() => {
    if (finishCheckTimerRef.current !== null) {
      window.clearTimeout(finishCheckTimerRef.current);
    }
    const poll = () => {
      if (!sessionActiveRef.current) return;
      const ctx = outputCtxRef.current;
      const remaining =
        ctx && nextStartTimeRef.current > ctx.currentTime
          ? nextStartTimeRef.current - ctx.currentTime
          : 0;

      if (activeSourcesRef.current.size === 0 && remaining <= 0.04) {
        turnCompletePendingRef.current = false;
        setAudioLevel(0);
        if (visualStateRef.current === 'speaking' || visualStateRef.current === 'thinking') {
          if (wsReadyRef.current && micStreamRef.current?.active) {
            setStateSynced('listening');
          } else if (isReconnectingRef.current) {
            setStateSynced('reconnecting');
          }
        }
        scheduleCaptionFade(4500);
        return;
      }
      finishCheckTimerRef.current = window.setTimeout(poll, 80);
    };
    finishCheckTimerRef.current = window.setTimeout(poll, 60);
  }, [scheduleCaptionFade, setStateSynced]);

  const playPcm24kChunk = useCallback(
    (base64: string) => {
      const ctx = ensureOutputAudioCtx();
      if (!ctx) return;

      try {
        const bytes = base64ToBytes(base64);
        const evenLen = bytes.length - (bytes.length % 2);
        const sampleCount = evenLen / 2;
        if (sampleCount === 0) return;

        const floats = new Float32Array(sampleCount);
        const view = new DataView(bytes.buffer, bytes.byteOffset, evenLen);
        let sqSum = 0;
        for (let i = 0; i < sampleCount; i++) {
          const val = view.getInt16(i * 2, true) / 32768;
          floats[i] = val;
          sqSum += val * val;
        }
        const rms = Math.min(1, Math.sqrt(sqSum / sampleCount) * 3.8);

        const buffer = ctx.createBuffer(1, sampleCount, 24000);
        buffer.copyToChannel(floats, 0);

        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);

        const startAt = Math.max(ctx.currentTime + 0.03, nextStartTimeRef.current);
        nextStartTimeRef.current = startAt + buffer.duration;

        activeSourcesRef.current.add(source);
        source.onended = () => {
          activeSourcesRef.current.delete(source);
          if (activeSourcesRef.current.size === 0 && turnCompletePendingRef.current) {
            scheduleTurnCompleteCheck();
          }
        };

        source.start(startAt);

        if (visualStateRef.current !== 'interrupted') {
          setStateSynced('speaking');
        }
        setAudioLevel(rms);
      } catch (err) {
        console.error('[Jarvis] PCM playback error:', err);
        updateHealth({ audioOutput: 'error', lastIssue: 'Audio playback error' });
      }
    },
    [ensureOutputAudioCtx, scheduleTurnCompleteCheck, setStateSynced, updateHealth]
  );

  const stopWakeRecognition = useCallback(() => {
    recognitionRunningRef.current = false;
    if (recognitionRestartTimerRef.current !== null) {
      window.clearTimeout(recognitionRestartTimerRef.current);
      recognitionRestartTimerRef.current = null;
    }
    if (recognitionWatchdogRef.current !== null) {
      window.clearInterval(recognitionWatchdogRef.current);
      recognitionWatchdogRef.current = null;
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
    updateHealth({ wakeEngine: 'inactive' });
  }, [updateHealth]);

  const stopMicCapture = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (inputSourceRef.current) {
      try {
        inputSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      inputSourceRef.current = null;
    }
    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      silentGainRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.onstatechange = null;
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.onmute = null;
        t.onunmute = null;
        t.stop();
      });
      micStreamRef.current = null;
    }
    updateHealth({ micStream: 'inactive' });
  }, [updateHealth]);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const closeWebSocket = useCallback(() => {
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    wsReadyRef.current = false;
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close(1000, 'Session ended');
      } catch {
        // Ignore
      }
    }
    updateHealth({ liveConnection: 'inactive' });
  }, [updateHealth]);

  const startWakeRecognitionRef = useRef<() => void>(() => {});
  const connectLiveRef = useRef<(opts?: { initialCommand?: string; isReconnect?: boolean }) => Promise<void>>(
    async () => {}
  );

  const scheduleAutoReconnect = useCallback(
    (reason: string) => {
      if (userEndedRef.current || !sessionActiveRef.current) return;
      clearReconnectTimer();

      const attempt = reconnectAttemptsRef.current;
      if (attempt >= RECONNECT_DELAYS_MS.length) {
        isReconnectingRef.current = false;
        setStateSynced('unavailable');
        updateHealth({
          liveConnection: 'error',
          lastIssue: `Could not recover after ${attempt} attempts (${reason}).`,
        });
        setErrorMessage(
          `Connection interrupted (${reason}). Tap the core to reconnect, Sir.`
        );
        soundEngine.playFailureDoubleTone();
        return;
      }

      const delay = RECONNECT_DELAYS_MS[attempt];
      reconnectAttemptsRef.current = attempt + 1;
      isReconnectingRef.current = true;
      setStateSynced('reconnecting');
      updateHealth({
        liveConnection: 'degraded',
        reconnectCount: reconnectAttemptsRef.current,
        lastIssue: `${reason} — reconnecting in ${(delay / 1000).toFixed(0)}s`,
      });
      console.warn(`[Jarvis Health] ${reason}; reconnect attempt ${reconnectAttemptsRef.current} in ${delay}ms`);

      reconnectTimerRef.current = window.setTimeout(() => {
        if (userEndedRef.current || !sessionActiveRef.current) return;
        if (!navigator.onLine) {
          scheduleAutoReconnect('Waiting for network');
          return;
        }
        void connectLiveRef.current({ isReconnect: true });
      }, delay);
    },
    [clearReconnectTimer, setStateSynced, updateHealth]
  );

  const endLiveSession = useCallback(
    (options?: { playSound?: boolean; keepWakeListening?: boolean }) => {
      userEndedRef.current = true;
      isReconnectingRef.current = false;
      reconnectAttemptsRef.current = 0;
      clearReconnectTimer();

      sessionActiveRef.current = false;
      setSessionActive(false);
      setSessionStartedAt(null);
      setIsConnecting(false);
      setIsMuted(false);
      isMutedRef.current = false;
      pendingInitialTextRef.current = null;
      userSpokeRecentlyRef.current = false;
      soundEngine.setUserSpeaking(false);
      setUserSpeaking(false);
      soundEngine.stopThinkingShimmer();
      outputCaptionBufferRef.current = '';
      inputCaptionBufferRef.current = '';

      if (interruptTimerRef.current !== null) {
        window.clearTimeout(interruptTimerRef.current);
        interruptTimerRef.current = null;
      }

      const endingSessionId = activeSessionIdRef.current;
      const shouldSummarize = Boolean(endingSessionId && hasUnsummarizedTurnsRef.current);
      activeSessionIdRef.current = null;
      hasUnsummarizedTurnsRef.current = false;
      setResearchInFlight(null);
      researchWasActiveRef.current = false;

      stopOutputPlayback();
      stopMicCapture();
      closeWebSocket();
      setAudioLevel(0);
      setStateSynced('standby');
      scheduleCaptionFade(1200);

      if (shouldSummarize && endingSessionId) {
        void finalizeAndSummarizeConversation(endingSessionId);
      }

      if (options?.playSound) {
        soundEngine.playListeningStop();
      }

      if (options?.keepWakeListening !== false && wakeWordEnabledRef.current) {
        window.setTimeout(() => {
          if (!sessionActiveRef.current && wakeWordEnabledRef.current) {
            startWakeRecognitionRef.current();
          }
        }, 350);
      }
    },
    [
      clearReconnectTimer,
      closeWebSocket,
      scheduleCaptionFade,
      setStateSynced,
      stopMicCapture,
      stopOutputPlayback,
    ]
  );

  const acquireMicStream = useCallback(async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      updateHealth({ micStream: 'error', lastIssue: 'Browser microphone API unavailable' });
      setStateSynced('unavailable');
      setErrorMessage(
        'Microphone access is not available in this browser. Please use a modern browser over HTTPS.'
      );
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      updateHealth({ micPermission: 'granted', micStream: 'ok' });

      // Detect mic unplug / device drop immediately so UI never lies saying "Listening"
      stream.getAudioTracks().forEach((track) => {
        track.onended = () => {
          console.warn('[Jarvis Health] Microphone track ended unexpectedly');
          updateHealth({ micStream: 'error', lastIssue: 'Microphone stream ended' });
          if (sessionActiveRef.current && !userEndedRef.current) {
            scheduleAutoReconnect('Microphone disconnected');
          }
        };
        track.onmute = () => {
          console.warn('[Jarvis Health] Microphone track muted by OS/browser');
          updateHealth({ micStream: 'degraded', lastIssue: 'Microphone temporarily muted by system' });
        };
        track.onunmute = () => {
          updateHealth({ micStream: 'ok', lastIssue: null });
        };
      });

      return stream;
    } catch (err) {
      console.error('[Jarvis] Microphone permission/device error:', err);
      const domErr = err as { name?: string };
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        updateHealth({
          micPermission: 'denied',
          micStream: 'error',
          lastIssue: 'Microphone permission denied',
        });
        setErrorMessage(
          'Microphone access was denied. Please allow microphone permission in your browser settings and try again.'
        );
      } else if (domErr?.name === 'NotFoundError') {
        updateHealth({ micStream: 'error', lastIssue: 'No microphone detected' });
        setErrorMessage('No microphone was found on this device.');
      } else {
        updateHealth({ micStream: 'error', lastIssue: 'Microphone could not be opened' });
        setErrorMessage('Could not access your microphone. Please check your device audio settings.');
      }
      soundEngine.playFailureDoubleTone();
      return null;
    }
  }, [scheduleAutoReconnect, setStateSynced, updateHealth]);

  const attachMicPipeline = useCallback(
    (stream: MediaStream) => {
      if (processorRef.current) {
        processorRef.current.onaudioprocess = null;
        try {
          processorRef.current.disconnect();
        } catch {
          // Ignore
        }
      }
      if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
        inputCtxRef.current.close().catch(() => {});
      }

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const inputCtx = new AudioCtx({ sampleRate: 16000 });
        inputCtxRef.current = inputCtx;
        inputCtx.onstatechange = () => {
          if (inputCtx.state === 'suspended' && sessionActiveRef.current && !userEndedRef.current) {
            updateHealth({ micStream: 'degraded', lastIssue: 'Input audio suspended — resuming' });
            void inputCtx.resume().catch(() => {});
          } else if (inputCtx.state === 'running' && stream.active) {
            updateHealth({ micStream: 'ok' });
          }
        };
        if (inputCtx.state === 'suspended') {
          void inputCtx.resume().catch(() => {});
        }

        const source = inputCtx.createMediaStreamSource(stream);
        inputSourceRef.current = source;

        const processor = inputCtx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;

        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;
        silentGainRef.current = silentGain;

        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        processor.onaudioprocess = (ev) => {
          if (!sessionActiveRef.current || isMutedRef.current) return;
          const socket = wsRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN || !wsReadyRef.current) {
            return;
          }

          const floatData = ev.inputBuffer.getChannelData(0);
          let sqSum = 0;
          for (let i = 0; i < floatData.length; i++) {
            sqSum += floatData[i] * floatData[i];
          }
          const rms = Math.min(1, Math.sqrt(sqSum / floatData.length) * 4.5);

          if (visualStateRef.current !== 'speaking' && visualStateRef.current !== 'interrupted') {
            setAudioLevel(rms);
          }

          const now = Date.now();
          if (rms > 0.09) {
            userSpokeRecentlyRef.current = true;
            lastVoiceAtRef.current = now;
            soundEngine.setUserSpeaking(true);
            setUserSpeaking(true);
            if (visualStateRef.current === 'thinking') {
              setStateSynced('listening');
            }
          } else if (userSpokeRecentlyRef.current && now - lastVoiceAtRef.current > 750) {
            soundEngine.setUserSpeaking(false);
            setUserSpeaking(false);
            if (
              visualStateRef.current === 'listening' &&
              now - lastVoiceAtRef.current > 1100
            ) {
              userSpokeRecentlyRef.current = false;
              setStateSynced('thinking');
            }
          }

          const int16 = downsampleTo16kHzInt16(floatData, inputCtx.sampleRate);
          const pcmBase64 = bytesToBase64(new Uint8Array(int16.buffer));
          try {
            socket.send(JSON.stringify({ type: 'audio', data: pcmBase64 }));
          } catch {
            // Handled by WS close/error recovery
          }
        };
      } catch (err) {
        console.error('[Jarvis] Input audio setup error:', err);
        updateHealth({ micStream: 'error', lastIssue: 'Audio input pipeline failed' });
        setErrorMessage('Could not initialize audio input streaming.');
      }
    },
    [setStateSynced, updateHealth]
  );

  const connectLive = useCallback(
    async (opts?: { initialCommand?: string; isReconnect?: boolean }) => {
      const isReconnect = Boolean(opts?.isReconnect);
      userEndedRef.current = false;
      setErrorMessage(null);
      ensureOutputAudioCtx();
      stopWakeRecognition();

      if (!isReconnect) {
        setIsConnecting(true);
        setStateSynced('thinking');
        activeSessionIdRef.current = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        hasUnsummarizedTurnsRef.current = false;
        pendingInitialTextRef.current = opts?.initialCommand?.trim() || null;
        outputCaptionBufferRef.current = '';
        inputCaptionBufferRef.current = '';
      } else {
        setStateSynced('reconnecting');
      }

      // Reuse existing live mic track if healthy; otherwise acquire fresh stream
      let stream = micStreamRef.current;
      const hasLiveTrack = Boolean(
        stream && stream.active && stream.getAudioTracks().some((t) => t.readyState === 'live')
      );
      if (!hasLiveTrack) {
        stream = await acquireMicStream();
        if (!stream) {
          setIsConnecting(false);
          if (isReconnect) {
            scheduleAutoReconnect('Microphone unavailable');
          } else {
            setStateSynced('unavailable');
          }
          return;
        }
        micStreamRef.current = stream;
      }

      closeWebSocket();
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/live?voice=${encodeURIComponent(
        selectedVoiceRef.current
      )}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      sessionActiveRef.current = true;
      setSessionActive(true);
      if (!isReconnect) {
        setSessionStartedAt(Date.now());
      }
      updateHealth({ liveConnection: 'degraded' });

      ws.onopen = () => {
        lastPongAtRef.current = Date.now();
        if (pingIntervalRef.current !== null) {
          window.clearInterval(pingIntervalRef.current);
        }
        // Real heartbeat watchdog (detects silently dropped connections)
        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (Date.now() - lastPongAtRef.current > 24000) {
            console.warn('[Jarvis Health] Heartbeat pong timed out; forcing reconnect');
            ws.close(4000, 'Heartbeat timeout');
            return;
          }
          try {
            ws.send(JSON.stringify({ type: 'ping' }));
          } catch {
            // Triggered by onclose
          }
        }, 12000);
      };

      ws.onmessage = (event) => {
        let msg: {
          type?: string;
          data?: string;
          text?: string;
          error?: string;
          name?: HologramCommandPayload['name'];
          args?: Record<string, unknown>;
        };
        try {
          msg = JSON.parse(String(event.data)) as typeof msg;
        } catch {
          return;
        }

        if (msg.type === 'pong') {
          lastPongAtRef.current = Date.now();
          return;
        }

        if (msg.type === 'ready') {
          wsReadyRef.current = true;
          lastPongAtRef.current = Date.now();
          isReconnectingRef.current = false;
          reconnectAttemptsRef.current = 0;
          setIsConnecting(false);
          updateHealth({
            liveConnection: 'ok',
            lastIssue: isReconnect ? null : null,
            ...(isReconnect ? { lastRecoveryAt: Date.now() } : {}),
          });

          if (isReconnect) {
            soundEngine.playListeningStart();
          }

          attachMicPipeline(stream!);

          // Always send fresh local date, time, time zone & fetched weather at session start
          const timeWeatherNote = buildTimeAndWeatherContext();
          try {
            ws.send(JSON.stringify({ type: 'contextNote', text: timeWeatherNote }));
          } catch {
            // Non-critical
          }

          // Silently restore recent conversation context on reconnect (no repeated greeting!)
          if (isReconnect && recentContextRef.current.length > 0) {
            const summary = recentContextRef.current
              .map((t) => `${t.role === 'user' ? 'Sir' : 'JARVIS'}: ${t.text}`)
              .join('\n');
            ws.send(
              JSON.stringify({
                type: 'contextNote',
                text: `System note: The voice connection just recovered cleanly. Do not repeat your welcome greeting. Previous turns:\n${summary}`,
              })
            );
            setStateSynced('listening');
            return;
          }

          const initial = pendingInitialTextRef.current;
          pendingInitialTextRef.current = null;
          // Load persistent memory summary & recent history from IndexedDB silently at startup
          void loadStartupMemoryContext().then(({ contextNote }) => {
            if (ws.readyState === WebSocket.OPEN && contextNote) {
              try {
                ws.send(JSON.stringify({ type: 'contextNote', text: contextNote }));
              } catch {
                // Non-critical
              }
            }
          }).finally(() => {
            if (ws.readyState !== WebSocket.OPEN) return;
            if (initial) {
              pushContextTurn('user', initial);
              setCaptionSpeaker('user');
              setLiveCaption(initial);
              setStateSynced('thinking');
              ws.send(JSON.stringify({ type: 'text', text: initial }));
            } else {
              soundEngine.playListeningStart();
              setStateSynced('listening');
            }
          });
        } else if (msg.type === 'audio' && typeof msg.data === 'string') {
          turnCompletePendingRef.current = false;
          playPcm24kChunk(msg.data);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          outputCaptionBufferRef.current = '';
          inputCaptionBufferRef.current = (
            inputCaptionBufferRef.current + ' ' + msg.text.trim()
          )
            .replace(/\s+/g, ' ')
            .trim()
            .slice(-180);
          setCaptionSpeaker('user');
          setLiveCaption(inputCaptionBufferRef.current);
          if (captionClearTimerRef.current !== null) {
            window.clearTimeout(captionClearTimerRef.current);
          }
        } else if (msg.type === 'outputTranscript' && msg.text) {
          if (inputCaptionBufferRef.current) {
            pushContextTurn('user', inputCaptionBufferRef.current);
            inputCaptionBufferRef.current = '';
          }
          const prev = outputCaptionBufferRef.current;
          const chunk = msg.text;
          const needsSpace =
            prev.length > 0 &&
            !/\s$/.test(prev) &&
            !/^[\s,.;:!?'"’”)]/.test(chunk) &&
            /[.!?]$/.test(prev);
          outputCaptionBufferRef.current = (
            prev + (needsSpace ? ' ' : '') + chunk
          )
            .replace(/\s+/g, ' ')
            .trim()
            .slice(-220);
          setCaptionSpeaker('jarvis');
          setLiveCaption(outputCaptionBufferRef.current);
          if (captionClearTimerRef.current !== null) {
            window.clearTimeout(captionClearTimerRef.current);
          }
        } else if (msg.type === 'interrupted') {
          triggerInterruptedVisual();
        } else if (msg.type === 'turnComplete') {
          if (outputCaptionBufferRef.current) {
            pushContextTurn('jarvis', outputCaptionBufferRef.current);
          }
          turnCompletePendingRef.current = true;
          outputCaptionBufferRef.current = '';
          scheduleTurnCompleteCheck();
        } else if (msg.type === 'researchStatus') {
          const active = Boolean((msg as { active?: boolean }).active);
          const q = typeof (msg as { query?: string }).query === 'string'
            ? (msg as { query?: string }).query!
            : '';
          if (researchWasActiveRef.current && !active) {
            soundEngine.playTaskComplete();
          }
          researchWasActiveRef.current = active;
          setResearchInFlight(active ? { active: true, query: q } : null);
        } else if (msg.type === 'hologramCommand' && msg.name) {
          onHologramCommandRef.current?.({
            name: msg.name,
            args: msg.args ?? {},
          });
        } else if (msg.type === 'error') {
          console.error('[Jarvis Live error]', msg.error);
          updateHealth({ liveConnection: 'error', lastIssue: msg.error || 'Live service error' });
          setErrorMessage(msg.error || 'Live voice connection encountered an error.');
          soundEngine.playFailureDoubleTone();
        } else if (msg.type === 'closed') {
          if (wsRef.current === ws && !userEndedRef.current && sessionActiveRef.current) {
            scheduleAutoReconnect('Live session expired or closed');
          }
        }
      };

      ws.onerror = (err) => {
        console.error('[Jarvis WebSocket error]', err);
        updateHealth({ liveConnection: 'degraded', lastIssue: 'WebSocket connection error' });
      };

      ws.onclose = (ev) => {
        if (wsRef.current !== ws) return;
        wsReadyRef.current = false;
        if (!userEndedRef.current && sessionActiveRef.current) {
          scheduleAutoReconnect(ev.reason || 'Voice connection dropped');
        }
      };
    },
    [
      acquireMicStream,
      attachMicPipeline,
      closeWebSocket,
      ensureOutputAudioCtx,
      playPcm24kChunk,
      pushContextTurn,
      scheduleAutoReconnect,
      scheduleTurnCompleteCheck,
      setStateSynced,
      stopWakeRecognition,
      triggerInterruptedVisual,
      updateHealth,
    ]
  );

  connectLiveRef.current = connectLive;

  const startLiveSession = useCallback(
    async (initialCommand?: string) => {
      soundEngine.unlock();
      if (sessionActiveRef.current && wsReadyRef.current) {
        if (initialCommand && wsRef.current) {
          pushContextTurn('user', initialCommand);
          wsRef.current.send(JSON.stringify({ type: 'text', text: initialCommand }));
          setStateSynced('thinking');
        }
        return;
      }
      await connectLive({ initialCommand, isReconnect: false });
    },
    [connectLive, pushContextTurn, setStateSynced]
  );

  const sendTextMessage = useCallback(
    (text: string): boolean => {
      const cleaned = text.trim();
      if (!cleaned) return false;
      soundEngine.unlock();
      if (sessionActiveRef.current && wsReadyRef.current && wsRef.current) {
        pushContextTurn('user', cleaned);
        setCaptionSpeaker('user');
        setLiveCaption(cleaned);
        setStateSynced('thinking');
        wsRef.current.send(JSON.stringify({ type: 'text', text: cleaned }));
        return true;
      }
      void startLiveSession(cleaned);
      return false;
    },
    [pushContextTurn, setStateSynced, startLiveSession]
  );

  const manualInterrupt = useCallback(() => {
    if (!sessionActiveRef.current) return;
    if (visualStateRef.current === 'speaking') {
      triggerInterruptedVisual();
    }
  }, [triggerInterruptedVisual]);

  const startWakeRecognition = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !wakeWordEnabledRef.current || sessionActiveRef.current) {
      return;
    }

    stopWakeRecognition();

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang =
      typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')
        ? navigator.language
        : 'en-GB';
    rec.maxAlternatives = 3;

    rec.onresult = (event) => {
      if (sessionActiveRef.current || !wakeWordEnabledRef.current) return;
      recognitionRunningRef.current = true;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        let chosenTranscript = result[0]?.transcript ?? '';
        let chosenConfidence = result[0]?.confidence ?? 0.85;
        for (let a = 1; a < result.length; a++) {
          const alt = result[a];
          if (alt?.transcript && /\b(?:jarv[ieau]s|jervis|jarves|jarvice)\b/i.test(alt.transcript)) {
            chosenTranscript = alt.transcript;
            chosenConfidence = Math.max(chosenConfidence, alt.confidence || 0.78);
            break;
          }
        }

        const combined = utteranceBufferRef.current.push(
          chosenTranscript,
          chosenConfidence,
          Boolean(result.isFinal)
        );
        const avgConf = utteranceBufferRef.current.getAverageConfidence();

        const match = parseWakeWord(combined, {
          sensitivity: wakeSensitivityRef.current,
          speechConfidence: avgConf,
        });
        if (!match.matched) continue;

        const now = Date.now();
        if (now - lastWakeAtRef.current < 1800) continue;

        const dispatchWake = (utterance: string) => {
          if (sessionActiveRef.current || !wakeWordEnabledRef.current) return;
          lastWakeAtRef.current = Date.now();
          utteranceBufferRef.current.clear();
          if (wakeDispatchTimerRef.current !== null) {
            window.clearTimeout(wakeDispatchTimerRef.current);
            wakeDispatchTimerRef.current = null;
          }
          soundEngine.playListeningStart();
          void startLiveSession(utterance || undefined);
        };

        if (result.isFinal) {
          dispatchWake(match.fullUtterance);
          return;
        }

        if (wakeDispatchTimerRef.current !== null) {
          window.clearTimeout(wakeDispatchTimerRef.current);
        }
        wakeDispatchTimerRef.current = window.setTimeout(() => {
          const latest = utteranceBufferRef.current.getCombinedText();
          dispatchWake(latest || match.fullUtterance);
        }, 550);
      }
    };

    rec.onerror = (ev) => {
      recognitionRunningRef.current = false;
      if (ev.error === 'not-allowed' || ev.error === 'permission-denied') {
        console.error('[Jarvis Wake Word] Microphone permission denied');
        wakeWordEnabledRef.current = false;
        setWakeWordEnabled(false);
        stopWakeRecognition();
        updateHealth({
          micPermission: 'denied',
          wakeEngine: 'error',
          lastIssue: 'Wake-word microphone permission denied',
        });
        setErrorMessage(
          'Microphone permission was denied. Allow microphone access in your browser to use "Jarvis" wake word.'
        );
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        console.error('[Jarvis Wake Word error]', ev.error, ev.message);
        updateHealth({
          wakeEngine: 'degraded',
          lastIssue: `Wake engine hiccup (${ev.error}) — recovering`,
        });
      }
    };

    rec.onend = () => {
      recognitionRunningRef.current = false;
      if (!wakeWordEnabledRef.current || sessionActiveRef.current) return;
      if (recognitionRestartTimerRef.current !== null) {
        window.clearTimeout(recognitionRestartTimerRef.current);
      }
      recognitionRestartTimerRef.current = window.setTimeout(() => {
        if (wakeWordEnabledRef.current && !sessionActiveRef.current) {
          startWakeRecognitionRef.current();
        }
      }, 300);
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      recognitionRunningRef.current = true;
      updateHealth({ wakeEngine: 'ok' });

      // Stall watchdog: silently restarts wake recognition if browser suspends it without firing onend
      recognitionWatchdogRef.current = window.setInterval(() => {
        if (
          wakeWordEnabledRef.current &&
          !sessionActiveRef.current &&
          !recognitionRunningRef.current &&
          document.visibilityState === 'visible'
        ) {
          startWakeRecognitionRef.current();
        }
      }, 8000);
    } catch {
      recognitionRunningRef.current = false;
      updateHealth({ wakeEngine: 'degraded' });
    }
  }, [startLiveSession, stopWakeRecognition, updateHealth]);

  startWakeRecognitionRef.current = startWakeRecognition;

  // Global OS / Network / Visibility / Audio-Device Auto-Recovery Listeners
  useEffect(() => {
    const onOnline = () => {
      updateHealth({ network: 'online', lastIssue: null });
      if (sessionActiveRef.current && !wsReadyRef.current && !userEndedRef.current) {
        scheduleAutoReconnect('Network restored');
      }
      if (wakeWordEnabledRef.current && !sessionActiveRef.current) {
        startWakeRecognitionRef.current();
      }
    };

    const onOffline = () => {
      updateHealth({ network: 'offline', lastIssue: 'Network offline' });
      if (sessionActiveRef.current && !userEndedRef.current) {
        setStateSynced('reconnecting');
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (outputCtxRef.current?.state === 'suspended') {
          void outputCtxRef.current.resume().catch(() => {});
        }
        if (inputCtxRef.current?.state === 'suspended') {
          void inputCtxRef.current.resume().catch(() => {});
        }
        if (sessionActiveRef.current && !wsReadyRef.current && !userEndedRef.current) {
          scheduleAutoReconnect('Returned to foreground');
        } else if (
          wakeWordEnabledRef.current &&
          !sessionActiveRef.current &&
          !recognitionRunningRef.current
        ) {
          startWakeRecognitionRef.current();
        }
      }
    };

    const onDeviceChange = () => {
      if (sessionActiveRef.current && !userEndedRef.current) {
        const alive = micStreamRef.current
          ?.getAudioTracks()
          .some((t) => t.readyState === 'live');
        if (!alive) {
          scheduleAutoReconnect('Audio device changed');
        }
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, [scheduleAutoReconnect, setStateSynced, updateHealth]);

  const toggleWakeWord = useCallback(async () => {
    if (wakeWordEnabledRef.current) {
      wakeWordEnabledRef.current = false;
      setWakeWordEnabled(false);
      stopWakeRecognition();
      return;
    }

    if (!getSpeechRecognitionCtor()) {
      setErrorMessage(
        'Continuous wake-word detection is not supported in this browser (use Chrome, Edge, or Safari). Tap the core to start a live voice session directly.'
      );
      return;
    }

    setErrorMessage(null);
    ensureOutputAudioCtx();

    try {
      const checkStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      checkStream.getTracks().forEach((t) => t.stop());
      updateHealth({ micPermission: 'granted' });
    } catch {
      updateHealth({ micPermission: 'denied', wakeEngine: 'error' });
      setErrorMessage(
        'Microphone access was denied. Please allow microphone access to enable "Jarvis" wake word.'
      );
      return;
    }

    wakeWordEnabledRef.current = true;
    setWakeWordEnabled(true);
    soundEngine.unlock();
    soundEngine.playListeningStart();
    if (!sessionActiveRef.current) {
      startWakeRecognition();
    }
  }, [ensureOutputAudioCtx, startWakeRecognition, stopWakeRecognition, updateHealth]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;

      // Genuinely disable or re-enable live OS microphone tracks
      if (micStreamRef.current) {
        micStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = !next;
        });
      }

      if (next) {
        setAudioLevel(0);
        soundEngine.setUserSpeaking(false);
        setUserSpeaking(false);
        // Stop wake word engine while muted so JARVIS truly stops listening
        stopWakeRecognition();
        updateHealth({ micStream: sessionActiveRef.current ? 'degraded' : 'inactive' });
      } else {
        // Re-check microphone track liveness when unmuting during an active session
        if (sessionActiveRef.current) {
          const hasLive = Boolean(
            micStreamRef.current?.active &&
              micStreamRef.current.getAudioTracks().some((t) => t.readyState === 'live')
          );
          if (!hasLive) {
            void acquireMicStream().then((fresh) => {
              if (!fresh) {
                isMutedRef.current = true;
                setIsMuted(true);
                return;
              }
              micStreamRef.current = fresh;
              attachMicPipeline(fresh);
              updateHealth({ micStream: 'ok', lastIssue: null });
            });
          } else {
            updateHealth({ micStream: 'ok', lastIssue: null });
          }
        } else if (wakeWordEnabledRef.current) {
          startWakeRecognitionRef.current();
        }
      }
      return next;
    });
  }, [acquireMicStream, attachMicPipeline, stopWakeRecognition, updateHealth]);

  const changeVoice = useCallback(
    (voice: JarvisVoice) => {
      setSelectedVoice(voice);
      selectedVoiceRef.current = voice;
      if (sessionActiveRef.current) {
        void connectLiveRef.current({ isReconnect: true });
      }
    },
    []
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      userEndedRef.current = true;
      wakeWordEnabledRef.current = false;
      sessionActiveRef.current = false;
      clearReconnectTimer();
      stopWakeRecognition();
      stopMicCapture();
      stopOutputPlayback();
      closeWebSocket();
      soundEngine.setUserSpeaking(false);
      soundEngine.stopThinkingShimmer();
      if (wakeDispatchTimerRef.current !== null) {
        window.clearTimeout(wakeDispatchTimerRef.current);
      }
      if (interruptTimerRef.current !== null) {
        window.clearTimeout(interruptTimerRef.current);
      }
      if (captionClearTimerRef.current !== null) {
        window.clearTimeout(captionClearTimerRef.current);
      }
      if (outputCtxRef.current && outputCtxRef.current.state !== 'closed') {
        outputCtxRef.current.close().catch(() => {});
      }
    };
  }, [clearReconnectTimer, closeWebSocket, stopMicCapture, stopOutputPlayback, stopWakeRecognition]);

  return {
    visualState,
    sessionActive,
    sessionStartedAt,
    userSpeaking,
    isConnecting,
    isMuted,
    wakeWordEnabled,
    wakeSensitivity,
    wakeWordSupported,
    selectedVoice,
    audioLevel,
    liveCaption,
    captionSpeaker,
    errorMessage,
    health,
    researchInFlight,
    clearError: () => setErrorMessage(null),
    startLiveSession,
    sendTextMessage,
    sendContextNote,
    endLiveSession,
    manualInterrupt,
    toggleWakeWord,
    setWakeSensitivity,
    toggleMute,
    changeVoice,
  };
}
