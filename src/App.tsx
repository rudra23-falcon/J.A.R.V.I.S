import { useCallback, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Cog,
  Globe,
  Heart,
  Info,
  Landmark,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RotateCcw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  HologramViewport,
  type CameraActionSignal,
  type GlbLoadStatus,
} from './components/HologramViewport';
import {
  ComparisonCardOverlay,
  ResearchCardOverlay,
} from './components/ResearchOverlay';
import { resolveKnownLocation } from './components/hologram/locations';
import {
  HOLOGRAM_SUBJECT_SPECS,
  type ModelPartMeta,
} from './components/hologram/types';
import { useJarvisLive } from './hooks/useJarvisLive';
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
  type ResearchDossier,
  type VoiceHealthStatus,
  type WakeSensitivity,
} from './types';

const STATE_META = {
  standby: { label: 'Standby', textClass: 'text-[#88dcff]' },
  listening: { label: 'Listening', textClass: 'text-[#bff6ff]' },
  thinking: { label: 'Thinking', textClass: 'text-[#38bdf8]' },
  speaking: { label: 'Speaking', textClass: 'text-[#7ce8ff]' },
  interrupted: { label: 'Interrupted', textClass: 'text-[#67e8f9]' },
  reconnecting: { label: 'Reconnecting', textClass: 'text-amber-300' },
  unavailable: { label: 'Unavailable', textClass: 'text-rose-300' },
} as const;

const SCHEMATIC_SUBJECTS = new Set<HologramSubject>(['car', 'motorcycle', 'sword']);

function healthBadgeClass(status: VoiceHealthStatus | 'online' | 'offline' | 'granted' | 'prompt' | 'denied' | 'unknown'): string {
  if (status === 'ok' || status === 'online' || status === 'granted') {
    return 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10';
  }
  if (status === 'degraded' || status === 'prompt') {
    return 'text-amber-200 border-amber-400/35 bg-amber-500/12';
  }
  if (status === 'error' || status === 'offline' || status === 'denied') {
    return 'text-rose-200 border-rose-400/35 bg-rose-500/12';
  }
  return 'text-slate-400 border-slate-600/35 bg-slate-900/50';
}

const CORE_STATE: HologramState = {
  subject: 'core',
  title: 'JARVIS Neural Core',
  subtitle: 'Primary Holographic Matrix',
  globeTarget: null,
  highlightPart: null,
  updatedAt: 0,
};

const QUICK_HOLOGRAMS: Array<{
  subject: HologramSubject;
  label: string;
  icon: typeof Globe;
}> = [
  { subject: 'core', label: 'Core', icon: Sparkles },
  { subject: 'earth', label: 'Earth', icon: Globe },
  { subject: 'solar_system', label: 'Solar', icon: Globe },
  { subject: 'engine', label: 'Engine', icon: Cog },
  { subject: 'car', label: 'Car', icon: Cog },
  { subject: 'motorcycle', label: 'Moto', icon: Cog },
  { subject: 'sword', label: 'Sword', icon: Sparkles },
  { subject: 'eiffel_tower', label: 'Eiffel', icon: Landmark },
  { subject: 'building', label: 'Tower', icon: Landmark },
  { subject: 'heart', label: 'Heart', icon: Heart },
];

const VALID_SUBJECTS = new Set<HologramSubject>([
  'core',
  'earth',
  'solar_system',
  'sword',
  'car',
  'motorcycle',
  'engine',
  'eiffel_tower',
  'building',
  'heart',
]);

function formatCoord(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

export default function App() {
  const [showInfo, setShowInfo] = useState(false);
  const [dockOpen, setDockOpen] = useState(false);
  const [hologram, setHologram] = useState<HologramState>(CORE_STATE);
  const [cameraSignal, setCameraSignal] = useState<CameraActionSignal | null>(null);
  const [glbStatus, setGlbStatus] = useState<GlbLoadStatus | null>(null);
  const [glbParts, setGlbParts] = useState<ModelPartMeta[]>([]);
  const [registryQuery, setRegistryQuery] = useState('');
  const [registryBusy, setRegistryBusy] = useState(false);
  const [registryFeedback, setRegistryFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localBlobUrlRef = useRef<string | null>(null);
  const historyRef = useRef<HologramState[]>([]);
  const signalCounterRef = useRef(0);
  const hologramRef = useRef<HologramState>(CORE_STATE);
  hologramRef.current = hologram;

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

      // Fallback to real server-side geocoding if coordinates were omitted
      if ((lat === undefined || lon === undefined) && kind !== 'planet') {
        try {
          const resp = await fetch(`/api/geocode?q=${encodeURIComponent(label)}`);
          if (resp.ok) {
            const data = (await resp.json()) as {
              lat?: number;
              lon?: number;
              country?: string;
              label?: string;
            };
            if (typeof data.lat === 'number' && typeof data.lon === 'number') {
              lat = data.lat;
              lon = data.lon;
              args.country = args.country || data.country;
            }
          }
        } catch {
          // Graceful fallback to whole planet if offline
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
        pushHologram(CORE_STATE);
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
            subtitle: [dossier.manufacturer, dossier.generation, dossier.year].filter(Boolean).join(' · ') || 'Verified 3D Asset',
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
        const query = typeof a.query === 'string' && a.query.trim() ? a.query.trim() : 'Requested Model';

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
            subtitle: [asset.manufacturer, asset.generation, asset.year].filter(Boolean).join(' · ') || 'Verified 3D Asset',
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

        // Honest catalog-unloaded verification card — never fake a real brand/model!
        pushHologram({
          subject: 'catalog_card',
          title: asset.objectName,
          subtitle: [asset.manufacturer, asset.generation, asset.year].filter(Boolean).join(' · ') || 'Catalog Reference',
          summary:
            "Sir, I don't currently have a verified 3D model of that exact variant.",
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
    [goBackHologram, pushHologram, showGlobePlace, triggerCameraAction]
  );

  const {
    visualState,
    sessionActive,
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
    clearError,
    startLiveSession,
    endLiveSession,
    manualInterrupt,
    toggleWakeWord,
    setWakeSensitivity,
    toggleMute,
    changeVoice,
  } = useJarvisLive({ onHologramCommand: handleHologramCommand });

  const handleRegistryLookup = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q) return;
      setRegistryBusy(true);
      setRegistryFeedback(null);
      try {
        const resp = await fetch('/api/research', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: q }),
        });
        if (!resp.ok) throw new Error('Research failed');
        const dossier = (await resp.json()) as ResearchDossier;
        handleHologramCommand({
          name: 'research_real_world_object',
          args: { query: q, dossier },
        });
      } catch {
        setRegistryFeedback('Could not reach live research service.');
      } finally {
        setRegistryBusy(false);
      }
    },
    [handleHologramCommand]
  );

  const handleCompareLookup = useCallback(
    async (leftQuery: string, rightQuery: string) => {
      setRegistryBusy(true);
      setRegistryFeedback(null);
      try {
        const resp = await fetch('/api/research/compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ leftQuery, rightQuery }),
        });
        if (!resp.ok) throw new Error('Compare failed');
        const comparison = (await resp.json()) as ComparisonPayload;
        handleHologramCommand({
          name: 'compare_models',
          args: { comparison },
        });
      } catch {
        setRegistryFeedback('Could not complete side-by-side comparison.');
      } finally {
        setRegistryBusy(false);
      }
    },
    [handleHologramCommand]
  );

  // Strict honesty rule: never display "Listening" if mic stream or live connection dropped
  const displayState = (() => {
    if (
      visualState === 'listening' &&
      sessionActive &&
      (health.liveConnection !== 'ok' || health.micStream === 'error')
    ) {
      return health.liveConnection === 'degraded' ? 'reconnecting' : 'unavailable';
    }
    return visualState;
  })();

  const meta = STATE_META[displayState];
  const meterPercent = Math.round(Math.min(1, audioLevel) * 100);
  const isHoloActive = hologram.subject !== 'core';

  const statusCue = (() => {
    if (isConnecting) return 'Connecting real-time voice...';
    if (displayState === 'reconnecting') {
      return health.lastIssue || 'Recovering voice link automatically...';
    }
    if (displayState === 'unavailable') {
      return health.lastIssue || 'Microphone or connection unavailable — tap to retry';
    }
    if (displayState === 'interrupted') return 'Paused — listening to you, Sir';
    if (displayState === 'speaking') return 'Speak anytime or tap the core to interrupt';
    if (displayState === 'thinking') return 'Processing your request...';
    if (displayState === 'listening') {
      return isMuted
        ? 'Microphone muted — unmute to continue'
        : 'Speak naturally — ask about Earth, objects, or anything, Sir';
    }
    if (wakeWordEnabled) {
      return 'Say "Jarvis" anywhere in a sentence to begin';
    }
    return 'Tap the core to start a live conversation';
  })();

  const handleCoreClick = () => {
    if (isConnecting) return;
    if (visualState === 'speaking') {
      manualInterrupt();
      return;
    }
    if (sessionActive) {
      endLiveSession({ playSound: true });
      return;
    }
    void startLiveSession();
  };

  const handleLocalGlbImport = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      if (localBlobUrlRef.current) {
        URL.revokeObjectURL(localBlobUrlRef.current);
      }
      const blobUrl = URL.createObjectURL(file);
      localBlobUrlRef.current = blobUrl;

      const cleanName = file.name.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Local 3D Model';
      pushHologram({
        subject: 'custom_glb',
        title: cleanName,
        subtitle: 'Local Photorealistic PBR Model',
        summary: `Loaded from ${file.name} with original real-world PBR materials preserved.`,
        globeTarget: null,
        highlightPart: null,
        assetMeta: {
          id: `local-${Date.now()}`,
          objectName: cleanName,
          category: 'mechanical',
          source: `Local file (${file.name})`,
          license: 'User-provided local asset',
          verificationStatus: 'verified-glb',
          glbUrl: blobUrl,
        },
        updatedAt: Date.now(),
      });
      setRegistryFeedback(null);
    },
    [pushHologram]
  );

  const activeParts =
    hologram.subject === 'custom_glb'
      ? glbParts
      : (HOLOGRAM_SUBJECT_SPECS[hologram.subject]?.parts ?? []);

  return (
    <div className="jarvis-bg relative h-dvh w-screen overflow-hidden flex flex-col text-slate-100 select-none">
      {/* Hidden local GLB/GLTF file input for user-provided photorealistic assets */}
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

      {/* Whisper-quiet hairline electric-blue HUD framing echoing the Marvel JARVIS reference */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="hidden sm:block absolute top-14 left-8 right-[26%] h-[1px] bg-gradient-to-r from-[#0e6fd1]/65 via-[#00c8ff]/28 to-transparent" />
        <div className="hidden sm:block absolute top-[54px] left-8 w-28 h-[3px] bg-gradient-to-r from-[#38bdf8]/70 to-transparent" />
        <div className="hidden md:block absolute top-28 bottom-24 left-8 w-[1px] bg-gradient-to-b from-transparent via-[#0e6fd1]/35 to-transparent" />
        <div className="hidden md:block absolute top-24 bottom-24 right-8 w-[1px] bg-gradient-to-b from-transparent via-[#0e6fd1]/30 to-transparent" />
        <div className="hidden lg:block absolute top-[18%] bottom-[18%] left-[16%] right-[16%] border-x border-[#00c8ff]/10" />
        <div className="hidden sm:block absolute bottom-16 left-8 right-24 h-[1px] bg-gradient-to-r from-[#00b4ff]/40 via-[#0b4c96]/20 to-transparent" />
        <svg
          viewBox="0 0 80 80"
          className="hidden sm:block absolute bottom-4 right-5 w-16 h-16 opacity-40"
        >
          <circle cx="40" cy="40" r="32" fill="none" stroke="#1aa7ff" strokeWidth="0.7" strokeDasharray="18 8 6 8" />
          <circle cx="40" cy="40" r="22" fill="none" stroke="#00d9ff" strokeWidth="0.9" strokeDasharray="10 6" />
          <circle cx="40" cy="40" r="10" fill="none" stroke="#a5f3fc" strokeWidth="1.2" />
          <line x1="40" y1="2" x2="40" y2="16" stroke="#1aa7ff" strokeWidth="0.7" />
          <line x1="40" y1="64" x2="40" y2="78" stroke="#1aa7ff" strokeWidth="0.7" />
          <line x1="2" y1="40" x2="16" y2="40" stroke="#1aa7ff" strokeWidth="0.7" />
          <line x1="64" y1="40" x2="78" y2="40" stroke="#1aa7ff" strokeWidth="0.7" />
        </svg>
      </div>

      {/* Minimal Floating Top Bar */}
      <header className="relative z-30 shrink-0 pt-safe px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="text-lg sm:text-xl font-semibold tracking-[0.22em] text-[#cff6ff] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            JARVIS
          </span>

          {isHoloActive && (
            <button
              type="button"
              onClick={() => pushHologram(CORE_STATE)}
              className="min-h-[32px] px-2.5 rounded-full border border-cyan-400/35 bg-[#040d1d]/90 text-[11px] font-medium text-cyan-100 inline-flex items-center gap-1 hover:border-cyan-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Core</span>
            </button>
          )}

          {(displayState === 'reconnecting' || displayState === 'unavailable') && (
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-mono uppercase tracking-wider ${
                displayState === 'reconnecting'
                  ? 'border-amber-400/35 bg-amber-500/12 text-amber-200'
                  : 'border-rose-400/35 bg-rose-500/12 text-rose-200'
              }`}
            >
              {displayState === 'reconnecting' ? 'Reconnecting' : 'Voice Issue'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void toggleWakeWord()}
            disabled={!wakeWordSupported && !wakeWordEnabled}
            aria-pressed={wakeWordEnabled}
            aria-label={
              wakeWordEnabled
                ? 'Disable Jarvis wake word'
                : 'Enable Jarvis wake word'
            }
            className={`min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              wakeWordEnabled
                ? 'border-cyan-400/60 bg-cyan-500/20 text-[#e6f7ff]'
                : 'border-cyan-500/25 bg-[#040d1d]/90 text-slate-300 hover:text-white hover:border-cyan-400/50'
            }`}
          >
            <Radio
              className={`w-3.5 h-3.5 ${
                wakeWordEnabled ? 'text-cyan-300' : 'text-slate-400'
              }`}
            />
            <span>{wakeWordEnabled ? 'Wake On' : 'Wake Word'}</span>
          </button>

          <select
            aria-label="Jarvis voice profile"
            value={selectedVoice}
            onChange={(e) => changeVoice(e.target.value as JarvisVoice)}
            className="hidden sm:block min-h-[40px] rounded-full bg-[#040d1d]/90 border border-cyan-500/25 px-3.5 py-1.5 text-xs font-medium text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 cursor-pointer"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id} className="bg-[#040d1d] text-slate-100">
                {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowInfo((prev) => !prev)}
            aria-expanded={showInfo}
            aria-label="Voice, wake word, and hologram settings"
            className={`min-h-[40px] min-w-[40px] rounded-full border inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 shrink-0 cursor-pointer ${
              showInfo
                ? 'border-cyan-400/60 bg-cyan-500/20 text-[#e6f7ff]'
                : 'border-cyan-500/25 bg-[#040d1d]/90 text-slate-300 hover:text-white'
            }`}
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Center Full-Screen Stage */}
      <main className="relative flex-1 min-h-0 flex flex-col items-center justify-center px-6 pb-8">
        {/* Error Toast */}
        {errorMessage && (
          <div
            role="alert"
            className="absolute top-2 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,520px)] px-4 py-3 rounded-2xl bg-[#1A0D12]/95 border border-rose-400/35 text-xs sm:text-sm text-rose-100 flex items-center justify-between gap-3"
          >
            <span className="leading-snug">{errorMessage}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  clearError();
                  void startLiveSession();
                }}
                className="min-h-[34px] px-3 rounded-lg bg-rose-400/20 hover:bg-rose-400/30 border border-rose-300/35 text-xs font-medium text-white cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={clearError}
                className="min-h-[34px] px-2 text-xs text-rose-300 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Always-Mounted Genuine 3D WebGL Stage (Core + Earth + Schematics + Photorealistic PBR GLB) */}
        <div
          className={`absolute inset-0 z-10 transition-opacity duration-300 ${
            hologram.subject === 'catalog_card' ||
            hologram.subject === 'research_card' ||
            hologram.subject === 'comparison_card'
              ? 'opacity-18 pointer-events-none'
              : 'opacity-100 pointer-events-auto'
          }`}
        >
          <HologramViewport
            hologram={hologram}
            visualState={displayState}
            audioLevel={audioLevel}
            cameraSignal={cameraSignal}
            onCoreClick={handleCoreClick}
            onGlbStatus={setGlbStatus}
            onGlbPartsDiscovered={setGlbParts}
            onAutoRotateChange={(active) =>
              setHologram((prev) =>
                prev.autoRotate === active ? prev : { ...prev, autoRotate: active }
              )
            }
          />
        </div>

        {/* Minimal Hologram Readout + Honest Credit & License Line (Top-Left, non-occluding) */}
        {isHoloActive &&
          hologram.subject !== 'catalog_card' &&
          hologram.subject !== 'research_card' &&
          hologram.subject !== 'comparison_card' && (
          <div className="absolute top-2 left-4 sm:left-8 z-20 max-w-[300px] sm:max-w-sm">
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-300">
              {hologram.subtitle || 'Holographic Projection'}
            </p>
            <h1
              className="mt-0.5 text-lg sm:text-2xl font-semibold text-[#e6f7ff] leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {hologram.title}
            </h1>
            {hologram.subject === 'custom_glb' && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {(() => {
                  const lbl = hologram.assetMeta?.trustLabel || 'Verified';
                  const cls =
                    lbl === 'Verified'
                      ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-300'
                      : lbl === 'Reconstructed'
                        ? 'border-sky-400/40 bg-sky-500/12 text-sky-200'
                        : 'border-amber-400/40 bg-amber-500/12 text-amber-200';
                  const BadgeIcon = lbl === 'Verified' ? ShieldCheck : ShieldAlert;
                  return (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-wider ${cls}`}
                    >
                      <BadgeIcon className="w-3 h-3" />
                      <span>{lbl}</span>
                    </span>
                  );
                })()}
                {glbStatus?.cached && (
                  <span className="text-[9px] font-mono uppercase text-cyan-300/80">
                    Instant Cache
                  </span>
                )}
              </div>
            )}
            {hologram.subject === 'wireframe_placeholder' && (
              <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-400/40 bg-amber-500/12 text-[10px] font-mono uppercase tracking-wider text-amber-200">
                <ShieldAlert className="w-3 h-3" />
                <span>Approximate · No Free GLB Found</span>
              </p>
            )}
            {SCHEMATIC_SUBJECTS.has(hologram.subject) && (
              <p className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-sky-400/35 bg-sky-500/12 text-[10px] font-mono uppercase tracking-wider text-sky-200">
                <span>Reconstructed · Reference Schematic</span>
              </p>
            )}
            {glbStatus && glbStatus.state !== 'loaded' && (
              <p
                className={`mt-1 text-[11px] ${
                  glbStatus.state === 'error' ? 'text-rose-300' : 'text-cyan-200'
                }`}
              >
                {glbStatus.message}
              </p>
            )}
            {hologram.globeTarget && hologram.globeTarget.kind !== 'planet' && (
              <p className="mt-1 text-[11px] font-mono text-cyan-300/90 tabular-nums">
                {formatCoord(hologram.globeTarget.lat, hologram.globeTarget.lon)}
              </p>
            )}
            {hologram.highlightPart && (
              <p className="mt-1 text-xs text-slate-200">
                Focus: <span className="text-cyan-200 capitalize">{hologram.highlightPart.replace(/_/g, ' ')}</span>
              </p>
            )}
            {hologram.summary && (
              <p className="mt-1.5 text-xs text-slate-300/90 leading-snug line-clamp-2">
                {hologram.summary}
              </p>
            )}
            {hologram.subject === 'custom_glb' && hologram.assetMeta && (
              <div className="mt-2 pt-1.5 border-t border-cyan-400/20 text-[10px] text-slate-300/90 space-y-0.5">
                <p>
                  <span className="text-cyan-300">{hologram.assetMeta.website || 'Local GLB'}</span>
                  {' · '}
                  <span>{hologram.assetMeta.objectName}</span>
                  {' by '}
                  <span className="text-slate-100">{hologram.assetMeta.author || hologram.assetMeta.source}</span>
                  {' · '}
                  <span className="text-sky-200">{hologram.assetMeta.license}</span>
                </p>
                {hologram.assetMeta.sourceUrl && /^https:\/\//.test(hologram.assetMeta.sourceUrl) && (
                  <a
                    href={hologram.assetMeta.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline pointer-events-auto"
                  >
                    <span>Source &amp; License</span>
                  </a>
                )}
                {hologram.assetMeta.limitationNote && (
                  <p className="text-amber-200/80 leading-snug">
                    {hologram.assetMeta.limitationNote}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Live Google Search Grounded Research Dossier */}
        {hologram.subject === 'research_card' && hologram.research && (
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
        )}

        {/* Live Side-by-Side Grounded Comparison Card */}
        {hologram.subject === 'comparison_card' && hologram.comparison && (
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
        )}

        {/* Honest Catalog Verification Card (Shown when exact verified GLB isn't loaded yet) */}
        {hologram.subject === 'catalog_card' && hologram.assetMeta && (
          <div className="relative z-20 w-[min(92vw,470px)] rounded-2xl border border-cyan-400/40 bg-[#040d1d]/95 p-5 sm:p-6 shadow-[0_0_60px_rgba(0,160,255,0.2)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.18em] text-amber-300">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Verified 3D GLB Not Loaded</span>
                </p>
                <h2
                  className="mt-1 text-xl sm:text-2xl font-semibold text-[#e6f7ff] leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {hologram.assetMeta.objectName}
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {[
                    hologram.assetMeta.manufacturer,
                    hologram.assetMeta.generation,
                    hologram.assetMeta.year,
                    hologram.assetMeta.variant,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Specification Pending'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => pushHologram(CORE_STATE)}
                aria-label="Return to core"
                className="min-h-[34px] min-w-[34px] rounded-full inline-flex items-center justify-center text-slate-400 hover:text-white hover:bg-cyan-400/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-200 leading-relaxed">
              Sir, I don&rsquo;t currently have a verified 3D model of that exact
              variant. Rather than displaying an inaccurate substitute, here is its
              verified catalog record.
            </p>

            {hologram.assetMeta.specs && hologram.assetMeta.specs.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-300 border-t border-cyan-400/20 pt-3">
                {hologram.assetMeta.specs.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="pt-3 border-t border-cyan-400/20 text-[11px] text-slate-400 space-y-1">
              <p>
                <span className="text-slate-200 font-medium">Source:</span>{' '}
                {hologram.assetMeta.source}
              </p>
              <p>
                <span className="text-slate-200 font-medium">License:</span>{' '}
                {hologram.assetMeta.license}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[38px] px-4 rounded-full border border-cyan-400/55 bg-sky-500/22 hover:bg-sky-500/34 text-xs font-medium text-[#e6f7ff] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Load Verified .GLB File</span>
              </button>
              {hologram.assetMeta.closestSchematic && (
                <button
                  type="button"
                  onClick={() => {
                    const fallback = hologram.assetMeta!.closestSchematic!;
                    const spec = HOLOGRAM_SUBJECT_SPECS[fallback];
                    pushHologram({
                      subject: fallback,
                      title: `${spec.title} (Generic Alternative)`,
                      subtitle: `Not ${hologram.assetMeta!.objectName} · Unbranded Schematic`,
                      summary: `Generic conceptual reference shown as an alternative to ${hologram.assetMeta!.objectName}.`,
                      globeTarget: null,
                      highlightPart: null,
                      assetMeta: null,
                      updatedAt: Date.now(),
                    });
                  }}
                  className="min-h-[38px] px-4 rounded-full border border-cyan-400/30 bg-[#06152c] hover:border-cyan-300/55 text-xs font-medium text-sky-200 cursor-pointer transition-colors"
                >
                  Generic Schematic Alternative
                </button>
              )}
              <button
                type="button"
                onClick={() => pushHologram(CORE_STATE)}
                className="min-h-[38px] px-4 rounded-full border border-cyan-400/22 bg-[#041022] hover:border-cyan-300/45 text-xs text-slate-300 cursor-pointer transition-colors"
              >
                Return to Core
              </button>
            </div>
          </div>
        )}

        {/* Subtle Floating Status Readout Below the 3D Neural Sphere */}
        {!isHoloActive && (
          <div className="pointer-events-none absolute bottom-16 sm:bottom-14 left-1/2 -translate-x-1/2 z-20 text-center w-[min(90vw,460px)]">
            {liveCaption && (
              <p
                aria-live="polite"
                className={`mb-2 text-sm sm:text-[15px] leading-relaxed line-clamp-2 max-w-xl mx-auto px-3 py-1 rounded-xl ${
                  captionSpeaker === 'user'
                    ? 'text-sky-200/92 italic'
                    : 'text-slate-100/95'
                }`}
              >
                {liveCaption}
              </p>
            )}
            <p
              className={`text-base sm:text-lg font-medium tracking-[0.14em] uppercase transition-colors duration-200 ${meta.textClass}`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isConnecting ? 'Connecting' : meta.label}
            </p>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              {statusCue}
            </p>
            <div className="mt-2.5 mx-auto w-36 sm:w-44 h-[2px] rounded-full bg-slate-800/80 overflow-hidden">
              <div
                className={`h-full transition-transform duration-75 origin-left ${
                  displayState === 'interrupted'
                    ? 'bg-amber-400'
                    : displayState === 'reconnecting'
                      ? 'bg-amber-300'
                      : displayState === 'unavailable'
                        ? 'bg-rose-400'
                        : displayState === 'listening'
                          ? 'bg-cyan-300'
                          : displayState === 'thinking'
                            ? 'bg-sky-500'
                            : 'bg-[#1aa7ff]'
                }`}
                style={{
                  transform: `scaleX(${Math.max(0.03, meterPercent / 100)})`,
                }}
              />
            </div>
          </div>
        )}

        {/* Ephemeral Live Caption while inspecting a 3D Hologram / Model */}
        {isHoloActive && liveCaption && (
          <div className="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 z-20 px-4 text-center w-[min(92vw,600px)]">
            <p
              aria-live="polite"
              className={`text-sm sm:text-[15px] leading-relaxed line-clamp-2 max-w-xl mx-auto px-3 py-1 rounded-xl bg-[#020814]/86 ${
                captionSpeaker === 'user'
                  ? 'text-sky-200/92 italic'
                  : 'text-slate-100/95'
              }`}
            >
              {liveCaption}
            </p>
          </div>
        )}

        {/* Settings & Voice Guide Modal (No backdrop-blur over WebGL) */}
        {showInfo && (
          <div
            role="dialog"
            aria-label="Voice, wake word, and hologram settings"
            className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/82"
          >
            <div className="w-full max-w-md max-h-[86dvh] overflow-y-auto rounded-2xl bg-[#040d1d] border border-cyan-400/32 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2
                  className="text-base font-semibold text-[#e6f7ff]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Voice, Wake Word &amp; Holograms
                </h2>
                <button
                  type="button"
                  onClick={() => setShowInfo(false)}
                  aria-label="Close"
                  className="min-h-[36px] min-w-[36px] rounded-full inline-flex items-center justify-center text-slate-400 hover:text-white hover:bg-cyan-400/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                <p>
                  Say <strong className="text-cyan-300">&ldquo;Jarvis&rdquo;</strong>{' '}
                  anywhere in a sentence — beginning, middle, or end — for example:{' '}
                  <em className="text-[#e6f7ff]">
                    &ldquo;Wake up, Daddy&rsquo;s home, Jarvis.&rdquo;
                  </em>{' '}
                  The full sentence is buffered and understood intact.
                </p>
                <p>
                  Ask about any real-world vehicle, aircraft, historical weapon, engine,
                  or location. Live Google Search grounding gathers verified specs and
                  citations, Sketchfab&rsquo;s public API discovers downloadable licensed
                  3D models, and verified <strong className="text-sky-200">.GLB/.GLTF</strong>{' '}
                  files render in true photorealistic PBR materials inside the electric-blue HUD.
                </p>
                <p className="text-slate-400">
                  <strong className="text-slate-200">Browser restriction:</strong>{' '}
                  Browsers pause microphone capture when you switch tabs,
                  minimize the window, or lock an iPhone screen.
                  {!wakeWordSupported && (
                    <span>
                      {' '}Use Chrome, Edge, or Safari for wake-word standby, or tap
                      the core directly.
                    </span>
                  )}
                </p>
              </div>

              {/* Live Voice Health Diagnostics */}
              <div className="pt-3 border-t border-cyan-400/20 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                    Voice Health Diagnostics
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                    Reconnects: {health.reconnectCount}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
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
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#06152c] border border-cyan-400/16 px-2.5 py-1.5"
                    >
                      <span className="text-slate-400 truncate">{item.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase ${healthBadgeClass(
                          item.val
                        )}`}
                      >
                        {item.val}
                      </span>
                    </div>
                  ))}
                </div>
                {health.lastIssue && (
                  <p className="text-[11px] text-amber-200/90 leading-snug">
                    Last issue: {health.lastIssue}
                  </p>
                )}
                {health.lastRecoveryAt && (
                  <p className="text-[11px] text-emerald-300/85 tabular-nums">
                    Last recovered: {new Date(health.lastRecoveryAt).toLocaleTimeString()}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-cyan-400/20 flex items-center justify-between gap-3">
                <label
                  htmlFor="wake-sensitivity-select"
                  className="text-xs font-medium text-slate-300"
                >
                  Wake Sensitivity
                </label>
                <select
                  id="wake-sensitivity-select"
                  value={wakeSensitivity}
                  onChange={(e) => setWakeSensitivity(e.target.value as WakeSensitivity)}
                  className="min-h-[38px] rounded-lg bg-[#06152c] border border-cyan-400/30 px-3 text-xs text-slate-100"
                >
                  <option value="low">Low (Fewer false triggers)</option>
                  <option value="balanced">Balanced (Recommended)</option>
                  <option value="high">High (Catch every mention)</option>
                </select>
              </div>

              <div className="sm:hidden pt-3 border-t border-cyan-400/20 flex items-center justify-between gap-3">
                <label
                  htmlFor="mobile-voice-select"
                  className="text-xs font-medium text-slate-300"
                >
                  British Voice
                </label>
                <select
                  id="mobile-voice-select"
                  value={selectedVoice}
                  onChange={(e) => changeVoice(e.target.value as JarvisVoice)}
                  className="min-h-[38px] rounded-lg bg-[#06152c] border border-cyan-400/30 px-3 text-xs text-slate-100"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Collapsible Bottom Hologram Dock (Zero Center Occlusion) */}
      <div className="relative z-30 shrink-0 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockOpen((prev) => !prev)}
          aria-expanded={dockOpen}
          className="mb-1.5 px-3 py-1 rounded-full border border-cyan-400/28 bg-[#040d1d]/92 text-[11px] font-medium text-sky-200 inline-flex items-center gap-1.5 hover:border-cyan-300/60 transition-colors cursor-pointer"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Holograms</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Holograms</span>
            </>
          )}
        </button>

        {dockOpen && (
          <div className="mb-2 w-full max-w-[min(940px,95vw)] rounded-2xl border border-cyan-400/28 bg-[#030b1a]/95 px-3 py-2.5 space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_HOLOGRAMS.map((item) => {
                const Icon = item.icon;
                const active = hologram.subject === item.subject;
                const isSchematic = SCHEMATIC_SUBJECTS.has(item.subject);
                return (
                  <button
                    key={item.subject}
                    type="button"
                    onClick={() => {
                      if (item.subject === 'core') {
                        pushHologram(CORE_STATE);
                      } else if (item.subject === 'earth') {
                        void showGlobePlace({ label: 'Planet Earth', kind: 'planet' });
                      } else {
                        const spec = HOLOGRAM_SUBJECT_SPECS[item.subject];
                        pushHologram({
                          subject: item.subject,
                          title: spec.title,
                          subtitle: isSchematic
                            ? `Conceptual Schematic · ${spec.subtitle}`
                            : spec.subtitle,
                          globeTarget: null,
                          highlightPart: null,
                          assetMeta: null,
                          updatedAt: Date.now(),
                        });
                      }
                    }}
                    className={`min-h-[34px] px-3 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'border-cyan-300/65 bg-sky-500/28 text-[#e6f7ff]'
                        : 'border-cyan-400/20 bg-[#06152c] text-slate-300 hover:border-cyan-300/45 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                    {isSchematic && (
                      <span className="text-[9px] font-mono uppercase text-cyan-300/75">
                        Sch
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Live Real-World Research & 3D Discovery Search */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRegistryLookup(registryQuery);
              }}
              className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-cyan-400/16"
            >
              <div className="relative flex-1 min-w-[180px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                <input
                  type="text"
                  value={registryQuery}
                  onChange={(e) => setRegistryQuery(e.target.value)}
                  placeholder="Research any object (Fortuner, Seltos, Boeing 787, Katana...)"
                  aria-label="Research real-world object and 3D model registry"
                  className="w-full min-h-[32px] pl-8 pr-2.5 rounded-lg bg-[#06152c] border border-cyan-400/24 text-xs text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-cyan-300/70"
                />
              </div>
              <button
                type="submit"
                disabled={registryBusy || !registryQuery.trim()}
                className="min-h-[32px] px-3 rounded-lg border border-cyan-400/45 bg-sky-500/22 hover:bg-sky-500/34 disabled:opacity-45 text-[11px] font-medium text-[#e6f7ff] cursor-pointer"
              >
                {registryBusy ? 'Researching...' : 'Research'}
              </button>
              <div className="hidden sm:flex items-center gap-1">
                {['James Webb', 'Curiosity', 'Ferrari', 'Fortuner', 'Apollo'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRegistryQuery(preset);
                      void handleRegistryLookup(preset);
                    }}
                    className="min-h-[28px] px-2 rounded-full border border-cyan-400/20 bg-[#051226] text-[10px] text-slate-300 hover:border-cyan-300/50 hover:text-[#e6f7ff] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[32px] px-3 rounded-lg border border-cyan-400/45 bg-[#061a36] hover:border-cyan-300/65 text-[11px] font-medium text-sky-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Load .GLB</span>
              </button>
              {registryFeedback && (
                <span className="w-full text-[11px] text-sky-200/85">
                  {registryFeedback}
                </span>
              )}
            </form>

            {isHoloActive &&
              hologram.subject !== 'catalog_card' &&
              hologram.subject !== 'research_card' &&
              hologram.subject !== 'comparison_card' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-cyan-400/18">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerCameraAction('rotate_left')}
                    className="min-h-[32px] px-2.5 rounded-lg border border-cyan-400/24 bg-[#06152c] text-slate-200 hover:border-cyan-300/50 inline-flex items-center gap-1 text-xs cursor-pointer"
                    aria-label="Rotate left"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rotate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHologram((prev) => ({
                        ...prev,
                        autoRotate: !(prev.autoRotate ?? true),
                      }));
                      triggerCameraAction('auto_rotate_toggle');
                    }}
                    className={`min-h-[32px] px-2.5 rounded-lg border text-xs cursor-pointer ${
                      hologram.autoRotate === false
                        ? 'border-cyan-400/24 bg-[#06152c] text-slate-300'
                        : 'border-cyan-300/60 bg-sky-500/24 text-[#e6f7ff]'
                    }`}
                  >
                    Auto-Rotate
                  </button>
                  {hologram.subject === 'custom_glb' && (glbStatus?.partCount ?? 0) > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setHologram((prev) => ({
                          ...prev,
                          exploded: !prev.exploded,
                          updatedAt: Date.now(),
                        }))
                      }
                      className={`min-h-[32px] px-2.5 rounded-lg border text-xs cursor-pointer ${
                        hologram.exploded
                          ? 'border-cyan-300/70 bg-cyan-500/30 text-[#e6f7ff]'
                          : 'border-cyan-400/24 bg-[#06152c] text-slate-200 hover:border-cyan-300/50'
                      }`}
                    >
                      {hologram.exploded ? 'Reassemble' : 'Explode View'}
                    </button>
                  )}
                  {hologram.subject === 'custom_glb' && (
                    <button
                      type="button"
                      onClick={() =>
                        setHologram((prev) => ({
                          ...prev,
                          renderStyle: prev.renderStyle === 'pbr' ? 'hologram' : 'pbr',
                        }))
                      }
                      className="min-h-[32px] px-2.5 rounded-lg border border-cyan-400/24 bg-[#06152c] text-sky-200 hover:border-cyan-300/50 text-xs cursor-pointer"
                    >
                      {hologram.renderStyle === 'pbr' ? 'Holo Shader' : 'Solid PBR'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => triggerCameraAction('zoom_in')}
                    className="min-h-[32px] px-2 rounded-lg border border-cyan-400/24 bg-[#06152c] text-slate-200 hover:border-cyan-300/50 inline-flex items-center text-xs cursor-pointer"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerCameraAction('zoom_out')}
                    className="min-h-[32px] px-2 rounded-lg border border-cyan-400/24 bg-[#06152c] text-slate-200 hover:border-cyan-300/50 inline-flex items-center text-xs cursor-pointer"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => pushHologram(CORE_STATE)}
                    className="min-h-[32px] px-2.5 rounded-lg border border-rose-400/30 bg-rose-500/12 text-rose-200 hover:bg-rose-500/20 text-xs cursor-pointer"
                  >
                    Clear Stage
                  </button>
                </div>

                {hologram.subject === 'earth' ? (
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {['London', 'India', 'New York', 'Tokyo', 'Australia', 'Eiffel Tower'].map(
                      (place) => (
                        <button
                          key={place}
                          type="button"
                          onClick={() => {
                            const loc = resolveKnownLocation(place);
                            if (loc) {
                              void showGlobePlace(loc);
                            }
                          }}
                          className="min-h-[30px] px-2.5 rounded-full border border-cyan-400/22 bg-[#06152c] text-[11px] text-sky-200 hover:border-cyan-300/60 cursor-pointer shrink-0"
                        >
                          {place}
                        </button>
                      )
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {activeParts.map((part) => {
                      const highlighted = hologram.highlightPart === part.key;
                      return (
                        <button
                          key={part.key}
                          type="button"
                          onClick={() =>
                            setHologram((prev) => ({
                              ...prev,
                              highlightPart: highlighted ? null : part.key,
                              updatedAt: Date.now(),
                            }))
                          }
                          className={`min-h-[30px] px-2.5 rounded-full border text-[11px] cursor-pointer shrink-0 ${
                            highlighted
                              ? 'border-cyan-300/70 bg-sky-500/32 text-[#e6f7ff]'
                              : 'border-cyan-400/22 bg-[#06152c] text-slate-300 hover:border-cyan-300/50'
                          }`}
                        >
                          {part.label.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Minimal Bottom Session Controls */}
      <footer className="relative z-30 shrink-0 pb-safe px-6 flex items-center justify-center gap-3">
        {!sessionActive ? (
          <button
            type="button"
            disabled={isConnecting}
            onClick={() => void startLiveSession()}
            className="min-h-[48px] px-7 rounded-full bg-gradient-to-r from-[#0b6bd6] via-[#00c4ff] to-[#1aa7ff] hover:brightness-110 disabled:opacity-45 text-[#020814] font-semibold text-sm inline-flex items-center gap-2.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 shadow-[0_0_32px_rgba(0,196,255,0.38)] cursor-pointer disabled:cursor-wait"
          >
            <Mic className="w-4 h-4" />
            <span>{isConnecting ? 'Connecting...' : 'Start Conversation'}</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={isMuted}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`min-h-[48px] px-5 rounded-full border text-sm font-medium inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80 cursor-pointer ${
                isMuted
                  ? 'border-amber-400/45 bg-amber-500/14 text-amber-200 hover:bg-amber-500/22'
                  : 'border-cyan-400/32 bg-[#040d1d]/92 text-slate-200 hover:border-cyan-300/60'
              }`}
            >
              {isMuted ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-cyan-300" />
                  <span>Mic On</span>
                </>
              )}
            </button>

            {visualState === 'speaking' && (
              <button
                type="button"
                onClick={manualInterrupt}
                className="min-h-[48px] px-5 rounded-full border border-amber-400/40 bg-amber-500/14 hover:bg-amber-500/22 text-amber-200 text-sm font-medium inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Interrupt</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => endLiveSession({ playSound: true })}
              aria-label="End live voice session"
              className="min-h-[48px] px-5 rounded-full border border-rose-400/32 bg-rose-500/12 hover:bg-rose-500/20 text-rose-200 text-sm font-medium inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300 cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>End</span>
            </button>
          </>
        )}
      </footer>
    </div>
  );
}
