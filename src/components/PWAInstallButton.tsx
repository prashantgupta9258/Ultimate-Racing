import { useState } from 'react';
import { Check, Copy, Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  mobileTabletOnly?: boolean;
  variant?: 'compact' | 'menu' | 'primary';
}

export function PWAInstallButton({
  compact = false,
  mobileTabletOnly = false,
  variant,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isMobileOrTablet, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) return null;
  if (mobileTabletOnly && !isMobileOrTablet) return null;
  if (!mobileTabletOnly && !isInstallable && !isMobileOrTablet) return null;

  const resolvedVariant = variant ?? (compact ? 'compact' : 'primary');

  const handleDownloadClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const buttonClasses =
    resolvedVariant === 'compact'
      ? 'pointer-events-auto inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-display font-bold tracking-wider rounded-lg border border-emerald-400/55 bg-emerald-500/20 hover:bg-emerald-500/32 text-emerald-200 transition-colors cursor-pointer whitespace-nowrap shrink-0'
      : resolvedVariant === 'menu'
        ? 'pointer-events-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:px-5 sm:py-3 bg-[#10241b]/95 hover:bg-[#173627] active:scale-[0.98] text-emerald-200 font-display font-bold text-xs sm:text-sm tracking-wider border border-emerald-400/55 hover:border-emerald-300/80 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-lg shadow-emerald-950/40'
        : 'pointer-events-auto w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-display font-bold tracking-wider rounded-lg border border-emerald-400/55 bg-emerald-500/22 hover:bg-emerald-500/35 text-emerald-100 transition-colors cursor-pointer whitespace-nowrap shrink-0';

  return (
    <>
      <button type="button" onClick={handleDownloadClick} className={buttonClasses}>
        <Download className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>DOWNLOAD GAME</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Download Ultimate Racing App"
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#06090f]/92 p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-[#0f141e] border border-white/16 p-4 sm:p-5 shadow-2xl text-left">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="font-display italic font-bold text-base sm:text-lg text-white">
                  {isIOS
                    ? 'DOWNLOAD ON IPHONE / IPAD'
                    : isAndroid
                      ? 'DOWNLOAD ON ANDROID'
                      : 'DOWNLOAD ON MOBILE / TABLET'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close download guide"
                className="p-1.5 rounded-lg bg-white/8 hover:bg-white/16 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Open this game in <strong className="text-white">Safari</strong> and tap the{' '}
                  <strong className="text-white inline-flex items-center gap-1">
                    <Share className="w-3.5 h-3.5 text-[#ef4444] inline" /> Share
                  </strong>{' '}
                  button.
                </li>
                <li>
                  Tap <strong className="text-white">Add to Home Screen</strong>, then{' '}
                  <strong className="text-white">Add</strong>.
                </li>
                <li>
                  Launch <strong className="text-white">UltRacing</strong> fullscreen in landscape
                  mode directly from your home screen with offline support.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Open this game in <strong className="text-white">Chrome / Edge</strong> and tap
                  the browser menu{' '}
                  <strong className="text-white inline-flex items-center gap-0.5">
                    <MoreVertical className="w-3.5 h-3.5 text-[#ef4444] inline" />
                  </strong>
                  .
                </li>
                <li>
                  Tap <strong className="text-white">Install app</strong> or{' '}
                  <strong className="text-white">Add to Home screen</strong>.
                </li>
                <li>
                  Launch <strong className="text-white">UltRacing</strong> from your home screen for
                  fullscreen landscape racing and offline play.
                </li>
              </ol>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-white/8 hover:bg-white/14 border border-white/14 font-display font-bold text-xs tracking-wider text-slate-100 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>LINK COPIED</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-300" />
                    <span>COPY LINK</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 py-2.5 px-3 rounded-lg bg-[#dc2626] hover:bg-[#ef4444] font-display font-bold text-xs tracking-wider text-white cursor-pointer"
              >
                GOT IT
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
