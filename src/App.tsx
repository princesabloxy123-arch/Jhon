/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AudioLines,
  ChevronDown,
  ImagePlus,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Radio,
  Settings2,
  Shield,
  Sparkles,
  Terminal,
  Tv,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AccessPaywallModal } from './components/AccessPaywallModal';
import { AdminMasterModal } from './components/AdminMasterModal';
import { AuthRegistrationModal } from './components/AuthRegistrationModal';
import { FloatingGpsWidget } from './components/FloatingGpsWidget';
import { FloatingIntroVideoWidget } from './components/FloatingIntroVideoWidget';
import { FloatingSmartTips } from './components/FloatingSmartTips';
import { FloatingTvShowcaseWidget } from './components/FloatingTvShowcaseWidget';
import { HologramCanvas } from './components/HologramCanvas';
import {
  MediaRadioTvPlayer,
  type IncomingMediaCommand,
} from './components/MediaRadioTvPlayer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { WorkspaceDrawer } from './components/WorkspaceDrawer';
import {
  loadSiteLocalFallback,
  saveSiteLocalFallback,
} from './data/siteTemplates';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  useRobotVoice,
  type SpeechCaptureMeta,
} from './hooks/useRobotVoice';
import { auth, googleProvider } from './lib/firebase';
import {
  DEFAULT_PLATFORM_CONFIG,
  activatePackageWithGeneratedCode,
  deleteAssistantTaskFromDb,
  deletePublishedSiteFromDb,
  deleteWorkspaceArtifactFromDb,
  ensurePlatformUserRecord,
  generateSafeId,
  getPublishedSiteById,
  getUserProfileFromDb,
  incrementPlatformUserSearchCount,
  isOwnerAdminEmail,
  saveAssistantTaskToDb,
  saveConversationTurnToDb,
  savePublishedSiteToDb,
  saveUserProfileToDb,
  saveWorkspaceArtifactToDb,
  submitUserPaymentRequest,
  subscribeAssistantTasks,
  subscribePlatformConfig,
  subscribePlatformUser,
  subscribePublishedSites,
  subscribeRobotMemory,
} from './lib/robotMemory';
import type {
  AdminConfig,
  ApiRouterStatus,
  AssistantTask,
  AssistantTaskCategory,
  CitySearchResult,
  ConversationMessage,
  GroundingLink,
  HologramSettings,
  MediaCommandPayload,
  MediaMode,
  PlatformConfig,
  PlatformUser,
  PreviewSubMode,
  PublishedSite,
  RobotActivityState,
  RobotSourceMode,
  UploadedMedia,
  UserProfile,
  WorkspaceArtifact,
  WorkspaceTabMode,
} from './types/hologram';

interface ThinkApiResponse {
  transcript?: string;
  replyText?: string;
  audioBase64?: string | null;
  workspaceArtifact?: {
    title: string;
    mode: 'preview' | 'terminal' | 'links' | 'document';
    htmlContent?: string;
    codeOrTerminal?: string;
    summary: string;
    links: GroundingLink[];
  } | null;
  citySearchResult?: CitySearchResult | null;
  mediaCommand?: MediaCommandPayload | null;
  links?: GroundingLink[];
  action?:
    | 'open_workspace'
    | 'close_workspace'
    | 'open_memory'
    | 'open_templates'
    | 'open_studio'
    | 'open_gps'
    | 'open_photos'
    | 'open_media'
    | null;
  activeRouter?: string;
  sourceMode?: RobotSourceMode;
  apiStatus?: ApiRouterStatus;
  error?: string;
}

function isAuthorizedUser(u: User | null): u is User {
  return Boolean(u && u.emailVerified);
}

export default function App() {
  const [standaloneSiteId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('site');
    return raw && /^[a-zA-Z0-9_-]{1,128}$/.test(raw) ? raw : null;
  });
  const [editSiteId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('edit');
    return raw && /^[a-zA-Z0-9_-]{1,128}$/.test(raw) ? raw : null;
  });
  const [standaloneSite, setStandaloneSite] = useState<PublishedSite | null>(
    null,
  );
  const [standaloneLoading, setStandaloneLoading] = useState<boolean>(
    Boolean(standaloneSiteId),
  );

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [artifacts, setArtifacts] = useState<WorkspaceArtifact[]>([]);
  const [publishedSites, setPublishedSites] = useState<PublishedSite[]>([]);
  const [tasks, setTasks] = useState<AssistantTask[]>([]);
  const [activeSiteId, setActiveSiteId] = useState<string | null>(editSiteId);
  const [currentArtifact, setCurrentArtifact] =
    useState<WorkspaceArtifact | null>(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(Boolean(editSiteId));
  const [floatingMode, setFloatingMode] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTabMode>(
    editSiteId ? 'admin' : 'response',
  );
  const [previewSubMode, setPreviewSubMode] = useState<PreviewSubMode>('site');
  const [isThinking, setIsThinking] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMedia | null>(
    null,
  );

  // Google Maps Platform state (Live GPS + City Photos + Quota monitor)
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '',
  );
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [citySearch, setCitySearch] = useState<CitySearchResult | null>(null);

  // Admin Raimundo Netto, Global Config, User Blocking & 50-Search Paywall State
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(
    DEFAULT_PLATFORM_CONFIG,
  );
  const [platformUser, setPlatformUser] = useState<PlatformUser | null>(null);
  const [localSearchCount, setLocalSearchCount] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('jhon_guest_usage_count') || '0');
      return Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0;
    } catch {
      return 0;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authLimitNotice, setAuthLimitNotice] = useState<string | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [guestNoticeDismissed, setGuestNoticeDismissed] = useState(false);
  const [hasRegisteredOnDevice, setHasRegisteredOnDevice] = useState<boolean>(
    () => {
      try {
        return localStorage.getItem('jhon_registered_user_done_v1') === '1';
      } catch {
        return false;
      }
    },
  );
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallReason, setPaywallReason] = useState<
    'search_limit' | 'package_locked'
  >('package_locked');
  const [apiRouterStatus, setApiRouterStatus] =
    useState<ApiRouterStatus | null>(null);
  const [mediaPlayerOpen, setMediaPlayerOpen] = useState(false);
  const [mediaPlayerMinimized, setMediaPlayerMinimized] = useState(false);
  const [incomingMediaCommand, setIncomingMediaCommand] =
    useState<IncomingMediaCommand | null>(null);
  const mediaCmdSeqRef = useRef(0);
  const pwaInstall = usePWAInstall();

  const handleOpenMediaMode = useCallback(
    (targetMode: MediaMode, customQuery?: string) => {
      mediaCmdSeqRef.current += 1;
      setIncomingMediaCommand({
        seq: mediaCmdSeqRef.current,
        payload: {
          mode: targetMode,
          action: 'play',
          query:
            customQuery?.trim() ||
            (targetMode === 'tv'
              ? 'CNN Brasil'
              : targetMode === 'radio'
                ? 'Brasil FM'
                : 'Top Brasil'),
          autoPlay: true,
        },
      });
      setWorkspaceOpen(false);
      setMediaPlayerOpen(true);
    },
    [],
  );

  useEffect(() => {
    try {
      localStorage.removeItem('jhon_preferred_engine');
    } catch {
      // Ignore storage error
    }
  }, []);

  const isRegisteredUser = Boolean(isAuthorizedUser(user) && userProfile);
  const isOwnerAdmin = isAuthorizedUser(user) && isOwnerAdminEmail(user.email);
  const isPackageUnlocked = Boolean(
    isOwnerAdmin || adminUnlocked || platformUser?.managementPackageUnlocked,
  );
  const maxFreeSearches = platformConfig.maxFreeSearches || 50;
  const guestMaxSearches = Math.max(1, Math.floor(maxFreeSearches * 0.8));
  const searchesUsed = isRegisteredUser
    ? (platformUser?.searchCount ?? 0)
    : localSearchCount;

  const messagesRef = useRef<ConversationMessage[]>([]);
  const userRef = useRef<User | null>(null);
  const userProfileRef = useRef<UserProfile | null>(null);
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const speakerEnabledRef = useRef<boolean>(true);
  const platformConfigRef = useRef<PlatformConfig>(platformConfig);
  const platformUserRef = useRef<PlatformUser | null>(platformUser);
  const isPackageUnlockedRef = useRef<boolean>(isPackageUnlocked);
  const adminUnlockedRef = useRef<boolean>(adminUnlocked);
  const isOwnerAdminRef = useRef<boolean>(isOwnerAdmin);
  const localSearchCountRef = useRef<number>(localSearchCount);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const mediaObjectUrlRef = useRef<string | null>(null);
  const playAudioRef = useRef<
    (audioBase64: string | null, fallbackText: string) => Promise<void>
  >(async () => {});
  const publishSiteRef = useRef<
    ((params: {
      id?: string;
      title: string;
      category: string;
      htmlContent: string;
      adminConfig: AdminConfig;
    }) => Promise<PublishedSite>) | null
  >(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    userProfileRef.current = userProfile;
    if (isAuthorizedUser(user) && userProfile) {
      setHasRegisteredOnDevice(true);
      setAuthModalOpen(false);
      setAuthLimitNotice(null);
      try {
        localStorage.setItem('jhon_registered_user_done_v1', '1');
      } catch {
        // Ignore storage error
      }
    }
  }, [user, userProfile]);

  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  useEffect(() => {
    platformConfigRef.current = platformConfig;
  }, [platformConfig]);

  useEffect(() => {
    platformUserRef.current = platformUser;
  }, [platformUser]);

  useEffect(() => {
    isPackageUnlockedRef.current = isPackageUnlocked;
  }, [isPackageUnlocked]);

  useEffect(() => {
    adminUnlockedRef.current = adminUnlocked;
  }, [adminUnlocked]);

  useEffect(() => {
    isOwnerAdminRef.current = isOwnerAdmin;
  }, [isOwnerAdmin]);

  useEffect(() => {
    localSearchCountRef.current = localSearchCount;
    if (!isRegisteredUser) {
      try {
        localStorage.setItem('jhon_guest_usage_count', String(localSearchCount));
      } catch {
        // Ignore storage error
      }
    }
  }, [localSearchCount, isRegisteredUser]);

  // Listen to Tier 1/Tier 2 Google Maps Platform quota exceeded events & fetch config
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);

    fetch('/api/maps-config')
      .then((r) => r.json())
      .then((d: { apiKey?: string }) => {
        if (typeof d.apiKey === 'string' && d.apiKey.trim()) {
          setMapsApiKey(d.apiKey.trim());
        }
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuota);
    };
  }, []);

  const refreshApiRouterStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/robot/kb?action=status');
      if (!res.ok) return;
      const data = (await res.json()) as { status?: ApiRouterStatus };
      if (data.status) {
        setApiRouterStatus(data.status);
      }
    } catch {
      // Ignore status check error
    }
  }, []);

  const handleProbeApiPool = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }

      const res = await fetch('/api/robot/kb', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'probe' }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        status?: ApiRouterStatus;
      };
      if (data.status) {
        setApiRouterStatus(data.status);
      }

      if (data.ok) {
        return {
          ok: true,
          message:
            data.message ||
            'Cluster Gemini + APIs Customizadas testado e conectado para voz e pesquisas.',
        };
      }

      return {
        ok: false,
        message:
          data.message ||
          data.error ||
          'Nenhuma chave de API respondeu no momento. Verifique as variáveis na Vercel.',
      };
    } catch {
      return {
        ok: false,
        message: 'Não foi possível testar as APIs agora. Tente novamente.',
      };
    }
  }, [adminToken]);

  useEffect(() => {
    if (standaloneSiteId) return;
    void refreshApiRouterStatus();
  }, [refreshApiRouterStatus, standaloneSiteId]);

  useEffect(() => {
    return () => {
      if (mediaObjectUrlRef.current) {
        URL.revokeObjectURL(mediaObjectUrlRef.current);
      }
    };
  }, []);

  // Standalone generated link viewer (/?site=<siteId>)
  useEffect(() => {
    if (!standaloneSiteId) return;
    let active = true;
    setStandaloneLoading(true);

    (async () => {
      try {
        const remote = await getPublishedSiteById(standaloneSiteId);
        if (active && remote) {
          setStandaloneSite(remote);
          setStandaloneLoading(false);
          return;
        }
      } catch {
        // Fallback to local cache if offline or unpublished locally
      }
      const local = loadSiteLocalFallback(standaloneSiteId);
      if (active) {
        setStandaloneSite(local);
        setStandaloneLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [standaloneSiteId]);

  // If opened via /?edit=<siteId>, hydrate site into Dashboard if not yet in list
  useEffect(() => {
    if (!editSiteId || standaloneSiteId) return;
    let active = true;
    (async () => {
      let found: PublishedSite | null = loadSiteLocalFallback(editSiteId);
      if (!found) {
        try {
          found = await getPublishedSiteById(editSiteId);
        } catch {
          // Ignore network error
        }
      }
      if (active && found) {
        setPublishedSites((prev) =>
          prev.some((s) => s.id === found!.id) ? prev : [found!, ...prev],
        );
        setActiveSiteId(found.id);
        setActiveTab('admin');
        setWorkspaceOpen(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [editSiteId, standaloneSiteId]);

  // Listen for Firebase Auth & sync per-user Firestore profile, memory, tasks, platform user & sites
  useEffect(() => {
    if (standaloneSiteId) return;
    let unsubMemory = () => {};
    let unsubSites = () => {};
    let unsubTasks = () => {};
    let unsubPlatformCfg = () => {};
    let unsubPlatformUser = () => {};
    let active = true;

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      unsubMemory();
      unsubSites();
      unsubTasks();
      unsubPlatformCfg();
      unsubPlatformUser();
      setUser(nextUser);
      setAuthChecked(true);
      setAuthError(null);

      if (isAuthorizedUser(nextUser)) {
        setProfileLoading(true);
        getUserProfileFromDb(nextUser.uid)
          .then((profile) => {
            if (!active) return;
            setUserProfile(profile);
            setProfileLoading(false);
            if (profile && nextUser.email) {
              void ensurePlatformUserRecord({
                userId: nextUser.uid,
                displayName:
                  profile.displayName || nextUser.displayName || 'Usuário',
                email: profile.email || nextUser.email,
                phone: profile.phone,
                goal: profile.goal,
              }).catch(() => {});
            }
          })
          .catch(() => {
            if (active) setProfileLoading(false);
          });

        unsubPlatformCfg = subscribePlatformConfig((cfg) => {
          setPlatformConfig(cfg);
        });
        unsubPlatformUser = subscribePlatformUser(nextUser.uid, (pu) => {
          setPlatformUser(pu);
        });

        unsubMemory = subscribeRobotMemory(
          nextUser.uid,
          (dbMessages) => {
            setMessages(dbMessages);
          },
          (dbArtifacts) => {
            setArtifacts(dbArtifacts);
          },
          (err) => {
            console.error('Erro ao sincronizar memória de Jhon:', err);
          },
        );
        unsubSites = subscribePublishedSites(
          nextUser.uid,
          (dbSites) => {
            setPublishedSites(dbSites);
          },
          (err) => {
            console.error('Erro ao sincronizar sites publicados:', err);
          },
        );
        unsubTasks = subscribeAssistantTasks(
          nextUser.uid,
          (dbTasks) => {
            setTasks(dbTasks);
          },
          (err) => {
            console.error('Erro ao sincronizar tarefas:', err);
          },
        );
      } else {
        setUserProfile(null);
        setPlatformUser(null);
        setProfileLoading(false);
        setMessages([]);
        setArtifacts([]);
        setPublishedSites([]);
        setTasks([]);
      }
    });

    return () => {
      active = false;
      unsubMemory();
      unsubSites();
      unsubTasks();
      unsubPlatformCfg();
      unsubPlatformUser();
      unsubAuth();
    };
  }, [standaloneSiteId]);

  const handleConnectGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (isAuthorizedUser(cred.user)) {
        for (const msg of messagesRef.current) {
          await saveConversationTurnToDb(cred.user.uid, msg).catch(() => {});
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Falha ao conectar conta Google.';
      setAuthError(msg);
      throw err;
    }
  }, []);

  const handleSaveRegistrationProfile = useCallback(
    async (data: { displayName: string; phone: string; goal: string }) => {
      const u = userRef.current;
      if (!isAuthorizedUser(u) || !u.email) {
        throw new Error('Conecte sua conta Google verificada primeiro.');
      }
      await saveUserProfileToDb(u.uid, {
        displayName: data.displayName,
        email: u.email,
        phone: data.phone,
        goal: data.goal,
      });
      await ensurePlatformUserRecord({
        userId: u.uid,
        displayName: data.displayName,
        email: u.email,
        phone: data.phone,
        goal: data.goal,
      }).catch(() => {});
      const updated = await getUserProfileFromDb(u.uid);
      setUserProfile(
        updated ?? {
          userId: u.uid,
          displayName: data.displayName,
          email: u.email,
          phone: data.phone,
          goal: data.goal,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        },
      );
    },
    [],
  );

  const handleSaveBankLock = useCallback(async (hash: string, salt: string) => {
    const u = userRef.current;
    if (!isAuthorizedUser(u) || !u.email) return;
    await saveUserProfileToDb(u.uid, {
      displayName: userProfile?.displayName || u.displayName || 'Usuário',
      email: u.email,
      bankLockHash: hash,
      bankLockSalt: salt,
    });
    setUserProfile((prev) =>
      prev
        ? { ...prev, bankLockHash: hash, bankLockSalt: salt }
        : {
            userId: u.uid,
            displayName: u.displayName || 'Usuário',
            email: u.email!,
            bankLockHash: hash,
            bankLockSalt: salt,
            createdAtMs: Date.now(),
            updatedAtMs: Date.now(),
          },
    );
  }, [userProfile?.displayName]);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
    setWorkspaceOpen(false);
    setUserProfile(null);
  }, []);

  const handleCreateTask = useCallback(
    async (input: {
      title: string;
      category: AssistantTaskCategory;
      targetTab: string;
      details?: string;
    }) => {
      const u = userRef.current;
      if (!isAuthorizedUser(u)) return;
      const now = Date.now();
      const task: AssistantTask = {
        id: generateSafeId('task'),
        userId: u.uid,
        title: input.title,
        category: input.category,
        status: 'pendente',
        targetTab: input.targetTab,
        details: input.details,
        createdAtMs: now,
        updatedAtMs: now,
      };
      await saveAssistantTaskToDb(u.uid, task, false);
    },
    [],
  );

  const handleUpdateTask = useCallback(async (task: AssistantTask) => {
    const u = userRef.current;
    if (!isAuthorizedUser(u)) return;
    await saveAssistantTaskToDb(u.uid, task, true);
  }, []);

  const handleDeleteTask = useCallback(async (taskId: string) => {
    const u = userRef.current;
    if (!isAuthorizedUser(u)) return;
    await deleteAssistantTaskFromDb(u.uid, taskId);
  }, []);

  const [turnPhase, setTurnPhase] = useState<
    'idle' | 'processing' | 'delivering' | 'speaking'
  >('idle');

  const handleSpeakFeedback = useCallback(async (text: string) => {
    if (!speakerEnabledRef.current || !text.trim()) return;
    setTurnPhase('speaking');
    setIsSpeaking(true);
    try {
      await playAudioRef.current(null, text);
    } finally {
      setIsSpeaking(false);
      setTurnPhase('idle');
    }
  }, []);

  const consumeSearchQuota = useCallback(async (): Promise<boolean> => {
    if (
      platformUserRef.current?.isBlocked &&
      !adminUnlockedRef.current &&
      !isOwnerAdminRef.current
    ) {
      return false;
    }
    if (isPackageUnlockedRef.current) {
      return true;
    }
    const registered = Boolean(
      isAuthorizedUser(userRef.current) && userProfileRef.current,
    );
    const maxFree = platformConfigRef.current.maxFreeSearches || 50;
    const guestMax = Math.max(1, Math.floor(maxFree * 0.8));
    const used = registered
      ? (platformUserRef.current?.searchCount ?? 0)
      : localSearchCountRef.current;

    if (!registered && used >= guestMax) {
      setAuthLimitNotice(
        `Limite de 80% sem login atingido (${used}/${guestMax} tarefas). Faça login com seu e-mail e conclua o cadastro para passar a ter 100% de uso na plataforma (até ${maxFree} tarefas)!`,
      );
      setAuthModalOpen(true);
      return false;
    }

    if (registered && used >= maxFree) {
      setPaywallReason('search_limit');
      setPaywallOpen(true);
      return false;
    }

    const nextCount = used + 1;
    if (registered && isAuthorizedUser(userRef.current)) {
      void incrementPlatformUserSearchCount(userRef.current.uid, nextCount).catch(
        (err) => console.error('Erro ao registrar contagem de pesquisa:', err),
      );
    } else {
      setLocalSearchCount(nextCount);
    }
    return true;
  }, []);

  const [activeQuestionMs, setActiveQuestionMs] = useState<number | null>(null);
  const [lastTurnTiming, setLastTurnTiming] = useState<{
    questionMs: number | null;
    responseMs: number;
  } | null>(null);
  const processStartedAtRef = useRef<number | null>(null);

  const showTurnTimingHud = useCallback(
    (questionMs: number | null, responseMs: number) => {
      setLastTurnTiming({ questionMs, responseMs });
    },
    [],
  );

  const isGenuineSpokenQuestion = useCallback(
    (transcript?: string | null, res?: ThinkApiResponse | null): boolean => {
      const clean = (transcript ?? '').trim();
      if (clean.length < 2) return false;
      if (
        /^(\[?sil[eê]ncio\]?|comando de voz|\.{2,}|…)$/i.test(clean) ||
        /\[?sil[eê]ncio\]?/i.test(clean)
      ) {
        return false;
      }
      if (res?.activeRouter === 'backup-kb-voice-ready') {
        return false;
      }
      if (res?.replyText && /\[?sil[eê]ncio\]?/i.test(res.replyText)) {
        return false;
      }
      return true;
    },
    [],
  );

  const applyThinkResponse = useCallback(
    async (
      data: ThinkApiResponse,
      activeUid: string | null,
      options?: {
        skipAudio?: boolean;
        skipVisualApply?: boolean;
        processingMs?: number;
        questionMs?: number | null;
        hasRealQuestion?: boolean;
      },
    ) => {
      if (data.apiStatus) {
        setApiRouterStatus(data.apiStatus);
      }

      const replyText =
        data.replyText?.trim() || 'Oi, eu sou o Jhon. Pode falar comigo.';

      if (!options?.skipVisualApply) {
        let savedArtifact: WorkspaceArtifact | null = null;
        let handledTab = false;

        if (data.mediaCommand) {
          mediaCmdSeqRef.current += 1;
          setIncomingMediaCommand({
            seq: mediaCmdSeqRef.current,
            payload: data.mediaCommand,
          });
          if (data.mediaCommand.action !== 'close') {
            setMediaPlayerOpen(true);
          }
          handledTab = true;
        }

        if (data.citySearchResult) {
          if (data.citySearchResult.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          } else {
            setCitySearch(data.citySearchResult);
            setActiveTab('preview');
            setPreviewSubMode(data.action === 'open_gps' ? 'gps' : 'photos');
            setWorkspaceOpen(true);
            handledTab = true;
          }
        }

        if (data.workspaceArtifact) {
          savedArtifact = {
            id: generateSafeId('art'),
            title: data.workspaceArtifact.title,
            mode: data.workspaceArtifact.mode,
            htmlContent: data.workspaceArtifact.htmlContent,
            codeOrTerminal: data.workspaceArtifact.codeOrTerminal,
            summary: data.workspaceArtifact.summary,
            links: data.workspaceArtifact.links ?? [],
            createdAtMs: Date.now(),
          };

          setCurrentArtifact(savedArtifact);
          setArtifacts((prev) => [savedArtifact!, ...prev]);

          if (savedArtifact.htmlContent && publishSiteRef.current) {
            setActiveSiteId(null);
            void publishSiteRef
              .current({
                title: savedArtifact.title,
                category: 'Criado por Jhon',
                htmlContent: savedArtifact.htmlContent,
                adminConfig: {
                  businessName: savedArtifact.title,
                  headline: savedArtifact.title,
                  subheadline:
                    savedArtifact.summary?.slice(0, 240) ||
                    'Projeto personalizado gerado por Jhon',
                  primaryColor: '#38bdf8',
                  contactInfo: platformConfigRef.current.adminWhatsapp || '',
                  footerText: `${savedArtifact.title} • Configurável na Dashboard Jhon`,
                  modules: ['Personalizado IA', 'Link Editável', 'Dashboard Ativa'],
                },
              })
              .then((autoSite) => setActiveSiteId(autoSite.id))
              .catch(() => {});
            setPreviewSubMode('site');
            setActiveTab('preview');
          } else {
            setActiveSiteId(null);
            setPreviewSubMode('site');
            setActiveTab(
              savedArtifact.mode === 'document' ? 'response' : savedArtifact.mode,
            );
          }
          setWorkspaceOpen(true);
          handledTab = true;

          if (activeUid) {
            void saveWorkspaceArtifactToDb(activeUid, savedArtifact).catch((e) =>
              console.error(e),
            );
          }
        } else if (data.action === 'open_gps') {
          setActiveTab('preview');
          setPreviewSubMode('gps');
          setWorkspaceOpen(true);
          handledTab = true;
        } else if (data.action === 'open_photos') {
          setActiveTab('preview');
          setPreviewSubMode('photos');
          setWorkspaceOpen(true);
          handledTab = true;
        } else if (data.action === 'open_memory') {
          setActiveTab('memory');
          setWorkspaceOpen(true);
          handledTab = true;
        } else if (data.action === 'open_templates') {
          setActiveTab('templates');
          setWorkspaceOpen(true);
          handledTab = true;
        } else if (data.action === 'open_studio') {
          setActiveTab('studio');
          setWorkspaceOpen(true);
          handledTab = true;
        } else if (data.action === 'close_workspace') {
          setWorkspaceOpen(false);
          handledTab = true;
        } else if (data.action === 'open_media') {
          setMediaPlayerOpen(true);
          handledTab = true;
        }

        const computedProcessMs =
          typeof options?.processingMs === 'number'
            ? options.processingMs
            : processStartedAtRef.current
              ? Math.max(50, Math.round(performance.now() - processStartedAtRef.current))
              : undefined;

        const robotMsg: ConversationMessage = {
          id: generateSafeId('r'),
          role: 'robot',
          text: replyText,
          hasArtifact: Boolean(savedArtifact),
          artifactId: savedArtifact?.id,
          durationMs: computedProcessMs,
          createdAtMs: Date.now(),
        };

        setMessages((prev) => [...prev, robotMsg]);
        if (activeUid) {
          void saveConversationTurnToDb(activeUid, robotMsg).catch((e) =>
            console.error(e),
          );
        }

        const hasGenuineQuestion =
          Boolean(options?.hasRealQuestion) &&
          data.activeRouter !== 'backup-kb-voice-ready' &&
          !/\[?sil[eê]ncio\]?/i.test(replyText);

        if (hasGenuineQuestion && typeof computedProcessMs === 'number') {
          showTurnTimingHud(options?.questionMs ?? null, computedProcessMs);
        }

        // Finaliza processamento (cérebro 3D some) e só ativa aba de resposta se houve pergunta real
        processStartedAtRef.current = null;
        setActiveQuestionMs(null);
        setIsThinking(false);
        if (!handledTab && hasGenuineQuestion) {
          setActiveTab('response');
          setWorkspaceOpen(true);
        }

        // Mantém microfone pausado enquanto finaliza entrega antes de falar
        if (options?.skipAudio || speakerEnabledRef.current) {
          setTurnPhase('delivering');
        }
      }

      if (options?.skipAudio) {
        return;
      }

      if (speakerEnabledRef.current) {
        setTurnPhase('speaking');
        setIsSpeaking(true);
        try {
          await playAudioRef.current(data.audioBase64 ?? null, replyText);
        } finally {
          setIsSpeaking(false);
          setTurnPhase('idle');
        }
      } else {
        setTurnPhase('idle');
      }
    },
    [showTurnTimingHud],
  );

  const fetchThinkStream = useCallback(
    async (
      bodyPayload: Record<string, unknown>,
      callbacks: {
        signal?: AbortSignal;
        onTranscript?: (text: string) => void;
        onDelta?: (delta: string) => void;
        onPreview?: (result: ThinkApiResponse) => Promise<void> | void;
      },
    ): Promise<{
      previewResult: ThinkApiResponse | null;
      doneResult: ThinkApiResponse;
    }> => {
      const res = await fetch('/api/robot/think', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: callbacks.signal,
        body: JSON.stringify({ ...bodyPayload, stream: true }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errBody.error || 'Erro ao processar resposta de Jhon.');
      }

      if (!contentType.includes('ndjson') || !res.body) {
        const jsonData = (await res.json()) as ThinkApiResponse;
        if (jsonData.transcript) callbacks.onTranscript?.(jsonData.transcript);
        await callbacks.onPreview?.(jsonData);
        return { previewResult: jsonData, doneResult: jsonData };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let previewResult: ThinkApiResponse | null = null;
      let doneResult: ThinkApiResponse | null = null;

      const processLine = async (line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const ev = JSON.parse(trimmed) as
          | { type: 'transcript'; text: string }
          | { type: 'delta'; text: string }
          | { type: 'preview'; result: ThinkApiResponse }
          | { type: 'done'; result: ThinkApiResponse }
          | { type: 'error'; error: string };

        if (ev.type === 'error') {
          throw new Error(ev.error || 'Erro no streaming de Jhon.');
        } else if (ev.type === 'transcript') {
          callbacks.onTranscript?.(ev.text);
        } else if (ev.type === 'delta') {
          callbacks.onDelta?.(ev.text);
        } else if (ev.type === 'preview') {
          previewResult = ev.result;
          await callbacks.onPreview?.(ev.result);
        } else if (ev.type === 'done') {
          doneResult = ev.result;
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: !done });
          let nl = buffer.indexOf('\n');
          while (nl >= 0) {
            const line = buffer.slice(0, nl);
            buffer = buffer.slice(nl + 1);
            await processLine(line);
            nl = buffer.indexOf('\n');
          }
        }
        if (done) break;
      }

      if (buffer.trim()) {
        await processLine(buffer);
      }

      if (!doneResult && !previewResult) {
        throw new Error('Resposta vazia do servidor.');
      }

      return {
        previewResult,
        doneResult: doneResult ?? previewResult!,
      };
    },
    [],
  );

  const processUserPrompt = useCallback(
    async (userText: string) => {
      const cleanText = userText.trim();
      if (!cleanText) return;

      const allowed = await consumeSearchQuota();
      if (!allowed) return;

      processStartedAtRef.current = performance.now();
      setActiveQuestionMs(null);
      setTurnPhase('processing');
      setIsThinking(true);

      const userMsgId = generateSafeId('u');
      const userMsg: ConversationMessage = {
        id: userMsgId,
        role: 'user',
        text: cleanText,
        hasArtifact: false,
        createdAtMs: Date.now(),
      };

      setMessages((prev) => [...prev, userMsg]);
      const activeUid = isAuthorizedUser(userRef.current)
        ? userRef.current.uid
        : null;

      if (activeUid) {
        void saveConversationTurnToDb(activeUid, userMsg).catch((e) =>
          console.error(e),
        );
      }

      try {
        const historyPayload = messagesRef.current.slice(-4).map((m) => ({
          role: m.role,
          text: m.text.slice(0, 400),
        }));

        let appliedPreview = false;
        let previewElapsedMs: number | undefined;
        const { doneResult } = await fetchThinkStream(
          {
            message: cleanText,
            history: historyPayload,
            speak: speakerEnabledRef.current,
            userLocation: userLocationRef.current ?? undefined,
            robotConfig: {
              robotName: platformConfigRef.current.robotName,
              robotPersonalityPrompt:
                platformConfigRef.current.robotPersonalityPrompt,
            },
          },
          {
            onPreview: async (preview) => {
              appliedPreview = true;
              previewElapsedMs = processStartedAtRef.current
                ? Math.max(50, Math.round(performance.now() - processStartedAtRef.current))
                : undefined;
              await applyThinkResponse(preview, activeUid, {
                skipAudio: true,
                processingMs: previewElapsedMs,
                questionMs: null,
                hasRealQuestion: true,
              });
            },
          },
        );

        await applyThinkResponse(doneResult, activeUid, {
          skipVisualApply: appliedPreview,
          processingMs: previewElapsedMs,
          questionMs: null,
          hasRealQuestion: true,
        });
      } catch (err) {
        processStartedAtRef.current = null;
        setActiveQuestionMs(null);
        setIsThinking(false);
        const errText =
          err instanceof Error
            ? err.message
            : 'Ocorreu um erro ao processar sua solicitação.';
        const errMsg: ConversationMessage = {
          id: generateSafeId('r'),
          role: 'robot',
          text: errText,
          hasArtifact: false,
          createdAtMs: Date.now(),
        };
        setMessages((prev) => [...prev, errMsg]);
        if (speakerEnabledRef.current) {
          setTurnPhase('speaking');
          setIsSpeaking(true);
          try {
            await playAudioRef.current(null, errText);
          } finally {
            setIsSpeaking(false);
            setTurnPhase('idle');
          }
        } else {
          setTurnPhase('idle');
        }
      }
    },
    [applyThinkResponse, consumeSearchQuota, fetchThinkStream],
  );

  const handleSpeechCaptured = useCallback(
    async (audioBase64: string, mimeType: string, meta: SpeechCaptureMeta) => {
      if (
        platformUserRef.current?.isBlocked &&
        !adminUnlockedRef.current &&
        !isOwnerAdminRef.current
      ) {
        return;
      }
      if (!isPackageUnlockedRef.current) {
        const registered = Boolean(
          isAuthorizedUser(userRef.current) && userProfileRef.current,
        );
        const maxFree = platformConfigRef.current.maxFreeSearches || 50;
        const guestMax = Math.max(1, Math.floor(maxFree * 0.8));
        const used = registered
          ? (platformUserRef.current?.searchCount ?? 0)
          : localSearchCountRef.current;

        if (!registered && used >= guestMax) {
          setAuthLimitNotice(
            `Limite de 80% sem login atingido (${used}/${guestMax} tarefas). Faça login com seu e-mail e cadastre-se para liberar 100% de uso na plataforma!`,
          );
          setAuthModalOpen(true);
          return;
        }
        if (registered && used >= maxFree) {
          setPaywallReason('search_limit');
          setPaywallOpen(true);
          return;
        }
      }

      const activeUid = isAuthorizedUser(userRef.current)
        ? userRef.current.uid
        : null;

      let lastCapturedTranscript = '';

      try {
        processStartedAtRef.current = performance.now();
        setActiveQuestionMs(meta.speechDurationMs);
        setTurnPhase('processing');
        setIsThinking(true);

        const historyPayload = messagesRef.current.slice(-4).map((m) => ({
          role: m.role,
          text: m.text.slice(0, 400),
        }));

        let userTurnSaved = false;
        let appliedPreview = false;
        let previewElapsedMs: number | undefined;
        const commitUserTranscript = (rawTranscript: string) => {
          const clean = rawTranscript.trim();
          if (!isGenuineSpokenQuestion(clean, null) || userTurnSaved) return;
          userTurnSaved = true;
          void consumeSearchQuota();
          const userMsg: ConversationMessage = {
            id: generateSafeId('u'),
            role: 'user',
            text: clean,
            hasArtifact: false,
            durationMs: meta.speechDurationMs,
            createdAtMs: Date.now(),
          };
          setMessages((prev) => [...prev, userMsg]);
          if (activeUid) {
            void saveConversationTurnToDb(activeUid, userMsg).catch((e) =>
              console.error(e),
            );
          }
        };

        const { doneResult } = await fetchThinkStream(
          {
            audioBase64,
            mimeType,
            partialTranscript: meta.transcriptHint,
            history: historyPayload,
            speak: speakerEnabledRef.current,
            userLocation: userLocationRef.current ?? undefined,
            robotConfig: {
              robotName: platformConfigRef.current.robotName,
              robotPersonalityPrompt:
                platformConfigRef.current.robotPersonalityPrompt,
            },
          },
          {
            onTranscript: (t) => {
              if (isGenuineSpokenQuestion(t, null)) {
                lastCapturedTranscript = t.trim();
                commitUserTranscript(lastCapturedTranscript);
              }
            },
            onPreview: async (preview) => {
              const t = (preview.transcript ?? lastCapturedTranscript).trim();
              if (!isGenuineSpokenQuestion(t, preview)) {
                return;
              }
              commitUserTranscript(t);
              if ((preview.replyText ?? '').trim()) {
                appliedPreview = true;
                previewElapsedMs = processStartedAtRef.current
                  ? Math.max(
                      60,
                      Math.round(performance.now() - processStartedAtRef.current),
                    )
                  : undefined;
                await applyThinkResponse(preview, activeUid, {
                  skipAudio: true,
                  processingMs: previewElapsedMs,
                  questionMs: meta.speechDurationMs,
                  hasRealQuestion: true,
                });
              }
            },
          },
        );

        if (doneResult.apiStatus) {
          setApiRouterStatus(doneResult.apiStatus);
        }

        const rawReply = (doneResult.replyText ?? '').trim();
        const isSilenceReply = !rawReply || /\[?sil[eê]ncio\]?/i.test(rawReply);
        const finalTranscript = (
          doneResult.transcript ?? lastCapturedTranscript
        ).trim();
        const hasGenuineTranscript = isGenuineSpokenQuestion(
          finalTranscript,
          doneResult,
        );

        if (isSilenceReply) {
          processStartedAtRef.current = null;
          setActiveQuestionMs(null);
          setTurnPhase('idle');
          setIsThinking(false);
          return;
        }

        // If Gemini/API was unavailable and no SpeechRecognition hint existed, throttle spoken alert (never repeat every few seconds)
        if (doneResult.activeRouter === 'backup-kb-voice-ready') {
          processStartedAtRef.current = null;
          setActiveQuestionMs(null);
          setIsThinking(false);
          const isOverloadNotice = /alta demanda|limite tempor[áa]rio|inst[áa]vel/i.test(
            rawReply,
          );
          setSideMicNotice(
            isOverloadNotice
              ? 'IA em alta demanda agora — fale de novo ou digite sua pergunta'
              : 'Fale mais perto do mic ou digite sua pergunta',
          );
          const nowMs = Date.now();
          const shouldSpeakNotice =
            meta.speechDurationMs >= 850 &&
            speakerEnabledRef.current &&
            nowMs - lastVoiceReadySpokenAtRef.current >= 45_000;
          if (shouldSpeakNotice) {
            lastVoiceReadySpokenAtRef.current = nowMs;
            setTurnPhase('speaking');
            setIsSpeaking(true);
            try {
              await playAudioRef.current(null, rawReply);
            } finally {
              setIsSpeaking(false);
              setTurnPhase('idle');
            }
          } else {
            setTurnPhase('idle');
          }
          return;
        }

        if (hasGenuineTranscript) {
          commitUserTranscript(finalTranscript);
        }

        await applyThinkResponse(doneResult, activeUid, {
          skipVisualApply: appliedPreview,
          processingMs: previewElapsedMs,
          questionMs: meta.speechDurationMs,
          hasRealQuestion: true,
        });
      } catch (err) {
        processStartedAtRef.current = null;
        setActiveQuestionMs(null);
        setIsThinking(false);
        const errText =
          err instanceof Error
            ? err.message
            : 'Ocorreu um erro ao processar sua pergunta.';
        console.error('Erro no processamento de voz:', err);
        setSideMicNotice(errText.slice(0, 90));

        if (!isGenuineSpokenQuestion(lastCapturedTranscript, null)) {
          setTurnPhase('idle');
          return;
        }

        const errMsg: ConversationMessage = {
          id: generateSafeId('r'),
          role: 'robot',
          text: errText,
          hasArtifact: false,
          createdAtMs: Date.now(),
        };
        setMessages((prev) => [...prev, errMsg]);
        setActiveTab('response');
        setWorkspaceOpen(true);

        if (speakerEnabledRef.current) {
          setTurnPhase('speaking');
          setIsSpeaking(true);
          try {
            await playAudioRef.current(null, errText.slice(0, 180));
          } finally {
            setIsSpeaking(false);
            setTurnPhase('idle');
          }
        } else {
          setTurnPhase('idle');
        }
      }
    },
    [
      applyThinkResponse,
      consumeSearchQuota,
      fetchThinkStream,
      isGenuineSpokenQuestion,
    ],
  );

  const hasReachedSearchLimit = Boolean(
    isRegisteredUser &&
      !isPackageUnlocked &&
      !isThinking &&
      !isSpeaking &&
      turnPhase === 'idle' &&
      searchesUsed >= maxFreeSearches,
  );

  // Derive Jhon visual activity state & strict turn-taking gate
  const lastVoiceReadySpokenAtRef = useRef<number>(0);
  const [micActiveFlag, setMicActiveFlag] = useState(true);
  const [introVideoActive, setIntroVideoActive] = useState(false);
  const [introVideoForceMinSeq, setIntroVideoForceMinSeq] = useState(0);
  const needsProfileCompletion = Boolean(
    authChecked &&
      !standaloneSiteId &&
      isAuthorizedUser(user) &&
      !profileLoading &&
      !userProfile,
  );
  const showAuthModal = Boolean(
    !standaloneSiteId && (authModalOpen || needsProfileCompletion),
  );
  const modalBlockingMainMic =
    adminModalOpen ||
    showAuthModal ||
    hasReachedSearchLimit ||
    paywallOpen ||
    Boolean(
      isAuthorizedUser(user) &&
        platformUser?.isBlocked &&
        !adminUnlocked &&
        !isOwnerAdmin,
    );
  const isTurnBusy =
    turnPhase !== 'idle' ||
    isThinking ||
    isSpeaking ||
    modalBlockingMainMic ||
    introVideoActive;
  const activityState: RobotActivityState = isSpeaking
    ? 'speaking'
    : isThinking
      ? 'thinking'
      : micActiveFlag
        ? 'listening'
        : 'idle';

  const {
    micEnabled,
    highSensitivity,
    speakerEnabled,
    micReady,
    micStandby,
    micPaused,
    autoStandbyEnabled,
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
  } = useRobotVoice({
    activityState,
    isTurnBusy,
    apiInCooldown: Boolean(
      apiRouterStatus &&
        (apiRouterStatus.mode === 'backup-kb' ||
          (!apiRouterStatus.shouldTryGemini &&
            (apiRouterStatus.healthyApiNodesCount ?? 0) === 0)),
    ),
    onSpeechCaptured: handleSpeechCaptured,
  });

  const [sideMicNotice, setSideMicNotice] = useState<string | null>(null);
  const sideMicNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (sideMicNoticeTimerRef.current) {
        window.clearTimeout(sideMicNoticeTimerRef.current);
      }
    };
  }, []);

  const showSideNotice = useCallback((msg: string) => {
    setSideMicNotice(msg);
    if (sideMicNoticeTimerRef.current) {
      window.clearTimeout(sideMicNoticeTimerRef.current);
    }
    sideMicNoticeTimerRef.current = window.setTimeout(() => {
      setSideMicNotice(null);
    }, 2600);
  }, []);

  const handleSideMicClick = useCallback(() => {
    if (introVideoActive) {
      setIntroVideoForceMinSeq((s) => s + 1);
      wakeMic();
      showSideNotice('Vídeo minimizado • Microfone liberado para pergunta');
      return;
    }
    if (isSpeaking) {
      stopOutputAudio();
      setIsSpeaking(false);
      setTurnPhase('idle');
      wakeMic();
      showSideNotice('Fala encerrada • Microfone reativado para nova pergunta');
      return;
    }
    if (!micEnabled || micStandby) {
      wakeMic();
      showSideNotice('Microfone reativado na aba • Só fala (3.2x)');
      return;
    }
    const nextBoost = !highSensitivity;
    toggleHighSensitivity();
    showSideNotice(
      nextBoost
        ? 'Só fala ativado • Sensibilidade aumentada (3.2x)'
        : 'Sensibilidade padrão do microfone',
    );
  }, [
    highSensitivity,
    introVideoActive,
    isSpeaking,
    micEnabled,
    micStandby,
    showSideNotice,
    stopOutputAudio,
    toggleHighSensitivity,
    wakeMic,
  ]);

  const handlePrimaryMicClick = useCallback(() => {
    if (introVideoActive) {
      setIntroVideoForceMinSeq((s) => s + 1);
      wakeMic();
      showSideNotice('Vídeo minimizado • Microfone liberado para pergunta');
      return;
    }
    if (isSpeaking) {
      stopOutputAudio();
      setIsSpeaking(false);
      setTurnPhase('idle');
      wakeMic();
      showSideNotice('Fala interrompida • Microfone pronto para nova pergunta');
      return;
    }
    toggleMic();
  }, [introVideoActive, isSpeaking, showSideNotice, stopOutputAudio, toggleMic, wakeMic]);

  useEffect(() => {
    setMicActiveFlag(micEnabled && micReady && !micStandby && !micPaused);
  }, [micEnabled, micPaused, micReady, micStandby]);

  useEffect(() => {
    speakerEnabledRef.current = speakerEnabled;
  }, [speakerEnabled]);

  useEffect(() => {
    playAudioRef.current = playRobotAudio;
  }, [playRobotAudio]);

  const handleSelectArtifact = useCallback((artifact: WorkspaceArtifact) => {
    setActiveSiteId(null);
    setCurrentArtifact(artifact);
    setPreviewSubMode('site');
    setActiveTab(artifact.mode);
  }, []);

  const handleDeleteArtifact = useCallback(
    async (artifactId: string) => {
      setArtifacts((prev) => prev.filter((a) => a.id !== artifactId));
      if (currentArtifact?.id === artifactId) {
        setCurrentArtifact(null);
      }
      if (isAuthorizedUser(user)) {
        await deleteWorkspaceArtifactFromDb(user.uid, artifactId).catch((e) =>
          console.error(e),
        );
      }
    },
    [currentArtifact?.id, user],
  );

  const handlePublishSite = useCallback(
    async (params: {
      id?: string;
      title: string;
      category: string;
      htmlContent: string;
      adminConfig: AdminConfig;
    }): Promise<PublishedSite> => {
      const existing = params.id
        ? publishedSites.find((s) => s.id === params.id)
        : undefined;
      const now = Date.now();
      const siteId = existing?.id || params.id || generateSafeId('site');
      const ownerId = isAuthorizedUser(userRef.current)
        ? userRef.current.uid
        : 'local_owner';

      const site: PublishedSite = {
        id: siteId,
        ownerId: existing?.ownerId || ownerId,
        title: params.title,
        category: params.category,
        htmlContent: params.htmlContent,
        adminConfig: params.adminConfig,
        isPublished: true,
        createdAtMs: existing?.createdAtMs || now,
        updatedAtMs: now,
      };

      saveSiteLocalFallback(site);
      setPublishedSites((prev) => {
        const rest = prev.filter((s) => s.id !== site.id);
        return [site, ...rest];
      });
      setActiveSiteId(site.id);

      if (isAuthorizedUser(userRef.current)) {
        await savePublishedSiteToDb(
          userRef.current.uid,
          site,
          Boolean(existing),
        ).catch((e) => console.error('Erro ao salvar site no banco:', e));
      }

      return site;
    },
    [publishedSites],
  );

  useEffect(() => {
    publishSiteRef.current = handlePublishSite;
  }, [handlePublishSite]);

  const handleSelectPublishedSite = useCallback(
    (site: PublishedSite, targetTab: WorkspaceTabMode = 'preview') => {
      setActiveSiteId(site.id);
      setPreviewSubMode('site');
      setActiveTab(targetTab);
      setWorkspaceOpen(true);
    },
    [],
  );

  const handleDeletePublishedSite = useCallback(
    async (siteId: string) => {
      setPublishedSites((prev) => prev.filter((s) => s.id !== siteId));
      if (activeSiteId === siteId) {
        setActiveSiteId(null);
      }
      if (isAuthorizedUser(userRef.current)) {
        await deletePublishedSiteFromDb(siteId).catch((e) => console.error(e));
      }
    },
    [activeSiteId],
  );

  const handleMediaFileSelected = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) return;

      if (mediaObjectUrlRef.current) {
        URL.revokeObjectURL(mediaObjectUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      mediaObjectUrlRef.current = url;

      setUploadedMedia({
        id: generateSafeId('media'),
        type: isVideo ? 'video' : 'image',
        name: file.name,
        url,
        mimeType: file.type,
      });
      setActiveTab('studio');
      setWorkspaceOpen(true);
    },
    [],
  );

  const handleRestoreBackup = useCallback(
    (payload: {
      messages?: ConversationMessage[];
      artifacts?: WorkspaceArtifact[];
      sites?: PublishedSite[];
    }) => {
      if (Array.isArray(payload.messages)) {
        setMessages(payload.messages);
      }
      if (Array.isArray(payload.artifacts)) {
        setArtifacts(payload.artifacts);
      }
      if (Array.isArray(payload.sites)) {
        setPublishedSites(payload.sites);
        for (const s of payload.sites) {
          saveSiteLocalFallback(s);
        }
      }
    },
    [],
  );

  // Standalone generated link page (/?site=<siteId>)
  if (standaloneSiteId) {
    if (standaloneLoading) {
      return (
        <main className="w-screen h-screen bg-[#03050c] flex items-center justify-center text-slate-300 text-sm">
          Carregando sistema gerado por Jhon...
        </main>
      );
    }

    if (!standaloneSite) {
      return (
        <main className="w-screen h-screen bg-[#03050c] flex flex-col items-center justify-center gap-4 text-center px-6">
          <p className="text-slate-200 text-sm">
            Este link não foi encontrado ou ainda não foi sincronizado.
          </p>
          <a
            href="/"
            className="px-4 py-2 rounded-xl bg-sky-500/25 border border-sky-400/40 text-xs font-medium text-white"
          >
            Voltar ao Jhon
          </a>
        </main>
      );
    }

    return (
      <main className="relative w-screen h-screen overflow-hidden bg-[#050811]">
        <iframe
          title={standaloneSite.title}
          srcDoc={standaloneSite.htmlContent}
          sandbox="allow-scripts"
          className="w-full h-full border-0"
        />
        <a
          href={`/?edit=${encodeURIComponent(standaloneSite.id)}`}
          title="Configurar este Link na Dashboard do Jhon"
          aria-label="Configurar este Link na Dashboard do Jhon"
          className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#070d1c]/90 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-medium text-sky-100 shadow-lg backdrop-blur"
        >
          <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Configurar Link (Dashboard)</span>
        </a>
      </main>
    );
  }

  const isUserBlocked = Boolean(
    isAuthorizedUser(user) &&
      platformUser?.isBlocked &&
      !adminUnlocked &&
      !isOwnerAdmin,
  );
  const guestUsagePercent = Math.min(
    80,
    Math.round((searchesUsed / maxFreeSearches) * 100),
  );

  const effectiveSettings: HologramSettings = {
    palette: platformConfig.palette,
    expression: platformConfig.expression,
    universeSpeed: platformConfig.universeSpeed,
    holoDensity: platformConfig.holoDensity,
    autoOrbit: platformConfig.autoOrbit,
  };

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-[#03050c]">
      <main className="relative flex flex-1 min-h-0 overflow-hidden bg-[#03050c]">
        {/* Center / Left Holographic Robot Stage (Jhon) */}
        <div className="relative flex-1 h-full min-w-0">
          <HologramCanvas
            settings={effectiveSettings}
            cameraPreset="frontal"
            presetVersion={0}
            activityState={activityState}
            audioLevelRef={audioLevelRef}
            paused={Boolean(
              (mediaPlayerOpen && !mediaPlayerMinimized) || workspaceOpen,
            )}
          />

          {/* Floating Interactive 20s Smart Tips (App Options + World & Internet) */}
          <FloatingSmartTips
            robotName={platformConfig.robotName}
            hidden={Boolean(modalBlockingMainMic || workspaceOpen || mediaPlayerOpen)}
            onTriggerPrompt={(prompt) => {
              void processUserPrompt(prompt);
            }}
            onOpenTab={(tab, subMode) => {
              setActiveTab(tab);
              if (subMode) {
                setPreviewSubMode(subMode);
              }
              setWorkspaceOpen(true);
            }}
          />

          {/* Bottom-Right Floating Stack: Mini Intro Video right above GPS 3D Tourism (behind bottom icons) */}
          <div className="fixed bottom-0.5 right-1.5 sm:bottom-1 sm:right-3 z-10 flex flex-col items-end gap-1.5 pointer-events-none">
            <FloatingIntroVideoWidget
              src="/assets/aistudio/intro-jhon-v2.mp4"
              poster="/assets/aistudio/intro-jhon-poster.jpg"
              hidden={Boolean(modalBlockingMainMic || workspaceOpen || mediaPlayerOpen)}
              isRobotSpeaking={Boolean(isSpeaking || isThinking)}
              forceMinimizeSeq={introVideoForceMinSeq}
              onActiveChange={setIntroVideoActive}
              stacked
            />

            <FloatingGpsWidget
              stacked
              hidden={Boolean(modalBlockingMainMic || workspaceOpen || mediaPlayerOpen)}
              userLocation={userLocation}
              citySearch={citySearch}
              onUpdateUserLocation={setUserLocation}
              onUpdateCitySearch={setCitySearch}
              onBeforePlaceSearch={consumeSearchQuota}
              onOpenGpsTab={() => {
                setActiveTab('preview');
                setPreviewSubMode('gps');
                setWorkspaceOpen(true);
              }}
              onAskJhonAboutSpot={(spot) => {
                void processUserPrompt(
                  `Me dê um resumo turístico e dicas de visitação sobre ${spot.name} (${spot.address}).`,
                );
              }}
            />
          </div>

          {/* Floating Music, Live Radio & Live Open TV Player */}
          <MediaRadioTvPlayer
            open={mediaPlayerOpen}
            onOpenChange={setMediaPlayerOpen}
            onMinimizedChange={setMediaPlayerMinimized}
            incomingCommand={incomingMediaCommand}
            isRobotBusySpeaking={Boolean(
              isSpeaking || isHearingSpeech || isThinking || turnPhase === 'speaking',
            )}
            onBeforeSearch={consumeSearchQuota}
          />

          {/* Unified Top Axis Grid: Row 1 (Install, Radio, Email, Admin) + Row 2 (Transparent TV Screen & Voice Status/Mic) */}
          <div className="fixed top-3 inset-x-3 sm:inset-x-4 z-20 flex flex-col gap-2.5 pointer-events-none">
            {/* Row 1 Axis: Top Horizontal Navigation & Admin Bar (no overlapping) */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pointer-events-auto min-w-0">
                <PWAInstallButton
                  pwaInstall={pwaInstall}
                  isRegistered={isRegisteredUser}
                  variant="inline-pill"
                  onRequestRegister={() => {
                    setAuthLimitNotice(null);
                    setAuthModalOpen(true);
                  }}
                />

                {!mediaPlayerOpen && !workspaceOpen && !modalBlockingMainMic && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenMediaMode('radio')}
                      aria-label="Abrir Rádio e Música"
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded-xl bg-[#070d1c]/90 hover:bg-emerald-500/25 border border-emerald-400/45 text-xs font-semibold text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.22)] backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
                    >
                      <Radio className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Rádio</span>
                    </button>

                    {!isRegisteredUser ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthLimitNotice(null);
                          setAuthModalOpen(true);
                        }}
                        aria-label="Fazer login com e-mail para liberar 100% da plataforma"
                        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded-xl bg-sky-500/20 hover:bg-sky-500/32 border border-sky-400/55 text-xs font-semibold text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.28)] backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
                      >
                        <LogIn className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                        <span>Entrar E-mail</span>
                        <span className="px-1.5 py-0.5 rounded bg-sky-400/25 text-[10px] font-bold text-sky-100">
                          100%
                        </span>
                      </button>
                    ) : (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setAccountMenuOpen((o) => !o)}
                          aria-expanded={accountMenuOpen}
                          aria-label="Menu da conta conectada"
                          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/45 text-xs font-semibold text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.22)] backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                          <span className="max-w-[95px] truncate">
                            {(userProfile?.displayName || user?.displayName || 'Conta').split(' ')[0]}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-400/25 text-[10px] font-bold text-emerald-100">
                            100%
                          </span>
                          <ChevronDown className="w-3 h-3 opacity-80" aria-hidden="true" />
                        </button>

                        {accountMenuOpen && (
                          <div className="absolute left-0 mt-1.5 w-60 rounded-xl border border-sky-400/35 bg-[#070d1c]/96 p-3 shadow-2xl backdrop-blur-md space-y-2.5 z-30">
                            <div className="text-[11px] space-y-0.5 border-b border-white/10 pb-2">
                              <p className="font-semibold text-white truncate">
                                {userProfile?.displayName || user?.displayName}
                              </p>
                              <p className="font-mono text-[10px] text-slate-400 truncate">
                                {user?.email}
                              </p>
                              <p className="text-[10px] text-emerald-300 font-medium pt-0.5">
                                {isPackageUnlocked
                                  ? 'Acesso 100% Ilimitado Liberado'
                                  : `Uso 100% ativo: ${searchesUsed}/${maxFreeSearches} tarefas`}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAccountMenuOpen(false);
                                setWorkspaceOpen(true);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-sky-500/18 hover:bg-sky-500/28 border border-sky-400/35 text-xs text-sky-100 font-medium text-left transition-colors"
                            >
                              Abrir Painel e Sites
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAccountMenuOpen(false);
                                void handleSignOut();
                              }}
                              className="w-full inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-xs text-rose-200 font-medium transition-colors"
                            >
                              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Sair da conta</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Right Axis Row 1: Administrator Button (Raimundo Netto) */}
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                aria-label={`Administrador ${platformConfig.adminOwnerName}`}
                className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 min-h-[34px] rounded-xl bg-[#070d1c]/88 hover:bg-sky-500/20 border border-sky-400/40 text-xs font-medium text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.22)] backdrop-blur-md transition-colors whitespace-nowrap"
              >
                <Shield className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span className="max-w-[96px] sm:max-w-none truncate">
                  {platformConfig.adminOwnerName}
                </span>
              </button>
            </div>

            {/* Row 2 Axis: Left = Transparent Screen-Only Live TV + New-User Notice | Right = Voice Status + Side Mic */}
            <div className="flex items-start justify-between gap-2 sm:gap-4">
              <div className="flex flex-col items-start gap-2 min-w-0 pointer-events-none">
                {!mediaPlayerOpen && !workspaceOpen && !modalBlockingMainMic && (
                  <>
                    <div className="pointer-events-auto">
                      <FloatingTvShowcaseWidget
                        hidden={Boolean(mediaPlayerOpen || workspaceOpen || modalBlockingMainMic)}
                        onSelectChannel={(mode, query) => {
                          handleOpenMediaMode(mode, query);
                        }}
                      />
                    </div>

                    {authChecked &&
                      !isRegisteredUser &&
                      !hasRegisteredOnDevice &&
                      !guestNoticeDismissed && (
                        <div
                          role="region"
                          aria-label="Aviso para novos usuários"
                          className="pointer-events-auto w-[184px] sm:w-[272px] rounded-xl border border-amber-400/40 bg-[#070d1c]/75 px-2.5 py-2 shadow-[0_10px_28px_rgba(2,6,23,0.62)] backdrop-blur-md space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-200">
                              <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                              <span>Novo usuário • 80% ({guestUsagePercent}%)</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setGuestNoticeDismissed(true)}
                              aria-label="Fechar aviso"
                              className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-white/10"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                          <p className="text-[10px] leading-snug text-slate-200">
                            Sem login seu uso fica limitado a <strong>80%</strong> ({searchesUsed}/{guestMaxSearches}). Faça login com e-mail e cadastre-se para liberar <strong>100%</strong>!
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setAuthLimitNotice(null);
                              setAuthModalOpen(true);
                            }}
                            className="w-full py-1 px-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-[10px] transition-colors"
                          >
                            Cadastrar E-mail (Liberar 100%)
                          </button>
                        </div>
                      )}
                  </>
                )}
              </div>

              {/* Right Axis Row 2: Voice & Conflict-Free Auto-Standby Controls */}
              <div className="flex flex-col items-end gap-2 shrink-0 pointer-events-auto">
                <div
                  role="status"
                  aria-live="polite"
                  className={`px-2.5 sm:px-3 py-2 rounded-xl border text-right backdrop-blur-md shadow-lg transition-all max-w-[162px] sm:max-w-[250px] ${
                    !micEnabled
                      ? 'bg-[#070d1c]/90 border-white/15 text-slate-300'
                      : micPaused || isTurnBusy
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-100 shadow-[0_0_18px_rgba(251,191,36,0.22)]'
                        : micStandby
                          ? 'bg-amber-500/15 border-amber-400/50 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.2)]'
                          : highSensitivity
                            ? isHearingSpeech
                              ? 'bg-emerald-500/25 border-emerald-300/70 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.45)]'
                              : 'bg-[#070d1c]/90 border-emerald-400/45 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.22)]'
                            : 'bg-[#070d1c]/90 border-sky-400/40 text-sky-100'
                  }`}
                >
                  <div className="flex items-center justify-end gap-1.5 text-[11px] font-semibold">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        !micEnabled
                          ? 'bg-slate-400'
                          : micPaused || isTurnBusy
                            ? 'bg-amber-400'
                            : micStandby
                              ? 'bg-amber-400'
                              : isHearingSpeech
                                ? 'bg-emerald-300'
                                : micReady
                                  ? 'bg-emerald-400'
                                  : 'bg-amber-400'
                      }`}
                    />
                    <span>
                      {!micEnabled
                        ? 'Microfone desativado'
                        : adminModalOpen
                          ? 'Mic principal em pausa'
                          : turnPhase === 'speaking' || isSpeaking
                            ? 'Mic desligado (Jhon falando)'
                            : introVideoActive
                              ? 'Mic pausado (Vídeo ativo)'
                              : micPaused || isTurnBusy
                                ? 'Mic pausado (Processando)'
                                : micStandby
                                  ? 'Em repouso (sem conflito)'
                                  : isHearingSpeech
                                    ? 'Ouvindo pergunta...'
                                    : highSensitivity
                                      ? 'Só fala ativado'
                                      : 'Modo padrão'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-300 mt-0.5 leading-snug">
                    {!micEnabled
                      ? 'Liberado p/ outros apps • Toque em Ativar'
                      : adminModalOpen
                        ? 'Painel Administrador usando microfone de config'
                        : turnPhase === 'speaking' || isSpeaking
                          ? 'Reativa após Jhon concluir a fala'
                          : introVideoActive
                            ? 'Libera ao concluir ou minimizar vídeo'
                            : micPaused || isTurnBusy
                              ? 'Processando resposta e tarefa...'
                              : isHearingSpeech
                                ? 'Fale sua pergunta até terminar'
                                : sideMicNotice
                                  ? sideMicNotice
                                  : micStandby
                                    ? 'Mic liberado p/ outros apps • Toque p/ ativar'
                                    : micReady
                                      ? 'Microfone pronto para nova pergunta'
                                      : 'Toque para permitir áudio'}
                  </p>
                  <div className="mt-1.5 flex items-center justify-end gap-1.5 flex-wrap">
                    {isHearingSpeech ? (
                      <button
                        type="button"
                        onClick={finishSpeakingNow}
                        className="px-2 py-0.5 rounded-md border border-sky-400/60 bg-sky-500/25 text-sky-100 hover:bg-sky-500/40 text-[10px] font-medium transition-colors"
                      >
                        Responder agora
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        if (!micEnabled || micStandby) {
                          wakeMic();
                          showSideNotice('Microfone ativado manualmente');
                        } else {
                          toggleMic();
                          showSideNotice('Microfone desligado manualmente');
                        }
                      }}
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors ${
                        !micEnabled || micStandby
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/35'
                          : 'bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/30'
                      }`}
                    >
                      {!micEnabled ? 'Ativar' : micStandby ? 'Reativar' : 'Desativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        toggleAutoStandby();
                        showSideNotice(
                          autoStandbyEnabled
                            ? 'Modo contínuo manual (sem auto-repouso)'
                            : 'Auto-repouso ativo: libera mic após 25s',
                        );
                      }}
                      title="Alternar liberação automática do microfone após 25s sem fala"
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors ${
                        autoStandbyEnabled
                          ? 'bg-sky-500/20 border-sky-400/45 text-sky-200 hover:bg-sky-500/30'
                          : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {autoStandbyEnabled ? 'Auto 25s' : 'Manual'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSideMicClick}
                  aria-pressed={micEnabled && !micStandby && !micPaused && highSensitivity}
                  aria-label={
                    !micEnabled
                      ? 'Ativar microfone manualmente'
                      : micPaused || isTurnBusy
                        ? 'Microfone pausado durante resposta'
                        : micStandby
                          ? 'Microfone em repouso sem conflito — toque para reativar'
                          : highSensitivity
                            ? 'Microfone só fala ativado com alta sensibilidade'
                            : 'Ativar microfone só fala com alta sensibilidade'
                  }
                  title="Só fala ativado — pausa durante processamento/fala e reativa automaticamente após responder"
                  className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    !micEnabled
                      ? 'bg-[#070d1c]/88 border-white/20 text-slate-400 hover:text-white hover:border-emerald-400/45'
                      : micPaused || isTurnBusy || micStandby
                        ? 'bg-[#070d1c]/90 border-amber-400/60 text-amber-300 hover:border-amber-300 hover:text-white shadow-[0_0_20px_rgba(251,191,36,0.28)]'
                        : highSensitivity
                          ? isHearingSpeech
                            ? 'bg-emerald-400/30 border-emerald-300 text-white scale-110 shadow-[0_0_32px_rgba(16,185,129,0.7)]'
                            : 'bg-[#070d1c]/92 border-emerald-400/65 text-emerald-300 hover:border-emerald-300 hover:text-white shadow-[0_0_24px_rgba(16,185,129,0.35)]'
                          : 'bg-[#070d1c]/88 border-sky-400/45 text-sky-300 hover:text-white hover:border-emerald-400/45'
                  }`}
                >
                  {micEnabled && !micPaused && !isTurnBusy ? (
                    <Mic className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  ) : (
                    <MicOff className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                  )}
                  <AudioLines
                    className={`w-3.5 h-3.5 absolute -bottom-0.5 -right-0.5 rounded-full p-0.5 ${
                      !micEnabled
                        ? 'bg-slate-700 text-slate-300'
                        : micPaused || isTurnBusy || micStandby
                          ? 'bg-amber-400 text-slate-950'
                          : highSensitivity
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-700 text-slate-200'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Calm Sequential Turn & Timing Summary anchored safely at open bottom-center */}
          {isHearingSpeech ||
          isThinking ||
          isSpeaking ||
          turnPhase !== 'idle' ||
          lastTurnTiming ? (
            <div
              role="status"
              aria-live="polite"
              className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[calc(100vw-210px)] max-w-sm px-3.5 py-2 rounded-2xl bg-[#070d1c]/88 border border-sky-400/40 backdrop-blur-md shadow-[0_0_24px_rgba(56,189,248,0.22)] text-left pointer-events-none hidden sm:block"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {isHearingSpeech ? (
                  <span className="font-semibold text-emerald-300">
                    Ouvindo sua pergunta no microfone...
                  </span>
                ) : activeQuestionMs !== null ? (
                  <span className="font-semibold text-emerald-300">
                    Pergunta: {(activeQuestionMs / 1000).toFixed(2).replace('.', ',')}s
                  </span>
                ) : lastTurnTiming?.questionMs ? (
                  <span className="font-semibold text-emerald-300">
                    Pergunta:{' '}
                    {(lastTurnTiming.questionMs / 1000)
                      .toFixed(2)
                      .replace('.', ',')}
                    s
                  </span>
                ) : (
                  <span className="font-semibold text-sky-300">
                    {platformConfig.robotName}
                  </span>
                )}

                {isHearingSpeech ? (
                  <span className="font-medium text-slate-300">
                    Aguardando finalizar
                  </span>
                ) : turnPhase === 'processing' || isThinking ? (
                  <span className="font-semibold text-sky-300">
                    Processando resposta...
                  </span>
                ) : lastTurnTiming ? (
                  <span className="font-semibold text-sky-200">
                    Resposta em{' '}
                    {(lastTurnTiming.responseMs / 1000)
                      .toFixed(2)
                      .replace('.', ',')}
                    s
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Hidden Photo/Video File Input */}
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleMediaFileSelected}
            className="hidden"
          />

          {/* Organized Left-Side Vertical Menu Dock (moved from bottom base, beside GPS Tourism) */}
          <nav
            aria-label="Menu rápido lateral esquerdo"
            className="absolute bottom-2.5 left-2 sm:bottom-5 sm:left-4 z-20 flex flex-col items-center gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[#070d1c]/80 border border-sky-400/25 backdrop-blur-md shadow-[0_0_24px_rgba(2,6,23,0.65)]"
          >
            <button
              type="button"
              onClick={handlePrimaryMicClick}
              aria-pressed={micEnabled && !micStandby && !micPaused}
              title={
                !micEnabled
                  ? 'Ativar microfone manualmente'
                  : micPaused || isTurnBusy
                    ? 'Microfone pausado durante resposta'
                    : micStandby
                      ? 'Reativar microfone'
                      : micReady
                        ? 'Desativar microfone'
                        : 'Permitir e ativar microfone'
              }
              aria-label={
                !micEnabled
                  ? 'Ativar microfone manualmente'
                  : micPaused || isTurnBusy
                    ? 'Microfone pausado durante resposta'
                    : micStandby
                      ? 'Reativar microfone'
                      : micReady
                        ? 'Desativar microfone manualmente'
                        : 'Permitir e ativar microfone'
              }
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                micEnabled
                  ? micPaused || isTurnBusy || micStandby
                    ? 'bg-[#070d1c]/88 border-amber-400/60 text-amber-300 hover:border-amber-300 hover:text-white shadow-[0_0_18px_rgba(251,191,36,0.28)]'
                    : isHearingSpeech
                      ? 'bg-sky-400/28 border-sky-300 text-white scale-105 shadow-[0_0_28px_rgba(56,189,248,0.65)]'
                      : micReady
                        ? 'bg-[#070d1c]/88 border-sky-400/50 text-sky-300 hover:border-sky-300 hover:text-white shadow-[0_0_18px_rgba(56,189,248,0.28)]'
                        : 'bg-[#070d1c]/88 border-amber-400/55 text-amber-300 hover:border-amber-300 hover:text-white shadow-[0_0_18px_rgba(251,191,36,0.28)]'
                  : 'bg-[#070d1c]/85 border-white/15 text-slate-400 hover:text-slate-200 hover:border-white/30'
              }`}
            >
              {micEnabled && !micStandby && !micPaused && !isTurnBusy ? (
                <Mic className="w-5 h-5" aria-hidden="true" />
              ) : (
                <MicOff className="w-5 h-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleSpeaker}
              aria-pressed={speakerEnabled}
              title={speakerEnabled ? 'Desativar alto-falante' : 'Ativar alto-falante'}
              aria-label={
                speakerEnabled
                  ? 'Desativar alto-falante'
                  : 'Ativar alto-falante'
              }
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                speakerEnabled
                  ? isSpeaking
                    ? 'bg-sky-400/25 border-sky-300 text-white scale-105 shadow-[0_0_26px_rgba(56,189,248,0.55)]'
                    : 'bg-[#070d1c]/88 border-sky-400/45 text-sky-300 hover:border-sky-300 hover:text-white shadow-[0_0_18px_rgba(56,189,248,0.28)]'
                  : 'bg-[#070d1c]/85 border-white/15 text-slate-400 hover:text-slate-200 hover:border-white/30'
              }`}
            >
              {speakerEnabled ? (
                <Volume2 className="w-5 h-5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-5 h-5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              title="Inserir foto ou vídeo"
              aria-label="Inserir foto ou vídeo para editar"
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                uploadedMedia
                  ? 'bg-sky-400/20 border-sky-300 text-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.35)]'
                  : 'bg-[#070d1c]/88 border-sky-400/40 text-sky-300 hover:border-sky-300 hover:text-white shadow-[0_0_18px_rgba(56,189,248,0.22)]'
              }`}
            >
              <ImagePlus className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleOpenMediaMode('radio')}
              aria-pressed={mediaPlayerOpen}
              aria-label="Abrir Rádio e Música"
              title="Rádio & Música"
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                mediaPlayerOpen
                  ? 'bg-emerald-400/25 border-emerald-300 text-white shadow-[0_0_22px_rgba(16,185,129,0.45)]'
                  : 'bg-[#070d1c]/88 border-emerald-400/40 text-emerald-300 hover:border-emerald-300 hover:text-white shadow-[0_0_18px_rgba(16,185,129,0.2)]'
              }`}
            >
              <Radio className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleOpenMediaMode('tv')}
              aria-pressed={mediaPlayerOpen}
              aria-label="Abrir TV ao Vivo"
              title="TV ao Vivo"
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                mediaPlayerOpen
                  ? 'bg-sky-400/25 border-sky-300 text-white shadow-[0_0_22px_rgba(56,189,248,0.45)]'
                  : 'bg-[#070d1c]/88 border-sky-400/40 text-sky-300 hover:border-sky-300 hover:text-white shadow-[0_0_18px_rgba(56,189,248,0.2)]'
              }`}
            >
              <Tv className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setWorkspaceOpen((o) => !o)}
              aria-pressed={workspaceOpen}
              title="Painel, GPS, Fotos e Modelos"
              aria-label="Abrir terminal flutuante e modelos"
              className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                workspaceOpen
                  ? 'bg-sky-400/25 border-sky-300 text-white shadow-[0_0_22px_rgba(56,189,248,0.45)]'
                  : 'bg-[#070d1c]/88 border-white/20 text-slate-300 hover:border-sky-300 hover:text-white'
              }`}
            >
              <Terminal className="w-5 h-5" aria-hidden="true" />
            </button>
          </nav>
        </div>

        {/* Floating Terminal / Templates / Admin / GPS / City Photos / Photo & Video Studio / Locked Bank / Mini Jhon */}
        <WorkspaceDrawer
          open={workspaceOpen}
          floating={floatingMode}
          onToggleFloating={() => setFloatingMode((f) => !f)}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          previewSubMode={previewSubMode}
          onChangePreviewSubMode={setPreviewSubMode}
          onClose={() => setWorkspaceOpen(false)}
          currentArtifact={currentArtifact}
          artifacts={artifacts}
          publishedSites={publishedSites}
          activeSiteId={activeSiteId}
          messages={messages}
          user={user}
          userProfile={userProfile}
          isThinking={isThinking}
          uploadedMedia={uploadedMedia}
          mapsApiKey={mapsApiKey}
          mapsQuotaExceeded={mapsQuotaExceeded}
          userLocation={userLocation}
          onUpdateUserLocation={setUserLocation}
          citySearch={citySearch}
          onUpdateCitySearch={setCitySearch}
          tasks={tasks}
          onCreateTask={handleCreateTask}
          onUpdateTask={handleUpdateTask}
          onDeleteTask={handleDeleteTask}
          onSaveBankLock={handleSaveBankLock}
          onSignOut={handleSignOut}
          onRequestUpload={() => mediaInputRef.current?.click()}
          onSpeakFeedback={handleSpeakFeedback}
          onSelectArtifact={handleSelectArtifact}
          onDeleteArtifact={handleDeleteArtifact}
          onPublishSite={handlePublishSite}
          onSelectPublishedSite={handleSelectPublishedSite}
          onDeletePublishedSite={handleDeletePublishedSite}
          onConnectGoogle={handleConnectGoogle}
          onOpenLoginModal={() => {
            setAuthLimitNotice(null);
            setAuthModalOpen(true);
          }}
          onSendTextCommand={processUserPrompt}
          onRestoreBackup={handleRestoreBackup}
          platformConfig={platformConfig}
          platformUser={platformUser}
          isPackageUnlocked={isPackageUnlocked}
          searchesUsed={searchesUsed}
          adminUnlocked={adminUnlocked}
          onConsumeSearch={consumeSearchQuota}
          onOpenPaywall={(reason) => {
            setPaywallReason(reason);
            setPaywallOpen(true);
          }}
          apiRouterStatus={apiRouterStatus}
          pwaInstall={pwaInstall}
          onOpenMedia={handleOpenMediaMode}
        />

        {/* On-Demand Email Login & Firebase User Registration Modal (Unlocks 100%) */}
        <AuthRegistrationModal
          open={showAuthModal}
          user={user}
          existingProfile={userProfile}
          authError={authError}
          limitNotice={authLimitNotice}
          onClose={
            needsProfileCompletion
              ? undefined
              : () => {
                  setAuthModalOpen(false);
                  setAuthLimitNotice(null);
                }
          }
          onConnectGoogle={handleConnectGoogle}
          onSaveProfile={handleSaveRegistrationProfile}
        />

        {/* User Blocked / 50-Search Limit / Management Package WhatsApp Paywall */}
        <AccessPaywallModal
          open={isUserBlocked || hasReachedSearchLimit || paywallOpen}
          reason={
            isUserBlocked
              ? 'blocked'
              : hasReachedSearchLimit
                ? 'search_limit'
                : paywallReason
          }
          platformUser={platformUser}
          platformConfig={platformConfig}
          userEmail={user?.email || userProfile?.email || ''}
          userName={userProfile?.displayName || user?.displayName || 'Usuário'}
          onClose={
            isUserBlocked || hasReachedSearchLimit
              ? undefined
              : () => setPaywallOpen(false)
          }
          onSubmitPaymentNotice={async (phone, note) => {
            if (isAuthorizedUser(user)) {
              await submitUserPaymentRequest(user.uid, phone, note);
            }
          }}
          onActivateWithCode={async (code) => {
            if (!isAuthorizedUser(user) || !platformUser) return false;
            return activatePackageWithGeneratedCode(
              user.uid,
              code,
              platformUser,
            );
          }}
        />

        {/* Master Admin Panel (Raimundo Netto) */}
        <AdminMasterModal
          open={adminModalOpen}
          user={user}
          platformConfig={platformConfig}
          adminUnlocked={adminUnlocked}
          adminToken={adminToken}
          onAdminUnlocked={(token) => {
            setAdminToken(token);
            setAdminUnlocked(true);
          }}
          onAdminLock={() => {
            setAdminToken(null);
            setAdminUnlocked(false);
          }}
          onClose={() => setAdminModalOpen(false)}
          onUpdateLocalConfig={setPlatformConfig}
          onEditSiteInAdmin={(site) => {
            handleSelectPublishedSite(site, 'admin');
          }}
          onDeleteSite={handleDeletePublishedSite}
          apiRouterStatus={apiRouterStatus}
          onProbeApiPool={handleProbeApiPool}
          onRefreshApiStatus={refreshApiRouterStatus}
        />

        <OfflineIndicator />
      </main>
    </div>
  );
}
