import {
  AdMusicTrackId,
  createNoiseBuffer,
  createSpaceReverbImpulse,
  getBuiltInTrackSpec,
  getTrackStepDurationSec,
  scheduleTrackStep,
  scheduleTransitionChime,
} from './musicCatalog';

export interface CustomAdAudio {
  name: string;
  durationSec: number;
  buffer: AudioBuffer;
}

export interface OfflineAudioMixOptions {
  durationSec: number;
  sceneStartTimes: number[];
  trackId: AdMusicTrackId;
  volume: number; // 0..1
  chimeEnabled: boolean;
  customBuffer?: AudioBuffer | null;
  sampleRate?: number;
}

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB safety cap

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Decodes a user-selected local audio file (MP3, WAV, OGG, M4A, etc.) entirely
 * in the browser without uploading it to any external server.
 */
export async function decodeCustomAudioFile(file: File): Promise<CustomAdAudio> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('파일 크기는 25MB 이하로 선택해 주세요.');
  }
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    throw new Error('현재 브라우저가 오디오 파일 디코딩을 지원하지 않습니다.');
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return {
      name: file.name,
      durationSec: decoded.duration,
      buffer: decoded,
    };
  } catch {
    throw new Error('지원하지 않거나 손상된 오디오 파일입니다. MP3·WAV·OGG·M4A 파일을 사용해 주세요.');
  } finally {
    ctx.close().catch(() => {});
  }
}

/**
 * Pure Web Audio API royalty-free music & custom soundtrack player for Ad Mode.
 * Supports 4 built-in original procedural tracks, local uploaded AudioBuffers,
 * smooth volume/mute/pause transitions, and scene chime overlay.
 */
export class CosmicAmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private droneNodes: {
    gain: GainNode;
    filter: BiquadFilterNode;
    oscs: OscillatorNode[];
  } | null = null;

  private customSource: AudioBufferSourceNode | null = null;
  private customBuffer: AudioBuffer | null = null;

  private schedulerTimerId: number | null = null;
  private nextNoteTime = 0;
  private stepIndex = 0;

  private trackId: AdMusicTrackId = 'stellar_piano';
  private volume = 0.78;
  private chimeEnabled = true;
  private isStarted = false;
  private muted = false;
  private paused = false;

  public start(): void {
    if (this.isStarted) {
      this.ctx?.resume().catch(() => {});
      this.updateMasterGain();
      this.restartActiveTrackEngine();
      return;
    }

    try {
      const AudioCtx = getAudioContextClass();
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(3.2, ctx.currentTime);
      compressor.attack.setValueAtTime(0.012, ctx.currentTime);
      compressor.release.setValueAtTime(0.22, ctx.currentTime);
      this.compressor = compressor;

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      compressor.connect(master);
      master.connect(ctx.destination);
      this.masterGain = master;

      // Capture destination for fallback real-time MediaRecorder muxing
      try {
        const dest = ctx.createMediaStreamDestination();
        master.connect(dest);
        this.streamDest = dest;
      } catch {
        this.streamDest = null;
      }

      const dry = ctx.createGain();
      dry.gain.setValueAtTime(0.88, ctx.currentTime);
      dry.connect(compressor);
      this.dryGain = dry;

      const reverb = ctx.createConvolver();
      reverb.buffer = createSpaceReverbImpulse(ctx, 2.5, 2.7);
      this.reverbNode = reverb;

      const wet = ctx.createGain();
      wet.gain.setValueAtTime(0.32, ctx.currentTime);
      reverb.connect(wet);
      wet.connect(compressor);
      this.wetGain = wet;

      this.noiseBuffer = createNoiseBuffer(ctx, 0.45);

      ctx.resume().catch(() => {});
      this.isStarted = true;
      this.updateMasterGain();
      this.restartActiveTrackEngine();
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  public setTrack(trackId: AdMusicTrackId, customBuffer?: AudioBuffer | null): void {
    this.trackId = trackId;
    if (customBuffer !== undefined) {
      this.customBuffer = customBuffer;
    }
    if (!this.isStarted) return;
    this.restartActiveTrackEngine();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.updateMasterGain();
  }

  public setSceneChimeEnabled(enabled: boolean): void {
    this.chimeEnabled = enabled;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateMasterGain();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.updateMasterGain();
    if (!this.isStarted || !this.ctx) return;
    if (paused) {
      this.stopScheduler();
      if (this.customSource) {
        this.stopCustomSource();
      }
    } else {
      this.ctx.resume().catch(() => {});
      this.restartActiveTrackEngine();
    }
  }

  private updateMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted || this.paused ? 0.0001 : Math.max(0.0001, this.volume * 0.72);
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(target, now + 0.25);
  }

  private stopScheduler(): void {
    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
  }

  private stopDroneVoices(): void {
    if (!this.droneNodes) return;
    const nodes = this.droneNodes;
    this.droneNodes = null;
    const now = this.ctx?.currentTime ?? 0;
    try {
      nodes.gain.gain.cancelScheduledValues(now);
      nodes.gain.gain.setValueAtTime(Math.max(0.0001, nodes.gain.gain.value), now);
      nodes.gain.gain.linearRampToValueAtTime(0.0001, now + 0.2);
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      for (const osc of nodes.oscs) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // ignore
        }
      }
    }, 240);
  }

  private stopCustomSource(): void {
    if (!this.customSource) return;
    const src = this.customSource;
    this.customSource = null;
    try {
      src.stop();
      src.disconnect();
    } catch {
      // ignore
    }
  }

  private startDroneVoices(): void {
    if (!this.ctx || !this.dryGain || !this.reverbNode) return;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(0.65, ctx.currentTime + 0.6);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(360, ctx.currentTime);
    filter.Q.setValueAtTime(0.85, ctx.currentTime);
    filter.connect(bus);
    bus.connect(this.dryGain);
    bus.connect(this.reverbNode);

    const oscs: OscillatorNode[] = [];
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.075, ctx.currentTime);
    lfoGain.gain.setValueAtTime(140, ctx.currentTime);
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();
    oscs.push(lfo);

    const add = (freq: number, type: OscillatorType, vol: number, detune = 0) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (detune) osc.detune.setValueAtTime(detune, ctx.currentTime);
      g.gain.setValueAtTime(vol, ctx.currentTime);
      osc.connect(g).connect(filter);
      osc.start();
      oscs.push(osc);
    };

    add(55.0, 'sine', 0.28);
    add(82.41, 'triangle', 0.1);
    add(110.0, 'sawtooth', 0.045, -7);
    add(164.81, 'triangle', 0.06, 6);
    add(220.0, 'sine', 0.08, -4);
    add(246.94, 'sine', 0.055, 9);
    add(329.63, 'sine', 0.035, -5);

    this.droneNodes = { gain: bus, filter, oscs };
  }

  private restartActiveTrackEngine(): void {
    this.stopScheduler();
    this.stopDroneVoices();
    this.stopCustomSource();

    if (!this.ctx || !this.dryGain || !this.wetGain || !this.reverbNode || !this.noiseBuffer) {
      return;
    }
    if (this.paused) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;

    if (this.trackId === 'custom' && this.customBuffer && this.compressor) {
      this.wetGain.gain.setValueAtTime(0.0001, now);
      const src = ctx.createBufferSource();
      src.buffer = this.customBuffer;
      src.loop = true;
      src.connect(this.dryGain);
      src.start(now + 0.02);
      this.customSource = src;
      return;
    }

    const effectiveId: Exclude<AdMusicTrackId, 'custom'> =
      this.trackId === 'custom' ? 'stellar_piano' : this.trackId;
    const spec = getBuiltInTrackSpec(effectiveId);
    this.wetGain.gain.setValueAtTime(spec.reverbWet, now);

    if (effectiveId === 'deep_drone') {
      this.startDroneVoices();
      return;
    }

    // Look-ahead note scheduler keeps tempo tight even if 3D frames spike
    const stepSec = getTrackStepDurationSec(effectiveId);
    this.stepIndex = 0;
    this.nextNoteTime = now + 0.06;

    const dryBus = this.dryGain;
    const wetBus = this.reverbNode;
    const noiseBuffer = this.noiseBuffer;

    const pump = () => {
      if (!this.ctx || this.paused) return;
      const horizon = this.ctx.currentTime + 0.18;
      while (this.nextNoteTime < horizon) {
        scheduleTrackStep(
          effectiveId,
          { ctx: this.ctx, dryBus, wetBus, noiseBuffer },
          this.stepIndex,
          this.nextNoteTime,
          stepSec
        );
        this.stepIndex += 1;
        this.nextNoteTime += stepSec;
      }
    };

    pump();
    this.schedulerTimerId = window.setInterval(pump, 45);
  }

  public triggerSceneTransition(sceneIndex: number): void {
    if (!this.ctx || !this.compressor || !this.chimeEnabled || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    try {
      scheduleTransitionChime(this.ctx, this.compressor, now, sceneIndex, 0.075);

      if (this.droneNodes) {
        const peak = sceneIndex >= 5 ? 780 : 620;
        this.droneNodes.filter.frequency.cancelScheduledValues(now);
        this.droneNodes.filter.frequency.setValueAtTime(this.droneNodes.filter.frequency.value, now);
        this.droneNodes.filter.frequency.exponentialRampToValueAtTime(peak, now + 0.8);
        this.droneNodes.filter.frequency.exponentialRampToValueAtTime(360, now + 3.0);
      }
    } catch {
      // Ignore transient scheduling errors
    }
  }

  public getAudioStream(): MediaStream | null {
    return this.streamDest?.stream ?? null;
  }

  public stop(): void {
    this.stopScheduler();
    this.stopDroneVoices();
    this.stopCustomSource();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    } catch {
      // ignore
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 360);
    }
    this.masterGain = null;
    this.compressor = null;
    this.dryGain = null;
    this.wetGain = null;
    this.reverbNode = null;
    this.noiseBuffer = null;
    this.streamDest = null;
    this.isStarted = false;
  }
}

/**
 * Renders the exact selected background music track (built-in preset or user-uploaded AudioBuffer)
 * offline with OfflineAudioContext for sample-accurate WebM muxing.
 */
export async function renderOfflineAmbientAudio(
  opts: OfflineAudioMixOptions
): Promise<AudioBuffer | null> {
  const sampleRate = opts.sampleRate ?? 48000;
  try {
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx) return null;

    const totalSamples = Math.max(1, Math.ceil(opts.durationSec * sampleRate));
    const ctx = new OfflineCtx(2, totalSamples, sampleRate);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, 0);
    compressor.knee.setValueAtTime(18, 0);
    compressor.ratio.setValueAtTime(3.2, 0);
    compressor.attack.setValueAtTime(0.012, 0);
    compressor.release.setValueAtTime(0.22, 0);

    const master = ctx.createGain();
    const targetVol = Math.max(0.0001, opts.volume * 0.72);
    master.gain.setValueAtTime(0.0001, 0);
    master.gain.exponentialRampToValueAtTime(targetVol, Math.min(0.45, opts.durationSec * 0.25));
    const fadeOutStart = Math.max(0.5, opts.durationSec - 1.4);
    master.gain.setValueAtTime(targetVol, fadeOutStart);
    master.gain.exponentialRampToValueAtTime(0.0001, opts.durationSec);

    compressor.connect(master);
    master.connect(ctx.destination);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.88, 0);
    dryGain.connect(compressor);

    if (opts.trackId === 'custom' && opts.customBuffer) {
      // Loop or trim uploaded soundtrack to match exact video duration with smooth fade out
      const src = ctx.createBufferSource();
      src.buffer = opts.customBuffer;
      src.loop = true;
      src.connect(dryGain);
      src.start(0);
      src.stop(opts.durationSec);
    } else {
      const effectiveId: Exclude<AdMusicTrackId, 'custom'> =
        opts.trackId === 'custom' ? 'stellar_piano' : opts.trackId;
      const spec = getBuiltInTrackSpec(effectiveId);

      const reverb = ctx.createConvolver();
      reverb.buffer = createSpaceReverbImpulse(ctx, 2.5, 2.7);
      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(spec.reverbWet, 0);
      reverb.connect(wetGain).connect(compressor);

      if (effectiveId === 'deep_drone') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(360, 0);
        filter.Q.setValueAtTime(0.85, 0);
        filter.connect(dryGain);
        filter.connect(reverb);

        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(0.075, 0);
        lfoGain.gain.setValueAtTime(140, 0);
        lfo.connect(lfoGain).connect(filter.frequency);
        lfo.start(0);
        lfo.stop(opts.durationSec);

        const addVoice = (freq: number, type: OscillatorType, vol: number, detune = 0) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, 0);
          if (detune) osc.detune.setValueAtTime(detune, 0);
          g.gain.setValueAtTime(vol, 0);
          osc.connect(g).connect(filter);
          osc.start(0);
          osc.stop(opts.durationSec);
        };

        addVoice(55.0, 'sine', 0.28);
        addVoice(82.41, 'triangle', 0.1);
        addVoice(110.0, 'sawtooth', 0.045, -7);
        addVoice(164.81, 'triangle', 0.06, 6);
        addVoice(220.0, 'sine', 0.08, -4);
        addVoice(246.94, 'sine', 0.055, 9);
        addVoice(329.63, 'sine', 0.035, -5);
      } else {
        const noiseBuffer = createNoiseBuffer(ctx, 0.45);
        const stepSec = getTrackStepDurationSec(effectiveId);
        let stepIdx = 0;
        for (let t = 0.04; t < opts.durationSec - 0.08; t += stepSec) {
          scheduleTrackStep(
            effectiveId,
            { ctx, dryBus: dryGain, wetBus: reverb, noiseBuffer },
            stepIdx,
            t,
            stepSec
          );
          stepIdx += 1;
        }
      }
    }

    if (opts.chimeEnabled) {
      for (let i = 0; i < opts.sceneStartTimes.length; i += 1) {
        const t = Math.max(0, Math.min(opts.durationSec - 0.15, opts.sceneStartTimes[i]));
        scheduleTransitionChime(ctx, compressor, t, i, 0.072);
      }
    }

    return await ctx.startRendering();
  } catch {
    return null;
  }
}
