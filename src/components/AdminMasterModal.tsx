import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Ban,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FolderArchive,
  Globe,
  KeyRound,
  Lock,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  adminUpdatePlatformUser,
  generateAccessCodePlaintext,
  hashBankPassword,
  isOwnerAdminEmail,
  savePlatformConfigToDb,
  subscribeAllPlatformUsersAdmin,
  subscribeAllPublishedSitesAdmin,
  verifyPasscodeOnServer,
} from '../lib/robotMemory';
import type {
  CosmicPaletteId,
  ExpressionMode,
  PlatformConfig,
  PlatformUser,
  PublishedSite,
} from '../types/hologram';

interface AdminMasterModalProps {
  open: boolean;
  user: User | null;
  platformConfig: PlatformConfig;
  adminUnlocked: boolean;
  adminToken: string | null;
  onAdminUnlocked: (token: string) => void;
  onAdminLock: () => void;
  onClose: () => void;
  onUpdateLocalConfig: (cfg: PlatformConfig) => void;
  onEditSiteInAdmin: (site: PublishedSite) => void;
  onDeleteSite: (siteId: string) => Promise<void>;
}

type AdminSectionTab = 'users' | 'robot' | 'sites' | 'vercel';

interface SystemDirectoryFile {
  path: string;
  size: number;
  updatedAtMs: number;
  category: 'config' | 'frontend' | 'api' | 'firebase';
}

interface SystemManifest {
  generatedAt: string;
  totalFiles: number;
  totalBytes: number;
  vercelReady: boolean;
  vercelConfig: {
    framework: string;
    buildCommand: string;
    outputDirectory: string;
    functionsPattern: string;
  };
  envVarsNeeded: Array<{
    name: string;
    description: string;
    required: boolean;
  }>;
  files: SystemDirectoryFile[];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatWhatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '');
  const full = digits.startsWith('55') ? digits : `55${digits}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export function AdminMasterModal({
  open,
  user,
  platformConfig,
  adminUnlocked,
  adminToken,
  onAdminUnlocked,
  onAdminLock,
  onClose,
  onUpdateLocalConfig,
  onEditSiteInAdmin,
  onDeleteSite,
}: AdminMasterModalProps) {
  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [section, setSection] = useState<AdminSectionTab>('users');
  const [allUsers, setAllUsers] = useState<PlatformUser[]>([]);
  const [allSites, setAllSites] = useState<PublishedSite[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [generatedCodes, setGeneratedCodes] = useState<Record<string, string>>(
    {},
  );
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  const [cfgDraft, setCfgDraft] = useState<PlatformConfig>(platformConfig);
  const [savingCfg, setSavingCfg] = useState(false);
  const [cfgSavedMsg, setCfgSavedMsg] = useState<string | null>(null);

  // System Directory & Vercel Export State
  const [manifest, setManifest] = useState<SystemManifest | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(false);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [fileCatFilter, setFileCatFilter] = useState<
    'all' | 'config' | 'frontend' | 'api' | 'firebase'
  >('all');
  const [previewedFile, setPreviewedFile] = useState<{
    path: string;
    content: string;
  } | null>(null);

  const isCloudOwner = isOwnerAdminEmail(user?.email);

  useEffect(() => {
    setCfgDraft(platformConfig);
  }, [platformConfig]);

  useEffect(() => {
    if (!open || !adminUnlocked || !isCloudOwner) return;
    const unsubUsers = subscribeAllPlatformUsersAdmin(
      (list) => setAllUsers(list),
      (err) => console.error('Admin users sync error:', err),
    );
    const unsubSites = subscribeAllPublishedSitesAdmin(
      (list) => setAllSites(list),
      (err) => console.error('Admin sites sync error:', err),
    );
    return () => {
      unsubUsers();
      unsubSites();
    };
  }, [open, adminUnlocked, isCloudOwner]);

  const refreshSystemDirectory = useCallback(async () => {
    if (!adminToken) return;
    setLoadingManifest(true);
    setManifestError(null);
    try {
      const res = await fetch('/api/admin/export?action=manifest', {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      const data = (await res.json()) as SystemManifest & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível carregar o diretório.');
      }
      setManifest(data);
    } catch (err) {
      setManifestError(
        err instanceof Error
          ? err.message
          : 'Erro ao atualizar diretório do sistema.',
      );
    } finally {
      setLoadingManifest(false);
    }
  }, [adminToken]);

  useEffect(() => {
    if (open && adminUnlocked && adminToken && section === 'vercel') {
      void refreshSystemDirectory();
    }
  }, [open, adminUnlocked, adminToken, section, refreshSystemDirectory]);

  if (!open) return null;

  const handleDownloadVercelZip = async () => {
    if (!adminToken || downloadingZip) return;
    setDownloadingZip(true);
    setManifestError(null);
    try {
      const res = await fetch('/api/admin/export?action=zip', {
        headers: {
          Authorization: `Bearer ${adminToken}`,
        },
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error || 'Falha ao gerar pacote ZIP.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jhon-ia-vercel-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setManifestError(
        err instanceof Error ? err.message : 'Erro ao baixar pacote Vercel.',
      );
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleInspectOrDownloadFile = async (
    filePath: string,
    downloadSingle: boolean,
  ) => {
    if (!adminToken) return;
    setManifestError(null);
    try {
      const res = await fetch(
        `/api/admin/export?action=file&path=${encodeURIComponent(filePath)}`,
        {
          headers: {
            Authorization: `Bearer ${adminToken}`,
          },
        },
      );
      const data = (await res.json()) as {
        path?: string;
        content?: string;
        error?: string;
      };
      if (!res.ok || !data.path || typeof data.content !== 'string') {
        throw new Error(data.error || 'Não foi possível ler o arquivo.');
      }
      if (downloadSingle) {
        const blob = new Blob([data.content], {
          type: 'text/plain;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = data.path.split('/').pop() || 'arquivo.txt';
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      } else {
        setPreviewedFile({ path: data.path, content: data.content });
      }
    } catch (err) {
      setManifestError(
        err instanceof Error ? err.message : 'Erro ao acessar arquivo.',
      );
    }
  };

  const handleVerifyAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!passInput.trim() || verifying) return;
    setVerifying(true);
    setPassError(null);
    try {
      const res = await verifyPasscodeOnServer('admin', passInput.trim());
      if (!res.ok || !res.token) {
        setPassError(res.error || 'Senha de administrador incorreta.');
        return;
      }
      setPassInput('');
      onAdminUnlocked(res.token);
    } catch {
      setPassError('Erro ao verificar senha no servidor.');
    } finally {
      setVerifying(false);
    }
  };

  const handleGenerateUserPassword = async (pu: PlatformUser) => {
    const plainCode = generateAccessCodePlaintext();
    const { hash, salt } = await hashBankPassword(plainCode);
    await adminUpdatePlatformUser(pu.userId, {
      accessCodeHash: hash,
      accessCodeSalt: salt,
    });
    setGeneratedCodes((prev) => ({ ...prev, [pu.userId]: plainCode }));
  };

  const handleCopyCode = async (uid: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedUid(uid);
      window.setTimeout(() => setCopiedUid(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveRobotAndPlatform = async (e: FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    setCfgSavedMsg(null);
    try {
      const updated: PlatformConfig = {
        ...cfgDraft,
        updatedAtMs: Date.now(),
      };
      onUpdateLocalConfig(updated);
      if (isCloudOwner) {
        await savePlatformConfigToDb(updated);
      }
      setCfgSavedMsg('Alterações aplicadas ao robô e à plataforma!');
      window.setTimeout(() => setCfgSavedMsg(null), 2800);
    } finally {
      setSavingCfg(false);
    }
  };

  const filteredUsers = allUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.phone || '').toLowerCase().includes(q)
    );
  });

  if (!adminUnlocked) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Acesso Administrador Raimundo Netto"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050d]/85 backdrop-blur-md p-4"
      >
        <form
          onSubmit={handleVerifyAdmin}
          className="w-full max-w-sm rounded-2xl border border-sky-400/35 bg-[#070d1c] p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Administrador Raimundo Netto
                </h2>
                <p className="text-xs text-slate-400">
                  Painel Geral da Plataforma
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/6 hover:bg-white/14 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {passError && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-lg px-3 py-2">
              {passError}
            </p>
          )}

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Senha do Administrador
            </label>
            <input
              type="password"
              required
              autoFocus
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              placeholder="Digite a senha master..."
              className="w-full h-10 px-3 rounded-lg bg-[#040814] border border-white/15 text-sm text-white focus:outline-none focus:border-sky-400"
            />
          </div>

          <button
            type="submit"
            disabled={verifying || !passInput.trim()}
            className="w-full h-10 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
          >
            <Unlock className="w-4 h-4" />
            <span>
              {verifying ? 'Verificando...' : 'Entrar no Painel Master'}
            </span>
          </button>
        </form>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Painel Master Raimundo Netto"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050d]/85 backdrop-blur-md p-3 sm:p-6"
    >
      <div className="w-full max-w-5xl h-[90vh] rounded-2xl border border-sky-400/35 bg-[#060a14] shadow-[0_24px_80px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-[#080e1d]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Painel Master • {platformConfig.adminOwnerName}
              </h2>
              <p className="text-xs text-slate-400">
                Controle total: usuários, bloqueios, senhas WhatsApp, pacote de gerenciamento e configurações do robô
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAdminLock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs text-amber-100"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Bloquear Admin</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar painel admin"
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/6 hover:bg-white/14 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-white/10 bg-[#070b17] overflow-x-auto">
          <button
            type="button"
            onClick={() => setSection('users')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              section === 'users'
                ? 'bg-sky-500/25 border border-sky-400/45 text-sky-100'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Usuários, Bloqueios & Liberação ({allUsers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('robot')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              section === 'robot'
                ? 'bg-sky-500/25 border border-sky-400/45 text-sky-100'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>Editar Robô & Plataforma</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('sites')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              section === 'sites'
                ? 'bg-sky-500/25 border border-sky-400/45 text-sky-100'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Todos os Sites & Sistemas ({allSites.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSection('vercel')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
              section === 'vercel'
                ? 'bg-emerald-500/25 border border-emerald-400/45 text-emerald-100'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FolderArchive className="w-3.5 h-3.5" />
            <span>Diretório & Deploy Vercel</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          {!isCloudOwner && (
            <div className="mb-4 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
              Conectado atualmente como <strong>{user?.email || 'sem login'}</strong>. Para listar e gravar alterações globais na nuvem do Firebase, faça login Google com a conta proprietária configurada. As alterações visuais do robô abaixo já se aplicam em tempo real na tela.
            </div>
          )}

          {/* USERS, BLOCKING & PACKAGE UNLOCK SECTION */}
          {section === 'users' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-white/10 bg-[#0b1120] p-3">
                  <span className="text-[11px] text-slate-400">Usuários</span>
                  <p className="text-lg font-bold text-white mt-0.5">
                    {allUsers.length}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/8 p-3">
                  <span className="text-[11px] text-emerald-300">
                    Pacote Liberado
                  </span>
                  <p className="text-lg font-bold text-emerald-200 mt-0.5">
                    {
                      allUsers.filter((u) => u.managementPackageUnlocked)
                        .length
                    }
                  </p>
                </div>
                <div className="rounded-xl border border-rose-400/20 bg-rose-500/8 p-3">
                  <span className="text-[11px] text-rose-300">Bloqueados</span>
                  <p className="text-lg font-bold text-rose-200 mt-0.5">
                    {allUsers.filter((u) => u.isBlocked).length}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-3">
                  <span className="text-[11px] text-amber-300">
                    Limite Atingido
                  </span>
                  <p className="text-lg font-bold text-amber-200 mt-0.5">
                    {
                      allUsers.filter(
                        (u) =>
                          !u.managementPackageUnlocked &&
                          u.searchCount >= platformConfig.maxFreeSearches,
                      ).length
                    }
                  </p>
                </div>
              </div>

              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filtrar usuários por nome, e-mail ou WhatsApp..."
                className="w-full h-10 px-3.5 rounded-xl bg-[#0b1120] border border-white/12 text-xs text-white placeholder:text-slate-500"
              />

              {filteredUsers.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  Nenhum usuário encontrado na lista da plataforma.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredUsers.map((pu) => {
                    const generatedPlain = generatedCodes[pu.userId];
                    const hasClientPhone = Boolean(pu.phone?.replace(/\D/g, ''));
                    return (
                      <div
                        key={pu.userId}
                        className={`rounded-xl border p-4 space-y-3 ${
                          pu.isBlocked
                            ? 'border-rose-500/40 bg-rose-950/15'
                            : 'border-white/12 bg-[#0b1120]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold text-white">
                                {pu.displayName}
                              </h3>
                              {pu.isBlocked && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-500/25 text-rose-200 border border-rose-400/40">
                                  BLOQUEADO
                                </span>
                              )}
                              {pu.managementPackageUnlocked ? (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/35">
                                  PACOTE LIBERADO
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                                  GRATUITO ({pu.searchCount}/
                                  {platformConfig.maxFreeSearches} pesquisas)
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-xs text-sky-300 truncate">
                              {pu.email}
                            </p>
                            <p className="text-xs text-slate-400">
                              WhatsApp: {pu.phone || 'Não informado'} · Objetivo:{' '}
                              {pu.goal || 'Geral'}
                            </p>
                            {pu.accessPaymentNote && (
                              <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg px-2.5 py-1.5 mt-1">
                                Pedido/Pagamento: {pu.accessPaymentNote}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                adminUpdatePlatformUser(pu.userId, {
                                  isBlocked: !pu.isBlocked,
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                                pu.isBlocked
                                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-100'
                                  : 'bg-rose-500/20 border-rose-400/40 text-rose-100'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>
                                {pu.isBlocked
                                  ? 'Desbloquear Usuário'
                                  : 'Bloquear Usuário'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                adminUpdatePlatformUser(pu.userId, {
                                  managementPackageUnlocked:
                                    !pu.managementPackageUnlocked,
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                                pu.managementPackageUnlocked
                                  ? 'bg-white/8 border-white/15 text-slate-200'
                                  : 'bg-sky-500/25 border-sky-400/45 text-sky-100'
                              }`}
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              <span>
                                {pu.managementPackageUnlocked
                                  ? 'Revogar Pacote'
                                  : 'Liberar Pacote Gerenciamento'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                adminUpdatePlatformUser(pu.userId, {
                                  searchCount: 0,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-xs text-slate-200"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Zerar Pesquisas</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleGenerateUserPassword(pu)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-medium text-emerald-100"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Gerar Senha p/ WhatsApp</span>
                            </button>
                          </div>
                        </div>

                        {generatedPlain && (
                          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs text-emerald-100">
                              Senha gerada para <strong>{pu.displayName}</strong>:{' '}
                              <span className="font-mono font-bold text-white bg-black/40 px-2 py-0.5 rounded">
                                {generatedPlain}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyCode(pu.userId, generatedPlain)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 text-xs text-white"
                              >
                                {copiedUid === pu.userId ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {copiedUid === pu.userId
                                    ? 'Copiada'
                                    : 'Copiar Senha'}
                                </span>
                              </button>
                              {hasClientPhone && (
                                <a
                                  href={formatWhatsappLink(
                                    pu.phone!,
                                    `Olá ${pu.displayName}! Aqui é o administrador ${platformConfig.adminOwnerName}. Seu acesso ao sistema ${platformConfig.robotName} foi liberado!\n\n• E-mail: ${pu.email}\n• Senha de liberação: ${generatedPlain}\n\nDigite essa senha na tela de liberação do sistema para usar todas as opções e bancos.`,
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>Enviar no WhatsApp ({pu.phone})</span>
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* EDIT ROBOT & PLATFORM SETTINGS SECTION */}
          {section === 'robot' && (
            <form onSubmit={handleSaveRobotAndPlatform} className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#0b1120] p-4 space-y-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-sky-400" />
                  <span>Identidade, Visual 3D e Regras da Plataforma</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Nome do Robô
                    </label>
                    <input
                      type="text"
                      value={cfgDraft.robotName}
                      onChange={(e) =>
                        setCfgDraft((c) => ({ ...c, robotName: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Nome do Administrador
                    </label>
                    <input
                      type="text"
                      value={cfgDraft.adminOwnerName}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          adminOwnerName: e.target.value,
                        }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      WhatsApp do Administrador
                    </label>
                    <input
                      type="text"
                      value={cfgDraft.adminWhatsapp}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          adminWhatsapp: e.target.value,
                        }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Chave PIX (CPF)
                    </label>
                    <input
                      type="text"
                      value={cfgDraft.pixKey}
                      onChange={(e) =>
                        setCfgDraft((c) => ({ ...c, pixKey: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Banco / Conta PIX
                    </label>
                    <input
                      type="text"
                      value={cfgDraft.pixBank}
                      onChange={(e) =>
                        setCfgDraft((c) => ({ ...c, pixBank: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Paleta Holográfica 3D
                    </label>
                    <select
                      value={cfgDraft.palette}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          palette: e.target.value as CosmicPaletteId,
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    >
                      <option value="cyan">Ciano Estelar</option>
                      <option value="violet">Nebulosa Violeta</option>
                      <option value="amber">Âmbar Solar</option>
                      <option value="emerald">Éter Esmeralda</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Expressão Facial do Robô
                    </label>
                    <select
                      value={cfgDraft.expression}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          expression: e.target.value as ExpressionMode,
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    >
                      <option value="contemplation">Contemplação</option>
                      <option value="analysis">Análise Profunda</option>
                      <option value="pulse">Pulso Cósmico</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Máximo de Pesquisas Gratuitas
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={cfgDraft.maxFreeSearches}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          maxFreeSearches: Math.max(1, Number(e.target.value) || 10),
                        }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Velocidade Universo ({cfgDraft.universeSpeed.toFixed(1)}x)
                    </label>
                    <input
                      type="range"
                      min={0.3}
                      max={2.5}
                      step={0.1}
                      value={cfgDraft.universeSpeed}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          universeSpeed: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Densidade Holograma ({cfgDraft.holoDensity.toFixed(1)}x)
                    </label>
                    <input
                      type="range"
                      min={0.4}
                      max={2.0}
                      step={0.1}
                      value={cfgDraft.holoDensity}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          holoDensity: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-200 pt-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfgDraft.autoOrbit}
                      onChange={(e) =>
                        setCfgDraft((c) => ({
                          ...c,
                          autoOrbit: e.target.checked,
                        }))
                      }
                      className="accent-sky-400 w-4 h-4"
                    />
                    <span>Órbita Automática 3D</span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Instruções Extras / Comportamento do Robô (Mente Gemini)
                  </label>
                  <textarea
                    rows={4}
                    value={cfgDraft.robotPersonalityPrompt}
                    onChange={(e) =>
                      setCfgDraft((c) => ({
                        ...c,
                        robotPersonalityPrompt: e.target.value,
                      }))
                    }
                    placeholder="Ex: Sempre apresente ofertas da nossa loja, fale com sotaque acolhedor ou priorize sistemas PDV..."
                    className="w-full p-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-emerald-300 flex items-center gap-1.5">
                  {cfgSavedMsg && (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{cfgSavedMsg}</span>
                    </>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={savingCfg}
                  className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs"
                >
                  {savingCfg ? 'Salvando...' : 'Salvar Alterações no Robô e Plataforma'}
                </button>
              </div>
            </form>
          )}

          {/* ALL SITES & SYSTEMS SECTION */}
          {section === 'sites' && (
            <div className="space-y-3">
              {allSites.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  Nenhum site ou sistema publicado na nuvem ainda.
                </p>
              ) : (
                allSites.map((site) => (
                  <div
                    key={site.id}
                    className="rounded-xl border border-white/12 bg-[#0b1120] p-3.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-white truncate">
                        {site.title}
                      </h4>
                      <p className="text-xs text-slate-400 truncate">
                        Categoria: {site.category} · Dono UID:{' '}
                        <span className="font-mono">{site.ownerId}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onEditSiteInAdmin(site);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs text-sky-100"
                      >
                        Editar HTML/Visual
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSite(site.id)}
                        aria-label={`Excluir ${site.title}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* SYSTEM DIRECTORY & VERCEL DEPLOY PACKAGE SECTION */}
          {section === 'vercel' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <FolderArchive className="w-4 h-4 text-emerald-300" />
                    <span>Diretório Completo do Sistema (Pronto para Vercel)</span>
                  </h3>
                  <p className="text-xs text-slate-300">
                    Atualize a leitura dos arquivos em tempo real e baixe o pacote completo (.zip) com <code className="text-sky-200">vercel.json</code>, <code className="text-sky-200">package.json</code>, <code className="text-sky-200">/api</code>, <code className="text-sky-200">/src</code> e <code className="text-sky-200">DEPLOY_VERCEL.md</code>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={loadingManifest}
                    onClick={() => refreshSystemDirectory()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/16 disabled:opacity-50 border border-white/15 text-xs font-medium text-white transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingManifest ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {loadingManifest ? 'Atualizando...' : 'Atualizar Diretório'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={downloadingZip || !adminToken}
                    onClick={handleDownloadVercelZip}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {downloadingZip
                        ? 'Gerando ZIP...'
                        : 'Baixar Pacote Vercel (.ZIP)'}
                    </span>
                  </button>
                </div>
              </div>

              {manifestError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-400/30 rounded-xl px-3.5 py-2.5">
                  {manifestError}
                </p>
              )}

              {manifest && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-white/10 bg-[#0b1120] p-3">
                      <span className="text-[11px] text-slate-400">
                        Arquivos do Sistema
                      </span>
                      <p className="text-lg font-bold text-white mt-0.5">
                        {manifest.totalFiles}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#0b1120] p-3">
                      <span className="text-[11px] text-slate-400">
                        Tamanho Total
                      </span>
                      <p className="text-lg font-bold text-sky-200 mt-0.5">
                        {formatBytes(manifest.totalBytes)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/8 p-3">
                      <span className="text-[11px] text-emerald-300">
                        Configuração Vercel
                      </span>
                      <p className="text-xs font-semibold text-emerald-100 mt-1">
                        {manifest.vercelReady
                          ? `${manifest.vercelConfig.framework} • ${manifest.vercelConfig.outputDirectory}`
                          : 'Verificar vercel.json'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-[#0b1120] p-3">
                      <span className="text-[11px] text-slate-400">
                        Última Atualização
                      </span>
                      <p className="text-xs font-mono text-slate-200 mt-1">
                        {new Date(manifest.generatedAt).toLocaleTimeString('pt-BR')}
                      </p>
                    </div>
                  </div>

                  {/* Vercel Environment Variables Reminder */}
                  <div className="rounded-xl border border-sky-400/25 bg-[#09101f] p-4 space-y-2.5">
                    <h4 className="text-xs font-semibold text-sky-200">
                      Variáveis de Ambiente para Configurar na Vercel (Settings → Environment Variables)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {manifest.envVarsNeeded.map((env) => (
                        <div
                          key={env.name}
                          className="rounded-lg border border-white/10 bg-[#050811] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-white">
                              {env.name}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded ${
                                env.required
                                  ? 'bg-amber-500/20 text-amber-200'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {env.required ? 'Obrigatória' : 'Opcional'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {env.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* File Filter & Search */}
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder="Filtrar arquivos (ex: vercel.json, App.tsx, api/)..."
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-lg bg-[#0b1120] border border-white/12 text-xs text-white placeholder:text-slate-500"
                    />
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'all', label: 'Todos' },
                          { id: 'config', label: 'Config/Vercel' },
                          { id: 'frontend', label: 'Frontend' },
                          { id: 'api', label: 'API' },
                          { id: 'firebase', label: 'Firebase' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setFileCatFilter(cat.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs border ${
                            fileCatFilter === cat.id
                              ? 'bg-sky-500/25 border-sky-400/45 text-sky-100'
                              : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {previewedFile && (
                    <div className="rounded-xl border border-sky-400/35 bg-[#04070e] overflow-hidden">
                      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-[#0b1120]">
                        <span className="font-mono text-xs text-sky-200 flex items-center gap-1.5">
                          <FileCode2 className="w-3.5 h-3.5" />
                          <span>{previewedFile.path}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleInspectOrDownloadFile(previewedFile.path, true)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/20 text-emerald-200 text-xs"
                          >
                            <Download className="w-3 h-3" />
                            <span>Baixar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewedFile(null)}
                            className="p-1 rounded-md text-slate-400 hover:text-white"
                            aria-label="Fechar visualização"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <pre className="max-h-64 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
                        {previewedFile.content}
                      </pre>
                    </div>
                  )}

                  {/* Directory Listing */}
                  <div className="rounded-xl border border-white/12 bg-[#0b1120] divide-y divide-white/8 max-h-[340px] overflow-y-auto">
                    {manifest.files
                      .filter((f) => {
                        if (
                          fileCatFilter !== 'all' &&
                          f.category !== fileCatFilter
                        ) {
                          return false;
                        }
                        const q = fileSearch.trim().toLowerCase();
                        return !q || f.path.toLowerCase().includes(q);
                      })
                      .map((f) => (
                        <div
                          key={f.path}
                          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-white/4"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span className="font-mono text-slate-100 truncate">
                              {f.path}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/8 text-slate-400 uppercase shrink-0">
                              {f.category}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-slate-400">
                              {formatBytes(f.size)}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleInspectOrDownloadFile(f.path, false)
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/8 hover:bg-white/14 text-slate-200"
                              title="Visualizar arquivo"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Ver</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleInspectOrDownloadFile(f.path, true)
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 text-sky-200"
                              title="Baixar arquivo"
                            >
                              <Download className="w-3 h-3" />
                              <span>Baixar</span>
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
