import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Camera,
  Check,
  Code2,
  Compass,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  KeyRound,
  Layers,
  Link2,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  MessageSquare,
  MonitorPlay,
  PanelRight,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Tv,
  Unlock,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  MANAGEMENT_OPTIONS,
  SECTOR_TEMPLATES,
  SITE_TEMPLATES,
  TOTAL_MANAGEMENT_COMBINATIONS,
  VISUAL_THEMES,
  applyDashboardEditsToHtml,
  buildCustomManagementSystemHtml,
  extractEditableFieldsFromHtml,
  type EditableHtmlField,
  type SiteTemplateDefinition,
} from '../data/siteTemplates';
import {
  hashBankPassword,
  verifyBankPassword,
  verifyPasscodeOnServer,
} from '../lib/robotMemory';
import {
  PWAInstallButton,
  type PWAInstallState,
} from './PWAInstallButton';
import type {
  AdminConfig,
  ApiRouterStatus,
  AssistantTask,
  AssistantTaskCategory,
  CitySearchResult,
  ConversationMessage,
  MediaMode,
  PlatformConfig,
  PlatformUser,
  PreviewSubMode,
  PublishedSite,
  UploadedMedia,
  UserProfile,
  WorkspaceArtifact,
  WorkspaceTabMode,
} from '../types/hologram';
import { FloatingTvShowcaseWidget } from './FloatingTvShowcaseWidget';
import { GpsMapPreview } from './GpsMapPreview';
import { MediaStudio } from './MediaStudio';
import { MiniRobotAssistant } from './MiniRobotAssistant';

interface WorkspaceDrawerProps {
  open: boolean;
  floating: boolean;
  onToggleFloating: () => void;
  activeTab: WorkspaceTabMode;
  onChangeTab: (tab: WorkspaceTabMode) => void;
  previewSubMode: PreviewSubMode;
  onChangePreviewSubMode: (mode: PreviewSubMode) => void;
  onClose: () => void;
  currentArtifact: WorkspaceArtifact | null;
  artifacts: WorkspaceArtifact[];
  publishedSites: PublishedSite[];
  activeSiteId: string | null;
  messages: ConversationMessage[];
  user: User | null;
  userProfile: UserProfile | null;
  isThinking: boolean;
  uploadedMedia: UploadedMedia | null;
  mapsApiKey: string;
  mapsQuotaExceeded?: boolean;
  userLocation: { lat: number; lng: number } | null;
  onUpdateUserLocation: (coords: { lat: number; lng: number }) => void;
  citySearch: CitySearchResult | null;
  onUpdateCitySearch: (result: CitySearchResult) => void;
  tasks: AssistantTask[];
  onCreateTask: (input: {
    title: string;
    category: AssistantTaskCategory;
    targetTab: string;
    details?: string;
  }) => Promise<void>;
  onUpdateTask: (task: AssistantTask) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onSaveBankLock: (hash: string, salt: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onRequestUpload: () => void;
  onSpeakFeedback: (text: string) => void;
  onSelectArtifact: (artifact: WorkspaceArtifact) => void;
  onDeleteArtifact: (artifactId: string) => void;
  onPublishSite: (params: {
    id?: string;
    title: string;
    category: string;
    htmlContent: string;
    adminConfig: AdminConfig;
  }) => Promise<PublishedSite>;
  onSelectPublishedSite: (site: PublishedSite, targetTab?: WorkspaceTabMode) => void;
  onDeletePublishedSite: (siteId: string) => Promise<void>;
  onConnectGoogle: () => void;
  onOpenLoginModal?: () => void;
  onSendTextCommand: (text: string) => void;
  onRestoreBackup: (payload: {
    messages?: ConversationMessage[];
    artifacts?: WorkspaceArtifact[];
    sites?: PublishedSite[];
  }) => void;
  platformConfig: PlatformConfig;
  platformUser: PlatformUser | null;
  isPackageUnlocked: boolean;
  searchesUsed: number;
  adminUnlocked: boolean;
  onConsumeSearch: () => Promise<boolean>;
  onOpenPaywall: (reason: 'search_limit' | 'package_locked') => void;
  apiRouterStatus: ApiRouterStatus | null;
  pwaInstall: PWAInstallState;
  onOpenMedia?: (mode: MediaMode | 'tourism', query?: string) => void;
  onShowFloatingTv?: () => void;
}

const DEFAULT_ADMIN_CFG: AdminConfig = {
  businessName: 'Minha Empresa',
  headline: 'Sistema Inteligente Jhon',
  subheadline: 'Gestão completa e atendimento automatizado em tempo real.',
  primaryColor: '#38bdf8',
  contactInfo: '(11) 99999-0000',
  footerText: 'Desenvolvido com Jhon IA',
  modules: ['PDV Frente de Caixa', 'Fechamento de Horário', 'Folha de Pagamento'],
};

export function WorkspaceDrawer({
  open,
  floating,
  onToggleFloating,
  activeTab,
  onChangeTab,
  previewSubMode,
  onChangePreviewSubMode,
  onClose,
  currentArtifact,
  artifacts,
  publishedSites,
  activeSiteId,
  messages,
  user,
  userProfile,
  isThinking,
  uploadedMedia,
  mapsApiKey,
  mapsQuotaExceeded = false,
  userLocation,
  onUpdateUserLocation,
  citySearch,
  onUpdateCitySearch,
  tasks,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onSaveBankLock,
  onSignOut,
  onRequestUpload,
  onSpeakFeedback,
  onSelectArtifact,
  onDeleteArtifact,
  onPublishSite,
  onSelectPublishedSite,
  onDeletePublishedSite,
  onConnectGoogle,
  onOpenLoginModal,
  onSendTextCommand,
  onRestoreBackup,
  platformConfig,
  platformUser,
  isPackageUnlocked,
  searchesUsed,
  adminUnlocked,
  onConsumeSearch,
  onOpenPaywall,
  apiRouterStatus,
  pwaInstall,
  onOpenMedia,
  onShowFloatingTv,
}: WorkspaceDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  // Database Password Lock state
  const [bankUnlocked, setBankUnlocked] = useState(false);
  const [bankPinInput, setBankPinInput] = useState('');
  const [bankPinConfirm, setBankPinConfirm] = useState('');
  const [bankPinError, setBankPinError] = useState<string | null>(null);
  const [bankPinBusy, setBankPinBusy] = useState(false);
  const [changingPin, setChangingPin] = useState(false);

  // Templates & 10,000+ Management Options builder state
  const [templateCatFilter, setTemplateCatFilter] = useState<string>('Todos');
  const [moduleSearch, setModuleSearch] = useState('');
  const [selectedSector, setSelectedSector] = useState(SECTOR_TEMPLATES[0]);
  const [selectedThemeColor, setSelectedThemeColor] = useState(
    VISUAL_THEMES[0].color,
  );
  const [customBusinessName, setCustomBusinessName] = useState('Grupo Horizonte');
  const [selectedModuleIds, setSelectedModuleIds] = useState<string[]>([
    'mod_1_1',
    'mod_1_4',
    'mod_2_2',
    'mod_2_3',
    'mod_3_1',
    'mod_3_4',
  ]);

  // Admin panel state
  const activeSite = useMemo(
    () => publishedSites.find((s) => s.id === activeSiteId) ?? null,
    [publishedSites, activeSiteId],
  );
  const [adminDraft, setAdminDraft] = useState<AdminConfig>(DEFAULT_ADMIN_CFG);
  const [adminHtmlDraft, setAdminHtmlDraft] = useState<string>('');
  const [adminRawMode, setAdminRawMode] = useState(false);
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminSavedMsg, setAdminSavedMsg] = useState<string | null>(null);
  const [editableFields, setEditableFields] = useState<EditableHtmlField[]>([]);
  const [quickConfigOpen, setQuickConfigOpen] = useState(false);
  const [linkPromptEdit, setLinkPromptEdit] = useState('');
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const localLockKey = `jhon_bank_lock_${user?.uid || 'local'}`;
  const storedLock = useMemo(() => {
    if (userProfile?.bankLockHash && userProfile?.bankLockSalt) {
      return {
        hash: userProfile.bankLockHash,
        salt: userProfile.bankLockSalt,
      };
    }
    try {
      const raw = localStorage.getItem(localLockKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { hash?: string; salt?: string };
        if (parsed.hash && parsed.salt) {
          return { hash: parsed.hash, salt: parsed.salt };
        }
      }
    } catch {
      // Ignore storage error
    }
    return null;
  }, [userProfile?.bankLockHash, userProfile?.bankLockSalt, localLockKey]);

  useEffect(() => {
    setBankUnlocked(false);
    setBankPinInput('');
    setBankPinConfirm('');
    setBankPinError(null);
  }, [user?.uid]);

  useEffect(() => {
    const sourceHtml =
      activeSite?.htmlContent || currentArtifact?.htmlContent || '';
    if (activeSite) {
      setAdminDraft(activeSite.adminConfig);
      setAdminHtmlDraft(activeSite.htmlContent);
    } else if (currentArtifact?.htmlContent) {
      setAdminDraft((prev) => ({
        ...prev,
        businessName: currentArtifact.title || prev.businessName,
        headline: currentArtifact.title,
        subheadline: currentArtifact.summary?.slice(0, 220) || prev.subheadline,
      }));
      setAdminHtmlDraft(currentArtifact.htmlContent);
    }
    setEditableFields(extractEditableFieldsFromHtml(sourceHtml));
  }, [
    activeSite,
    currentArtifact?.htmlContent,
    currentArtifact?.summary,
    currentArtifact?.title,
  ]);

  const previewHtml = activeSite?.htmlContent || currentArtifact?.htmlContent || '';

  const previewBlobUrl = useMemo(() => {
    if (!previewHtml) return null;
    const blob = new Blob([previewHtml], {
      type: 'text/html;charset=utf-8',
    });
    return URL.createObjectURL(blob);
  }, [previewHtml]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  const filteredModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return MANAGEMENT_OPTIONS;
    return MANAGEMENT_OPTIONS.filter(
      (m) =>
        m.label.toLowerCase().includes(q) ||
        m.domain.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q),
    );
  }, [moduleSearch]);

  if (!open) return null;

  const buildShareUrl = (siteId: string): string => {
    if (typeof window === 'undefined') return `/?site=${siteId}`;
    return `${window.location.origin}/?site=${encodeURIComponent(siteId)}`;
  };

  const handleCopyText = async (content: string, siteIdKey?: string) => {
    try {
      await navigator.clipboard.writeText(content);
      if (siteIdKey) {
        setCopiedLinkId(siteIdKey);
        window.setTimeout(() => setCopiedLinkId(null), 2000);
      } else {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      // Clipboard blocked
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isThinking) return;
    setDraft('');
    onSendTextCommand(trimmed);
  };

  const handleLaunchTemplate = async (tpl: SiteTemplateDefinition) => {
    if (!isPackageUnlocked) {
      onOpenPaywall('package_locked');
      return;
    }
    const html = tpl.buildHtml(tpl.defaultConfig);
    const published = await onPublishSite({
      title: tpl.name,
      category: tpl.category,
      htmlContent: html,
      adminConfig: tpl.defaultConfig,
    });
    onSelectPublishedSite(published, 'preview');
  };

  const handleBuildCustomSystem = async () => {
    if (!isPackageUnlocked) {
      onOpenPaywall('package_locked');
      return;
    }
    const chosen = MANAGEMENT_OPTIONS.filter((m) =>
      selectedModuleIds.includes(m.id),
    );
    const cfg: AdminConfig = {
      businessName: customBusinessName.trim() || selectedSector,
      headline: `${customBusinessName.trim() || selectedSector} — Gestão Integrada`,
      subheadline: `Plataforma operacional com ${chosen.length} módulos ativos de PDV, Ponto, Folha e Controladoria.`,
      primaryColor: selectedThemeColor,
      contactInfo: 'Operação Online • Link Gerado por Jhon',
      footerText: `${customBusinessName.trim() || selectedSector} • Sistema Modular Jhon`,
      modules: chosen.map((c) => c.label),
    };
    const html = buildCustomManagementSystemHtml({
      sector: selectedSector,
      cfg,
      selectedModules: chosen,
    });
    const published = await onPublishSite({
      title: cfg.businessName,
      category: 'Gerenciamento',
      htmlContent: html,
      adminConfig: cfg,
    });
    onSelectPublishedSite(published, 'preview');
  };

  const handlePublishCurrentPreview = async () => {
    if (!previewHtml) return;
    const cfg: AdminConfig = activeSite?.adminConfig ?? {
      ...DEFAULT_ADMIN_CFG,
      headline: currentArtifact?.title || 'Projeto Jhon',
      businessName: currentArtifact?.title || 'Projeto Jhon',
    };
    const published = await onPublishSite({
      id: activeSite?.id,
      title: activeSite?.title || currentArtifact?.title || 'Site Jhon',
      category: activeSite?.category || 'Site IA',
      htmlContent: previewHtml,
      adminConfig: cfg,
    });
    onSelectPublishedSite(published, 'preview');
  };

  const handleSaveAdminChanges = async () => {
    if (adminSaving) return;
    setAdminSaving(true);
    setAdminSavedMsg(null);
    try {
      const baseHtml = adminHtmlDraft || previewHtml;
      const finalHtml = adminRawMode
        ? baseHtml
        : applyDashboardEditsToHtml(baseHtml, adminDraft, editableFields);

      const saved = await onPublishSite({
        id: activeSite?.id,
        title: adminDraft.businessName || activeSite?.title || 'Site Editado',
        category: activeSite?.category || 'Sistema',
        htmlContent: finalHtml,
        adminConfig: adminDraft,
      });
      setAdminHtmlDraft(saved.htmlContent);
      setEditableFields(extractEditableFieldsFromHtml(saved.htmlContent));
      setAdminSavedMsg('Alterações salvas e aplicadas ao link ao vivo!');
      window.setTimeout(() => setAdminSavedMsg(null), 2600);
    } finally {
      setAdminSaving(false);
    }
  };

  const handleDownloadSiteHtml = () => {
    const html = adminHtmlDraft || previewHtml;
    if (!html) return;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = (adminDraft.businessName || activeSite?.title || 'site-jhon')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.download = `${slug || 'site-jhon'}.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleExportBackup = () => {
    const payload = {
      robotName: 'Jhon',
      exportedAt: new Date().toISOString(),
      messages,
      artifacts,
      publishedSites,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jhon-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleImportBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        messages?: ConversationMessage[];
        artifacts?: WorkspaceArtifact[];
        publishedSites?: PublishedSite[];
      };
      onRestoreBackup({
        messages: parsed.messages,
        artifacts: parsed.artifacts,
        sites: parsed.publishedSites,
      });
    } catch {
      // Invalid backup file
    }
  };

  const tabs: Array<{
    id: WorkspaceTabMode;
    label: string;
    icon: typeof MonitorPlay;
  }> = [
    { id: 'response', label: 'Resposta', icon: MessageSquare },
    { id: 'preview', label: 'Preview & Link', icon: MonitorPlay },
    { id: 'admin', label: 'Dashboard Link', icon: SlidersHorizontal },
    { id: 'templates', label: 'Modelos (10 mil+)', icon: Layers },
    { id: 'studio', label: 'Foto & Vídeo', icon: Film },
    { id: 'terminal', label: 'Terminal', icon: Terminal },
    { id: 'links', label: 'Links', icon: Link2 },
    { id: 'document', label: 'Resumo', icon: FileText },
    { id: 'memory', label: 'Banco Jhon', icon: Database },
  ];

  const terminalOutput =
    currentArtifact?.codeOrTerminal ||
    previewHtml ||
    currentArtifact?.summary ||
    '';

  const containerClass = floating
    ? 'fixed inset-3 md:inset-8 lg:inset-12 z-40 rounded-2xl flex flex-col bg-[#060a14]/97 border border-sky-400/30 shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-xl'
    : 'fixed inset-0 md:static md:inset-auto z-30 w-full md:w-[54vw] lg:w-[52vw] md:max-w-[840px] shrink-0 h-full flex flex-col bg-[#060a14]/96 border-l border-white/12 shadow-2xl';

  return (
    <aside
      aria-label="Terminal flutuante e estúdio do Jhon"
      className={containerClass}
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10">
        <div className="min-w-0 flex-1 flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_#38bdf8] shrink-0" />
          <h2 className="text-sm font-semibold text-slate-100 truncate">
            {activeSite?.title ||
              currentArtifact?.title ||
              `Terminal de ${platformConfig.robotName}`}
          </h2>
          {isPackageUnlocked ? (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-medium text-emerald-200 shrink-0">
              Pacote Liberado
            </span>
          ) : user && user.emailVerified && userProfile ? (
            <button
              type="button"
              onClick={() => onOpenPaywall('package_locked')}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-medium text-amber-200 shrink-0 transition-colors"
              title="Clique para liberar pacote completo via WhatsApp ou senha"
            >
              <Lock className="w-3 h-3" aria-hidden="true" />
              <span>
                Tarefas: {searchesUsed}/{platformConfig.maxFreeSearches}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (onOpenLoginModal ? onOpenLoginModal() : onConnectGoogle())}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-medium text-sky-200 shrink-0 transition-colors"
              title="Sem login seu uso fica limitado a 80%. Faça login com e-mail para liberar 100%"
            >
              <LogIn className="w-3 h-3" aria-hidden="true" />
              <span>
                Uso (80%): {searchesUsed}/{Math.max(1, Math.floor((platformConfig.maxFreeSearches || 50) * 0.8))}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeSite && (
            <a
              href={buildShareUrl(activeSite.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-medium text-sky-100 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nova aba</span>
            </a>
          )}

          {!activeSite && previewBlobUrl && activeTab === 'preview' && (
            <a
              href={previewBlobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nova aba</span>
            </a>
          )}

          <PWAInstallButton
            pwaInstall={pwaInstall}
            isRegistered={Boolean(user && user.emailVerified && userProfile)}
            variant="header"
          />

          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Trocar conta ou sair"
              title={user.email ? `Conectado: ${user.email}` : 'Sair'}
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-white/6 hover:bg-white/14 border border-white/10 text-xs text-slate-300 hover:text-white transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (onOpenLoginModal ? onOpenLoginModal() : onConnectGoogle())}
              aria-label="Entrar com e-mail para liberar 100%"
              title="Fazer login com e-mail para ter 100% de uso na plataforma"
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-medium text-sky-100 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Entrar 100%</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleFloating}
            aria-label={floating ? 'Acoplar ao lado' : 'Modo terminal flutuante'}
            title={floating ? 'Acoplar ao lado' : 'Modo terminal flutuante'}
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/6 hover:bg-white/14 border border-white/10 text-slate-300 hover:text-white transition-colors"
          >
            {floating ? (
              <PanelRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel"
            className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/6 hover:bg-white/14 border border-white/10 text-slate-300 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex items-center gap-1 px-3 py-2 border-b border-white/8 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-white/6'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        {onOpenMedia && (
          <>
            <button
              type="button"
              onClick={() => onOpenMedia('tv')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-medium text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 transition-colors whitespace-nowrap shrink-0"
            >
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
              <span>TV & Rádio</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenMedia('tourism')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-medium text-sky-200 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 transition-colors whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pontos Turísticos</span>
            </button>
          </>
        )}
      </div>

      {/* Workspace Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {/* ABA DE RESPOSTA AUTOMÁTICA */}
        {activeTab === 'response' && (
          <div className="space-y-4">
            {(() => {
              const latestRobotMsg = [...messages]
                .reverse()
                .find((m) => m.role === 'robot');
              const latestUserMsg = [...messages]
                .reverse()
                .find((m) => m.role === 'user');
              const formatSec = (ms?: number) =>
                typeof ms === 'number' && ms > 0
                  ? `${(ms / 1000).toFixed(2).replace('.', ',')}s`
                  : null;
              const qTime = formatSec(latestUserMsg?.durationMs);
              const rTime = formatSec(latestRobotMsg?.durationMs);
              return (
                <div className="rounded-2xl border border-sky-400/35 bg-gradient-to-br from-[#0b152b] to-[#070c18] p-4 space-y-3 shadow-lg">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-200">
                        Resposta de {platformConfig.robotName}
                      </h3>
                      {rTime && (
                        <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/35 text-[11px] font-medium text-sky-200">
                          Processado em {rTime}
                        </span>
                      )}
                    </div>
                    {latestRobotMsg && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSpeakFeedback(latestRobotMsg.text)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-xs text-sky-100"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Ouvir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(latestRobotMsg.text)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                        >
                          {copied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copied ? 'Copiado' : 'Copiar'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isThinking}
                          onClick={() =>
                            onSendTextCommand(
                              `Crie uma página interativa completa e gere o link com painel editável sobre: ${
                                latestUserMsg?.text || latestRobotMsg.text
                              }`,
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs text-emerald-100"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Gerar Link Disso</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {latestUserMsg && (
                    <div className="rounded-xl bg-white/4 border border-white/8 px-3 py-2 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-slate-400 font-medium">Você perguntou: </span>
                        {latestUserMsg.text}
                      </div>
                      {qTime && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-[11px] font-medium text-emerald-200 shrink-0">
                          Pergunta: {qTime}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-sm sm:text-base leading-relaxed text-white whitespace-pre-wrap">
                    {latestRobotMsg?.text ||
                      `Olá! Sou o ${platformConfig.robotName}. Fale pelo microfone ou digite abaixo para receber sua resposta instantânea aqui.`}
                  </div>

                  {(activeSite || previewHtml) && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onChangeTab('preview')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs text-sky-100"
                      >
                        <MonitorPlay className="w-3.5 h-3.5" />
                        <span>Abrir Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeTab('admin')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-xs text-emerald-100"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Configurar Link na Dashboard</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {messages.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-400">
                  Histórico da Conversa ({messages.length})
                </h4>
                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {[...messages].reverse().map((msg) => {
                    const durLabel =
                      typeof msg.durationMs === 'number' && msg.durationMs > 0
                        ? `${(msg.durationMs / 1000).toFixed(2).replace('.', ',')}s`
                        : null;
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed border ${
                          msg.role === 'user'
                            ? 'bg-white/5 border-white/10 text-slate-200'
                            : 'bg-sky-500/10 border-sky-400/20 text-sky-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-0.5">
                          <span>
                            {msg.role === 'user' ? 'Você' : platformConfig.robotName}
                          </span>
                          {durLabel && (
                            <span
                              className={
                                msg.role === 'user'
                                  ? 'text-emerald-300'
                                  : 'text-sky-300'
                              }
                            >
                              {msg.role === 'user'
                                ? `Duração da pergunta: ${durLabel}`
                                : `Respondido em ${durLabel}`}
                            </span>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {onOpenMedia && (
              <FloatingTvShowcaseWidget
                variant="embedded"
                onSelectChannel={(mode, query) => onOpenMedia(mode, query)}
                onToggleFloatingRequest={onShowFloatingTv}
              />
            )}
          </div>
        )}

        {/* PREVIEW, GPS AO VIVO & GOOGLE FOTOS DE CIDADES */}
        {activeTab === 'preview' && (
          <div className="h-full flex flex-col gap-3">
            {/* Preview Sub-Mode Switcher */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#070d1c] p-1.5">
              <button
                type="button"
                onClick={() => onChangePreviewSubMode('site')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  previewSubMode === 'site'
                    ? 'bg-sky-500/25 border border-sky-400/45 text-sky-100'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MonitorPlay className="w-3.5 h-3.5" />
                <span>Projeto / Site</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePreviewSubMode('gps')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  previewSubMode === 'gps'
                    ? 'bg-emerald-500/25 border border-emerald-400/45 text-emerald-100'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>GPS Ao Vivo</span>
              </button>
              <button
                type="button"
                onClick={() => onChangePreviewSubMode('photos')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  previewSubMode === 'photos'
                    ? 'bg-sky-500/25 border border-sky-400/45 text-sky-100'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Fotos Google (Cidades)</span>
              </button>
            </div>

            {previewSubMode === 'gps' || previewSubMode === 'photos' ? (
              <GpsMapPreview
                mapsApiKey={mapsApiKey}
                mapsQuotaExceeded={mapsQuotaExceeded}
                viewMode={previewSubMode}
                citySearch={citySearch}
                userLocation={userLocation}
                onUpdateUserLocation={onUpdateUserLocation}
                onUpdateCitySearch={onUpdateCitySearch}
                onBeforePlaceSearch={onConsumeSearch}
              />
            ) : previewHtml ? (
              <>
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-2.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {activeSite ? (
                      <>
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                          <input
                            type="text"
                            readOnly
                            value={buildShareUrl(activeSite.id)}
                            className="flex-1 min-w-0 bg-transparent font-mono text-xs text-sky-200 focus:outline-none"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                buildShareUrl(activeSite.id),
                                activeSite.id,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-xs text-slate-200"
                          >
                            {copiedLinkId === activeSite.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedLinkId === activeSite.id
                                ? 'Copiado'
                                : 'Copiar Link'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickConfigOpen((q) => !q)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs text-emerald-100"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>
                              {quickConfigOpen
                                ? 'Ocultar Painel'
                                : 'Configurar Pedido'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeTab('admin')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs text-sky-100"
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                            <span>Dashboard Completa</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="w-full flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-slate-300">
                          Gere um link permanente com painel de edição na dashboard:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onChangeTab('admin')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/15 text-xs text-slate-200"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>Configurar na Dashboard</span>
                          </button>
                          <button
                            type="button"
                            onClick={handlePublishCurrentPreview}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/45 text-xs font-medium text-white"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Gerar Link & Salvar</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {quickConfigOpen && (
                    <div className="pt-2.5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={adminDraft.businessName}
                        onChange={(e) =>
                          setAdminDraft((d) => ({
                            ...d,
                            businessName: e.target.value,
                          }))
                        }
                        placeholder="Nome do projeto"
                        className="h-8 px-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={adminDraft.headline}
                        onChange={(e) =>
                          setAdminDraft((d) => ({
                            ...d,
                            headline: e.target.value,
                          }))
                        }
                        placeholder="Título principal"
                        className="h-8 px-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={adminDraft.primaryColor}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              primaryColor: e.target.value,
                            }))
                          }
                          className="w-8 h-8 rounded bg-transparent border border-white/15 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={adminDraft.contactInfo}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              contactInfo: e.target.value,
                            }))
                          }
                          placeholder="Contato / WhatsApp"
                          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={adminSaving}
                        onClick={handleSaveAdminChanges}
                        className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{adminSaving ? 'Aplicando...' : 'Aplicar no Link'}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex-1 min-h-[380px] rounded-xl overflow-hidden border border-white/12 bg-white">
                  <iframe
                    title={activeSite?.title || currentArtifact?.title || 'Preview'}
                    srcDoc={previewHtml}
                    sandbox="allow-scripts"
                    className="w-full h-full border-0"
                  />
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-10">
                <p className="text-sm text-slate-300 max-w-md">
                  Peça a Jhon para criar um site, PDV, mostrar fotos de uma cidade no Google, abrir o GPS ou escolha um modelo pronto.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeTab('templates')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/40 text-xs font-medium text-white"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Modelos & 10 mil+ Opções</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangePreviewSubMode('gps')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-100"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>Abrir GPS Ao Vivo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangePreviewSubMode('photos')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-medium text-slate-200"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Buscar Fotos de Cidades</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TEMPLATES & 10,000+ MANAGEMENT OPTIONS TAB */}
        {activeTab === 'templates' && (
          <div className="space-y-6">
            {!isPackageUnlocked && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pacote de Gerenciamento & Bancos Bloqueado</span>
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Para liberar as {TOTAL_MANAGEMENT_COMBINATIONS.toLocaleString('pt-BR')} opções e pesquisas ilimitadas, faça o pagamento via PIX (<strong className="text-white">{platformConfig.pixBank}</strong> • CPF <strong className="font-mono text-white">{platformConfig.pixKey}</strong>) e envie no WhatsApp{' '}
                    <strong className="text-emerald-300">{platformConfig.adminWhatsapp}</strong> ({platformConfig.adminOwnerName}). O administrador enviará a senha pelo WhatsApp cadastrado.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPaywall('package_locked')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  Liberar Pacote / Digitar Senha
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Modelos de Sites & Sistemas Prontos
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Clique para abrir em preview ao vivo, gerar link em nova aba e editar no Admin.
                </p>
              </div>
              <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-400/30 text-sky-200">
                {TOTAL_MANAGEMENT_COMBINATIONS.toLocaleString('pt-BR')} opções gerenciais
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Todos', 'PDV & Vendas', 'RH & Ponto', 'Folha & Fiscal', 'Sites & Lojas', 'Operacional'].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTemplateCatFilter(cat)}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                      templateCatFilter === cat
                        ? 'bg-sky-500/25 border-sky-400/45 text-sky-100'
                        : 'bg-white/4 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ),
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SITE_TEMPLATES.filter(
                (t) =>
                  templateCatFilter === 'Todos' ||
                  t.category === templateCatFilter,
              ).map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-white/10 bg-[#0b1120] p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-sky-300">
                        {tpl.badge}
                      </span>
                      <span className="text-xs text-slate-500">
                        {tpl.category}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-white">
                      {tpl.name}
                    </h4>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunchTemplate(tpl)}
                    className="w-full py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/32 border border-sky-400/35 text-xs font-medium text-sky-100 transition-colors"
                  >
                    Gerar Sistema & Link
                  </button>
                </div>
              ))}
            </div>

            {/* Parametric 10,000+ Management Matrix Builder */}
            <div className="rounded-xl border border-sky-400/25 bg-[#09101f] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Construtor Modular ({TOTAL_MANAGEMENT_COMBINATIONS.toLocaleString('pt-BR')} combinações)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Combine setor, tema e módulos de PDV, Fechamento de Horário, Folha, Estoque e Financeiro.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleBuildCustomSystem}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/45 text-xs font-medium text-emerald-100 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Gerar & Abrir Link ({selectedModuleIds.length})</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Nome da Empresa
                  </label>
                  <input
                    type="text"
                    value={customBusinessName}
                    onChange={(e) => setCustomBusinessName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Setor ({SECTOR_TEMPLATES.length})
                  </label>
                  <select
                    value={selectedSector}
                    onChange={(e) => setSelectedSector(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                  >
                    {SECTOR_TEMPLATES.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Tema Visual
                  </label>
                  <select
                    value={selectedThemeColor}
                    onChange={(e) => setSelectedThemeColor(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                  >
                    {VISUAL_THEMES.map((th) => (
                      <option key={th.id} value={th.color}>
                        {th.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                  placeholder="Filtrar entre 96 módulos (ex: hora extra, INSS, PIX, sangria, holerite, DRE)..."
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white placeholder:text-slate-500"
                />
              </div>

              <div className="max-h-[260px] overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {filteredModules.map((mod) => {
                  const checked = selectedModuleIds.includes(mod.id);
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() =>
                        setSelectedModuleIds((prev) =>
                          prev.includes(mod.id)
                            ? prev.filter((id) => id !== mod.id)
                            : [...prev, mod.id],
                        )
                      }
                      className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-colors flex items-center justify-between gap-2 ${
                        checked
                          ? 'bg-sky-500/20 border-sky-400/45 text-sky-100'
                          : 'bg-white/3 border-white/8 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span className="truncate">{mod.label}</span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {mod.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* DASHBOARD DE CONFIGURAÇÃO DE TODOS OS LINKS GERADOS */}
        {activeTab === 'admin' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Dashboard de Configuração do Link Gerado
                </h3>
                <p className="text-xs text-slate-400">
                  Configure e edite tudo o que você pediu para o link: título, textos da página, botões, cores, módulos ou código HTML.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {(adminHtmlDraft || previewHtml) && (
                  <button
                    type="button"
                    onClick={handleDownloadSiteHtml}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Baixar HTML</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAdminRawMode((r) => !r)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{adminRawMode ? 'Editor Visual' : 'Editar HTML Puro'}</span>
                </button>
              </div>
            </div>

            {activeSite && (
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Globe className="w-4 h-4 text-emerald-300 shrink-0" />
                  <input
                    type="text"
                    readOnly
                    value={buildShareUrl(activeSite.id)}
                    className="flex-1 min-w-0 bg-transparent font-mono text-xs text-emerald-100 focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyText(buildShareUrl(activeSite.id), activeSite.id)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/16 text-xs text-white"
                  >
                    {copiedLinkId === activeSite.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedLinkId === activeSite.id ? 'Copiado' : 'Copiar Link'}
                    </span>
                  </button>
                  <a
                    href={buildShareUrl(activeSite.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 text-xs text-sky-100"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir</span>
                  </a>
                </div>
              </div>
            )}

            {publishedSites.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-xs text-slate-400">
                  Selecione um Link Gerado para Configurar ({publishedSites.length})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {publishedSites.map((site) => (
                    <div
                      key={site.id}
                      className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg border text-xs ${
                        site.id === activeSiteId
                          ? 'bg-sky-500/22 border-sky-400/50 text-sky-100'
                          : 'bg-[#0b1120] border-white/10 text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPublishedSite(site, 'admin')}
                        className="truncate max-w-[160px]"
                      >
                        {site.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePublishedSite(site.id)}
                        aria-label={`Excluir ${site.title}`}
                        className="p-1 text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pedir alteração via Jhon diretamente na Dashboard do Link */}
            {(adminHtmlDraft || previewHtml) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const txt = linkPromptEdit.trim();
                  if (!txt || isThinking) return;
                  setLinkPromptEdit('');
                  onSendTextCommand(
                    `Atualize e recrie o projeto "${
                      adminDraft.businessName || activeSite?.title || 'Link Atual'
                    }" aplicando estas alterações pedidas na dashboard: ${txt}`,
                  );
                }}
                className="rounded-xl border border-sky-400/30 bg-[#081226] p-3 space-y-2"
              >
                <label className="flex items-center gap-1.5 text-xs font-medium text-sky-200">
                  <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                  <span>Alterar o que foi pedido por comando de IA neste link</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={linkPromptEdit}
                    onChange={(e) => setLinkPromptEdit(e.target.value)}
                    placeholder="Ex: Mude os preços, adicione formulário de WhatsApp ou troque o layout..."
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={isThinking || !linkPromptEdit.trim()}
                    className="h-9 px-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 text-xs font-semibold shrink-0"
                  >
                    Aplicar IA
                  </button>
                </div>
              </form>
            )}

            {!adminRawMode ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Nome da Empresa / Projeto
                      </label>
                      <input
                        type="text"
                        value={adminDraft.businessName}
                        onChange={(e) =>
                          setAdminDraft((d) => ({
                            ...d,
                            businessName: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Cor Principal
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={adminDraft.primaryColor}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              primaryColor: e.target.value,
                            }))
                          }
                          className="w-10 h-9 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={adminDraft.primaryColor}
                          onChange={(e) =>
                            setAdminDraft((d) => ({
                              ...d,
                              primaryColor: e.target.value,
                            }))
                          }
                          className="flex-1 h-9 px-3 rounded-lg bg-[#050811] border border-white/12 font-mono text-xs text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Título Principal (Headline)
                    </label>
                    <input
                      type="text"
                      value={adminDraft.headline}
                      onChange={(e) =>
                        setAdminDraft((d) => ({ ...d, headline: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Subtítulo / Descrição do Pedido
                    </label>
                    <textarea
                      rows={2}
                      value={adminDraft.subheadline}
                      onChange={(e) =>
                        setAdminDraft((d) => ({
                          ...d,
                          subheadline: e.target.value,
                        }))
                      }
                      className="w-full p-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Contato / WhatsApp no Topo
                      </label>
                      <input
                        type="text"
                        value={adminDraft.contactInfo}
                        onChange={(e) =>
                          setAdminDraft((d) => ({
                            ...d,
                            contactInfo: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Rodapé (Footer)
                      </label>
                      <input
                        type="text"
                        value={adminDraft.footerText}
                        onChange={(e) =>
                          setAdminDraft((d) => ({
                            ...d,
                            footerText: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Módulos / Opções Ativas (separados por vírgula)
                    </label>
                    <input
                      type="text"
                      value={adminDraft.modules.join(', ')}
                      onChange={(e) =>
                        setAdminDraft((d) => ({
                          ...d,
                          modules: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                    />
                  </div>
                </div>

                {editableFields.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-3">
                    <div>
                      <h4 className="text-xs font-semibold text-white">
                        Conteúdo & Blocos Detectados do Seu Pedido ({editableFields.length})
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Edite textos, títulos, botões e descrições geradas na página e clique em Salvar & Atualizar Link.
                      </p>
                    </div>
                    <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                      {editableFields.map((fld) => (
                        <div key={fld.id} className="space-y-1">
                          <label className="block text-[11px] text-slate-400">
                            {fld.label}
                          </label>
                          <input
                            type="text"
                            value={fld.currentText}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditableFields((prev) =>
                                prev.map((item) =>
                                  item.id === fld.id
                                    ? { ...item, currentText: val }
                                    : item,
                                ),
                              );
                            }}
                            className="w-full h-8 px-2.5 rounded-lg bg-[#050811] border border-white/12 text-xs text-white"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <textarea
                rows={16}
                value={adminHtmlDraft}
                onChange={(e) => setAdminHtmlDraft(e.target.value)}
                className="w-full p-3 rounded-xl bg-[#04070e] border border-white/12 font-mono text-xs text-sky-100"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-emerald-300">
                {adminSavedMsg || ''}
              </div>
              <div className="flex items-center gap-2">
                {activeSite && (
                  <a
                    href={buildShareUrl(activeSite.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir Link</span>
                  </a>
                )}
                <button
                  type="button"
                  disabled={adminSaving || (!adminHtmlDraft && !previewHtml)}
                  onClick={handleSaveAdminChanges}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-40 border border-sky-400/45 text-xs font-medium text-white"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {adminSaving ? 'Salvando...' : 'Salvar & Atualizar Link'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PHOTO & VIDEO STUDIO TAB */}
        {activeTab === 'studio' && (
          <MediaStudio
            media={uploadedMedia}
            onRequestUpload={onRequestUpload}
            onRobotAnalysisFeedback={onSpeakFeedback}
          />
        )}

        {/* TERMINAL TAB */}
        {activeTab === 'terminal' && (
          <div className="h-full flex flex-col rounded-xl border border-white/12 bg-[#04070e] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-white/4">
              <span className="font-mono text-xs text-slate-400">
                {currentArtifact?.title || 'jhon-terminal'}
              </span>
              {terminalOutput && (
                <button
                  type="button"
                  onClick={() => handleCopyText(terminalOutput)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <pre className="flex-1 p-4 overflow-auto font-mono text-xs leading-relaxed text-sky-100 whitespace-pre-wrap break-words">
              {terminalOutput || 'Nenhuma saída de terminal gerada ainda.'}
            </pre>
          </div>
        )}

        {/* LINKS TAB */}
        {activeTab === 'links' && (
          <div className="space-y-4">
            {publishedSites.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-400">
                  Links Gerados ({publishedSites.length})
                </h3>
                {publishedSites.map((site) => {
                  const shareUrl = buildShareUrl(site.id);
                  return (
                    <div
                      key={site.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b1120] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-sky-200 truncate">
                          {site.title}
                        </p>
                        <p className="font-mono text-xs text-slate-400 truncate">
                          {shareUrl}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectPublishedSite(site, 'admin')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-xs text-emerald-100"
                          title="Configurar e editar este link na Dashboard"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Configurar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(shareUrl, site.id)}
                          className="p-2 rounded-lg bg-white/6 hover:bg-white/12 text-slate-300"
                          aria-label="Copiar link"
                        >
                          {copiedLinkId === site.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200"
                          aria-label="Abrir em nova aba"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {currentArtifact?.summary && (
              <div className="rounded-xl border border-white/10 bg-white/4 p-4 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
                {currentArtifact.summary}
              </div>
            )}

            {currentArtifact?.links && currentArtifact.links.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-400">
                  Links da Pesquisa
                </h3>
                {currentArtifact.links.map((link) => (
                  <a
                    key={link.uri}
                    href={link.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b1120] hover:border-sky-400/40 hover:bg-[#0f172a] px-4 py-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-sky-200 truncate">
                        {link.title}
                      </p>
                      <p className="font-mono text-xs text-slate-400 truncate mt-0.5">
                        {link.uri}
                      </p>
                    </div>
                    <ExternalLink
                      className="w-4 h-4 text-slate-400 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
            ) : (
              publishedSites.length === 0 && (
                <p className="text-sm text-slate-400">
                  Nenhum link gerado ou pesquisado ainda.
                </p>
              )
            )}
          </div>
        )}

        {/* SUMMARY DOCUMENT TAB */}
        {activeTab === 'document' && (
          <div className="rounded-xl border border-white/10 bg-white/4 p-4 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
            {currentArtifact?.summary || 'Nenhum conteúdo disponível.'}
          </div>
        )}

        {/* JHON MEMORY & BACKUP TAB (PASSWORD LOCKED: SERVER PASSCODE OR PERSONAL PIN) */}
        {activeTab === 'memory' && (
          <div className="space-y-5">
            <PWAInstallButton
              pwaInstall={pwaInstall}
              isRegistered={Boolean(user && user.emailVerified && userProfile)}
              variant="panel-card"
            />
            {changingPin && bankUnlocked ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBankPinError(null);
                  if (bankPinInput.trim().length < 3) {
                    setBankPinError('A senha deve ter pelo menos 3 caracteres.');
                    return;
                  }
                  if (bankPinInput !== bankPinConfirm) {
                    setBankPinError('As senhas digitadas não conferem.');
                    return;
                  }
                  setBankPinBusy(true);
                  try {
                    const { hash, salt } = await hashBankPassword(bankPinInput.trim());
                    try {
                      localStorage.setItem(localLockKey, JSON.stringify({ hash, salt }));
                    } catch {
                      // Ignore storage error
                    }
                    await onSaveBankLock(hash, salt);
                    setBankUnlocked(true);
                    setChangingPin(false);
                    setBankPinInput('');
                    setBankPinConfirm('');
                  } finally {
                    setBankPinBusy(false);
                  }
                }}
                className="rounded-2xl border border-sky-400/30 bg-[#0b1326] p-5 max-w-md mx-auto space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Alterar Senha Pessoal do Banco
                    </h3>
                    <p className="text-xs text-slate-400">
                      Defina uma senha pessoal adicional para o seu Banco {platformConfig.robotName}.
                    </p>
                  </div>
                </div>

                {bankPinError && (
                  <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-lg px-3 py-2">
                    {bankPinError}
                  </p>
                )}

                <div className="space-y-2.5">
                  <input
                    type="password"
                    required
                    value={bankPinInput}
                    onChange={(e) => setBankPinInput(e.target.value)}
                    placeholder="Nova senha pessoal"
                    className="w-full h-10 px-3 rounded-lg bg-[#050811] border border-white/15 text-sm text-white"
                  />
                  <input
                    type="password"
                    required
                    value={bankPinConfirm}
                    onChange={(e) => setBankPinConfirm(e.target.value)}
                    placeholder="Confirmar nova senha"
                    className="w-full h-10 px-3 rounded-lg bg-[#050811] border border-white/15 text-sm text-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={bankPinBusy}
                    className="flex-1 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold"
                  >
                    {bankPinBusy ? 'Salvando...' : 'Salvar Senha'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setChangingPin(false);
                      setBankPinError(null);
                    }}
                    className="h-10 px-3 rounded-xl bg-white/8 text-xs text-slate-300"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            ) : !bankUnlocked ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBankPinError(null);
                  const candidate = bankPinInput.trim();
                  if (!candidate) return;
                  setBankPinBusy(true);
                  try {
                    const serverRes = await verifyPasscodeOnServer('bank', candidate);
                    let ok = serverRes.ok;
                    if (!ok && storedLock) {
                      ok = await verifyBankPassword(
                        candidate,
                        storedLock.salt,
                        storedLock.hash,
                      );
                    }
                    if (!ok) {
                      setBankPinError('Senha incorreta para o Banco Jhon. Tente novamente.');
                      return;
                    }
                    setBankUnlocked(true);
                    setBankPinInput('');
                  } catch {
                    setBankPinError('Erro ao verificar senha do banco.');
                  } finally {
                    setBankPinBusy(false);
                  }
                }}
                className="rounded-2xl border border-amber-400/35 bg-[#0b1326] p-6 max-w-md mx-auto space-y-4 text-center"
              >
                <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-300">
                  <Lock className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Tela de Bloqueio • Banco {platformConfig.robotName}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Digite a senha de acesso do Banco {platformConfig.robotName} ou a senha de Administrador para visualizar conversas, arquivos e backups.
                  </p>
                </div>

                {bankPinError && (
                  <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-lg px-3 py-2">
                    {bankPinError}
                  </p>
                )}

                <input
                  type="password"
                  required
                  value={bankPinInput}
                  onChange={(e) => setBankPinInput(e.target.value)}
                  placeholder="Digite a senha do Banco Jhon..."
                  className="w-full h-10 px-3 rounded-lg bg-[#050811] border border-white/15 text-sm text-white text-center"
                />

                <button
                  type="submit"
                  disabled={bankPinBusy || !bankPinInput.trim()}
                  className="w-full h-10 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Unlock className="w-4 h-4" />
                  <span>{bankPinBusy ? 'Verificando...' : 'Desbloquear Banco Jhon'}</span>
                </button>

                {adminUnlocked && (
                  <button
                    type="button"
                    onClick={() => setBankUnlocked(true)}
                    className="w-full h-9 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-sky-200"
                  >
                    Entrar como Administrador ({platformConfig.adminOwnerName})
                  </button>
                )}

                {!isPackageUnlocked && (
                  <div className="pt-3 border-t border-white/10 text-xs text-slate-400 space-y-2">
                    <p>
                      Não tem senha? Pagamento via PIX (<strong className="text-slate-200">{platformConfig.pixBank}</strong>, CPF <strong className="font-mono text-sky-200">{platformConfig.pixKey}</strong>) e envie no WhatsApp{' '}
                      <strong className="text-emerald-300">{platformConfig.adminWhatsapp}</strong>. O administrador enviará a senha pelo WhatsApp cadastrado.
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenPaywall('package_locked')}
                      className="text-sky-300 underline hover:text-sky-200"
                    >
                      Solicitar liberação / inserir senha recebida
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <>
                <div className="rounded-xl border border-sky-400/25 bg-[#0b1326] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <span>Mente do Jhon • Banco Desbloqueado</span>
                      </h3>
                      <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                        gemini-4-hydrogen ⇄ gemini-3.1-flash-lite · gemini-3.5-transcribe · gemini-3.8-flash-lite-tts
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBankUnlocked(false)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs text-amber-100"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Bloquear</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBankPinInput('');
                          setBankPinConfirm('');
                          setChangingPin(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Alterar Senha</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportBackup}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Backup JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => backupInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Restaurar</span>
                      </button>
                      <input
                        ref={backupInputRef}
                        type="file"
                        accept="application/json"
                        onChange={handleImportBackup}
                        className="hidden"
                      />
                    </div>
                  </div>
                </div>

                {/* 105,600+ Q&A Backup Knowledge Base Card */}
                <div className="rounded-xl border border-emerald-400/30 bg-[#081320] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                        <Database className="w-4 h-4 text-emerald-400" />
                        <span>
                          Banco de Pesquisas & Backup (
                          {(apiRouterStatus?.totalIndexedCount ?? 105600).toLocaleString('pt-BR')}{' '}
                          Perguntas e Respostas)
                        </span>
                      </h4>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Pesquisas salvas no arquivo: {apiRouterStatus?.learnedEntriesCount ?? 0} · Regras admin:{' '}
                        {apiRouterStatus?.customEntriesCount ?? 0}
                      </p>
                    </div>
                    <a
                      href="/api/robot/kb?action=backup100k"
                      download
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-100"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Baixar Backup 100k (.NDJSON)</span>
                    </a>
                  </div>
                </div>

                {!user && (
                  <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-slate-200 leading-relaxed">
                      Sem login seu uso fica limitado a 80%. Faça login com e-mail e conclua o cadastro para liberar 100% de uso na plataforma e salvar sua memória na nuvem.
                    </p>
                    <button
                      type="button"
                      onClick={() => (onOpenLoginModal ? onOpenLoginModal() : onConnectGoogle())}
                      className="px-3.5 py-2 min-h-[38px] rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/40 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
                    >
                      Entrar com E-mail (100%)
                    </button>
                  </div>
                )}

                {artifacts.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-400">
                      Criações salvas ({artifacts.length})
                    </h3>
                    <div className="space-y-2">
                      {artifacts.map((art) => (
                        <div
                          key={art.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b1120] px-3.5 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectArtifact(art)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="text-sm font-medium text-slate-100 truncate">
                              {art.title}
                            </p>
                            <p className="text-xs text-slate-400 truncate mt-0.5">
                              {art.mode} ·{' '}
                              {new Date(art.createdAtMs).toLocaleString('pt-BR')}
                            </p>
                          </button>
                          {user && (
                            <button
                              type="button"
                              onClick={() => onDeleteArtifact(art.id)}
                              aria-label={`Excluir ${art.title}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors shrink-0"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-400">
                    Conversas com Jhon ({messages.length})
                  </h3>
                  {messages.length === 0 ? (
                    <p className="text-sm text-slate-400">
                      Ainda não há conversas registradas. Fale pelo microfone para conversar com Jhon.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {messages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border ${
                            msg.role === 'user'
                              ? 'bg-white/6 border-white/10 text-slate-100'
                              : 'bg-sky-500/10 border-sky-400/20 text-sky-100'
                          }`}
                        >
                          <span className="block text-xs text-slate-400 mb-1">
                            {msg.role === 'user' ? 'Você' : 'Jhon'}
                          </span>
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Auxiliary Copy of Jhon Docked Inside Workspace Panel */}
      <MiniRobotAssistant
        profile={userProfile}
        tasks={tasks}
        isThinking={isThinking}
        onCreateTask={onCreateTask}
        onUpdateTask={onUpdateTask}
        onDeleteTask={onDeleteTask}
        onRedirect={(tab, subMode) => {
          onChangeTab(tab);
          if (subMode) {
            onChangePreviewSubMode(subMode);
          }
        }}
        onAskJhon={onSendTextCommand}
      />

      {/* Quick Text Refinement Bar inside Drawer */}
      <form
        onSubmit={handleSubmit}
        className="px-4 py-3 border-t border-white/10 bg-[#050811] flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Converse com Jhon ou peça alteração/criação..."
          className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-white/6 border border-white/12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
        />
        <button
          type="submit"
          disabled={isThinking || !draft.trim()}
          aria-label="Enviar comando"
          className="w-10 h-10 rounded-lg flex items-center justify-center bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-40 border border-sky-400/40 text-sky-100 transition-colors shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}
