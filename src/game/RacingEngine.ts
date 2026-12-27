import * as THREE from 'three';
import type {
  CameraMode,
  CarAppearanceOptions,
  ControllerMode,
  GamePhase,
  GarageViewAngle,
  MinimapData,
  RaceMode,
  RaceTelemetry,
  SavedCarCustomization,
  VirtualInputState,
} from './types';
import {
  loadAudioSettings,
  loadCarCustomization,
  loadControllerMode,
  loadTimeTrialBestLap,
  numberToHex,
  saveAudioSettings,
  saveCarCustomization,
  saveControllerMode,
  saveTimeTrialBestLap,
} from './carCustomization';
import { RaceTrack } from './track';
import { RacingEnvironment } from './environment';
import { PlayerCarModel } from './carModel';
import { ArcadeCarPhysics } from './carPhysics';
import { RacingCameraSystem } from './cameraSystem';
import { RacingInputController } from './input';
import { RacingAudioEngine } from './audio';
import { RacingParticles } from './particles';
import { RaceManager } from './raceManager';

export interface EngineCallbacks {
  onTelemetry: (telemetry: RaceTelemetry) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onWebglError?: (message: string) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function detectMobileOrTablet(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent);
  return coarse || uaMobile;
}

/**
 * Self-contained Three.js 3D Racing Engine managing the WebGL renderer,
 * studio PBR lighting, 10X Alpine Grand Prix Circuit, 30-car GPU-instanced grid,
 * live 3D Car Garage showroom, and Grand Prix / Time Trial / Practice race modes.
 */
export class RacingEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly isMobileDevice: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sunLight: THREE.DirectionalLight;

  private readonly track: RaceTrack;
  private readonly environment: RacingEnvironment;
  private readonly carModel: PlayerCarModel;
  private readonly physics: ArcadeCarPhysics;
  private readonly raceManager: RaceManager;
  private readonly cameraSystem: RacingCameraSystem;
  private readonly input: RacingInputController;
  private readonly audio: RacingAudioEngine;
  private readonly particles: RacingParticles;

  private phase: GamePhase = 'menu';
  private raceMode: RaceMode = 'grand_prix';
  private controllerMode: ControllerMode = 'auto_accelerate';
  private savedCustomization: SavedCarCustomization;
  private personalBestLapMs: number | null;
  private isNewPersonalBest = false;

  private frameId = 0;
  private lastFrameTime = 0;
  private telemetryTimer = 0;
  private lapBannerText: string | null = null;
  private lapBannerTimer = 0;
  private lastPlayerInSlipstream = false;
  private elapsedSeconds = 0;
  private disposed = false;

  // Hard 10-minute maximum gameplay session duration (returns cleanly to Main Menu)
  private readonly maxSessionMs = 10 * 60 * 1000;
  private sessionElapsedMs = 0;

  // Screen Wake Lock state & adaptive DPR scaling for 150+ FPS target
  private viewportWidth = 1280;
  private viewportHeight = 720;
  private currentDpr = 1;
  private frameWorkEmaMs = 2.0;
  private dprAdjustCooldown = 0;
  private wakeLockSentinel: { release: () => Promise<void> } | null = null;

  public readonly minimapData: MinimapData;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileDevice = detectMobileOrTablet();
    this.savedCustomization = loadCarCustomization();
    this.personalBestLapMs = loadTimeTrialBestLap();
    this.controllerMode = loadControllerMode();

    const width = Math.max(container.clientWidth, window.innerWidth, 320);
    const height = Math.max(container.clientHeight, window.innerHeight, 240);
    this.viewportWidth = width;
    this.viewportHeight = height;

    // 1. Direct swapchain hardware-accelerated WebGLRenderer — zero offscreen FBO copies for 150+ FPS
    const maxDpr = this.isSoftwareGl ? 1 : this.isMobileDevice ? 0.95 : 1.15;
    const enableShadows = !this.isSoftwareGl;

    this.renderer = new THREE.WebGLRenderer({
      alpha: false,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.currentDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    container.appendChild(this.renderer.domElement);

    // 2. Scene and sunlit alpine horizon fog matching sky dome mist (no reflection probes)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc8dff4);
    this.scene.fog = new THREE.FogExp2(0xd4e5f5, 0.00038);
    this.scene.environment = null;

    // 3. Soft afternoon sunlight + cool azure sky / warm valley bounce contrast
    const hemiLight = new THREE.HemisphereLight(0x93cbff, 0x45583a, 1.24);
    hemiLight.position.set(0, 180, 0);
    this.scene.add(hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.95);
    this.sunLight.position.set(-78, 125, 68);
    this.sunLight.castShadow = enableShadows;
    const shadowRes = this.isMobileDevice ? 512 : 1024;
    this.sunLight.shadow.mapSize.width = shadowRes;
    this.sunLight.shadow.mapSize.height = shadowRes;
    this.sunLight.shadow.camera.near = 35;
    this.sunLight.shadow.camera.far = 210;
    const shadowBounds = 22;
    this.sunLight.shadow.camera.left = -shadowBounds;
    this.sunLight.shadow.camera.right = shadowBounds;
    this.sunLight.shadow.camera.top = shadowBounds;
    this.sunLight.shadow.camera.bottom = -shadowBounds;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.024;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x9fd0ff, 0.82);
    rimLight.position.set(140, 65, -110);
    this.scene.add(rimLight);

    // 4. Build Track, Scenic Environment, Player Car (with saved livery), Physics, RaceManager, Camera, Particles & Audio
    const maxAnisotropy = Math.min(
      this.renderer.capabilities.getMaxAnisotropy(),
      4,
    );
    this.track = new RaceTrack(maxAnisotropy);
    this.scene.add(this.track.group);
    this.minimapData = this.track.getMinimapData(152, 14);

    this.environment = new RacingEnvironment(
      this.track,
      maxAnisotropy,
      this.isSoftwareGl,
      this.isMobileDevice,
    );
    this.scene.add(this.environment.group);

    this.carModel = new PlayerCarModel({
      bodyColor: this.savedCustomization.bodyColor,
      stripeColor: this.savedCustomization.stripeColor,
      caliperColor: this.savedCustomization.caliperColor,
    });
    this.scene.add(this.carModel.root);

    this.physics = new ArcadeCarPhysics(this.track, this.carModel.dimensions);

    this.raceManager = new RaceManager(this.track, this.physics);
    this.raceManager.setPlayerColorHex(numberToHex(this.savedCustomization.bodyColor));
    this.scene.add(this.raceManager.group);
    this.carModel.syncWithPhysics(this.physics.state);

    this.cameraSystem = new RacingCameraSystem(width / height);
    this.cameraSystem.update(this.physics.state, 'menu', 0.016);

    this.particles = new RacingParticles(this.isMobileDevice);
    this.scene.add(this.particles.group);

    this.audio = new RacingAudioEngine();
    const audioPrefs = loadAudioSettings();
    this.audio.setMasterVolume(audioPrefs.volume);
    this.audio.setMuted(audioPrefs.muted);

    this.input = new RacingInputController({
      onCycleCamera: () => {
        if (this.phase === 'playing') {
          this.cycleCamera();
        }
      },
      onResetCar: () => {
        if (this.phase === 'playing' && this.raceManager.canCarsMove) {
          this.resetCarPosition();
        }
      },
      onTogglePause: () => {
        if (this.phase === 'playing') {
          this.setPhase('paused');
        } else if (this.phase === 'paused') {
          this.setPhase('playing');
        } else if (this.phase === 'garage' || this.phase === 'modes') {
          this.closeSubScreen();
        }
      },
      onConfirmMenu: () => {
        if (this.phase === 'menu') {
          this.startRace();
        } else if (this.phase === 'modes') {
          this.startRace(this.raceMode);
        } else if (this.phase === 'finished') {
          this.restartRace();
        }
      },
    });
    this.input.setControllerMode(this.controllerMode);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraSystem.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.visualViewport?.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pointerdown', this.handleFirstUserGesture, { once: true, passive: true });
    window.addEventListener('touchstart', this.handleFirstUserGesture, { once: true, passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
      false,
    );

    this.emitTelemetry();
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  }

  public getSavedCustomization(): SavedCarCustomization {
    return { ...this.savedCustomization };
  }

  public getRaceMode(): RaceMode {
    return this.raceMode;
  }

  public getControllerMode(): ControllerMode {
    return this.controllerMode;
  }

  public setControllerMode(mode: ControllerMode): void {
    this.controllerMode = mode;
    saveControllerMode(mode);
    this.input.setControllerMode(mode);
    this.emitTelemetry();
  }

  public setVirtualInput(partial: Partial<VirtualInputState>): void {
    this.input.setVirtualInput(partial);
  }

  public clearVirtualInput(): void {
    this.input.clearVirtualInput();
  }

  // --- Navigation & Mode Switching ---

  public setRaceMode(mode: RaceMode): void {
    this.raceMode = mode;
    this.raceManager.cancelCountdown();
    this.raceManager.setRaceMode(mode);
    this.carModel.syncWithPhysics(this.physics.state);
    this.emitTelemetry();
  }

  public openGarage(): void {
    this.raceManager.cancelCountdown();
    // Place the player's car cleanly solo on the main straight in full sunlight
    this.physics.resetToStartGrid(this.track.getStartTransform());
    this.carModel.syncWithPhysics(this.physics.state);
    this.raceManager.setAIVisible(false);
    this.cameraSystem.enterGarage();
    this.setPhase('garage');
  }

  public openRaceModes(): void {
    this.raceManager.cancelCountdown();
    this.raceManager.setRaceMode(this.raceMode);
    this.carModel.syncWithPhysics(this.physics.state);
    this.setPhase('modes');
  }

  public closeSubScreen(): void {
    // Revert any unsaved garage preview back to persisted customization
    this.carModel.updateAppearance({
      bodyColor: this.savedCustomization.bodyColor,
      stripeColor: this.savedCustomization.stripeColor,
      caliperColor: this.savedCustomization.caliperColor,
    });
    this.raceManager.setRaceMode(this.raceMode);
    this.carModel.syncWithPhysics(this.physics.state);
    this.setPhase('menu');
  }

  // --- Garage Live Preview & Camera Controls ---

  public previewCarAppearance(appearance: CarAppearanceOptions): void {
    this.carModel.updateAppearance(appearance);
  }

  public applyCarCustomization(data: SavedCarCustomization): void {
    this.savedCustomization = { ...data };
    saveCarCustomization(this.savedCustomization);
    this.carModel.updateAppearance({
      bodyColor: data.bodyColor,
      stripeColor: data.stripeColor,
      caliperColor: data.caliperColor,
    });
    this.raceManager.setPlayerColorHex(numberToHex(data.bodyColor));
    this.emitTelemetry();
  }

  public setGarageView(view: GarageViewAngle): void {
    this.cameraSystem.setGarageView(view);
  }

  public setGarageAutoRotate(enabled: boolean): void {
    this.cameraSystem.setGarageAutoRotate(enabled);
  }

  public adjustGarageZoom(delta: number): void {
    this.cameraSystem.adjustGarageZoom(delta);
  }

  public dragGarageOrbit(deltaRadians: number): void {
    this.cameraSystem.dragGarageOrbit(deltaRadians);
  }

  // --- Race Lifecycle ---

  public startRace(modeOverride?: RaceMode): void {
    this.audio.unlock();
    if (modeOverride) {
      this.raceMode = modeOverride;
    }
    this.isNewPersonalBest = false;
    this.lapBannerText = null;
    this.lapBannerTimer = 0;
    this.sessionElapsedMs = 0;

    this.raceManager.setRaceMode(this.raceMode);
    const hasCountdown = this.raceManager.startCountdown();
    this.carModel.syncWithPhysics(this.physics.state);
    this.cameraSystem.setMode('chase');
    this.cameraSystem.snapToCar(this.physics.state);
    this.setPhase('playing');

    if (hasCountdown) {
      this.audio.playCountdownTone(false);
    } else {
      this.showLapBanner('FREE PRACTICE · DRIVE AT YOUR OWN PACE', 2.4);
      this.audio.playLapChime(false);
    }
  }

  public restartRace(): void {
    this.startRace(this.raceMode);
  }

  public returnToMenu(): void {
    this.sessionElapsedMs = 0;
    this.raceManager.cancelCountdown();
    this.raceManager.setRaceMode(this.raceMode);
    this.carModel.syncWithPhysics(this.physics.state);
    this.lapBannerText = null;
    this.lapBannerTimer = 0;
    this.isNewPersonalBest = false;
    this.setPhase('menu');
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public cycleCamera(): CameraMode {
    const next = this.cameraSystem.cycleMode();
    this.emitTelemetry();
    return next;
  }

  public resetCarPosition(): void {
    if (!this.raceManager.canCarsMove) return;
    this.physics.resetOnTrack();
    this.carModel.syncWithPhysics(this.physics.state);
    this.cameraSystem.snapToCar(this.physics.state);
    this.emitTelemetry();
  }

  // --- Audio Controls ---

  public toggleMute(): boolean {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    saveAudioSettings({ muted, volume: this.audio.volume });
    this.emitTelemetry();
    return muted;
  }

  public setMasterVolume(volume: number): void {
    this.audio.unlock();
    this.audio.setMasterVolume(volume);
    if (volume > 0 && this.audio.isMuted) {
      this.audio.setMuted(false);
    }
    saveAudioSettings({ muted: this.audio.isMuted, volume: this.audio.volume });
    this.emitTelemetry();
  }

  public playSoundTest(): void {
    this.audio.unlock();
    this.audio.playCountdownTone(true);
  }

  private setPhase(next: GamePhase): void {
    this.phase = next;
    if (next === 'playing') {
      this.requestWakeLock();
    } else {
      this.input.clearVirtualInput();
      this.releaseWakeLock();
    }
    this.callbacks.onPhaseChange(next);
    this.emitTelemetry();
  }

  private showLapBanner(text: string, durationSeconds: number): void {
    this.lapBannerText = text;
    this.lapBannerTimer = durationSeconds;
    this.emitTelemetry();
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedSeconds += dt;

    const isPlaying = this.phase === 'playing';

    // 0. Enforce 10-minute maximum session limit -> return cleanly to default Main Menu
    if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'finished') {
      this.sessionElapsedMs += dt * 1000;
      if (this.sessionElapsedMs >= this.maxSessionMs) {
        this.returnToMenu();
        this.scheduleNextFrame();
        return;
      }
    }

    // 1. Advance start countdown (Grand Prix & Time Trial only)
    const countdown = this.raceManager.advanceCountdown(dt, isPlaying);
    if (countdown.countdownChanged) {
      this.audio.playCountdownTone(countdown.countdownStep === 0);
      this.emitTelemetry();
    }

    // 2. Poll unified inputs (keyboard + touch/tilt/wheel/joystick + external gamepad)
    const playerCanDrive = isPlaying && this.raceManager.canCarsMove;
    this.input.pollFrame(playerCanDrive);

    // Step player driving physics when active, or smoothly brake to a complete stop once 3 laps finish
    if (this.phase === 'finished') {
      this.physics.stepFinishCoastToStop(dt);
    }
    const events = this.physics.step(
      this.input.state,
      dt,
      playerCanDrive,
      this.lastPlayerInSlipstream,
    );
    if (events.hitBoostPad) {
      this.audio.playBoostPadChime();
    }
    if (events.hitSlowPad) {
      this.audio.playSlowPadSound();
    }

    if (events.lapCompleted && events.completedLapTimeMs !== null && this.raceMode === 'time_trial') {
      if (
        this.personalBestLapMs === null ||
        events.completedLapTimeMs < this.personalBestLapMs
      ) {
        this.personalBestLapMs = events.completedLapTimeMs;
        this.isNewPersonalBest = true;
        saveTimeTrialBestLap(events.completedLapTimeMs);
      }
    }

    if (events.raceFinished) {
      this.raceManager.computeStandings(true);
      this.audio.playLapChime(true);
      this.lapBannerText = null;
      this.setPhase('finished');
    } else if (events.lapCompleted) {
      if (this.raceMode === 'practice') {
        this.showLapBanner(`LAP ${events.newLapNumber - 1} COMPLETE`, 2.2);
      } else {
        const isFinal = events.newLapNumber === this.physics.totalLaps;
        this.showLapBanner(
          isFinal ? 'FINAL LAP!' : `LAP ${events.newLapNumber} / ${this.physics.totalLaps}`,
          2.5,
        );
      }
      this.audio.playLapChime(false);
    }

    // 3. Step AI opponents (Grand Prix only), resolve pairwise collisions, and update standings
    const raceUpdate = this.raceManager.update(
      dt,
      this.phase === 'playing',
      this.phase === 'finished',
      true,
    );
    this.lastPlayerInSlipstream = playerCanDrive && raceUpdate.playerInSlipstream;

    // 4. Collision & overtake feedback
    if (raceUpdate.playerCollisionIntensity > 0.12) {
      this.audio.playCarCollision(raceUpdate.playerCollisionIntensity);
    }
    for (let i = 0; i < raceUpdate.collisionSparks.length; i++) {
      const sp = raceUpdate.collisionSparks[i];
      this.particles.emitCollisionSparks(sp.x, sp.y, sp.z, 4);
    }
    if (raceUpdate.playerGainedPosition) {
      this.audio.playOvertakeChime();
    }

    // 5. Sync visual player car mesh with physics state
    this.carModel.syncWithPhysics(this.physics.state);

    // 6. Keep directional sun shadow frustum centered around player car (when shadows enabled)
    const carPos = this.physics.state.position;
    if (this.sunLight.castShadow) {
      this.sunLight.position.set(carPos.x - 78, 125, carPos.z + 68);
      this.sunLight.target.position.set(carPos.x, 0, carPos.z);
    }

    // 7. Update particles (distance-culled AI tire smoke), camera, and animated volumetric/water/reflector environment
    if (this.phase !== 'paused') {
      if (isPlaying && raceUpdate.canMove && this.raceManager.isAIActive) {
        for (let i = 0; i < this.raceManager.aiRacers.length; i++) {
          const aiState = this.raceManager.aiRacers[i].state;
          if (aiState.driftIntensity > 0.25) {
            const dx = aiState.position.x - carPos.x;
            const dz = aiState.position.z - carPos.z;
            if (dx * dx + dz * dz < 80 * 80) {
              this.particles.emitAITireSmoke(aiState, dt);
            }
          }
        }
      }
      this.cameraSystem.update(this.physics.state, this.phase, dt);
      this.particles.update(
        this.physics.state,
        dt,
        this.cameraSystem.camera.position,
        this.cameraSystem.camera.quaternion,
      );
      this.environment.update(dt, this.elapsedSeconds, this.phase, carPos);
    } else {
      this.environment.update(0, this.elapsedSeconds, this.phase, carPos);
    }

    // 8. Update hybrid real-car sample & motorsport audio (silenced cleanly in menu/garage/modes/paused/finished)
    const drive = this.physics.getDrivetrainTelemetry();
    const throttleActive =
      playerCanDrive &&
      (this.input.state.accelerate ||
        (this.input.state.throttleAxis ?? 0) > 0.1 ||
        Boolean(this.physics.state.isBoosting));
    const numericGear = Number(drive.gear) || 1;
    this.audio.update(
      playerCanDrive ? drive.rpmNormalized : 0.16,
      playerCanDrive ? this.physics.state.driftIntensity : 0,
      playerCanDrive ? this.physics.state.wallHitIntensity : 0,
      isPlaying,
      playerCanDrive && this.raceManager.isAIActive ? raceUpdate.nearestAiDistance : Infinity,
      playerCanDrive && this.raceManager.isAIActive ? raceUpdate.nearestAiSpeedKmh : 0,
      playerCanDrive && Boolean(this.physics.state.isBoosting),
      numericGear,
      playerCanDrive ? this.physics.state.speedKmh : 0,
      throttleActive,
      playerCanDrive && this.physics.state.isBraking,
    );

    // 9. Lap banner countdown
    if (this.lapBannerTimer > 0) {
      this.lapBannerTimer -= dt;
      if (this.lapBannerTimer <= 0) {
        this.lapBannerText = null;
      }
    }

    // 10. Direct forward swapchain render (zero composer FBO passes for maximum FPS)
    this.renderer.render(this.scene, this.cameraSystem.camera);

    // 10b. Adaptive DPR governor to protect 150+ FPS (< 6.6ms) budget across Mobile, Tablet, and Desktop
    if (!this.isSoftwareGl) {
      const workMs = performance.now() - now;
      this.frameWorkEmaMs = this.frameWorkEmaMs * 0.9 + workMs * 0.1;
      this.dprAdjustCooldown -= dt;
      if (this.dprAdjustCooldown <= 0) {
        const maxDpr = Math.min(window.devicePixelRatio || 1, this.isMobileDevice ? 0.95 : 1.15);
        const minDpr = this.isMobileDevice ? 0.72 : 0.85;
        let nextDpr = this.currentDpr;
        if (this.frameWorkEmaMs > 4.6 && this.currentDpr > minDpr + 0.01) {
          nextDpr = Math.max(minDpr, this.currentDpr - 0.08);
        } else if (this.frameWorkEmaMs < 2.2 && this.currentDpr < maxDpr - 0.01) {
          nextDpr = Math.min(maxDpr, this.currentDpr + 0.05);
        }
        if (Math.abs(nextDpr - this.currentDpr) > 0.02) {
          this.currentDpr = nextDpr;
          this.renderer.setPixelRatio(this.currentDpr);
          this.renderer.setSize(this.viewportWidth, this.viewportHeight, false);
        }
        this.dprAdjustCooldown = 1.2;
      }
    }

    // 11. Push throttled HUD telemetry (~12Hz mobile / ~15Hz desktop so React stays invisible to frame time)
    this.telemetryTimer += dt;
    const telemetryInterval = this.isMobileDevice ? 0.085 : 0.066;
    if (this.telemetryTimer >= telemetryInterval) {
      this.telemetryTimer = 0;
      this.emitTelemetry();
    }

    this.scheduleNextFrame();
  };

  private emitTelemetry(): void {
    const drive = this.physics.getDrivetrainTelemetry();
    this.callbacks.onTelemetry({
      phase: this.phase,
      raceMode: this.raceMode,
      speedKmh: Math.round(this.physics.state.speedKmh),
      maxSpeedRecorded: Math.round(this.physics.maxSpeedRecorded),
      rpmNormalized: drive.rpmNormalized,
      gear: drive.gear,
      currentLap: this.physics.currentLap,
      totalLaps: this.physics.totalLaps,
      completedLaps: this.physics.completedLaps,
      raceTimeMs: this.physics.raceTimeMs,
      currentLapTimeMs: this.physics.currentLapTimeMs,
      bestLapTimeMs: this.physics.bestLapTimeMs,
      averageLapTimeMs: this.physics.getAverageLapTimeMs(),
      personalBestLapMs: this.personalBestLapMs,
      isNewPersonalBest: this.isNewPersonalBest,
      position: this.raceManager.playerPosition,
      totalRacers: this.raceManager.totalRacers,
      standings: this.raceManager.standings,
      opponentsBeaten: this.raceManager.opponentsBeaten,
      countdownText: this.raceManager.countdownText,
      countdownStep: this.raceManager.countdownStep,
      cameraMode: this.cameraSystem.mode,
      cameraLabel: this.cameraSystem.modeLabel,
      isBraking: this.physics.state.isBraking,
      isHandbraking: this.physics.state.isHandbraking,
      boostCharge: Math.round(this.physics.state.boostCharge ?? 100),
      isBoosting: Boolean(this.physics.state.isBoosting),
      isSlowed: Boolean(this.physics.state.isSlowed),
      inSlipstream: Boolean(this.physics.state.inSlipstream),
      tireGrip: Math.round(this.physics.state.tireGrip ?? 100),
      wrongWay: this.physics.state.wrongWay,
      onSlipSurface: Boolean(this.physics.state.onSlipSurface),
      onRoughSurface: Boolean(this.physics.state.onRoughSurface),
      sharpTurnCue: this.physics.state.sharpTurnCue ?? null,
      lapBannerText: this.lapBannerText,
      overtakeBannerText: this.raceManager.activeOvertakeBanner,
      carX: this.physics.state.position.x,
      carZ: this.physics.state.position.z,
      carYaw: this.physics.state.yaw,
      minimapRacers: this.raceManager.minimapRacers,
      isMuted: this.audio.isMuted,
      masterVolume: this.audio.volume,
      controllerMode: this.controllerMode,
      gamepadName: this.input.connectedGamepadName,
    });
  }

  private handleFirstUserGesture = (): void => {
    this.audio.unlock();
  };

  private requestWakeLock(): void {
    if (!this.isMobileDevice || this.wakeLockSentinel) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock?.request) return;
    nav.wakeLock
      .request('screen')
      .then((sentinel) => {
        if (this.disposed || this.phase !== 'playing') {
          sentinel.release().catch(() => {});
          return;
        }
        this.wakeLockSentinel = sentinel;
      })
      .catch(() => {
        // Ignore unsupported or low-battery wake lock rejections
      });
  }

  private releaseWakeLock(): void {
    if (!this.wakeLockSentinel) return;
    const sentinel = this.wakeLockSentinel;
    this.wakeLockSentinel = null;
    sentinel.release().catch(() => {});
  }

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.input.clearVirtualInput();
      this.releaseWakeLock();
      if (this.phase === 'playing') {
        this.setPhase('paused');
      }
    } else {
      this.lastFrameTime = performance.now();
      if (this.phase === 'playing') {
        this.requestWakeLock();
      }
    }
  };

  private handleResize = (): void => {
    const vpWidth = window.visualViewport?.width ?? window.innerWidth;
    const vpHeight = window.visualViewport?.height ?? window.innerHeight;
    const width = Math.max(this.container.clientWidth || vpWidth, 320);
    const height = Math.max(this.container.clientHeight || vpHeight, 240);
    this.viewportWidth = width;
    this.viewportHeight = height;
    const maxDpr = this.isSoftwareGl ? 1 : this.isMobileDevice ? 0.95 : 1.15;
    this.currentDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.cameraSystem.resize(width / height);
    this.renderer.setPixelRatio(this.currentDpr);
    this.renderer.setSize(width, height);
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.callbacks.onWebglError?.('Graphics context paused. Attempting automatic recovery…');
  };

  private handleContextRestored = (): void => {
    this.callbacks.onWebglError?.('');
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.releaseWakeLock();

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pointerdown', this.handleFirstUserGesture);
    window.removeEventListener('touchstart', this.handleFirstUserGesture);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );

    this.input.dispose();
    this.audio.dispose();
    this.particles.dispose();
    this.raceManager.dispose();
    this.carModel.dispose();
    this.environment.dispose();
    this.track.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
