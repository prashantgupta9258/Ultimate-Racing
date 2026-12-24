import type { CarPreset, SavedCarCustomization } from './types';

export interface ColorSwatch {
  name: string;
  hex: string;
  value: number;
}

export const CAR_PRESETS: CarPreset[] = [
  {
    id: 'gt-red',
    name: 'GT Red Edition',
    paintLabel: 'Rosso Corsa Red',
    bodyColor: 0xd91c24,
    stripeColor: 0xf8fafc,
    caliperColor: 0xf59e0b,
  },
  {
    id: 'midnight-black',
    name: 'Midnight Black Edition',
    paintLabel: 'Obsidian Carbon Black',
    bodyColor: 0x141821,
    stripeColor: 0xdc2626,
    caliperColor: 0xdc2626,
  },
  {
    id: 'racing-blue',
    name: 'Racing Blue Edition',
    paintLabel: 'Alpine Cobalt Blue',
    bodyColor: 0x1d4ed8,
    stripeColor: 0xf8fafc,
    caliperColor: 0xfacc15,
  },
  {
    id: 'pearl-white',
    name: 'Pearl White Edition',
    paintLabel: 'Glacier Pearl White',
    bodyColor: 0xf1f5f9,
    stripeColor: 0x111827,
    caliperColor: 0xdc2626,
  },
  {
    id: 'racing-yellow',
    name: 'Racing Yellow Edition',
    paintLabel: 'Solar GT Yellow',
    bodyColor: 0xeab308,
    stripeColor: 0x111827,
    caliperColor: 0xdc2626,
  },
  {
    id: 'emerald-green',
    name: 'Emerald Green Edition',
    paintLabel: 'British Emerald Green',
    bodyColor: 0x059669,
    stripeColor: 0xfacc15,
    caliperColor: 0xf97316,
  },
];

export const BODY_PAINT_SWATCHES: ColorSwatch[] = [
  { name: 'Red', hex: '#d91c24', value: 0xd91c24 },
  { name: 'Blue', hex: '#1d4ed8', value: 0x1d4ed8 },
  { name: 'Black', hex: '#141821', value: 0x141821 },
  { name: 'White', hex: '#f1f5f9', value: 0xf1f5f9 },
  { name: 'Yellow', hex: '#eab308', value: 0xeab308 },
  { name: 'Green', hex: '#059669', value: 0x059669 },
];

export const STRIPE_COLOR_SWATCHES: ColorSwatch[] = [
  { name: 'White', hex: '#f8fafc', value: 0xf8fafc },
  { name: 'Black', hex: '#111827', value: 0x111827 },
  { name: 'Yellow', hex: '#facc15', value: 0xfacc15 },
  { name: 'Red', hex: '#dc2626', value: 0xdc2626 },
  { name: 'Blue', hex: '#2563eb', value: 0x2563eb },
];

export const CALIPER_COLOR_SWATCHES: ColorSwatch[] = [
  { name: 'Red', hex: '#dc2626', value: 0xdc2626 },
  { name: 'Yellow', hex: '#facc15', value: 0xfacc15 },
  { name: 'Blue', hex: '#2563eb', value: 0x2563eb },
  { name: 'Orange', hex: '#f97316', value: 0xf97316 },
];

export const DEFAULT_CUSTOMIZATION: SavedCarCustomization = {
  presetId: CAR_PRESETS[0].id,
  bodyColor: CAR_PRESETS[0].bodyColor,
  stripeColor: CAR_PRESETS[0].stripeColor,
  caliperColor: CAR_PRESETS[0].caliperColor,
};

const CUSTOMIZATION_STORAGE_KEY = 'ultimate_racing_car_customization_v1';
const TT_BEST_LAP_STORAGE_KEY = 'ultimate_racing_tt_best_lap_v1';
const AUDIO_STORAGE_KEY = 'ultimate_racing_audio_settings_v1';

export function numberToHex(color: number): string {
  const clamped = Math.max(0, Math.min(0xffffff, Math.floor(color)));
  return `#${clamped.toString(16).padStart(6, '0')}`;
}

export function hexToNumber(hex: string, fallback: number): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return parseInt(clean, 16);
}

function isValidColorInt(val: unknown): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 0xffffff;
}

export function findMatchingPreset(c: SavedCarCustomization): CarPreset | null {
  return (
    CAR_PRESETS.find(
      (p) =>
        p.bodyColor === c.bodyColor &&
        p.stripeColor === c.stripeColor &&
        p.caliperColor === c.caliperColor,
    ) ?? null
  );
}

export function getColorDisplayName(
  value: number,
  swatches: ColorSwatch[],
): string {
  const exact = swatches.find((s) => s.value === value);
  return exact ? exact.name : `Custom (${numberToHex(value).toUpperCase()})`;
}

export function loadCarCustomization(): SavedCarCustomization {
  try {
    const raw = window.localStorage.getItem(CUSTOMIZATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CUSTOMIZATION };
    const parsed = JSON.parse(raw) as Partial<SavedCarCustomization>;
    const bodyColor = isValidColorInt(parsed.bodyColor)
      ? parsed.bodyColor
      : DEFAULT_CUSTOMIZATION.bodyColor;
    const stripeColor = isValidColorInt(parsed.stripeColor)
      ? parsed.stripeColor
      : DEFAULT_CUSTOMIZATION.stripeColor;
    const caliperColor = isValidColorInt(parsed.caliperColor)
      ? parsed.caliperColor
      : DEFAULT_CUSTOMIZATION.caliperColor;
    const matched = CAR_PRESETS.find(
      (p) =>
        p.bodyColor === bodyColor &&
        p.stripeColor === stripeColor &&
        p.caliperColor === caliperColor,
    );
    const presetId =
      typeof parsed.presetId === 'string' &&
      (parsed.presetId === 'custom' || CAR_PRESETS.some((p) => p.id === parsed.presetId))
        ? matched
          ? matched.id
          : parsed.presetId
        : matched
          ? matched.id
          : 'custom';

    return { presetId, bodyColor, stripeColor, caliperColor };
  } catch {
    return { ...DEFAULT_CUSTOMIZATION };
  }
}

export function saveCarCustomization(data: SavedCarCustomization): void {
  try {
    window.localStorage.setItem(CUSTOMIZATION_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

export function loadTimeTrialBestLap(): number | null {
  try {
    const raw = window.localStorage.getItem(TT_BEST_LAP_STORAGE_KEY);
    if (!raw) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val > 5000 && val < 3600000 ? val : null;
  } catch {
    return null;
  }
}

export function saveTimeTrialBestLap(ms: number): void {
  try {
    if (Number.isFinite(ms) && ms > 5000) {
      window.localStorage.setItem(TT_BEST_LAP_STORAGE_KEY, String(Math.round(ms)));
    }
  } catch {
    // Safe fallback
  }
}

export interface SavedAudioSettings {
  muted: boolean;
  volume: number; // 0..1
}

export function loadAudioSettings(): SavedAudioSettings {
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { muted: false, volume: 0.75 };
    const parsed = JSON.parse(raw) as Partial<SavedAudioSettings>;
    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : false;
    const volume =
      typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : 0.75;
    return { muted, volume };
  } catch {
    return { muted: false, volume: 0.75 };
  }
}

export function saveAudioSettings(settings: SavedAudioSettings): void {
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Safe fallback
  }
}

export interface ControllerModeOption {
  id: import('./types').ControllerMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const CONTROLLER_MODE_OPTIONS: ControllerModeOption[] = [
  {
    id: 'classic',
    label: 'Classic',
    shortLabel: 'Classic',
    description: 'Steer left/right on left, gas & brake pedals on right',
  },
  {
    id: 'classic_inverted',
    label: 'Classic Inverted',
    shortLabel: 'Inverted',
    description: 'Gas & brake pedals on left, steer left/right on right',
  },
  {
    id: 'auto_accelerate',
    label: 'Auto Accelerate',
    shortLabel: 'Auto Gas',
    description: 'Automatic throttle — steer on both sides with brake & drift',
  },
  {
    id: 'auto_accelerate_tilt',
    label: 'Auto Accelerate with Tilt',
    shortLabel: 'Tilt + Auto',
    description: 'Gyro tilt or desktop mouse tilt with auto gas & brake',
  },
  {
    id: 'tilt',
    label: 'Tilt Control',
    shortLabel: 'Tilt',
    description: 'Phone/tablet gyro tilt or desktop mouse tilt with manual pedals',
  },
  {
    id: 'motion',
    label: 'Motion Control',
    shortLabel: 'Motion',
    description: 'Auto gas with left/right motion steering (device motion or desktop mouse)',
  },
  {
    id: 'external_gamepad',
    label: 'External Gamepad',
    shortLabel: 'Gamepad',
    description: 'Bluetooth or USB controller via standard gamepad mapping',
  },
  {
    id: 'steering_wheel',
    label: 'Steering Wheel',
    shortLabel: 'Wheel',
    description: 'Interactive rotary steering wheel with gas & brake pedals',
  },
  {
    id: 'joystick',
    label: 'Joystick',
    shortLabel: 'Joystick',
    description: 'Smooth analog thumb joystick with gas & brake pedals',
  },
];

const CONTROLLER_STORAGE_KEY = 'ultimate_racing_controller_mode_v2';

export function isMobileOrTabletDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch =
    'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const mobileUa =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  return mobileUa || coarsePointer || (hasTouch && window.innerWidth <= 1180) || window.innerWidth <= 900;
}

export function getDefaultControllerMode(): import('./types').ControllerMode {
  return isMobileOrTabletDevice() ? 'motion' : 'auto_accelerate';
}

export function loadControllerMode(): import('./types').ControllerMode {
  const fallback = getDefaultControllerMode();
  try {
    const raw = window.localStorage.getItem(CONTROLLER_STORAGE_KEY);
    if (
      raw &&
      CONTROLLER_MODE_OPTIONS.some((opt) => opt.id === raw)
    ) {
      return raw as import('./types').ControllerMode;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveControllerMode(mode: import('./types').ControllerMode): void {
  try {
    window.localStorage.setItem(CONTROLLER_STORAGE_KEY, mode);
  } catch {
    // Safe fallback
  }
}

