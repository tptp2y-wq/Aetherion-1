/**
 * Shared typography, webfont preloading, and 1:1 DOM <-> Canvas overlay renderer
 * for Aetherion Cosmos promotional videos.
 *
 * Ensures exported WebM frames use the exact same loaded Outfit / Noto Sans KR /
 * JetBrains Mono fonts, sizing ratios, tracking, line wrapping, and title cards as
 * the live preview — never falling back to Gulim (굴림체) and never baking the
 * live bottom blue progress bar into downloaded video files.
 */

export const AD_FONT_DISPLAY =
  '"Outfit", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';
export const AD_FONT_BODY =
  '"Noto Sans KR", "Outfit", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';
export const AD_FONT_MONO =
  '"JetBrains Mono", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", ui-monospace, SFMono-Regular, monospace';

export interface AdOverlayFrameData {
  chapterLabel: string;
  sceneNumber: string;
  totalScenes: string;
  titleKo: string;
  subtitleKo: string;
  detailKo?: string;
  dynamicNote?: string;
  captionOpacity: number; // 0..1
  progress01: number; // 0..1 (used only in live UI, never drawn in exported video)
  veilAlpha: number; // 0..1 smooth dip-to-space transition veil
  titleCard?: {
    kind: 'opening' | 'ending';
    title: string;
    taglineKo: string;
    linkText?: string;
    opacity: number; // 0..1
  } | null;
}

const FONT_SAMPLE_TEXT = 'Aetherion Cosmos 0123456789 · 우주 거대구조 암석 행성 은하 파노라마';

let fontPreloadPromise: Promise<boolean> | null = null;

/**
 * Forces browser font loader to download & decode all weights used in the live HUD
 * (including Korean unicode-range subsets of Noto Sans KR) before canvas rasterization.
 */
export async function ensureAdFontsLoaded(timeoutMs = 6000): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;

  if (!fontPreloadPromise) {
    fontPreloadPromise = (async () => {
      const specs = [
        '400 24px "Outfit"',
        '600 32px "Outfit"',
        '700 48px "Outfit"',
        '400 18px "Noto Sans KR"',
        '500 20px "Noto Sans KR"',
        '700 36px "Noto Sans KR"',
        '400 14px "JetBrains Mono"',
        '500 14px "JetBrains Mono"',
        '600 16px "JetBrains Mono"',
      ];

      const work = Promise.allSettled(
        specs.map((spec) => document.fonts.load(spec, FONT_SAMPLE_TEXT))
      ).then(async () => {
        await document.fonts.ready;
        return specs.some((spec) => document.fonts.check(spec, '우주 A'));
      });

      const timer = new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(false), timeoutMs);
      });

      return await Promise.race([work, timer]);
    })();
  }

  return fontPreloadPromise;
}

export interface AdTypographyLayout {
  isPortrait: boolean;
  eyebrowPx: number;
  titlePx: number;
  subtitlePx: number;
  detailPx: number;
  heroTitlePx: number;
  heroTaglinePx: number;
  heroEyebrowPx: number;
  padBottomPx: number;
  maxTextWidth: number;
  scrimHeightPx: number;
  captionBoxHeightPx: number;
}

export function computeAdTypographyLayout(w: number, h: number): AdTypographyLayout {
  const isPortrait = h > w * 1.1;
  // Base unit matched to live AdOverlayHud Tailwind proportions (text-xs / 2xl-3xl / sm-base)
  const unit = isPortrait
    ? Math.max(12, Math.min(28, w * 0.0255))
    : Math.max(12, Math.min(25, Math.min(w * 0.0155, h * 0.0275)));

  const eyebrowPx = Math.round(unit * 0.72);
  const titlePx = Math.round(unit * (isPortrait ? 1.72 : 1.92));
  const subtitlePx = Math.round(unit * (isPortrait ? 0.96 : 0.98));
  const detailPx = Math.round(unit * (isPortrait ? 0.78 : 0.8));

  const heroTitlePx = Math.round(unit * (isPortrait ? 2.55 : 3.25));
  const heroTaglinePx = Math.round(unit * (isPortrait ? 1.02 : 1.08));
  const heroEyebrowPx = Math.round(unit * 0.72);

  // Leave generous portrait safe margin so mobile SNS chrome doesn't clip captions
  const padBottomPx = Math.round(isPortrait ? Math.max(48, h * 0.095) : Math.max(26, h * 0.052));
  const maxTextWidth = Math.round(isPortrait ? w * 0.82 : Math.min(w * 0.76, unit * 44));
  const scrimHeightPx = Math.max(110, Math.round(h * (isPortrait ? 0.34 : 0.32)));
  const captionBoxHeightPx = Math.max(
    140,
    Math.min(h, Math.round(padBottomPx + unit * (isPortrait ? 10.2 : 8.2)))
  );

  return {
    isPortrait,
    eyebrowPx,
    titlePx,
    subtitlePx,
    detailPx,
    heroTitlePx,
    heroTaglinePx,
    heroEyebrowPx,
    padBottomPx,
    maxTextWidth,
    scrimHeightPx,
    captionBoxHeightPx,
  };
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, px: number): void {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if (typeof c.letterSpacing === 'string') {
    c.letterSpacing = `${px.toFixed(2)}px`;
  }
}

/**
 * Word-aware line wrapper supporting both English spaces and Korean phrases cleanly.
 */
function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (ctx.measureText(trimmed).width <= maxWidth) return [trimmed];

  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        lines.push(rest);
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export interface AdOverlayCaches {
  scrimCanvas: HTMLCanvasElement;
  scrimHeight: number;
  captionCanvas: HTMLCanvasElement;
  captionCtx: CanvasRenderingContext2D | null;
  captionBoxTop: number;
  captionBoxHeight: number;
  titleCanvas: HTMLCanvasElement;
  titleCtx: CanvasRenderingContext2D | null;
  layout: AdTypographyLayout;
  lastCaptionKey: string;
  lastTitleKey: string;
}

export function createAdOverlayCaches(w: number, h: number): AdOverlayCaches {
  const layout = computeAdTypographyLayout(w, h);

  const scrimCanvas = document.createElement('canvas');
  scrimCanvas.width = w;
  scrimCanvas.height = layout.scrimHeightPx;
  const sCtx = scrimCanvas.getContext('2d');
  if (sCtx) {
    const grad = sCtx.createLinearGradient(0, 0, 0, layout.scrimHeightPx);
    grad.addColorStop(0, 'rgba(4, 6, 11, 0)');
    grad.addColorStop(0.52, 'rgba(4, 6, 11, 0.56)');
    grad.addColorStop(1, 'rgba(4, 6, 11, 0.90)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, w, layout.scrimHeightPx);
  }

  const captionCanvas = document.createElement('canvas');
  captionCanvas.width = w;
  captionCanvas.height = layout.captionBoxHeightPx;
  const captionCtx = captionCanvas.getContext('2d');

  const titleCanvas = document.createElement('canvas');
  titleCanvas.width = w;
  titleCanvas.height = h;
  const titleCtx = titleCanvas.getContext('2d');

  return {
    scrimCanvas,
    scrimHeight: layout.scrimHeightPx,
    captionCanvas,
    captionCtx,
    captionBoxTop: h - layout.captionBoxHeightPx,
    captionBoxHeight: layout.captionBoxHeightPx,
    titleCanvas,
    titleCtx,
    layout,
    lastCaptionKey: '',
    lastTitleKey: '',
  };
}

function rasterizeCaptionCache(
  caches: AdOverlayCaches,
  w: number,
  frame: AdOverlayFrameData
): void {
  const cCtx = caches.captionCtx;
  if (!cCtx) return;

  const { layout, captionBoxHeight: capH } = caches;
  cCtx.clearRect(0, 0, w, capH);
  cCtx.textAlign = 'center';
  cCtx.textBaseline = 'alphabetic';

  const eyebrow = frame.dynamicNote
    ? `${frame.sceneNumber} / ${frame.totalScenes} · ${frame.dynamicNote}`
    : `${frame.sceneNumber} / ${frame.totalScenes} · ${frame.chapterLabel}`;

  // Measure lines from bottom upward so vertical stacking never overlaps regardless of 9:16 wrapping
  cCtx.font = `400 ${layout.detailPx}px ${AD_FONT_BODY}`;
  setLetterSpacing(cCtx, 0);
  const detailLines = frame.detailKo
    ? wrapTextLines(cCtx, frame.detailKo, layout.maxTextWidth, 2)
    : [];

  cCtx.font = `400 ${layout.subtitlePx}px ${AD_FONT_BODY}`;
  setLetterSpacing(cCtx, -0.15);
  const subtitleLines = wrapTextLines(cCtx, frame.subtitleKo, layout.maxTextWidth, 2);

  cCtx.font = `700 ${layout.titlePx}px ${AD_FONT_DISPLAY}`;
  setLetterSpacing(cCtx, -0.6);
  const titleLines = wrapTextLines(cCtx, frame.titleKo, layout.maxTextWidth, 2);

  let y = capH - layout.padBottomPx;

  // Detail description (used in deep 80s tour)
  if (detailLines.length > 0) {
    const detailLineH = Math.round(layout.detailPx * 1.45);
    cCtx.font = `400 ${layout.detailPx}px ${AD_FONT_BODY}`;
    cCtx.fillStyle = 'rgba(148, 163, 184, 0.94)';
    setLetterSpacing(cCtx, -0.05);
    for (let i = detailLines.length - 1; i >= 0; i -= 1) {
      cCtx.fillText(detailLines[i], w / 2, y);
      y -= detailLineH;
    }
    y -= Math.round(layout.detailPx * 0.45);
  }

  // Subtitle
  const subLineH = Math.round(layout.subtitlePx * 1.42);
  cCtx.font = `400 ${layout.subtitlePx}px ${AD_FONT_BODY}`;
  cCtx.fillStyle = 'rgba(226, 232, 240, 0.94)';
  setLetterSpacing(cCtx, -0.15);
  for (let i = subtitleLines.length - 1; i >= 0; i -= 1) {
    cCtx.fillText(subtitleLines[i], w / 2, y);
    y -= subLineH;
  }
  y -= Math.round(layout.titlePx * 0.42);

  // Main Korean title
  const titleLineH = Math.round(layout.titlePx * 1.24);
  cCtx.font = `700 ${layout.titlePx}px ${AD_FONT_DISPLAY}`;
  cCtx.fillStyle = '#F8FAFC';
  cCtx.shadowColor = 'rgba(4, 6, 11, 0.55)';
  cCtx.shadowBlur = Math.max(4, Math.round(layout.titlePx * 0.25));
  setLetterSpacing(cCtx, -0.6);
  for (let i = titleLines.length - 1; i >= 0; i -= 1) {
    cCtx.fillText(titleLines[i], w / 2, y);
    y -= titleLineH;
  }
  cCtx.shadowBlur = 0;
  y -= Math.round(layout.eyebrowPx * 0.85);

  // Eyebrow chapter line
  cCtx.font = `500 ${layout.eyebrowPx}px ${AD_FONT_MONO}`;
  cCtx.fillStyle = 'rgba(125, 211, 252, 0.95)';
  setLetterSpacing(cCtx, 1.2);
  cCtx.fillText(eyebrow, w / 2, y);
  setLetterSpacing(cCtx, 0);
}

function rasterizeTitleCardCache(
  caches: AdOverlayCaches,
  w: number,
  h: number,
  titleCard: NonNullable<AdOverlayFrameData['titleCard']>
): void {
  const tCtx = caches.titleCtx;
  if (!tCtx) return;

  const { layout } = caches;
  tCtx.clearRect(0, 0, w, h);

  // Soft radial center veil so title stands out crisply without hiding the cosmos
  const rOuter = Math.max(w, h) * 0.65;
  const grad = tCtx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, rOuter);
  if (titleCard.kind === 'ending') {
    grad.addColorStop(0, 'rgba(4, 6, 11, 0.72)');
    grad.addColorStop(0.55, 'rgba(4, 6, 11, 0.42)');
    grad.addColorStop(1, 'rgba(4, 6, 11, 0.14)');
  } else {
    grad.addColorStop(0, 'rgba(4, 6, 11, 0.56)');
    grad.addColorStop(0.5, 'rgba(4, 6, 11, 0.24)');
    grad.addColorStop(1, 'rgba(4, 6, 11, 0)');
  }
  tCtx.fillStyle = grad;
  tCtx.fillRect(0, 0, w, h);

  tCtx.textAlign = 'center';
  tCtx.textBaseline = 'middle';

  const centerY = h * (layout.isPortrait ? 0.46 : 0.48);

  // Subtle eyebrow rule line
  const eyebrow =
    titleCard.kind === 'opening' ? 'INTERACTIVE UNIVERSE SIMULATOR' : 'EXPLORE BEYOND HORIZONS';
  tCtx.font = `500 ${layout.heroEyebrowPx}px ${AD_FONT_MONO}`;
  tCtx.fillStyle = 'rgba(125, 211, 252, 0.92)';
  setLetterSpacing(tCtx, layout.isPortrait ? 2.6 : 4.2);
  tCtx.fillText(eyebrow, w / 2, centerY - layout.heroTitlePx * 0.88);

  // Main brand display wordmark
  tCtx.font = `700 ${layout.heroTitlePx}px ${AD_FONT_DISPLAY}`;
  tCtx.fillStyle = '#F8FAFC';
  tCtx.shadowColor = 'rgba(56, 189, 248, 0.24)';
  tCtx.shadowBlur = Math.round(layout.heroTitlePx * 0.35);
  setLetterSpacing(tCtx, -1.2);
  const titleLines = wrapTextLines(tCtx, titleCard.title, layout.maxTextWidth * 1.05, 2);
  const heroLineH = Math.round(layout.heroTitlePx * 1.08);
  const startHeroY = centerY - ((titleLines.length - 1) * heroLineH) / 2;
  for (let i = 0; i < titleLines.length; i += 1) {
    tCtx.fillText(titleLines[i], w / 2, startHeroY + i * heroLineH);
  }
  tCtx.shadowBlur = 0;

  // Hairline accent bar
  const ruleW = Math.round(Math.min(w * 0.22, layout.heroTitlePx * 1.9));
  const ruleY = startHeroY + (titleLines.length - 1) * heroLineH + layout.heroTitlePx * 0.66;
  tCtx.fillStyle = 'rgba(56, 189, 248, 0.72)';
  tCtx.fillRect(Math.round((w - ruleW) / 2), Math.round(ruleY), ruleW, 2);

  // Korean tagline
  tCtx.font = `400 ${layout.heroTaglinePx}px ${AD_FONT_BODY}`;
  tCtx.fillStyle = 'rgba(226, 232, 240, 0.94)';
  setLetterSpacing(tCtx, -0.1);
  const tagLines = wrapTextLines(tCtx, titleCard.taglineKo, layout.maxTextWidth, 2);
  const tagLineH = Math.round(layout.heroTaglinePx * 1.4);
  const tagStartY = ruleY + layout.heroTaglinePx * 1.55;
  for (let i = 0; i < tagLines.length; i += 1) {
    tCtx.fillText(tagLines[i], w / 2, tagStartY + i * tagLineH);
  }

  // Optional custom link (e.g. Vercel URL) in crisp monospace below tagline
  if (titleCard.linkText) {
    const linkPx = Math.max(12, Math.round(layout.heroTaglinePx * (layout.isPortrait ? 0.78 : 0.84)));
    const linkY = tagStartY + (tagLines.length - 1) * tagLineH + Math.round(linkPx * 2.25);
    tCtx.font = `500 ${linkPx}px ${AD_FONT_MONO}`;
    tCtx.fillStyle = 'rgba(125, 211, 252, 0.96)';
    setLetterSpacing(tCtx, 0.8);
    tCtx.fillText(titleCard.linkText, w / 2, linkY, layout.maxTextWidth);
  }
  setLetterSpacing(tCtx, 0);
}

/**
 * Composites cached scrim, captions, opening/ending title card, and smooth dip-to-space veil.
 * Intentionally omits the bottom blue progress bar so downloaded videos look like clean masters.
 */
export function drawAdVideoOverlay(
  ctx: CanvasRenderingContext2D,
  caches: AdOverlayCaches,
  w: number,
  h: number,
  frame: AdOverlayFrameData
): void {
  // 1. Bottom gradient scrim
  ctx.drawImage(caches.scrimCanvas, 0, h - caches.scrimHeight);

  // 2. Smooth dip-to-space veil across major scale/mode changes (beneath titles so branding shines)
  const veilAlpha = Math.max(0, Math.min(1, frame.veilAlpha));
  if (veilAlpha > 0.008) {
    ctx.fillStyle = `rgba(4, 6, 11, ${veilAlpha.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Cached Korean caption (eyebrow + title + subtitle + optional deep-tour detail)
  const capKey = `${frame.sceneNumber}|${frame.totalScenes}|${frame.dynamicNote ?? ''}|${frame.chapterLabel}|${frame.titleKo}|${frame.subtitleKo}|${frame.detailKo ?? ''}`;
  if (capKey !== caches.lastCaptionKey) {
    caches.lastCaptionKey = capKey;
    rasterizeCaptionCache(caches, w, frame);
  }
  const capAlpha = Math.max(0, Math.min(1, frame.captionOpacity));
  if (capAlpha > 0.01) {
    ctx.globalAlpha = capAlpha;
    const shiftY = (1 - capAlpha) * Math.round(caches.layout.subtitlePx * 0.45);
    ctx.drawImage(caches.captionCanvas, 0, Math.round(caches.captionBoxTop + shiftY));
    ctx.globalAlpha = 1;
  }

  // 4. Centered opening/ending Aetherion Cosmos title card
  if (frame.titleCard && frame.titleCard.opacity > 0.01) {
    const titleKey = `${frame.titleCard.kind}|${frame.titleCard.title}|${frame.titleCard.taglineKo}|${frame.titleCard.linkText ?? ''}`;
    if (titleKey !== caches.lastTitleKey) {
      caches.lastTitleKey = titleKey;
      rasterizeTitleCardCache(caches, w, h, frame.titleCard);
    }
    ctx.globalAlpha = Math.max(0, Math.min(1, frame.titleCard.opacity));
    ctx.drawImage(caches.titleCanvas, 0, 0);
    ctx.globalAlpha = 1;
  }
}
