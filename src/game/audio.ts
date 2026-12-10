const ENGINE_SAMPLE_URL =
  '/assets/aistudio/freesound_community-car-acceleration-inside-car-7087_a662a967.mp3';

/**
 * Studio-Grade Hybrid Motorsport Audio Engine.
 * Combines 3 seamless equal-power crossfaded real-car RPM sample loops extracted from
 * the authentic cabin acceleration recording with warm analog sub-exhaust harmonics,
 * dynamic throttle-load filtering, dual-clutch gear-shift pops & downshift burbles,
 * turbo/NOS boost roar, high-speed cabin wind rush, drift tire screech, and
 * proximity-filtered real AI rival engine audio.
 */
export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  // Dynamic cabin engine bus (shared by real MP3 sample loops + warm analog sub-harmonics)
  private engineBusFilter: BiquadFilterNode | null = null;
  private engineBodyEq: BiquadFilterNode | null = null;
  private engineBusGain: GainNode | null = null;

  // Real car recording 3-band RPM sample loops (Low / Mid / High)
  private sampleLowSrc: AudioBufferSourceNode | null = null;
  private sampleMidSrc: AudioBufferSourceNode | null = null;
  private sampleHighSrc: AudioBufferSourceNode | null = null;
  private sampleLowGain: GainNode | null = null;
  private sampleMidGain: GainNode | null = null;
  private sampleHighGain: GainNode | null = null;
  private sampleLayersReady = false;
  private sampleLoadPromise: Promise<ArrayBuffer | null> | null = null;
  private sampleDecodeStarted = false;

  // Warm analog V8/V10 harmonic reinforcement (instant sound before decode + tight sub-exhaust punch)
  private subOsc: OscillatorNode | null = null;
  private harmOsc1: OscillatorNode | null = null;
  private harmOsc2: OscillatorNode | null = null;
  private synthFilter: BiquadFilterNode | null = null;
  private synthGain: GainNode | null = null;
  private subGain: GainNode | null = null;

  // Tire screech & high-speed cabin wind/road noise
  private noiseBuffer: AudioBuffer | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Pooled nearest-rival AI engine (upgrades automatically to real car sample on decode)
  private aiSampleSrc: AudioBufferSourceNode | null = null;
  private aiEngineOsc: OscillatorNode | null = null;
  private aiEngineFilter: BiquadFilterNode | null = null;
  private aiEngineGain: GainNode | null = null;
  private aiUsingSample = false;

  // Speed Booster / Nitrous jet rush + turbo whistle
  private boostFilter: BiquadFilterNode | null = null;
  private boostGain: GainNode | null = null;
  private boostTurbineOsc: OscillatorNode | null = null;
  private boostTurbineGain: GainNode | null = null;

  private muted = false;
  private masterVolume = 0.75; // 0..1 user preference
  private initialized = false;
  private disposed = false;

  private lastWallHitAt = 0;
  private lastCarHitAt = 0;
  private prevGear = 1;
  private lastGearShiftAt = 0;
  private shiftCutUntil = 0;
  private smoothedRpm = 0.16;
  private smoothedLoad = 0.25;

  constructor() {
    // Pre-fetch the real car acceleration MP3 immediately so decoding is near-instant on user gesture
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      this.sampleLoadPromise = fetch(ENGINE_SAMPLE_URL)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
    }
  }

  public get isMuted(): boolean {
    return this.muted;
  }

  public get volume(): number {
    return this.masterVolume;
  }

  private get effectiveGain(): number {
    return this.muted ? 0 : this.masterVolume * 0.62;
  }

  public unlock(): void {
    if (this.disposed) return;

    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (!this.sampleDecodeStarted && this.ctx) {
        void this.loadAndWireSampleLayers(this.ctx);
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Studio master bus with soft compressor/limiter for rich, loud, distortion-free cabin sound
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 14;
      compressor.ratio.value = 4.2;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.14;

      const master = ctx.createGain();
      master.gain.value = this.effectiveGain;
      compressor.connect(master);
      master.connect(ctx.destination);
      this.compressor = compressor;
      this.masterGain = master;

      // --- 1. Shared Dynamic Cabin Engine Bus (Lowpass + Warm Exhaust Mid-Bass Presence EQ) ---
      const engineBodyEq = ctx.createBiquadFilter();
      engineBodyEq.type = 'peaking';
      engineBodyEq.frequency.value = 145;
      engineBodyEq.Q.value = 1.1;
      engineBodyEq.gain.value = 5.0;

      const engineBusFilter = ctx.createBiquadFilter();
      engineBusFilter.type = 'lowpass';
      engineBusFilter.frequency.value = 900;
      engineBusFilter.Q.value = 1.35;

      const engineBusGain = ctx.createGain();
      engineBusGain.gain.value = 0.0;

      engineBodyEq.connect(engineBusFilter);
      engineBusFilter.connect(engineBusGain);
      engineBusGain.connect(compressor);

      this.engineBodyEq = engineBodyEq;
      this.engineBusFilter = engineBusFilter;
      this.engineBusGain = engineBusGain;

      // --- 2. Warm Analog V8/V10 Harmonic Reinforcement (Waveshaper-saturated + Deep Sub Pulse) ---
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.createWarmDriveCurve(2.2);
      shaper.oversample = '2x';

      const synthFilter = ctx.createBiquadFilter();
      synthFilter.type = 'lowpass';
      synthFilter.frequency.value = 420;
      synthFilter.Q.value = 1.8;

      const synthGain = ctx.createGain();
      synthGain.gain.value = 0.28;

      const harmOsc1 = ctx.createOscillator();
      harmOsc1.type = 'sawtooth';
      harmOsc1.frequency.value = 58;

      const harmOsc2 = ctx.createOscillator();
      harmOsc2.type = 'triangle';
      harmOsc2.frequency.value = 87; // 1.5x fifth harmonic for authentic multi-cylinder growl

      harmOsc1.connect(shaper);
      harmOsc2.connect(shaper);
      shaper.connect(synthFilter);
      synthFilter.connect(synthGain);
      synthGain.connect(engineBodyEq);

      // Clean deep sub-bass exhaust pulse
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 46;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.16;
      subOsc.connect(subGain);
      subGain.connect(engineBodyEq);

      harmOsc1.start();
      harmOsc2.start();
      subOsc.start();

      this.harmOsc1 = harmOsc1;
      this.harmOsc2 = harmOsc2;
      this.subOsc = subOsc;
      this.synthFilter = synthFilter;
      this.synthGain = synthGain;
      this.subGain = subGain;

      // --- 3. Shared Pink-Shaped Noise Buffer (Tire Screech, Cabin Wind, Exhaust Pops, Boost) ---
      const bufferSize = Math.floor(ctx.sampleRate * 2.0);
      const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
      }
      this.noiseBuffer = noiseBuf;

      // Drift Tire Screech
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1520;
      screechFilter.Q.value = 5.2;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;

      screechSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(compressor);
      screechSrc.start();

      this.screechFilter = screechFilter;
      this.screechGain = screechGain;

      // High-Speed Aerodynamic Cabin Wind & Asphalt Rolling Rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 340;
      windFilter.Q.value = 0.85;

      const windGain = ctx.createGain();
      windGain.gain.value = 0;

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(compressor);
      windSrc.start();

      this.windFilter = windFilter;
      this.windGain = windGain;

      // --- 4. Nearest-Rival AI Proximity Engine ---
      const aiFilter = ctx.createBiquadFilter();
      aiFilter.type = 'bandpass';
      aiFilter.frequency.value = 420;
      aiFilter.Q.value = 0.9;

      const aiGain = ctx.createGain();
      aiGain.gain.value = 0;

      const aiOsc = ctx.createOscillator();
      aiOsc.type = 'sawtooth';
      aiOsc.frequency.value = 78;

      aiOsc.connect(aiFilter);
      aiFilter.connect(aiGain);
      aiGain.connect(compressor);
      aiOsc.start();

      this.aiEngineOsc = aiOsc;
      this.aiEngineFilter = aiFilter;
      this.aiEngineGain = aiGain;

      // --- 5. Speed Booster / Nitrous Jet Surge + Turbo Spool Whistle ---
      const boostNoiseSrc = ctx.createBufferSource();
      boostNoiseSrc.buffer = noiseBuf;
      boostNoiseSrc.loop = true;

      const boostFilter = ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 780;
      boostFilter.Q.value = 1.4;

      const boostGain = ctx.createGain();
      boostGain.gain.value = 0;

      boostNoiseSrc.connect(boostFilter);
      boostFilter.connect(boostGain);
      boostGain.connect(compressor);
      boostNoiseSrc.start();

      const boostTurbineOsc = ctx.createOscillator();
      boostTurbineOsc.type = 'sine';
      boostTurbineOsc.frequency.value = 620;

      const boostTurbineGain = ctx.createGain();
      boostTurbineGain.gain.value = 0;

      boostTurbineOsc.connect(boostTurbineGain);
      boostTurbineGain.connect(compressor);
      boostTurbineOsc.start();

      this.boostFilter = boostFilter;
      this.boostGain = boostGain;
      this.boostTurbineOsc = boostTurbineOsc;
      this.boostTurbineGain = boostTurbineGain;

      this.initialized = true;

      // Decode & wire the real car MP3 acceleration sample layers asynchronously
      void this.loadAndWireSampleLayers(ctx);
    } catch {
      // Gracefully ignore if browser blocks AudioContext
    }
  }

  /**
   * Decodes the real cabin car acceleration MP3 and builds 3 seamless equal-power crossfaded
   * RPM loop buffers (Low Rumble, Mid Acceleration Growl, High Redline Roar) with zero loop clicks.
   */
  private async loadAndWireSampleLayers(ctx: AudioContext): Promise<void> {
    if (this.sampleDecodeStarted || this.disposed) return;
    this.sampleDecodeStarted = true;

    try {
      let arrayBuf = this.sampleLoadPromise ? await this.sampleLoadPromise : null;
      if (!arrayBuf) {
        const res = await fetch(ENGINE_SAMPLE_URL);
        if (!res.ok) return;
        arrayBuf = await res.arrayBuffer();
      }
      if (this.disposed || !this.ctx || !this.engineBodyEq) return;

      // Slice copy so decodeAudioData can safely detach the buffer
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      if (this.disposed || !this.ctx || !this.engineBodyEq) return;

      // Extract 3 acoustically matched seamless crossfaded loops from the 28.56s real recording:
      // Low:  11.4s - 13.3s (steady warm ~59Hz cabin cruise/idle rumble)
      // Mid:   9.65s - 11.0s (rich throaty ~101Hz mid-RPM acceleration pull)
      // High: 18.65s - 20.25s (intense ~132Hz+ full-throttle redline roar)
      const lowBuf = this.createSeamlessLoopBuffer(ctx, decoded, 11.4, 13.3, 0.28, 0.28);
      const midBuf = this.createSeamlessLoopBuffer(ctx, decoded, 9.65, 11.0, 0.26, 0.28);
      const highBuf = this.createSeamlessLoopBuffer(ctx, decoded, 18.65, 20.25, 0.26, 0.30);

      const lowGain = ctx.createGain();
      const midGain = ctx.createGain();
      const highGain = ctx.createGain();
      lowGain.gain.value = 0;
      midGain.gain.value = 0;
      highGain.gain.value = 0;

      const lowSrc = ctx.createBufferSource();
      lowSrc.buffer = lowBuf;
      lowSrc.loop = true;
      lowSrc.connect(lowGain);
      lowGain.connect(this.engineBodyEq);

      const midSrc = ctx.createBufferSource();
      midSrc.buffer = midBuf;
      midSrc.loop = true;
      midSrc.connect(midGain);
      midGain.connect(this.engineBodyEq);

      const highSrc = ctx.createBufferSource();
      highSrc.buffer = highBuf;
      highSrc.loop = true;
      highSrc.connect(highGain);
      highGain.connect(this.engineBodyEq);

      const t0 = ctx.currentTime + 0.02;
      lowSrc.start(t0);
      midSrc.start(t0);
      highSrc.start(t0);

      this.sampleLowSrc = lowSrc;
      this.sampleMidSrc = midSrc;
      this.sampleHighSrc = highSrc;
      this.sampleLowGain = lowGain;
      this.sampleMidGain = midGain;
      this.sampleHighGain = highGain;
      this.sampleLayersReady = true;

      // Upgrade AI rival proximity engine to also use the authentic real car sample loop
      if (this.aiEngineFilter && this.aiEngineOsc) {
        try {
          this.aiEngineOsc.stop();
          this.aiEngineOsc.disconnect();
        } catch {
          // ignore if already stopped
        }
        const aiSrc = ctx.createBufferSource();
        aiSrc.buffer = midBuf;
        aiSrc.loop = true;
        aiSrc.connect(this.aiEngineFilter);
        aiSrc.start(t0);
        this.aiSampleSrc = aiSrc;
        this.aiUsingSample = true;
      }

      // Gently pull back the analog synth reinforcement now that the real MP3 engine layers are live
      if (this.synthGain) {
        this.synthGain.gain.setTargetAtTime(0.055, ctx.currentTime, 0.15);
      }
      if (this.subGain) {
        this.subGain.gain.setTargetAtTime(0.095, ctx.currentTime, 0.15);
      }
    } catch {
      // Fallback: upgraded warm analog V8/V10 synth remains active seamlessly
    }
  }

  /**
   * Builds a click-free, equal-power overlap-add crossfaded looping AudioBuffer
   * normalized to a consistent target RMS loudness.
   */
  private createSeamlessLoopBuffer(
    ctx: AudioContext,
    source: AudioBuffer,
    startSec: number,
    endSec: number,
    fadeSec: number,
    targetRms: number,
  ): AudioBuffer {
    const sr = source.sampleRate;
    const channels = Math.min(2, source.numberOfChannels);
    const startIdx = Math.max(0, Math.min(source.length - 1, Math.floor(startSec * sr)));
    const endIdx = Math.max(startIdx + 2048, Math.min(source.length, Math.floor(endSec * sr)));
    const rawLen = endIdx - startIdx;
    const fadeLen = Math.min(Math.floor(fadeSec * sr), Math.floor(rawLen * 0.32));
    const loopLen = Math.max(1024, rawLen - fadeLen);

    const out = ctx.createBuffer(channels, loopLen, sr);

    // Measure source segment RMS first so Low, Mid, and High bands crossfade at matched power
    let sumSq = 0;
    const ch0 = source.getChannelData(0);
    for (let i = 0; i < loopLen; i++) {
      const s = ch0[startIdx + i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / loopLen) || 0.1;
    const normGain = Math.min(3.4, targetRms / rms);

    for (let c = 0; c < channels; c++) {
      const srcData = source.getChannelData(c);
      const dstData = out.getChannelData(c);

      for (let i = 0; i < loopLen; i++) {
        let sample = srcData[startIdx + i];
        // Blend the tail [loopLen .. loopLen+fadeLen) equal-power into the start [0 .. fadeLen)
        if (i < fadeLen) {
          const p = i / fadeLen; // 0 -> 1
          const fadeIn = Math.sin(p * Math.PI * 0.5);
          const fadeOut = Math.cos(p * Math.PI * 0.5);
          const tailSample = srcData[startIdx + loopLen + i];
          sample = sample * fadeIn + tailSample * fadeOut;
        }
        dstData[i] = Math.max(-0.98, Math.min(0.98, sample * normGain));
      }
    }

    return out;
  }

  private createWarmDriveCurve(amount: number): Float32Array<ArrayBuffer> {
    const n = 512;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    return curve;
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
    gear = 1,
    speedKmh = 0,
    isThrottleOn = true,
    isBraking = false,
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineBusFilter ||
      !this.engineBusGain ||
      !this.screechGain ||
      !this.screechFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active) {
      this.engineBusGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0.0, now, 0.06);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0.0, now, 0.08);
      if (this.aiEngineGain) this.aiEngineGain.gain.setTargetAtTime(0.0, now, 0.08);
      if (this.boostGain) this.boostGain.gain.setTargetAtTime(0.0, now, 0.06);
      if (this.boostTurbineGain) this.boostTurbineGain.gain.setTargetAtTime(0.0, now, 0.06);
      this.prevGear = gear;
      return;
    }

    // Smooth RPM & throttle load for natural inertia
    const clampedRpm = Math.max(0, Math.min(1, rpmNormalized));
    this.smoothedRpm += (clampedRpm - this.smoothedRpm) * 0.24;
    const targetLoad = isBoosting ? 1.0 : isThrottleOn ? 0.88 : isBraking ? 0.22 : 0.34;
    this.smoothedLoad += (targetLoad - this.smoothedLoad) * 0.16;

    // Detect real gear shifts (upshift torque-cut bark & downshift overrun burble)
    if (gear !== this.prevGear && speedKmh > 25 && now - this.lastGearShiftAt > 0.16) {
      if (gear > this.prevGear) {
        this.shiftCutUntil = now + 0.065;
        this.playGearShiftPop(true, isBoosting);
      } else if (gear < this.prevGear && speedKmh > 65) {
        this.playGearShiftPop(false, false);
      }
      this.lastGearShiftAt = now;
    }
    this.prevGear = gear;

    const rpm = this.smoothedRpm;
    const load = this.smoothedLoad;
    const boostPitch = isBoosting ? 1.14 : 1.0;
    const shiftCutScale = now < this.shiftCutUntil ? 0.56 : 1.0;

    // 1. Update 3-Band Real Car Recording Sample Loops (Low / Mid / High crossfaded seamlessly)
    if (
      this.sampleLayersReady &&
      this.sampleLowSrc &&
      this.sampleMidSrc &&
      this.sampleHighSrc &&
      this.sampleLowGain &&
      this.sampleMidGain &&
      this.sampleHighGain
    ) {
      // Smooth continuous pitch scaling matched to each recording slice's real fundamental RPM
      const lowRate = (0.76 + rpm * 1.12) * boostPitch;
      const midRate = (0.62 + rpm * 1.06) * boostPitch;
      const highRate = (0.68 + rpm * 0.96 + (isBoosting ? 0.14 : 0)) * boostPitch;

      this.sampleLowSrc.playbackRate.setTargetAtTime(lowRate, now, 0.032);
      this.sampleMidSrc.playbackRate.setTargetAtTime(midRate, now, 0.032);
      this.sampleHighSrc.playbackRate.setTargetAtTime(highRate, now, 0.032);

      // Equal-power 3-band RPM crossfade weights
      const lowW = Math.max(0, 1.0 - Math.max(0, (rpm - 0.14) / 0.42));
      const midIn = Math.min(1, Math.max(0, (rpm - 0.12) / 0.30));
      const midOut = Math.max(0, 1.0 - Math.max(0, (rpm - 0.62) / 0.36));
      const midW = midIn * midOut * (0.72 + load * 0.38);
      const highW = Math.min(1, Math.max(0, (rpm - 0.48) / 0.44)) * (0.65 + load * 0.48);

      this.sampleLowGain.gain.setTargetAtTime(lowW * 0.92, now, 0.04);
      this.sampleMidGain.gain.setTargetAtTime(midW * 1.08, now, 0.04);
      this.sampleHighGain.gain.setTargetAtTime(highW * (isBoosting ? 1.32 : 1.15), now, 0.04);
    }

    // 2. Update Warm Analog Sub-Exhaust & Harmonic Reinforcement (tight pitch core)
    if (this.harmOsc1 && this.harmOsc2 && this.subOsc && this.synthFilter) {
      const baseFreq = (48 + rpm * 138 + (gear - 1) * 4.5) * boostPitch;
      this.harmOsc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
      this.harmOsc2.frequency.setTargetAtTime(baseFreq * 1.503, now, 0.03);
      this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
      this.synthFilter.frequency.setTargetAtTime(
        260 + rpm * 980 + load * 420 + (isBoosting ? 360 : 0),
        now,
        0.04,
      );
    }

    // 3. Dynamic Cabin Throttle-Load Filter & Master Engine Envelope
    const cutoff =
      520 + rpm * 2450 + load * 1350 + (isBoosting ? 900 : 0);
    this.engineBusFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
    if (this.engineBodyEq) {
      this.engineBodyEq.frequency.setTargetAtTime(115 + rpm * 110, now, 0.06);
      this.engineBodyEq.gain.setTargetAtTime(4.2 + load * 2.4, now, 0.06);
    }

    const busLevel = (0.34 + rpm * 0.34 + load * 0.16 + (isBoosting ? 0.1 : 0)) * shiftCutScale;
    this.engineBusGain.gain.setTargetAtTime(busLevel, now, 0.03);

    // 4. Tire Screech on Hard Drifts & Threshold Braking
    const screechVol = Math.min(0.26, driftIntensity * 0.24);
    this.screechGain.gain.setTargetAtTime(screechVol, now, 0.035);
    this.screechFilter.frequency.setTargetAtTime(1320 + driftIntensity * 620, now, 0.045);

    // 5. High-Speed Cabin Wind & Asphalt Rolling Rush (120 -> 550 km/h)
    if (this.windGain && this.windFilter) {
      const speedFactor = Math.max(0, Math.min(1, (speedKmh - 95) / 380));
      this.windGain.gain.setTargetAtTime(speedFactor * speedFactor * 0.16, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(280 + speedFactor * 720, now, 0.08);
    }

    // 6. Speed Booster / Nitrous Jet Whoosh + Subtle Turbo Spool
    if (this.boostFilter && this.boostGain && this.boostTurbineOsc && this.boostTurbineGain) {
      this.boostGain.gain.setTargetAtTime(isBoosting ? 0.2 : 0.0, now, isBoosting ? 0.04 : 0.1);
      this.boostFilter.frequency.setTargetAtTime(
        isBoosting ? 900 + rpm * 780 : 480,
        now,
        0.05,
      );
      this.boostTurbineGain.gain.setTargetAtTime(
        isBoosting ? 0.045 : 0.0,
        now,
        isBoosting ? 0.05 : 0.1,
      );
      this.boostTurbineOsc.frequency.setTargetAtTime(
        isBoosting ? 640 + rpm * 460 : 380,
        now,
        0.06,
      );
    }

    // 7. Nearest AI Rival Proximity Roar (real sample loop with speed pitch shift!)
    if (this.aiEngineFilter && this.aiEngineGain) {
      const proximity =
        nearestAiDistance < 34 ? Math.max(0, 1 - nearestAiDistance / 34) : 0;
      const aiSpeedNorm = Math.min(1.2, nearestAiSpeedKmh / 420);
      const aiGainVal = proximity * proximity * (this.aiUsingSample ? 0.34 : 0.11);
      if (this.aiUsingSample && this.aiSampleSrc) {
        this.aiSampleSrc.playbackRate.setTargetAtTime(0.75 + aiSpeedNorm * 0.92, now, 0.05);
      } else if (this.aiEngineOsc) {
        this.aiEngineOsc.frequency.setTargetAtTime(66 + aiSpeedNorm * 130, now, 0.05);
      }
      this.aiEngineFilter.frequency.setTargetAtTime(340 + aiSpeedNorm * 950, now, 0.05);
      this.aiEngineGain.gain.setTargetAtTime(aiGainVal, now, 0.055);
    }

    if (wallHitIntensity > 0.35 && now - this.lastWallHitAt > 0.22) {
      this.lastWallHitAt = now;
      this.playWallImpact(wallHitIntensity);
    }
  }

  /**
   * Authentic motorsport dual-clutch upshift exhaust bark & downshift overrun burble.
   */
  private playGearShiftPop(isUpshift: boolean, isBoosting: boolean): void {
    if (!this.ctx || !this.compressor || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const popCount = isUpshift ? 1 : 2;
    for (let i = 0; i < popCount; i++) {
      const t0 = now + i * 0.055;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isUpshift ? (isBoosting ? 240 : 185) : 150, t0);
      filter.Q.value = 1.8;

      const gain = this.ctx.createGain();
      const peak = isUpshift ? (isBoosting ? 0.34 : 0.24) : 0.16;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + (isUpshift ? 0.085 : 0.065));

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.compressor);
      src.start(t0, Math.random() * 0.8, 0.1);
    }
  }

  private playWallImpact(intensity: number): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    gain.gain.setValueAtTime(0.42 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playLapChime(isFinish = false): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880.0];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.compressor) return;
      const t0 = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.2, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(t0);
      osc.stop(t0 + 0.34);
    });
  }

  public playCountdownTone(isGo: boolean): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = isGo ? [880, 1174.66] : [440];
    const duration = isGo ? 0.36 : 0.18;

    for (const freq of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isGo ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(isGo ? 0.24 : 0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }
  }

  public playCarCollision(intensity: number): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCarHitAt < 0.18) return;
    this.lastCarHitAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.13);

    gain.gain.setValueAtTime(0.34 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playOvertakeChime(): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.12);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playBoostPadChime(): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.18);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playSlowPadSound(): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.28);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public dispose(): void {
    this.disposed = true;
    try {
      this.sampleLowSrc?.stop();
      this.sampleMidSrc?.stop();
      this.sampleHighSrc?.stop();
      this.aiSampleSrc?.stop();
    } catch {
      // ignore if already stopped
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
    this.sampleLayersReady = false;
  }
}
