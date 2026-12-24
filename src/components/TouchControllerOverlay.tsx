import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Gamepad2,
  MousePointer2,
  Move,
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

interface SensorPermissionCtor {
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
      className={`touch-none select-none flex flex-col items-center justify-center rounded-xl border font-display font-bold tracking-wider transition-transform cursor-pointer whitespace-nowrap shrink-0 ${
        pressed ? `${activeClass} scale-[0.95]` : baseClass
      } ${className}`}
    >
      {children}
      {label && <span className="leading-none">{label}</span>}
      {subLabel && <span className="text-[9px] font-sans font-medium opacity-75 mt-0.5 leading-none">{subLabel}</span>}
    </button>
  );
}

/**
 * Interactive rotary motorsport steering wheel for touch/tablet play.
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
    if (distFromCenter > 20) {
      const currAngle = computeAngleFromCenter(e.clientX, e.clientY);
      let delta = currAngle - startAngleRef.current;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      deg = Math.max(-MAX_DEG, Math.min(MAX_DEG, delta * 1.25));
    } else {
      const dx = e.clientX - startXRef.current;
      deg = Math.max(-MAX_DEG, Math.min(MAX_DEG, dx * 1.65));
    }

    setWheelDeg(deg);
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
      className="touch-none select-none relative tc-wheel rounded-full bg-[#0b0e14]/76 border border-white/18 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
    >
      <svg
        viewBox="0 0 140 140"
        className="tc-wheel-svg pointer-events-none"
        style={{ transform: `rotate(${wheelDeg.toFixed(1)}deg)` }}
      >
        <circle cx="70" cy="70" r="56" fill="none" stroke="#1e2536" strokeWidth="16" />
        <circle cx="70" cy="70" r="56" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
        <rect x="65" y="6" width="10" height="16" rx="2" fill="#ef4444" />
        <line x1="20" y1="70" x2="120" y2="70" stroke="#94a3b8" strokeWidth="10" strokeLinecap="round" />
        <line x1="70" y1="70" x2="70" y2="120" stroke="#94a3b8" strokeWidth="11" strokeLinecap="round" />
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

  const MAX_RADIUS = 38;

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
      className="touch-none select-none relative tc-joystick rounded-full bg-[#0b0e14]/78 border border-white/20 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
    >
      <div className="w-[62%] h-[62%] rounded-full border border-white/10 pointer-events-none" />
      <div className="absolute inset-x-3 h-px bg-white/10 pointer-events-none" />
      <div className="absolute inset-y-3 w-px bg-white/10 pointer-events-none" />

      <div
        className="absolute w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#dc2626] border-2 border-white/80 shadow-lg pointer-events-none flex items-center justify-center"
        style={{
          transform: `translate3d(${knobOffset.x.toFixed(1)}px, ${knobOffset.y.toFixed(1)}px, 0)`,
        }}
      >
        <div className="w-4 h-4 rounded-full bg-white/25" />
      </div>
    </div>
  );
}

type SensorSensitivity = 'low' | 'med' | 'high';
const SENSITIVITY_MULTIPLIER: Record<SensorSensitivity, number> = {
  low: 0.72,
  med: 1.0,
  high: 1.38,
};
const SENSITIVITY_ORDER: SensorSensitivity[] = ['low', 'med', 'high'];

/**
 * Interactive 1D Tilt Horizon slider for desktop mouse/trackpad & touch fallback.
 * Shows live artificial-horizon bank angle matching steering axis (+1 left, -1 right).
 */
function TiltHorizonControl({
  axis,
  onSteerAxis,
  onRelease,
}: {
  axis: number;
  onSteerAxis: (axis: number) => void;
  onRelease: () => void;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  const updateFromClientX = (clientX: number) => {
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    // Left half -> +steer (left), right half -> -steer (right)
    onSteerAxis(-norm);
  };

  const bankDeg = -axis * 24;
  const indicatorPct = 50 - axis * 44;

  return (
    <div
      ref={barRef}
      role="slider"
      aria-label="Interactive tilt steering bar"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(-axis * 100)}
      tabIndex={0}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        onRelease();
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        onRelease();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) {
          pointerIdRef.current = null;
          onRelease();
        }
      }}
      className="touch-none select-none relative w-28 sm:w-36 h-7 rounded-md bg-white/8 border border-white/14 overflow-hidden cursor-ew-resize flex items-center justify-center"
    >
      {/* Center reference ticks */}
      <div className="absolute left-1/2 top-1 bottom-1 w-px bg-white/35 pointer-events-none" />
      {/* Rotating horizon line */}
      <div
        className="absolute w-16 h-0.5 bg-amber-400/80 rounded-full pointer-events-none transition-transform duration-75"
        style={{ transform: `rotate(${bankDeg.toFixed(1)}deg)` }}
      />
      {/* Active steer marker dot */}
      <div
        className="absolute top-1/2 -translate-y-1/2 w-3 h-3 -ml-1.5 rounded-full bg-[#ef4444] border border-white shadow pointer-events-none"
        style={{ left: `${indicatorPct.toFixed(1)}%` }}
      />
    </div>
  );
}

/**
 * Interactive 2D Motion Control Pad (roll steering on X, pitch gas/brake assist on Y)
 * usable on desktop mouse/trackpad and touch devices alike.
 */
function MotionPad2D({
  steerAxis,
  pitchAxis,
  onMotionChange,
  onRelease,
}: {
  steerAxis: number; // +1 left, -1 right
  pitchAxis: number; // +1 gas (up), -1 brake (down)
  onMotionChange: (steer: number, pitch: number) => void;
  onRelease: () => void;
}) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
    onMotionChange(-nx, -ny);
  };

  const dotLeftPct = 50 - steerAxis * 40;
  const dotTopPct = 50 - pitchAxis * 40;

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="2D Motion Control Pad"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        updateFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        pointerIdRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        onRelease();
      }}
      onPointerCancel={() => {
        pointerIdRef.current = null;
        onRelease();
      }}
      onLostPointerCapture={() => {
        if (pointerIdRef.current !== null) {
          pointerIdRef.current = null;
          onRelease();
        }
      }}
      className="touch-none select-none relative w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-xl bg-[#0b0e14]/86 border border-white/18 overflow-hidden cursor-move shrink-0"
    >
      {/* Crosshair & zone guides */}
      <div className="absolute inset-x-2 top-1/2 h-px bg-white/14 pointer-events-none" />
      <div className="absolute inset-y-2 left-1/2 w-px bg-white/14 pointer-events-none" />
      <div className="absolute top-1 left-1/2 -translate-x-1/2 text-[7px] font-semibold tracking-wider text-emerald-400/80 pointer-events-none">
        GAS
      </div>
      <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[7px] font-semibold tracking-wider text-red-400/80 pointer-events-none">
        BRK
      </div>
      <div className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[7px] font-semibold text-slate-400 pointer-events-none">
        L
      </div>
      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[7px] font-semibold text-slate-400 pointer-events-none">
        R
      </div>
      {/* Live motion reticle */}
      <div
        className={`absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-white shadow-md pointer-events-none transition-colors ${
          pitchAxis > 0.25
            ? 'bg-emerald-500'
            : pitchAxis < -0.25
              ? 'bg-red-500'
              : 'bg-sky-500'
        }`}
        style={{
          left: `${dotLeftPct.toFixed(1)}%`,
          top: `${dotTopPct.toFixed(1)}%`,
        }}
      />
    </div>
  );
}

/**
 * Full 9-mode Mobile & Tablet Controller Overlay:
 * 1. Classic
 * 2. Classic Inverted
 * 3. Auto Accelerate
 * 4. Auto Accelerate with Tilt
 * 5. Tilt Control (DeviceOrientation steering + manual pedals)
 * 6. Motion Control (DeviceMotion accelerometer steering & pitch assist + manual pedals)
 * 7. External Gamepad
 * 8. Steering Wheel
 * 9. Joystick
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
  const [sensorAxis, setSensorAxis] = useState(0);
  const [motionPitchAxis, setMotionPitchAxis] = useState(0);
  const [motionPitchLabel, setMotionPitchLabel] = useState<'GAS' | 'BRAKE' | 'NEUTRAL'>('NEUTRAL');
  const [sensorAvailable, setSensorAvailable] = useState(false);
  const [needsSensorPermission, setNeedsSensorPermission] = useState(false);
  const [sensitivity, setSensitivity] = useState<SensorSensitivity>('med');
  const [mouseDriveEnabled, setMouseDriveEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  });

  // Manual touch pedal tracking so motion pitch assist never overrides explicit touch input
  const manualGasRef = useRef(false);
  const manualBrakeRef = useRef(false);
  const sensitivityRef = useRef<number>(SENSITIVITY_MULTIPLIER.med);
  const padActiveRef = useRef(false);

  useEffect(() => {
    sensitivityRef.current = SENSITIVITY_MULTIPLIER[sensitivity];
  }, [sensitivity]);

  // Calibration & smoothing refs
  const neutralTiltRef = useRef<number | null>(null);
  const lastRawTiltRef = useRef<number>(0);
  const neutralMotionXRef = useRef<number | null>(null);
  const neutralMotionZRef = useRef<number | null>(null);
  const lastRawMotionRef = useRef<{ roll: number; pitch: number }>({ roll: 0, pitch: 0 });
  const smoothedRollRef = useRef(0);
  const smoothedPitchRef = useRef(0);
  const mouseNeutralRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const lastMouseNormRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  const isOrientationMode =
    controllerMode === 'auto_accelerate_tilt' || controllerMode === 'tilt';
  const isMotionMode = controllerMode === 'motion';

  // Clear virtual inputs whenever controllerMode changes or unmounts
  useEffect(() => {
    manualGasRef.current = false;
    manualBrakeRef.current = false;
    padActiveRef.current = false;
    setSensorAvailable(false);
    setNeedsSensorPermission(false);
    setSensorAxis(0);
    setMotionPitchAxis(0);
    setMotionPitchLabel('NEUTRAL');
    neutralTiltRef.current = null;
    neutralMotionXRef.current = null;
    neutralMotionZRef.current = null;
    mouseNeutralRef.current = { x: 0.5, y: 0.5 };
    lastMouseNormRef.current = { x: 0.5, y: 0.5 };
    smoothedRollRef.current = 0;
    smoothedPitchRef.current = 0;
    onClearInput();
    return () => {
      onClearInput();
    };
  }, [controllerMode, onClearInput]);

  // DeviceOrientation listener for Tilt Control & Auto Accelerate with Tilt (Mobile & Tablet)
  useEffect(() => {
    if (!isOrientationMode) return undefined;

    const DoeCtor =
      typeof DeviceOrientationEvent !== 'undefined'
        ? (DeviceOrientationEvent as unknown as SensorPermissionCtor)
        : null;

    if (DoeCtor && typeof DoeCtor.requestPermission === 'function') {
      setNeedsSensorPermission(true);
    }

    const handleOrientation = (event: DeviceOrientationEvent) => {
      if (event.gamma === null && event.beta === null) return;
      setSensorAvailable(true);
      setNeedsSensorPermission(false);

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
      const deadzone = 2.6;
      const maxTiltDeg = 26.0;
      let axis = 0;
      if (Math.abs(relative) > deadzone) {
        const scaled = ((Math.abs(relative) - deadzone) / (maxTiltDeg - deadzone)) * sensitivityRef.current;
        axis = -Math.sign(relative) * Math.min(1, scaled);
      }

      smoothedRollRef.current = smoothedRollRef.current * 0.62 + axis * 0.38;
      setSensorAxis(smoothedRollRef.current);
      onVirtualInput({ steerAxis: smoothedRollRef.current });
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      neutralTiltRef.current = null;
      onVirtualInput({ steerAxis: 0 });
    };
  }, [isOrientationMode, onVirtualInput]);

  // DeviceMotion accelerometer listener for Motion Control (Mobile & Tablet)
  useEffect(() => {
    if (!isMotionMode) return undefined;

    const DmeCtor =
      typeof DeviceMotionEvent !== 'undefined'
        ? (DeviceMotionEvent as unknown as SensorPermissionCtor)
        : null;

    if (DmeCtor && typeof DmeCtor.requestPermission === 'function') {
      setNeedsSensorPermission(true);
    }

    const handleMotion = (event: DeviceMotionEvent) => {
      const g = event.accelerationIncludingGravity;
      if (!g || (g.x === null && g.y === null && g.z === null)) return;

      const gx = g.x ?? 0;
      const gy = g.y ?? 0;
      const gz = g.z ?? 0;
      setSensorAvailable(true);
      setNeedsSensorPermission(false);

      const angle = window.screen?.orientation?.angle ?? 0;
      let roll = gy;
      let pitch = gz;
      if (angle === 90) {
        roll = gy;
        pitch = gz;
      } else if (angle === -90 || angle === 270) {
        roll = -gy;
        pitch = gz;
      } else if (angle === 180) {
        roll = -gx;
        pitch = gz;
      } else {
        roll = gx;
        pitch = gz;
      }

      lastRawMotionRef.current = { roll, pitch };
      if (neutralMotionXRef.current === null) {
        neutralMotionXRef.current = roll;
      }
      if (neutralMotionZRef.current === null) {
        neutralMotionZRef.current = pitch;
      }

      const relRoll = roll - neutralMotionXRef.current;
      const rollDead = 0.55;
      const rollMax = 4.6;
      let steer = 0;
      if (Math.abs(relRoll) > rollDead) {
        const scaled = ((Math.abs(relRoll) - rollDead) / (rollMax - rollDead)) * sensitivityRef.current;
        steer = -Math.sign(relRoll) * Math.min(1, scaled);
      }
      smoothedRollRef.current = smoothedRollRef.current * 0.7 + steer * 0.3;

      const relPitch = pitch - neutralMotionZRef.current;
      smoothedPitchRef.current = smoothedPitchRef.current * 0.76 + relPitch * 0.24;

      const pitchGas = smoothedPitchRef.current < -1.8;
      const pitchBrake = smoothedPitchRef.current > 2.2;
      const normPitch = Math.max(-1, Math.min(1, -smoothedPitchRef.current / 3.8));
      setMotionPitchAxis(normPitch);
      setMotionPitchLabel(pitchGas ? 'GAS' : pitchBrake ? 'BRAKE' : 'NEUTRAL');
      setSensorAxis(smoothedRollRef.current);

      onVirtualInput({
        steerAxis: smoothedRollRef.current,
        accelerate: manualGasRef.current || pitchGas,
        brake: manualBrakeRef.current || pitchBrake,
      });
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      neutralMotionXRef.current = null;
      neutralMotionZRef.current = null;
      onVirtualInput({ steerAxis: 0, accelerate: false, brake: false });
    };
  }, [isMotionMode, onVirtualInput]);

  // Desktop / Fallback Mouse Tilt & Mouse Motion listener (works when no hardware sensor is active)
  useEffect(() => {
    if ((!isOrientationMode && !isMotionMode) || sensorAvailable || !mouseDriveEnabled) {
      return undefined;
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || padActiveRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button')) return;

      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const nx = e.clientX / vw;
      const ny = e.clientY / vh;
      lastMouseNormRef.current = { x: nx, y: ny };

      const dx = (nx - mouseNeutralRef.current.x) * 2.0; // -1..+1
      const deadX = 0.08;
      let steer = 0;
      if (Math.abs(dx) > deadX) {
        const scaled = ((Math.abs(dx) - deadX) / (0.65 - deadX)) * sensitivityRef.current;
        steer = -Math.sign(dx) * Math.min(1, scaled);
      }
      smoothedRollRef.current = smoothedRollRef.current * 0.45 + steer * 0.55;
      setSensorAxis(smoothedRollRef.current);

      if (isMotionMode) {
        const dy = (mouseNeutralRef.current.y - ny) * 2.0; // +1 up (gas), -1 down (brake)
        const deadY = 0.22;
        let pitchNorm = 0;
        if (Math.abs(dy) > deadY) {
          const scaledY = ((Math.abs(dy) - deadY) / (0.65 - deadY)) * sensitivityRef.current;
          pitchNorm = Math.sign(dy) * Math.min(1, scaledY);
        }
        smoothedPitchRef.current = smoothedPitchRef.current * 0.45 + pitchNorm * 0.55;
        const pGas = smoothedPitchRef.current > 0.25;
        const pBrake = smoothedPitchRef.current < -0.25;
        setMotionPitchAxis(smoothedPitchRef.current);
        setMotionPitchLabel(pGas ? 'GAS' : pBrake ? 'BRAKE' : 'NEUTRAL');
        onVirtualInput({
          steerAxis: smoothedRollRef.current,
          accelerate: manualGasRef.current || pGas,
          brake: manualBrakeRef.current || pBrake,
        });
      } else {
        onVirtualInput({ steerAxis: smoothedRollRef.current });
      }
    };

    const resetMouseNeutral = () => {
      if (padActiveRef.current) return;
      smoothedRollRef.current = 0;
      smoothedPitchRef.current = 0;
      setSensorAxis(0);
      setMotionPitchAxis(0);
      setMotionPitchLabel('NEUTRAL');
      onVirtualInput({
        steerAxis: 0,
        accelerate: manualGasRef.current,
        brake: manualBrakeRef.current,
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', resetMouseNeutral);
    window.addEventListener('blur', resetMouseNeutral);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', resetMouseNeutral);
      window.removeEventListener('blur', resetMouseNeutral);
    };
  }, [isOrientationMode, isMotionMode, sensorAvailable, mouseDriveEnabled, onVirtualInput]);

  const handleRequestSensorPermission = async () => {
    try {
      if (isMotionMode) {
        const DmeCtor = DeviceMotionEvent as unknown as SensorPermissionCtor;
        if (typeof DmeCtor?.requestPermission === 'function') {
          const result = await DmeCtor.requestPermission();
          if (result === 'granted') {
            setNeedsSensorPermission(false);
            neutralMotionXRef.current = null;
            neutralMotionZRef.current = null;
          }
        }
      } else {
        const DoeCtor = DeviceOrientationEvent as unknown as SensorPermissionCtor;
        if (typeof DoeCtor?.requestPermission === 'function') {
          const result = await DoeCtor.requestPermission();
          if (result === 'granted') {
            setNeedsSensorPermission(false);
            neutralTiltRef.current = null;
          }
        }
      }
    } catch {
      // Ignore denied permission safely
    }
  };

  const handleRecenter = () => {
    mouseNeutralRef.current = sensorAvailable
      ? { x: 0.5, y: 0.5 }
      : { ...lastMouseNormRef.current };
    smoothedRollRef.current = 0;
    smoothedPitchRef.current = 0;
    setSensorAxis(0);
    setMotionPitchAxis(0);
    setMotionPitchLabel('NEUTRAL');

    if (isMotionMode) {
      neutralMotionXRef.current = lastRawMotionRef.current.roll;
      neutralMotionZRef.current = lastRawMotionRef.current.pitch;
      onVirtualInput({ steerAxis: 0, accelerate: manualGasRef.current, brake: manualBrakeRef.current });
    } else {
      neutralTiltRef.current = lastRawTiltRef.current;
      onVirtualInput({ steerAxis: 0 });
    }
  };

  const handleCycleSensitivity = () => {
    setSensitivity((prev) => {
      const idx = SENSITIVITY_ORDER.indexOf(prev);
      return SENSITIVITY_ORDER[(idx + 1) % SENSITIVITY_ORDER.length];
    });
  };

  const handleInteractiveTilt = useCallback(
    (axis: number) => {
      padActiveRef.current = true;
      const scaled = Math.max(-1, Math.min(1, axis * sensitivityRef.current));
      smoothedRollRef.current = scaled;
      setSensorAxis(scaled);
      onVirtualInput({ steerAxis: scaled });
    },
    [onVirtualInput],
  );

  const handleReleaseInteractiveTilt = useCallback(() => {
    padActiveRef.current = false;
    smoothedRollRef.current = 0;
    setSensorAxis(0);
    onVirtualInput({ steerAxis: 0 });
  }, [onVirtualInput]);

  const handleInteractiveMotion = useCallback(
    (steer: number, pitch: number) => {
      padActiveRef.current = true;
      const s = Math.max(-1, Math.min(1, steer * sensitivityRef.current));
      const p = Math.max(-1, Math.min(1, pitch * sensitivityRef.current));
      smoothedRollRef.current = s;
      smoothedPitchRef.current = p;
      const pGas = p > 0.25;
      const pBrake = p < -0.25;
      setSensorAxis(s);
      setMotionPitchAxis(p);
      setMotionPitchLabel(pGas ? 'GAS' : pBrake ? 'BRAKE' : 'NEUTRAL');
      onVirtualInput({
        steerAxis: s,
        accelerate: manualGasRef.current || pGas,
        brake: manualBrakeRef.current || pBrake,
      });
    },
    [onVirtualInput],
  );

  const handleReleaseInteractiveMotion = useCallback(() => {
    padActiveRef.current = false;
    smoothedRollRef.current = 0;
    smoothedPitchRef.current = 0;
    setSensorAxis(0);
    setMotionPitchAxis(0);
    setMotionPitchLabel('NEUTRAL');
    onVirtualInput({
      steerAxis: 0,
      accelerate: manualGasRef.current,
      brake: manualBrakeRef.current,
    });
  }, [onVirtualInput]);

  const setLeft = useCallback((left: boolean) => onVirtualInput({ left }), [onVirtualInput]);
  const setRight = useCallback((right: boolean) => onVirtualInput({ right }), [onVirtualInput]);
  const setGas = useCallback(
    (accelerate: boolean) => {
      manualGasRef.current = accelerate;
      onVirtualInput({ accelerate });
    },
    [onVirtualInput],
  );
  const setBrake = useCallback(
    (brake: boolean) => {
      manualBrakeRef.current = brake;
      onVirtualInput({ brake });
    },
    [onVirtualInput],
  );
  const setDrift = useCallback((handbrake: boolean) => onVirtualInput({ handbrake }), [onVirtualInput]);
  const setBoost = useCallback((boost: boolean) => onVirtualInput({ boost }), [onVirtualInput]);
  const setSteerAxis = useCallback((steerAxis: number) => onVirtualInput({ steerAxis }), [onVirtualInput]);

  const boostReady = boostCharge >= 5 || isBoosting;

  const boostButton = (sizeClass = 'tc-util-btn') => (
    <HoldButton
      onChange={setBoost}
      baseClass={
        isBoosting
          ? 'bg-sky-500 border-cyan-200 text-slate-950 shadow-[0_0_14px_rgba(56,189,248,0.65)]'
          : boostReady
            ? 'bg-[#082032]/90 border-sky-400/65 text-sky-300'
            : 'bg-[#0b0e14]/75 border-white/15 text-slate-500'
      }
      activeClass="bg-sky-400 border-cyan-100 text-slate-950 shadow-[0_0_18px_rgba(56,189,248,0.85)]"
      className={sizeClass}
    >
      <span className="inline-flex items-center gap-1 leading-none">
        <Zap className="w-3 h-3" />
        <span>BOOST</span>
        <span className="font-telemetry text-[9px] opacity-85">{boostCharge}%</span>
      </span>
    </HoldButton>
  );

  const steerButtons = (
    <div className="flex items-center gap-1.5 sm:gap-2.5">
      <HoldButton
        onChange={setLeft}
        baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
        activeClass="bg-[#dc2626] border-red-300 text-white"
        className="tc-steer-btn"
      >
        <ChevronLeft className="w-7 h-7 sm:w-8 sm:h-8" />
      </HoldButton>
      <HoldButton
        onChange={setRight}
        baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
        activeClass="bg-[#dc2626] border-red-300 text-white"
        className="tc-steer-btn"
      >
        <ChevronRight className="w-7 h-7 sm:w-8 sm:h-8" />
      </HoldButton>
    </div>
  );

  const pedalCluster = (align: 'left' | 'right') => (
    <div className={`flex flex-col ${align === 'right' ? 'items-end' : 'items-start'} gap-1.5 sm:gap-2`}>
      <div className="flex items-center gap-1.5 sm:gap-2">
        {align === 'right' ? (
          <>
            {boostButton()}
            <HoldButton
              label="DRIFT"
              onChange={setDrift}
              baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
              activeClass="bg-amber-500 border-amber-200 text-slate-950"
              className="tc-util-btn"
            />
          </>
        ) : (
          <>
            <HoldButton
              label="DRIFT"
              onChange={setDrift}
              baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
              activeClass="bg-amber-500 border-amber-200 text-slate-950"
              className="tc-util-btn"
            />
            {boostButton()}
          </>
        )}
      </div>
      <div className="flex items-end gap-1.5 sm:gap-2.5">
        {align === 'right' ? (
          <>
            <HoldButton
              label="BRAKE"
              subLabel="REV"
              onChange={setBrake}
              baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
              activeClass="bg-[#dc2626] border-red-200 text-white"
              className="tc-brake-btn text-[11px] sm:text-xs"
            />
            <HoldButton
              label="GAS"
              onChange={setGas}
              baseClass="bg-[#111c17]/90 border-emerald-400/55 text-emerald-300"
              activeClass="bg-emerald-500 border-emerald-200 text-slate-950"
              className="tc-gas-btn text-xs sm:text-sm"
            />
          </>
        ) : (
          <>
            <HoldButton
              label="GAS"
              onChange={setGas}
              baseClass="bg-[#111c17]/90 border-emerald-400/55 text-emerald-300"
              activeClass="bg-emerald-500 border-emerald-200 text-slate-950"
              className="tc-gas-btn text-xs sm:text-sm"
            />
            <HoldButton
              label="BRAKE"
              subLabel="REV"
              onChange={setBrake}
              baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
              activeClass="bg-[#dc2626] border-red-200 text-white"
              className="tc-brake-btn text-[11px] sm:text-xs"
            />
          </>
        )}
      </div>
    </div>
  );

  // External Gamepad minimal bar
  if (controllerMode === 'external_gamepad') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex justify-center px-3">
        <div className="pointer-events-auto bg-[#0b0e14]/88 border border-white/16 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-200 max-w-full">
          <div className="inline-flex items-center gap-1.5 min-w-0">
            <Gamepad2 className={`w-4 h-4 shrink-0 ${gamepadName ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span className="font-semibold text-white truncate max-w-[180px] sm:max-w-[260px]">
              {gamepadName ? gamepadName.slice(0, 32) : 'Waiting for External Gamepad'}
            </span>
          </div>
          <span className="text-slate-400 hidden md:inline">
            {gamepadName
              ? 'L-Stick Steer · R2 Gas · L2 Brake · LB Boost · B Drift · Y Cam'
              : 'Connect Bluetooth or USB controller & press any button'}
          </span>
          <button
            type="button"
            onClick={onOpenControllerPicker}
            className="px-2.5 py-1 text-[10px] font-medium bg-white/10 hover:bg-white/16 rounded text-amber-300 cursor-pointer whitespace-nowrap shrink-0"
          >
            Switch
          </button>
        </div>
      </div>
    );
  }

  // Tilt Control (Mobile/Tablet Gyro + Desktop Mouse/Horizon Bar + Manual Pedals)
  // & Motion Control (Mobile/Tablet Accelerometer + Desktop Mouse/2D Motion Pad + Manual Pedals)
  if (controllerMode === 'tilt' || controllerMode === 'motion') {
    const sensLabel = sensitivity.toUpperCase();
    const badgeLabel =
      controllerMode === 'motion'
        ? motionPitchLabel === 'GAS'
          ? 'MOTION · GAS'
          : motionPitchLabel === 'BRAKE'
            ? 'MOTION · BRAKE'
            : sensorAvailable
              ? 'MOTION STEER'
              : 'MOTION PAD'
        : sensorAvailable
          ? 'TILT STEER'
          : 'TILT BAR';

    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2 max-w-full overflow-hidden">
        {/* Left: Permission, Sensor/Desktop Controls, Sensitivity & Recenter */}
        <div className="pointer-events-auto flex flex-col items-start gap-1.5 min-w-0 max-w-[52%]">
          {needsSensorPermission && (
            <button
              type="button"
              onClick={handleRequestSensorPermission}
              className="px-2.5 py-1 bg-[#dc2626] hover:bg-[#ef4444] text-white text-[10px] font-display font-bold tracking-wider rounded-lg cursor-pointer whitespace-nowrap"
            >
              {controllerMode === 'motion' ? 'ENABLE MOTION' : 'ENABLE TILT'}
            </button>
          )}

          {/* Compact Utility Strip */}
          <div className="bg-[#0b0e14]/88 border border-white/15 rounded-lg px-2 py-1 flex items-center gap-1.5 max-w-full">
            {controllerMode === 'motion' ? (
              <Move className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            ) : (
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            )}
            <span className="text-[9px] font-semibold tracking-wider text-slate-200 whitespace-nowrap">
              {badgeLabel}
            </span>
            {!sensorAvailable && (
              <button
                type="button"
                onClick={() => setMouseDriveEnabled((prev) => !prev)}
                title="Toggle desktop mouse steering"
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[8.5px] font-bold tracking-wider cursor-pointer whitespace-nowrap ${
                  mouseDriveEnabled
                    ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                    : 'bg-white/8 text-slate-400 border border-white/10'
                }`}
              >
                <MousePointer2 className="w-2.5 h-2.5" />
                <span>{mouseDriveEnabled ? 'MOUSE' : 'OFF'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCycleSensitivity}
              title="Cycle tilt/motion sensitivity"
              className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/14 text-[8.5px] font-telemetry font-bold text-amber-300 cursor-pointer whitespace-nowrap"
            >
              {sensLabel}
            </button>
            <button
              type="button"
              onClick={handleRecenter}
              title="Recenter neutral position"
              aria-label="Recenter neutral position"
              className="p-1 text-slate-200 hover:text-white bg-white/10 rounded-md cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          {/* Interactive 2D Motion Pad or Tilt Horizon Bar */}
          {controllerMode === 'motion' ? (
            <div className="flex items-end gap-1.5">
              <MotionPad2D
                steerAxis={sensorAxis}
                pitchAxis={motionPitchAxis}
                onMotionChange={handleInteractiveMotion}
                onRelease={handleReleaseInteractiveMotion}
              />
              {!sensorAvailable && (
                <div className="hidden sm:flex">{steerButtons}</div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-start gap-1.5">
              <div className="bg-[#0b0e14]/84 border border-white/14 rounded-lg p-1">
                <TiltHorizonControl
                  axis={sensorAxis}
                  onSteerAxis={handleInteractiveTilt}
                  onRelease={handleReleaseInteractiveTilt}
                />
              </div>
              {!sensorAvailable && steerButtons}
            </div>
          )}
        </div>

        {/* Right: Manual Gas / Brake / Drift / Boost pedals */}
        <div className="pointer-events-auto max-w-[46%] shrink-0">{pedalCluster('right')}</div>
      </div>
    );
  }

  // Auto Accelerate with Tilt (Mobile/Tablet Gyro + Desktop Mouse/Horizon Bar)
  if (controllerMode === 'auto_accelerate_tilt') {
    const sensLabel = sensitivity.toUpperCase();
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2 max-w-full overflow-hidden">
        <div className="pointer-events-auto flex flex-col items-start gap-1.5 min-w-0 max-w-[34%]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {boostButton()}
            <HoldButton
              label="DRIFT"
              onChange={setDrift}
              baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
              activeClass="bg-amber-500 border-amber-200 text-slate-950"
              className="tc-util-btn"
            />
          </div>
          {!sensorAvailable && (
            <HoldButton
              onChange={setLeft}
              baseClass="bg-[#0b0e14]/78 border-white/18 text-slate-200"
              activeClass="bg-[#dc2626] border-red-300 text-white"
              className="tc-steer-btn"
            >
              <ChevronLeft className="w-6 h-6" />
            </HoldButton>
          )}
        </div>

        <div className="pointer-events-auto flex flex-col items-center gap-1 mb-0.5 min-w-0 max-w-[36%]">
          {needsSensorPermission && (
            <button
              type="button"
              onClick={handleRequestSensorPermission}
              className="px-2.5 py-1 bg-[#dc2626] hover:bg-[#ef4444] text-white text-[9px] sm:text-[10px] font-display font-bold tracking-wider rounded-lg cursor-pointer whitespace-nowrap"
            >
              ENABLE TILT
            </button>
          )}
          <div className="bg-[#0b0e14]/88 border border-white/15 rounded-lg px-2 py-1.5 flex flex-col items-center gap-1 max-w-full">
            <div className="flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-[8.5px] sm:text-[9px] font-semibold tracking-wider text-emerald-400 whitespace-nowrap">
                AUTO · TILT
              </span>
              {!sensorAvailable && (
                <button
                  type="button"
                  onClick={() => setMouseDriveEnabled((prev) => !prev)}
                  title="Toggle desktop mouse steering"
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[8px] font-bold cursor-pointer whitespace-nowrap ${
                    mouseDriveEnabled
                      ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                      : 'bg-white/8 text-slate-400 border border-white/10'
                  }`}
                >
                  <MousePointer2 className="w-2.5 h-2.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleCycleSensitivity}
                title="Cycle tilt sensitivity"
                className="px-1 py-0.5 rounded bg-white/8 text-[8px] font-telemetry font-bold text-amber-300 cursor-pointer"
              >
                {sensLabel}
              </button>
              <button
                type="button"
                onClick={handleRecenter}
                title="Recenter neutral tilt angle"
                aria-label="Recenter neutral tilt angle"
                className="p-0.5 text-slate-300 hover:text-white bg-white/8 rounded cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
            <TiltHorizonControl
              axis={sensorAxis}
              onSteerAxis={handleInteractiveTilt}
              onRelease={handleReleaseInteractiveTilt}
            />
          </div>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-1.5 min-w-0 max-w-[30%] shrink-0">
          <HoldButton
            label="BRAKE"
            subLabel="REV"
            onChange={setBrake}
            baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
            activeClass="bg-[#dc2626] border-red-200 text-white"
            className="tc-brake-btn text-[10px] sm:text-[11px]"
          />
          {!sensorAvailable && (
            <HoldButton
              onChange={setRight}
              baseClass="bg-[#0b0e14]/78 border-white/18 text-slate-200"
              activeClass="bg-[#dc2626] border-red-300 text-white"
              className="tc-steer-btn"
            >
              <ChevronRight className="w-6 h-6" />
            </HoldButton>
          )}
        </div>
      </div>
    );
  }

  // Auto Accelerate (split left/right steering + brake, boost & drift)
  if (controllerMode === 'auto_accelerate') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2">
        <div className="pointer-events-auto flex flex-col items-start gap-1.5">
          <HoldButton
            label="DRIFT"
            onChange={setDrift}
            baseClass="bg-[#0b0e14]/82 border-amber-400/40 text-amber-300"
            activeClass="bg-amber-500 border-amber-200 text-slate-950"
            className="tc-util-btn"
          />
          <HoldButton
            onChange={setLeft}
            baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
            activeClass="bg-[#dc2626] border-red-300 text-white"
            className="tc-steer-btn"
          >
            <ChevronLeft className="w-8 h-8" />
          </HoldButton>
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            {boostButton()}
            <HoldButton
              label="BRAKE"
              onChange={setBrake}
              baseClass="bg-[#0b0e14]/84 border-red-400/45 text-red-300"
              activeClass="bg-[#dc2626] border-red-200 text-white"
              className="tc-util-btn"
            />
          </div>
          <HoldButton
            onChange={setRight}
            baseClass="bg-[#0b0e14]/84 border-white/22 text-white"
            activeClass="bg-[#dc2626] border-red-300 text-white"
            className="tc-steer-btn"
          >
            <ChevronRight className="w-8 h-8" />
          </HoldButton>
        </div>
      </div>
    );
  }

  // Classic Inverted (Pedals left, Steer buttons right)
  if (controllerMode === 'classic_inverted') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2">
        <div className="pointer-events-auto">{pedalCluster('left')}</div>
        <div className="pointer-events-auto">{steerButtons}</div>
      </div>
    );
  }

  // Steering Wheel (Rotary wheel left, Pedals right)
  if (controllerMode === 'steering_wheel') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2">
        <div className="pointer-events-auto">
          <SteeringWheelControl onSteerAxis={setSteerAxis} />
        </div>
        <div className="pointer-events-auto">{pedalCluster('right')}</div>
      </div>
    );
  }

  // Joystick (Analog joystick left, Pedals right)
  if (controllerMode === 'joystick') {
    return (
      <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2">
        <div className="pointer-events-auto">
          <VirtualJoystickControl onSteerAxis={setSteerAxis} />
        </div>
        <div className="pointer-events-auto">{pedalCluster('right')}</div>
      </div>
    );
  }

  // Classic (Default: Steer buttons left, Pedals right)
  return (
    <div className="pointer-events-none fixed inset-x-0 safe-touch-bottom z-15 flex items-end justify-between gap-2">
      <div className="pointer-events-auto">{steerButtons}</div>
      <div className="pointer-events-auto">{pedalCluster('right')}</div>
    </div>
  );
}

