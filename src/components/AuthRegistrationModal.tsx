import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { LogIn, ShieldCheck, Sparkles, UserPlus, X } from 'lucide-react';
import type { UserProfile } from '../types/hologram';

interface AuthRegistrationModalProps {
  open: boolean;
  user: User | null;
  existingProfile: UserProfile | null;
  authError: string | null;
  limitNotice?: string | null;
  onClose?: () => void;
  onConnectGoogle: () => Promise<void>;
  onSaveProfile: (data: {
    displayName: string;
    phone: string;
    goal: string;
  }) => Promise<void>;
}

export function AuthRegistrationModal({
  open,
  user,
  existingProfile,
  authError,
  limitNotice,
  onClose,
  onConnectGoogle,
  onSaveProfile,
}: AuthRegistrationModalProps) {
  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName || user?.displayName || '',
  );
  const [phone, setPhone] = useState(existingProfile?.phone || '');
  const [goal, setGoal] = useState(
    existingProfile?.goal || 'Sites, PDV e Atendimento IA',
  );
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.displayName && !displayName) {
      setDisplayName(user.displayName);
    }
  }, [user?.displayName, displayName]);

  if (!open) return null;

  const handleGoogleClick = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await onConnectGoogle();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível entrar com sua conta Google.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setLocalError('Informe seu nome completo para concluir o cadastro.');
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await onSaveProfile({
        displayName: cleanName,
        phone: phone.trim(),
        goal: goal.trim(),
      });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Erro ao salvar cadastro no Firebase.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Login com E-mail e Cadastro Jhon"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#02050d]/85 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-sky-400/35 bg-[#070d1c] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.85)] space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Entrar com E-mail • Liberar 100%
              </h2>
              <p className="text-xs text-slate-400">
                Sem login seu uso fica limitado a 80%. Faça login com seu e-mail e cadastre-se para liberar 100% da plataforma!
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar login"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white/6 hover:bg-white/14 text-slate-300 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {limitNotice && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed">
            {limitNotice}
          </div>
        )}

        {(authError || localError) && (
          <div className="rounded-xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200">
            {localError || authError}
          </div>
        )}

        {!user ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-white/10 bg-[#040814] p-3.5 text-xs text-slate-300 leading-relaxed space-y-1.5">
              <p className="flex items-center gap-1.5 text-sky-200 font-medium">
                <Sparkles className="w-4 h-4 text-sky-300 shrink-0" />
                <span>Passe de 80% para 100% de uso na plataforma</span>
              </p>
              <p className="flex items-center gap-1.5 text-emerald-300 text-[11px] font-medium">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Login protegido com E-mail Google + até 50 tarefas grátis</span>
              </p>
              <p className="text-slate-400">
                Ao fazer login com seu e-mail e concluir o cadastro, você libera 100% dos recursos, histórico, tarefas e links salvos na nuvem.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={busy}
              className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-[0_0_24px_rgba(56,189,248,0.35)]"
            >
              <LogIn className="w-4 h-4" />
              <span>{busy ? 'Conectando...' : 'Entrar com E-mail Google'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
              Conta Google conectada: <strong className="font-mono">{user.email}</strong>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Seu Nome Completo
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex: Maria Silva"
                className="w-full h-10 px-3 rounded-lg bg-[#040814] border border-white/15 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                WhatsApp / Telefone (opcional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-0000"
                className="w-full h-10 px-3 rounded-lg bg-[#040814] border border-white/15 text-sm text-white focus:outline-none focus:border-sky-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Objetivo Principal no Jhon
              </label>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#040814] border border-white/15 text-sm text-white focus:outline-none focus:border-sky-400"
              >
                <option value="Sites, PDV e Atendimento IA">
                  Sites, PDV e Atendimento IA
                </option>
                <option value="Gestão de Ponto, Folha e RH">
                  Gestão de Ponto, Folha e RH
                </option>
                <option value="Edição de Fotos e Vídeos">
                  Edição de Fotos e Vídeos
                </option>
                <option value="Pesquisa, GPS e Tarefas Diárias">
                  Pesquisa, GPS e Tarefas Diárias
                </option>
              </select>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors"
            >
              {busy ? 'Salvando cadastro...' : 'Concluir Cadastro e Liberar Jhon'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
