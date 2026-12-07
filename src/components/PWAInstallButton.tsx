import { useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  Share,
  Smartphone,
  UserCheck,
  X,
} from 'lucide-react';
import { verifyPasscodeOnServer } from '../lib/robotMemory';

export interface PWAInstallState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  install: () => Promise<boolean>;
}

interface PWAInstallButtonProps {
  pwaInstall: PWAInstallState;
  isRegistered: boolean;
  variant?: 'header' | 'panel-card' | 'floating-top-left' | 'inline-pill';
  onRequestRegister?: () => void;
}

export function PWAInstallButton({
  pwaInstall,
  isRegistered,
  variant = 'header',
  onRequestRegister,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = pwaInstall;
  const [modalOpen, setModalOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Inside drawer header / panel card, keep strictly visible to registered users
  if (
    variant !== 'floating-top-left' &&
    variant !== 'inline-pill' &&
    !isRegistered
  ) {
    return null;
  }

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!isRegistered) {
      setErrorMsg('Faça seu cadastro com Google primeiro para instalar o aplicativo.');
      return;
    }
    if (!passcode.trim() || checking) return;
    setChecking(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await verifyPasscodeOnServer('pwa_install', passcode.trim());
      if (!res.ok) {
        setErrorMsg(res.error || 'Senha de instalação incorreta.');
        return;
      }
      setUnlocked(true);
      setPasscode('');
    } catch {
      setErrorMsg('Não foi possível validar a senha agora.');
    } finally {
      setChecking(false);
    }
  };

  const handleInstallClick = async () => {
    setNoticeMsg(null);
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setNoticeMsg('Aplicativo instalado! Procure o ícone na sua tela inicial.');
      } else {
        setNoticeMsg('Instalação cancelada. Você pode tentar novamente quando quiser.');
      }
      return;
    }
    if (isIOS) {
      setModalOpen(true);
      return;
    }
    setNoticeMsg(
      'Para concluir no navegador: abra o menu (⋮) no canto superior e toque em "Instalar aplicativo" ou "Adicionar à tela inicial".',
    );
  };

  const renderUnlockedContent = () => {
    if (isInstalled) {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>Aplicativo já instalado neste dispositivo.</span>
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/50 text-xs font-semibold text-white transition-colors"
        >
          <Download className="w-4 h-4 text-sky-300" />
          <span>
            {isInstallable
              ? 'Instalar App no Dispositivo'
              : isIOS
                ? 'Ver Instruções no iPhone / iPad'
                : 'Instalar App (Guia do Navegador)'}
          </span>
        </button>

        {isIOS && (
          <p className="text-[11px] text-slate-300 leading-relaxed bg-white/5 border border-white/10 rounded-lg px-3 py-2">
            No Safari (iPhone/iPad): toque em{' '}
            <strong className="inline-flex items-center gap-1 text-sky-200">
              <Share className="w-3 h-3" /> Compartilhar
            </strong>{' '}
            e selecione <strong className="text-sky-200">Adicionar à Tela de Início</strong>.
          </p>
        )}

        {noticeMsg && (
          <p className="text-[11px] text-sky-200 bg-sky-500/10 border border-sky-400/25 rounded-lg px-3 py-2 leading-relaxed">
            {noticeMsg}
          </p>
        )}
      </div>
    );
  };

  const renderModal = () =>
    modalOpen ? (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
        <div className="w-full max-w-sm rounded-2xl bg-[#070d1c] border border-sky-400/35 p-5 shadow-2xl space-y-3.5 text-slate-100">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-sky-300" />
              <span>Instalar App • Acesso com Senha</span>
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Fechar instalador"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isRegistered ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100 leading-relaxed">
                <UserCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  O instalador do aplicativo é liberado apenas para usuários cadastrados. Conclua seu cadastro gratuito primeiro e depois informe a senha de instalação.
                </span>
              </div>
              {onRequestRegister && (
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    onRequestRegister();
                  }}
                  className="w-full py-2.5 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/45 text-xs font-semibold text-white"
                >
                  Ir para Cadastro
                </button>
              )}
            </div>
          ) : !unlocked ? (
            <form onSubmit={handleVerify} className="space-y-3">
              <p className="text-xs text-slate-300 leading-relaxed">
                Instalador protegido por senha para usuários cadastrados. Informe a senha para baixar e instalar o aplicativo:
              </p>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="Digite a senha do instalador..."
                  autoFocus
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#040814] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                />
              </div>
              {errorMsg && <p className="text-xs text-rose-300">{errorMsg}</p>}
              <button
                type="submit"
                disabled={checking || !passcode.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-45 border border-sky-400/45 text-xs font-semibold text-white"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{checking ? 'Verificando...' : 'Desbloquear Instalador'}</span>
              </button>
            </form>
          ) : (
            renderUnlockedContent()
          )}
        </div>
      </div>
    ) : null;

  if (variant === 'panel-card') {
    return (
      <div className="rounded-xl border border-sky-400/30 bg-[#081326] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h4 className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-sky-300" />
              <span>Instalador do Aplicativo (Somente Cadastrados)</span>
            </h4>
            <p className="text-[11px] text-slate-400">
              {unlocked
                ? 'Acesso liberado para este usuário cadastrado.'
                : 'Digite a senha de instalação para liberar o download do app.'}
            </p>
          </div>
          {unlocked && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-[10px] font-semibold text-emerald-200 shrink-0">
              Liberado
            </span>
          )}
        </div>

        {!unlocked ? (
          <form onSubmit={handleVerify} className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="Senha de instalação..."
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>
            <button
              type="submit"
              disabled={checking || !passcode.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 disabled:opacity-45 border border-sky-400/45 text-xs font-semibold text-sky-100"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{checking ? 'Verificando...' : 'Liberar App'}</span>
            </button>
            {errorMsg && (
              <p className="w-full text-[11px] text-rose-300">{errorMsg}</p>
            )}
          </form>
        ) : (
          renderUnlockedContent()
        )}
      </div>
    );
  }

  if (variant === 'floating-top-left' || variant === 'inline-pill') {
    const isInline = variant === 'inline-pill';
    return (
      <>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          aria-label="Instalar aplicativo com senha"
          title={
            isInstalled
              ? 'Aplicativo já instalado • Ver status'
              : 'Notificação: Instalar App (Exige cadastro e senha)'
          }
          className={`${
            isInline
              ? 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded-xl whitespace-nowrap shrink-0'
              : 'absolute top-4 left-4 z-20 inline-flex items-center gap-2 px-3.5 py-2 rounded-full'
          } bg-[#070d1c]/90 hover:bg-sky-500/25 border backdrop-blur-md transition-colors ${
            isInstalled
              ? 'border-emerald-400/45 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
              : 'jhon-slow-blink border-sky-400/55 text-sky-100'
          }`}
        >
          <span className="relative flex items-center justify-center">
            {isInstalled ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            ) : (
              <>
                <Download className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span
                  aria-hidden="true"
                  className="jhon-slow-dot-blink absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                />
              </>
            )}
          </span>
          <span className="text-xs font-semibold tracking-wide">
            {isInstalled ? 'App' : 'Instalar App'}
          </span>
          {!isInstalled && (
            <span className="hidden sm:inline-flex items-center gap-1 pl-1.5 border-l border-white/15 text-[10px] font-semibold text-amber-200">
              <Bell className="w-3 h-3 text-amber-300 jhon-slow-dot-blink" aria-hidden="true" />
              <span>Com senha</span>
            </span>
          )}
        </button>

        {renderModal()}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        aria-label="Instalar aplicativo com senha no painel"
        title="Instalar App (Acesso exclusivo para cadastrados com senha)"
        className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-medium text-sky-100 transition-colors"
      >
        <Download className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
        <span className="hidden sm:inline">
          {unlocked ? 'Instalar App' : 'App'}
        </span>
      </button>

      {renderModal()}
    </>
  );
}
