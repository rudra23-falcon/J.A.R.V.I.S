import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  MicOff,
  Radio,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  HologramViewport,
  type CameraActionSignal,
  type GlbLoadStatus,
  type HologramGestureHandle,
} from './components/HologramViewport';
import { MinimalCore, type CoreGestureTransform } from './components/MinimalCore';
import {
  BottomStatusStrip,
  TaskStatusCard,
} from './components/WorkingStateCard';
import { CameraPanel } from './components/CameraPanel';
import { GestureIndicator } from './components/GestureIndicator';
import {
  HologramGestureLayer,
  HOLO_PANEL_ITEMS,
  type HoloPanelItem,
  type InterfaceMode,
} from './components/HologramGestureLayer';
import { TeachingOverlay } from './components/TeachingOverlay';
import { TravelPanel } from './components/TravelPanel';
import {
  ComparisonCardOverlay,
  ResearchCardOverlay,
} from './components/ResearchOverlay';
import { NeedsSetupCard } from './components/NeedsSetupCard';
import {
  MemoryConfirmDialog,
  MemoryViewerCard,
} from './components/MemoryOverlay';
import { resolveKnownLocation } from './components/hologram/locations';
import { HOLOGRAM_SUBJECT_SPECS } from './components/hologram/types';
import { useJarvisLive } from './hooks/useJarvisLive';
import { fetchModelCapabilities } from './modules/modelDiscovery';
import {
  formatModelCredit,
  getTrustBadgeMeta,
} from './modules/creditsAndHonesty';
import {
  clearAllMemory,
  deleteMemoryItem,
  findForgetTarget,
  listMemorySnapshot,
} from './modules/persistentMemory';
import { resolveCoreMotionMode } from './modules/minimalCore';
import {
  createFailureTask,
  type ActiveTaskCardState,
} from './modules/workingState';
import { soundEngine, type SoundPreferences } from './modules/soundDesign';
import { LiveClock } from './components/LiveClock';
import {
  buildTimeAndWeatherContext,
  fetchWeatherByManualLocation,
  getCachedWeather,
  getLocalTimeSnapshot,
  getSavedManualLocation,
  queryGeolocationPermission,
  requestLiveWeather,
  type WeatherSnapshot,
} from './modules/timeAndWeather';
import {
  JarvisGestureController,
  queryCameraPermission,
  type DevicePermissionState,
  type GestureSnapshot,
} from './modules/gestureControl';
import {
  loadQuietMode,
  pickProactiveNudge,
  saveQuietMode,
  type ProactiveNudge,
} from './modules/proactiveJarvis';
import {
  resolveTeachingLesson,
  type TeachingSessionState,
} from './modules/teachingMode';
import {
  VOICE_OPTIONS,
  type AssetMetadata,
  type ComparisonPayload,
  type GlobeTargetKind,
  type HologramAction,
  type HologramCommandPayload,
  type HologramState,
  type HologramSubject,
  type JarvisVoice,
  type MemoryForgetTarget,
  type MemorySnapshot,
  type ModelCapabilities,
  type PendingMemoryAction,
  type ResearchDossier,
  type TravelReport,
  type VoiceHealthStatus,
  type WakeSensitivity,
} from './types';

const SCHEMATIC_SUBJECTS = new Set<HologramSubject>(['car', 'motorcycle', 'sword']);

const VALID_SUBJECTS = new Set<HologramSubject>([
  'core',
  'earth',
  'solar_system',
  'sword',
  'car',
  'motorcycle',
  'engine',
  'jet_engine',
  'circuit',
  'eiffel_tower',
  'building',
  'heart',
]);

const CORE_STATE: HologramState = {
  subject: 'core',
  title: '',
  subtitle: '',
  globeTarget: null,
  globeArc: null,
  highlightPart: null,
  updatedAt: 0,
};

function healthBadgeClass(
  status:
    | VoiceHealthStatus
    | 'online'
    | 'offline'
    | 'granted'
    | 'prompt'
    | 'denied'
    | 'unknown'
    | 'unsupported'
    | 'ready'
    | 'loading'
    | 'idle'
    | 'error'
    | 'requesting-camera'
    | 'loading-model'
    | 'requesting-location'
    | 'geocoding'
    | 'fetching-weather'
    | 'checking-api'
    | 'active'
    | 'off'
): string {
  if (status === 'ok' || status === 'online' || status === 'granted' || status === 'ready' || status === 'active') {
    return 'text-[#9eeeff] border-[#00d4ff]/42';
  }
  if (
    status === 'degraded' ||
    status === 'prompt' ||
    status === 'loading' ||
    status === 'requesting-camera' ||
    status === 'loading-model' ||
    status === 'requesting-location' ||
    status === 'geocoding' ||
    status === 'fetching-weather' ||
    status === 'checking-api'
  ) {
    return 'text-[#A8E8FF] border-[#00A6FF]/42';
  }
  if (status === 'error' || status === 'offline' || status === 'denied' || status === 'unsupported') {
    return 'text-[#f0a59f] border-[#c95c54]/50';
  }
  return 'text-[#8db6cc] border-[#00d4ff]/18';
}

function formatCoord(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

export default function App() {
  const [showSettings, setShowSettings] = useState(false);
  const [showNeedsSetup, setShowNeedsSetup] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [controlsAwake, setControlsAwake] = useState(true);
  const [promptInput, setPromptInput] = useState('');

  const [capabilities, setCapabilities] = useState<ModelCapabilities | null>(null);
  const [capabilitiesBusy, setCapabilitiesBusy] = useState(false);
  const [memorySnapshot, setMemorySnapshot] = useState<MemorySnapshot | null>(null);
  const [pendingMemoryAction, setPendingMemoryAction] =
    useState<PendingMemoryAction | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [noticeTask, setNoticeTask] = useState<ActiveTaskCardState | null>(null);

  const [hologram, setHologram] = useState<HologramState>(CORE_STATE);
  const [cameraSignal, setCameraSignal] = useState<CameraActionSignal | null>(null);
  const [glbStatus, setGlbStatus] = useState<GlbLoadStatus | null>(null);

  const [soundPrefs, setSoundPrefs] = useState<SoundPreferences>(() =>
    soundEngine.getPreferences()
  );
  const [weather, setWeather] = useState<WeatherSnapshot>(() => getCachedWeather());
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [manualLocationInput, setManualLocationInput] = useState<string>(() =>
    getSavedManualLocation()
  );
  const [failureTask, setFailureTask] = useState<ActiveTaskCardState | null>(null);

  // Batch 3 states (Sections 11–15) & MediaPipe Gesture Recognizer states
  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [showGesturePreview, setShowGesturePreview] = useState(false);
  const [interfaceMode, setInterfaceMode] = useState<InterfaceMode>('core');
  const [focusedPanelIndex, setFocusedPanelIndex] = useState(0);
  const [confirmedFlashIndex, setConfirmedFlashIndex] = useState<number | null>(null);
  const [coreGestureTransform, setCoreGestureTransform] = useState<CoreGestureTransform>({
    x: 0,
    y: 0,
    rotZ: 0,
    zoom: 1,
    active: false,
    pulseSeq: 0,
    pointer: null,
  });
  const [gestureSnapshot, setGestureSnapshot] = useState<GestureSnapshot>({
    status: 'off',
    permissionState: 'unknown',
    initStage: 'idle',
    cameraActive: false,
    controlMode: 'standby',
    handsDetected: 0,
    activeGesture: 'idle',
    confidence: 0,
    delegate: null,
  });
  const [quietMode, setQuietMode] = useState<boolean>(() => loadQuietMode());
  const [activeNudge, setActiveNudge] = useState<ProactiveNudge | null>(null);
  const [teachingSession, setTeachingSession] = useState<TeachingSessionState | null>(null);
  const [travelReport, setTravelReport] = useState<TravelReport | null>(null);

  const pendingMemoryActionRef = useRef<PendingMemoryAction | null>(null);
  pendingMemoryActionRef.current = pendingMemoryAction;
  const interfaceModeRef = useRef<InterfaceMode>('core');
  interfaceModeRef.current = interfaceMode;
  const focusedPanelIndexRef = useRef<number>(0);
  focusedPanelIndexRef.current = focusedPanelIndex;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localBlobUrlRef = useRef<string | null>(null);
  const historyRef = useRef<HologramState[]>([]);
  const signalCounterRef = useRef(0);
  const hologramRef = useRef<HologramState>(CORE_STATE);
  hologramRef.current = hologram;
  const idleTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const wasCompactRef = useRef<boolean | null>(null);
  const gestureHandleRef = useRef<HologramGestureHandle | null>(null);
  const gestureControllerRef = useRef<JarvisGestureController | null>(null);
  const gesturePreviewRef = useRef<HTMLVideoElement | null>(null);
  const handleClearStageRef = useRef<() => void>(() => {});
  const activatePanelRef = useRef<(id: HoloPanelItem['id']) => void>(() => {});
  const executeMemoryConfirmRef = useRef<() => void>(() => {});
  const lastTeachingNoteKeyRef = useRef<string | null>(null);
  const nudgeDismissTimerRef = useRef<number | null>(null);
  const stageChangedAtRef = useRef<number>(Date.now());
  const flashTimerRef = useRef<number | null>(null);

  // Subscribe to persisted sound preferences
  useEffect(() => soundEngine.subscribe(setSoundPrefs), []);

  // Fetch honest server capability flags (boolean-only; never reads or exposes secret values)
  const refreshCapabilities = useCallback(async () => {
    setCapabilitiesBusy(true);
    try {
      const caps = await fetchModelCapabilities();
      if (caps) setCapabilities(caps);
    } finally {
      setCapabilitiesBusy(false);
    }
  }, []);

  useEffect(() => {
    void refreshCapabilities();
  }, [refreshCapabilities]);

  useEffect(() => {
    if (showNeedsSetup) {
      void refreshCapabilities();
    }
  }, [refreshCapabilities, showNeedsSetup]);

  // Passive read-only permission status check when Settings opens (never prompts the user)
  useEffect(() => {
    if (!showSettings) return;
    let cancelled = false;

    void queryCameraPermission().then((camPerm: DevicePermissionState) => {
      if (cancelled) return;
      gestureControllerRef.current?.setPermissionStateHint(camPerm);
      setGestureSnapshot((curr) =>
        curr.status === 'tracking' || curr.status === 'loading'
          ? curr
          : curr.permissionState === camPerm
            ? curr
            : { ...curr, permissionState: camPerm }
      );
    });

    void queryGeolocationPermission().then((geoPerm) => {
      if (cancelled) return;
      setWeather((curr) =>
        curr.status === 'ready' ||
        curr.initStage === 'requesting-location' ||
        curr.initStage === 'fetching-weather'
          ? curr
          : curr.permissionState === geoPerm
            ? curr
            : { ...curr, permissionState: geoPerm }
      );
    });

    return () => {
      cancelled = true;
    };
  }, [showSettings]);

  // Quiet keyboard shortcuts: Cmd/Ctrl+K toggles Settings; Escape closes overlays; G toggles Gesture Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSettings((prev) => !prev);
      } else if (!inField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        void toggleGestureControlRef.current();
      } else if (e.key === 'Escape') {
        if (showSettings) setShowSettings(false);
        else if (showNeedsSetup) setShowNeedsSetup(false);
        else if (memorySnapshot) setMemorySnapshot(null);
        else if (showCamera) setShowCamera(false);
        else if (interfaceMode !== 'core') setInterfaceMode('core');
        else if (travelReport) {
          setTravelReport(null);
          setHologram((prev) => ({ ...prev, globeArc: null, updatedAt: Date.now() }));
        } else if (teachingSession) {
          setTeachingSession(null);
          setHologram((prev) => ({ ...prev, highlightPart: null, updatedAt: Date.now() }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [interfaceMode, memorySnapshot, showCamera, showNeedsSetup, showSettings, teachingSession, travelReport]);

  // Subtle corner controls fade when idle
  useEffect(() => {
    const wake = () => {
      setControlsAwake(true);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = window.setTimeout(() => {
        setControlsAwake(false);
      }, 3200);
    };
    wake();
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('keydown', wake, { passive: true });
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);

  const flashNoticeCard = useCallback((title: string, status: string) => {
    const id = `note-${Date.now()}`;
    setNoticeTask({
      id,
      title,
      status,
      phase: 'complete',
      progress: 100,
      startedAt: Date.now(),
    });
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNoticeTask((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);

  const raiseFailure = useCallback((title: string, plainReason: string) => {
    setFailureTask(createFailureTask(title, plainReason));
    soundEngine.playFailureDoubleTone();
  }, []);

  const pushHologram = useCallback((next: HologramState) => {
    const current = hologramRef.current;
    if (
      current.subject !== next.subject ||
      current.globeTarget?.label !== next.globeTarget?.label ||
      current.highlightPart !== next.highlightPart
    ) {
      historyRef.current = [...historyRef.current.slice(-11), current];
    }
    setHologram({ ...next, updatedAt: Date.now() });
  }, []);

  const triggerCameraAction = useCallback((action: HologramAction, degrees?: number) => {
    signalCounterRef.current += 1;
    setCameraSignal({
      id: signalCounterRef.current,
      action,
      degrees,
    });
  }, []);

  const goBackHologram = useCallback(() => {
    const prev = historyRef.current.pop();
    if (prev) {
      setHologram({ ...prev, updatedAt: Date.now() });
    } else {
      setHologram({ ...CORE_STATE, updatedAt: Date.now() });
    }
  }, []);

  const showGlobePlace = useCallback(
    async (args: {
      label: string;
      country?: string;
      kind?: GlobeTargetKind;
      lat?: number;
      lon?: number;
      summary?: string;
    }) => {
      const label = args.label.trim() || 'Planet Earth';
      const kind: GlobeTargetKind = args.kind ?? 'city';
      const known = resolveKnownLocation(label);

      let lat =
        typeof args.lat === 'number' && Number.isFinite(args.lat) && Math.abs(args.lat) <= 90
          ? args.lat
          : known?.lat;
      let lon =
        typeof args.lon === 'number' && Number.isFinite(args.lon) && Math.abs(args.lon) <= 180
          ? args.lon
          : known?.lon;

      if ((lat === undefined || lon === undefined) && kind !== 'planet') {
        try {
          const resp = await fetch(`/api/geocode?q=${encodeURIComponent(label)}`);
          if (resp.ok) {
            const data = (await resp.json()) as {
              lat?: number;
              lon?: number;
              country?: string;
            };
            if (typeof data.lat === 'number' && typeof data.lon === 'number') {
              lat = data.lat;
              lon = data.lon;
              args.country = args.country || data.country;
            }
          }
        } catch {
          // Honest fallback if geocoder is unreachable
        }
      }

      if (lat === undefined || lon === undefined) {
        lat = 20;
        lon = 15;
      }

      pushHologram({
        subject: 'earth',
        title: label,
        subtitle: args.country && args.country !== label ? args.country : kind.toUpperCase(),
        summary: args.summary,
        globeTarget: {
          label,
          country: args.country || known?.country,
          kind,
          lat,
          lon,
          zoom: known?.zoom,
          summary: args.summary,
        },
        highlightPart: kind === 'planet' ? null : 'beacon',
        updatedAt: Date.now(),
      });
    },
    [pushHologram]
  );

  const handleHologramCommand = useCallback(
    (cmd: HologramCommandPayload) => {
      const a = cmd.args;

      if (cmd.name === 'return_to_core') {
        setTeachingSession(null);
        setTravelReport(null);
        pushHologram(CORE_STATE);
        return;
      }

      if (cmd.name === 'set_proactive_mode') {
        const nextQuiet = Boolean(a.quiet);
        setQuietMode(nextQuiet);
        saveQuietMode(nextQuiet);
        if (nextQuiet) setActiveNudge(null);
        flashNoticeCard(
          'Proactive Mode',
          nextQuiet ? 'Quiet mode on — nudges muted.' : 'Normal mode on — nudges restored.'
        );
        return;
      }

      if (cmd.name === 'start_teaching_mode') {
        const topic = typeof a.topic === 'string' && a.topic.trim() ? a.topic.trim() : 'engine';
        const lesson = resolveTeachingLesson(topic);
        lastTeachingNoteKeyRef.current = null;
        setTravelReport(null);
        setTeachingSession({
          lesson,
          stepIndex: 0,
          paused: false,
          waitingForQuestion: false,
        });
        pushHologram({
          subject: lesson.subject,
          title: lesson.title,
          subtitle: 'Simplified Animated Illustration',
          summary: lesson.disclosure,
          globeTarget: null,
          globeArc: null,
          highlightPart: lesson.steps[0]?.partKey ?? null,
          assetMeta: null,
          autoRotate: true,
          updatedAt: Date.now(),
        });
        return;
      }

      if (cmd.name === 'control_teaching_mode') {
        const action = typeof a.action === 'string' ? a.action : '';
        if (action === 'stop') {
          setTeachingSession(null);
          setHologram((prev) => ({ ...prev, highlightPart: null, updatedAt: Date.now() }));
          return;
        }
        setTeachingSession((curr) => {
          if (!curr) return curr;
          if (action === 'pause') {
            return { ...curr, paused: true, waitingForQuestion: false };
          }
          if (action === 'resume') {
            return { ...curr, paused: false, waitingForQuestion: false };
          }
          if (action === 'next') {
            const nextIdx = Math.min(curr.lesson.steps.length - 1, curr.stepIndex + 1);
            const nextPart = curr.lesson.steps[nextIdx]?.partKey ?? null;
            setHologram((prev) => ({ ...prev, highlightPart: nextPart, updatedAt: Date.now() }));
            return { ...curr, stepIndex: nextIdx, waitingForQuestion: false };
          }
          if (action === 'prev') {
            const prevIdx = Math.max(0, curr.stepIndex - 1);
            const prevPart = curr.lesson.steps[prevIdx]?.partKey ?? null;
            setHologram((prev) => ({ ...prev, highlightPart: prevPart, updatedAt: Date.now() }));
            return { ...curr, stepIndex: prevIdx, waitingForQuestion: false };
          }
          return curr;
        });
        return;
      }

      if (cmd.name === 'show_distance_and_travel') {
        const report = (a.report ?? null) as TravelReport | null;
        if (!report || !report.origin || !report.destination) return;
        setShowCamera(false);
        setTeachingSession(null);
        setTravelReport(report);
        pushHologram({
          subject: 'earth',
          title: `${report.origin.label} → ${report.destination.label}`,
          subtitle: `${Math.round(report.greatCircleKm).toLocaleString()} km great-circle`,
          globeTarget: {
            label: report.destination.label,
            country: report.destination.country,
            kind: 'city',
            lat: report.destination.lat,
            lon: report.destination.lon,
          },
          globeArc: {
            origin: {
              label: report.origin.label,
              lat: report.origin.lat,
              lon: report.origin.lon,
            },
            destination: {
              label: report.destination.label,
              lat: report.destination.lat,
              lon: report.destination.lon,
            },
          },
          highlightPart: 'beacon',
          updatedAt: Date.now(),
        });
        return;
      }

      if (cmd.name === 'recall_memory') {
        void listMemorySnapshot().then((snap) => setMemorySnapshot(snap));
        return;
      }

      if (cmd.name === 'request_forget_memory') {
        const topic = typeof a.topic === 'string' ? a.topic : undefined;
        void findForgetTarget(topic).then((target) => {
          if (!target) {
            flashNoticeCard(
              'Memory',
              topic ? `Nothing stored matched "${topic}".` : 'No saved memory items to forget.'
            );
            return;
          }
          setPendingMemoryAction({ type: 'forget-one', target });
        });
        return;
      }

      if (cmd.name === 'request_clear_memory') {
        setPendingMemoryAction({ type: 'clear-all' });
        return;
      }

      if (cmd.name === 'confirm_memory_action') {
        const confirmed = Boolean(a.confirmed);
        const pending = pendingMemoryActionRef.current;
        if (!pending) return;
        if (!confirmed) {
          setPendingMemoryAction(null);
          flashNoticeCard('Memory', 'Cancelled — nothing was deleted.');
          return;
        }
        setMemoryBusy(true);
        const run =
          pending.type === 'clear-all'
            ? clearAllMemory().then(() => {
                flashNoticeCard('Memory', 'All stored memory cleared.');
              })
            : deleteMemoryItem(pending.target).then(() => {
                flashNoticeCard('Memory', `Forgot: ${pending.target.label}`);
              });
        void run.finally(() => {
          setPendingMemoryAction(null);
          setMemoryBusy(false);
          setMemorySnapshot((curr) => {
            if (curr) {
              void listMemorySnapshot().then((refreshed) => setMemorySnapshot(refreshed));
            }
            return curr;
          });
        });
        return;
      }

      if (cmd.name === 'show_location_on_globe') {
        void showGlobePlace({
          label: typeof a.label === 'string' ? a.label : 'Planet Earth',
          country: typeof a.country === 'string' ? a.country : undefined,
          kind:
            a.kind === 'planet' ||
            a.kind === 'continent' ||
            a.kind === 'country' ||
            a.kind === 'city' ||
            a.kind === 'landmark'
              ? a.kind
              : 'city',
          lat: typeof a.lat === 'number' ? a.lat : undefined,
          lon: typeof a.lon === 'number' ? a.lon : undefined,
          summary: typeof a.summary === 'string' ? a.summary : undefined,
        });
        return;
      }

      if (cmd.name === 'research_real_world_object') {
        const dossier = (a.dossier ?? null) as ResearchDossier | null;
        if (!dossier) return;
        const direct = dossier.directModelSource;
        if (direct?.downloadUrl) {
          pushHologram({
            subject: 'custom_glb',
            title: dossier.objectName,
            subtitle: `${direct.website} · ${direct.license}`,
            summary: dossier.spokenDescription || dossier.summary,
            globeTarget: null,
            highlightPart: null,
            exploded: false,
            autoRotate: true,
            renderStyle: 'hologram',
            assetMeta: {
              id: `direct-${dossier.objectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
              objectName: direct.name,
              category: 'mechanical',
              source: `${direct.website} — ${direct.author}`,
              website: direct.website,
              author: direct.author,
              sourceUrl: direct.url,
              license: direct.license,
              verificationStatus: 'verified-glb',
              trustLabel: direct.trustLabel,
              limitationNote: direct.limitationNote,
              glbUrl: direct.downloadUrl,
            },
            research: dossier,
            updatedAt: Date.now(),
          });
          return;
        }
        if (dossier.verificationStatus === 'verified-glb' && dossier.localAsset?.glbUrl) {
          pushHologram({
            subject: 'custom_glb',
            title: dossier.objectName,
            subtitle:
              [dossier.manufacturer, dossier.generation, dossier.year]
                .filter(Boolean)
                .join(' · ') || 'Verified 3D Asset',
            summary: dossier.spokenDescription || dossier.summary,
            globeTarget: null,
            highlightPart: null,
            exploded: false,
            autoRotate: true,
            renderStyle: 'hologram',
            assetMeta: dossier.localAsset,
            research: dossier,
            updatedAt: Date.now(),
          });
          return;
        }
        pushHologram({
          subject: 'research_card',
          title: dossier.objectName,
          subtitle: dossier.verificationStatus,
          summary: dossier.spokenDescription || dossier.summary,
          globeTarget: dossier.geoLocation ?? null,
          highlightPart: null,
          assetMeta: dossier.localAsset ?? null,
          research: dossier,
          updatedAt: Date.now(),
        });
        return;
      }

      if (cmd.name === 'compare_models') {
        const comparison = (a.comparison ?? null) as ComparisonPayload | null;
        if (!comparison) return;
        pushHologram({
          subject: 'comparison_card',
          title: `${comparison.left.objectName} vs ${comparison.right.objectName}`,
          subtitle: 'Live Grounded Comparison',
          globeTarget: null,
          highlightPart: null,
          comparison,
          updatedAt: Date.now(),
        });
        return;
      }

      if (cmd.name === 'lookup_verified_model') {
        const asset = (a.asset ?? null) as AssetMetadata | null;
        const query =
          typeof a.query === 'string' && a.query.trim() ? a.query.trim() : 'Requested Model';

        if (!asset) {
          pushHologram({
            subject: 'catalog_card',
            title: query,
            subtitle: 'Unverified Model Request',
            summary:
              "Sir, I don't currently have a verified 3D model of that exact variant in the registry.",
            globeTarget: null,
            highlightPart: null,
            assetMeta: {
              id: `unlisted-${query.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
              objectName: query,
              category: 'mechanical',
              source: 'Not yet registered',
              license: 'Requires verified, licensed GLB/GLTF import',
              verificationStatus: 'catalog-unloaded',
            },
            updatedAt: Date.now(),
          });
          return;
        }

        if (asset.verificationStatus === 'verified-glb' && asset.glbUrl) {
          pushHologram({
            subject: 'custom_glb',
            title: asset.objectName,
            subtitle:
              [asset.manufacturer, asset.generation, asset.year].filter(Boolean).join(' · ') ||
              'Verified 3D Asset',
            summary: asset.specs?.join(' • '),
            globeTarget: null,
            highlightPart: null,
            assetMeta: asset,
            updatedAt: Date.now(),
          });
          return;
        }

        if (asset.verificationStatus === 'procedural-schematic' && asset.closestSchematic) {
          const spec = HOLOGRAM_SUBJECT_SPECS[asset.closestSchematic] ?? HOLOGRAM_SUBJECT_SPECS.core;
          pushHologram({
            subject: asset.closestSchematic,
            title: asset.objectName,
            subtitle: `Conceptual Schematic · ${spec.subtitle}`,
            summary: asset.specs?.join(' • '),
            globeTarget: null,
            highlightPart: null,
            assetMeta: asset,
            updatedAt: Date.now(),
          });
          return;
        }

        pushHologram({
          subject: 'catalog_card',
          title: asset.objectName,
          subtitle:
            [asset.manufacturer, asset.generation, asset.year].filter(Boolean).join(' · ') ||
            'Catalog Reference',
          summary: "Sir, I don't currently have a verified 3D model of that exact variant.",
          globeTarget: null,
          highlightPart: null,
          assetMeta: asset,
          updatedAt: Date.now(),
        });
        return;
      }

      if (cmd.name === 'show_hologram_object') {
        const rawSubject = typeof a.subject === 'string' ? a.subject : 'core';
        const subject: HologramSubject = VALID_SUBJECTS.has(rawSubject as HologramSubject)
          ? (rawSubject as HologramSubject)
          : 'core';
        const spec = HOLOGRAM_SUBJECT_SPECS[subject] ?? HOLOGRAM_SUBJECT_SPECS.core;

        if (subject === 'earth') {
          void showGlobePlace({ label: 'Planet Earth', kind: 'planet' });
          return;
        }

        const isUnbrandedSchematic = SCHEMATIC_SUBJECTS.has(subject);
        pushHologram({
          subject,
          title: typeof a.title === 'string' && a.title.trim() ? a.title.trim() : spec.title,
          subtitle:
            typeof a.subtitle === 'string' && a.subtitle.trim()
              ? a.subtitle.trim()
              : isUnbrandedSchematic
                ? `Conceptual Schematic · ${spec.subtitle}`
                : spec.subtitle,
          summary: typeof a.summary === 'string' ? a.summary : undefined,
          globeTarget: null,
          highlightPart: typeof a.highlightPart === 'string' ? a.highlightPart : null,
          assetMeta: null,
          updatedAt: Date.now(),
        });
        return;
      }

      if (cmd.name === 'control_hologram') {
        const action = typeof a.action === 'string' ? (a.action as HologramAction) : null;
        if (!action) return;

        if (action === 'close_to_core') {
          setTeachingSession(null);
          setTravelReport(null);
          pushHologram(CORE_STATE);
        } else if (action === 'previous_view') {
          goBackHologram();
        } else if (action === 'explode_toggle') {
          setHologram((prev) => ({
            ...prev,
            exploded: !prev.exploded,
            updatedAt: Date.now(),
          }));
        } else if (action === 'auto_rotate_toggle') {
          setHologram((prev) => ({
            ...prev,
            autoRotate: !(prev.autoRotate ?? true),
          }));
          triggerCameraAction('auto_rotate_toggle');
        } else if (action === 'highlight_part') {
          const targetPart =
            typeof a.targetPart === 'string' && a.targetPart.trim()
              ? a.targetPart.trim()
              : null;
          setHologram((prev) => ({
            ...prev,
            highlightPart: targetPart,
            updatedAt: Date.now(),
          }));
        } else if (action === 'reset_view' && hologramRef.current.subject === 'earth') {
          void showGlobePlace({ label: 'Planet Earth', kind: 'planet' });
        } else {
          triggerCameraAction(
            action,
            typeof a.degrees === 'number' ? a.degrees : undefined
          );
        }
      }
    },
    [flashNoticeCard, goBackHologram, pushHologram, showGlobePlace, triggerCameraAction]
  );

  const {
    visualState,
    sessionActive,
    sessionStartedAt,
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
    userSpeaking,
    clearError,
    startLiveSession,
    sendTextMessage,
    sendContextNote,
    endLiveSession,
    manualInterrupt,
    toggleWakeWord,
    setWakeSensitivity,
    toggleMute,
    changeVoice,
  } = useJarvisLive({ onHologramCommand: handleHologramCommand });

  // Surface GLB loading errors on the single failure card + red ring state
  useEffect(() => {
    if (glbStatus?.state === 'error' && glbStatus.message) {
      raiseFailure('3D Model Error', glbStatus.message);
    }
  }, [glbStatus, raiseFailure]);

  const executePendingMemoryAction = useCallback(async () => {
    const pending = pendingMemoryActionRef.current;
    if (!pending) return;
    setMemoryBusy(true);
    try {
      if (pending.type === 'clear-all') {
        await clearAllMemory();
        flashNoticeCard('Memory', 'All stored memory cleared.');
      } else {
        await deleteMemoryItem(pending.target);
        flashNoticeCard('Memory', `Forgot: ${pending.target.label}`);
      }
      if (memorySnapshot) {
        setMemorySnapshot(await listMemorySnapshot());
      }
    } finally {
      setPendingMemoryAction(null);
      setMemoryBusy(false);
    }
  }, [flashNoticeCard, memorySnapshot]);

  const handleRequestForgetFromViewer = useCallback((target: MemoryForgetTarget) => {
    setPendingMemoryAction({ type: 'forget-one', target });
  }, []);

  const handleCompareLookup = useCallback(
    async (leftQuery: string, rightQuery: string) => {
      try {
        const resp = await fetch('/api/research/compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ leftQuery, rightQuery }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const comparison = (await resp.json()) as ComparisonPayload;
        handleHologramCommand({
          name: 'compare_models',
          args: { comparison },
        });
      } catch {
        raiseFailure('Comparison Failed', 'Could not complete the side-by-side comparison.');
      }
    },
    [handleHologramCommand, raiseFailure]
  );

  const handleRefreshWeather = useCallback(async () => {
    if (weatherBusy) return;
    setWeatherBusy(true);
    // Call requestLiveWeather synchronously inside click handler so iOS Safari preserves gesture activation
    const snap = await requestLiveWeather({
      force: true,
      onStage: (stageSnap) => setWeather(stageSnap),
    });
    setWeather(snap);
    setWeatherBusy(false);
    sendContextNote(buildTimeAndWeatherContext(snap));
    if (snap.status !== 'ready') {
      raiseFailure('Weather Unavailable', snap.reason || 'Could not fetch live weather.');
    } else {
      setFailureTask((curr) => (curr?.title === 'Weather Unavailable' ? null : curr));
    }
  }, [raiseFailure, sendContextNote, weatherBusy]);

  const handleManualWeatherSearch = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      if (weatherBusy) return;
      setWeatherBusy(true);
      const snap = await fetchWeatherByManualLocation(manualLocationInput, {
        onStage: (stageSnap) => setWeather(stageSnap),
      });
      setWeather(snap);
      setWeatherBusy(false);
      sendContextNote(buildTimeAndWeatherContext(snap));
      if (snap.status !== 'ready') {
        raiseFailure('Weather Unavailable', snap.reason || 'Could not find that location.');
      } else {
        setFailureTask((curr) => (curr?.title === 'Weather Unavailable' ? null : curr));
      }
    },
    [manualLocationInput, raiseFailure, sendContextNote, weatherBusy]
  );

  const handleLocalGlbImport = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      if (localBlobUrlRef.current) {
        URL.revokeObjectURL(localBlobUrlRef.current);
      }
      const blobUrl = URL.createObjectURL(file);
      localBlobUrlRef.current = blobUrl;

      const cleanName =
        file.name.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim() ||
        'Local 3D Model';
      pushHologram({
        subject: 'custom_glb',
        title: cleanName,
        subtitle: 'Local 3D Model',
        summary: `Loaded from ${file.name}.`,
        globeTarget: null,
        highlightPart: null,
        assetMeta: {
          id: `local-${Date.now()}`,
          objectName: cleanName,
          category: 'mechanical',
          source: `Local file (${file.name})`,
          license: 'User-provided local asset',
          verificationStatus: 'verified-glb',
          trustLabel: 'Verified',
          glbUrl: blobUrl,
        },
        updatedAt: Date.now(),
      });
      setShowSettings(false);
    },
    [pushHologram]
  );

  const handleClearStage = useCallback(() => {
    setHologram(CORE_STATE);
    setShowCamera(false);
    setTeachingSession(null);
    setTravelReport(null);
    setGlbStatus(null);
    setFailureTask(null);
    setNoticeTask(null);
    clearError();
  }, [clearError]);
  handleClearStageRef.current = handleClearStage;

  // Trigger action for one of the orbital holographic gesture panels
  const activateHoloPanel = useCallback(
    (id: HoloPanelItem['id']) => {
      const idx = HOLO_PANEL_ITEMS.findIndex((item) => item.id === id);
      if (idx >= 0) {
        setConfirmedFlashIndex(idx);
        if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = window.setTimeout(() => setConfirmedFlashIndex(null), 420);
      }
      setCoreGestureTransform((prev) => ({ ...prev, pulseSeq: prev.pulseSeq + 1 }));
      if (id === 'voice') {
        if (sessionActive) {
          endLiveSession({ playSound: true });
        } else {
          void startLiveSession();
        }
      } else if (id === 'globe') {
        setInterfaceMode('core');
        void showGlobePlace({ label: 'Planet Earth', kind: 'planet' });
      } else if (id === 'memory') {
        setInterfaceMode('core');
        void listMemorySnapshot().then((snap) => setMemorySnapshot(snap));
      } else if (id === 'camera') {
        setInterfaceMode('core');
        setTravelReport(null);
        setShowCamera((prev) => !prev);
      }
    },
    [endLiveSession, sessionActive, showGlobePlace, startLiveSession]
  );
  activatePanelRef.current = activateHoloPanel;
  executeMemoryConfirmRef.current = () => {
    void executePendingMemoryAction();
  };

  // Real-time on-device MediaPipe Gesture Recognizer (independent of AI reasoning; OFF by default)
  const resetCoreTransform = useCallback(() => {
    setCoreGestureTransform((prev) => ({
      ...prev,
      x: 0,
      y: 0,
      rotZ: 0,
      zoom: 1,
      active: false,
      pointer: null,
    }));
  }, []);

  const stopGestureControl = useCallback(() => {
    gestureControllerRef.current?.stop();
    setGestureEnabled(false);
    setInterfaceMode('core');
    resetCoreTransform();
  }, [resetCoreTransform]);

  const toggleGestureControl = useCallback(async () => {
    if (gestureEnabled) {
      stopGestureControl();
      return;
    }
    if (!gestureControllerRef.current) {
      gestureControllerRef.current = new JarvisGestureController(
        (event) => {
          if (event.type === 'activate') {
            setInterfaceMode('panels');
            setCoreGestureTransform((prev) => ({
              ...prev,
              active: true,
              pulseSeq: prev.pulseSeq + 1,
            }));
            return;
          }
          if (event.type === 'deactivate') {
            setInterfaceMode('core');
            resetCoreTransform();
            return;
          }
          if (event.type === 'switch_mode') {
            setInterfaceMode((curr) =>
              curr === 'core' ? 'panels' : curr === 'panels' ? 'focus' : 'core'
            );
            setCoreGestureTransform((prev) => ({
              ...prev,
              pulseSeq: prev.pulseSeq + 1,
            }));
            return;
          }
          if (event.type === 'core_move') {
            setCoreGestureTransform((prev) => ({
              ...prev,
              x: event.nx * 88,
              y: event.ny * 64,
              rotZ: Math.max(-36, Math.min(36, prev.rotZ + event.vx * 110)),
              active: true,
              pointer: { x: event.px, y: event.py },
            }));
            // Navigate orbital holographic panels smoothly using hand quadrant
            if (interfaceModeRef.current !== 'core') {
              const qIdx = event.ny < 0 ? (event.nx < 0 ? 0 : 1) : (event.nx < 0 ? 2 : 3);
              setFocusedPanelIndex(qIdx);
            }
            return;
          }
          if (event.type === 'pinch_zoom') {
            setCoreGestureTransform((prev) => ({
              ...prev,
              zoom: Math.max(0.76, Math.min(1.42, prev.zoom + event.delta)),
              active: true,
            }));
            gestureHandleRef.current?.zoomBy(event.delta * 2.5);
            return;
          }
          if (event.type === 'pinch_select') {
            setCoreGestureTransform((prev) => ({ ...prev, pulseSeq: prev.pulseSeq + 1 }));
            if (interfaceModeRef.current !== 'core') {
              const target = HOLO_PANEL_ITEMS[focusedPanelIndexRef.current];
              if (target) activatePanelRef.current(target.id);
            }
            return;
          }
          if (event.type === 'confirm') {
            setCoreGestureTransform((prev) => ({ ...prev, pulseSeq: prev.pulseSeq + 1 }));
            if (pendingMemoryActionRef.current) {
              executeMemoryConfirmRef.current();
            } else if (interfaceModeRef.current !== 'core') {
              const target = HOLO_PANEL_ITEMS[focusedPanelIndexRef.current];
              if (target) activatePanelRef.current(target.id);
            }
            return;
          }
          if (event.type === 'scale') {
            gestureHandleRef.current?.scaleBy(event.delta);
            return;
          }
          if (event.type === 'release') {
            resetCoreTransform();
          }
        },
        (snap) => {
          setGestureSnapshot(snap);
          if (snap.status === 'error') {
            setGestureEnabled(false);
            setInterfaceMode('core');
            resetCoreTransform();
            raiseFailure('Gesture Mode Off', snap.error || 'Could not start MediaPipe Gesture Recognizer.');
          }
        }
      );
    }
    if (gestureSnapshot.status === 'loading') {
      return;
    }
    gestureControllerRef.current.setPreviewElement(
      showGesturePreview ? gesturePreviewRef.current : null
    );
    // Call start() synchronously inside click handler so iOS Safari preserves user activation
    const ok = await gestureControllerRef.current.start();
    setGestureEnabled(ok);
  }, [gestureEnabled, gestureSnapshot.status, raiseFailure, resetCoreTransform, showGesturePreview, stopGestureControl]);

  const toggleGestureControlRef = useRef<() => Promise<void>>(async () => {});
  toggleGestureControlRef.current = toggleGestureControl;

  // Bind optional hidden-by-default preview video element when toggled in Settings
  useEffect(() => {
    gestureControllerRef.current?.setPreviewElement(
      showGesturePreview && gestureEnabled ? gesturePreviewRef.current : null
    );
  }, [gestureEnabled, showGesturePreview]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      gestureControllerRef.current?.dispose();
      gestureControllerRef.current = null;
    };
  }, []);

  // Section 13 — Teaching mode part highlight sync, question auto-pause, and timed step advance
  useEffect(() => {
    if (!teachingSession) {
      lastTeachingNoteKeyRef.current = null;
      return;
    }
    const step = teachingSession.lesson.steps[teachingSession.stepIndex];
    if (!step) return;
    setHologram((prev) =>
      prev.highlightPart === step.partKey
        ? prev
        : { ...prev, highlightPart: step.partKey, updatedAt: Date.now() }
    );
    const key = `${teachingSession.lesson.id}:${teachingSession.stepIndex}`;
    if (sessionActive && lastTeachingNoteKeyRef.current !== key) {
      lastTeachingNoteKeyRef.current = key;
      sendContextNote(
        `[TEACHING STEP ${teachingSession.stepIndex + 1}/${teachingSession.lesson.steps.length} — ${step.label}]: ${step.line}`
      );
    }
  }, [sendContextNote, sessionActive, teachingSession]);

  useEffect(() => {
    if (userSpeaking && teachingSession && !teachingSession.paused) {
      setTeachingSession((curr) =>
        curr && !curr.paused ? { ...curr, paused: true, waitingForQuestion: true } : curr
      );
    }
  }, [teachingSession, userSpeaking]);

  useEffect(() => {
    if (
      !teachingSession ||
      teachingSession.paused ||
      userSpeaking ||
      visualState === 'speaking' ||
      teachingSession.stepIndex >= teachingSession.lesson.steps.length - 1
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setTeachingSession((curr) => {
        if (!curr || curr.paused) return curr;
        const nextIdx = Math.min(curr.lesson.steps.length - 1, curr.stepIndex + 1);
        return { ...curr, stepIndex: nextIdx, waitingForQuestion: false };
      });
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [teachingSession, userSpeaking, visualState]);

  // Section 12 — Proactive Jarvis nudges (1 short line, max 1 at a time, never repeat, never interrupt)
  useEffect(() => {
    stageChangedAtRef.current = Date.now();
  }, [hologram.subject]);

  useEffect(() => {
    if (quietMode || userSpeaking) {
      setActiveNudge(null);
      if (nudgeDismissTimerRef.current !== null) {
        window.clearTimeout(nudgeDismissTimerRef.current);
        nudgeDismissTimerRef.current = null;
      }
    }
  }, [quietMode, userSpeaking]);

  useEffect(() => {
    if (!activeNudge) return;
    if (nudgeDismissTimerRef.current !== null) {
      window.clearTimeout(nudgeDismissTimerRef.current);
    }
    nudgeDismissTimerRef.current = window.setTimeout(() => {
      setActiveNudge((curr) => (curr?.id === activeNudge.id ? null : curr));
    }, 10000);
    return () => {
      if (nudgeDismissTimerRef.current !== null) {
        window.clearTimeout(nudgeDismissTimerRef.current);
      }
    };
  }, [activeNudge]);

  useEffect(() => {
    if (quietMode) return;
    let cancelled = false;
    const runCheck = async () => {
      if (cancelled || activeNudge || userSpeaking || visualState === 'speaking') return;
      const mem = await listMemorySnapshot().catch(() => null);
      if (cancelled) return;
      const elapsedSec = sessionStartedAt
        ? Math.floor((Date.now() - sessionStartedAt) / 1000)
        : Math.floor((Date.now() - stageChangedAtRef.current) / 1000);
      const next = pickProactiveNudge({
        quietMode,
        isUserSpeaking: userSpeaking,
        isJarvisSpeaking: false,
        hologramSubject: hologramRef.current.subject,
        memory: mem,
        weather,
        sessionElapsedSec: elapsedSec,
      });
      if (next && !cancelled) setActiveNudge(next);
    };
    const stageTimer = window.setTimeout(() => void runCheck(), 2600);
    const interval = window.setInterval(() => void runCheck(), 18000);
    return () => {
      cancelled = true;
      window.clearTimeout(stageTimer);
      window.clearInterval(interval);
    };
  }, [activeNudge, hologram.subject, quietMode, sessionStartedAt, userSpeaking, visualState, weather]);

  const handleCoreClick = useCallback(() => {
    soundEngine.unlock();
    if (isConnecting) return;
    if (visualState === 'speaking') {
      manualInterrupt();
      return;
    }
    if (sessionActive) {
      endLiveSession({ playSound: true });
      return;
    }
    clearError();
    setFailureTask(null);
    void startLiveSession();
  }, [clearError, endLiveSession, isConnecting, manualInterrupt, sessionActive, startLiveSession, visualState]);

  const handlePromptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = promptInput.trim();
    if (!text) return;
    setPromptInput('');
    clearError();
    setFailureTask(null);
    sendTextMessage(text);
  };

  // Strict honesty: never show "Listening" if mic or connection dropped
  const displayState = useMemo(() => {
    if (
      visualState === 'listening' &&
      sessionActive &&
      (health.liveConnection !== 'ok' || health.micStream === 'error')
    ) {
      return health.liveConnection === 'degraded' ? 'reconnecting' : 'unavailable';
    }
    return visualState;
  }, [health.liveConnection, health.micStream, sessionActive, visualState]);

  const isHoloActive = hologram.subject !== 'core';
  const is3DStageActive =
    isHoloActive &&
    hologram.subject !== 'catalog_card' &&
    hologram.subject !== 'research_card' &&
    hologram.subject !== 'comparison_card';

  const workTaskStartedAtRef = useRef<number | null>(null);
  const isWorkInFlight = Boolean(researchInFlight?.active || glbStatus?.state === 'loading');
  if (isWorkInFlight && workTaskStartedAtRef.current === null) {
    workTaskStartedAtRef.current = Date.now();
  } else if (!isWorkInFlight && workTaskStartedAtRef.current !== null) {
    workTaskStartedAtRef.current = null;
  }

  // Single task card at a time (priority: failure > active real search/GLB load > brief notice)
  const activeCard: ActiveTaskCardState | null = useMemo(() => {
    if (errorMessage) {
      return createFailureTask('Voice Unavailable', errorMessage);
    }
    if (failureTask) return failureTask;
    if (researchInFlight?.active) {
      return {
        id: 'research-active',
        title: 'Model Discovery',
        status: `Searching Sketchfab · Poly Pizza · NASA${
          researchInFlight.query ? ` for "${researchInFlight.query}"` : ''
        }…`,
        phase: 'working',
        progress: null,
        startedAt: workTaskStartedAtRef.current ?? Date.now(),
      };
    }
    if (glbStatus?.state === 'loading') {
      return {
        id: 'glb-loading',
        title: 'Loading Model',
        status: glbStatus.message || 'Fetching GLB geometry…',
        phase: 'working',
        progress: null,
        startedAt: workTaskStartedAtRef.current ?? Date.now(),
      };
    }
    return noticeTask;
  }, [errorMessage, failureTask, glbStatus, noticeTask, researchInFlight]);

  const hasFailure = activeCard?.phase === 'error' || displayState === 'unavailable';
  const coreMode = resolveCoreMotionMode(displayState, hasFailure);

  // Morph core to bottom-left corner badge whenever a hologram, camera, panel, or task card is visible
  const coreCompact =
    isHoloActive ||
    showCamera ||
    Boolean(travelReport) ||
    Boolean(teachingSession) ||
    Boolean(activeCard && activeCard.phase === 'working') ||
    Boolean(memorySnapshot) ||
    showNeedsSetup;

  // Soft whoosh when core morphs between center and compact corner badge
  useEffect(() => {
    if (wasCompactRef.current === null) {
      wasCompactRef.current = coreCompact;
      return;
    }
    if (wasCompactRef.current !== coreCompact) {
      wasCompactRef.current = coreCompact;
      soundEngine.playMorphWhoosh();
    }
  }, [coreCompact]);

  const connectionLabel = useMemo(() => {
    if (health.network === 'offline') return 'Offline' as const;
    if (hasFailure) return 'Error' as const;
    if (isConnecting) return 'Connecting' as const;
    if (displayState === 'reconnecting') return 'Reconnecting' as const;
    if (sessionActive && health.liveConnection === 'ok') return 'Connected' as const;
    return 'Standby' as const;
  }, [displayState, hasFailure, health.liveConnection, health.network, isConnecting, sessionActive]);

  const activeStartedAt = sessionStartedAt ?? (activeCard?.phase === 'working' ? activeCard.startedAt : null);
  const localClock = useMemo(() => getLocalTimeSnapshot(), [showSettings]);

  const handleDismissCard = useCallback(() => {
    if (errorMessage) clearError();
    if (failureTask) setFailureTask(null);
    if (noticeTask) setNoticeTask(null);
  }, [clearError, errorMessage, failureTask, noticeTask]);

  const hasActiveSurface =
    isHoloActive ||
    showCamera ||
    Boolean(travelReport) ||
    Boolean(teachingSession) ||
    Boolean(memorySnapshot) ||
    showNeedsSetup ||
    showSettings ||
    Boolean(pendingMemoryAction) ||
    Boolean(activeCard);

  return (
    <div
      className="relative h-dvh w-screen overflow-hidden jarvis-bg text-[#e6f7ff] select-none"
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) setShowSettings(true);
      }}
    >
      {/* Hidden local GLB file input triggered only from Settings / honest model cards */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        aria-label="Import local GLB or GLTF 3D model"
        onChange={(e) => {
          handleLocalGlbImport(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* z-10: Mount Three.js hologram stage ONLY when a 3D model/globe/schematic is active */}
      {is3DStageActive && (
        <div className="fixed inset-0 z-10">
          <HologramViewport
            hologram={hologram}
            visualState={displayState}
            audioLevel={audioLevel}
            cameraSignal={cameraSignal}
            gestureHandleRef={gestureHandleRef}
            onCoreClick={handleCoreClick}
            onGlbStatus={setGlbStatus}
            onAutoRotateChange={(active) =>
              setHologram((prev) =>
                prev.autoRotate === active ? prev : { ...prev, autoRotate: active }
              )
            }
          />
        </div>
      )}

      {/* z-22: Hidden-by-default holographic panels orbiting the core (revealed via Open Palm / Victory) */}
      <HologramGestureLayer
        visible={interfaceMode !== 'core' && !is3DStageActive}
        mode={interfaceMode}
        focusedIndex={focusedPanelIndex}
        confirmedFlashIndex={confirmedFlashIndex}
        voiceActive={sessionActive}
        weather={weather}
        onSelect={activateHoloPanel}
      />

      {/* z-25: Pure iconic Iron Man electric-blue JARVIS reactor core (zero text, zero labels, zero clutter) */}
      <MinimalCore
        mode={coreMode}
        audioLevel={audioLevel}
        compact={coreCompact}
        gestureTransform={coreGestureTransform}
        onClick={handleCoreClick}
        onContextMenu={(e) => {
          e.preventDefault();
          setShowSettings(true);
        }}
        ariaLabel={
          visualState === 'speaking'
            ? 'Interrupt Jarvis'
            : sessionActive
              ? 'End Jarvis voice session'
              : 'Start Jarvis voice conversation'
        }
      />

      {/* z-30: Minimal real-time local clock & fetched weather readout (top-left, hidden when 3D hologram/teaching owns slot) */}
      {!is3DStageActive && !teachingSession && (
        <LiveClock
          weather={weather}
          onOpenWeatherSettings={() => setShowSettings(true)}
        />
      )}

      {/* z-30: Dedicated Microphone Mute/Unmute button near central core (independent of hand gestures) */}
      <button
        type="button"
        disabled={isConnecting}
        onClick={() => {
          if (sessionActive) {
            toggleMute();
          } else {
            void startLiveSession();
          }
        }}
        aria-pressed={sessionActive && !isMuted}
        aria-label={
          isConnecting
            ? 'Connecting microphone'
            : sessionActive
              ? isMuted
                ? 'Unmute microphone and resume listening'
                : 'Mute microphone and stop listening'
              : 'Enable microphone and start listening'
        }
        title={
          sessionActive
            ? isMuted
              ? 'Microphone muted — tap to unmute'
              : 'Microphone live — tap to mute'
            : 'Microphone standby — tap to listen'
        }
        className={`fixed left-1/2 -translate-x-1/2 z-[28] h-10 w-10 rounded-full border flex items-center justify-center transition-all duration-300 cursor-pointer disabled:opacity-45 bg-[#010409]/82 ${
          hasActiveSurface || sessionActive ? 'bottom-[7.5rem]' : 'bottom-6 sm:bottom-8'
        } ${
          sessionActive && !isMuted
            ? 'border-[#00CFFF] text-[#EAFBFF] shadow-[0_0_18px_rgba(0,207,255,0.55)] hover:shadow-[0_0_24px_rgba(0,207,255,0.8)]'
            : isMuted
              ? 'border-[#e06c75]/75 text-[#f09ca3] shadow-[0_0_12px_rgba(224,108,117,0.3)] hover:border-[#f09ca3]'
              : 'border-[#00A6FF]/42 text-[#A8E8FF] hover:border-[#00CFFF] hover:text-[#EAFBFF] hover:shadow-[0_0_14px_rgba(0,166,255,0.35)]'
        }`}
      >
        {isMuted ? (
          <>
            <MicOff className="w-4 h-4" />
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#e06c75] shadow-[0_0_6px_#e06c75]"
            />
          </>
        ) : (
          <Mic className="w-4 h-4" />
        )}
      </button>

      {/* z-30: Model credit + trust badge (top-left, hidden while TeachingOverlay owns that slot) */}
      {is3DStageActive && !teachingSession && (
        <div className="fixed top-4 left-4 sm:left-6 z-30 max-w-[min(70vw,340px)] pointer-events-none">
          <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#00CFFF]">
            {hologram.subtitle || 'Hologram'}
          </p>
          <h1
            className="mt-0.5 text-xl sm:text-2xl font-normal text-[#EAFBFF] leading-tight tracking-wide"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {hologram.title}
          </h1>

          {hologram.subject === 'custom_glb' && (() => {
            const badge = getTrustBadgeMeta(hologram.assetMeta?.trustLabel || 'Verified');
            const BadgeIcon = badge.label === 'Verified' ? ShieldCheck : ShieldAlert;
            return (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  title={badge.description}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[9px] font-mono uppercase tracking-[0.14em] ${badge.badgeClass}`}
                >
                  <BadgeIcon className="w-3 h-3" />
                  <span>{badge.label}</span>
                </span>
                {glbStatus?.cached && (
                  <span className="text-[9px] font-mono uppercase text-[#00CFFF]/75">
                    Cached
                  </span>
                )}
              </div>
            );
          })()}

          {hologram.subject === 'wireframe_placeholder' && (
            <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 border border-[#00A6FF]/35 text-[9px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF]">
              <ShieldAlert className="w-3 h-3" />
              <span>Approximate · Wireframe</span>
            </p>
          )}

          {SCHEMATIC_SUBJECTS.has(hologram.subject) && (
            <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 border border-[#00A6FF]/35 text-[9px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF]">
              Reconstructed · Schematic
            </p>
          )}

          {hologram.globeTarget && hologram.globeTarget.kind !== 'planet' && (
            <p className="mt-1 text-[10px] font-mono text-[#00CFFF]/85 tabular-nums">
              {formatCoord(hologram.globeTarget.lat, hologram.globeTarget.lon)}
            </p>
          )}

          {hologram.subject === 'custom_glb' && hologram.assetMeta && (() => {
            const credit = formatModelCredit(hologram.assetMeta);
            return (
              <div className="mt-2 pt-1.5 border-t border-[#00A6FF]/22 text-[10px] text-[#A8E8FF]/80 space-y-0.5">
                <p>
                  <span className="text-[#00CFFF]">{credit.website}</span>
                  {' · '}
                  <span>{credit.modelName}</span>
                  {' by '}
                  <span className="text-[#EAFBFF]">{credit.author}</span>
                  {' · '}
                  <span className="text-[#A8E8FF]">{credit.license}</span>
                </p>
                {credit.sourceUrl && (
                  <a
                    href={credit.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-[#00CFFF] hover:text-[#EAFBFF] hover:underline pointer-events-auto"
                  >
                    Source &amp; License
                  </a>
                )}
                {credit.limitationNote && (
                  <p className="text-[#A8E8FF]/70 leading-snug">{credit.limitationNote}</p>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* z-30: Single thin-outlined task / failure card (strictly one card at a time) */}
      {activeCard && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-30">
          <TaskStatusCard
            task={activeCard}
            onDismiss={activeCard.phase === 'working' ? undefined : handleDismissCard}
            onRetry={
              activeCard.phase === 'error'
                ? () => {
                    handleDismissCard();
                    if (activeCard.title === 'Weather Unavailable') {
                      void handleRefreshWeather();
                    } else {
                      void startLiveSession();
                    }
                  }
                : undefined
            }
          />
        </div>
      )}

      {/* z-30: Real Camera feed panel */}
      {showCamera && (
        <CameraPanel
          onClose={() => setShowCamera(false)}
          onError={(reason) => raiseFailure('Camera Unavailable', reason)}
        />
      )}

      {/* z-30: Section 13 — Interactive Teaching Walkthrough */}
      {teachingSession && (
        <TeachingOverlay
          session={teachingSession}
          onTogglePause={() =>
            setTeachingSession((curr) =>
              curr ? { ...curr, paused: !curr.paused, waitingForQuestion: false } : curr
            )
          }
          onPrev={() =>
            setTeachingSession((curr) =>
              curr
                ? {
                    ...curr,
                    stepIndex: Math.max(0, curr.stepIndex - 1),
                    waitingForQuestion: false,
                  }
                : curr
            )
          }
          onNext={() =>
            setTeachingSession((curr) =>
              curr
                ? {
                    ...curr,
                    stepIndex: Math.min(curr.lesson.steps.length - 1, curr.stepIndex + 1),
                    waitingForQuestion: false,
                  }
                : curr
            )
          }
          onClose={() => {
            setTeachingSession(null);
            setHologram((prev) => ({ ...prev, highlightPart: null, updatedAt: Date.now() }));
          }}
        />
      )}

      {/* z-30: Section 15 — Distance & Travel Side Panel */}
      {travelReport && (
        <TravelPanel
          report={travelReport}
          onClose={() => {
            setTravelReport(null);
            setHologram((prev) => ({ ...prev, globeArc: null, updatedAt: Date.now() }));
          }}
        />
      )}

      {/* z-30: Section 11 — Subtle bronze on-device hand tracking indicator */}
      <GestureIndicator snapshot={gestureSnapshot} onStop={stopGestureControl} />

      {/* z-30: Grounded Research / Comparison / Catalog panels (voice or text triggered only) */}
      {hologram.subject === 'research_card' && hologram.research && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pb-20 pointer-events-none">
          <div className="pointer-events-auto">
            <ResearchCardOverlay
              dossier={hologram.research}
              onClose={() => pushHologram(CORE_STATE)}
              onLoadLocalGlb={() => fileInputRef.current?.click()}
              onViewDirectGlb={
                hologram.research.directModelSource
                  ? () => {
                      const direct = hologram.research!.directModelSource!;
                      pushHologram({
                        subject: 'custom_glb',
                        title: hologram.research!.objectName,
                        subtitle: `${direct.website} · ${direct.license}`,
                        summary: hologram.research!.spokenDescription || hologram.research!.summary,
                        globeTarget: null,
                        highlightPart: null,
                        exploded: false,
                        autoRotate: true,
                        renderStyle: 'hologram',
                        assetMeta: {
                          id: `direct-${hologram.research!.objectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                          objectName: direct.name,
                          category: 'mechanical',
                          source: `${direct.website} — ${direct.author}`,
                          website: direct.website,
                          author: direct.author,
                          sourceUrl: direct.url,
                          license: direct.license,
                          verificationStatus: 'verified-glb',
                          trustLabel: direct.trustLabel,
                          limitationNote: direct.limitationNote,
                          glbUrl: direct.downloadUrl,
                        },
                        research: hologram.research,
                        updatedAt: Date.now(),
                      });
                    }
                  : undefined
              }
              onViewPlaceholder={() => {
                pushHologram({
                  subject: 'wireframe_placeholder',
                  title: hologram.research!.objectName,
                  subtitle: 'Approximate · Wireframe Placeholder',
                  summary:
                    hologram.research!.spokenDescription ||
                    `No free downloadable GLB matched ${hologram.research!.objectName}.`,
                  globeTarget: null,
                  highlightPart: null,
                  autoRotate: true,
                  research: hologram.research,
                  updatedAt: Date.now(),
                });
              }}
              onCompare={(other) => void handleCompareLookup(hologram.research!.objectName, other)}
              onShowOnGlobe={
                hologram.research.geoLocation
                  ? () => {
                      const g = hologram.research!.geoLocation!;
                      void showGlobePlace({
                        label: g.label,
                        country: g.country,
                        kind: g.kind,
                        lat: g.lat,
                        lon: g.lon,
                        summary: hologram.research!.summary,
                      });
                    }
                  : undefined
              }
              onViewSchematic={
                hologram.research.localAsset?.closestSchematic
                  ? () => {
                      const fallback = hologram.research!.localAsset!.closestSchematic!;
                      const spec = HOLOGRAM_SUBJECT_SPECS[fallback];
                      pushHologram({
                        subject: fallback,
                        title: `${spec.title} (Generic Alternative)`,
                        subtitle: `Not ${hologram.research!.objectName} · Reconstructed Schematic`,
                        summary: `Generic conceptual reference shown as an alternative to ${hologram.research!.objectName}.`,
                        globeTarget: null,
                        highlightPart: null,
                        assetMeta: null,
                        updatedAt: Date.now(),
                      });
                    }
                  : undefined
              }
            />
          </div>
        </div>
      )}

      {hologram.subject === 'comparison_card' && hologram.comparison && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pb-20 pointer-events-none">
          <div className="pointer-events-auto">
            <ComparisonCardOverlay
              comparison={hologram.comparison}
              onClose={() => pushHologram(CORE_STATE)}
              onInspectOne={(dossier) =>
                handleHologramCommand({
                  name: 'research_real_world_object',
                  args: { query: dossier.query, dossier },
                })
              }
            />
          </div>
        </div>
      )}

      {hologram.subject === 'catalog_card' && hologram.assetMeta && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 pb-20 pointer-events-none">
          <div className="pointer-events-auto w-[min(90vw,440px)] border border-[#00CFFF]/38 bg-[#020B18]/94 p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#00CFFF]">
                  Verified 3D GLB Not Loaded
                </p>
                <h2
                  className="mt-1 text-xl font-normal text-[#EAFBFF]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {hologram.assetMeta.objectName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => pushHologram(CORE_STATE)}
                aria-label="Close card"
                className="p-0.5 text-[#A8E8FF]/70 hover:text-[#EAFBFF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#A8E8FF]/88 leading-relaxed">
              Sir, I don&rsquo;t currently have a verified 3D model of that exact variant.
            </p>
            <div className="pt-2 border-t border-[#00A6FF]/20 text-[11px] text-[#A8E8FF]/72 space-y-0.5">
              <p>Source: {hologram.assetMeta.source}</p>
              <p>License: {hologram.assetMeta.license}</p>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 border border-[#00CFFF]/45 text-[10px] font-mono uppercase tracking-[0.14em] text-[#EAFBFF] hover:border-[#00CFFF] cursor-pointer inline-flex items-center gap-1.5"
              >
                <Upload className="w-3 h-3" />
                <span>Load .GLB</span>
              </button>
              <button
                type="button"
                onClick={() => pushHologram(CORE_STATE)}
                className="px-3 py-1.5 border border-[#00A6FF]/28 text-[10px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF] hover:text-[#EAFBFF] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* z-40: Corner controls stay completely hidden on the pure core screen; shown only when an overlay/hologram is open */}
      {hasActiveSurface && (
        <nav
          aria-label="Primary controls"
          className={`fixed top-3.5 right-4 sm:right-6 z-40 flex items-center gap-1.5 transition-opacity duration-500 ${
            controlsAwake || showSettings || showCamera || Boolean(memorySnapshot)
              ? 'opacity-95'
              : 'opacity-25 hover:opacity-95 focus-within:opacity-95'
          }`}
        >
          <button
            type="button"
            onClick={() => void listMemorySnapshot().then((snap) => setMemorySnapshot(snap))}
            className="px-2.5 py-1 border border-[#00d4ff]/26 bg-[#010409]/80 text-[10px] font-mono uppercase tracking-[0.18em] text-[#b4e8ff] hover:border-[#00d4ff]/65 hover:text-white transition-colors cursor-pointer"
          >
            History
          </button>
          <button
            type="button"
            onClick={handleClearStage}
            className="px-2.5 py-1 border border-[#00d4ff]/26 bg-[#010409]/80 text-[10px] font-mono uppercase tracking-[0.18em] text-[#b4e8ff] hover:border-[#00d4ff]/65 hover:text-white transition-colors cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCamera((prev) => {
                const next = !prev;
                if (next) setTravelReport(null);
                return next;
              });
            }}
            aria-pressed={showCamera}
            className={`px-2.5 py-1 border bg-[#010409]/80 text-[10px] font-mono uppercase tracking-[0.18em] transition-colors cursor-pointer ${
              showCamera
                ? 'border-[#00d4ff]/70 text-white'
                : 'border-[#00d4ff]/26 text-[#b4e8ff] hover:border-[#00d4ff]/65 hover:text-white'
            }`}
          >
            Camera
          </button>
          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            aria-label="Settings"
            aria-expanded={showSettings}
            className={`p-1.5 border bg-[#010409]/80 transition-colors cursor-pointer ${
              showSettings
                ? 'border-[#00d4ff]/70 text-white'
                : 'border-[#00d4ff]/22 text-[#8ccae8] hover:border-[#00d4ff]/65 hover:text-white'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
        </nav>
      )}

      {/* z-30: Show ephemeral captions / prompt / nudges ONLY when a voice session or overlay is active */}
      {(hasActiveSurface || sessionActive) && (
        <div
          className={`fixed bottom-10 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 ${
            coreCompact ? 'w-[min(calc(100vw-156px),460px)]' : 'w-[min(86vw,420px)]'
          }`}
        >
          {hasActiveSurface && activeNudge && !userSpeaking && (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-2 max-w-full px-2.5 py-1 border border-[#00d4ff]/28 bg-[#010409]/88 text-[11px] text-[#a7ecff]"
            >
              <span className="truncate">{activeNudge.text}</span>
              <button
                type="button"
                onClick={() => setActiveNudge(null)}
                aria-label="Dismiss tip"
                className="text-[#74b9d9] hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {liveCaption && (
            <p
              aria-live="polite"
              className={`text-center text-xs sm:text-sm leading-relaxed line-clamp-2 px-2 ${
                captionSpeaker === 'user'
                  ? 'text-[#7ce8ff]/90 italic'
                  : 'text-[#eefbff]/92'
              }`}
            >
              {liveCaption}
            </p>
          )}

          {hasActiveSurface && (
            <form onSubmit={handlePromptSubmit} className="w-full flex items-center gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={sessionActive ? 'Type or speak…' : 'Ask Jarvis…'}
                aria-label="Send a typed message or hologram request to Jarvis"
                className={`w-full bg-[#010409]/75 border-b border-[#00d4ff]/28 focus:border-[#00d4ff]/70 px-1 py-1.5 text-xs text-[#e6f7ff] placeholder:text-[#4e7a94] focus:outline-none transition-opacity duration-500 ${
                  controlsAwake || promptInput || sessionActive ? 'opacity-90' : 'opacity-28'
                }`}
              />
              {sessionActive && (
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className="p-1 text-[#8ccae8] hover:text-white cursor-pointer shrink-0"
                >
                  {isMuted ? (
                    <MicOff className="w-3.5 h-3.5 text-[#e06c75]" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-[#00d4ff]" />
                  )}
                </button>
              )}
            </form>
          )}
        </div>
      )}

      {/* z-40: Slim bottom status strip hidden on pure core screen; shown only when an overlay/hologram is open */}
      {hasActiveSurface && (
        <BottomStatusStrip
          connectionLabel={connectionLabel}
          startedAt={activeStartedAt}
          weather={weather}
          muted={soundPrefs.muted}
        />
      )}

      {/* z-50: Settings Modal (Voice, Wake Word, Sound Design, Live Weather, Gestures, Diagnostics, Setup) */}
      {showSettings && (
        <div
          role="dialog"
          aria-label="Jarvis settings"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010409]/88"
        >
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto bg-[#020B18] border border-[#00CFFF]/38 p-5 space-y-4 shadow-[0_0_54px_rgba(0,166,255,0.14)]">
            <div className="flex items-center justify-between border-b border-[#00A6FF]/22 pb-2.5">
              <h2
                className="text-lg font-normal text-[#EAFBFF] tracking-[0.14em] uppercase"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Settings
              </h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="Close settings"
                className="p-1 text-[#A8E8FF]/75 hover:text-[#EAFBFF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Voice & Wake Word */}
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="voice-select" className="text-[#A8E8FF]">
                  Voice Profile
                </label>
                <select
                  id="voice-select"
                  value={selectedVoice}
                  onChange={(e) => changeVoice(e.target.value as JarvisVoice)}
                  className="bg-[#010409] border border-[#00A6FF]/35 px-2.5 py-1 text-xs text-[#EAFBFF]"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id} className="bg-[#010409] text-[#EAFBFF]">
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#A8E8FF]">Wake Word (&ldquo;Jarvis&rdquo;)</span>
                <button
                  type="button"
                  onClick={() => void toggleWakeWord()}
                  disabled={!wakeWordSupported && !wakeWordEnabled}
                  aria-pressed={wakeWordEnabled}
                  className={`px-2.5 py-1 border text-[10px] font-mono uppercase tracking-[0.14em] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                    wakeWordEnabled
                      ? 'border-[#00CFFF] text-[#EAFBFF]'
                      : 'border-[#00A6FF]/30 text-[#A8E8FF]/80'
                  }`}
                >
                  <Radio className="w-3 h-3" />
                  <span>{wakeWordEnabled ? 'On' : 'Off'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="wake-sens" className="text-[#A8E8FF]">
                  Wake Sensitivity
                </label>
                <select
                  id="wake-sens"
                  value={wakeSensitivity}
                  onChange={(e) => setWakeSensitivity(e.target.value as WakeSensitivity)}
                  className="bg-[#010409] border border-[#00A6FF]/35 px-2.5 py-1 text-xs text-[#EAFBFF]"
                >
                  <option value="low">Low</option>
                  <option value="balanced">Balanced</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            {/* Section 9 — Sound Design Controls */}
            <div className="pt-3 border-t border-[#00A6FF]/20 space-y-2.5 text-xs">
              <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#00CFFF]">
                Sound Design
              </p>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#A8E8FF]">Master Sound</span>
                <button
                  type="button"
                  onClick={() => soundEngine.setMuted(!soundPrefs.muted)}
                  className={`px-2.5 py-1 border text-[10px] font-mono uppercase tracking-[0.14em] inline-flex items-center gap-1.5 cursor-pointer ${
                    soundPrefs.muted
                      ? 'border-[#e06c75]/55 text-[#f09ca3]'
                      : 'border-[#00CFFF]/45 text-[#EAFBFF]'
                  }`}
                >
                  {soundPrefs.muted ? (
                    <>
                      <VolumeX className="w-3 h-3" />
                      <span>Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3 h-3" />
                      <span>Active</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="sound-volume" className="text-[#A8E8FF]">
                  Volume ({Math.round(soundPrefs.volume * 100)}%)
                </label>
                <input
                  id="sound-volume"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={soundPrefs.volume}
                  onChange={(e) => soundEngine.setVolume(Number(e.target.value))}
                  className="w-32 accent-[#00CFFF]"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-[#A8E8FF]">Idle Ambient Hum</span>
                <button
                  type="button"
                  onClick={() => soundEngine.setIdleHumEnabled(!soundPrefs.idleHumEnabled)}
                  aria-pressed={soundPrefs.idleHumEnabled}
                  className={`px-2.5 py-1 border text-[10px] font-mono uppercase tracking-[0.14em] cursor-pointer ${
                    soundPrefs.idleHumEnabled
                      ? 'border-[#00CFFF] text-[#EAFBFF]'
                      : 'border-[#00A6FF]/30 text-[#A8E8FF]/78'
                  }`}
                >
                  {soundPrefs.idleHumEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            {/* Section 10 — Local Time, Time Zone & Open-Meteo Live Weather (Auto + Manual City) */}
            <div className="pt-3 border-t border-[#00A6FF]/20 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#00CFFF]">
                  Time &amp; Live Weather
                </p>
                <span
                  className={`px-1.5 py-0.5 border text-[9px] font-mono uppercase ${healthBadgeClass(
                    weather.status === 'ready' ? 'active' : 'off'
                  )}`}
                >
                  {weather.status === 'ready' ? 'Active' : 'Off'}
                </span>
              </div>
              <p className="text-[11px] text-[#A8E8FF]/82">
                {localClock.dateText}, {localClock.timeText} ({localClock.timeZone})
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="flex items-center justify-between gap-2 border border-[#00A6FF]/20 px-2 py-1 bg-[#010409]/60">
                  <span className="text-[#A8E8FF]/72">Permission</span>
                  <span
                    className={`px-1 border text-[9px] font-mono uppercase ${healthBadgeClass(
                      weather.permissionState ?? 'unknown'
                    )}`}
                  >
                    {weather.permissionState ?? 'unknown'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border border-[#00A6FF]/20 px-2 py-1 bg-[#010409]/60">
                  <span className="text-[#A8E8FF]/72">Init</span>
                  <span
                    className={`px-1 border text-[9px] font-mono uppercase ${healthBadgeClass(
                      weather.initStage ?? 'idle'
                    )}`}
                  >
                    {weather.initStage === 'requesting-location'
                      ? 'locating'
                      : weather.initStage === 'geocoding'
                        ? 'search'
                        : weather.initStage === 'fetching-weather'
                          ? 'weather'
                          : weather.initStage ?? 'idle'}
                  </span>
                </div>
              </div>

              {weather.status === 'ready' && typeof weather.temperatureC === 'number' && (
                <div className="border border-[#00CFFF]/28 bg-[#010409]/70 px-3 py-2 space-y-1 text-[11px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[#EAFBFF] font-medium truncate">
                      {weather.locationLabel || 'Current Location'}
                    </span>
                    <span className="font-mono text-[#00CFFF] tabular-nums shrink-0">
                      {weather.temperatureC}°C
                    </span>
                  </div>
                  <p className="text-[10px] text-[#A8E8FF]/80 capitalize">
                    {weather.condition || 'Live conditions'}
                    {typeof weather.apparentC === 'number' ? ` · feels ${weather.apparentC}°C` : ''}
                    {typeof weather.humidityPct === 'number' ? ` · humidity ${weather.humidityPct}%` : ''}
                    {typeof weather.windKmh === 'number' ? ` · wind ${weather.windKmh} km/h` : ''}
                    {typeof weather.precipitationMm === 'number' && weather.precipitationMm > 0
                      ? ` · ${weather.precipitationMm} mm`
                      : ''}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#A8E8FF]/80">
                  {weatherBusy
                    ? weather.initStage === 'geocoding'
                      ? 'Finding city coordinates…'
                      : weather.initStage === 'fetching-weather'
                        ? 'Fetching Open-Meteo weather…'
                        : 'Waiting for location permission…'
                    : 'Use device GPS location'}
                </span>
                <button
                  type="button"
                  disabled={weatherBusy}
                  onClick={() => void handleRefreshWeather()}
                  className="px-2.5 py-1 border border-[#00CFFF]/45 text-[10px] font-mono uppercase tracking-[0.14em] text-[#EAFBFF] hover:border-[#00CFFF] cursor-pointer shrink-0 disabled:opacity-45"
                >
                  {weatherBusy
                    ? weather.initStage === 'fetching-weather'
                      ? 'Weather…'
                      : weather.initStage === 'geocoding'
                        ? 'Search…'
                        : 'Locating…'
                    : weather.status === 'ready' && weather.source === 'geolocation'
                      ? 'Refresh'
                      : 'Use GPS'}
                </button>
              </div>

              {/* Manual city / location search fallback (real Open-Meteo Geocoding API) */}
              <form
                onSubmit={(e) => void handleManualWeatherSearch(e)}
                className="flex items-center gap-2 pt-0.5"
              >
                <input
                  type="text"
                  value={manualLocationInput}
                  onChange={(e) => setManualLocationInput(e.target.value)}
                  placeholder="Or enter city (e.g. Mumbai, London)…"
                  aria-label="Manual weather city or location"
                  className="flex-1 min-w-0 bg-[#010409] border border-[#00A6FF]/32 focus:border-[#00CFFF] px-2.5 py-1 text-[11px] text-[#EAFBFF] placeholder:text-[#A8E8FF]/45 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={weatherBusy || !manualLocationInput.trim()}
                  className="px-2.5 py-1 border border-[#00A6FF]/42 text-[10px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF] hover:border-[#00CFFF] hover:text-[#EAFBFF] cursor-pointer shrink-0 disabled:opacity-40"
                >
                  Lookup
                </button>
              </form>

              {weather.status === 'unavailable' && weather.reason && (
                <div
                  role="alert"
                  className="border border-[#e06c75]/50 bg-[#1a090b]/85 px-2.5 py-2 text-[10px] leading-snug text-[#f5d5d8]"
                >
                  {weather.reason}
                </div>
              )}
            </div>

            {/* MediaPipe Gesture Recognizer & Proactive Mode */}
            <div className="pt-3 border-t border-[#00A6FF]/20 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#00CFFF]">
                  Gestures &amp; Nudges
                </p>
                <span
                  className={`px-1.5 py-0.5 border text-[9px] font-mono uppercase ${healthBadgeClass(
                    gestureEnabled && gestureSnapshot.status === 'tracking' ? 'active' : 'off'
                  )}`}
                >
                  {gestureEnabled && gestureSnapshot.status === 'tracking' ? 'Active' : 'Off'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-[#EAFBFF]">Hand Gestures (Press G)</p>
                  <p className="text-[10px] text-[#A8E8FF]/70 leading-snug">
                    On-device MediaPipe Gesture Recognizer. Camera turns on only when enabled; frames never leave this device.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={gestureSnapshot.status === 'loading'}
                  onClick={() => void toggleGestureControl()}
                  aria-pressed={gestureEnabled && gestureSnapshot.status === 'tracking'}
                  className={`px-2.5 py-1 border text-[10px] font-mono uppercase tracking-[0.14em] shrink-0 cursor-pointer disabled:opacity-50 ${
                    gestureEnabled && gestureSnapshot.status === 'tracking'
                      ? 'border-[#00CFFF] text-[#EAFBFF]'
                      : 'border-[#00A6FF]/35 text-[#A8E8FF]'
                  }`}
                >
                  {gestureSnapshot.status === 'loading'
                    ? gestureSnapshot.initStage === 'loading-model'
                      ? 'Model…'
                      : 'Camera…'
                    : gestureEnabled && gestureSnapshot.status === 'tracking'
                      ? 'On'
                      : gestureSnapshot.status === 'error'
                        ? 'Retry'
                        : 'Off'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                <div className="flex items-center justify-between gap-2 border border-[#00A6FF]/20 px-2 py-1 bg-[#010409]/60">
                  <span className="text-[#A8E8FF]/72">Permission</span>
                  <span
                    className={`px-1 border text-[9px] font-mono uppercase ${healthBadgeClass(
                      gestureSnapshot.permissionState
                    )}`}
                  >
                    {gestureSnapshot.permissionState}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 border border-[#00A6FF]/20 px-2 py-1 bg-[#010409]/60">
                  <span className="text-[#A8E8FF]/72">Init</span>
                  <span
                    className={`px-1 border text-[9px] font-mono uppercase ${healthBadgeClass(
                      gestureSnapshot.initStage
                    )}`}
                  >
                    {gestureSnapshot.initStage === 'requesting-camera'
                      ? 'camera'
                      : gestureSnapshot.initStage === 'loading-model'
                        ? 'model'
                        : gestureSnapshot.initStage}
                  </span>
                </div>
              </div>
              {gestureSnapshot.status === 'error' && gestureSnapshot.error && (
                <div
                  role="alert"
                  className="border border-[#e06c75]/50 bg-[#1a090b]/85 px-2.5 py-2 text-[10px] leading-snug text-[#f5d5d8] space-y-1.5"
                >
                  <p>
                    <span className="font-mono uppercase text-[9px] text-[#f09ca3] mr-1.5">
                      {gestureSnapshot.errorCode === 'model-load' ? 'Model Error' : 'Camera Error'}
                    </span>
                    {gestureSnapshot.error}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (gestureControllerRef.current) {
                        gestureControllerRef.current.clearError();
                      } else {
                        setGestureSnapshot((curr) => ({
                          ...curr,
                          status: 'off',
                          initStage: 'idle',
                          error: undefined,
                          errorCode: undefined,
                        }));
                      }
                    }}
                    className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF] hover:text-white cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#EAFBFF]">Show Camera Preview</span>
                <button
                  type="button"
                  onClick={() => setShowGesturePreview((prev) => !prev)}
                  aria-pressed={showGesturePreview}
                  className={`px-2.5 py-1 border text-[10px] font-mono uppercase tracking-[0.14em] cursor-pointer ${
                    showGesturePreview
                      ? 'border-[#00CFFF] text-[#EAFBFF]'
                      : 'border-[#00A6FF]/35 text-[#A8E8FF]'
                  }`}
                >
                  {showGesturePreview ? 'Shown' : 'Hidden'}
                </button>
              </div>
              {showGesturePreview && gestureEnabled && (
                <video
                  ref={gesturePreviewRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full aspect-[4/3] object-cover -scale-x-100 border border-[#00CFFF]/35 bg-[#010409]"
                />
              )}
              <p className="text-[10px] text-[#A8E8FF]/68 leading-snug">
                Open Palm: activate menus · Closed Fist: pause · Hand L/R: rotate core · Forward/Back: zoom · Thumb Up / Pinch: confirm
              </p>
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[#A8E8FF]">Proactive Nudges</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !quietMode;
                    setQuietMode(next);
                    saveQuietMode(next);
                    if (next) setActiveNudge(null);
                  }}
                  aria-pressed={!quietMode}
                  className={`px-2.5 py-1 border text-[10px] font-mono uppercase tracking-[0.14em] cursor-pointer ${
                    !quietMode
                      ? 'border-[#00CFFF] text-[#EAFBFF]'
                      : 'border-[#00A6FF]/30 text-[#A8E8FF]/78'
                  }`}
                >
                  {quietMode ? 'Quiet Mode' : 'Normal Mode'}
                </button>
              </div>
            </div>

            {/* Real Health Diagnostics */}
            <div className="pt-3 border-t border-[#00A6FF]/20 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#00CFFF]">
                  Voice Health
                </span>
                <span className="text-[10px] font-mono text-[#A8E8FF]/62 tabular-nums">
                  Reconnects: {health.reconnectCount}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                {[
                  { label: 'Mic Permission', val: health.micPermission },
                  { label: 'Mic Stream', val: health.micStream },
                  { label: 'Wake Engine', val: health.wakeEngine },
                  { label: 'Live Link', val: health.liveConnection },
                  { label: 'Audio Output', val: health.audioOutput },
                  { label: 'Network', val: health.network },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-2 border border-[#00A6FF]/20 bg-[#010409]/60 px-2 py-1"
                  >
                    <span className="text-[#A8E8FF]/75 truncate">{item.label}</span>
                    <span
                      className={`px-1 border text-[9px] font-mono uppercase ${healthBadgeClass(
                        item.val
                      )}`}
                    >
                      {item.val}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer actions */}
            <div className="pt-3 border-t border-[#00A6FF]/20 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSettings(false);
                  setShowNeedsSetup(true);
                }}
                className="px-2.5 py-1 border border-[#00A6FF]/38 text-[10px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF] hover:border-[#00CFFF] inline-flex items-center gap-1 cursor-pointer"
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Setup Status</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 border border-[#00CFFF]/40 text-[10px] font-mono uppercase tracking-[0.14em] text-[#EAFBFF] hover:border-[#00CFFF] inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>Load .GLB</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* z-50: Needs Setup Card */}
      {showNeedsSetup && (
        <NeedsSetupCard
          capabilities={capabilities}
          checking={capabilitiesBusy}
          onRefresh={() => void refreshCapabilities()}
          onClose={() => setShowNeedsSetup(false)}
        />
      )}

      {/* z-50: Persistent Memory Viewer (ask-only / History button) */}
      {memorySnapshot && (
        <MemoryViewerCard
          snapshot={memorySnapshot}
          onClose={() => setMemorySnapshot(null)}
          onRequestForget={handleRequestForgetFromViewer}
          onRequestClearAll={() => setPendingMemoryAction({ type: 'clear-all' })}
        />
      )}

      {/* z-50: Confirmation-first Forget / Clear Memory Dialog */}
      {pendingMemoryAction && (
        <MemoryConfirmDialog
          action={pendingMemoryAction}
          busy={memoryBusy}
          onConfirm={() => void executePendingMemoryAction()}
          onCancel={() => {
            setPendingMemoryAction(null);
            flashNoticeCard('Memory', 'Cancelled — nothing was deleted.');
          }}
        />
      )}
    </div>
  );
}
