import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-1.5 font-display font-bold tracking-wider rounded-lg border border-[#ef4444]/60 bg-[#dc2626]/20 hover:bg-[#dc2626]/35 text-red-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'w-full py-2.5 px-4 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>INSTALL APP</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-1.5 font-display font-bold tracking-wider rounded-lg border border-white/18 bg-white/8 hover:bg-white/14 text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'w-full py-2.5 px-4 text-xs'
          }`}
        >
          <Share className="w-3.5 h-3.5 text-[#ef4444]" />
          <span>ADD TO HOME</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/85 p-4">
            <div className="w-full max-w-sm rounded-xl bg-[#0f141e] border border-white/16 p-5 shadow-2xl">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-display italic font-bold text-lg text-white">
                  INSTALL ON IPHONE / IPAD
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </li>
                <li>
                  Launch <strong className="text-white">UltRacing</strong> fullscreen from your home screen.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full py-2.5 rounded-lg bg-[#dc2626] hover:bg-[#ef4444] font-display font-bold text-xs tracking-wider text-white cursor-pointer"
              >
                GOT IT
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
