export type MessageRole = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  text: string;
  timestamp: number;
}

export type WakeEngineType = 'speech-recognition' | 'vad-transcribe' | 'manual';

export type WakeSensitivity = 'low' | 'balanced' | 'high';

export type JarvisVisualState =
  | 'standby'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'unavailable';

export type AssistantCoreState = JarvisVisualState;

export type JarvisVoice =
  | 'en-gb-training-1'
  | 'en-gb-tutor-14'
  | 'en-gb-training-10'
  | 'en-gb-tutor-8'
  | 'en-gb-csagent-7'
  | 'Charon'
  | 'Fenrir'
  | 'Puck'
  | 'Kore'
  | 'Zephyr';

export const DEFAULT_JARVIS_VOICE: JarvisVoice = 'en-gb-training-1';

export const VOICE_OPTIONS: Array<{
  id: JarvisVoice;
  label: string;
  accent?: string;
}> = [
  { id: 'en-gb-training-1', label: 'Clear British Butler (Default)', accent: 'en-GB' },
  { id: 'en-gb-training-10', label: 'Smooth British Gentleman', accent: 'en-GB' },
  { id: 'en-gb-tutor-14', label: 'Crisp British Baritone', accent: 'en-GB' },
  { id: 'en-gb-tutor-8', label: 'Calm British Librarian', accent: 'en-GB' },
  { id: 'en-gb-csagent-7', label: 'Clear Neutral British', accent: 'en-GB' },
  { id: 'Charon', label: 'Neutral Classic Deep', accent: 'en' },
];

export type VoiceHealthStatus = 'ok' | 'degraded' | 'error' | 'inactive';

export interface VoiceHealthReport {
  micPermission: 'granted' | 'prompt' | 'denied' | 'unknown';
  micStream: VoiceHealthStatus;
  wakeEngine: VoiceHealthStatus;
  liveConnection: VoiceHealthStatus;
  audioOutput: VoiceHealthStatus;
  network: 'online' | 'offline';
  reconnectCount: number;
  lastIssue: string | null;
  lastRecoveryAt: number | null;
}

export type HologramSubject =
  | 'core'
  | 'earth'
  | 'solar_system'
  | 'sword'
  | 'car'
  | 'motorcycle'
  | 'engine'
  | 'jet_engine'
  | 'circuit'
  | 'eiffel_tower'
  | 'building'
  | 'heart'
  | 'custom_glb'
  | 'wireframe_placeholder'
  | 'catalog_card'
  | 'research_card'
  | 'comparison_card';

export type GlobeTargetKind =
  | 'planet'
  | 'continent'
  | 'country'
  | 'city'
  | 'landmark';

export type HologramAction =
  | 'rotate_left'
  | 'rotate_right'
  | 'flip_other_side'
  | 'zoom_in'
  | 'zoom_out'
  | 'reset_view'
  | 'highlight_part'
  | 'auto_rotate_toggle'
  | 'explode_toggle'
  | 'previous_view'
  | 'close_to_core';

export interface GlobeTarget {
  label: string;
  country?: string;
  kind: GlobeTargetKind;
  lat: number;
  lon: number;
  zoom?: number;
  summary?: string;
}

export interface GlobeArc {
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
}

export interface TravelModeEstimate {
  available: boolean;
  distanceKm?: number;
  durationHours?: number;
  note?: string;
  source?: string;
  error?: string;
}

export interface TravelReport {
  origin: {
    label: string;
    country?: string;
    lat: number;
    lon: number;
    nearCoast?: boolean;
  };
  destination: {
    label: string;
    country?: string;
    lat: number;
    lon: number;
    timeZone?: string;
    localTimeText?: string;
    localDateText?: string;
    nearCoast?: boolean;
    weather?: {
      status: 'ready' | 'unavailable';
      temperatureC?: number;
      condition?: string;
      windKmh?: number;
      precipitationMm?: number;
      error?: string;
    };
  };
  greatCircleKm: number;
  plane: TravelModeEstimate;
  car: TravelModeEstimate;
  walking: TravelModeEstimate;
  water: TravelModeEstimate;
  failures: Array<{ source: string; reason: string }>;
  fetchedAt: number;
}

export type HologramTrustLabel = 'Verified' | 'Reconstructed' | 'Approximate';

export type ModelVerificationStatus =
  | 'verified-glb'
  | 'procedural-schematic'
  | 'catalog-unloaded';

export interface AssetMetadata {
  id: string;
  objectName: string;
  manufacturer?: string;
  model?: string;
  generation?: string;
  year?: string;
  variant?: string;
  category:
    | 'suv'
    | 'mpv'
    | 'sedan'
    | 'hatchback'
    | 'supercar'
    | 'motorcycle'
    | 'sword'
    | 'historical'
    | 'mechanical'
    | 'architecture'
    | 'anatomy'
    | 'astronomy';
  source: string;
  license: string;
  verificationStatus: ModelVerificationStatus;
  trustLabel?: HologramTrustLabel;
  website?: string;
  author?: string;
  sourceUrl?: string;
  limitationNote?: string;
  isPlaceholder?: boolean;
  glbUrl?: string;
  closestSchematic?: Exclude<
    HologramSubject,
    'custom_glb' | 'wireframe_placeholder' | 'catalog_card' | 'research_card' | 'comparison_card' | 'core'
  >;
  specs?: string[];
  aliases?: string[];
}

export interface ResearchSource {
  title: string;
  url: string;
}

export interface Repo3DCandidate {
  provider: string;
  id: string;
  name: string;
  author: string;
  license: string;
  licenseSlug?: string;
  viewerUrl: string;
  downloadUrl?: string;
  thumbnailUrl?: string;
  faceCount?: number;
  isDownloadable: boolean;
}

export interface DirectModelSource {
  website: string;
  name: string;
  author: string;
  license: string;
  url: string;
  downloadUrl: string;
  trustLabel: HologramTrustLabel;
  limitationNote?: string;
}

export interface ProviderSearchStatus {
  name: string;
  status: 'matched' | 'no-match' | 'key-required' | 'error';
  detail: string;
}

export type ResearchPipelineStatus =
  | 'verified-glb'
  | 'external-3d-candidate'
  | 'grounded-no-glb'
  | 'procedural-schematic';

export interface ResearchDossier {
  query: string;
  objectName: string;
  manufacturer?: string;
  model?: string;
  generation?: string;
  year?: string;
  variant?: string;
  category?: string;
  dimensions?: string;
  summary: string;
  spokenDescription?: string;
  keySpecs: string[];
  interiorDetails?: string;
  powertrainOrMaterial?: string;
  confidence: 'high' | 'medium' | 'low';
  verificationStatus: ResearchPipelineStatus;
  trustLabel?: HologramTrustLabel;
  sources: ResearchSource[];
  repoCandidates: Repo3DCandidate[];
  directModelSource?: DirectModelSource | null;
  searchedProviders?: ProviderSearchStatus[];
  reconstructionAvailable: boolean;
  reconstructionNote: string;
  limitationNote: string;
  localAsset?: AssetMetadata | null;
  geoLocation?: GlobeTarget | null;
  fetchedAt: number;
  cached?: boolean;
}

export interface ComparisonPayload {
  left: ResearchDossier;
  right: ResearchDossier;
  highlights: string[];
}

export interface HologramState {
  subject: HologramSubject;
  title: string;
  subtitle?: string;
  summary?: string;
  globeTarget?: GlobeTarget | null;
  globeArc?: GlobeArc | null;
  highlightPart?: string | null;
  assetMeta?: AssetMetadata | null;
  research?: ResearchDossier | null;
  comparison?: ComparisonPayload | null;
  exploded?: boolean;
  autoRotate?: boolean;
  renderStyle?: 'hologram' | 'pbr';
  updatedAt: number;
}

export interface ModelCapabilities {
  geminiConfigured: boolean;
  sketchfabTokenConfigured: boolean;
  polyPizzaKeyConfigured: boolean;
  reconstructionKeyConfigured: boolean;
  nasaPublicDomainAvailable: boolean;
}

export interface NeedsSetupItem {
  id: string;
  title: string;
  status: 'ready' | 'needs-setup' | 'browser-limit';
  missingKey?: string;
  explanation: string;
}

export interface MemoryTurn {
  role: 'user' | 'jarvis';
  text: string;
  timestamp: number;
}

export interface MemoryFact {
  id: string;
  text: string;
  category: 'name' | 'preference' | 'project' | 'request' | 'note';
  createdAt: number;
  updatedAt: number;
}

export interface MemoryProfile {
  key: 'primary';
  summary: string;
  updatedAt: number;
  lastSessionId?: string;
}

export interface MemoryConversation {
  id: string;
  title: string;
  startedAt: number;
  endedAt: number;
  turns: MemoryTurn[];
  summarized: boolean;
}

export interface MemorySnapshot {
  profile: MemoryProfile;
  facts: MemoryFact[];
  conversations: MemoryConversation[];
}

export interface MemoryForgetTarget {
  kind: 'fact' | 'conversation';
  id: string;
  label: string;
}

export type PendingMemoryAction =
  | { type: 'forget-one'; target: MemoryForgetTarget }
  | { type: 'clear-all' };

export interface HologramCommandPayload {
  name:
    | 'show_location_on_globe'
    | 'show_hologram_object'
    | 'lookup_verified_model'
    | 'research_real_world_object'
    | 'compare_models'
    | 'control_hologram'
    | 'return_to_core'
    | 'recall_memory'
    | 'request_forget_memory'
    | 'request_clear_memory'
    | 'confirm_memory_action'
    | 'set_proactive_mode'
    | 'start_teaching_mode'
    | 'control_teaching_mode'
    | 'show_distance_and_travel';
  args: Record<string, unknown>;
}
