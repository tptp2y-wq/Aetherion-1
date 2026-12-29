import { ArrayBufferTarget, Muxer } from 'webm-muxer';
import { AdAspectRatio, AdVariantId } from './adStoryboard';
import { AdOverlayFrameData, createAdOverlayCaches, drawAdVideoOverlay, ensureAdFontsLoaded } from './adTypography';
import { renderOfflineAmbientAudio } from './ambientAudio';
import { AdMusicTrackId } from './musicCatalog';

export type AdExportFps = 24 | 30;
export type AdExportResolution = '720p' | '1080p' | 'native';
export type AdExportEncodeMode = 'hardware' | 'quality';

export interface AdExportSettings {
  fps: AdExportFps;
  resolution: AdExportResolution;
  encodeMode: AdExportEncodeMode;
  aspect: AdAspectRatio;
}

export const DEFAULT_AD_EXPORT_SETTINGS: AdExportSettings = {
  fps: 30,
  resolution: '1080p',
  encodeMode: 'hardware',
  aspect: '16:9',
};

export interface OfflineExportProgress {
  phase: 'fonts' | 'preparing' | 'audio' | 'rendering' | 'finalizing';
  frameIndex: number;
  totalFrames: number;
  percent: number; // 0..100
  etaSec: number | null;
  outputLabel: string;
}

export interface OfflineExportAudioOptions {
  trackId: AdMusicTrackId;
  volume: number;
  chimeEnabled: boolean;
  customBuffer?: AudioBuffer | null;
}

export interface OfflineExportOptions {
  sourceCanvas: HTMLCanvasElement;
  variantId: AdVariantId;
  durationSec: number;
  settings: AdExportSettings;
  audioOptions: OfflineExportAudioOptions;
  sceneStartTimes: number[];
  signal: AbortSignal;
  onConfigureViewport?: (width: number, height: number) => void;
  onRestoreViewport?: () => void;
  renderFrameAtTime: (timeSec: number, fixedDeltaSec: number) => AdOverlayFrameData;
  onProgress?: (progress: OfflineExportProgress) => void;
}

interface ChosenVideoCodec {
  webcodecs: string;
  muxer: 'V_VP8' | 'V_VP9';
}

const VIDEO_CODEC_CANDIDATES: ChosenVideoCodec[] = [
  { webcodecs: 'vp8', muxer: 'V_VP8' },
  { webcodecs: 'vp09.00.10.08', muxer: 'V_VP9' },
];

export function isOfflineWebCodecsExportSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder === 'function' &&
    typeof VideoFrame === 'function' &&
    typeof EncodedVideoChunk === 'function'
  );
}

export function computeAdOutputDimensions(
  srcW: number,
  srcH: number,
  resolution: AdExportResolution,
  aspect: AdAspectRatio
): { width: number; height: number } {
  const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

  if (aspect === '9:16') {
    if (resolution === '720p') return { width: 720, height: 1280 };
    if (resolution === '1080p') return { width: 1080, height: 1920 };
    const h = Math.min(1920, Math.max(640, srcH));
    return { width: even((h * 9) / 16), height: even(h) };
  }

  if (resolution === '720p') return { width: 1280, height: 720 };
  if (resolution === '1080p') return { width: 1920, height: 1080 };
  const scale = srcW > 1920 ? 1920 / srcW : 1;
  return { width: even(srcW * scale), height: even(srcH * scale) };
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function pickVideoCodecConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
  encodeMode: AdExportEncodeMode
): Promise<{ chosen: ChosenVideoCodec; config: VideoEncoderConfig } | null> {
  const profiles: Array<Pick<VideoEncoderConfig, 'hardwareAcceleration' | 'latencyMode'>> =
    encodeMode === 'hardware'
      ? [
          { hardwareAcceleration: 'prefer-hardware', latencyMode: 'realtime' },
          { hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality' },
          { hardwareAcceleration: 'no-preference', latencyMode: 'realtime' },
          { latencyMode: 'quality' },
        ]
      : [
          { hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality' },
          { latencyMode: 'quality' },
        ];

  for (const prof of profiles) {
    for (const candidate of VIDEO_CODEC_CANDIDATES) {
      const config: VideoEncoderConfig = {
        codec: candidate.webcodecs,
        width,
        height,
        bitrate,
        framerate: fps,
        ...prof,
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) {
          return { chosen: candidate, config };
        }
      } catch {
        // try next profile/codec
      }
    }
  }
  return null;
}

async function checkOpusAudioSupported(
  sampleRate: number,
  numberOfChannels: number
): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') {
    return null;
  }
  const config: AudioEncoderConfig = {
    codec: 'opus',
    sampleRate,
    numberOfChannels,
    bitrate: 128_000,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    return support.supported ? config : null;
  } catch {
    return null;
  }
}

/**
 * Deterministic offline frame-by-frame WebM exporter using WebCodecs + webm-muxer.
 * Guarantees locked fps with zero stutter, 1:1 loaded webfonts (no Gulim fallback),
 * opening/ending title cards, smooth dip-to-space transitions, hardware acceleration
 * preference, and clean output with NO bottom progress bar.
 */
export async function exportAdVideoOffline(
  opts: OfflineExportOptions
): Promise<{ fileName: string; totalFrames: number } | null> {
  const { fps, resolution, encodeMode, aspect } = opts.settings;
  const totalFrames = Math.max(1, Math.round(opts.durationSec * fps));
  const fixedDeltaSec = 1 / fps;
  const frameDurationUs = Math.round(1_000_000 / fps);

  const srcW = Math.max(2, opts.sourceCanvas.width || opts.sourceCanvas.clientWidth || 1280);
  const srcH = Math.max(2, opts.sourceCanvas.height || opts.sourceCanvas.clientHeight || 720);
  const { width: outW, height: outH } = computeAdOutputDimensions(srcW, srcH, resolution, aspect);
  const outputLabel = `${outW}×${outH} · ${fps}fps`;

  opts.onProgress?.({
    phase: 'fonts',
    frameIndex: 0,
    totalFrames,
    percent: 0,
    etaSec: null,
    outputLabel,
  });

  // Force Google Fonts (including Korean subsets) into memory before any canvas fillText
  await ensureAdFontsLoaded(6000);
  if (opts.signal.aborted) return null;

  opts.onProgress?.({
    phase: 'preparing',
    frameIndex: 0,
    totalFrames,
    percent: 1,
    etaSec: null,
    outputLabel,
  });

  const pixelArea = outW * outH;
  const bitrate =
    encodeMode === 'quality'
      ? pixelArea >= 1_800_000
        ? 10_000_000
        : 7_000_000
      : pixelArea >= 1_800_000
      ? 7_500_000
      : 5_200_000;

  const videoPick = await pickVideoCodecConfig(outW, outH, fps, bitrate, encodeMode);
  if (!videoPick) {
    throw new Error('이 브라우저는 WebCodecs WebM 인코딩을 지원하지 않습니다.');
  }

  // Render full ambient soundtrack offline with sample accuracy
  let audioBuffer: AudioBuffer | null = null;
  let audioConfig: AudioEncoderConfig | null = null;
  if (!opts.signal.aborted) {
    opts.onProgress?.({
      phase: 'audio',
      frameIndex: 0,
      totalFrames,
      percent: 2,
      etaSec: null,
      outputLabel,
    });
    const probeAudio = await checkOpusAudioSupported(48000, 2);
    if (probeAudio) {
      const rendered = await renderOfflineAmbientAudio({
        durationSec: opts.durationSec,
        sceneStartTimes: opts.sceneStartTimes,
        trackId: opts.audioOptions.trackId,
        volume: opts.audioOptions.volume,
        chimeEnabled: opts.audioOptions.chimeEnabled,
        customBuffer: opts.audioOptions.customBuffer,
        sampleRate: 48000,
      });
      if (rendered) {
        audioBuffer = rendered;
        audioConfig = probeAudio;
      }
    }
  }

  if (opts.signal.aborted) return null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: videoPick.chosen.muxer,
      width: outW,
      height: outH,
      frameRate: fps,
    },
    audio:
      audioBuffer && audioConfig
        ? {
            codec: 'A_OPUS',
            numberOfChannels: audioBuffer.numberOfChannels,
            sampleRate: audioBuffer.sampleRate,
          }
        : undefined,
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoPick.config);

  let audioEncoder: AudioEncoder | null = null;
  if (audioBuffer && audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure(audioConfig);

    const numCh = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const totalSamples = audioBuffer.length;
    const chunkFrames = 4096;
    const channels: Float32Array[] = [];
    for (let c = 0; c < numCh; c += 1) {
      channels.push(audioBuffer.getChannelData(c));
    }

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (opts.signal.aborted || encoderError) break;
      const frames = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(frames * numCh);
      for (let c = 0; c < numCh; c += 1) {
        planar.set(channels[c].subarray(offset, offset + frames), c * frames);
      }
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: numCh,
        timestamp: Math.round((offset * 1_000_000) / sampleRate),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
      if (audioEncoder.encodeQueueSize > 24) {
        await waitMs(4);
      }
    }
  }

  // Temporarily lock Three.js render target to exact export resolution & aspect (e.g. 9:16 portrait)
  opts.onConfigureViewport?.(outW, outH);

  const comp = document.createElement('canvas');
  comp.width = outW;
  comp.height = outH;
  const ctx = comp.getContext('2d', { alpha: false });
  if (!ctx) {
    opts.onRestoreViewport?.();
    videoEncoder.close();
    audioEncoder?.close();
    throw new Error('영상 합성 캔버스를 초기화하지 못했습니다.');
  }

  ctx.imageSmoothingEnabled = false;
  const caches = createAdOverlayCaches(outW, outH);

  const renderStartWallMs = performance.now();
  let lastYieldWallMs = renderStartWallMs;
  let lastProgressWallMs = 0;

  try {
    for (let i = 0; i < totalFrames; i += 1) {
      if (opts.signal.aborted) {
        videoEncoder.close();
        audioEncoder?.close();
        return null;
      }
      if (encoderError) {
        throw encoderError;
      }

      const timeSec = i * fixedDeltaSec;
      const frameOverlay = opts.renderFrameAtTime(timeSec, fixedDeltaSec);

      // Copy full-quality WebGL frame (no stretching because viewport matches outW x outH)
      ctx.drawImage(opts.sourceCanvas, 0, 0, outW, outH);

      // Composite scrim + smooth transition veil + Korean captions + opening/ending titles (no progress bar!)
      drawAdVideoOverlay(ctx, caches, outW, outH, frameOverlay);

      const timestampUs = Math.round((i * 1_000_000) / fps);
      const videoFrame = new VideoFrame(comp, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 });
      videoFrame.close();

      while (videoEncoder.encodeQueueSize > (encodeMode === 'hardware' ? 8 : 6)) {
        if (opts.signal.aborted) {
          videoEncoder.close();
          audioEncoder?.close();
          return null;
        }
        await waitMs(3);
      }

      const nowMs = performance.now();
      const shouldUpdateUi = nowMs - lastProgressWallMs >= 80 || i === totalFrames - 1;
      if (shouldUpdateUi) {
        lastProgressWallMs = nowMs;
        const done = i + 1;
        const elapsedSec = (nowMs - renderStartWallMs) / 1000;
        const rate = done / Math.max(0.05, elapsedSec);
        const etaSec = Math.max(0, (totalFrames - done) / Math.max(0.1, rate));
        opts.onProgress?.({
          phase: 'rendering',
          frameIndex: done,
          totalFrames,
          percent: Math.min(99, Math.round((done / totalFrames) * 96) + 2),
          etaSec,
          outputLabel,
        });
      }

      // Time-budgeted yielding (~40ms) eliminates per-frame timer clamping overhead while keeping Cancel snappy
      if (nowMs - lastYieldWallMs >= 40 || i === totalFrames - 1) {
        lastYieldWallMs = nowMs;
        await yieldToBrowser();
      }
    }

    opts.onProgress?.({
      phase: 'finalizing',
      frameIndex: totalFrames,
      totalFrames,
      percent: 99,
      etaSec: 0,
      outputLabel,
    });

    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }
    videoEncoder.close();
    audioEncoder?.close();

    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const aspectTag = aspect === '9:16' ? '9x16' : '16x9';
    const fileName = `aetherion-cosmos-${opts.variantId}-${aspectTag}-${fps}fps-${stamp}.webm`;
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);

    opts.onProgress?.({
      phase: 'finalizing',
      frameIndex: totalFrames,
      totalFrames,
      percent: 100,
      etaSec: 0,
      outputLabel,
    });

    return { fileName, totalFrames };
  } catch (err) {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
    throw err;
  } finally {
    opts.onRestoreViewport?.();
  }
}
