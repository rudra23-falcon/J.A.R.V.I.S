/**
 * Real-Time On-Device MediaPipe Gesture Recognizer (@mediapipe/tasks-vision)
 * - Uses official MediaPipe GestureRecognizer (GPU delegate with automatic CPU fallback).
 * - Completely independent from Gemini Live / AI reasoning.
 * - Webcam frames stay 100% in memory on device; never uploaded or stored.
 * - Camera permission is requested ONLY after a direct user interaction.
 * - Zero `await` occurs before `getUserMedia(...)` so iOS Safari preserves user activation.
 * - Initializes MediaPipe GestureRecognizer ONLY after camera access & playback succeed.
 * - Separates permission status, initialization stage, and active tracking status.
 * - Stops all camera tracks immediately when disabled, failed after open, or unmounted.
 *
 * Supported gestures:
 *   • Open Palm       → Activate gesture control / reveal holographic layer
 *   • Closed Fist     → Deactivate gesture control / retract holographic layer
 *   • Pinch           → Select holographic element & zoom via pinch-distance change
 *   • Index Finger    → Smoothly move, tilt, rotate central core & navigate panels
 *   • Victory         → Switch between interface modes (Core / Panels / Focus)
 *   • Thumb Up        → Confirm active selection or dialog
 *   • Two-hand span   → Scale active 3D hologram
 */

import {
  FilesetResolver,
  GestureRecognizer,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';

export type GestureStatus = 'off' | 'loading' | 'tracking' | 'error';

export type DevicePermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

export type GestureInitStage =
  | 'idle'
  | 'checking-api'
  | 'requesting-camera'
  | 'loading-model'
  | 'ready'
  | 'error';

export type GestureErrorCode =
  | 'insecure-context'
  | 'unsupported'
  | 'permission-denied'
  | 'no-camera'
  | 'camera-busy'
  | 'overconstrained'
  | 'video-play'
  | 'model-load'
  | 'unknown';

export type GestureControlMode = 'standby' | 'active';

export type ActiveGestureLabel =
  | 'idle'
  | 'open palm'
  | 'closed fist'
  | 'pinch'
  | 'index'
  | 'victory'
  | 'thumb up'
  | 'scale';

export type GestureEvent =
  | { type: 'activate' }
  | { type: 'deactivate' }
  | {
      type: 'core_move';
      /** Normalized offset from center in [-1, 1], mirrored to match user view */
      nx: number;
      ny: number;
      /** Smoothed frame delta for gentle rotation & swipe feedback */
      vx: number;
      vy: number;
      /** Active fingertip screen fraction [0, 1] for subtle reticle feedback */
      px: number;
      py: number;
      /** True while actively steering with index finger */
      steering: boolean;
    }
  | { type: 'pinch_select' }
  | { type: 'pinch_zoom'; delta: number }
  | { type: 'switch_mode' }
  | { type: 'confirm' }
  | { type: 'scale'; delta: number }
  | { type: 'release' };

export interface GestureSnapshot {
  status: GestureStatus;
  permissionState: DevicePermissionState;
  initStage: GestureInitStage;
  cameraActive: boolean;
  controlMode: GestureControlMode;
  handsDetected: number;
  activeGesture: ActiveGestureLabel;
  confidence: number;
  delegate: 'GPU' | 'CPU' | null;
  errorCode?: GestureErrorCode;
  error?: string;
}

// Version-matched to installed @mediapipe/tasks-vision@1.5.0
const WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const GESTURE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

const MIN_GESTURE_CONFIDENCE = 0.62;
const TARGET_FRAME_INTERVAL_MS = 33; // ~30 FPS inference keeps main UI fluid at 60 FPS

export function isEmbeddedPreviewFrame(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    // Cross-origin frame access throws -> definitely embedded
    return true;
  }
}

export function isSecureForPermissions(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

/**
 * Passive read-only camera permission query for UI display.
 * Never call with `await` ahead of `getUserMedia` (breaks iOS Safari gesture activation).
 */
export async function queryCameraPermission(): Promise<DevicePermissionState> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unsupported';
  }
  if (!navigator.permissions?.query) return 'unknown';
  try {
    const res = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    if (res.state === 'granted' || res.state === 'prompt' || res.state === 'denied') {
      return res.state;
    }
    return 'unknown';
  } catch {
    // iOS Safari may reject 'camera' in Permissions API
    return 'unknown';
  }
}

function buildCameraDeniedMessage(): string {
  if (isEmbeddedPreviewFrame()) {
    return 'Camera access was blocked or denied. If no permission prompt appeared inside the embedded AI Studio preview, open this app directly over HTTPS in Safari/Chrome and allow Camera (on iPhone: Settings → Safari → Camera).';
  }
  return 'Camera permission was denied. Allow Camera access in your browser site settings (on iPhone: Settings → Safari → Camera), then try again.';
}

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(
  lm: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number,
  wrist: NormalizedLandmark
): boolean {
  return dist2D(lm[tipIdx], wrist) > dist2D(lm[pipIdx], wrist) * 1.12;
}

function measurePinch(lm: NormalizedLandmark[]): {
  isPinching: boolean;
  ratio: number;
  indexOnly: boolean;
} {
  const wrist = lm[0];
  const handSize = Math.max(0.08, dist2D(wrist, lm[9]));
  const ratio = dist2D(lm[4], lm[8]) / handSize;

  const indexExt = isFingerExtended(lm, 8, 6, wrist);
  const middleExt = isFingerExtended(lm, 12, 10, wrist);
  const ringExt = isFingerExtended(lm, 16, 14, wrist);
  const pinkyExt = isFingerExtended(lm, 20, 18, wrist);

  const indexOnly = indexExt && !middleExt && !ringExt && !pinkyExt;
  const isPinching = ratio < 0.36 && (middleExt || ringExt || pinkyExt || ratio < 0.24);
  return { isPinching, ratio, indexOnly };
}

async function requestFrontCameraStream(): Promise<MediaStream> {
  const preferred: MediaStreamConstraints = {
    video: {
      facingMode: { ideal: 'user' },
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30, max: 30 },
    },
    audio: false,
  };

  try {
    return await navigator.mediaDevices.getUserMedia(preferred);
  } catch (err) {
    const domErr = err as { name?: string };
    // Fall back for mobile Safari / cameras that reject strict frameRate/dimension constraints
    if (
      domErr?.name === 'OverconstrainedError' ||
      domErr?.name === 'ConstraintNotSatisfiedError' ||
      domErr?.name === 'TypeError'
    ) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
      } catch (err2) {
        const domErr2 = err2 as { name?: string };
        if (
          domErr2?.name === 'OverconstrainedError' ||
          domErr2?.name === 'ConstraintNotSatisfiedError'
        ) {
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        throw err2;
      }
    }
    throw err;
  }
}

export class JarvisGestureController {
  private recognizer: GestureRecognizer | null = null;
  private delegate: 'GPU' | 'CPU' | null = null;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private previewVideo: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private running = false;
  private starting = false;
  private permissionState: DevicePermissionState = 'unknown';
  private controlMode: GestureControlMode = 'active';
  private lastVideoTime = -1;
  private lastInferenceAt = 0;

  // EMA smoothing & gesture debouncing states
  private smoothX: number | null = null;
  private smoothY: number | null = null;
  private smoothHandSize: number | null = null;
  private smoothPinchRatio: number | null = null;
  private smoothTwoHandSpan: number | null = null;
  private wasPinching = false;
  private lastHandSeenAt = 0;
  private releasedEmitted = true;

  // Hold timers & cooldown timestamps
  private openPalmHoldStart: number | null = null;
  private closedFistHoldStart: number | null = null;
  private lastActivateAt = 0;
  private lastDeactivateAt = 0;
  private lastVictoryAt = 0;
  private lastConfirmAt = 0;
  private lastPinchSelectAt = 0;
  private lastStatusEmitAt = 0;
  private lastEmitLabel: ActiveGestureLabel = 'idle';
  private lastEmitHands = -1;
  private lastEmitMode: GestureControlMode = 'active';

  private onGesture: (event: GestureEvent) => void;
  private onStatus: (snapshot: GestureSnapshot) => void;

  constructor(
    onGesture: (event: GestureEvent) => void,
    onStatus: (snapshot: GestureSnapshot) => void
  ) {
    this.onGesture = onGesture;
    this.onStatus = onStatus;
  }

  public setPreviewElement(el: HTMLVideoElement | null) {
    this.previewVideo = el;
    if (el && this.stream) {
      el.setAttribute('playsinline', '');
      el.setAttribute('muted', '');
      el.playsInline = true;
      el.muted = true;
      el.srcObject = this.stream;
      void el.play().catch(() => {});
    } else if (el) {
      el.srcObject = null;
    }
  }

  public setPermissionStateHint(state: DevicePermissionState) {
    if (!this.running && !this.starting && this.permissionState === 'unknown') {
      this.permissionState = state;
    }
  }

  public setControlMode(mode: GestureControlMode) {
    this.controlMode = mode;
    this.emitStatus(
      this.lastEmitHands < 0 ? 0 : this.lastEmitHands,
      this.lastEmitLabel,
      0,
      true
    );
  }

  public clearError() {
    if (this.running || this.starting) return;
    this.onStatus({
      status: 'off',
      permissionState: this.permissionState,
      initStage: 'idle',
      cameraActive: false,
      controlMode: 'standby',
      handsDetected: 0,
      activeGesture: 'idle',
      confidence: 0,
      delegate: this.delegate,
    });
  }

  private async ensureRecognizer(): Promise<GestureRecognizer> {
    if (this.recognizer) return this.recognizer;

    const vision = await FilesetResolver.forVisionTasks(WASM_CDN);

    const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
      GestureRecognizer.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: GESTURE_MODEL_URL,
          delegate,
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
        cannedGesturesClassifierOptions: {
          scoreThreshold: MIN_GESTURE_CONFIDENCE,
          categoryAllowlist: [
            'Open_Palm',
            'Closed_Fist',
            'Pointing_Up',
            'Victory',
            'Thumb_Up',
          ],
        },
      });

    try {
      this.recognizer = await createWithDelegate('GPU');
      this.delegate = 'GPU';
    } catch {
      // Automatic fallback for iOS Safari / GPUs where WebGL delegate is unavailable
      this.recognizer = await createWithDelegate('CPU');
      this.delegate = 'CPU';
    }
    return this.recognizer;
  }

  public async start(): Promise<boolean> {
    if (this.running) return true;
    if (this.starting) return false;
    this.starting = true;

    // 1. Synchronous security & API availability checks (zero `await` before getUserMedia!)
    if (!isSecureForPermissions()) {
      this.starting = false;
      this.permissionState = 'unsupported';
      this.onStatus({
        status: 'error',
        permissionState: 'unsupported',
        initStage: 'error',
        cameraActive: false,
        controlMode: 'standby',
        handsDetected: 0,
        activeGesture: 'idle',
        confidence: 0,
        delegate: this.delegate,
        errorCode: 'insecure-context',
        error: 'Camera access requires a secure HTTPS connection (or localhost).',
      });
      return false;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.starting = false;
      this.permissionState = 'unsupported';
      this.onStatus({
        status: 'error',
        permissionState: 'unsupported',
        initStage: 'error',
        cameraActive: false,
        controlMode: 'standby',
        handsDetected: 0,
        activeGesture: 'idle',
        confidence: 0,
        delegate: this.delegate,
        errorCode: 'unsupported',
        error: isEmbeddedPreviewFrame()
          ? 'Camera API is unavailable inside this embedded preview. Open the app URL directly in Safari or Chrome.'
          : 'Camera access (getUserMedia) is not supported in this browser.',
      });
      return false;
    }

    // 2. Request camera permission strictly inside the user gesture call stack
    this.onStatus({
      status: 'loading',
      permissionState: this.permissionState,
      initStage: 'requesting-camera',
      cameraActive: false,
      controlMode: 'standby',
      handsDetected: 0,
      activeGesture: 'idle',
      confidence: 0,
      delegate: this.delegate,
    });

    let acquiredStream: MediaStream;
    try {
      acquiredStream = await requestFrontCameraStream();
      this.stream = acquiredStream;
      this.permissionState = 'granted';
    } catch (err) {
      this.starting = false;
      this.stopInternal(false);
      const domErr = err as { name?: string; message?: string };
      const name = domErr?.name || '';
      let errorCode: GestureErrorCode = 'unknown';
      let message = 'Could not open the camera stream.';

      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError'
      ) {
        this.permissionState = 'denied';
        errorCode = 'permission-denied';
        message = buildCameraDeniedMessage();
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        errorCode = 'no-camera';
        message = 'No camera was detected on this device.';
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        errorCode = 'camera-busy';
        message = 'Camera is already in use by another app or tab.';
      } else if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        errorCode = 'overconstrained';
        message = 'Device camera did not accept the requested video constraints.';
      }

      this.onStatus({
        status: 'error',
        permissionState: this.permissionState,
        initStage: 'error',
        cameraActive: false,
        controlMode: 'standby',
        handsDetected: 0,
        activeGesture: 'idle',
        confidence: 0,
        delegate: this.delegate,
        errorCode,
        error: message,
      });
      return false;
    }

    // 3. Attach stream & start playback (playsinline + muted required on iPhone Safari)
    try {
      const video = document.createElement('video');
      video.srcObject = acquiredStream;
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      video.setAttribute('autoplay', '');
      video.playsInline = true;
      video.muted = true;
      await video.play();
      this.video = video;

      if (this.previewVideo) {
        this.previewVideo.setAttribute('playsinline', '');
        this.previewVideo.setAttribute('muted', '');
        this.previewVideo.playsInline = true;
        this.previewVideo.muted = true;
        this.previewVideo.srcObject = acquiredStream;
        void this.previewVideo.play().catch(() => {});
      }
    } catch {
      this.starting = false;
      this.stopInternal(false);
      this.onStatus({
        status: 'error',
        permissionState: 'granted',
        initStage: 'error',
        cameraActive: false,
        controlMode: 'standby',
        handsDetected: 0,
        activeGesture: 'idle',
        confidence: 0,
        delegate: this.delegate,
        errorCode: 'video-play',
        error: 'Camera permission succeeded, but Safari/browser paused the video stream. Try tapping Enable again.',
      });
      return false;
    }

    // 4. Initialize MediaPipe Gesture Recognizer ONLY AFTER camera access succeeds
    this.onStatus({
      status: 'loading',
      permissionState: 'granted',
      initStage: 'loading-model',
      cameraActive: true,
      controlMode: 'standby',
      handsDetected: 0,
      activeGesture: 'idle',
      confidence: 0,
      delegate: this.delegate,
    });

    try {
      await this.ensureRecognizer();
    } catch {
      // Stop camera tracks immediately so the camera LED does not stay on after a model failure
      this.starting = false;
      this.stopInternal(false);
      this.onStatus({
        status: 'error',
        permissionState: 'granted',
        initStage: 'error',
        cameraActive: false,
        controlMode: 'standby',
        handsDetected: 0,
        activeGesture: 'idle',
        confidence: 0,
        delegate: this.delegate,
        errorCode: 'model-load',
        error: 'Camera access succeeded, but the MediaPipe gesture model failed to load. Check your network connection or content blockers and retry.',
      });
      return false;
    }

    // If user called stop() while model was downloading, cleanly release without activating
    if (!this.starting) {
      this.stopInternal(true);
      return false;
    }

    this.starting = false;
    this.running = true;
    this.controlMode = 'active';
    this.resetTrackingState();
    this.emitStatus(0, 'idle', 0, true);
    this.loop();
    return true;
  }

  private stopInternal(emitOff: boolean) {
    this.running = false;
    this.starting = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.previewVideo) {
      this.previewVideo.pause();
      this.previewVideo.srcObject = null;
    }
    if (this.video) {
      this.video.pause();
      this.video.srcObject = null;
      this.video = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.resetTrackingState();
    this.onGesture({ type: 'release' });
    if (emitOff) {
      this.onStatus({
        status: 'off',
        permissionState: this.permissionState,
        initStage: 'idle',
        cameraActive: false,
        controlMode: 'standby',
        handsDetected: 0,
        activeGesture: 'idle',
        confidence: 0,
        delegate: this.delegate,
      });
    }
  }

  public stop() {
    this.stopInternal(true);
  }

  public dispose() {
    this.stopInternal(false);
    if (this.recognizer) {
      this.recognizer.close();
      this.recognizer = null;
    }
  }

  private resetTrackingState() {
    this.smoothX = null;
    this.smoothY = null;
    this.smoothHandSize = null;
    this.smoothPinchRatio = null;
    this.smoothTwoHandSpan = null;
    this.wasPinching = false;
    this.openPalmHoldStart = null;
    this.closedFistHoldStart = null;
  }

  private loop = () => {
    if (!this.running || !this.video || !this.recognizer) return;

    const now = performance.now();
    if (
      now - this.lastInferenceAt >= TARGET_FRAME_INTERVAL_MS &&
      this.video.currentTime !== this.lastVideoTime &&
      this.video.readyState >= 2
    ) {
      this.lastVideoTime = this.video.currentTime;
      this.lastInferenceAt = now;
      try {
        const result = this.recognizer.recognizeForVideo(this.video, now);
        this.processResult(result.landmarks || [], result.gestures || [], now);
      } catch {
        // Ignore transient dropped frame without interrupting UI
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private processResult(
    landmarks: NormalizedLandmark[][],
    gestures: Array<Array<{ categoryName: string; score: number }>>,
    now: number
  ) {
    if (landmarks.length === 0) {
      this.resetTrackingState();
      if (!this.releasedEmitted && now - this.lastHandSeenAt > 300) {
        this.releasedEmitted = true;
        this.onGesture({ type: 'release' });
      }
      this.emitStatus(0, 'idle', 0);
      return;
    }

    this.lastHandSeenAt = now;
    this.releasedEmitted = false;

    // Two-hand scaling (only when gesture control is active)
    if (landmarks.length >= 2 && this.controlMode === 'active') {
      const a = landmarks[0][0];
      const b = landmarks[1][0];
      const span = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.smoothTwoHandSpan === null) {
        this.smoothTwoHandSpan = span;
      } else {
        const nextSpan = this.smoothTwoHandSpan * 0.72 + span * 0.28;
        const delta = nextSpan - this.smoothTwoHandSpan;
        this.smoothTwoHandSpan = nextSpan;
        if (Math.abs(delta) > 0.004) {
          this.onGesture({ type: 'scale', delta: delta * 2.8 });
        }
      }
      this.openPalmHoldStart = null;
      this.closedFistHoldStart = null;
      this.emitStatus(landmarks.length, 'scale', 0.9);
      return;
    }
    this.smoothTwoHandSpan = null;

    const hand = landmarks[0];
    const topGesture = gestures[0]?.[0];
    const cat = topGesture?.score >= MIN_GESTURE_CONFIDENCE ? topGesture.categoryName : '';
    const conf = topGesture?.score ?? 0;

    const { isPinching, ratio, indexOnly } = measurePinch(hand);

    // 1. Open Palm → Activate gesture control (always listened for, even in standby!)
    if (cat === 'Open_Palm' && !isPinching) {
      this.closedFistHoldStart = null;
      this.wasPinching = false;
      this.smoothPinchRatio = null;
      if (this.openPalmHoldStart === null) {
        this.openPalmHoldStart = now;
      } else if (now - this.openPalmHoldStart > 450 && now - this.lastActivateAt > 900) {
        this.lastActivateAt = now;
        this.openPalmHoldStart = null;
        this.controlMode = 'active';
        this.onGesture({ type: 'activate' });
      }
      this.emitStatus(landmarks.length, 'open palm', conf);
      return;
    }
    this.openPalmHoldStart = null;

    // 2. Closed Fist → Deactivate gesture control (retract panels & release core)
    if (cat === 'Closed_Fist' && !isPinching) {
      this.wasPinching = false;
      this.smoothPinchRatio = null;
      if (this.closedFistHoldStart === null) {
        this.closedFistHoldStart = now;
      } else if (now - this.closedFistHoldStart > 500 && now - this.lastDeactivateAt > 900) {
        this.lastDeactivateAt = now;
        this.closedFistHoldStart = null;
        this.controlMode = 'standby';
        this.onGesture({ type: 'deactivate' });
        this.onGesture({ type: 'release' });
      }
      this.emitStatus(landmarks.length, 'closed fist', conf);
      return;
    }
    this.closedFistHoldStart = null;

    // Ignore movement/selection gestures while in standby (wait for Open Palm to re-activate)
    if (this.controlMode === 'standby') {
      this.emitStatus(landmarks.length, 'idle', conf);
      return;
    }

    // 3. Victory → Switch between interface modes (cooldown 950ms)
    if (cat === 'Victory') {
      this.wasPinching = false;
      this.smoothPinchRatio = null;
      if (now - this.lastVictoryAt > 950) {
        this.lastVictoryAt = now;
        this.onGesture({ type: 'switch_mode' });
      }
      this.emitStatus(landmarks.length, 'victory', conf);
      return;
    }

    // 4. Thumb Up → Confirm selection (cooldown 900ms)
    if (cat === 'Thumb_Up') {
      this.wasPinching = false;
      this.smoothPinchRatio = null;
      if (now - this.lastConfirmAt > 900) {
        this.lastConfirmAt = now;
        this.onGesture({ type: 'confirm' });
      }
      this.emitStatus(landmarks.length, 'thumb up', conf);
      return;
    }

    // Mirror X coordinate so moving your hand right moves the core/cursor right
    const trackPt = cat === 'Pointing_Up' || indexOnly ? hand[8] : hand[9];
    const rawX = 1 - trackPt.x;
    const rawY = trackPt.y;
    const alpha = 0.24;

    const prevX = this.smoothX ?? rawX;
    const prevY = this.smoothY ?? rawY;
    const sx = prevX * (1 - alpha) + rawX * alpha;
    const sy = prevY * (1 - alpha) + rawY * alpha;
    const vx = sx - prevX;
    const vy = sy - prevY;
    this.smoothX = sx;
    this.smoothY = sy;

    // 5. Pinch → Select holographic element (edge trigger) & zoom via pinch-distance change
    if (isPinching) {
      if (!this.wasPinching && now - this.lastPinchSelectAt > 650) {
        this.lastPinchSelectAt = now;
        this.onGesture({ type: 'pinch_select' });
      }
      this.wasPinching = true;

      if (this.smoothPinchRatio === null) {
        this.smoothPinchRatio = ratio;
      } else {
        const nextR = this.smoothPinchRatio * 0.7 + ratio * 0.3;
        const dr = nextR - this.smoothPinchRatio;
        this.smoothPinchRatio = nextR;
        if (Math.abs(dr) > 0.005) {
          this.onGesture({ type: 'pinch_zoom', delta: dr * 3.4 });
        }
      }
      this.emitStatus(landmarks.length, 'pinch', Math.max(conf, 0.85));
      return;
    }

    this.wasPinching = false;
    this.smoothPinchRatio = null;

    // 6. Forward/backward hand-depth movement → Zoom core smoothly in and out
    const palmSize = dist2D(hand[0], hand[9]);
    if (this.smoothHandSize === null) {
      this.smoothHandSize = palmSize;
    } else {
      const nextSize = this.smoothHandSize * 0.8 + palmSize * 0.2;
      const ds = nextSize - this.smoothHandSize;
      this.smoothHandSize = nextSize;
      if (Math.abs(ds) > 0.0045) {
        this.onGesture({ type: 'pinch_zoom', delta: Math.max(-0.08, Math.min(0.08, ds * 4.2)) });
      }
    }

    // 7. Index Finger (Pointing_Up or index extended) → Smoothly move & rotate central core
    const steering = cat === 'Pointing_Up' || indexOnly;
    if (steering) {
      this.onGesture({
        type: 'core_move',
        nx: Math.max(-1, Math.min(1, (sx - 0.5) * 2)),
        ny: Math.max(-1, Math.min(1, (sy - 0.5) * 2)),
        vx,
        vy,
        px: sx,
        py: sy,
        steering: true,
      });
      this.emitStatus(landmarks.length, 'index', Math.max(conf, 0.78));
      return;
    }

    // Subtle hand-movement steering when hand is open/neutral (left/right rotate, move core)
    if (Math.abs(vx) > 0.0025 || Math.abs(vy) > 0.0025) {
      this.onGesture({
        type: 'core_move',
        nx: Math.max(-1, Math.min(1, (sx - 0.5) * 2)),
        ny: Math.max(-1, Math.min(1, (sy - 0.5) * 2)),
        vx,
        vy,
        px: sx,
        py: sy,
        steering: false,
      });
    }

    this.emitStatus(landmarks.length, 'idle', conf);
  }

  private emitStatus(
    handsDetected: number,
    activeGesture: ActiveGestureLabel,
    confidence: number,
    force = false
  ) {
    const now = performance.now();
    const changed =
      activeGesture !== this.lastEmitLabel ||
      handsDetected !== this.lastEmitHands ||
      this.controlMode !== this.lastEmitMode;
    if (!force && !changed && now - this.lastStatusEmitAt < 250) return;
    this.lastEmitLabel = activeGesture;
    this.lastEmitHands = handsDetected;
    this.lastEmitMode = this.controlMode;
    this.lastStatusEmitAt = now;
    this.onStatus({
      status: 'tracking',
      permissionState: 'granted',
      initStage: 'ready',
      cameraActive: true,
      controlMode: this.controlMode,
      handsDetected,
      activeGesture,
      confidence,
      delegate: this.delegate,
    });
  }
}
