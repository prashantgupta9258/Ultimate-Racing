import { Maximize2, Smartphone } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface LandscapeLockOverlayProps {
  isPortrait: boolean;
}

/**
 * Enforces Landscape-Only gameplay on phones, tablets, and portrait viewports.
 * Uses a solid opaque motorsport surface (no backdrop-filter over WebGL) and
 * offers a one-tap fullscreen landscape lock where supported by mobile browsers.
 */
export function LandscapeLockOverlay({ isPortrait }: LandscapeLockOverlayProps) {
  if (!isPortrait) return null;

  const handleLockLandscape = async () => {
    try {
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (typeof root.requestFullscreen === 'function') {
          await root.requestFullscreen();
        } else if (typeof root.webkitRequestFullscreen === 'function') {
          await root.webkitRequestFullscreen();
        }
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Browsers like iOS Safari ignore orientation.lock; physical rotation still unlocks cleanly
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rotate device to landscape view"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080b11] px-6 text-center select-none"
    >
      {/* Motorsport Accent Emblem */}
      <div className="mb-5">
        <svg
          width="54"
          height="20"
          viewBox="0 0 58 22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M6 0H24L18 22H0L6 0Z" fill="#DC2626" />
          <path d="M28 0H42L36 22H22L28 0Z" fill="#F8FAFC" />
          <path d="M46 0H58L52 22H40L46 0Z" fill="#F59E0B" />
        </svg>
      </div>

      {/* Landscape Rotation Visual Icon */}
      <div className="w-20 h-20 rounded-2xl bg-[#111622] border border-[#ef4444]/45 flex items-center justify-center mb-5 shadow-lg shadow-red-950/30">
        <Smartphone className="w-10 h-10 text-[#ef4444] -rotate-90" />
      </div>

      <h2 className="font-display italic font-bold text-2xl sm:text-3xl tracking-tight text-white">
        ROTATE TO <span className="text-[#ef4444]">LANDSCAPE</span>
      </h2>

      <p className="mt-2.5 text-sm text-slate-300 max-w-xs leading-relaxed">
        Ultimate Racing works exclusively in landscape view. Turn your device sideways to play.
      </p>

      <div className="mt-6 flex flex-col items-center gap-3 w-full max-w-[260px]">
        <button
          type="button"
          onClick={handleLockLandscape}
          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.98] text-white font-display font-bold text-xs tracking-wider transition-all cursor-pointer shadow-lg shadow-red-950/40"
        >
          <Maximize2 className="w-4 h-4" />
          <span>ENTER LANDSCAPE FULLSCREEN</span>
        </button>

        <PWAInstallButton mobileTabletOnly variant="primary" />
      </div>
    </div>
  );
}
