/**
 * Procedural Web Audio racing sound engine (zero external audio files).
 * Generates multi-oscillator engine harmonics, drift tire screech, barrier thuds,
 * and lap completion chimes.
 */
export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private aiEngineOsc: OscillatorNode | null = null;
  private aiEngineFilter: BiquadFilterNode | null = null;
  private aiEngineGain: GainNode | null = null;

  private boostFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;
  private boostTurbineOsc: OscillatorNode | null = null;
  private boostTurbineGain: GainNode | null = null;

  private muted = false;
  private masterVolume = 0.75; // 0..1 user preference
  private initialized = false;
  private lastWallHitAt = 0;
  private lastCarHitAt = 0;

  public get isMuted(): boolean {
    return this.muted;
  }

  public get volume(): number {
    return this.masterVolume;
  }

  private get effectiveGain(): number {
    return this.muted ? 0 : this.masterVolume * 0.36;
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.effectiveGain;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine synth: dual slightly detuned sawtooth + triangle through dynamic lowpass
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 340;
      engineFilter.Q.value = 2.6;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 64;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 128;

      osc1.connect(engineFilter);
      osc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Tire screech noise loop
      const bufferSize = ctx.sampleRate * 1.5;
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1450;
      screechFilter.Q.value = 4.5;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;

      noiseSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(master);
      noiseSrc.start();

      this.screechFilter = screechFilter;
      this.screechGain = screechGain;

      // Single pooled distance-attenuated nearest-rival engine hum (prevents audio overlap)
      const aiFilter = ctx.createBiquadFilter();
      aiFilter.type = 'lowpass';
      aiFilter.frequency.value = 380;

      const aiGain = ctx.createGain();
      aiGain.gain.value = 0;

      const aiOsc = ctx.createOscillator();
      aiOsc.type = 'sawtooth';
      aiOsc.frequency.value = 82;

      aiOsc.connect(aiFilter);
      aiFilter.connect(aiGain);
      aiGain.connect(master);
      aiOsc.start();

      this.aiEngineOsc = aiOsc;
      this.aiEngineFilter = aiFilter;
      this.aiEngineGain = aiGain;

      // Speed Booster / Nitrous Jet Whoosh + High-Tech Turbine Shimmer
      const boostNoiseSrc = ctx.createBufferSource();
      boostNoiseSrc.buffer = noiseBuf;
      boostNoiseSrc.loop = true;

      const boostFilter = ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 820;
      boostFilter.Q.value = 1.6;

      const boostGain = ctx.createGain();
      boostGain.gain.value = 0;

      boostNoiseSrc.connect(boostFilter);
      boostFilter.connect(boostGain);
      boostGain.connect(master);
      boostNoiseSrc.start();

      const boostTurbineOsc = ctx.createOscillator();
      boostTurbineOsc.type = 'triangle';
      boostTurbineOsc.frequency.value = 460;

      const boostTurbineGain = ctx.createGain();
      boostTurbineGain.gain.value = 0;

      boostTurbineOsc.connect(boostTurbineGain);
      boostTurbineGain.connect(master);
      boostTurbineOsc.start();

      this.boostFilter = boostFilter;
      this.boostGain = boostGain;
      this.boostTurbineOsc = boostTurbineOsc;
      this.boostTurbineGain = boostTurbineGain;

      this.initialized = true;
    } catch {
      // Gracefully ignore if browser blocks AudioContext
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.effectiveGain, this.ctx.currentTime, 0.04);
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.effectiveGain, this.ctx.currentTime, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public update(
    rpmNormalized: number,
    driftIntensity: number,
    wallHitIntensity: number,
    active: boolean,
    nearestAiDistance = Infinity,
    nearestAiSpeedKmh = 0,
    isBoosting = false,
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.screechGain ||
      !this.screechFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0.0, now, 0.06);
      if (this.aiEngineGain) {
        this.aiEngineGain.gain.setTargetAtTime(0.0, now, 0.08);
      }
      if (this.boostGain) {
        this.boostGain.gain.setTargetAtTime(0.0, now, 0.06);
      }
      if (this.boostTurbineGain) {
        this.boostTurbineGain.gain.setTargetAtTime(0.0, now, 0.06);
      }
      return;
    }

    const boostPitchFactor = isBoosting ? 1.18 : 1.0;
    const baseFreq = (56 + rpmNormalized * 168) * boostPitchFactor;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.035);
    this.engineFilter.frequency.setTargetAtTime(
      240 + rpmNormalized * 1150 + (isBoosting ? 420 : 0),
      now,
      0.04,
    );
    this.engineGain.gain.setTargetAtTime(0.14 + rpmNormalized * 0.14, now, 0.05);

    const screechVol = Math.min(0.24, driftIntensity * 0.22);
    this.screechGain.gain.setTargetAtTime(screechVol, now, 0.04);
    this.screechFilter.frequency.setTargetAtTime(1250 + driftIntensity * 520, now, 0.05);

    // Speed Booster jet whoosh + turbine spool
    if (this.boostFilter && this.boostGain && this.boostTurbineOsc && this.boostTurbineGain) {
      this.boostGain.gain.setTargetAtTime(isBoosting ? 0.22 : 0.0, now, isBoosting ? 0.04 : 0.1);
      this.boostFilter.frequency.setTargetAtTime(
        isBoosting ? 920 + rpmNormalized * 680 : 520,
        now,
        0.06,
      );
      this.boostTurbineGain.gain.setTargetAtTime(
        isBoosting ? 0.075 : 0.0,
        now,
        isBoosting ? 0.05 : 0.1,
      );
      this.boostTurbineOsc.frequency.setTargetAtTime(
        isBoosting ? 540 + rpmNormalized * 340 : 340,
        now,
        0.07,
      );
    }

    // Distance-attenuated proximity hum for nearest AI rival within 28m
    if (this.aiEngineOsc && this.aiEngineFilter && this.aiEngineGain) {
      const proximity =
        nearestAiDistance < 28 ? Math.max(0, 1 - nearestAiDistance / 28) : 0;
      const aiSpeedNorm = Math.min(1, nearestAiSpeedKmh / 250);
      const aiGainVal = proximity * proximity * (0.04 + aiSpeedNorm * 0.09);
      this.aiEngineOsc.frequency.setTargetAtTime(68 + aiSpeedNorm * 135, now, 0.05);
      this.aiEngineFilter.frequency.setTargetAtTime(260 + aiSpeedNorm * 720, now, 0.05);
      this.aiEngineGain.gain.setTargetAtTime(aiGainVal, now, 0.06);
    }

    if (wallHitIntensity > 0.35 && now - this.lastWallHitAt > 0.22) {
      this.lastWallHitAt = now;
      this.playWallImpact(wallHitIntensity);
    }
  }

  private playWallImpact(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    gain.gain.setValueAtTime(0.45 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLapChime(isFinish = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880.0];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t0 = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.22, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.34);
    });
  }

  public playCountdownTone(isGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = isGo ? [880, 1174.66] : [440];
    const duration = isGo ? 0.36 : 0.18;

    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isGo ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(isGo ? 0.28 : 0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }
  }

  public playCarCollision(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCarHitAt < 0.18) return;
    this.lastCarHitAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);

    gain.gain.setValueAtTime(0.36 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playOvertakeChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.12);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playBoostPadChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.18);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playSlowPadSound(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.28);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
