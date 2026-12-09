import { Flag, Play, Wrench } from 'lucide-react';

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
    <div className="fixed inset-0 z-20 flex items-end md:items-center pointer-events-none">
      {/* Responsive contrast scrim: vertical fade on portrait mobile, asymmetric left scrim on tablet/desktop */}
      <div
        className="absolute inset-0 pointer-events-none md:hidden"
        style={{
          background:
            'linear-gradient(180deg, rgba(8, 11, 17, 0.14) 0%, rgba(8, 11, 17, 0.48) 46%, rgba(8, 11, 17, 0.92) 78%, rgba(8, 11, 17, 0.97) 100%)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none hidden md:block"
        style={{
          background:
            'linear-gradient(100deg, rgba(8, 11, 17, 0.92) 0%, rgba(8, 11, 17, 0.72) 38%, rgba(8, 11, 17, 0.14) 68%, rgba(8, 11, 17, 0.06) 100%)',
        }}
      />

      {/* Clean Hero Lockup: ONLY Game Name, Description, PLAY, GARAGE, RACE MODES */}
      <div className="relative z-10 w-full max-w-lg px-6 pb-8 pt-6 sm:px-10 md:px-14 md:py-10">
        {/* Motorsport Emblem */}
        <div className="mb-3 sm:mb-4">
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

        {/* Game Name */}
        <h1 className="font-display italic font-bold text-4xl sm:text-6xl lg:text-7xl tracking-tight leading-[0.94] text-white">
          ULTIMATE
          <span className="block text-[#ef4444]">RACING</span>
        </h1>

        {/* Game Description */}
        <p className="mt-3 sm:mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
          Customize your sculpted GT sports car and race sweeping turns, high-speed straights,
          and tight chicanes across the Alpine Grand Prix Circuit.
        </p>

        {/* Core Actions: PLAY, GARAGE, RACE MODES */}
        <div className="mt-6 sm:mt-8 flex flex-col gap-3 max-w-sm">
          <button
            type="button"
            onClick={onPlay}
            className="pointer-events-auto w-full sm:w-fit inline-flex items-center justify-center gap-3 px-10 py-3.5 sm:py-4 bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.98] text-white font-display font-bold text-lg tracking-wider rounded-lg transition-all cursor-pointer shadow-lg shadow-red-950/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 whitespace-nowrap shrink-0"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>PLAY</span>
          </button>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenGarage}
              className="pointer-events-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-4 h-4 text-[#ef4444]" />
              <span>GARAGE</span>
            </button>

            <button
              type="button"
              onClick={onOpenRaceModes}
              className="pointer-events-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#0f141e]/92 hover:bg-[#192233] active:scale-[0.98] text-white font-display font-bold text-sm tracking-wider border border-white/16 hover:border-white/30 rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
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


