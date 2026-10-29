// Web Audio API Synthesizer with Organic Acoustic Sound Design
// 100% client-side, zero external audio dependencies, warm acoustic timbre

class McuAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private warmFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  public enabled: boolean = true;

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();

          // Warm Master Bus: Lowpass Filter -> Dynamics Compressor -> Master Gain -> Output
          if (this.ctx.createBiquadFilter) {
            this.warmFilter = this.ctx.createBiquadFilter();
            this.warmFilter.type = "lowpass";
            this.warmFilter.frequency.setValueAtTime(3600, this.ctx.currentTime);
            this.warmFilter.Q.setValueAtTime(0.7, this.ctx.currentTime);

            this.compressor = this.ctx.createDynamicsCompressor();
            this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
            this.compressor.knee.setValueAtTime(10, this.ctx.currentTime);
            this.compressor.ratio.setValueAtTime(2.5, this.ctx.currentTime);
            this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
            this.compressor.release.setValueAtTime(0.08, this.ctx.currentTime);

            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);

            this.warmFilter.connect(this.compressor);
            this.compressor.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);
          }
        } catch {
          // fallback if Web Audio is mocked in test environment
        }
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  private getOutputNode(): AudioNode {
    return this.warmFilter || this.ctx!.destination;
  }

  // Warm Acoustic Activation Chime (Harmonic glass marimba chime)
  public playJarvisWake() {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 1046.5]; // C5, E5, C6 (warm major harmony)
    const gains = [0.14, 0.11, 0.04];
    const delays = [0, 0.04, 0.09];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const startAt = now + delays[idx];

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startAt);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.008, startAt + 0.35);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2400, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(gains[idx], startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.52);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutputNode());

      osc.start(startAt);
      osc.stop(startAt + 0.55);
    });
  }

  // Tactile Micro-Tap / Warm Haptic Click (Soft acoustic keycap drop)
  public playHudChirp(freq: number = 480) {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    // Map high frequency legacy calls (e.g. 1900-2400) to pleasant tactile mid frequencies
    const baseFreq = freq > 1000 ? 440 + ((freq - 1000) / 1400) * 110 : Math.max(260, freq);

    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.75, now + 0.038);

    subOsc.type = "triangle";
    subOsc.frequency.setValueAtTime(baseFreq * 0.5, now);
    subOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.35, now + 0.035);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1250, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    osc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode());

    osc.start(now);
    osc.stop(now + 0.045);
    subOsc.start(now);
    subOsc.stop(now + 0.045);
  }

  // Deep Cinematic Sub-Bass Bloom (Warm organic resonant surge)
  public playPowerPulse(isOverdrive: boolean = false) {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonicOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    const startFreq = isOverdrive ? 65 : 48;
    const endFreq = isOverdrive ? 120 : 88;

    osc.type = "sine";
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.28);

    harmonicOsc.type = "triangle";
    harmonicOsc.frequency.setValueAtTime(startFreq * 2, now);
    harmonicOsc.frequency.exponentialRampToValueAtTime(endFreq * 2, now + 0.28);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(isOverdrive ? 420 : 280, now);
    filter.frequency.exponentialRampToValueAtTime(isOverdrive ? 680 : 440, now + 0.25);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isOverdrive ? 0.2 : 0.14, now + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(filter);
    harmonicOsc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode());

    osc.start(now);
    osc.stop(now + 0.55);
    harmonicOsc.start(now);
    harmonicOsc.stop(now + 0.55);
  }

  // Low-Frequency Resonant Core Hum (Warm acoustic drone fifth)
  public playArcCoreHum() {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(65.41, now); // C2
    osc.frequency.exponentialRampToValueAtTime(98.0, now + 0.35); // G2 fifth

    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(32.7, now); // C1 sub-bass

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 0.3);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode());

    osc.start(now);
    osc.stop(now + 0.55);
    subOsc.start(now);
    subOsc.stop(now + 0.55);
  }

  // Soft Acoustic Confirmation Chime (Pleasant ascending double-tone)
  public playTargetLock() {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [440, 659.25]; // A4 -> E5
    const delays = [0, 0.06];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const startAt = now + delays[idx];

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startAt);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2200, startAt);

      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.linearRampToValueAtTime(0.1, startAt + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.16);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutputNode());

      osc.start(startAt);
      osc.stop(startAt + 0.18);
    });
  }

  // Soft Organic Air Whoosh (Gently filtered air displacement)
  public playZoomWhoosh(isZoomIn: boolean = true) {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = "triangle";
    if (isZoomIn) {
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.16);
    } else {
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
    }

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(450, now);
    filter.Q.setValueAtTime(1.5, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutputNode());

    osc.start(now);
    osc.stop(now + 0.22);
  }
}

export const mcuAudio = new McuAudioEngine();
