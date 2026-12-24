import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Palette,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CarAppearanceOptions,
  GarageViewAngle,
  SavedCarCustomization,
} from '../game/types';
import {
  BODY_PAINT_SWATCHES,
  CALIPER_COLOR_SWATCHES,
  CAR_PRESETS,
  DEFAULT_CUSTOMIZATION,
  STRIPE_COLOR_SWATCHES,
  findMatchingPreset,
  getColorDisplayName,
  hexToNumber,
  numberToHex,
} from '../game/carCustomization';

interface GarageScreenProps {
  initialCustomization: SavedCarCustomization;
  onPreview: (appearance: CarAppearanceOptions) => void;
  onApply: (customization: SavedCarCustomization) => void;
  onBack: () => void;
  onSetView: (view: GarageViewAngle) => void;
  onSetAutoRotate: (enabled: boolean) => void;
  onZoom: (delta: number) => void;
  onDragOrbit: (deltaRadians: number) => void;
}

const VIEW_ANGLES: Array<{ id: GarageViewAngle; label: string }> = [
  { id: 'three_quarter', label: '3/4' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
];

function isLightColor(colorInt: number): boolean {
  const r = (colorInt >> 16) & 255;
  const g = (colorInt >> 8) & 255;
  const b = colorInt & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 175;
}

export function GarageScreen({
  initialCustomization,
  onPreview,
  onApply,
  onBack,
  onSetView,
  onSetAutoRotate,
  onZoom,
  onDragOrbit,
}: GarageScreenProps) {
  const [draft, setDraft] = useState<SavedCarCustomization>(initialCustomization);
  const [activeView, setActiveView] = useState<GarageViewAngle>('three_quarter');
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [justApplied, setJustApplied] = useState<boolean>(false);

  const isDraggingRef = useRef(false);
  const lastPointerXRef = useRef(0);

  // Sync draft when initialCustomization changes (e.g. reopening garage)
  useEffect(() => {
    setDraft(initialCustomization);
    setJustApplied(false);
  }, [initialCustomization]);

  // Clear temporary "Applied" badge automatically
  useEffect(() => {
    if (!justApplied) return undefined;
    const timer = window.setTimeout(() => setJustApplied(false), 2200);
    return () => window.clearTimeout(timer);
  }, [justApplied]);

  const updateDraft = (next: SavedCarCustomization) => {
    setDraft(next);
    setJustApplied(false);
    onPreview({
      bodyColor: next.bodyColor,
      stripeColor: next.stripeColor,
      caliperColor: next.caliperColor,
    });
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = CAR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateDraft({
      presetId: preset.id,
      bodyColor: preset.bodyColor,
      stripeColor: preset.stripeColor,
      caliperColor: preset.caliperColor,
    });
  };

  const handleSelectBodyColor = (colorValue: number) => {
    const candidate: SavedCarCustomization = {
      ...draft,
      bodyColor: colorValue,
    };
    const matched = findMatchingPreset(candidate);
    updateDraft({
      ...candidate,
      presetId: matched ? matched.id : 'custom',
    });
  };

  const handleSelectStripeColor = (colorValue: number) => {
    const candidate: SavedCarCustomization = {
      ...draft,
      stripeColor: colorValue,
    };
    const matched = findMatchingPreset(candidate);
    updateDraft({
      ...candidate,
      presetId: matched ? matched.id : 'custom',
    });
  };

  const handleSelectCaliperColor = (colorValue: number) => {
    const candidate: SavedCarCustomization = {
      ...draft,
      caliperColor: colorValue,
    };
    const matched = findMatchingPreset(candidate);
    updateDraft({
      ...candidate,
      presetId: matched ? matched.id : 'custom',
    });
  };

  const handleResetDefault = () => {
    updateDraft({ ...DEFAULT_CUSTOMIZATION });
  };

  const handleApply = () => {
    onApply(draft);
    setJustApplied(true);
  };

  const handleViewChange = (view: GarageViewAngle) => {
    setActiveView(view);
    setAutoRotate(false);
    onSetView(view);
  };

  const handleToggleAutoRotate = () => {
    const next = !autoRotate;
    setAutoRotate(next);
    onSetAutoRotate(next);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    lastPointerXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastPointerXRef.current;
    lastPointerXRef.current = e.clientX;
    if (Math.abs(dx) > 0) {
      if (autoRotate) setAutoRotate(false);
      onDragOrbit(-dx * 0.0085);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    onZoom(e.deltaY * 0.0038);
  };

  const matchedPreset = findMatchingPreset(draft);
  const displayName = matchedPreset ? matchedPreset.name : 'Custom GT Edition';
  const bodyColorLabel = matchedPreset
    ? matchedPreset.paintLabel
    : getColorDisplayName(draft.bodyColor, BODY_PAINT_SWATCHES);
  const stripeColorLabel = getColorDisplayName(draft.stripeColor, STRIPE_COLOR_SWATCHES);
  const caliperColorLabel = getColorDisplayName(draft.caliperColor, CALIPER_COLOR_SWATCHES);
  const bodyHex = numberToHex(draft.bodyColor);
  const isCustomBodyColor = !BODY_PAINT_SWATCHES.some((s) => s.value === draft.bodyColor);
  const hasUnsavedChanges =
    draft.bodyColor !== initialCustomization.bodyColor ||
    draft.stripeColor !== initialCustomization.stripeColor ||
    draft.caliperColor !== initialCustomization.caliperColor;

  return (
    <div className="fixed inset-0 z-20 flex flex-row pointer-events-none overflow-hidden">
      {/* Left Docked Customization Panel */}
      <aside className="pointer-events-auto w-[268px] sm:w-[320px] md:w-[368px] h-full bg-[#0b0e14]/94 border-r border-white/14 flex flex-col shrink-0">
        {/* Panel Header */}
        <div className="px-4 py-2.5 sm:px-5 sm:py-3.5 border-b border-white/12 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold tracking-wider text-[#ef4444]">
              VEHICLE GARAGE
            </div>
            <h1 className="font-display italic font-bold text-lg sm:text-2xl leading-tight text-white truncate">
              APEX GT CUSTOMIZER
            </h1>
          </div>

          <button
            type="button"
            onClick={handleResetDefault}
            title="Reset to default GT Red Edition"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white bg-white/6 hover:bg-white/12 border border-white/12 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        {/* Scrollable Customization Controls */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 sm:px-5 sm:py-4 space-y-4 sm:space-y-5">
          {/* Section 1: Vehicle Presets */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold tracking-wider text-slate-300">
                Vehicle Presets
              </h2>
              <span className="text-[11px] text-slate-400">6 Editions</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {CAR_PRESETS.map((preset) => {
                const isSelected = matchedPreset?.id === preset.id;
                const pBodyHex = numberToHex(preset.bodyColor);
                const pStripeHex = numberToHex(preset.stripeColor);
                const pCaliperHex = numberToHex(preset.caliperColor);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#dc2626]/20 border-[#ef4444] text-white'
                        : 'bg-white/4 hover:bg-white/8 border-white/10 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      {/* Dual-tone livery swatch bar */}
                      <div className="flex items-center gap-1">
                        <span
                          className="w-6 h-3.5 rounded-[3px] border border-white/25 inline-block"
                          style={{ backgroundColor: pBodyHex }}
                          aria-hidden="true"
                        />
                        <span
                          className="w-2.5 h-3.5 rounded-[2px] border border-white/20 inline-block"
                          style={{ backgroundColor: pStripeHex }}
                          aria-hidden="true"
                        />
                        <span
                          className="w-2 h-2 rounded-full border border-white/25 inline-block"
                          style={{ backgroundColor: pCaliperHex }}
                          aria-hidden="true"
                        />
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />}
                    </div>

                    <div className="text-xs font-semibold leading-snug truncate">
                      {preset.name.replace(' Edition', '')}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {preset.paintLabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 2: Body Paint Color */}
          <section className="pt-5 border-t border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold tracking-wider text-slate-300">Body Paint</h2>
              <span className="text-[11px] text-slate-400 truncate max-w-[170px]">
                {bodyColorLabel}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2">
              {BODY_PAINT_SWATCHES.map((swatch) => {
                const isSelected = draft.bodyColor === swatch.value;
                const checkDark = isLightColor(swatch.value);
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    onClick={() => handleSelectBodyColor(swatch.value)}
                    title={swatch.name}
                    aria-label={`Body paint ${swatch.name}`}
                    className={`h-9 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                      isSelected
                        ? 'border-white ring-2 ring-[#ef4444] scale-[1.04]'
                        : 'border-white/25 hover:scale-[1.04]'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {isSelected && (
                      <Check
                        className={`w-4 h-4 ${checkDark ? 'text-slate-950' : 'text-white'}`}
                      />
                    )}
                  </button>
                );
              })}

              {/* Custom Color Picker Swatch */}
              <label
                title="Custom body paint color"
                className={`relative h-9 rounded-md border flex items-center justify-center cursor-pointer overflow-hidden transition-transform ${
                  isCustomBodyColor
                    ? 'border-white ring-2 ring-[#ef4444] scale-[1.04]'
                    : 'border-white/25 hover:scale-[1.04]'
                }`}
                style={{
                  backgroundColor: isCustomBodyColor ? bodyHex : '#1e2536',
                }}
              >
                <Palette
                  className={`w-4 h-4 ${
                    isCustomBodyColor && isLightColor(draft.bodyColor)
                      ? 'text-slate-950'
                      : 'text-white'
                  }`}
                />
                <input
                  type="color"
                  aria-label="Custom body paint color picker"
                  value={bodyHex}
                  onChange={(e) => handleSelectBodyColor(hexToNumber(e.target.value, draft.bodyColor))}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
            </div>
          </section>

          {/* Section 3: Racing Stripes */}
          <section className="pt-5 border-t border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold tracking-wider text-slate-300">
                Racing Stripes
              </h2>
              <span className="text-[11px] text-slate-400">{stripeColorLabel}</span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {STRIPE_COLOR_SWATCHES.map((swatch) => {
                const isSelected = draft.stripeColor === swatch.value;
                const checkDark = isLightColor(swatch.value);
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    onClick={() => handleSelectStripeColor(swatch.value)}
                    title={`Stripe ${swatch.name}`}
                    aria-label={`Racing stripe color ${swatch.name}`}
                    className={`h-9 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                      isSelected
                        ? 'border-white ring-2 ring-[#ef4444] scale-[1.04]'
                        : 'border-white/25 hover:scale-[1.04]'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {isSelected && (
                      <Check
                        className={`w-4 h-4 ${checkDark ? 'text-slate-950' : 'text-white'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 4: Brake Calipers */}
          <section className="pt-5 border-t border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold tracking-wider text-slate-300">
                Brake Calipers
              </h2>
              <span className="text-[11px] text-slate-400">{caliperColorLabel}</span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {CALIPER_COLOR_SWATCHES.map((swatch) => {
                const isSelected = draft.caliperColor === swatch.value;
                const checkDark = isLightColor(swatch.value);
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    onClick={() => handleSelectCaliperColor(swatch.value)}
                    title={`Caliper ${swatch.name}`}
                    aria-label={`Brake caliper color ${swatch.name}`}
                    className={`h-9 rounded-md border flex items-center justify-center transition-transform cursor-pointer ${
                      isSelected
                        ? 'border-white ring-2 ring-[#ef4444] scale-[1.04]'
                        : 'border-white/25 hover:scale-[1.04]'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {isSelected && (
                      <Check
                        className={`w-4 h-4 ${checkDark ? 'text-slate-950' : 'text-white'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer Actions: BACK & APPLY */}
        <div className="px-4 py-2.5 sm:px-5 sm:py-3.5 border-t border-white/12 bg-[#080b11]/90 shrink-0">
          {justApplied && (
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              <span>Car configuration saved and applied.</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-white/8 hover:bg-white/14 text-slate-100 text-xs sm:text-sm font-medium rounded-lg border border-white/14 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>BACK</span>
            </button>

            <button
              type="button"
              onClick={handleApply}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#dc2626] hover:bg-[#ef4444] active:scale-[0.98] text-white font-display font-bold text-sm sm:text-base tracking-wider rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" />
              <span>{hasUnsavedChanges ? 'APPLY' : justApplied ? 'APPLIED' : 'APPLY'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Right Interactive 3D Showroom Viewport */}
      <div
        className="pointer-events-auto flex-1 relative h-full cursor-grab active:cursor-grabbing select-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        {/* Top-Right Camera Angle & Zoom Controls */}
        <div
          className="absolute top-3 right-3 sm:top-5 sm:right-5 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="bg-[#0b0e14]/88 border border-white/14 rounded-lg p-1 flex items-center gap-0.5 sm:gap-1">
            {VIEW_ANGLES.map((angle) => {
              const isSelected = activeView === angle.id && !autoRotate;
              return (
                <button
                  key={angle.id}
                  type="button"
                  onClick={() => handleViewChange(angle.id)}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-[#dc2626] text-white'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {angle.label}
                </button>
              );
            })}
          </div>

          <div className="bg-[#0b0e14]/88 border border-white/14 rounded-lg p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={handleToggleAutoRotate}
              title={autoRotate ? 'Pause showcase rotation' : 'Resume showcase rotation'}
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                autoRotate
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-400/35'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Auto-Spin</span>
            </button>

            <div className="w-px h-5 bg-white/12" aria-hidden="true" />

            <button
              type="button"
              onClick={() => onZoom(-1.1)}
              title="Zoom in"
              aria-label="Zoom in"
              className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <ZoomIn className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onZoom(1.1)}
              title="Zoom out"
              aria-label="Zoom out"
              className="inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 text-slate-200 hover:bg-white/10 rounded-md transition-colors cursor-pointer shrink-0"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Bottom-Right Selected Car & Paint Info Plaque */}
        <div
          className="absolute bottom-3 right-3 sm:bottom-5 sm:right-5 bg-[#0b0e14]/90 border border-white/14 rounded-xl px-3.5 py-2.5 sm:px-5 sm:py-4 max-w-[260px] sm:max-w-sm pointer-events-none"
        >
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-[3px] border border-white/30 shrink-0"
              style={{ backgroundColor: bodyHex }}
              aria-hidden="true"
            />
            <h2 className="font-display italic font-bold text-base sm:text-xl leading-none text-white truncate">
              {displayName}
            </h2>
          </div>

          <div className="mt-2.5 hidden sm:grid grid-cols-3 gap-3 text-[11px] border-t border-white/10 pt-2.5">
            <div>
              <div className="text-slate-400">Body Paint</div>
              <div className="text-slate-100 font-medium truncate mt-0.5">{bodyColorLabel}</div>
            </div>
            <div>
              <div className="text-slate-400">Stripes</div>
              <div className="text-slate-100 font-medium truncate mt-0.5">{stripeColorLabel}</div>
            </div>
            <div>
              <div className="text-slate-400">Calipers</div>
              <div className="text-slate-100 font-medium truncate mt-0.5">{caliperColorLabel}</div>
            </div>
          </div>

          <div className="mt-1 sm:mt-2.5 text-[10px] sm:text-[11px] text-slate-400">
            Drag to rotate · Pinch/Scroll to zoom
          </div>
        </div>
      </div>
    </div>
  );
}
