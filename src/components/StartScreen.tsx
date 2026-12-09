import { Flag, Play, Wrench } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface StartScreenProps {
  onPlay: () => void;
  onOpenGarage: () => void;
  onOpenRaceModes: () => void;
}

export function StartScreen({
  onPlay,
  onOpenGarage,
  onOpenRaceModes,
}: StartScreenProps) {
  return (
    <div className="fixed inset-0 z-20 flex items-center pointer-events-none">
      {/* Asymmetric left contrast scrim optimized for landscape view */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(8, 11, 17, 0.94) 0%, rgba(8, 11, 17, 0.76) 42%, rgba(8, 11, 17, 0.16) 72%, rgba(8, 11, 17, 0.06) 100%)',
        }}
      />

      {/* Clean Hero Lockup: Game Name, Description, PLAY, GARAGE, RACE MODES (+ Download Game on Mobile/Tablet) */}
      <div className="relative z-10 w-full max-w-xl px-6 py-4 sm:px-10 md:px-14 md:py-8">
        {/* Motorsport Emblem */}
        <div className="mb-2 sm:mb-3.5">
          <svg
            width="50"
            height="18"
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

        {/* Game Name */}
        <h1 className="font-display italic font-bold text-4xl sm:text-5xl lg:text-7xl tracking-tight leading-[0.94] text-white">
          ULTIMATE
          <span className="block text-[#ef4444]">RACING</span>
        </h1>

        {/* Game Description */}
        <p className="mt-2 sm:mt-3.5 text-xs sm:text-sm md:text-base text-slate-300 leading-relaxed max-w-md">
          Customize your sculpted GT sports car and race sweeping turns, high-speed straights,
          and tight chicanes across the Alpine Grand Prix Circuit.
        </p>

        {/* Core Actions: PLAY, GARAGE, RACE MODES (+ DOWNLOAD GAME on Mobile & Tablet) */}
        <div className="mt-4 sm:mt-6 flex flex-col gap-2.5 max-w-md">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onPlay}
              className="pointer-events-auto inline-flex items-center justify-center gap-3 px-8 sm:px-10 py-3 sm:py-3.5 bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.98] text-white font-display font-bold text-base sm:text-lg tracking-wider rounded-lg transition-all cursor-pointer shadow-lg shadow-red-950/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>PLAY</span>
            </button>

            <PWAInstallButton mobileTabletOnly variant="menu" />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenGarage}
              className="pointer-events-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-xs sm:text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-4 h-4 text-[#ef4444]" />
              <span>GARAGE</span>
            </button>

            <button
              type="button"
              onClick={onOpenRaceModes}
              className="pointer-events-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-xs sm:text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Flag className="w-4 h-4 text-amber-400" />
              <span>RACE MODES</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


