import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  MessageCircle,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { PlatformConfig, PlatformUser } from '../types/hologram';

interface AccessPaywallModalProps {
  open: boolean;
  reason: 'blocked' | 'search_limit' | 'package_locked';
  platformUser: PlatformUser | null;
  platformConfig: PlatformConfig;
  userEmail: string;
  userName: string;
  onClose?: () => void;
  onSubmitPaymentNotice: (phone: string, note: string) => Promise<void>;
  onActivateWithCode: (code: string) => Promise<boolean>;
}

function normalizeWhatsappDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '5596981153517';
  return digits.startsWith('55') ? digits : `55${digits}`;
}

export function AccessPaywallModal({
  open,
  reason,
  platformUser,
  platformConfig,
  userEmail,
  userName,
  onClose,
  onSubmitPaymentNotice,
  onActivateWithCode,
}: AccessPaywallModalProps) {
  const [clientPhone, setClientPhone] = useState(platformUser?.phone || '');
  const [paymentNote, setPaymentNote] = useState(
    platformUser?.accessPaymentNote || 'Pagamento realizado via PIX — Solicito liberação completa.',
  );
  const [codeInput, setCodeInput] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);
  const [noticeSaved, setNoticeSaved] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeSuccess, setCodeSuccess] = useState(false);
  const [pixCopied, setPixCopied] = useState(false);

  useEffect(() => {
    if (platformUser?.phone && !clientPhone) {
      setClientPhone(platformUser.phone);
    }
  }, [platformUser?.phone, clientPhone]);

  if (!open) return null;

  const adminWaDigits = normalizeWhatsappDigits(platformConfig.adminWhatsapp);
  const handleCopyPix = async () => {
    try {
      await navigator.clipboard.writeText(platformConfig.pixKey);
      setPixCopied(true);
      window.setTimeout(() => setPixCopied(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };
  const waText = encodeURIComponent(
    `Olá ${platformConfig.adminOwnerName}! Realizei o pagamento via PIX (${platformConfig.pixBank} • CPF ${platformConfig.pixKey}) para liberar o acesso completo ao sistema ${platformConfig.robotName}.\n\n` +
      `• Usuário: ${userName || platformUser?.displayName || 'Cliente'}\n` +
      `• E-mail: ${userEmail || platformUser?.email || ''}\n` +
      `• Meu WhatsApp cadastrado para receber a senha: ${clientPhone || '(informar)'}\n` +
      `• Observação: ${paymentNote}`,
  );
  const waHref = `https://wa.me/${adminWaDigits}?text=${waText}`;

  const handleSaveNotice = async (e: FormEvent) => {
    e.preventDefault();
    setSavingNotice(true);
    setNoticeSaved(false);
    try {
      await onSubmitPaymentNotice(clientPhone, paymentNote);
      setNoticeSaved(true);
    } finally {
      setSavingNotice(false);
    }
  };

  const handleActivateCode = async (e: FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || verifyingCode) return;
    setVerifyingCode(true);
    setCodeError(null);
    try {
      const ok = await onActivateWithCode(codeInput.trim());
      if (!ok) {
        setCodeError(
          'Senha inválida ou ainda não gerada pelo administrador para esta conta.',
        );
        return;
      }
      setCodeSuccess(true);
      setCodeInput('');
      window.setTimeout(() => {
        onClose?.();
      }, 900);
    } finally {
      setVerifyingCode(false);
    }
  };

  if (reason === 'blocked') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Acesso bloqueado pelo administrador"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050d]/92 backdrop-blur-md p-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-[#090d1a] p-6 shadow-2xl space-y-4 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/40 flex items-center justify-center text-rose-300">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-semibold text-white">
            Usuário Bloqueado pelo Administrador
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Seu acesso à plataforma foi suspenso pelo administrador{' '}
            <strong>{platformConfig.adminOwnerName}</strong>. Entre em contato pelo WhatsApp para regularizar ou liberar sua conta.
          </p>
          <div className="rounded-xl border border-sky-400/25 bg-[#050811] p-3 text-left text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">PIX CPF ({platformConfig.pixBank}):</span>
              <span className="font-mono font-bold text-sky-200">{platformConfig.pixKey}</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Para liberar o acesso completo via PIX, o administrador enviará a senha pelo WhatsApp cadastrado.
            </p>
          </div>
          <a
            href={`https://wa.me/${adminWaDigits}?text=${encodeURIComponent(
              `Olá ${platformConfig.adminOwnerName}, meu acesso (${userEmail}) está bloqueado. Gostaria de verificar (PIX CPF ${platformConfig.pixKey} - ${platformConfig.pixBank}).`,
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Falar no WhatsApp: {platformConfig.adminWhatsapp}</span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Liberação de acesso e pacote completo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050d]/88 backdrop-blur-md p-4 overflow-y-auto"
    >
      <div className="w-full max-w-lg rounded-2xl border border-amber-400/35 bg-[#070d1c] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.88)] space-y-5 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                {reason === 'search_limit'
                  ? `Limite de ${platformConfig.maxFreeSearches} Usos/Tarefas Atingido`
                  : 'Pacote de Bancos & Gerenciamento Completo'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                {reason === 'search_limit'
                  ? `Você atingiu o limite de ${platformConfig.maxFreeSearches} tarefas e usos na plataforma. Entre em contato pelo WhatsApp ${platformConfig.adminWhatsapp} para liberar acesso ilimitado.`
                  : 'Libere pesquisas ilimitadas e todas as opções de gerenciamento e bancos do sistema.'}
              </p>
            </div>
          </div>

          {onClose && reason === 'package_locked' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/6 hover:bg-white/14 text-slate-300"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* WhatsApp Admin & PIX Conta Caixa Banner */}
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp ({platformConfig.adminOwnerName})</span>
            </span>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 px-3 py-1 rounded-lg transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{platformConfig.adminWhatsapp}</span>
            </a>
          </div>

          <div className="rounded-xl border border-sky-400/30 bg-[#040814] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="text-slate-400 block">Pagamento via PIX • {platformConfig.pixBank}</span>
                <span className="font-mono text-sm font-bold text-sky-200">
                  CPF: {platformConfig.pixKey}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyPix}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-medium text-sky-100 transition-colors"
              >
                {pixCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>PIX Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar Chave PIX</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Pagamento via PIX (<strong className="text-white">{platformConfig.pixBank}</strong>, CPF <strong className="font-mono text-white">{platformConfig.pixKey}</strong>). Para liberar o acesso completo, envie o comprovante no WhatsApp com seu usuário e e-mail — o administrador enviará sua senha pelo WhatsApp cadastrado.
            </p>
          </div>
        </div>

        {/* Step 1: Register Client WhatsApp & Send Payment Info to Admin */}
        <form onSubmit={handleSaveNotice} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg bg-[#040814] border border-white/10 px-3 py-2">
              <span className="block text-[10px] text-slate-500">Usuário</span>
              <span className="text-slate-100 font-medium truncate block">
                {userName || platformUser?.displayName || 'Usuário'}
              </span>
            </div>
            <div className="rounded-lg bg-[#040814] border border-white/10 px-3 py-2">
              <span className="block text-[10px] text-slate-500">E-mail</span>
              <span className="text-slate-100 font-mono truncate block">
                {userEmail || platformUser?.email}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Seu WhatsApp para receber a senha de liberação
            </label>
            <input
              type="tel"
              required
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              placeholder="(96) 99999-0000"
              className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Observação / Comprovante do Pagamento
            </label>
            <input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-[#040814] border border-white/15 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={savingNotice || !clientPhone.trim()}
              className="flex-1 h-10 px-3 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-xs font-medium text-white transition-colors"
            >
              {savingNotice
                ? 'Registrando pedido...'
                : noticeSaved
                  ? 'Pedido salvo!'
                  : '1. Salvar Pedido no Sistema'}
            </button>
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (clientPhone.trim()) {
                  void onSubmitPaymentNotice(clientPhone, paymentNote);
                }
              }}
              className="flex-1 h-10 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>2. Enviar Comprovante no Zap</span>
            </a>
          </div>
        </form>

        {/* Step 2: Enter Generated Password Sent via WhatsApp */}
        <form
          onSubmit={handleActivateCode}
          className="pt-4 border-t border-white/10 space-y-2.5"
        >
          <label className="block text-xs font-semibold text-sky-200 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" />
            <span>Já recebeu sua senha pelo WhatsApp? Digite para liberar:</span>
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Ex: JHON-A1B2-C3D4"
              className="flex-1 h-10 px-3 rounded-lg bg-[#040814] border border-sky-400/35 font-mono text-xs text-white focus:outline-none focus:border-sky-300"
            />
            <button
              type="submit"
              disabled={verifyingCode || !codeInput.trim()}
              className="h-10 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{verifyingCode ? 'Validando...' : 'Liberar'}</span>
            </button>
          </div>
          {codeError && <p className="text-xs text-rose-300">{codeError}</p>}
          {codeSuccess && (
            <p className="text-xs text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>Acesso completo liberado com sucesso!</span>
            </p>
          )}
        </form>
      </div>
    </div>
  );
}
