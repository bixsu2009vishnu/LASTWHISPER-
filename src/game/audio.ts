import type { MapId, PlayerSettings } from '../../shared/types.ts';

class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private ambientStop: (() => void) | null = null;
  private lastStepAt = 0;
  private lastHeartbeatAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.effectsGain = this.ctx.createGain();
      this.voiceGain = this.ctx.createGain();

      this.musicGain.connect(this.masterGain);
      this.effectsGain.connect(this.masterGain);
      this.voiceGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  applyVolumes(settings: Pick<PlayerSettings, 'masterVolume' | 'musicVolume' | 'effectsVolume' | 'voiceVolume'>): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.musicGain || !this.effectsGain || !this.voiceGain) return;
    const t = ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(settings.masterVolume, t, 0.05);
    this.musicGain.gain.setTargetAtTime(settings.musicVolume, t, 0.05);
    this.effectsGain.gain.setTargetAtTime(settings.effectsVolume, t, 0.05);
    this.voiceGain.gain.setTargetAtTime(settings.voiceVolume, t, 0.05);
  }

  getVoiceDestinationGain(): { ctx: AudioContext; gain: GainNode } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) return null;
    return { ctx, gain: this.voiceGain };
  }

  playMenuClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(160, ctx.currentTime + 0.05);
    g.gain.setValueAtTime(0.08, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.065);
  }

  playFlashlightClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.035);
    g.gain.setValueAtTime(0.11, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.04);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
  }

  playFootstep(sprinting: boolean, mapId: MapId): void {
    const now = performance.now();
    const interval = sprinting ? 290 : 470;
    if (now - this.lastStepAt < interval) return;
    this.lastStepAt = now;

    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const dur = 0.08;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      mapId === 'factory' ? 740 : mapId === 'hospital' || mapId === 'school' ? 520 : 280;
    filter.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.value = sprinting ? 0.16 : 0.09;

    src.connect(filter);
    filter.connect(g);
    g.connect(this.effectsGain);
    src.start();
  }

  playHeartbeatIfClose(hunterDistance: number): void {
    if (hunterDistance > 18) return;
    const now = performance.now();
    const interval = Math.max(360, hunterDistance * 55);
    if (now - this.lastHeartbeatAt < interval) return;
    this.lastHeartbeatAt = now;

    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(62, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(34, ctx.currentTime + 0.14);
    const vol = Math.min(0.28, (1 - hunterDistance / 18) * 0.32);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
  }

  playFlashbangOrStun(kind: 'flashbang' | 'stun' | 'anti_hunter'): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = kind === 'flashbang' ? 'sawtooth' : 'sine';
    const startFreq = kind === 'flashbang' ? 1400 : kind === 'anti_hunter' ? 420 : 680;
    osc.frequency.setValueAtTime(startFreq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(85, ctx.currentTime + 0.38);
    g.gain.setValueAtTime(0.22, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.42);
  }

  playDoorUnlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(125, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(88, ctx.currentTime + 0.35);
    g.gain.setValueAtTime(0.14, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
    osc.connect(g);
    g.connect(this.effectsGain);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }

  startMapAmbience(mapId: MapId): void {
    this.stopAmbience();
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return;

    // Sub-bass horror drone
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const droneGain = ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    const baseFreq =
      mapId === 'forest_night'
        ? 46
        : mapId === 'hospital'
          ? 55
          : mapId === 'factory'
            ? 41
            : mapId === 'mansion'
              ? 49
              : 52;
    osc1.frequency.value = baseFreq;
    osc2.frequency.value = baseFreq * 1.498; // eerie fifth
    droneGain.gain.value = 0.08;

    osc1.connect(droneGain);
    osc2.connect(droneGain);
    droneGain.connect(this.musicGain);
    osc1.start();
    osc2.start();

    // Wind / rain / ventilation filtered noise
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = mapId === 'forest_night' ? 'bandpass' : 'lowpass';
    filter.frequency.value = mapId === 'forest_night' ? 680 : 280;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = mapId === 'forest_night' ? 0.065 : 0.035;

    noiseSrc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.musicGain);
    noiseSrc.start();

    this.ambientStop = () => {
      try {
        osc1.stop();
        osc2.stop();
        noiseSrc.stop();
        droneGain.disconnect();
        noiseGain.disconnect();
      } catch {
        // Ignore stopped nodes
      }
    };
  }

  stopAmbience(): void {
    if (this.ambientStop) {
      this.ambientStop();
      this.ambientStop = null;
    }
  }
}

export const audioEngine = new HorrorAudioEngine();
