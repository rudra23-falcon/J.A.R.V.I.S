/**
 * Section 9 — Procedural Web Audio API Sound Design
 * - Zero audio files, zero external licenses.
 * - Soft, restrained, premium tones:
 *   • Listening start: short rising tone
 *   • Listening stop: soft click
 *   • Thinking: gentle shimmer loop
 *   • Core morph (to corner / back): soft filtered-noise whoosh
 *   • Task complete: subtle chime
 *   • Failure: distinct low double tone matching the red ring flash
 *   • Idle hum: OFF by default, optional very quiet ambient drone, persisted
 * - Master mute & volume persisted in localStorage.
 * - Never plays sounds over the user's voice.
 */

const STORAGE_KEY = 'jarvis-sound-prefs-v1';

export interface SoundPreferences {
  muted: boolean;
  volume: number; // 0..1
  idleHumEnabled: boolean;
}

function loadPrefs(): SoundPreferences {
  const fallback: SoundPreferences = {
    muted: false,
    volume: 0.45,
    idleHumEnabled: false,
  };
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SoundPreferences>;
    return {
      muted: Boolean(parsed.muted),
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : fallback.volume,
      idleHumEnabled: Boolean(parsed.idleHumEnabled),
    };
  } catch {
    return fallback;
  }
}

function persistPrefs(prefs: SoundPreferences) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

class JarvisSoundEngine {
  private prefs: SoundPreferences = loadPrefs();
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private userSpeaking = false;

  // Thinking shimmer loop nodes
  private shimmerOscA: OscillatorNode | null = null;
  private shimmerOscB: OscillatorNode | null = null;
  private shimmerGain: GainNode | null = null;

  // Optional idle ambient hum nodes
  private humOscA: OscillatorNode | null = null;
  private humOscB: OscillatorNode | null = null;
  private humGain: GainNode | null = null;

  private listeners = new Set<(prefs: SoundPreferences) => void>();

  public getPreferences(): SoundPreferences {
    return { ...this.prefs };
  }

  public subscribe(listener: (prefs: SoundPreferences) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    persistPrefs(this.prefs);
    const snapshot = this.getPreferences();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  public setUserSpeaking(speaking: boolean) {
    this.userSpeaking = speaking;
    if (this.shimmerGain && this.ctx) {
      const target = speaking || this.prefs.muted ? 0.0001 : 0.022;
      this.shimmerGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
    if (this.humGain && this.ctx) {
      const target =
        speaking || this.prefs.muted || !this.prefs.idleHumEnabled ? 0.0001 : 0.018;
      this.humGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.14);
    }
  }

  public setMuted(muted: boolean) {
    this.prefs.muted = muted;
    this.applyMasterGain();
    if (muted) {
      this.stopThinkingShimmer();
    }
    this.syncIdleHum();
    this.emit();
  }

  public setVolume(volume: number) {
    this.prefs.volume = Math.max(0, Math.min(1, volume));
    this.applyMasterGain();
    this.emit();
  }

  public setIdleHumEnabled(enabled: boolean) {
    this.prefs.idleHumEnabled = enabled;
    this.syncIdleHum();
    this.emit();
  }

  public unlock() {
    this.ensureContext();
    this.syncIdleHum();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.prefs.muted ? 0 : this.prefs.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(
      this.prefs.muted ? 0 : this.prefs.volume,
      this.ctx.currentTime,
      0.04
    );
  }

  private canPlayOneShot(): boolean {
    if (this.prefs.muted || this.prefs.volume <= 0.005) return false;
    if (this.userSpeaking) return false; // Never play sound over the user's voice
    return true;
  }

  /** Short rising tone when listening starts */
  public playListeningStart() {
    if (!this.canPlayOneShot()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  /** Soft click when listening stops */
  public playListeningStop() {
    if (!this.canPlayOneShot()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.055);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Gentle shimmer while thinking */
  public startThinkingShimmer() {
    if (this.shimmerGain || this.prefs.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const gain = ctx.createGain();
    oscA.type = 'sine';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(432, now);
    oscB.frequency.setValueAtTime(437.5, now); // subtle 5.5 Hz shimmer beat
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(
      this.userSpeaking ? 0.0001 : 0.022,
      now + 0.25
    );
    oscA.connect(gain);
    oscB.connect(gain);
    gain.connect(this.masterGain);
    oscA.start(now);
    oscB.start(now);

    this.shimmerOscA = oscA;
    this.shimmerOscB = oscB;
    this.shimmerGain = gain;
  }

  public stopThinkingShimmer() {
    if (!this.shimmerGain) return;
    const ctx = this.ctx;
    const gain = this.shimmerGain;
    const oscA = this.shimmerOscA;
    const oscB = this.shimmerOscB;
    this.shimmerGain = null;
    this.shimmerOscA = null;
    this.shimmerOscB = null;
    if (ctx) {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      window.setTimeout(() => {
        try {
          oscA?.stop();
          oscB?.stop();
          oscA?.disconnect();
          oscB?.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      }, 220);
    }
  }

  /** Soft filtered-noise whoosh when the core morphs to the corner and back */
  public playMorphWhoosh() {
    if (!this.canPlayOneShot()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const duration = 0.42;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / length) * Math.PI);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.6, now);
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + duration * 0.48);
    filter.frequency.exponentialRampToValueAtTime(280, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + duration + 0.04);
  }

  /** Subtle warm chime when a task completes */
  public playTaskComplete() {
    if (!this.canPlayOneShot()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [523.25, 659.25].forEach((freq, i) => {
      const start = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  /** Distinct low double tone matching the red ring flash when something fails */
  public playFailureDoubleTone() {
    if (!this.canPlayOneShot()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [0, 0.2].forEach((offset) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(196, start);
      osc.frequency.exponentialRampToValueAtTime(152, start + 0.14);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }

  private syncIdleHum() {
    const shouldRun = this.prefs.idleHumEnabled && !this.prefs.muted;
    if (!shouldRun) {
      if (this.humGain) {
        const ctx = this.ctx;
        const gain = this.humGain;
        const oscA = this.humOscA;
        const oscB = this.humOscB;
        this.humGain = null;
        this.humOscA = null;
        this.humOscB = null;
        if (ctx) {
          gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
          window.setTimeout(() => {
            try {
              oscA?.stop();
              oscB?.stop();
              oscA?.disconnect();
              oscB?.disconnect();
              gain.disconnect();
            } catch {
              // Ignore
            }
          }, 260);
        }
      }
      return;
    }

    if (this.humGain) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sine';
    oscB.type = 'sine';
    oscA.frequency.setValueAtTime(64, now);
    oscB.frequency.setValueAtTime(96.2, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.setTargetAtTime(this.userSpeaking ? 0.0001 : 0.018, now, 0.4);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    oscA.start(now);
    oscB.start(now);

    this.humOscA = oscA;
    this.humOscB = oscB;
    this.humGain = gain;
  }
}

export const soundEngine = new JarvisSoundEngine();
