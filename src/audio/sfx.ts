/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Procedural Web Audio API synthesizer for UI, exploration, alchemy, and tactical combat SFX.
 * Zero external audio assets required.
 */

const MUTE_STORAGE_KEY = 'soulcraft_sfx_muted_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private playTone(opts: {
    freqStart: number;
    freqEnd?: number;
    duration: number;
    delay?: number;
    type?: OscillatorType;
    gain?: number;
  }): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const start = ctx.currentTime + (opts.delay ?? 0);
    const end = start + opts.duration;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = opts.type ?? 'triangle';
    osc.frequency.setValueAtTime(opts.freqStart, start);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), end);
    }

    const peak = opts.gain ?? 0.12;
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(peak, start + Math.min(0.015, opts.duration * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.01);
  }

  private playNoise(duration: number, filterFreq: number, gain = 0.06): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.4;

    const amp = ctx.createGain();
    const now = ctx.currentTime;
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.01);
  }

  public playUiClick(): void {
    this.playTone({ freqStart: 580, freqEnd: 760, duration: 0.065, type: 'sine', gain: 0.07 });
  }

  public playStepGrass(): void {
    this.playNoise(0.075, 1650, 0.035);
  }

  public playBattleStart(): void {
    this.playTone({ freqStart: 220, freqEnd: 440, duration: 0.16, type: 'sawtooth', gain: 0.08 });
    this.playTone({
      freqStart: 330,
      freqEnd: 660,
      duration: 0.22,
      delay: 0.09,
      type: 'triangle',
      gain: 0.1,
    });
    this.playTone({
      freqStart: 440,
      freqEnd: 880,
      duration: 0.28,
      delay: 0.18,
      type: 'sine',
      gain: 0.11,
    });
  }

  public playMoveStep(): void {
    this.playTone({ freqStart: 190, freqEnd: 120, duration: 0.075, type: 'triangle', gain: 0.09 });
  }

  public playSummonOrb(): void {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        freqEnd: n * 1.03,
        duration: 0.16,
        delay: idx * 0.055,
        type: 'sine',
        gain: 0.09,
      });
    });
  }

  public playAttackHit(heavy = false): void {
    this.playNoise(heavy ? 0.14 : 0.09, heavy ? 900 : 1200, heavy ? 0.11 : 0.07);
    this.playTone({
      freqStart: heavy ? 175 : 230,
      freqEnd: 58,
      duration: heavy ? 0.18 : 0.12,
      type: 'sawtooth',
      gain: heavy ? 0.14 : 0.1,
    });
    if (heavy) {
      this.playTone({
        freqStart: 620,
        freqEnd: 920,
        duration: 0.14,
        delay: 0.04,
        type: 'triangle',
        gain: 0.09,
      });
    }
  }

  public playHeal(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        duration: 0.18,
        delay: idx * 0.06,
        type: 'sine',
        gain: 0.085,
      });
    });
  }

  public playIncubate(): void {
    const notes = [349.23, 440, 523.25, 698.46, 880];
    notes.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        freqEnd: n * 1.05,
        duration: 0.19,
        delay: idx * 0.07,
        type: 'triangle',
        gain: 0.095,
      });
    });
  }

  public playBattleVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        duration: idx === 3 ? 0.42 : 0.14,
        delay: idx * 0.11,
        type: 'triangle',
        gain: 0.11,
      });
    });
  }

  public playBattleDefeat(): void {
    const notes = [392, 349.23, 311.13, 246.94];
    notes.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        freqEnd: n * 0.94,
        duration: 0.24,
        delay: idx * 0.13,
        type: 'sawtooth',
        gain: 0.075,
      });
    });
  }

  public playUltimateBurst(): void {
    // Charge whoosh + sub-bass drop + crystalline harmonic chord
    this.playNoise(0.32, 750, 0.12);
    this.playTone({ freqStart: 130, freqEnd: 46, duration: 0.45, type: 'sawtooth', gain: 0.14 });
    this.playTone({ freqStart: 293.66, freqEnd: 587.33, duration: 0.28, delay: 0.06, type: 'triangle', gain: 0.11 });
    const chord = [587.33, 739.99, 880, 1174.66];
    chord.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        freqEnd: n * 1.015,
        duration: 0.42,
        delay: 0.16 + idx * 0.04,
        type: 'sine',
        gain: 0.085,
      });
    });
  }

  public playElementalReaction(): void {
    const notes = [659.25, 880, 1318.51];
    notes.forEach((n, idx) => {
      this.playTone({
        freqStart: n,
        freqEnd: n * 1.04,
        duration: 0.2,
        delay: idx * 0.035,
        type: 'triangle',
        gain: 0.085,
      });
    });
  }
}

export const sfx = new SoundEngine();
