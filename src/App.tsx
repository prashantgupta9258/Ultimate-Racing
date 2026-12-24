import { useCallback, useEffect, useRef, useState } from 'react';
import { RacingEngine } from './game/RacingEngine';
import type {
  CarAppearanceOptions,
  ControllerMode,
  GamePhase,
  GarageViewAngle,
  MinimapData,
  RaceMode,
  RaceTelemetry,
  SavedCarCustomization,
  VirtualInputState,
} from './game/types';
import { DEFAULT_CUSTOMIZATION, getDefaultControllerMode } from './game/carCustomization';
import { StartScreen } from './components/StartScreen';
import { GarageScreen } from './components/GarageScreen';
import { RaceModeScreen } from './components/RaceModeScreen';
import { RacingHUD } from './components/RacingHUD';
import { FinishModal, PauseModal } from './components/GameModals';
import { ControllerSettingsModal } from './components/ControllerSettingsModal';
import { LandscapeLockOverlay } from './components/LandscapeLockOverlay';

const INITIAL_TELEMETRY: RaceTelemetry = {
  phase: 'menu',
  raceMode: 'grand_prix',
  speedKmh: 0,
  maxSpeedRecorded: 0,
  rpmNormalized: 0.14,
  gear: 'N',
  currentLap: 1,
  totalLaps: 3,
  completedLaps: 0,
  raceTimeMs: 0,
  currentLapTimeMs: 0,
  bestLapTimeMs: null,
  averageLapTimeMs: null,
  personalBestLapMs: null,
  isNewPersonalBest: false,
  position: 13,
  totalRacers: 30,
  standings: [],
  opponentsBeaten: 17,
  countdownText: null,
  countdownStep: -1,
  cameraMode: 'chase',
  cameraLabel: 'Chase Cam',
  isBraking: false,
  isHandbraking: false,
  boostCharge: 100,
  isBoosting: false,
  isSlowed: false,
  inSlipstream: false,
  tireGrip: 100,
  wrongWay: false,
  onSlipSurface: false,
  onRoughSurface: false,
  sharpTurnCue: null,
  lapBannerText: null,
  overtakeBannerText: null,
  carX: 0,
  carZ: 232,
  carYaw: Math.PI,
  minimapRacers: [],
  isMuted: false,
  masterVolume: 0.75,
  controllerMode: getDefaultControllerMode(),
  gamepadName: null,
};

function detectTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  return coarsePointer || (hasTouch && window.innerWidth <= 1180) || window.innerWidth <= 900;
}

function detectPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

function tryLockLandscapeOrientation(): void {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    orientation?.lock?.('landscape')?.catch?.(() => {});
  } catch {
    // Ignore unsupported browsers cleanly
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('menu');
  const [telemetry, setTelemetry] = useState<RaceTelemetry>(INITIAL_TELEMETRY);
  const [minimap, setMinimap] = useState<MinimapData | null>(null);
  const [savedCustomization, setSavedCustomization] =
    useState<SavedCarCustomization>(DEFAULT_CUSTOMIZATION);
  const [selectedMode, setSelectedMode] = useState<RaceMode>('grand_prix');
  const [showTouchControls, setShowTouchControls] = useState<boolean>(detectTouchViewport);
  const [isPortrait, setIsPortrait] = useState<boolean>(detectPortraitViewport);
  const [showControllerModal, setShowControllerModal] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<string>('');
  const userToggledTouchRef = useRef(false);

  // Sync automatic mobile/tablet touch detection and landscape-only orientation check
  useEffect(() => {
    const handleViewportChange = () => {
      setIsPortrait(detectPortraitViewport());
      if (!userToggledTouchRef.current) {
        setShowTouchControls(detectTouchViewport());
      }
    };
    handleViewportChange();
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    return () => {
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
    };
  }, []);

  // Automatically pause an active race if the device is rotated into portrait view
  useEffect(() => {
    if (isPortrait && phase === 'playing') {
      engineRef.current?.clearVirtualInput();
      engineRef.current?.togglePause();
    }
  }, [isPortrait, phase]);

  // Mount Three.js WebGL engine once inside isolated ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const engine = new RacingEngine(container, {
        onTelemetry: (snapshot) => setTelemetry(snapshot),
        onPhaseChange: (nextPhase) => setPhase(nextPhase),
        onWebglError: (msg) => setWebglError(msg),
      });
      engineRef.current = engine;
      setMinimap(engine.minimapData);
      setSavedCustomization(engine.getSavedCustomization());
      setSelectedMode(engine.getRaceMode());

      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? `Unable to initialize 3D WebGL renderer: ${err.message}`
          : 'Unable to initialize 3D WebGL renderer in this browser.',
      );
      return undefined;
    }
  }, []);

  // --- Main Menu & Mode Navigation ---
  const handlePlay = useCallback(() => {
    tryLockLandscapeOrientation();
    engineRef.current?.startRace();
  }, []);

  const handleOpenGarage = useCallback(() => {
    engineRef.current?.openGarage();
  }, []);

  const handleOpenRaceModes = useCallback(() => {
    engineRef.current?.openRaceModes();
  }, []);

  const handleCloseSubScreen = useCallback(() => {
    engineRef.current?.closeSubScreen();
  }, []);

  const handleSelectMode = useCallback((mode: RaceMode) => {
    setSelectedMode(mode);
    engineRef.current?.setRaceMode(mode);
  }, []);

  const handleStartMode = useCallback((mode: RaceMode) => {
    tryLockLandscapeOrientation();
    setSelectedMode(mode);
    engineRef.current?.startRace(mode);
  }, []);

  // --- Garage Controls ---
  const handlePreviewAppearance = useCallback((appearance: CarAppearanceOptions) => {
    engineRef.current?.previewCarAppearance(appearance);
  }, []);

  const handleApplyCustomization = useCallback((data: SavedCarCustomization) => {
    setSavedCustomization(data);
    engineRef.current?.applyCarCustomization(data);
  }, []);

  const handleSetGarageView = useCallback((view: GarageViewAngle) => {
    engineRef.current?.setGarageView(view);
  }, []);

  const handleSetGarageAutoRotate = useCallback((enabled: boolean) => {
    engineRef.current?.setGarageAutoRotate(enabled);
  }, []);

  const handleGarageZoom = useCallback((delta: number) => {
    engineRef.current?.adjustGarageZoom(delta);
  }, []);

  const handleGarageDragOrbit = useCallback((deltaRadians: number) => {
    engineRef.current?.dragGarageOrbit(deltaRadians);
  }, []);

  // --- Gameplay Controls ---
  const handleRestart = useCallback(() => {
    setShowControllerModal(false);
    engineRef.current?.restartRace();
  }, []);

  const handleMainMenu = useCallback(() => {
    setShowControllerModal(false);
    engineRef.current?.returnToMenu();
  }, []);

  const handleTogglePause = useCallback(() => {
    setShowControllerModal(false);
    engineRef.current?.togglePause();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCamera();
  }, []);

  const handleResetCar = useCallback(() => {
    engineRef.current?.resetCarPosition();
  }, []);

  // --- Controller & Audio Controls ---
  const handleSelectController = useCallback((mode: ControllerMode) => {
    engineRef.current?.setControllerMode(mode);
  }, []);

  const handleToggleTouchControls = useCallback((enabled: boolean) => {
    userToggledTouchRef.current = true;
    setShowTouchControls(enabled);
  }, []);

  const handleVirtualInput = useCallback((partial: Partial<VirtualInputState>) => {
    engineRef.current?.setVirtualInput(partial);
  }, []);

  const handleClearVirtualInput = useCallback(() => {
    engineRef.current?.clearVirtualInput();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleChangeVolume = useCallback((volume: number) => {
    engineRef.current?.setMasterVolume(volume);
  }, []);

  const handleOpenControllerPicker = useCallback(() => {
    engineRef.current?.clearVirtualInput();
    setShowControllerModal(true);
  }, []);

  return (
    <main className="relative w-screen h-dvh overflow-hidden bg-[#0b0e14] touch-none select-none">
      {/* Isolated Full-Viewport WebGL Mount */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Ultimate Racing 3D Viewport"
      />

      {/* Graceful WebGL Fallback Notice */}
      {webglError && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0b0e14]/92 p-6">
          <div className="max-w-md bg-[#111622] border border-white/15 rounded-xl p-6 text-center">
            <h2 className="font-display font-bold text-2xl text-white">3D Renderer Notice</h2>
            <p className="text-sm text-slate-300 mt-2">{webglError}</p>
          </div>
        </div>
      )}

      {/* Clean Main Menu Overlay (Game Name, Description, PLAY, GARAGE, RACE MODES, CONTROLS) */}
      {phase === 'menu' && !webglError && (
        <StartScreen
          controllerMode={telemetry.controllerMode}
          onPlay={handlePlay}
          onOpenGarage={handleOpenGarage}
          onOpenRaceModes={handleOpenRaceModes}
          onOpenControllerPicker={handleOpenControllerPicker}
        />
      )}

      {/* Interactive 3D Car Garage & Customizer */}
      {phase === 'garage' && !webglError && (
        <GarageScreen
          initialCustomization={savedCustomization}
          onPreview={handlePreviewAppearance}
          onApply={handleApplyCustomization}
          onBack={handleCloseSubScreen}
          onSetView={handleSetGarageView}
          onSetAutoRotate={handleSetGarageAutoRotate}
          onZoom={handleGarageZoom}
          onDragOrbit={handleGarageDragOrbit}
        />
      )}

      {/* Race Mode Selection Screen */}
      {phase === 'modes' && !webglError && (
        <RaceModeScreen
          selectedMode={selectedMode}
          personalBestLapMs={telemetry.personalBestLapMs}
          onSelectMode={handleSelectMode}
          onStartMode={handleStartMode}
          onBack={handleCloseSubScreen}
        />
      )}

      {/* Active Gameplay HUD & Mobile/Tablet Controllers */}
      {(phase === 'playing' || phase === 'paused') && !webglError && (
        <RacingHUD
          telemetry={telemetry}
          minimap={minimap}
          showTouchControls={showTouchControls}
          onCycleCamera={handleCycleCamera}
          onResetCar={handleResetCar}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onMainMenu={handleMainMenu}
          onOpenControllerPicker={handleOpenControllerPicker}
          onVirtualInput={handleVirtualInput}
          onClearVirtualInput={handleClearVirtualInput}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && !showControllerModal && !webglError && (
        <PauseModal
          raceMode={telemetry.raceMode}
          onResume={handleTogglePause}
          onRestart={handleRestart}
          onMainMenu={handleMainMenu}
          onOpenControllerPicker={handleOpenControllerPicker}
        />
      )}

      {/* 9-Controller & Audio Setup Modal */}
      {showControllerModal && !webglError && (
        <ControllerSettingsModal
          controllerMode={telemetry.controllerMode}
          gamepadName={telemetry.gamepadName}
          showTouchControls={showTouchControls}
          isMuted={telemetry.isMuted}
          masterVolume={telemetry.masterVolume}
          onSelectController={handleSelectController}
          onToggleTouchControls={handleToggleTouchControls}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onClose={() => setShowControllerModal(false)}
        />
      )}

      {/* Race Complete Summary Modal */}
      {phase === 'finished' && !webglError && (
        <FinishModal
          telemetry={telemetry}
          onRestart={handleRestart}
          onMainMenu={handleMainMenu}
        />
      )}

      {/* Landscape-Only Enforcement Gate */}
      <LandscapeLockOverlay isPortrait={isPortrait} />
    </main>
  );
}
