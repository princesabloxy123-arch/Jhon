import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Instalar aplicativo Jhon IA"
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#070d1c]/88 hover:bg-sky-500/20 border border-sky-400/40 text-xs font-medium text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.22)] backdrop-blur-md transition-colors"
      >
        <Download className="w-4 h-4 text-sky-300" aria-hidden="true" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Instalar aplicativo no iPhone ou iPad"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#070d1c]/88 hover:bg-sky-500/20 border border-sky-400/40 text-xs font-medium text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.22)] backdrop-blur-md transition-colors"
        >
          <Download className="w-4 h-4 text-sky-300" aria-hidden="true" />
          <span>Instalar no iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#070d1c] border border-sky-400/35 p-5 shadow-2xl space-y-3 text-slate-100">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Instalar no iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Fechar guia de instalação"
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                1. Toque no botão{' '}
                <strong className="inline-flex items-center gap-1 text-sky-200">
                  <Share className="w-3.5 h-3.5" /> Compartilhar
                </strong>{' '}
                na barra do Safari.
                <br />
                2. Role para baixo e toque em{' '}
                <strong className="text-sky-200">
                  Adicionar à Tela de Início
                </strong>
                .
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-semibold text-sky-100"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
