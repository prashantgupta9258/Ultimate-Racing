import { ArrowLeft, Check, Compass, Play, Timer, Trophy } from 'lucide-react';
import type { RaceMode } from '../game/types';
import { formatRaceTime } from '../utils/formatTime';
import { PWAInstallButton } from './PWAInstallButton';

interface RaceModeScreenProps {
  selectedMode: RaceMode;
  personalBestLapMs: number | null;
  onSelectMode: (mode: RaceMode) => void;
  onStartMode: (mode: RaceMode) => void;
  onBack: () => void;
}

interface ModeCardConfig {
  id: RaceMode;
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  highlights: string[];
  accentColor: string;
}

const MODE_CARDS: ModeCardConfig[] = [
  {
    id: 'grand_prix',
    title: 'GRAND PRIX',
    subtitle: '30-Car Championship',
    description: '30 racers across 3 laps against 29 500X-smart AI rivals (350 km/h max) on the 100X circuit.',
    ctaLabel: 'START RACE',
    highlights: [
      '30 cars on a 4X-wide starting grid',
      '500X-smart 350 km/h AI with 3-stage pathing',
      '3-lap race — all cars stop at finish',
    ],
    accentColor: '#ef4444',
  },
  {
    id: 'time_trial',
    title: 'TIME TRIAL',
    subtitle: 'Solo Stopwatch Challenge',
    description: 'Race against the clock on a clear 11.5 km circuit and beat your best lap.',
    ctaLabel: 'START TIME TRIAL',
    highlights: [
      'Solo 11.5 km track with zero traffic',
      '3 timed laps with rolling best lap',
      'Personal best lap saved locally',
    ],
    accentColor: '#f59e0b',
  },
  {
    id: 'practice',
    title: 'PRACTICE',
    subtitle: 'Open Circuit Free Drive',
    description: 'Explore every corner and practice high-speed lines at your own pace.',
    ctaLabel: 'START PRACTICE',
    highlights: [
      'Solo driving with zero traffic',
      'Unlimited continuous laps',
      'Instant start with full camera tools',
    ],
    accentColor: '#38bdf8',
  },
];

function ModeIcon({ id }: { id: RaceMode }) {
  if (id === 'grand_prix') {
    return <Trophy className="w-5 h-5 text-[#ef4444]" />;
  }
  if (id === 'time_trial') {
    return <Timer className="w-5 h-5 text-amber-400" />;
  }
  return <Compass className="w-5 h-5 text-sky-400" />;
}

export function RaceModeScreen({
  selectedMode,
  personalBestLapMs,
  onSelectMode,
  onStartMode,
  onBack,
}: RaceModeScreenProps) {
  const activeConfig = MODE_CARDS.find((c) => c.id === selectedMode) ?? MODE_CARDS[0];

  return (
    <div className="fixed inset-0 z-20 h-dvh overflow-hidden flex flex-col justify-between bg-[#080b11]/84 px-4 sm:px-8 py-3 sm:py-4">
      {/* Compact Top Bar */}
      <div className="flex items-center justify-between gap-3 max-w-6xl w-full mx-auto shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0f141e] hover:bg-[#171e2d] border border-white/14 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>BACK</span>
          </button>
          <PWAInstallButton compact mobileTabletOnly />
        </div>

        <div className="text-right leading-tight">
          <div className="text-[10px] sm:text-[11px] font-medium text-slate-400">
            Alpine Grand Prix Circuit
          </div>
          <div className="text-[11px] sm:text-xs font-semibold text-slate-200">
            100X Apex Hell Track · 500X AI (350 km/h) · 30 Racers
          </div>
        </div>
      </div>

      {/* Main Single-Screen Selection Content (Zero Scroll) */}
      <div className="max-w-6xl w-full mx-auto flex-1 min-h-0 flex flex-col justify-center py-2 sm:py-3">
        <div className="mb-2.5 sm:mb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-1 shrink-0">
          <div>
            <div className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-[#ef4444]">
              EVENT FORMAT
            </div>
            <h1 className="font-display italic font-bold text-2xl sm:text-4xl leading-none tracking-tight text-white mt-0.5">
              SELECT RACE MODE
            </h1>
          </div>
          <p className="text-xs text-slate-300 hidden sm:block max-w-md text-right">
            Choose your session format on the 100X Apex Hell circuit. Your GT car is ready on grid.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 min-h-0">
          {MODE_CARDS.map((card) => {
            const isSelected = card.id === selectedMode;
            return (
              <div
                key={card.id}
                onClick={() => onSelectMode(card.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectMode(card.id);
                  }
                }}
                className={`flex flex-col justify-between rounded-xl p-3 sm:p-4 border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#121826]/96 border-[#ef4444] shadow-lg shadow-red-950/30'
                    : 'bg-[#0c1018]/92 hover:bg-[#111724]/95 border-white/14 hover:border-white/25'
                }`}
              >
                <div>
                  {/* Compact Card Header */}
                  <div className="flex items-center justify-between gap-2 mb-2 sm:mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-white/6 border border-white/12 flex items-center justify-center shrink-0">
                        <ModeIcon id={card.id} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-medium text-slate-400 truncate">
                          {card.subtitle}
                        </div>
                        <h2 className="font-display italic font-bold text-lg sm:text-xl leading-tight text-white">
                          {card.title}
                        </h2>
                      </div>
                    </div>

                    {isSelected && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#ef4444] shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span className="hidden md:inline">Selected</span>
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] sm:text-xs text-slate-300 leading-snug">
                    {card.description}
                  </p>

                  {/* Compact Highlights */}
                  <ul className="mt-2.5 pt-2 border-t border-white/10 space-y-1 text-[11px] text-slate-300 hidden sm:block">
                    {card.highlights.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: card.accentColor }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item}</span>
                      </li>
                    ))}
                  </ul>

                  {/* Time Trial Saved Record */}
                  {card.id === 'time_trial' && (
                    <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Personal Best</span>
                      <span className="font-telemetry font-semibold text-amber-400">
                        {personalBestLapMs !== null
                          ? formatRaceTime(personalBestLapMs)
                          : 'No Record Yet'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Compact Card Select Button */}
                <div className="mt-2.5 sm:mt-3.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectMode(card.id);
                    }}
                    className={`w-full py-1.5 sm:py-2 px-3 rounded-lg text-[11px] font-display font-bold tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[#dc2626] text-white'
                        : 'bg-white/8 hover:bg-white/14 text-slate-200 border border-white/12'
                    }`}
                  >
                    {isSelected ? 'SELECTED' : 'SELECT'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Bottom Launch Bar — always visible without scrolling */}
      <div className="max-w-6xl w-full mx-auto pt-2.5 sm:pt-3 border-t border-white/12 flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="text-[10px] text-slate-400 leading-none">Active Mode</div>
          <div className="font-display italic font-bold text-base sm:text-xl text-white leading-tight mt-0.5 truncate">
            {activeConfig.title}
            <span className="hidden sm:inline font-sans not-italic font-normal text-xs text-slate-400 ml-2.5">
              {activeConfig.subtitle}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden md:inline text-xs text-slate-400">
            or press <strong className="font-telemetry text-slate-200">Enter</strong>
          </span>
          <button
            type="button"
            onClick={() => onStartMode(selectedMode)}
            className="inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-2.5 sm:py-3 bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.98] text-white font-display font-bold text-sm sm:text-base tracking-wider rounded-lg transition-all cursor-pointer shadow-lg shadow-red-950/50 whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{activeConfig.ctaLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
