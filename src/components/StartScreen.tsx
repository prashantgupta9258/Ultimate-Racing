import { Flag, Gamepad2, Play, Wrench } from 'lucide-react';
import type { ControllerMode } from '../game/types';
import { CONTROLLER_MODE_OPTIONS } from '../game/carCustomization';

interface StartScreenProps {
  controllerMode: ControllerMode;
  onPlay: () => void;
  onOpenGarage: () => void;
  onOpenRaceModes: () => void;
  onOpenControllerPicker: () => void;
}

export function StartScreen({
  controllerMode,
  onPlay,
  onOpenGarage,
  onOpenRaceModes,
  onOpenControllerPicker,
}: StartScreenProps) {
  const activeControllerLabel =
    CONTROLLER_MODE_OPTIONS.find((opt) => opt.id === controllerMode)?.shortLabel ?? 'Classic';

  return (
    <div className="fixed inset-0 z-20 flex items-center pointer-events-none overflow-hidden">
      {/* Asymmetric left contrast scrim optimized for landscape view */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(100deg, rgba(8, 11, 17, 0.94) 0%, rgba(8, 11, 17, 0.76) 42%, rgba(8, 11, 17, 0.16) 72%, rgba(8, 11, 17, 0.06) 100%)',
        }}
      />

      {/* Clean Hero Lockup: Game Name, Description, PLAY, GARAGE, RACE MODES, CONTROLS */}
      <div className="relative z-10 w-full max-w-xl px-5 py-3 sm:px-9 md:px-14 md:py-8 menu-hero-safe">
        {/* Motorsport Emblem */}
        <div className="mb-1.5 sm:mb-3 menu-emblem">
          <svg
            width="46"
            height="16"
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
        <h1 className="font-display italic font-bold text-3xl sm:text-5xl lg:text-7xl tracking-tight leading-[0.94] text-white menu-title">
          ULTIMATE
          <span className="block text-[#ef4444]">RACING</span>
        </h1>

        {/* Game Description */}
        <p className="mt-1.5 sm:mt-3 text-[11px] sm:text-sm md:text-base text-slate-300 leading-snug sm:leading-relaxed max-w-md menu-desc">
          Customize your sculpted GT sports car and race sweeping turns, high-speed straights,
          and tight chicanes across the Alpine Grand Prix Circuit.
        </p>

        {/* Core Actions: PLAY, GARAGE, RACE MODES, CONTROLS */}
        <div className="mt-3 sm:mt-5 flex flex-col gap-2 max-w-lg menu-actions">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPlay}
              className="pointer-events-auto inline-flex items-center justify-center gap-2.5 px-7 sm:px-10 py-2.5 sm:py-3.5 bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.98] text-white font-display font-bold text-sm sm:text-lg tracking-wider rounded-lg transition-all cursor-pointer shadow-lg shadow-red-950/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 min-h-[42px]"
            >
              <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
              <span>PLAY</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenGarage}
              className="pointer-events-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4.5 py-2 sm:py-2.5 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-[11px] sm:text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Wrench className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#ef4444]" />
              <span>GARAGE</span>
            </button>

            <button
              type="button"
              onClick={onOpenRaceModes}
              className="pointer-events-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4.5 py-2 sm:py-2.5 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-[11px] sm:text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Flag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400" />
              <span>RACE MODES</span>
            </button>

            <button
              type="button"
              onClick={onOpenControllerPicker}
              className="pointer-events-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4.5 py-2 sm:py-2.5 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-[11px] sm:text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Gamepad2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
              <span>CONTROLS</span>
              <span className="font-sans font-semibold text-[10px] sm:text-[11px] text-amber-300 tracking-normal">
                · {activeControllerLabel}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
