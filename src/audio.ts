import { isMuted, setMuted } from './storage';

declare global {
  interface Window {
    AndroidBridge?: {
      haptic?: (kind: string) => void;
    };
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = isMuted();

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  getMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    setMuted(this.muted);
    return this.muted;
  }

  haptic(kind: 'light' | 'medium' | 'heavy' | 'success'): void {
    try {
      if (window.AndroidBridge?.haptic) {
        window.AndroidBridge.haptic(kind);
        return;
      }
      if ('vibrate' in navigator) {
        const pattern =
          kind === 'light' ? 12 : kind === 'medium' ? 24 : kind === 'heavy' ? 45 : [18, 45, 28];
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore haptics errors on desktop browsers
    }
  }

  playThrow(power: number): void {
    this.haptic(power > 0.7 ? 'medium' : 'light');
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Soft filtered noise whoosh
    const bufferSize = Math.floor(ctx.sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320 + power * 420, now);
    filter.frequency.exponentialRampToValueAtTime(1100 + power * 600, now + 0.14);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14 + power * 0.12, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }

  playChains(comboIdx: number): void {
    this.haptic('success');
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Metallic chain jingle bursts
    const freqs = [2450, 3120, 3890, 4620, 5210];
    for (let i = 0; i < 6; i++) {
      const t = now + i * 0.032 + Math.random() * 0.015;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i % freqs.length] + Math.random() * 240, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    }

    // Cozy warm marimba/kalimba chord after chains
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const root = pentatonic[comboIdx % pentatonic.length];
    const chord = [root, root * 1.25, root * 1.5];
    chord.forEach((f, idx) => {
      const t = now + 0.12 + idx * 0.055;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  playTreeKnock(): void {
    this.haptic('medium');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.09);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playLeafRustle(): void {
    this.haptic('light');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bufferSize = Math.floor(ctx.sampleRate * 0.14);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  playSplash(): void {
    this.haptic('heavy');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bufferSize = Math.floor(ctx.sampleRate * 0.32);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.3);
    filter.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.31);

    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(now);
  }

  playGroundSkip(): void {
    this.haptic('light');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.06);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playClick(): void {
    this.haptic('light');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }
}

export const sound = new SoundEngine();
