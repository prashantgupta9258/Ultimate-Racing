import { Award, Gamepad2, Home, Play, RotateCcw, Timer, Trophy } from 'lucide-react';
import type { RaceMode, RaceTelemetry } from '../game/types';
import { formatOrdinal, formatRaceTime } from '../utils/formatTime';

interface PauseModalProps {
  raceMode: RaceMode;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onOpenControllerPicker: () => void;
}

export function PauseModal({
  raceMode,
  onResume,
  onRestart,
  onMainMenu,
  onOpenControllerPicker,
}: PauseModalProps) {
  const title =
    raceMode === 'time_trial'
      ? 'TIME TRIAL PAUSED'
      : raceMode === 'practice'
        ? 'PRACTICE PAUSED'
        : 'RACE PAUSED';
  const resumeLabel = raceMode === 'practice' ? 'RESUME PRACTICE' : 'RESUME RACE';
  const restartLabel =
    raceMode === 'time_trial'
      ? 'Restart Time Trial'
      : raceMode === 'practice'
        ? 'Reset Session'
        : 'Restart Race';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#080b11]/78 p-3">
      <div className="w-full max-w-sm max-h-[94dvh] overflow-y-auto bg-[#0f141e] border border-white/15 rounded-xl p-4 sm:p-6 shadow-2xl">
        <h2 className="font-display italic font-bold text-3xl tracking-tight text-white">
          {title}
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Press Esc or tap Resume to return to the circuit.
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display font-bold tracking-wider rounded-lg transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{resumeLabel}</span>
          </button>

          <button
            type="button"
            onClick={onOpenControllerPicker}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 bg-white/8 hover:bg-white/14 text-slate-100 text-sm font-medium rounded-lg border border-white/12 transition-colors cursor-pointer"
          >
            <Gamepad2 className="w-4 h-4 text-amber-400" />
            <span>Controller & Audio</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 bg-white/8 hover:bg-white/14 text-slate-100 text-sm font-medium rounded-lg border border-white/12 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{restartLabel}</span>
          </button>

          <button
            type="button"
            onClick={onMainMenu}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 bg-transparent hover:bg-white/8 text-slate-300 text-sm font-medium rounded-lg border border-white/10 transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface FinishModalProps {
  telemetry: RaceTelemetry;
  onRestart: () => void;
  onMainMenu: () => void;
}

export function FinishModal({ telemetry, onRestart, onMainMenu }: FinishModalProps) {
  if (telemetry.raceMode === 'time_trial') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#080b11]/82 p-3">
        <div className="w-full max-w-lg max-h-[94dvh] overflow-y-auto bg-[#0f141e] border border-white/15 rounded-xl p-5 sm:p-6 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-amber-400">
              <Timer className="w-5 h-5" />
              <span className="text-xs font-semibold tracking-wider text-amber-300">
                Time Trial · {telemetry.totalLaps} Laps Completed
              </span>
            </div>

            {telemetry.isNewPersonalBest && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                <Award className="w-4 h-4" />
                <span>New Personal Best</span>
              </span>
            )}
          </div>

          <h2 className="font-display italic font-bold text-3xl sm:text-4xl tracking-tight text-white mt-2">
            TIME TRIAL COMPLETE
          </h2>

          <div className="mt-5 grid grid-cols-2 gap-4 py-4 border-y border-white/12">
            <div>
              <div className="text-[11px] text-slate-400">Total Time</div>
              <div className="font-telemetry font-bold text-xl text-white mt-1">
                {formatRaceTime(telemetry.raceTimeMs)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">Best Lap</div>
              <div className="font-telemetry font-bold text-xl text-amber-400 mt-1">
                {formatRaceTime(telemetry.bestLapTimeMs)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">Average Lap</div>
              <div className="font-telemetry font-bold text-xl text-slate-100 mt-1">
                {formatRaceTime(telemetry.averageLapTimeMs)}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400">Maximum Speed</div>
              <div className="font-telemetry font-bold text-xl text-white mt-1">
                {telemetry.maxSpeedRecorded}{' '}
                <span className="text-xs text-slate-400 font-medium">KM/H</span>
              </div>
            </div>
          </div>

          {telemetry.personalBestLapMs !== null && (
            <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-white/4 border border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-400">All-Time Personal Best Lap</span>
              <span className="font-telemetry font-bold text-amber-400">
                {formatRaceTime(telemetry.personalBestLapMs)}
              </span>
            </div>
          )}

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={onRestart}
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display font-bold tracking-wider rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>TRY AGAIN</span>
            </button>

            <button
              type="button"
              onClick={onMainMenu}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-white/8 hover:bg-white/14 text-slate-200 text-sm font-medium rounded-lg border border-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Home className="w-4 h-4" />
              <span>Main Menu</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Grand Prix Finish Modal (preserved)
  const aiTotal = Math.max(0, telemetry.totalRacers - 1);
  const podiumHeadline =
    telemetry.position === 1
      ? 'VICTORY · 1ST PLACE'
      : `FINISHED ${telemetry.position}${formatOrdinal(telemetry.position)} PLACE`;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#080b11]/82 p-3">
      <div className="w-full max-w-lg max-h-[94dvh] overflow-y-auto bg-[#0f141e] border border-white/15 rounded-xl p-5 sm:p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-400">
            <Trophy className="w-5 h-5" />
            <span className="text-xs font-semibold tracking-wider text-amber-300">
              Checkered Flag · {telemetry.totalLaps} Laps Completed
            </span>
          </div>
          <span className="font-telemetry text-xs text-slate-300">
            {telemetry.opponentsBeaten} / {aiTotal} Opponents Beaten
          </span>
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-4">
          <h2 className="font-display italic font-bold text-3xl sm:text-4xl tracking-tight text-white">
            {podiumHeadline}
          </h2>
          <div className="font-telemetry font-bold text-2xl text-amber-400 shrink-0">
            {telemetry.position}
            <span className="text-sm text-slate-400 font-medium"> / {telemetry.totalRacers}</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-4 py-4 border-y border-white/12">
          <div>
            <div className="text-[11px] text-slate-400">Total Time</div>
            <div className="font-telemetry font-bold text-lg text-white mt-1">
              {formatRaceTime(telemetry.raceTimeMs)}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400">Best Lap</div>
            <div className="font-telemetry font-bold text-lg text-amber-400 mt-1">
              {formatRaceTime(telemetry.bestLapTimeMs)}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400">Top Speed</div>
            <div className="font-telemetry font-bold text-lg text-white mt-1">
              {telemetry.maxSpeedRecorded} <span className="text-xs text-slate-400">KM/H</span>
            </div>
          </div>
        </div>

        {/* Compact Final Classification (Top 6 + Player Row if outside Top 6) */}
        {telemetry.standings.length > 0 && (() => {
          const topEntries = telemetry.standings.slice(0, 6);
          const playerEntry = telemetry.standings.find((r) => r.isPlayer);
          const displayEntries =
            playerEntry && !topEntries.some((r) => r.isPlayer)
              ? [...topEntries.slice(0, 5), playerEntry]
              : topEntries;

          return (
            <div className="mt-4">
              <div className="text-[11px] font-semibold tracking-wider text-slate-400 mb-2">
                Final Classification (Top Leaders · {telemetry.totalRacers} Racers)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {displayEntries.map((r) => (
                  <div
                    key={r.id}
                    className={`px-2.5 py-1.5 rounded-md flex items-center justify-between text-xs border ${
                      r.isPlayer
                        ? 'bg-[#dc2626]/25 border-red-400/35 text-white font-semibold'
                        : 'bg-white/4 border-white/8 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-telemetry text-[11px] text-slate-400 w-6">
                        P{r.position}
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] shrink-0 border border-white/25"
                        style={{ backgroundColor: r.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{r.name}</span>
                    </div>
                    <span className="font-telemetry text-[11px] text-slate-400 shrink-0">
                      {r.finished ? 'FIN' : `L${r.lap}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onRestart}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display font-bold tracking-wider rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            <span>RACE AGAIN</span>
          </button>

          <button
            type="button"
            onClick={onMainMenu}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-white/8 hover:bg-white/14 text-slate-200 text-sm font-medium rounded-lg border border-white/12 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Home className="w-4 h-4" />
            <span>Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
