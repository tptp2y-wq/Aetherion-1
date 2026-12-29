import {
  AdOverlayCaches,
  AdOverlayFrameData,
  createAdOverlayCaches,
  drawAdVideoOverlay,
  ensureAdFontsLoaded,
} from './adTypography';

export type AdRecorderCaption = AdOverlayFrameData;

export interface AdRecorderState {
  isSupported: boolean;
  isRecording: boolean;
  elapsedSec: number;
  error: string | null;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8',
  'video/webm;codecs=vp9',
  'video/webm',
];

const TARGET_RECORD_FPS = 30;
const MIN_FRAME_INTERVAL_MS = 1000 / TARGET_RECORD_FPS - 2;

function pickSupportedMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const mime of MIME_CANDIDATES) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

type CanvasCaptureTrack = MediaStreamTrack & { requestFrame?: () => void };

/**
 * Fallback real-time WebM recorder using the exact same shared webfont overlay renderer
 * as the offline WebCodecs exporter (no Gulim fallback, no bottom progress bar).
 */
export class AdVideoRecorder {
  private compositeCanvas: HTMLCanvasElement | null = null;
  private compositeCtx: CanvasRenderingContext2D | null = null;
  private overlayCaches: AdOverlayCaches | null = null;

  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private videoStream: MediaStream | null = null;
  private videoTrack: CanvasCaptureTrack | null = null;
  private manualFramePush = false;
  private lastCaptureMs = 0;
  private startedAtMs = 0;
  private recording = false;
  private onComplete?: (fileName: string) => void;
  private onError?: (message: string) => void;

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    const probe = document.createElement('canvas');
    return typeof MediaRecorder !== 'undefined' && typeof probe.captureStream === 'function';
  }

  public isRecording(): boolean {
    return this.recording;
  }

  public getElapsedSec(): number {
    if (!this.recording) return 0;
    return Math.max(0, (performance.now() - this.startedAtMs) / 1000);
  }

  public start(
    sourceCanvas: HTMLCanvasElement,
    audioStream: MediaStream | null,
    callbacks?: {
      onComplete?: (fileName: string) => void;
      onError?: (message: string) => void;
    }
  ): boolean {
    if (this.recording) return true;
    this.onComplete = callbacks?.onComplete;
    this.onError = callbacks?.onError;

    // Warm font cache immediately so first rasterized caption uses loaded Google Fonts
    void ensureAdFontsLoaded(4000);

    if (!this.isSupported()) {
      this.onError?.('현재 브라우저는 WebM 영상 녹화 기능을 지원하지 않습니다.');
      return false;
    }

    const mimeType = pickSupportedMimeType();
    if (mimeType === null) {
      this.onError?.('지원되는 WebM 녹화 코덱을 찾을 수 없습니다.');
      return false;
    }

    try {
      const srcW = Math.max(2, sourceCanvas.width || sourceCanvas.clientWidth || 1280);
      const srcH = Math.max(2, sourceCanvas.height || sourceCanvas.clientHeight || 720);
      const scale = srcW > 1920 ? 1920 / srcW : 1;
      const outW = Math.max(2, Math.floor((srcW * scale) / 2) * 2);
      const outH = Math.max(2, Math.floor((srcH * scale) / 2) * 2);

      const comp = document.createElement('canvas');
      comp.width = outW;
      comp.height = outH;
      const ctx = comp.getContext('2d', { alpha: false });
      if (!ctx) {
        this.onError?.('영상 합성 캔버스 초기화에 실패했습니다.');
        return false;
      }

      if (outW === srcW && outH === srcH) {
        ctx.imageSmoothingEnabled = false;
      } else {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
      }

      this.compositeCanvas = comp;
      this.compositeCtx = ctx;
      this.overlayCaches = createAdOverlayCaches(outW, outH);
      this.recordedChunks = [];
      this.lastCaptureMs = 0;

      let stream: MediaStream;
      let manual = false;
      try {
        stream = comp.captureStream(0);
        const track = stream.getVideoTracks()[0] as CanvasCaptureTrack | undefined;
        if (track && typeof track.requestFrame === 'function') {
          this.videoTrack = track;
          manual = true;
        } else {
          stream.getTracks().forEach((t) => t.stop());
          stream = comp.captureStream(TARGET_RECORD_FPS);
          this.videoTrack = (stream.getVideoTracks()[0] as CanvasCaptureTrack | undefined) ?? null;
        }
      } catch {
        stream = comp.captureStream(TARGET_RECORD_FPS);
        this.videoTrack = (stream.getVideoTracks()[0] as CanvasCaptureTrack | undefined) ?? null;
      }

      this.manualFramePush = manual;
      this.videoStream = stream;

      const combinedTracks: MediaStreamTrack[] = [...stream.getVideoTracks()];
      if (audioStream) {
        for (const track of audioStream.getAudioTracks()) {
          combinedTracks.push(track);
        }
      }
      const combinedStream = new MediaStream(combinedTracks);

      const bitrate = outW >= 1600 ? 6_500_000 : 5_000_000;
      const options: MediaRecorderOptions = mimeType
        ? { mimeType, videoBitsPerSecond: bitrate }
        : { videoBitsPerSecond: bitrate };

      const recorder = new MediaRecorder(combinedStream, options);
      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blobType = mimeType || 'video/webm';
        const blob = new Blob(this.recordedChunks, { type: blobType });
        this.recordedChunks = [];
        this.cleanupStreams();

        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const fileName = `aetherion-cosmos-promo-${stamp}.webm`;
          const link = document.createElement('a');
          link.href = url;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          this.onComplete?.(fileName);
        } else {
          this.onError?.('녹화된 영상 데이터가 비어 있습니다.');
        }
      };

      recorder.onerror = () => {
        this.recording = false;
        this.cleanupStreams();
        this.onError?.('영상 녹화 중 오류가 발생했습니다.');
      };

      this.mediaRecorder = recorder;
      this.startedAtMs = performance.now();
      this.recording = true;
      recorder.start(2000);
      return true;
    } catch {
      this.recording = false;
      this.cleanupStreams();
      this.onError?.('영상 녹화를 시작하지 못했습니다.');
      return false;
    }
  }

  public captureFrame(sourceCanvas: HTMLCanvasElement, caption: AdRecorderCaption): void {
    if (!this.recording || !this.compositeCanvas || !this.compositeCtx || !this.overlayCaches) {
      return;
    }

    const now = performance.now();
    if (this.lastCaptureMs !== 0 && now - this.lastCaptureMs < MIN_FRAME_INTERVAL_MS) {
      return;
    }
    this.lastCaptureMs = now;

    const ctx = this.compositeCtx;
    const w = this.compositeCanvas.width;
    const h = this.compositeCanvas.height;

    try {
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      drawAdVideoOverlay(ctx, this.overlayCaches, w, h, caption);

      if (this.manualFramePush && this.videoTrack?.requestFrame) {
        this.videoTrack.requestFrame();
      }
    } catch {
      // Skip frame silently if canvas context is momentarily unavailable
    }
  }

  public stop(): void {
    if (!this.recording) return;
    this.recording = false;
    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        this.cleanupStreams();
      }
    } else {
      this.cleanupStreams();
    }
  }

  public cancelWithoutDownload(): void {
    if (!this.recording) return;
    this.recording = false;
    const recorder = this.mediaRecorder;
    this.mediaRecorder = null;
    if (recorder) {
      recorder.onstop = () => {
        this.recordedChunks = [];
        this.cleanupStreams();
      };
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          this.cleanupStreams();
        }
      }
    } else {
      this.cleanupStreams();
    }
  }

  private cleanupStreams(): void {
    if (this.videoStream) {
      for (const track of this.videoStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.videoStream = null;
    }
    this.videoTrack = null;
    this.manualFramePush = false;
    this.compositeCanvas = null;
    this.compositeCtx = null;
    this.overlayCaches = null;
  }
}
