import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Gamepad2,
  RotateCcw,
  Zap,
} from 'lucide-react';
import type { ControllerMode, VirtualInputState } from '../game/types';

interface TouchControllerOverlayProps {
  controllerMode: ControllerMode;
  gamepadName: string | null;
  boostCharge: number;
  isBoosting: boolean;
  onVirtualInput: (partial: Partial<VirtualInputState>) => void;
  onClearInput: () => void;
  onOpenControllerPicker: () => void;
}

interface DeviceOrientationWithPermission extends DeviceOrientationEvent {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/**
 * Reusable tactile multi-touch hold button with pointer capture so simultaneous
 * steering + throttle/brake works smoothly across phones and tablets.
 */
function HoldButton({
  label,
  subLabel,
  activeClass,
  baseClass,
  className = '',
  onChange,
  children,
}: {
  label?: string;
  subLabel?: string;
  activeClass: string;
  baseClass: string;
  className?: string;
  onChange: (pressed: boolean) => void;
  children?: React.ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const activePointerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (activePointerRef.current !== null) {
        onChange(false);
      }
    };
  }, [onChange]);

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    activePointerRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setPressed(true);
    onChange(true);
  };

  const handleRelease = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    e.preventDefault();
    activePointerRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setPressed(false);
    onChange(false);
  };

  return (
    <button
      type="button"
      onPointerDown={handleDown}
      onPointerUp={handleRelease}
      onPointerCancel={handleRelease}
      onLostPointerCapture={() => {
        if (activePointerRef.current !== null) {
          activePointerRef.current = null;
          setPressed(false);
          onChange(false);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none flex flex-col items-center justify-center rounded-xl border font-display font-bold tracking-wider transition-transform cursor-pointer ${
        pressed ? `${activeClass} scale-[0.95]` : baseClass
      } ${className}`}
    >
      {children}
      {label && <span className="leading-none">{label}</span>}
      {subLabel && <span className="text-[10px] font-sans font-medium opacity-75 mt-0.5">{subLabel}</span>}
    </button>
  );
}

/**
 * Interactive rotary motorsport steering wheel for touch/tablet play.
 * Dragging left/right or rotating around the wheel rim outputs smooth analog steerAxis (+1 left, -1 right).
 */
function SteeringWheelControl({
  onSteerAxis,
}: {
  onSteerAxis: (axis: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startAngleRef = useRef(0);
  const startXRef = useRef(0);
  const [wheelDeg, setWheelDeg] = useState(0);

  const MAX_DEG = 125;

  const resetWheel = useCallback(() => {
    pointerIdRef.current = null;
    setWheelDeg(0);
    onSteerAxis(0);
  }, [onSteerAxis]);

  useEffect(() => {
    return () => {
      onSteerAxis(0);
    };
  }, [onSteerAxis]);

  const computeAngleFromCenter = (clientX: number, clientY: number): number => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    startAngleRef.current = computeAngleFromCenter(e.clientX, e.clientY);
    startXRef.current = e.clientX;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();

    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const distFromCenter = Math.hypot(e.clientX - cx, e.clientY - cy);

    let deg: number;
    if (distFromCenter > 22) {
      // Natural rotary steering around wheel rim
      const currAngle = computeAngleFromCenter(e.clientX, e.clientY);
      let delta = currAngle - startAngleRef.current;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      deg = Math.max(-MAX_DEG, Math.min(MAX_DEG, delta * 1.25));
    } else {
      // Smooth horizontal fallback near wheel hub
      const dx = e.clientX - startXRef.current;
      deg = Math.max(-MAX_DEG, Math.min(MAX_DEG, dx * 1.65));
    }

    setWheelDeg(deg);
    // Clockwise (+deg) = steer right (-axis), Counter-clockwise (-deg) = steer left (+axis)
    onSteerAxis(-deg / MAX_DEG);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetWheel();
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={resetWheel}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Steering Wheel Control"
      className="touch-none select-none relative w-[134px] h-[134px] sm:w-[154px] sm:h-[154px] rounded-full bg-[#0b0e14]/72 border border-white/16 flex items-center justify-center cursor-grab active:cursor-grabbing"
    >
      <svg
        viewBox="0 0 140 140"
        className="w-[122px] h-[122px] sm:w-[140px] sm:h-[140px] pointer-events-none"
        style={{ transform: `rotate(${wheelDeg.toFixed(1)}deg)` }}
      >
        {/* Outer rim */}
        <circle
          cx="70"
          cy="70"
          r="56"
          fill="none"
          stroke="#1e2536"
          strokeWidth="16"
        />
        <circle
          cx="70"
          cy="70"
          r="56"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.5"
        />
        {/* Red top-center motorsport stripe */}
        <rect x="65" y="6" width="10" height="16" rx="2" fill="#ef4444" />
        {/* 3 Metallic spokes */}
        <line x1="20" y1="70" x2="120" y2="70" stroke="#94a3b8" strokeWidth="10" strokeLinecap="round" />
        <line x1="70" y1="70" x2="70" y2="120" stroke="#94a3b8" strokeWidth="11" strokeLinecap="round" />
        {/* Center hub */}
        <circle cx="70" cy="70" r="18" fill="#0f141e" stroke="#ef4444" strokeWidth="2.5" />
        <circle cx="70" cy="70" r="5" fill="#f8fafc" />
      </svg>
    </div>
  );
}

/**
 * Analog virtual thumb joystick for smooth steering on phones and tablets.
 */
function VirtualJoystickControl({
  onSteerAxis,
}: {
  onSteerAxis: (axis: number) => void;
}) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const MAX_RADIUS = 44;

  const resetStick = useCallback(() => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onSteerAxis(0);
  }, [onSteerAxis]);

  useEffect(() => {
    return () => {
      onSteerAxis(0);
    };
  }, [onSteerAxis]);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });

    const normX = dx / MAX_RADIUS;
    const deadzone = 0.08;
    if (Math.abs(normX) < deadzone) {
      onSteerAxis(0);
    } else {
      const scaled = (Math.abs(normX) - deadzone) / (1 - deadzone);
      // Left (-dx) -> +steerAxis, Right (+dx) -> -steerAxis
      onSteerAxis(-Math.sign(normX) * Math.min(1, scaled));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetStick();
  };

  return (
    <div
      ref={baseRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={resetStick}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Joystick Steering Control"
      className="touch-none select-none relative w-[132px] h-[132px] sm:w-[148px] sm:h-[148px] rounded-full bg-[#0b0e14]/78 border border-white/20 flex items-center justify-center cursor-grab active:cursor-grabbing"
    >
      {/* Inner guide ring & horizontal steering crosshair */}
      <div className="w-[74px] h-[74px] rounded-full border border-white/10 pointer-events-none" />
      <div className="absolute inset-x-4 h-px bg-white/10 pointer-events-none" />
      <div className="absolute inset-y-4 w-px bg-white/10 pointer-events-none" />

      {/* Movable thumbstick knob */}
      <div
        className="absolute w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#dc2626] border-2 border-white/80 shadow-lg pointer-events-none flex items-center justify-center"
        style={{
          transform: `translate3d(${knobOffset.x.toFixed(1)}px, ${knobOffset.y.toFixed(1)}px, 0)`,
        }}
      >
        <div className="w-5 h-5 rounded-full bg-white/25" />
      </div>
    </div>
  );
}

/**
 * Full 7-mode Mobile & Tablet Controller Overlay:
 * 1. Classic
 * 2. Classic Inverted
 * 3. Auto Accelerate
 * 4. Auto Accelerate with Tilt
 * 5. External Gamepad
 * 6. Steering Wheel
 * 7. Joystick
 */
export function TouchControllerOverlay({
  controllerMode,
  gamepadName,
  boostCharge,
  isBoosting,
  onVirtualInput,
  onClearInput,
  onOpenControllerPicker,
}: TouchControllerOverlayProps) {
  const [tiltAxis, setTiltAxis] = useState(0);
  const [tiltAvailable, setTiltAvailable] = useState(false);
  const [needsTiltPermission, setNeedsTiltPermission] = useState(false);
  const neutralTiltRef = useRef<number | null>(null);
  const lastRawTiltRef = useRef<number>(0);

  // Clear virtual inputs whenever controllerMode changes or unmounts
  useEffect(() => {
    onClearInput();
    return () => {
      onClearInput();
    };
  }, [controllerMode, onClearInput]);

  // DeviceOrientation listener for Auto Accelerate with Tilt
  useEffect(() => {
    if (controllerMode !== 'auto_accelerate_tilt') {
      setTiltAxis(0);
      return undefined;
    }

    const DoeCtor =
      typeof DeviceOrientationEvent !== 'undefined'
        ? (DeviceOrientationEvent as unknown as DeviceOrientationWithPermission)
        : null;

    if (DoeCtor && typeof DoeCtor.requestPermission === 'function') {
      setNeedsTiltPermission(true);
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma === null && event.beta === null) return;
      setTiltAvailable(true);
      setNeedsTiltPermission(false);

      const angle = window.screen?.orientation?.angle ?? 0;
      let rawTilt = 0;
      if (angle === 90) {
        rawTilt = event.beta ?? 0;
      } else if (angle === -90 || angle === 270) {
        rawTilt = -(event.beta ?? 0);
      } else if (angle === 180) {
        rawTilt = -(event.gamma ?? 0);
      } else {
        rawTilt = event.gamma ?? 0;
      }

      lastRawTiltRef.current = rawTilt;
      if (neutralTiltRef.current === null) {
        neutralTiltRef.current = rawTilt;
      }

      const relative = rawTilt - neutralTiltRef.current;
      const deadzone = 3.0;
      const maxTiltDeg = 28.0;
      let axis = 0;
      if (Math.abs(relative) > deadzone) {
        const scaled = (Math.abs(relative) - deadzone) / (maxTiltDeg - deadzone);
        // Tilting right (+relative) steers right (-axis), tilting left (-relative) steers left (+axis)
        axis = -Math.sign(relative) * Math.min(1, scaled);
      }

      setTiltAxis(axis);
      onVirtualInput({ steerAxis: axis });
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      neutralTiltRef.current = null;
      onVirtualInput({ steerAxis: 0 });
    };
  }, [controllerMode, onVirtualInput]);

  const handleRequestTiltPermission = async () => {
    try {
      const DoeCtor = DeviceOrientationEvent as unknown as DeviceOrientationWithPermission;
      if (typeof DoeCtor?.requestPermission === 'function') {
        const result = await DoeCtor.requestPermission();
        if (result === 'granted') {
          setNeedsTiltPermission(false);
          neutralTiltRef.current = null;
        }
      }
    } catch {
      // Ignore denied permission safely
    }
  };

  const handleRecenterTilt = () => {
    neutralTiltRef.current = lastRawTiltRef.current;
    setTiltAxis(0);
    onVirtualInput({ steerAxis: 0 });
  };

  const setLeft = useCallback((left: boolean) => onVirtualInput({ left }), [onVirtualInput]);
  const setRight = useCallback((right: boolean) => onVirtualInput({ right }), [onVirtualInput]);
  const setGas = useCallback((accelerate: boolean) => onVirtualInput({ accelerate }), [onVirtualInput]);
  const setBrake = useCallback((brake: boolean) => onVirtualInput({ brake }), [onVirtualInput]);
  const setDrift = useCallback((handbrake: boolean) => onVirtualInput({ handbrake }), [onVirtualInput]);
  const setBoost = useCallback((boost: boolean) => onVirtualInput({ boost }), [onVirtualInput]);
  const setSteerAxis = useCallback((steerAxis: number) => onVirtualInput({ steerAxis }), [onVirtualInput]);

  const boostReady = boostCharge >= 5 || isBoosting;

  const boostButton = (sizeClass = 'px-3.5 h-10 text-xs') => (
    <HoldButton
      onChange={setBoost}
      baseClass={
        isBoosting
          ? 'bg-sky-500 border-cyan-200 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.65)]'
          : boostReady
            ? 'bg-[#082032]/90 border-sky-400/65 text-sky-300'
            : 'bg-[#0b0e14]/75 border-white/15 text-slate-500'
      }
      activeClass="bg-sky-400 border-cyan-100 text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.85)]"
      className={sizeClass}
    >
      <span className="inline-flex items-center gap-1 leading-none">
        <Zap className="w-3.5 h-3.5" />
        <span>BOOST</span>
        <span className="font-telemetry text-[10px] opacity-85">{boostCharge}%</span>
      </span>
    </HoldButton>
  );

  // Shared button blocks
  const steerButtons = (
    <div className="flex items-center gap-2.5 sm:gap-3">
      <HoldButton
        onChange={setLeft}
        baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
        activeClass="bg-[#dc2626] border-red-300 text-white"
        className="w-[70px] h-[66px] sm:w-[82px] sm:h-[76px]"
      >
        <ChevronLeft className="w-8 h-8" />
      </HoldButton>
      <HoldButton
        onChange={setRight}
        baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
        activeClass="bg-[#dc2626] border-red-300 text-white"
        className="w-[70px] h-[66px] sm:w-[82px] sm:h-[76px]"
      >
        <ChevronRight className="w-8 h-8" />
      </HoldButton>
    </div>
  );

  const pedalCluster = (align: 'left' | 'right') => (
    <div className={`flex flex-col ${align === 'right' ? 'items-end' : 'items-start'} gap-2`}>
      <div className="flex items-center gap-2">
        {align === 'right' ? (
          <>
            {boostButton('px-3 h-10 text-[11px]')}
            <HoldButton
              label="DRIFT"
              onChange={setDrift}
              baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
              activeClass="bg-amber-500 border-amber-200 text-slate-950"
              className="px-3.5 h-10 text-[11px]"
            />
          </>
        ) : (
          <>
            <HoldButton
              label="DRIFT"
              onChange={setDrift}
              baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
              activeClass="bg-amber-500 border-amber-200 text-slate-950"
              className="px-3.5 h-10 text-[11px]"
            />
            {boostButton('px-3 h-10 text-[11px]')}
          </>
        )}
      </div>
      <div className="flex items-end gap-2.5 sm:gap-3">
        {align === 'right' ? (
          <>
            <HoldButton
              label="BRAKE"
              subLabel="REV"
              onChange={setBrake}
              baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
              activeClass="bg-[#dc2626] border-red-200 text-white"
              className="w-[66px] h-[64px] sm:w-[76px] sm:h-[72px] text-xs"
            />
            <HoldButton
              label="GAS"
              onChange={setGas}
              baseClass="bg-[#111c17]/90 border-emerald-400/55 text-emerald-300"
              activeClass="bg-emerald-500 border-emerald-200 text-slate-950"
              className="w-[70px] h-[86px] sm:w-[82px] sm:h-[98px] text-sm"
            />
          </>
        ) : (
          <>
            <HoldButton
              label="GAS"
              onChange={setGas}
              baseClass="bg-[#111c17]/90 border-emerald-400/55 text-emerald-300"
              activeClass="bg-emerald-500 border-emerald-200 text-slate-950"
              className="w-[70px] h-[86px] sm:w-[82px] sm:h-[98px] text-sm"
            />
            <HoldButton
              label="BRAKE"
              subLabel="REV"
              onChange={setBrake}
              baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
              activeClass="bg-[#dc2626] border-red-200 text-white"
              className="w-[66px] h-[64px] sm:w-[76px] sm:h-[72px] text-xs"
            />
          </>
        )}
      </div>
    </div>
  );

  // 5. External Gamepad minimal bar
  if (controllerMode === 'external_gamepad') {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-15 flex justify-center px-4">
        <div className="pointer-events-auto bg-[#0b0e14]/88 border border-white/16 rounded-lg px-4 py-2 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-200">
          <div className="inline-flex items-center gap-2">
            <Gamepad2 className={`w-4 h-4 ${gamepadName ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span className="font-semibold text-white">
              {gamepadName ? gamepadName.slice(0, 32) : 'Waiting for External Gamepad'}
            </span>
          </div>
          <span className="text-slate-400 hidden sm:inline">
            {gamepadName
              ? 'L-Stick Steer · R2 Gas · L2 Brake · LB Boost · B Drift · Y Cam'
              : 'Connect Bluetooth or USB controller & press any button'}
          </span>
          <button
            type="button"
            onClick={onOpenControllerPicker}
            className="px-2.5 py-1 text-[11px] font-medium bg-white/10 hover:bg-white/16 rounded text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            Switch
          </button>
        </div>
      </div>
    );
  }

  // 4. Auto Accelerate with Tilt
  if (controllerMode === 'auto_accelerate_tilt') {
    const indicatorPct = 50 - tiltAxis * 45; // 5%..95%
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-3">
        {/* Left: Boost + Drift + fallback left nudge when tilt sensor is unavailable */}
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          {boostButton('px-3.5 h-11 text-xs')}
          <HoldButton
            label="DRIFT"
            onChange={setDrift}
            baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
            activeClass="bg-amber-500 border-amber-200 text-slate-950"
            className="w-[82px] h-[48px] text-xs"
          />
          {!tiltAvailable && (
            <HoldButton
              onChange={setLeft}
              baseClass="bg-[#0b0e14]/78 border-white/18 text-slate-200"
              activeClass="bg-[#dc2626] border-red-300 text-white"
              className="w-[62px] h-[50px]"
            >
              <ChevronLeft className="w-6 h-6" />
            </HoldButton>
          )}
        </div>

        {/* Center: Tilt meter + Auto-Gas indicator + Recenter / Permission */}
        <div className="pointer-events-auto flex flex-col items-center gap-1.5 mb-1">
          {needsTiltPermission && (
            <button
              type="button"
              onClick={handleRequestTiltPermission}
              className="px-3.5 py-1.5 bg-[#dc2626] hover:bg-[#ef4444] text-white text-xs font-display font-bold tracking-wider rounded-lg cursor-pointer"
            >
              ENABLE TILT SENSOR
            </button>
          )}
          <div className="bg-[#0b0e14]/86 border border-white/15 rounded-lg px-3.5 py-2 flex items-center gap-3">
            <Compass className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="flex flex-col items-center">
              <div className="text-[10px] font-semibold tracking-wider text-emerald-400">
                AUTO GAS · TILT STEER
              </div>
              <div className="relative w-28 sm:w-36 h-2 bg-white/12 rounded-full mt-1 overflow-hidden">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/40" />
                <div
                  className="absolute top-0 bottom-0 w-3 -ml-1.5 rounded-full bg-[#ef4444]"
                  style={{ left: `${indicatorPct.toFixed(1)}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleRecenterTilt}
              title="Recenter neutral tilt angle"
              className="p-1.5 text-slate-300 hover:text-white bg-white/8 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Brake + fallback right nudge when tilt sensor is unavailable */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <HoldButton
            label="BRAKE"
            subLabel="REV"
            onChange={setBrake}
            baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
            activeClass="bg-[#dc2626] border-red-200 text-white"
            className="w-[74px] h-[64px] text-xs"
          />
          {!tiltAvailable && (
            <HoldButton
              onChange={setRight}
              baseClass="bg-[#0b0e14]/78 border-white/18 text-slate-200"
              activeClass="bg-[#dc2626] border-red-300 text-white"
              className="w-[62px] h-[50px]"
            >
              <ChevronRight className="w-6 h-6" />
            </HoldButton>
          )}
        </div>
      </div>
    );
  }

  // 3. Auto Accelerate (split left/right steering + brake, boost & drift)
  if (controllerMode === 'auto_accelerate') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-3">
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          <HoldButton
            label="DRIFT"
            onChange={setDrift}
            baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
            activeClass="bg-amber-500 border-amber-200 text-slate-950"
            className="px-4 h-10 text-xs"
          />
          <HoldButton
            onChange={setLeft}
            baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
            activeClass="bg-[#dc2626] border-red-300 text-white"
            className="w-[82px] h-[74px] sm:w-[92px] sm:h-[82px]"
          >
            <ChevronLeft className="w-9 h-9" />
          </HoldButton>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {boostButton('px-3 h-10 text-[11px]')}
            <HoldButton
              label="BRAKE"
              onChange={setBrake}
              baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
              activeClass="bg-[#dc2626] border-red-200 text-white"
              className="px-4 h-10 text-xs"
            />
          </div>
          <HoldButton
            onChange={setRight}
            baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
            activeClass="bg-[#dc2626] border-red-300 text-white"
            className="w-[82px] h-[74px] sm:w-[92px] sm:h-[82px]"
          >
            <ChevronRight className="w-9 h-9" />
          </HoldButton>
        </div>
      </div>
    );
  }

  // 2. Classic Inverted (Pedals left, Steer buttons right)
  if (controllerMode === 'classic_inverted') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-3">
        <div className="pointer-events-auto">{pedalCluster('left')}</div>
        <div className="pointer-events-auto">{steerButtons}</div>
      </div>
    );
  }

  // 6. Steering Wheel (Rotary wheel left, Pedals right)
  if (controllerMode === 'steering_wheel') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-3">
        <div className="pointer-events-auto">
          <SteeringWheelControl onSteerAxis={setSteerAxis} />
        </div>
        <div className="pointer-events-auto">{pedalCluster('right')}</div>
      </div>
    );
  }

  // 7. Joystick (Analog joystick left, Pedals right)
  if (controllerMode === 'joystick') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-3">
        <div className="pointer-events-auto">
          <VirtualJoystickControl onSteerAxis={setSteerAxis} />
        </div>
        <div className="pointer-events-auto">{pedalCluster('right')}</div>
      </div>
    );
  }

  // 1. Classic (Default: Steer buttons left, Pedals right)
  return (
    <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-3">
      <div className="pointer-events-auto">{steerButtons}</div>
      <div className="pointer-events-auto">{pedalCluster('right')}</div>
    </div>
  );
}
