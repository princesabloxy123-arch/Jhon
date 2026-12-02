export type CosmicPaletteId = 'cyan' | 'violet' | 'amber' | 'emerald';

export type ExpressionMode = 'contemplation' | 'analysis' | 'pulse';

export type CameraPreset = 'frontal' | 'orbital' | 'profile';

export type RobotActivityState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type WorkspaceTabMode =
  | 'response'
  | 'preview'
  | 'terminal'
  | 'templates'
  | 'admin'
  | 'studio'
  | 'links'
  | 'document'
  | 'memory';

export type PreviewSubMode = 'site' | 'gps' | 'photos';

export type AssistantTaskCategory =
  | 'cadastro'
  | 'gerenciamento'
  | 'site'
  | 'gps'
  | 'fotos'
  | 'midia'
  | 'pesquisa';

export type AssistantTaskStatus = 'pendente' | 'em_andamento' | 'concluida';

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  phone?: string;
  goal?: string;
  bankLockHash?: string;
  bankLockSalt?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AssistantTask {
  id: string;
  userId: string;
  title: string;
  category: AssistantTaskCategory;
  status: AssistantTaskStatus;
  targetTab: string;
  details?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CityPhotoItem {
  photoUri: string;
  placeName: string;
  formattedAddress: string;
  googleMapsUri: string;
  attributionName: string;
  attributionUri: string;
}

export interface CitySearchResult {
  query: string;
  placeName: string;
  formattedAddress: string;
  location: { lat: number; lng: number } | null;
  googleMapsUri: string;
  photos: CityPhotoItem[];
  quotaExceeded?: boolean;
}

export interface TouristSpotItem {
  id: string;
  name: string;
  category: string;
  address: string;
  location: { lat: number; lng: number };
  googleMapsUri: string;
  photoUri?: string;
}

export interface TourismDiscoveryResult {
  source: 'google-places' | 'openstreetmap' | 'custom-gps' | 'wikipedia';
  queryUsed: string;
  spots: TouristSpotItem[];
  quotaExceeded?: boolean;
}

export interface GroundingLink {
  title: string;
  uri: string;
}

export interface AdminConfig {
  businessName: string;
  headline: string;
  subheadline: string;
  primaryColor: string;
  contactInfo: string;
  footerText: string;
  modules: string[];
}

export interface PublishedSite {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  htmlContent: string;
  adminConfig: AdminConfig;
  isPublished: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface UploadedMedia {
  id: string;
  type: 'image' | 'video';
  name: string;
  url: string;
  mimeType: string;
}

export interface WorkspaceArtifact {
  id: string;
  title: string;
  mode: 'preview' | 'terminal' | 'links' | 'document';
  htmlContent?: string;
  codeOrTerminal?: string;
  summary: string;
  links: GroundingLink[];
  createdAtMs: number;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'robot';
  text: string;
  hasArtifact: boolean;
  artifactId?: string;
  durationMs?: number;
  createdAtMs: number;
}

export interface PaletteConfig {
  id: CosmicPaletteId;
  label: string;
  primary: string;
  secondary: string;
  nebulaDeep: string;
  nebulaHighlight: string;
  swatch: string;
}

export const COSMIC_PALETTES: Record<CosmicPaletteId, PaletteConfig> = {
  cyan: {
    id: 'cyan',
    label: 'Ciano Estelar',
    primary: '#38bdf8',
    secondary: '#818cf8',
    nebulaDeep: '#09142c',
    nebulaHighlight: '#1e40af',
    swatch: '#38bdf8',
  },
  violet: {
    id: 'violet',
    label: 'Nebulosa Violeta',
    primary: '#c084fc',
    secondary: '#38bdf8',
    nebulaDeep: '#180d30',
    nebulaHighlight: '#5b21b6',
    swatch: '#c084fc',
  },
  amber: {
    id: 'amber',
    label: 'Âmbar Solar',
    primary: '#fbbf24',
    secondary: '#f97316',
    nebulaDeep: '#1e1008',
    nebulaHighlight: '#7c2d12',
    swatch: '#fbbf24',
  },
  emerald: {
    id: 'emerald',
    label: 'Éter Esmeralda',
    primary: '#34d399',
    secondary: '#2dd4bf',
    nebulaDeep: '#061c18',
    nebulaHighlight: '#0f766e',
    swatch: '#34d399',
  },
};

export interface HologramSettings {
  palette: CosmicPaletteId;
  expression: ExpressionMode;
  universeSpeed: number;
  holoDensity: number;
  autoOrbit: boolean;
}

export interface PlatformConfig {
  robotName: string;
  robotPersonalityPrompt: string;
  palette: CosmicPaletteId;
  expression: ExpressionMode;
  universeSpeed: number;
  holoDensity: number;
  autoOrbit: boolean;
  maxFreeSearches: number;
  adminWhatsapp: string;
  adminOwnerName: string;
  pixKey: string;
  pixBank: string;
  updatedAtMs: number;
}

export interface PlatformUser {
  userId: string;
  displayName: string;
  email: string;
  phone?: string;
  goal?: string;
  isBlocked: boolean;
  searchCount: number;
  managementPackageUnlocked: boolean;
  accessCodeHash?: string;
  accessCodeSalt?: string;
  accessPaymentNote?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type RobotSourceMode = 'gemini-api' | 'backup-kb';

export interface ApiNodeSummary {
  id: string;
  kind: 'gemini' | 'custom';
  label: string;
  model: string;
  host: string;
  status: 'ready' | 'cooldown';
  cooldownRemainingSec: number;
  successCount: number;
  lastLatencyMs: number | null;
}

export interface ApiRouterStatus {
  mode: RobotSourceMode;
  manualBankOnly: boolean;
  shouldTryGemini: boolean;
  cooldownUntilMs: number;
  cooldownRemainingSec: number;
  lastError: string | null;
  lastSuccessAtMs: number | null;
  lastFailureAtMs: number | null;
  matrixEntriesCount: number;
  learnedEntriesCount: number;
  customEntriesCount: number;
  totalIndexedCount: number;
  geminiKeysCount?: number;
  customApisCount?: number;
  totalApiNodesCount?: number;
  healthyApiNodesCount?: number;
  activeProviderLabel?: string;
  apiNodes?: ApiNodeSummary[];
}

export interface KbCacheEntry {
  id: string;
  question: string;
  answer: string;
  category: string;
  createdAtMs: number;
  hits: number;
}

export type MediaMode = 'radio' | 'music' | 'tv';

export type MediaAction =
  | 'open'
  | 'play'
  | 'pause'
  | 'resume'
  | 'next'
  | 'previous'
  | 'stop'
  | 'close'
  | 'mute'
  | 'unmute'
  | 'volume_up'
  | 'volume_down';

export interface MediaItem {
  id: string;
  type: MediaMode;
  title: string;
  subtitle: string;
  streamType: 'audio' | 'hls' | 'youtube';
  streamUrl: string;
  youtubeId?: string;
  artworkUrl?: string;
  source: string;
  requestedStep?: string;
  isLive?: boolean;
}

export interface MediaCommandPayload {
  mode: MediaMode;
  action: MediaAction;
  query?: string;
  orderedQueue?: string[];
  items?: MediaItem[];
  autoPlay?: boolean;
  providersUsed?: string[];
  hasYoutubeKey?: boolean;
}

