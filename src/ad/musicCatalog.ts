/**
 * 100% royalty-free original procedural music compositions for Aetherion Cosmos.
 * Shared note/chord schedulers run identically in both live Web Audio playback
 * and OfflineAudioContext WebM exports so previews and downloads match 1:1.
 */

export type AdMusicTrackId =
  | 'stellar_piano'
  | 'neon_synthwave'
  | 'quiet_strings'
  | 'deep_drone'
  | 'custom';

export interface AdBuiltInTrackSpec {
  id: Exclude<AdMusicTrackId, 'custom'>;
  shortLabelKo: string;
  titleKo: string;
  subtitleKo: string;
  bpmLabel: string;
  bpm: number;
  reverbWet: number;
}

export const AD_MUSIC_TRACKS: AdBuiltInTrackSpec[] = [
  {
    id: 'stellar_piano',
    shortLabelKo: '우주 피아노',
    titleKo: '시네마틱 우주 피아노',
    subtitleKo: '따뜻한 피아노 아르페지오와 서정적인 멜로디',
    bpmLabel: '76 BPM · F Major',
    bpm: 76,
    reverbWet: 0.34,
  },
  {
    id: 'neon_synthwave',
    shortLabelKo: '신스웨이브',
    titleKo: '몽환 신스웨이브',
    subtitleKo: '트렌디한 아르페지오와 부드러운 일렉트로닉 비트',
    bpmLabel: '102 BPM · A Minor',
    bpm: 102,
    reverbWet: 0.24,
  },
  {
    id: 'quiet_strings',
    shortLabelKo: '별밤 현악',
    titleKo: '고요한 별밤 현악',
    subtitleKo: '느린 스트링 화음과 맑은 글래스 벨 하모닉스',
    bpmLabel: '68 BPM · C Major',
    bpm: 68,
    reverbWet: 0.42,
  },
  {
    id: 'deep_drone',
    shortLabelKo: '우주 드론',
    titleKo: '딥 스페이스 드론',
    subtitleKo: '미니멀하고 깊은 기존 앰비언트 우주 음향',
    bpmLabel: '앰비언트 · 무박자',
    bpm: 60,
    reverbWet: 0.35,
  },
];

export function getBuiltInTrackSpec(
  id: Exclude<AdMusicTrackId, 'custom'>
): AdBuiltInTrackSpec {
  return AD_MUSIC_TRACKS.find((t) => t.id === id) ?? AD_MUSIC_TRACKS[0];
}

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Generates a warm, natural-sounding stereo algorithmic reverb impulse response
 * entirely in memory (zero external IR files required).
 */
export function createSpaceReverbImpulse(
  ctx: BaseAudioContext,
  durationSec = 2.6,
  decay = 2.8
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    // Deterministic seeded noise for consistent live & offline sound
    let seed = ch === 0 ? 1234567 : 89101113;
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 2147483647) * 2 - 1;
      const t = i / length;
      // Gentle high-frequency damping over time like a spacious concert hall
      lp += (white - lp) * (0.28 * (1 - t * 0.65) + 0.04);
      const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.015));
      data[i] = lp * env * 0.72;
    }
  }
  return buffer;
}

/**
 * Generates a reusable short white-noise buffer for soft snare/hi-hat percussion.
 */
export function createNoiseBuffer(ctx: BaseAudioContext, durationSec = 0.5): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 424242;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 2147483647) * 2 - 1;
  }
  return buffer;
}

export interface TrackScheduleTarget {
  ctx: BaseAudioContext;
  dryBus: AudioNode;
  wetBus: AudioNode;
  noiseBuffer: AudioBuffer;
}

/**
 * Returns the fixed step duration (in seconds) for each built-in musical track.
 */
export function getTrackStepDurationSec(id: Exclude<AdMusicTrackId, 'custom'>): number {
  const spec = getBuiltInTrackSpec(id);
  if (id === 'neon_synthwave') {
    return 60 / spec.bpm / 4; // 16th notes
  }
  if (id === 'stellar_piano') {
    return 60 / spec.bpm / 2; // 8th notes
  }
  if (id === 'quiet_strings') {
    return 60 / spec.bpm; // quarter notes
  }
  return 1.0; // drone ticks cleanly per second (pad runs continuously)
}

function playPianoNote(
  target: TrackScheduleTarget,
  time: number,
  midi: number,
  duration: number,
  velocity: number
): void {
  const { ctx, dryBus, wetBus } = target;
  const freq = midiToHz(midi);

  const noteGain = ctx.createGain();
  noteGain.gain.setValueAtTime(0.0001, time);
  noteGain.gain.linearRampToValueAtTime(velocity, time + 0.016);
  noteGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, velocity * 0.42), time + 0.28);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(4200, freq * 6.5), time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(520, freq * 1.9), time + duration * 0.85);
  filter.Q.setValueAtTime(0.7, time);

  // Warm felt piano = sine body + soft triangle overtone + subtle detuned harmonic
  const osc1 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(freq, time);
  const g1 = ctx.createGain();
  g1.gain.setValueAtTime(0.72, time);

  const osc2 = ctx.createOscillator();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(freq * 2, time);
  osc2.detune.setValueAtTime(3.5, time);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.18, time);

  const osc3 = ctx.createOscillator();
  osc3.type = 'sine';
  osc3.frequency.setValueAtTime(freq, time);
  osc3.detune.setValueAtTime(-3.5, time);
  const g3 = ctx.createGain();
  g3.gain.setValueAtTime(0.32, time);

  osc1.connect(g1).connect(filter);
  osc2.connect(g2).connect(filter);
  osc3.connect(g3).connect(filter);
  filter.connect(noteGain);
  noteGain.connect(dryBus);
  noteGain.connect(wetBus);

  const stopAt = time + duration + 0.05;
  osc1.start(time);
  osc2.start(time);
  osc3.start(time);
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  osc3.stop(stopAt);
}

function playWarmPadChord(
  target: TrackScheduleTarget,
  time: number,
  midis: number[],
  duration: number,
  velocity: number,
  brightnessHz = 1150
): void {
  const { ctx, dryBus, wetBus } = target;
  const chordGain = ctx.createGain();
  chordGain.gain.setValueAtTime(0.0001, time);
  chordGain.gain.linearRampToValueAtTime(velocity, time + Math.min(1.1, duration * 0.28));
  chordGain.gain.setValueAtTime(velocity * 0.9, time + duration * 0.72);
  chordGain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(brightnessHz * 0.65, time);
  filter.frequency.linearRampToValueAtTime(brightnessHz, time + duration * 0.45);
  filter.frequency.linearRampToValueAtTime(brightnessHz * 0.6, time + duration);
  filter.Q.setValueAtTime(0.6, time);

  filter.connect(chordGain);
  chordGain.connect(dryBus);
  chordGain.connect(wetBus);

  const stopAt = time + duration + 0.08;
  for (let i = 0; i < midis.length; i += 1) {
    const f = midiToHz(midis[i]);
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(f, time);
    oscA.detune.setValueAtTime(-6 + i * 2, time);

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(f, time);
    oscB.detune.setValueAtTime(6 - i * 1.5, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16 / Math.sqrt(midis.length), time);

    oscA.connect(g);
    oscB.connect(g);
    g.connect(filter);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(stopAt);
    oscB.stop(stopAt);
  }
}

function playSubBass(
  target: TrackScheduleTarget,
  time: number,
  midi: number,
  duration: number,
  velocity: number
): void {
  const { ctx, dryBus } = target;
  const f = midiToHz(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.04);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, velocity * 0.65), time + duration * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(f, time);
  osc.connect(g).connect(dryBus);
  osc.start(time);
  osc.stop(time + duration + 0.04);
}

function playSynthArp(
  target: TrackScheduleTarget,
  time: number,
  midi: number,
  duration: number,
  velocity: number
): void {
  const { ctx, dryBus, wetBus } = target;
  const f = midiToHz(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(Math.min(4800, f * 5.2), time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(420, f * 1.4), time + duration);
  filter.Q.setValueAtTime(2.1, time);

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f, time);
  osc.connect(filter).connect(g);
  g.connect(dryBus);
  g.connect(wetBus);
  osc.start(time);
  osc.stop(time + duration + 0.03);
}

function playSynthBass(
  target: TrackScheduleTarget,
  time: number,
  midi: number,
  duration: number,
  velocity: number
): void {
  const { ctx, dryBus } = target;
  const f = midiToHz(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.01);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0001, velocity * 0.55), time + duration * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(640, time);
  filter.frequency.exponentialRampToValueAtTime(160, time + duration);
  filter.Q.setValueAtTime(1.5, time);

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(f, time);
  osc.connect(filter).connect(g).connect(dryBus);
  osc.start(time);
  osc.stop(time + duration + 0.03);
}

function playSoftKick(target: TrackScheduleTarget, time: number, velocity: number): void {
  const { ctx, dryBus } = target;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(128, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
  osc.connect(g).connect(dryBus);
  osc.start(time);
  osc.stop(time + 0.3);
}

function playSoftSnare(target: TrackScheduleTarget, time: number, velocity: number): void {
  const { ctx, dryBus, wetBus, noiseBuffer } = target;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1450, time);
  bp.Q.setValueAtTime(0.9, time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.17);
  src.connect(bp).connect(g);
  g.connect(dryBus);
  g.connect(wetBus);
  src.start(time);
  src.stop(time + 0.2);
}

function playSoftHat(target: TrackScheduleTarget, time: number, velocity: number): void {
  const { ctx, dryBus, noiseBuffer } = target;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(6800, time);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
  src.connect(hp).connect(g).connect(dryBus);
  src.start(time);
  src.stop(time + 0.07);
}

function playGlassBell(
  target: TrackScheduleTarget,
  time: number,
  midi: number,
  duration: number,
  velocity: number
): void {
  const { ctx, dryBus, wetBus } = target;
  const f = midiToHz(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(velocity, time + 0.018);
  g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const osc1 = ctx.createOscillator();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(f, time);
  const osc2 = ctx.createOscillator();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(f * 2.0, time);
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.22, time);

  osc1.connect(g);
  osc2.connect(g2).connect(g);
  g.connect(dryBus);
  g.connect(wetBus);

  osc1.start(time);
  osc2.start(time);
  osc1.stop(time + duration + 0.04);
  osc2.stop(time + duration + 0.04);
}

/**
 * Schedules a single musical step for the chosen royalty-free preset.
 * Pure & deterministic so live playback and offline export sound identical.
 */
export function scheduleTrackStep(
  trackId: Exclude<AdMusicTrackId, 'custom'>,
  target: TrackScheduleTarget,
  stepIndex: number,
  time: number,
  stepSec: number
): void {
  if (trackId === 'stellar_piano') {
    // 4-bar chord loop in F Major: Fmaj7 -> Dm7 -> Bbmaj7 -> Csus4/C (8 eighth-note steps per bar)
    const bar = Math.floor(stepIndex / 8) % 4;
    const stepInBar = stepIndex % 8;
    const phrase = Math.floor(stepIndex / 32) % 2;

    const chords: number[][] = [
      [53, 57, 60, 64], // Fmaj7
      [50, 53, 57, 60], // Dm7
      [46, 50, 53, 57], // Bbmaj7
      [48, 53, 55, 60], // Csus4
    ];
    const bassRoots = [41, 38, 34, 36]; // F2, D2, Bb1, C2
    const arpOrder = [0, 1, 2, 3, 2, 1, 3, 2];
    const melodyA: Array<number | null> = [
      72, null, null, 74, 76, null, 72, null,
      69, null, null, 72, 74, null, null, null,
      70, null, 72, null, 74, null, 77, null,
      76, null, 74, null, 72, null, null, null,
    ];
    const melodyB: Array<number | null> = [
      77, null, 76, null, 72, null, 69, null,
      74, null, 72, null, 69, null, 65, null,
      70, null, 74, null, 77, null, 79, null,
      76, null, 72, null, 74, null, 72, null,
    ];

    if (stepInBar === 0) {
      playWarmPadChord(target, time, chords[bar], stepSec * 8.4, 0.24, 1080);
      playSubBass(target, time, bassRoots[bar], stepSec * 7.5, 0.22);
    }

    const chord = chords[bar];
    const arpMidi = chord[arpOrder[stepInBar]] + (stepInBar === 6 ? 12 : 0);
    const vel = stepInBar === 0 ? 0.145 : stepInBar % 2 === 0 ? 0.115 : 0.088;
    playPianoNote(target, time, arpMidi, stepSec * 3.1, vel);

    const mel = (phrase === 0 ? melodyA : melodyB)[stepIndex % 32];
    if (mel !== null) {
      playPianoNote(target, time, mel, stepSec * 3.8, 0.165);
    }
    return;
  }

  if (trackId === 'neon_synthwave') {
    // 4-bar chord loop in A Minor: Am -> F -> C -> G (16 sixteenth-note steps per bar)
    const bar = Math.floor(stepIndex / 16) % 4;
    const stepInBar = stepIndex % 16;
    const phrase = Math.floor(stepIndex / 64) % 2;

    const chords: number[][] = [
      [57, 60, 64], // Am
      [53, 57, 60], // F
      [60, 64, 67], // C
      [55, 59, 62], // G
    ];
    const bassRoots = [45, 41, 48, 43]; // A2, F2, C3, G2
    const arpIdx = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 3, 2, 1, 2, 1];

    if (stepInBar === 0) {
      playWarmPadChord(target, time, chords[bar], stepSec * 16.4, 0.2, 1650);
    }

    // Driving 8th-note synth bass
    if (stepInBar % 2 === 0) {
      const oct = stepInBar % 4 === 2 ? 0 : -12;
      playSynthBass(target, time, bassRoots[bar] + oct, stepSec * 1.85, 0.19);
    }

    // Sparkling 16th-note analog arpeggio
    const chord = chords[bar];
    const note = chord[arpIdx[stepInBar] % chord.length] + (arpIdx[stepInBar] === 3 ? 12 : 0);
    playSynthArp(
      target,
      time,
      note + 12,
      stepSec * 1.5,
      stepInBar % 4 === 0 ? 0.088 : 0.062
    );

    // Punchy yet refined electronic groove
    if (stepInBar === 0 || stepInBar === 8 || stepInBar === 14) {
      playSoftKick(target, time, stepInBar === 14 ? 0.22 : 0.3);
    }
    if (stepInBar === 4 || stepInBar === 12) {
      playSoftSnare(target, time, 0.14);
    }
    if (stepInBar % 2 === 0) {
      playSoftHat(target, time, stepInBar % 4 === 2 ? 0.055 : 0.032);
    }

    // Uplifting lead line in phrase B (and sparse motifs in phrase A)
    const leadSeq: Array<number | null> =
      phrase === 0
        ? [76, null, null, null, 72, null, null, null, 74, null, null, null, 76, null, null, null]
        : [81, null, 79, null, 76, null, 72, null, 74, null, 76, null, 79, null, 76, null];
    const leadNote = leadSeq[stepInBar];
    if (leadNote !== null) {
      playGlassBell(target, time, leadNote, stepSec * 5.2, 0.095);
    }
    return;
  }

  if (trackId === 'quiet_strings') {
    // Serene 4-bar chord loop in C Major: Cmaj7 -> Am7 -> Fmaj7 -> G6 (4 quarter beats per bar)
    const bar = Math.floor(stepIndex / 4) % 4;
    const beat = stepIndex % 4;

    const chords: number[][] = [
      [48, 55, 59, 64], // Cmaj7
      [45, 52, 55, 60], // Am7
      [41, 48, 52, 57], // Fmaj7
      [43, 50, 52, 59], // G6
    ];
    const bassRoots = [36, 33, 29, 31];
    const bellNotes: Array<number | null> = [
      76, null, 79, null,
      72, null, 76, null,
      77, null, 72, null,
      74, null, 71, null,
    ];

    if (beat === 0) {
      playWarmPadChord(target, time, chords[bar], stepSec * 4.4, 0.28, 860);
      playSubBass(target, time, bassRoots[bar], stepSec * 3.9, 0.19);
    }

    const bell = bellNotes[stepIndex % 16];
    if (bell !== null) {
      playGlassBell(target, time, bell, stepSec * 3.5, 0.088);
    }
  }
}

/**
 * Schedules a gentle scene transition chime on top of any track when enabled.
 */
export function scheduleTransitionChime(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  sceneIndex: number,
  volume = 0.085
): void {
  const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33];
  const baseFreq = notes[sceneIndex % notes.length];

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(baseFreq, time);
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, time + 1.6);

  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, volume), time + 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.2);

  osc.connect(gain).connect(dest);
  osc.start(time);
  osc.stop(time + 2.3);
}
