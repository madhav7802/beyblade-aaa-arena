import { resolveAssetUrl } from "@/config/assets";

export type AnnouncerClipKey = "launch" | "clash" | "special" | "burst";

const ANNOUNCER_CLIP_URLS: Record<AnnouncerClipKey, string> = {
  launch: "/assets/audio/announcer-launch.wav",
  clash: "/assets/audio/announcer-clash.wav",
  special: "/assets/audio/announcer-special.wav",
  burst: "/assets/audio/announcer-burst.wav",
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxEnabled = true;
  private bgmEnabled = true;
  private paused = false;
  private volume = 0.55;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private burstNoiseBuffer: AudioBuffer | null = null;
  private lastClashAt = 0;
  private lastRailGrindAt = 0;
  private announcerBuffers = new Map<AnnouncerClipKey, AudioBuffer>();
  private announcerPreloadPromise: Promise<void> | null = null;
  private activeAnnouncerSource: AudioBufferSourceNode | null = null;
  private lastAnnouncerAt: Partial<Record<AnnouncerClipKey, number>> = {};

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Pre-generate burst white-noise buffer once so impact audio has zero GC/CPU stall
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.45);
      const buf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.14));
      }
      this.burstNoiseBuffer = buf;
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public configure(sfxEnabled: boolean, bgmEnabled: boolean, volume: number): void {
    this.sfxEnabled = sfxEnabled;
    this.bgmEnabled = bgmEnabled;
    this.volume = volume;
    if (this.masterGain) {
      this.masterGain.gain.value = volume;
    }
    if (!bgmEnabled) {
      this.stopBgm();
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    try {
      if (paused && this.ctx.state === "running") {
        void this.ctx.suspend();
      } else if (!paused && this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
    } catch {
      // Ignore WebAudio state transitions in headless environments
    }
  }

  public preloadAnnouncerClips(): void {
    const ctx = this.ensureContext();
    if (!ctx || typeof fetch === "undefined" || this.announcerPreloadPromise) return;
    this.announcerPreloadPromise = Promise.all(
      (Object.keys(ANNOUNCER_CLIP_URLS) as AnnouncerClipKey[]).map(async (key) => {
        if (this.announcerBuffers.has(key)) return;
        try {
          const res = await fetch(resolveAssetUrl(ANNOUNCER_CLIP_URLS[key]));
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(arr);
          this.announcerBuffers.set(key, decoded);
        } catch {
          // Graceful fallback: battle SFX remain active if audio decode fails
        }
      })
    ).then(() => undefined);
  }

  public playAnnouncer(key: AnnouncerClipKey): void {
    if (!this.sfxEnabled) return;
    const nowMs = performance.now();
    const minIntervalMs = key === "clash" ? 3400 : key === "special" ? 1800 : 400;
    const prevAt = this.lastAnnouncerAt[key] ?? 0;
    if (nowMs - prevAt < minIntervalMs) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (!this.announcerPreloadPromise) {
      this.preloadAnnouncerClips();
    }
    const buf = this.announcerBuffers.get(key);
    if (!buf) return;

    this.lastAnnouncerAt[key] = nowMs;
    if (this.activeAnnouncerSource) {
      try {
        this.activeAnnouncerSource.stop();
      } catch {
        // Ignore already-stopped buffer sources
      }
      this.activeAnnouncerSource = null;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = 0.85;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.onended = () => {
      if (this.activeAnnouncerSource === src) this.activeAnnouncerSource = null;
    };
    this.activeAnnouncerSource = src;
    src.start(ctx.currentTime);
  }

  public playLaunch(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.playAnnouncer("launch");
    const now = ctx.currentTime;

    // Ripcord zip + turbine spin up
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.24);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.42);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);

    // Metallic ratchet ticks
    for (let i = 0; i < 6; i++) {
      const tick = ctx.createOscillator();
      const tickGain = ctx.createGain();
      tick.type = "triangle";
      tick.frequency.setValueAtTime(750 + i * 95, now + i * 0.035);
      tickGain.gain.setValueAtTime(0.14, now + i * 0.035);
      tickGain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.035 + 0.025);
      tick.connect(tickGain);
      tickGain.connect(this.masterGain);
      tick.start(now + i * 0.035);
      tick.stop(now + i * 0.035 + 0.03);
    }
  }

  public playRailGrind(): void {
    if (!this.sfxEnabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastRailGrindAt < 180) return;
    this.lastRailGrindAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const base = 440 + Math.random() * 140;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.15);
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playClash(intensity = 0.7): void {
    if (!this.sfxEnabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastClashAt < 75) return;
    this.lastClashAt = nowMs;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const clamped = Math.min(1.4, Math.max(0.2, intensity));

    // Metallic ring partials
    const freqs = [580, 1140, 1890, 2640];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(f * (0.94 + Math.random() * 0.14), now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + 0.18 + idx * 0.03);
      gain.gain.setValueAtTime((0.18 / (idx + 1)) * clamped, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.24);
    });

    // Punch sub-thud
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(145, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    subGain.gain.setValueAtTime(0.35 * clamped, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.17);
  }

  public playDash(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playJump(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playAwakening(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.playAnnouncer("special");
    const now = ctx.currentTime;

    const chord = [261.63, 329.63, 392.0, 523.25, 783.99];
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f * 0.5, now + i * 0.03);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.25 + i * 0.03);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.09 + i * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now);
      osc.stop(now + 0.68);
    });
  }

  public playBurst(): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.playAnnouncer("burst");
    const now = ctx.currentTime;

    // Cached white noise burst + deep bass drop
    if (this.burstNoiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.burstNoiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.4);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      noise.start(now);
    }

    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(170, now);
    boom.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    boomGain.gain.setValueAtTime(0.5, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    boom.connect(boomGain);
    boomGain.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.46);
  }

  public playVictory(won: boolean): void {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const notes = won ? [440, 554.37, 659.25, 880] : [392, 349.23, 311.13, 261.63];

    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = now + idx * 0.1;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public startBgm(): void {
    this.paused = false;
    if (!this.bgmEnabled || this.bgmTimer !== null) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const bassPattern = [65.41, 65.41, 77.78, 65.41, 98.0, 65.41, 87.31, 77.78]; // C2, Eb2, G2, F2
    const leadPattern = [261.63, 311.13, 392.0, 523.25, 392.0, 466.16, 392.0, 311.13];

    this.bgmTimer = window.setInterval(() => {
      if (this.paused || !this.bgmEnabled || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const step = this.bgmStep % 8;

      // Driving synth bass pulse
      const bass = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      bass.type = "sawtooth";
      bass.frequency.setValueAtTime(bassPattern[step], now);
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(step % 2 === 0 ? 480 : 300, now);
      bassGain.gain.setValueAtTime(0.055, now);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      bass.connect(filter);
      filter.connect(bassGain);
      bassGain.connect(this.masterGain);
      bass.start(now);
      bass.stop(now + 0.17);

      // Cyber arp note on off-beats
      if (step % 2 === 1 || step === 0) {
        const arp = this.ctx.createOscillator();
        const arpGain = this.ctx.createGain();
        arp.type = "square";
        arp.frequency.setValueAtTime(leadPattern[step], now);
        arpGain.gain.setValueAtTime(0.02, now);
        arpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        arp.connect(arpGain);
        arpGain.connect(this.masterGain);
        arp.start(now);
        arp.stop(now + 0.13);
      }

      this.bgmStep += 1;
    }, 175);
  }

  public stopBgm(): void {
    this.paused = false;
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
