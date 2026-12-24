import { useMemo, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Home,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { MinimapData, RaceTelemetry, VirtualInputState } from '../game/types';
import { CONTROLLER_MODE_OPTIONS } from '../game/carCustomization';
import { formatOrdinal, formatRaceTime } from '../utils/formatTime';
import { TouchControllerOverlay } from './TouchControllerOverlay';

interface RacingHUDProps {
  telemetry: RaceTelemetry;
  minimap: MinimapData | null;
  showTouchControls: boolean;
  onCycleCamera: () => void;
  onResetCar: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onMainMenu: () => void;
  onOpenControllerPicker: () => void;
  onVirtualInput: (partial: Partial<VirtualInputState>) => void;
  onClearVirtualInput: () => void;
}

export function RacingHUD({
  telemetry,
  minimap,
  showTouchControls,
  onCycleCamera,
  onResetCar,
  onTogglePause,
  onToggleMute,
  onMainMenu,
  onOpenControllerPicker,
  onVirtualInput,
  onClearVirtualInput,
}: RacingHUDProps) {
  const [showControls, setShowControls] = useState(true);

  const isGrandPrix = telemetry.raceMode === 'grand_prix';
  const isTimeTrial = telemetry.raceMode === 'time_trial';
  const isPractice = telemetry.raceMode === 'practice';
  const activeControllerLabel =
    CONTROLLER_MODE_OPTIONS.find((c) => c.id === telemetry.controllerMode)?.shortLabel ??
    'Auto Gas';
  const isSensorMode =
    telemetry.controllerMode === 'tilt' ||
    telemetry.controllerMode === 'motion' ||
    telemetry.controllerMode === 'auto_accelerate_tilt';
  const renderTouchOverlay =
    telemetry.phase === 'playing' &&
    (showTouchControls || telemetry.controllerMode === 'external_gamepad' || isSensorMode);
  const touchButtonsVisible =
    renderTouchOverlay && telemetry.controllerMode !== 'external_gamepad';

  // Speedometer & tachometer SVG arc math
  const rpmClamped = Math.max(0, Math.min(1, telemetry.rpmNormalized));
  const arcRadius = 56;
  const arcCircumference = Math.PI * arcRadius;
  const arcDashOffset = arcCircumference * (1 - rpmClamped);
  const rpmStrokeColor =
    rpmClamped > 0.86 ? '#ef4444' : rpmClamped > 0.65 ? '#f59e0b' : '#38bdf8';

  // Minimap player coordinates
  let playerMapX = 76;
  let playerMapY = 76;
  if (minimap) {
    playerMapX = minimap.offsetX + (telemetry.carX - minimap.minX) * minimap.scale;
    playerMapY = minimap.offsetY + (telemetry.carZ - minimap.minZ) * minimap.scale;
  }
  const minimapPolyline = useMemo(
    () => (minimap ? minimap.points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') : ''),
    [minimap],
  );
  const markerRotationDeg = -(telemetry.carYaw * 180) / Math.PI + 180;

  const isGoCountdown = telemetry.countdownStep === 0;
  const litRedLights =
    telemetry.countdownStep === 3
      ? 1
      : telemetry.countdownStep === 2
        ? 2
        : telemetry.countdownStep === 1
          ? 3
          : 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud-inset">
      {/* TOP PERIMETER BAR */}
      <div className="flex items-start justify-between gap-1.5 sm:gap-4 min-w-0">
        {/* Top-Left: Mode-Adapted Telemetry */}
        <div className="flex flex-col items-start gap-1.5 min-w-0">
          {isGrandPrix && (
            <div className="bg-[#0b0e14]/86 border border-white/14 rounded-lg px-2 py-1.5 sm:px-3.5 sm:py-2.5 flex items-center gap-2 sm:gap-4">
              {/* Standing Place Only */}
              <div className="shrink-0">
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-400 leading-none">Pos</div>
                <div className="font-display font-bold text-base sm:text-2xl leading-none text-white flex items-baseline gap-0.5 mt-0.5">
                  <span className="font-telemetry">{telemetry.position}</span>
                  <span className="text-[9px] sm:text-xs text-amber-400">
                    {formatOrdinal(telemetry.position)}
                  </span>
                  <span className="text-[9px] sm:text-xs font-telemetry text-slate-400 hidden sm:inline ml-0.5">
                    /{telemetry.totalRacers}
                  </span>
                </div>
              </div>

              <div className="w-px h-6 sm:h-8 bg-white/12 shrink-0" aria-hidden="true" />

              {/* Lap Counter */}
              <div className="shrink-0">
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-400 leading-none">Lap</div>
                <div className="font-telemetry font-bold text-base sm:text-2xl leading-none text-white mt-0.5">
                  {telemetry.currentLap}
                  <span className="text-[10px] sm:text-sm text-slate-400 font-medium">
                    /{telemetry.totalLaps}
                  </span>
                </div>
              </div>

              <div className="w-px h-6 sm:h-8 bg-white/12 shrink-0" aria-hidden="true" />

              {/* Race Timer */}
              <div className="min-w-[66px] sm:min-w-[96px] shrink-0">
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-400 leading-none">Time</div>
                <div className="font-telemetry font-semibold text-xs sm:text-xl leading-none text-white mt-1">
                  {formatRaceTime(telemetry.raceTimeMs)}
                </div>
              </div>

              {telemetry.bestLapTimeMs !== null && (
                <>
                  <div className="w-px h-8 bg-white/12 hidden md:block" aria-hidden="true" />
                  <div className="hidden md:block min-w-[96px]">
                    <div className="text-[11px] font-medium text-slate-400">Best Lap</div>
                    <div className="font-telemetry font-semibold text-base leading-none text-amber-400 mt-1.5">
                      {formatRaceTime(telemetry.bestLapTimeMs)}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {isTimeTrial && (
            <div className="bg-[#0b0e14]/86 border border-white/14 rounded-lg px-2 py-1.5 sm:px-3.5 sm:py-2.5 flex items-center gap-2 sm:gap-4">
              <div className="shrink-0">
                <div className="text-[8px] sm:text-[10px] font-semibold tracking-wider text-amber-400 leading-none">
                  TIME TRIAL
                </div>
                <div className="font-telemetry font-bold text-base sm:text-2xl leading-none text-white mt-0.5">
                  L{telemetry.currentLap}
                  <span className="text-[10px] sm:text-sm text-slate-400 font-medium">
                    /{telemetry.totalLaps}
                  </span>
                </div>
              </div>

              <div className="w-px h-6 sm:h-8 bg-white/12 shrink-0" aria-hidden="true" />

              <div className="min-w-[66px] sm:min-w-[96px] shrink-0">
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-400 leading-none">Lap Time</div>
                <div className="font-telemetry font-semibold text-xs sm:text-xl leading-none text-white mt-1">
                  {formatRaceTime(telemetry.currentLapTimeMs)}
                </div>
              </div>

              <div className="w-px h-8 bg-white/12 hidden sm:block" aria-hidden="true" />

              <div className="hidden sm:block min-w-[96px]">
                <div className="text-[11px] font-medium text-slate-400">Total Time</div>
                <div className="font-telemetry font-semibold text-base leading-none text-slate-200 mt-1.5">
                  {formatRaceTime(telemetry.raceTimeMs)}
                </div>
              </div>

              {(telemetry.bestLapTimeMs !== null || telemetry.personalBestLapMs !== null) && (
                <>
                  <div className="w-px h-8 bg-white/12 hidden lg:block" aria-hidden="true" />
                  <div className="hidden lg:block min-w-[104px]">
                    <div className="text-[11px] font-medium text-slate-400">
                      {telemetry.bestLapTimeMs !== null ? 'Session Best' : 'Personal Best'}
                    </div>
                    <div className="font-telemetry font-semibold text-base leading-none text-amber-400 mt-1.5">
                      {formatRaceTime(telemetry.bestLapTimeMs ?? telemetry.personalBestLapMs)}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {isPractice && (
            <div className="bg-[#0b0e14]/86 border border-white/14 rounded-lg px-2 py-1.5 sm:px-3.5 sm:py-2.5 flex items-center gap-2 sm:gap-4">
              <div className="shrink-0">
                <div className="text-[8px] sm:text-[10px] font-semibold tracking-wider text-sky-400 leading-none">
                  PRACTICE
                </div>
                <div className="font-telemetry font-bold text-base sm:text-2xl leading-none text-white mt-0.5">
                  L{telemetry.currentLap}
                </div>
              </div>

              <div className="w-px h-6 sm:h-8 bg-white/12 shrink-0" aria-hidden="true" />

              <div className="min-w-[66px] sm:min-w-[96px] shrink-0">
                <div className="text-[9px] sm:text-[10px] font-medium text-slate-400 leading-none">Lap Timer</div>
                <div className="font-telemetry font-semibold text-xs sm:text-xl leading-none text-white mt-1">
                  {formatRaceTime(telemetry.currentLapTimeMs)}
                </div>
              </div>

              {telemetry.bestLapTimeMs !== null && (
                <>
                  <div className="w-px h-8 bg-white/12 hidden sm:block" aria-hidden="true" />
                  <div className="hidden sm:block min-w-[96px]">
                    <div className="text-[11px] font-medium text-slate-400">Best Lap</div>
                    <div className="font-telemetry font-semibold text-base leading-none text-amber-400 mt-1.5">
                      {formatRaceTime(telemetry.bestLapTimeMs)}
                    </div>
                  </div>
                </>
              )}

              <div className="w-px h-8 bg-white/12 hidden md:block" aria-hidden="true" />
              <div className="hidden md:block">
                <div className="text-[11px] font-medium text-slate-400">Top Speed</div>
                <div className="font-telemetry font-semibold text-base leading-none text-slate-200 mt-1.5">
                  {telemetry.maxSpeedRecorded}{' '}
                  <span className="text-[11px] text-slate-400">KM/H</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Action Controls + Circuit Minimap cleanly positioned on the top-right */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1.5 bg-[#0b0e14]/86 border border-white/14 rounded-lg p-1">
            <button
              type="button"
              onClick={onCycleCamera}
              title="Switch Camera (C)"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px]"
            >
              <Camera className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden lg:inline">{telemetry.cameraLabel}</span>
              <span className="font-telemetry text-[10px] text-slate-400 hidden xl:inline">[C]</span>
            </button>

            <button
              type="button"
              onClick={onOpenControllerPicker}
              title="Choose Controller Mode (9 options)"
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px]"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-[#ef4444]" />
              <span className="hidden md:inline">{activeControllerLabel}</span>
            </button>

            <button
              type="button"
              onClick={onResetCar}
              title="Reset Car Position (R)"
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-300" />
              <span className="hidden md:inline">Reset</span>
            </button>

            {isPractice && (
              <button
                type="button"
                onClick={onMainMenu}
                title="Return to Main Menu"
                className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Home className="w-3.5 h-3.5 text-slate-300" />
                <span className="hidden md:inline">Menu</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={telemetry.isMuted ? 'Unmute sound' : 'Mute sound'}
              title={telemetry.isMuted ? 'Unmute sound' : 'Mute sound'}
              className="inline-flex items-center justify-center w-8 h-8 text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer shrink-0"
            >
              {telemetry.isMuted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-amber-400" />
              )}
            </button>

            <button
              type="button"
              onClick={onTogglePause}
              aria-label="Pause session"
              title="Pause (Esc)"
              className="inline-flex items-center justify-center w-8 h-8 text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Live Circuit Minimap — height-aware scaling so it never overlaps touch controls */}
          {minimap && (
            <div className="bg-[#0b0e14]/84 border border-white/14 rounded-lg p-1 sm:p-1.5">
              <svg
                viewBox="0 0 152 152"
                className="hud-minimap-svg block"
                aria-label="Circuit minimap"
              >
                <polygon
                  points={minimapPolyline}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.32)"
                  strokeWidth="8.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <polygon
                  points={minimapPolyline}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <circle
                  cx={minimap.startPoint.x}
                  cy={minimap.startPoint.y}
                  r="4"
                  fill="#facc15"
                  stroke="#0b0e14"
                  strokeWidth="1.5"
                />

                {telemetry.minimapRacers
                  .filter((r) => !r.isPlayer)
                  .map((r) => {
                    const mx = minimap.offsetX + (r.x - minimap.minX) * minimap.scale;
                    const my = minimap.offsetY + (r.z - minimap.minZ) * minimap.scale;
                    return (
                      <circle
                        key={r.id}
                        cx={mx.toFixed(1)}
                        cy={my.toFixed(1)}
                        r="2.4"
                        fill={r.color}
                        stroke="#0b0e14"
                        strokeWidth="0.9"
                      />
                    );
                  })}

                <g
                  transform={`translate(${playerMapX.toFixed(1)}, ${playerMapY.toFixed(1)}) rotate(${markerRotationDeg.toFixed(1)})`}
                >
                  <polygon
                    points="0,-7.2 5.2,5.6 0,3.0 -5.2,5.6"
                    fill="#ef4444"
                    stroke="#ffffff"
                    strokeWidth="1.3"
                  />
                </g>
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* CENTER-UPPER OVERLAY: Race Start Countdown Only */}
      {telemetry.countdownText !== null && (
        <div className="fixed inset-x-0 top-[14%] flex flex-col items-center gap-2 pointer-events-none px-4">
          <div className="bg-[#0b0e14]/90 border border-white/18 rounded-xl px-7 py-4 sm:px-8 sm:py-5 flex flex-col items-center shadow-2xl">
            <div className="flex items-center gap-3 mb-2.5" aria-hidden="true">
              {[1, 2, 3].map((idx) => {
                const isLitGreen = isGoCountdown;
                const isLitRed = !isGoCountdown && idx <= litRedLights;
                return (
                  <span
                    key={idx}
                    className={`w-6 h-3 rounded-sm border ${
                      isLitGreen
                        ? 'bg-[#22c55e] border-emerald-300'
                        : isLitRed
                          ? 'bg-[#ef4444] border-red-300'
                          : 'bg-slate-800 border-white/10'
                    }`}
                  />
                );
              })}
            </div>

            <div
              className={`font-display italic font-bold leading-none tracking-tight ${
                isGoCountdown
                  ? 'text-5xl sm:text-7xl text-[#22c55e]'
                  : 'text-5xl sm:text-7xl text-white'
              }`}
            >
              {telemetry.countdownText}
            </div>
            <div className="text-[11px] font-medium tracking-wider text-slate-400 mt-2">
              {isGoCountdown
                ? isTimeTrial
                  ? 'CLOCK RUNNING · PUSH HARD'
                  : 'GREEN FLAG · 30 CARS LIVE'
                : isTimeTrial
                  ? 'TIME TRIAL · READY ON LINE'
                  : 'HOLD ON 30-CAR STARTING GRID'}
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM PERIMETER ROW */}
      {touchButtonsVisible ? (
        <div className="flex items-end justify-center pb-0.5 sm:pb-1">
          {telemetry.controllerMode !== 'auto_accelerate_tilt' &&
            telemetry.controllerMode !== 'motion' && (
            <div
              className={`bg-[#0b0e14]/86 border rounded-lg px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex items-center gap-2 sm:gap-3 max-w-[calc(100vw-290px)] min-w-[130px] overflow-hidden ${
                telemetry.isSlowed
                  ? 'border-red-500/80 shadow-[0_0_16px_rgba(239,68,68,0.4)]'
                  : telemetry.isBoosting
                    ? 'border-sky-400/75 shadow-[0_0_16px_rgba(56,189,248,0.35)]'
                    : telemetry.inSlipstream
                      ? 'border-emerald-400/70'
                      : 'border-white/14'
              }`}
            >
              <div className="flex items-baseline gap-1 shrink-0">
                <span
                  className={`font-telemetry font-bold text-lg sm:text-2xl leading-none ${
                    telemetry.isSlowed
                      ? 'text-red-400'
                      : telemetry.isBoosting
                        ? 'text-sky-300'
                        : telemetry.inSlipstream
                          ? 'text-emerald-300'
                          : 'text-white'
                  }`}
                >
                  {telemetry.speedKmh}
                </span>
                <span className="text-[8px] sm:text-[10px] font-semibold tracking-wider text-slate-400">
                  KM/H
                </span>
              </div>
              <div className="w-px h-5 bg-white/12 shrink-0" aria-hidden="true" />
              <div className="flex items-center gap-1 text-xs shrink-0">
                <span className="text-slate-400 text-[9px]">G</span>
                <span className="font-telemetry font-bold text-xs sm:text-sm text-amber-400">
                  {telemetry.gear}
                </span>
              </div>
              <div className="w-px h-5 bg-white/12 hidden sm:block shrink-0" aria-hidden="true" />
              <div className="hidden sm:flex flex-col gap-0.5 min-w-[52px]">
                <div className="flex items-center justify-between gap-1 text-[9px] font-semibold tracking-wider">
                  <span className="inline-flex items-center gap-0.5 text-sky-400">
                    <Zap className="w-2.5 h-2.5" />
                    NOS
                  </span>
                  <span className="font-telemetry text-slate-200">{telemetry.boostCharge}%</span>
                </div>
                <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-75 ${
                      telemetry.isBoosting ? 'bg-sky-300' : 'bg-sky-500'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.boostCharge))}%` }}
                  />
                </div>
              </div>
              <div className="w-px h-5 bg-white/12 hidden md:block shrink-0" aria-hidden="true" />
              <div className="hidden md:flex flex-col gap-0.5 min-w-[50px]">
                <div className="flex items-center justify-between gap-1 text-[9px] font-semibold tracking-wider">
                  <span className="text-slate-400">TIRE</span>
                  <span
                    className={`font-telemetry ${
                      telemetry.tireGrip < 50
                        ? 'text-red-400'
                        : telemetry.tireGrip < 72
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {telemetry.tireGrip}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-150 ${
                      telemetry.tireGrip < 50
                        ? 'bg-red-500'
                        : telemetry.tireGrip < 72
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.tireGrip))}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-end justify-between gap-4">
          {/* Bottom-Left: Collapsible Desktop Keyboard Controls Strip */}
          <div className="flex flex-col items-start">
            <div className="pointer-events-auto hidden md:flex flex-col items-start">
              <button
                type="button"
                onClick={() => setShowControls((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-300 bg-[#0b0e14]/85 border border-white/14 rounded-md hover:text-white transition-colors cursor-pointer"
              >
                <span>Controls</span>
                {showControls ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              </button>

              {showControls && (
                <div className="mt-1.5 bg-[#0b0e14]/86 border border-white/14 rounded-lg px-3.5 py-2 text-[11px] text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1 max-w-[540px]">
                  <span>
                    <strong className="font-telemetry text-amber-300">W/↑</strong> Accel
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-telemetry text-amber-300">S/↓</strong> Brake/Rev
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-telemetry text-amber-300">A/D</strong> Steer
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-telemetry text-sky-300">Shift</strong> Boost
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-telemetry text-amber-300">Space</strong> Handbrake
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-telemetry text-amber-300">C</strong> Camera
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-telemetry text-amber-300">R</strong> Reset
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Bottom-Right: Digital Speedometer (KM/H), Gear, Curved Tachometer, Speed Booster & Tire Grip */}
          <div
            className={`bg-[#0b0e14]/88 border rounded-lg px-4 py-3 sm:px-5 sm:py-3.5 min-w-[178px] sm:min-w-[210px] flex flex-col items-center ${
              telemetry.isSlowed
                ? 'border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.34)]'
                : telemetry.isBoosting
                  ? 'border-sky-400/70 shadow-[0_0_20px_rgba(56,189,248,0.28)]'
                  : telemetry.inSlipstream
                    ? 'border-emerald-400/70'
                    : 'border-white/14'
            }`}
          >
            <div className="relative w-[132px] sm:w-[144px] h-[76px] sm:h-[84px] flex items-end justify-center">
              <svg
                width="144"
                height="82"
                viewBox="0 0 144 82"
                className="absolute inset-0 w-full h-full overflow-visible"
                aria-hidden="true"
              >
                <path
                  d="M 16 74 A 56 56 0 0 1 128 74"
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.2)"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <path
                  d="M 16 74 A 56 56 0 0 1 128 74"
                  fill="none"
                  stroke={
                    telemetry.isSlowed
                      ? '#ef4444'
                      : telemetry.isBoosting
                        ? '#38bdf8'
                        : rpmStrokeColor
                  }
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={arcCircumference}
                  strokeDashoffset={arcDashOffset}
                />
              </svg>

              <div className="relative text-center pb-0.5">
                <div
                  className={`font-telemetry font-bold text-3xl sm:text-4xl leading-none tracking-tight ${
                    telemetry.isSlowed
                      ? 'text-red-400'
                      : telemetry.isBoosting
                        ? 'text-sky-300'
                        : telemetry.inSlipstream
                          ? 'text-emerald-300'
                          : 'text-white'
                  }`}
                >
                  {telemetry.speedKmh}
                </div>
                <div className="text-[10px] sm:text-[11px] font-semibold tracking-widest text-slate-400 mt-1">
                  KM/H
                </div>
              </div>
            </div>

            <div className="w-full mt-2 pt-2 border-t border-white/12 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 text-[11px]">Gear</span>
                <span className="font-telemetry font-bold text-sm text-amber-400 w-4 text-center">
                  {telemetry.gear}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-semibold">
                {telemetry.isSlowed ? (
                  <span className="text-red-400">SLOWED</span>
                ) : telemetry.isBoosting ? (
                  <span className="text-sky-300 inline-flex items-center gap-1">
                    <Zap className="w-3 h-3" />
                    BOOST
                  </span>
                ) : telemetry.inSlipstream ? (
                  <span className="text-emerald-300">DRAFT</span>
                ) : telemetry.isHandbraking ? (
                  <span className="text-amber-400">HANDBRAKE</span>
                ) : telemetry.isBraking ? (
                  <span className="text-red-400">BRAKE</span>
                ) : (
                  <span className="text-slate-400">RPM {Math.round(rpmClamped * 9000)}</span>
                )}
              </div>
            </div>

            {/* Speed Booster Charge Bar */}
            <div className="w-full mt-2 pt-1.5 border-t border-white/10">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider mb-1">
                <span className="inline-flex items-center gap-1 text-sky-400">
                  <Zap className="w-3 h-3" />
                  SPEED BOOSTER
                </span>
                <span className="font-telemetry text-slate-200">{telemetry.boostCharge}%</span>
              </div>
              <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${
                    telemetry.isBoosting
                      ? 'bg-gradient-to-r from-sky-400 to-cyan-200'
                      : 'bg-sky-500'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, telemetry.boostCharge))}%` }}
                />
              </div>
            </div>

            {/* Real Motorsport Tire Grip Indicator */}
            <div className="w-full mt-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider mb-1">
                <span className="text-slate-400">TIRE GRIP</span>
                <span
                  className={`font-telemetry ${
                    telemetry.tireGrip < 50
                      ? 'text-red-400'
                      : telemetry.tireGrip < 72
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {telemetry.tireGrip}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/12 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-150 ${
                    telemetry.tireGrip < 50
                      ? 'bg-red-500'
                      : telemetry.tireGrip < 72
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, telemetry.tireGrip))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile & Tablet 9-Mode Interactive Touch / Tilt / Motion / Gamepad Overlay */}
      {renderTouchOverlay && (
        <TouchControllerOverlay
          controllerMode={telemetry.controllerMode}
          gamepadName={telemetry.gamepadName}
          boostCharge={telemetry.boostCharge}
          isBoosting={telemetry.isBoosting}
          onVirtualInput={onVirtualInput}
          onClearInput={onClearVirtualInput}
          onOpenControllerPicker={onOpenControllerPicker}
        />
      )}
    </div>
  );
}
