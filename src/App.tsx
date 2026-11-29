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
  ImagePlus,
  Mic,
  MicOff,
  Settings2,
  Shield,
  Terminal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AccessPaywallModal } from './components/AccessPaywallModal';
import { AdminMasterModal } from './components/AdminMasterModal';
import { AuthRegistrationModal } from './components/AuthRegistrationModal';
import { HologramCanvas } from './components/HologramCanvas';
import { WorkspaceDrawer } from './components/WorkspaceDrawer';
import {
  loadSiteLocalFallback,
  saveSiteLocalFallback,
} from './data/siteTemplates';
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
  AssistantTask,
  AssistantTaskCategory,
  CitySearchResult,
  ConversationMessage,
  GroundingLink,
  HologramSettings,
  PlatformConfig,
  PlatformUser,
  PreviewSubMode,
  PublishedSite,
  RobotActivityState,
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
  links?: GroundingLink[];
  action?:
    | 'open_workspace'
    | 'close_workspace'
    | 'open_memory'
    | 'open_templates'
    | 'open_studio'
    | 'open_gps'
    | 'open_photos'
    | null;
  activeRouter?: string;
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

  // Admin Raimundo Netto, Global Config, User Blocking & 10-Search Paywall State
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(
    DEFAULT_PLATFORM_CONFIG,
  );
  const [platformUser, setPlatformUser] = useState<PlatformUser | null>(null);
  const [localSearchCount, setLocalSearchCount] = useState(0);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallReason, setPaywallReason] = useState<
    'search_limit' | 'package_locked'
  >('package_locked');

  const isOwnerAdmin = isAuthorizedUser(user) && isOwnerAdminEmail(user.email);
  const isPackageUnlocked = Boolean(
    isOwnerAdmin || adminUnlocked || platformUser?.managementPackageUnlocked,
  );
  const searchesUsed = platformUser?.searchCount ?? localSearchCount;

  const messagesRef = useRef<ConversationMessage[]>([]);
  const userRef = useRef<User | null>(null);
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
  }, [localSearchCount]);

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
    const used =
      platformUserRef.current?.searchCount ?? localSearchCountRef.current;
    const maxFree = platformConfigRef.current.maxFreeSearches || 10;
    if (used >= maxFree) {
      setPaywallReason('search_limit');
      setPaywallOpen(true);
      return false;
    }
    const nextCount = used + 1;
    setLocalSearchCount(nextCount);
    const u = userRef.current;
    if (isAuthorizedUser(u)) {
      void incrementPlatformUserSearchCount(u.uid, nextCount).catch((err) =>
        console.error('Erro ao registrar contagem de pesquisa:', err),
      );
    }
    return true;
  }, []);

  const [liveTranscript, setLiveTranscript] = useState('');
  const [streamingReply, setStreamingReply] = useState('');
  const [liveProcessMs, setLiveProcessMs] = useState(0);
  const [lastTurnTiming, setLastTurnTiming] = useState<{
    questionMs: number | null;
    responseMs: number;
  } | null>(null);
  const lastTurnTimingTimerRef = useRef<number | null>(null);
  const processStartedAtRef = useRef<number | null>(null);
  const liveTranscriptRef = useRef('');
  const progressAbortRef = useRef<AbortController | null>(null);
  const speculativeTaskRef = useRef<{
    seqId: number;
    startedAt: number;
    speechDurationMs: number;
    controller: AbortController;
    previewResult: ThinkApiResponse | null;
    doneResult: ThinkApiResponse | null;
    transcript: string;
    deltaText: string;
    promise: Promise<{
      previewResult: ThinkApiResponse | null;
      doneResult: ThinkApiResponse;
    }>;
  } | null>(null);

  useEffect(() => {
    if (!isThinking) {
      setLiveProcessMs(0);
      return;
    }
    if (!processStartedAtRef.current) {
      processStartedAtRef.current = performance.now();
    }
    const id = window.setInterval(() => {
      if (processStartedAtRef.current) {
        setLiveProcessMs(
          Math.max(0, Math.round(performance.now() - processStartedAtRef.current)),
        );
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [isThinking]);

  useEffect(() => {
    return () => {
      if (lastTurnTimingTimerRef.current) {
        window.clearTimeout(lastTurnTimingTimerRef.current);
      }
    };
  }, []);

  const showTurnTimingHud = useCallback(
    (questionMs: number | null, responseMs: number) => {
      setLastTurnTiming({ questionMs, responseMs });
      if (lastTurnTimingTimerRef.current) {
        window.clearTimeout(lastTurnTimingTimerRef.current);
      }
      lastTurnTimingTimerRef.current = window.setTimeout(() => {
        setLastTurnTiming(null);
      }, 7000);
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
      },
    ) => {
      const replyText =
        data.replyText?.trim() || 'Oi, eu sou o Jhon. Pode falar comigo.';

      if (!options?.skipVisualApply) {
        let savedArtifact: WorkspaceArtifact | null = null;
        let handledTab = false;

        if (data.citySearchResult) {
          if (data.citySearchResult.quotaExceeded) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          } else {
            setCitySearch(data.citySearchResult);
            setActiveTab('preview');
            setPreviewSubMode('photos');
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
            try {
              const autoSite = await publishSiteRef.current({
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
              });
              setActiveSiteId(autoSite.id);
            } catch {
              setActiveSiteId(null);
            }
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

        if (typeof computedProcessMs === 'number') {
          showTurnTimingHud(options?.questionMs ?? null, computedProcessMs);
        }

        // Finaliza processamento (cérebro 3D some) e ativa aba de resposta automaticamente
        processStartedAtRef.current = null;
        setIsThinking(false);
        setStreamingReply('');
        if (!handledTab) {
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
      setTurnPhase('processing');
      setIsThinking(true);
      setStreamingReply('');
      setLiveTranscript('');
      liveTranscriptRef.current = '';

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
        const historyPayload = messagesRef.current.slice(-10).map((m) => ({
          role: m.role,
          text: m.text,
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
            onDelta: (delta) => setStreamingReply((prev) => prev + delta),
            onPreview: async (preview) => {
              appliedPreview = true;
              previewElapsedMs = processStartedAtRef.current
                ? Math.max(50, Math.round(performance.now() - processStartedAtRef.current))
                : undefined;
              await applyThinkResponse(preview, activeUid, {
                skipAudio: true,
                processingMs: previewElapsedMs,
                questionMs: null,
              });
            },
          },
        );

        await applyThinkResponse(doneResult, activeUid, {
          skipVisualApply: appliedPreview,
          processingMs: previewElapsedMs,
          questionMs: null,
        });
      } catch (err) {
        processStartedAtRef.current = null;
        setIsThinking(false);
        setStreamingReply('');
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

  const handleSpeechProgress = useCallback(
    (audioBase64: string, mimeType: string) => {
      if (
        platformUserRef.current?.isBlocked &&
        !adminUnlockedRef.current &&
        !isOwnerAdminRef.current
      ) {
        return;
      }

      progressAbortRef.current?.abort();
      const controller = new AbortController();
      progressAbortRef.current = controller;

      void fetch('/api/robot/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ audioBase64, mimeType }),
      })
        .then(async (r) => {
          if (!r.ok) return;
          const d = (await r.json()) as { text?: string };
          const clean = (d.text ?? '').trim();
          if (clean) {
            liveTranscriptRef.current = clean;
            setLiveTranscript(clean);
          }
        })
        .catch(() => {
          // Ignore aborted progress snapshots
        });
    },
    [],
  );

  const handleSpeculativeCancel = useCallback((seqId: number) => {
    const active = speculativeTaskRef.current;
    if (active && active.seqId === seqId) {
      active.controller.abort();
      speculativeTaskRef.current = null;
      setStreamingReply('');
    }
  }, []);

  const handleSpeculativeStart = useCallback(
    (
      audioBase64: string,
      mimeType: string,
      seqId: number,
      speechDurationMs: number,
    ) => {
      if (
        platformUserRef.current?.isBlocked &&
        !adminUnlockedRef.current &&
        !isOwnerAdminRef.current
      ) {
        return;
      }
      if (!isPackageUnlockedRef.current) {
        const used =
          platformUserRef.current?.searchCount ?? localSearchCountRef.current;
        const maxFree = platformConfigRef.current.maxFreeSearches || 10;
        if (used >= maxFree) return;
      }

      if (speculativeTaskRef.current) {
        speculativeTaskRef.current.controller.abort();
      }

      const controller = new AbortController();
      const historyPayload = messagesRef.current.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const entry: NonNullable<typeof speculativeTaskRef.current> = {
        seqId,
        startedAt: performance.now(),
        speechDurationMs,
        controller,
        previewResult: null,
        doneResult: null,
        transcript: liveTranscriptRef.current,
        deltaText: '',
        promise: Promise.resolve({
          previewResult: null,
          doneResult: {
            replyText: '',
            audioBase64: null,
            workspaceArtifact: null,
            links: [],
            action: null,
          },
        }),
      };

      entry.promise = fetchThinkStream(
        {
          audioBase64,
          mimeType,
          partialTranscript: liveTranscriptRef.current || undefined,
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
          signal: controller.signal,
          onTranscript: (t) => {
            if (speculativeTaskRef.current?.seqId === seqId && t.trim()) {
              entry.transcript = t.trim();
              liveTranscriptRef.current = t.trim();
              setLiveTranscript(t.trim());
            }
          },
          onDelta: (delta) => {
            if (speculativeTaskRef.current?.seqId === seqId) {
              entry.deltaText += delta;
              setStreamingReply(entry.deltaText);
            }
          },
          onPreview: (preview) => {
            if (speculativeTaskRef.current?.seqId === seqId) {
              entry.previewResult = preview;
            }
          },
        },
      ).then((res) => {
        entry.previewResult = res.previewResult;
        entry.doneResult = res.doneResult;
        return res;
      });

      // Prevent unhandled rejection if aborted early when user resumes speaking
      entry.promise.catch(() => {});
      speculativeTaskRef.current = entry;
    },
    [fetchThinkStream],
  );

  const handleSpeechCaptured = useCallback(
    async (audioBase64: string, mimeType: string, meta: SpeechCaptureMeta) => {
      progressAbortRef.current?.abort();

      if (
        platformUserRef.current?.isBlocked &&
        !adminUnlockedRef.current &&
        !isOwnerAdminRef.current
      ) {
        return;
      }
      if (!isPackageUnlockedRef.current) {
        const used =
          platformUserRef.current?.searchCount ?? localSearchCountRef.current;
        const maxFree = platformConfigRef.current.maxFreeSearches || 10;
        if (used >= maxFree) {
          handleSpeculativeCancel(meta.seqId);
          setPaywallReason('search_limit');
          setPaywallOpen(true);
          return;
        }
      }

      const activeUid = isAuthorizedUser(userRef.current)
        ? userRef.current.uid
        : null;

      try {
        const existingSpec = speculativeTaskRef.current;
        if (meta.usedSpeculative && existingSpec?.seqId === meta.seqId) {
          speculativeTaskRef.current = null;
          processStartedAtRef.current = existingSpec.startedAt;
          setTurnPhase('processing');
          setIsThinking(true);
          if (existingSpec.deltaText) {
            setStreamingReply(existingSpec.deltaText);
          }

          let userTurnSaved = false;
          const commitUserTranscript = (rawTranscript: string) => {
            const clean = rawTranscript.trim();
            if (!clean || userTurnSaved) return;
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

          const { previewResult, doneResult } = await existingSpec.promise;
          const previewProcessMs = Math.max(
            60,
            Math.round(performance.now() - existingSpec.startedAt),
          );
          const finalTranscript = (
            doneResult.transcript ??
            previewResult?.transcript ??
            existingSpec.transcript ??
            liveTranscriptRef.current
          ).trim();

          if (!finalTranscript && !(doneResult.replyText ?? '').trim()) {
            processStartedAtRef.current = null;
            setTurnPhase('idle');
            setIsThinking(false);
            setStreamingReply('');
            setLiveTranscript('');
            liveTranscriptRef.current = '';
            return;
          }

          commitUserTranscript(finalTranscript || 'Comando de voz');
          setLiveTranscript('');
          liveTranscriptRef.current = '';

          if (previewResult) {
            await applyThinkResponse(previewResult, activeUid, {
              skipAudio: true,
              processingMs: previewProcessMs,
              questionMs: meta.speechDurationMs,
            });
            await applyThinkResponse(doneResult, activeUid, {
              skipVisualApply: true,
              processingMs: previewProcessMs,
              questionMs: meta.speechDurationMs,
            });
          } else {
            await applyThinkResponse(doneResult, activeUid, {
              processingMs: previewProcessMs,
              questionMs: meta.speechDurationMs,
            });
          }
          return;
        }

        if (existingSpec) {
          existingSpec.controller.abort();
          speculativeTaskRef.current = null;
        }
        processStartedAtRef.current = performance.now();
        setTurnPhase('processing');
        setIsThinking(true);
        setStreamingReply('');

        const historyPayload = messagesRef.current.slice(-6).map((m) => ({
          role: m.role,
          text: m.text,
        }));

        let userTurnSaved = false;
        let appliedPreview = false;
        let previewElapsedMs: number | undefined;
        const commitUserTranscript = (rawTranscript: string) => {
          const clean = rawTranscript.trim();
          if (!clean || userTurnSaved) return;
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
            partialTranscript: liveTranscriptRef.current || undefined,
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
              if (t.trim()) {
                liveTranscriptRef.current = t.trim();
                setLiveTranscript(t.trim());
                commitUserTranscript(t);
              }
            },
            onDelta: (delta) => setStreamingReply((prev) => prev + delta),
            onPreview: async (preview) => {
              const t = (
                preview.transcript ?? liveTranscriptRef.current
              ).trim();
              if (t) commitUserTranscript(t);
              if (t || (preview.replyText ?? '').trim()) {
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
                });
              }
            },
          },
        );

        const finalTranscript = (
          doneResult.transcript ?? liveTranscriptRef.current
        ).trim();
        if (!finalTranscript && !(doneResult.replyText ?? '').trim()) {
          processStartedAtRef.current = null;
          setTurnPhase('idle');
          setIsThinking(false);
          setStreamingReply('');
          setLiveTranscript('');
          liveTranscriptRef.current = '';
          return;
        }

        commitUserTranscript(finalTranscript || 'Comando de voz');
        setLiveTranscript('');
        liveTranscriptRef.current = '';

        await applyThinkResponse(doneResult, activeUid, {
          skipVisualApply: appliedPreview,
          processingMs: previewElapsedMs,
          questionMs: meta.speechDurationMs,
        });
      } catch (err) {
        processStartedAtRef.current = null;
        setTurnPhase('idle');
        setIsThinking(false);
        setStreamingReply('');
        setLiveTranscript('');
        liveTranscriptRef.current = '';
        console.error('Erro no processamento de voz:', err);
      }
    },
    [
      applyThinkResponse,
      consumeSearchQuota,
      fetchThinkStream,
      handleSpeculativeCancel,
    ],
  );

  // Derive Jhon visual activity state & strict turn-taking gate
  const [micActiveFlag, setMicActiveFlag] = useState(true);
  const isTurnBusy = turnPhase !== 'idle' || isThinking || isSpeaking;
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
    isWaitingSpeechEnd,
    liveSpeechDurationMs,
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
    onSpeechCaptured: handleSpeechCaptured,
    onSpeechProgress: handleSpeechProgress,
    onSpeculativeStart: handleSpeculativeStart,
    onSpeculativeCancel: handleSpeculativeCancel,
  });

  const [sideMicNotice, setSideMicNotice] = useState<string | null>(
    'Só fala ativado • Ordem organizada por turno',
  );
  const sideMicNoticeTimerRef = useRef<number | null>(null);
  const prevMicPausedRef = useRef<boolean>(false);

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
    }, 3800);
  }, []);

  useEffect(() => {
    if (
      prevMicPausedRef.current &&
      !micPaused &&
      micEnabled &&
      micReady &&
      !micStandby &&
      turnPhase === 'idle'
    ) {
      showSideNotice('Microfone reativado • Pode fazer sua próxima pergunta');
    }
    prevMicPausedRef.current = micPaused;
  }, [micEnabled, micPaused, micReady, micStandby, showSideNotice, turnPhase]);

  const handleSideMicClick = useCallback(() => {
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
    isSpeaking,
    micEnabled,
    micStandby,
    showSideNotice,
    stopOutputAudio,
    toggleHighSensitivity,
    wakeMic,
  ]);

  const handlePrimaryMicClick = useCallback(() => {
    if (isSpeaking) {
      stopOutputAudio();
      setIsSpeaking(false);
      setTurnPhase('idle');
      wakeMic();
      showSideNotice('Fala interrompida • Microfone pronto para nova pergunta');
      return;
    }
    toggleMic();
  }, [isSpeaking, showSideNotice, stopOutputAudio, toggleMic, wakeMic]);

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

  const needsRegistration =
    authChecked &&
    !standaloneSiteId &&
    (!isAuthorizedUser(user) || (!profileLoading && !userProfile));

  const isUserBlocked = Boolean(
    isAuthorizedUser(user) &&
      platformUser?.isBlocked &&
      !adminUnlocked &&
      !isOwnerAdmin,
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
      {/* Google Maps Demo Key Quota Banner (shown ONLY when quota exceeded) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm shrink-0">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <main className="relative flex flex-1 min-h-0 overflow-hidden bg-[#03050c]">
        {/* Center / Left Holographic Robot Stage (Jhon) */}
        <div className="relative flex-1 h-full min-w-0">
          <HologramCanvas
            settings={effectiveSettings}
            cameraPreset="frontal"
            presetVersion={0}
            activityState={activityState}
            audioLevelRef={audioLevelRef}
          />

          {/* Main Screen Administrator Button (Raimundo Netto) */}
          <button
            type="button"
            onClick={() => setAdminModalOpen(true)}
            aria-label={`Administrador ${platformConfig.adminOwnerName}`}
            className="absolute top-4 right-4 z-20 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#070d1c]/88 hover:bg-sky-500/20 border border-sky-400/40 text-xs font-medium text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.22)] backdrop-blur-md transition-colors"
          >
            <Shield className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span>{platformConfig.adminOwnerName}</span>
          </button>

          {/* Live Real-Time Speech, Ordered Turn Status, Timers & Streaming Response HUD */}
          {isHearingSpeech ||
          isThinking ||
          isSpeaking ||
          turnPhase !== 'idle' ||
          liveTranscript ||
          streamingReply ||
          lastTurnTiming ? (
            <div
              role="status"
              aria-live="polite"
              className="absolute top-16 sm:top-5 left-1/2 -translate-x-1/2 z-20 w-[90%] max-w-md px-3.5 py-2.5 rounded-2xl bg-[#070d1c]/90 border border-sky-400/40 backdrop-blur-md shadow-[0_0_24px_rgba(56,189,248,0.24)] text-left pointer-events-none"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {isHearingSpeech ? (
                  <span className="font-semibold text-emerald-300">
                    Pergunta:{' '}
                    {(liveSpeechDurationMs / 1000).toFixed(1).replace('.', ',')}s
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
                    {platformConfig.robotName} Tempo Real
                  </span>
                )}

                {turnPhase === 'speaking' || isSpeaking ? (
                  <span className="font-semibold text-amber-300">
                    Falando resposta • Mic desligado
                  </span>
                ) : turnPhase === 'delivering' ? (
                  <span className="font-semibold text-emerald-300">
                    Tarefa entregue • Mic pausado
                  </span>
                ) : isThinking || turnPhase === 'processing' ? (
                  <span className="font-semibold text-sky-300">
                    Processando: {(liveProcessMs / 1000).toFixed(2).replace('.', ',')}s • Mic pausado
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

              {liveTranscript ? (
                <p className="text-[11px] text-emerald-200 mt-1 leading-snug line-clamp-2">
                  <span className="font-semibold text-emerald-300">
                    Tempo real:{' '}
                  </span>
                  {liveTranscript}
                </p>
              ) : null}
              {streamingReply ? (
                <p className="text-xs text-sky-100 mt-1 leading-snug line-clamp-3">
                  <span className="font-semibold text-sky-300">
                    {platformConfig.robotName}:{' '}
                  </span>
                  {streamingReply}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Side Voice & Conflict-Free Auto-Standby Controls Beside Robot */}
          <div className="absolute right-4 sm:right-7 top-1/2 -translate-y-1/2 z-20 flex flex-col items-end gap-2.5">
            <div
              role="status"
              aria-live="polite"
              className={`px-3 py-2 rounded-xl border text-right backdrop-blur-md shadow-lg transition-all max-w-[250px] ${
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
                        ? 'bg-amber-400 animate-pulse'
                        : micStandby
                          ? 'bg-amber-400'
                          : isHearingSpeech
                            ? 'bg-emerald-300 animate-ping'
                            : micReady
                              ? 'bg-emerald-400 animate-pulse'
                              : 'bg-amber-400 animate-pulse'
                  }`}
                />
                <span>
                  {!micEnabled
                    ? 'Microfone desativado'
                    : turnPhase === 'speaking' || isSpeaking
                      ? 'Mic desligado (Jhon falando)'
                      : turnPhase === 'delivering'
                        ? 'Mic pausado (Entregando tarefa)'
                        : micPaused || isTurnBusy
                          ? 'Mic pausado (Processando)'
                          : micStandby
                            ? 'Em repouso (sem conflito)'
                            : highSensitivity
                              ? 'Só fala ativado'
                              : 'Modo padrão'}
                </span>
              </div>
              <p className="text-[10px] text-slate-300 mt-0.5 leading-snug">
                {!micEnabled
                  ? 'Liberado p/ outros apps • Toque em Ativar'
                  : turnPhase === 'speaking' || isSpeaking
                    ? 'O microfone será reativado automaticamente após o fim da fala'
                    : turnPhase === 'delivering'
                      ? 'Resposta e tarefa entregues • Preparando fala...'
                      : micPaused || isTurnBusy
                        ? 'Processando sua pergunta em ordem organizada...'
                        : isHearingSpeech
                          ? isWaitingSpeechEnd
                            ? 'Aguardando você terminar de falar...'
                            : 'Observando com atenção... pode falar tudo'
                          : sideMicNotice
                            ? sideMicNotice
                            : micStandby
                              ? 'Mic liberado p/ outros apps • Toque, volte ou mexa p/ ativar'
                              : micReady
                                ? 'Pronto na fila • Escuta organizada por turno'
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
              className={`relative w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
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
                <Mic className="w-6 h-6" aria-hidden="true" />
              ) : (
                <MicOff className="w-6 h-6" aria-hidden="true" />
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

          {/* Hidden Photo/Video File Input */}
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleMediaFileSelected}
            className="hidden"
          />

          {/* Icon-only Controls at Bottom Center (zero text on main robot screen) */}
          <div className="absolute bottom-7 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3.5">
            <button
              type="button"
              onClick={handlePrimaryMicClick}
              aria-pressed={micEnabled && !micStandby && !micPaused}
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
              className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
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
                <Mic className="w-6 h-6" aria-hidden="true" />
              ) : (
                <MicOff className="w-6 h-6" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleSpeaker}
              aria-pressed={speakerEnabled}
              aria-label={
                speakerEnabled
                  ? 'Desativar alto-falante'
                  : 'Ativar alto-falante'
              }
              className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                speakerEnabled
                  ? isSpeaking
                    ? 'bg-sky-400/25 border-sky-300 text-white scale-105 shadow-[0_0_26px_rgba(56,189,248,0.55)]'
                    : 'bg-[#070d1c]/88 border-sky-400/45 text-sky-300 hover:border-sky-300 hover:text-white shadow-[0_0_18px_rgba(56,189,248,0.28)]'
                  : 'bg-[#070d1c]/85 border-white/15 text-slate-400 hover:text-slate-200 hover:border-white/30'
              }`}
            >
              {speakerEnabled ? (
                <Volume2 className="w-6 h-6" aria-hidden="true" />
              ) : (
                <VolumeX className="w-6 h-6" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              aria-label="Inserir foto ou vídeo para editar"
              className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                uploadedMedia
                  ? 'bg-sky-400/20 border-sky-300 text-sky-200 shadow-[0_0_20px_rgba(56,189,248,0.35)]'
                  : 'bg-[#070d1c]/88 border-sky-400/40 text-sky-300 hover:border-sky-300 hover:text-white shadow-[0_0_18px_rgba(56,189,248,0.22)]'
              }`}
            >
              <ImagePlus className="w-6 h-6" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setWorkspaceOpen((o) => !o)}
              aria-pressed={workspaceOpen}
              aria-label="Abrir terminal flutuante e modelos"
              className={`w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                workspaceOpen
                  ? 'bg-sky-400/25 border-sky-300 text-white shadow-[0_0_22px_rgba(56,189,248,0.45)]'
                  : 'bg-[#070d1c]/88 border-white/20 text-slate-300 hover:border-sky-300 hover:text-white'
              }`}
            >
              <Terminal className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>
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
        />

        {/* Mandatory Google Sign-In & Firebase User Registration Modal */}
        <AuthRegistrationModal
          open={needsRegistration}
          user={user}
          existingProfile={userProfile}
          authError={authError}
          onConnectGoogle={handleConnectGoogle}
          onSaveProfile={handleSaveRegistrationProfile}
        />

        {/* User Blocked / 10-Search Limit / Management Package WhatsApp Paywall */}
        <AccessPaywallModal
          open={isUserBlocked || paywallOpen}
          reason={isUserBlocked ? 'blocked' : paywallReason}
          platformUser={platformUser}
          platformConfig={platformConfig}
          userEmail={user?.email || userProfile?.email || ''}
          userName={userProfile?.displayName || user?.displayName || 'Usuário'}
          onClose={isUserBlocked ? undefined : () => setPaywallOpen(false)}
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
        />
      </main>
    </div>
  );
}
