import { Check, Gamepad2, Smartphone, Volume2, VolumeX, X } from 'lucide-react';
import type { ControllerMode } from '../game/types';
import { CONTROLLER_MODE_OPTIONS } from '../game/carCustomization';

interface ControllerSettingsModalProps {
  controllerMode: ControllerMode;
  gamepadName: string | null;
  showTouchControls: boolean;
  isMuted: boolean;
  masterVolume: number;
  onSelectController: (mode: ControllerMode) => void;
  onToggleTouchControls: (enabled: boolean) => void;
  onToggleMute: () => void;
  onChangeVolume: (volume: number) => void;
  onClose: () => void;
}

export function ControllerSettingsModal({
  controllerMode,
  gamepadName,
  showTouchControls,
  isMuted,
  masterVolume,
  onSelectController,
  onToggleTouchControls,
  onToggleMute,
  onChangeVolume,
  onClose,
}: ControllerSettingsModalProps) {
  const volumePercent = Math.round(masterVolume * 100);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#080b11]/84 safe-modal-inset">
      <div className="w-full max-w-2xl max-h-[94dvh] bg-[#0f141e] border border-white/16 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Compact Header */}
        <div className="px-4 py-2.5 sm:px-5 sm:py-3.5 border-b border-white/12 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Gamepad2 className="w-4 h-4 sm:w-5 sm:h-5 text-[#ef4444] shrink-0" />
            <div className="min-w-0">
              <div className="text-[9px] sm:text-[10px] font-semibold tracking-wider text-[#ef4444]">
                CONTROLS & AUDIO
              </div>
              <h2 className="font-display italic font-bold text-lg sm:text-2xl leading-none text-white truncate">
                CONTROLLER SETUP
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close controller setup"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4 space-y-3 sm:space-y-4">
          {/* On-Screen Touch Controls Toggle */}
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white/4 border border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] sm:text-xs font-semibold text-white truncate">
                  On-Screen Touch Controller
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                  Auto-enabled on phones & tablets; toggle anytime on desktop
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onToggleTouchControls(!showTouchControls)}
              className={`px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                showTouchControls
                  ? 'bg-[#dc2626] text-white'
                  : 'bg-white/10 text-slate-300 hover:bg-white/16'
              }`}
            >
              {showTouchControls ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* 9 Controller Schemes */}
          <div>
            <div className="flex items-center justify-between mb-2 gap-2">
              <h3 className="text-[11px] sm:text-xs font-semibold tracking-wider text-slate-300">
                Select Controller ({CONTROLLER_MODE_OPTIONS.length} Modes)
              </h3>
              {gamepadName && (
                <span className="text-[10px] sm:text-[11px] font-medium text-emerald-400 truncate max-w-[190px]">
                  Connected: {gamepadName}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2">
              {CONTROLLER_MODE_OPTIONS.map((opt) => {
                const isSelected = controllerMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSelectController(opt.id);
                      if (opt.id !== 'external_gamepad' && !showTouchControls) {
                        onToggleTouchControls(true);
                      }
                    }}
                    className={`text-left p-2 sm:p-2.5 rounded-lg border transition-colors cursor-pointer min-w-0 ${
                      isSelected
                        ? 'bg-[#dc2626]/22 border-[#ef4444] text-white'
                        : 'bg-white/4 hover:bg-white/8 border-white/10 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] sm:text-xs font-semibold leading-tight truncate">
                        {opt.label}
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5 leading-snug line-clamp-2">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sound Settings */}
          <div className="pt-3 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <div className="flex items-center gap-2 text-slate-200 font-medium">
                {isMuted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-amber-400" />
                )}
                <label htmlFor="hud-volume-slider">Master Volume</label>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-telemetry font-semibold text-amber-400">
                  {isMuted ? 'MUTED' : `${volumePercent}%`}
                </span>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer"
                >
                  {isMuted ? 'Unmute' : 'Mute'}
                </button>
              </div>
            </div>
            <input
              id="hud-volume-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={isMuted ? 0 : volumePercent}
              onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
              className="w-full accent-[#dc2626] cursor-pointer"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 sm:px-5 sm:py-3 border-t border-white/12 bg-[#0b0e14]/90 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 sm:py-2.5 bg-[#dc2626] hover:bg-[#ef4444] text-white font-display font-bold text-xs sm:text-sm tracking-wider rounded-lg transition-colors cursor-pointer min-h-[38px]"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}
