import * as THREE from 'three';
import { PlanetType } from '../types/universe';

export const MAX_VERTEX_LENSES = 8;

const HAS_BAND_GLSL = `
  bool hasBand(float mask, float bitVal) {
    return mod(floor(mask / bitVal + 0.001), 2.0) >= 1.0;
  }
  float countBands(float mask) {
    float c = 0.0;
    if (hasBand(mask, 1.0)) c += 1.0;
    if (hasBand(mask, 2.0)) c += 1.0;
    if (hasBand(mask, 4.0)) c += 1.0;
    if (hasBand(mask, 8.0)) c += 1.0;
    if (hasBand(mask, 16.0)) c += 1.0;
    if (hasBand(mask, 32.0)) c += 1.0;
    return max(1.0, c);
  }
`;

const GR_VERTEX_LENS_GLSL = `
  uniform float uGravLensEnabled;
  uniform int uGravLensCount;
  uniform vec4 uGravLenses[${MAX_VERTEX_LENSES}];
  uniform vec4 uGravLensParams[${MAX_VERTEX_LENSES}];

  void applyGravitationalLensViewPos(inout vec4 mvPos, out float lensMag, float treatAsInfinity) {
    lensMag = 1.0;
    if (uGravLensEnabled < 0.5 || uGravLensCount <= 0) return;
    float ds = -mvPos.z;
    if (ds <= 0.15) return;

    vec2 beta = mvPos.xy / ds;
    vec2 theta = beta;

    for (int i = 0; i < ${MAX_VERTEX_LENSES}; i++) {
      if (i >= uGravLensCount) break;
      vec4 lens = uGravLenses[i];
      vec4 params = uGravLensParams[i];
      float dl = params.x;
      float galR = max(0.5, params.z);
      float thetaE = lens.w;
      if (thetaE <= 0.0001 || dl <= galR * 1.45) continue;

      float wDist = 1.0;
      if (treatAsInfinity < 0.5) {
        // Strict GR causality: NEVER bend foreground objects, the lens itself, or stars in the same host halo
        vec3 sep3 = mvPos.xyz - lens.xyz;
        float selfRad = galR * 1.45;
        if (dot(sep3, sep3) < selfRad * selfRad) continue;
        float selfGuard = smoothstep(dl + galR * 1.15, dl + galR * 2.85, ds);
        if (selfGuard <= 0.001) continue;
        // Exact thin-lens distance ratio D_LS / D_S
        wDist = clamp((ds - dl) / max(0.01, ds), 0.0, 1.0) * selfGuard;
      }

      float thetaE2 = thetaE * thetaE * wDist;
      vec2 lensAng = lens.xy / dl;
      vec2 d = theta - lensAng;
      float b2 = dot(d, d);
      float thetaCore = max(thetaE * 0.18, min(params.y, thetaE * 0.65));
      float maxReach = max(thetaE * 4.8, thetaCore * 3.6);

      if (b2 < maxReach * maxReach) {
        float b = sqrt(max(b2, 1e-9));
        float taper = smoothstep(maxReach, thetaE * 1.25, b);
        float alpha = (thetaE2 / (b2 + thetaCore * thetaCore)) * taper;
        theta += d * alpha;
        // Conservative magnification cap to avoid blown-out artifacts
        lensMag += smoothstep(thetaE * 2.2, thetaE * 0.3, b) * 0.28 * wDist * taper;
      }
    }

    mvPos.xy = theta * ds;
  }
`;

export function createSharedGravLensUniformArray(): THREE.Vector4[] {
  const arr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_VERTEX_LENSES; i += 1) {
    arr.push(new THREE.Vector4(0, 0, -100, 0));
  }
  return arr;
}

const BLACKBODY_GLSL = `
  vec3 blackbodyColor(float tempK) {
    float t = clamp(tempK, 700.0, 45000.0);
    // Extended chroma-rich Planckian ramp: deep crimson (700K) -> orange -> gold -> white -> sapphire -> blue-violet (45000K)
    vec3 c0 = vec3(0.48, 0.04, 0.09);  // 700K deep crimson
    vec3 c1 = vec3(0.72, 0.09, 0.10);  // 1450K ruby brown dwarf
    vec3 c2 = vec3(0.91, 0.16, 0.09);  // 2300K scarlet
    vec3 c3 = vec3(1.00, 0.24, 0.11);  // 3050K M-dwarf red-orange
    vec3 c4 = vec3(1.00, 0.42, 0.14);  // 3750K deep orange
    vec3 c5 = vec3(1.00, 0.64, 0.24);  // 4600K K-dwarf amber
    vec3 c6 = vec3(1.00, 0.84, 0.48);  // 5750K G-dwarf gold
    vec3 c7 = vec3(0.98, 0.96, 0.89);  // 6800K F-type warm white
    vec3 c8 = vec3(0.78, 0.88, 1.00);  // 8500K A-type ice blue
    vec3 c9 = vec3(0.53, 0.71, 1.00);  // 12500K B-type sky blue
    vec3 c10 = vec3(0.36, 0.55, 1.00); // 19500K B-type electric sapphire
    vec3 c11 = vec3(0.36, 0.35, 1.00); // 29000K deep indigo-blue
    vec3 c12 = vec3(0.48, 0.30, 1.00); // 38000K O-type blue-violet
    vec3 c13 = vec3(0.57, 0.31, 1.00); // 45000K UV-rich violet

    if (t < 1450.0) return mix(c0, c1, smoothstep(700.0, 1450.0, t));
    if (t < 2300.0) return mix(c1, c2, smoothstep(1450.0, 2300.0, t));
    if (t < 3050.0) return mix(c2, c3, smoothstep(2300.0, 3050.0, t));
    if (t < 3750.0) return mix(c3, c4, smoothstep(3050.0, 3750.0, t));
    if (t < 4600.0) return mix(c4, c5, smoothstep(3750.0, 4600.0, t));
    if (t < 5750.0) return mix(c5, c6, smoothstep(4600.0, 5750.0, t));
    if (t < 6800.0) return mix(c6, c7, smoothstep(5750.0, 6800.0, t));
    if (t < 8500.0) return mix(c7, c8, smoothstep(6800.0, 8500.0, t));
    if (t < 12500.0) return mix(c8, c9, smoothstep(8500.0, 12500.0, t));
    if (t < 19500.0) return mix(c9, c10, smoothstep(12500.0, 19500.0, t));
    if (t < 29000.0) return mix(c10, c11, smoothstep(19500.0, 29000.0, t));
    if (t < 38000.0) return mix(c11, c12, smoothstep(29000.0, 38000.0, t));
    return mix(c12, c13, smoothstep(38000.0, 45000.0, t));
  }
`;

const STELLAR_LUM_GLSL = `
  // Compressed physical optical luminosity factor: dims abundant M/BD dwarfs so O/B/A/F define crisp structure
  float opticalLumFactor(float tempK, float kindFlag) {
    if (kindFlag >= 1.5 && kindFlag < 2.5) return 2.5;
    if (kindFlag >= 2.5 && kindFlag < 3.5) return 1.55;
    if (kindFlag >= 3.5 && kindFlag < 4.5) return 0.16;
    if (kindFlag >= 4.5) return 1.3;
    float t = clamp(tempK, 700.0, 45000.0);
    if (t < 2300.0) return mix(0.11, 0.20, smoothstep(700.0, 2300.0, t));
    if (t < 3700.0) return mix(0.20, 0.36, smoothstep(2300.0, 3700.0, t));
    if (t < 5200.0) return mix(0.36, 0.64, smoothstep(3700.0, 5200.0, t));
    if (t < 6000.0) return mix(0.64, 0.88, smoothstep(5200.0, 6000.0, t));
    if (t < 7500.0) return mix(0.88, 1.16, smoothstep(6000.0, 7500.0, t));
    if (t < 10000.0) return mix(1.16, 1.52, smoothstep(7500.0, 10000.0, t));
    if (t < 28000.0) return mix(1.52, 1.92, smoothstep(10000.0, 28000.0, t));
    return mix(1.92, 2.25, smoothstep(28000.0, 45000.0, t));
  }

  // Numerically stable Planck blackbody spectral radiance B_lambda(T) normalized for shader dynamic range
  float planckRelative(float tempK, float lambdaUm) {
    float t = max(500.0, tempK);
    float x = clamp(14388.0 / (lambdaUm * t), 0.05, 50.0);
    float denom = x < 0.12 ? x : (exp(x) - 1.0);
    return 1.0 / max(1e-5, denom);
  }
`;

const MULTI_BAND_STAR_FRAG_FN = `
  ${BLACKBODY_GLSL}
  ${STELLAR_LUM_GLSL}

  vec3 irHeatMap(float v) {
    float t = clamp(v, 0.0, 1.0);
    vec3 c0 = vec3(0.20, 0.02, 0.04);
    vec3 c1 = vec3(0.82, 0.12, 0.04);
    vec3 c2 = vec3(1.00, 0.56, 0.08);
    vec3 c3 = vec3(1.00, 0.96, 0.72);
    if (t < 0.35) return mix(c0, c1, t / 0.35);
    if (t < 0.72) return mix(c1, c2, (t - 0.35) / 0.37);
    return mix(c2, c3, (t - 0.72) / 0.28);
  }

  vec3 uvHeatMap(float v) {
    float t = clamp(v, 0.0, 1.0);
    vec3 c0 = vec3(0.08, 0.03, 0.30);
    vec3 c1 = vec3(0.32, 0.18, 0.98);
    vec3 c2 = vec3(0.28, 0.78, 1.00);
    vec3 c3 = vec3(0.92, 0.98, 1.00);
    if (t < 0.38) return mix(c0, c1, t / 0.38);
    if (t < 0.76) return mix(c1, c2, (t - 0.38) / 0.38);
    return mix(c2, c3, (t - 0.76) / 0.24);
  }

  vec3 xrayHeatMap(float v) {
    float t = clamp(v, 0.0, 1.0);
    vec3 c0 = vec3(0.03, 0.12, 0.42);
    vec3 c1 = vec3(0.08, 0.62, 1.00);
    vec3 c2 = vec3(0.84, 0.98, 1.00);
    return t < 0.55 ? mix(c0, c1, t / 0.55) : mix(c1, c2, (t - 0.55) / 0.45);
  }

  vec3 radioHeatMap(float v) {
    float t = clamp(v, 0.0, 1.0);
    vec3 c0 = vec3(0.02, 0.22, 0.20);
    vec3 c1 = vec3(0.04, 0.88, 0.64);
    vec3 c2 = vec3(0.98, 0.26, 0.72);
    return t < 0.55 ? mix(c0, c1, t / 0.55) : mix(c1, c2, (t - 0.55) / 0.45);
  }

  vec3 gammaHeatMap(float v) {
    float t = clamp(v, 0.0, 1.0);
    vec3 c0 = vec3(0.24, 0.02, 0.36);
    vec3 c1 = vec3(0.94, 0.18, 0.88);
    vec3 c2 = vec3(1.00, 0.92, 1.00);
    return t < 0.5 ? mix(c0, c1, t / 0.5) : mix(c1, c2, (t - 0.5) / 0.5);
  }

  vec4 evaluateStarSpectrum(
    vec2 uv,
    vec3 baseColor,
    float temp,
    float kindFlag,
    float gasWeight,
    float baseOpacity,
    float depthFade,
    float redshift,
    float brightness,
    float wavelengthMask,
    float falseColorMode,
    float diffractionSpikes,
    float spikeStrength,
    float haloScale,
    vec2 surfaceSplat
  ) {
    float r2 = dot(uv, uv) * 4.0;
    if (r2 > 1.0) discard;

    float core;
    float halo;
    float splatGain = 1.0;
    if (surfaceSplat.x > 0.5) {
      // Pixel-space energy-conserving Gaussian splat (eliminates sub-pixel flickering without fat seed-like disks)
      vec2 pPx = uv * surfaceSplat.x;
      float sigma = max(0.60, surfaceSplat.y);
      float dist2Px = dot(pPx, pPx);
      float boxR = surfaceSplat.x * 0.49;
      float edgeWin = 1.0 - smoothstep(boxR * 0.62, boxR, sqrt(dist2Px));
      core = exp(-0.5 * dist2Px / (sigma * sigma)) * edgeWin;
      halo = exp(-dist2Px / (sigma * sigma * 4.2)) * 0.14 * haloScale * edgeWin;
      splatGain = clamp(0.48 / pow(sigma / 0.60, 0.55), 0.30, 0.50);
    } else {
      // Tight pinpoint profile with photographic optical halo & crisp diffraction spikes
      core = exp(-r2 * mix(22.0, 14.0, haloScale));
      halo = exp(-r2 * 4.4) * 0.32 * haloScale;
    }

    float spikes = 0.0;
    if (diffractionSpikes > 0.5 && spikeStrength > 0.01) {
      vec2 a = abs(uv);
      float sx = exp(-a.y * 48.0) * exp(-a.x * 5.8);
      float sy = exp(-a.x * 48.0) * exp(-a.y * 5.8);
      spikes = (sx + sy) * 0.72 * spikeStrength * mix(0.45, 1.0, haloScale);
    }

    // Keep alpha strictly shape-only (no depthFade here) to prevent quadratic dimming under AdditiveBlending
    float shapeMask = (core + halo + spikes) * baseOpacity * splatGain;

    vec3 spectralCol = temp > 10.0 ? mix(baseColor, blackbodyColor(temp), 0.78) : baseColor;
    vec3 baseCol = mix(
      spectralCol,
      vec3(spectralCol.r * 1.16, spectralCol.g * 0.70, spectralCol.b * 0.46),
      clamp(redshift * 0.35, 0.0, 0.65)
    );

    bool isYoung = kindFlag > 0.5 && kindFlag < 1.5;
    bool isSN = kindFlag > 1.5 && kindFlag < 2.5;
    bool isNS = kindFlag > 2.5 && kindFlag < 3.5;
    bool isStellarBH = kindFlag > 3.5 && kindFlag < 4.5;
    bool isCoreBH = kindFlag >= 4.5;
    bool isCompactHE = isSN || isNS || isStellarBH || isCoreBH;
    bool useFalse = falseColorMode > 0.5;
    float effT = max(700.0, temp);

    // Compute Planck IR/UV spectral flux ratios ONLY when IR or UV bands are enabled (saves 3 exp() + 2 log() per pixel in optical mode)
    float irExcess = 0.0;
    float uvExcess = 0.0;
    bool needIR = hasBand(wavelengthMask, 2.0);
    bool needUV = hasBand(wavelengthMask, 4.0);
    if (needIR || needUV) {
      float fOpt = max(1e-6, planckRelative(effT, 0.55));
      if (needIR) {
        float fIR = planckRelative(effT, 2.20);
        irExcess = clamp(log(1.0 + (fIR / fOpt) * 0.85) / 3.4, 0.0, 1.0);
      }
      if (needUV) {
        float fUV = planckRelative(effT, 0.16);
        uvExcess = clamp(log(1.0 + (fUV / fOpt) * 2.2) / 3.0, 0.0, 1.0);
      }
    }

    vec3 accumCol = vec3(0.0);
    float accumAlpha = 0.0;

    // 1. Optical (0.4 - 0.7 um): realistic flux hierarchy so hot O/B/A/F stars prevent M/K dwarfs from turning galaxies solid orange
    if (hasBand(wavelengthMask, 1.0)) {
      float optLum = opticalLumFactor(effT, kindFlag);
      float optWeight = isStellarBH ? 0.18 : clamp(pow(optLum, 1.38) * 1.18, 0.08, 4.2);
      vec3 optCol = isStellarBH ? vec3(0.28, 0.34, 0.46) : baseCol;
      accumCol += optCol * optWeight;
      accumAlpha += shapeMask * (isStellarBH ? 0.28 : clamp(0.18 + optLum * 0.56, 0.14, 1.15));
    }

    // 2. Infrared (2.2 um K-band): Planck IR excess + dusty YSOs (BD & M dwarfs dominate; hot O/B fade yet stay visible)
    if (needIR) {
      float coolBoost = 1.0 - smoothstep(4200.0, 11500.0, effT);
      float irSignal = isStellarBH
        ? 0.08
        : clamp(irExcess * 0.85 + coolBoost * 0.34 + (isYoung ? 0.32 : 0.0) + gasWeight * 0.14 + (isSN ? 0.42 : 0.0), 0.05, 1.0);
      float irW = isStellarBH ? 0.22 : (effT > 9500.0 && !isYoung && !isSN ? 0.26 + irSignal * 0.42 : 0.32 + irSignal * 1.52);
      vec3 irCol = useFalse ? irHeatMap(irSignal) : vec3(0.34 + irSignal * 0.66);
      accumCol += irCol * irW;
      accumAlpha += shapeMask * clamp(irW, 0.22, 1.2);
    }

    // 3. Ultraviolet (0.16 um FUV): O/B/WD/SN blaze; cool M/K/BD dim strongly yet keep a readable minimum glow
    if (needUV) {
      float hotFactor = smoothstep(4800.0, 14000.0, effT);
      float uvSignal = isCompactHE
        ? (isSN ? 1.0 : isNS ? 0.94 : isCoreBH ? 0.76 : 0.18)
        : clamp(uvExcess * 0.78 + hotFactor * 0.46 + (isYoung ? 0.24 : 0.0), 0.05, 1.0);
      float uvW = (effT < 4800.0 && !isCompactHE)
        ? 0.22 + uvSignal * 0.14
        : (0.24 + uvSignal * (0.64 + 1.32 * hotFactor));
      vec3 uvCol = useFalse ? uvHeatMap(uvSignal) : vec3(0.30 + uvSignal * 0.70);
      accumCol += uvCol * uvW;
      accumAlpha += shapeMask * clamp(uvW, 0.20, 1.2);
    }

    // 4. X-ray (0.5 - 10 keV): Bremsstrahlung / accretion / pulsar / SN shock dominate; regular stars retain faint corona floor
    if (hasBand(wavelengthMask, 8.0)) {
      float xSignal = isCompactHE
        ? (isSN ? 1.0 : isNS ? 0.95 : isCoreBH ? 0.92 : 0.84)
        : clamp(pow(clamp(effT / 45000.0, 0.0, 1.0), 2.8) * 0.56, 0.05, 0.56);
      float xW = isCompactHE ? 2.25 : (0.22 + xSignal * 0.52);
      vec3 xCol = useFalse ? xrayHeatMap(xSignal) : vec3(0.30 + xSignal * 0.70);
      accumCol += xCol * xW;
      accumAlpha += shapeMask * clamp(xW, 0.20, 1.25);
    }

    // 5. Radio (21 cm / Synchrotron): ionized gas, star-forming regions, pulsars, and jets dominate; quiet stars stay visible
    if (hasBand(wavelengthMask, 16.0)) {
      float rSignal = clamp(
        gasWeight * 0.58 + (isYoung ? 0.44 : 0.0) + (isNS ? 0.78 : 0.0) + (isCoreBH || isStellarBH ? 0.68 : 0.0) + (isSN ? 0.90 : 0.0),
        0.05,
        1.0
      );
      float rW = 0.24 + rSignal * 1.38;
      vec3 rCol = useFalse ? radioHeatMap(rSignal) : vec3(0.32 + rSignal * 0.68);
      accumCol += rCol * rW;
      accumAlpha += shapeMask * clamp(rW, 0.22, 1.2);
    }

    // 6. Gamma (>100 MeV): Non-thermal compact sources blaze brightest; normal stars preserve a faint minimum floor
    if (hasBand(wavelengthMask, 32.0)) {
      float gSignal = isSN ? 1.0 : isNS ? 0.94 : isCoreBH ? 0.90 : isStellarBH ? 0.78 : 0.05;
      float gW = isCompactHE ? 2.45 : 0.20;
      vec3 gCol = useFalse ? gammaHeatMap(gSignal) : vec3(0.28 + gSignal * 0.72);
      accumCol += gCol * gW;
      accumAlpha += shapeMask * clamp(gW, 0.18, 1.25);
    }

    float bandCount = countBands(wavelengthMask);
    float normScale = 1.0 / pow(bandCount, 0.52);
    vec3 finalCol = accumCol * normScale;
    float finalAlpha = clamp(accumAlpha * normScale, 0.0, 1.0);

    // Hue-preserving gentle HDR roll-off preserves deep red through blue-violet chroma without orange clipping or white-out
    float luma = dot(finalCol, vec3(0.299, 0.587, 0.114));
    vec3 vivid = max(vec3(0.0), mix(vec3(luma), finalCol, 1.10));
    float peak = max(max(vivid.r, vivid.g), vivid.b);
    float compressedPeak = peak / (1.0 + peak * 0.08);
    vec3 softCompressed = peak > 0.001 ? vivid * (compressedPeak / peak) : vivid;
    float hdrGain = depthFade * (brightness * 0.92 + core * 0.88 + spikes * 0.62);
    return vec4(softCompressed * hdrGain, finalAlpha);
  }
`;

export function createCosmicParticleMaterial(baseSize: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: 1.0 },
      uBaseSize: { value: baseSize },
      uOpacity: { value: 0.94 },
      uRedshift: { value: 0.0 },
      uBrightness: { value: 3.45 },
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
      uSurfaceSkyMode: { value: 0.0 },
      uDiffractionSpikes: { value: 1.0 },
      uHaloScale: { value: 1.0 },
      uGravLensEnabled: { value: 1.0 },
      uGravLensCount: { value: 0 },
      uGravLenses: { value: createSharedGravLensUniformArray() },
      uGravLensParams: { value: createSharedGravLensUniformArray() },
      uIsSkyLayer: { value: 0.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aTemp;
      attribute vec3 aFlags;

      varying vec3 vColor;
      varying float vDepthFade;
      varying float vTemp;
      varying vec3 vFlags;
      varying float vSpikeStrength;
      varying vec2 vSurfaceSplat;

      uniform float uPixelRatio;
      uniform float uBaseSize;
      uniform float uWavelengthMask;
      uniform float uSurfaceSkyMode;

      uniform float uIsSkyLayer;

      ${HAS_BAND_GLSL}
      ${STELLAR_LUM_GLSL}
      ${GR_VERTEX_LENS_GLSL}

      void main() {
        vColor = color;
        vTemp = aTemp;
        vFlags = aFlags;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float lensMag = 1.0;
        applyGravitationalLensViewPos(mvPosition, lensMag, uIsSkyLayer);
        float dist = max(0.08, -mvPosition.z);

        bool isYoung = aFlags.x > 0.5 && aFlags.x < 1.5;
        bool isSN = aFlags.x > 1.5 && aFlags.x < 2.5;
        bool isNS = aFlags.x > 2.5 && aFlags.x < 3.5;
        bool isStellarBH = aFlags.x > 3.5 && aFlags.x < 4.5;
        bool isCoreBH = aFlags.x >= 4.5;
        bool isBD = aTemp > 10.0 && aTemp < 2300.0;
        bool isCoolM = aTemp >= 2300.0 && aTemp < 3700.0;
        bool isGalMember = aFlags.y > 0.4 && aFlags.y < 0.9;

        float lumScale = opticalLumFactor(aTemp, aFlags.x);
        float waveBoost = 0.0;
        if (hasBand(uWavelengthMask, 1.0)) {
          waveBoost = max(waveBoost, isStellarBH ? 0.46 : clamp(0.42 + lumScale * 0.48, 0.42, 1.48));
        }
        if (hasBand(uWavelengthMask, 2.0)) {
          waveBoost = max(waveBoost, isBD ? 1.55 : isCoolM ? 1.28 : isYoung ? 1.35 : (aTemp < 5200.0 && aTemp > 100.0 ? 1.08 : 0.62));
        }
        if (hasBand(uWavelengthMask, 4.0)) {
          waveBoost = max(waveBoost, (aTemp > 7500.0 || isYoung || isSN) ? 1.52 : (isBD || isCoolM) ? 0.38 : 0.58);
        }
        if (hasBand(uWavelengthMask, 8.0)) {
          waveBoost = max(waveBoost, (isSN || isNS || isStellarBH || isCoreBH) ? 1.95 : 0.44);
        }
        if (hasBand(uWavelengthMask, 16.0)) {
          waveBoost = max(waveBoost, isYoung ? 1.42 : 0.58 + aFlags.y * 0.55);
        }
        if (hasBand(uWavelengthMask, 32.0)) {
          waveBoost = max(waveBoost, (isSN || isNS || isStellarBH || isCoreBH) ? 2.15 : 0.38);
        }

        waveBoost = max(0.36, waveBoost);

        // Exact 1:1 pinpoint parity + energy-conserving sub-pixel AA (stops <1px rotation twinkling)
        float closeZoom = smoothstep(4.5, 0.35, dist);
        float scaleNum = mix(20.0, 38.0, closeZoom);
        float clampedSize = min(aSize, isSN ? 2.0 : isCoreBH ? 1.45 : 1.55);
        float pointSize = clampedSize * waveBoost * uBaseSize * uPixelRatio * (scaleNum / dist);
        float minPt = 1.75 * uPixelRatio;
        float maxPt = mix(isSN ? 6.2 : isCoreBH ? 4.0 : 3.4, 7.6, closeZoom);
        float rawPt = clamp(pointSize, 0.55 * uPixelRatio, maxPt);
        float finalPt = clamp(pointSize, minPt, maxPt);
        float subPxCov = clamp((rawPt * rawPt) / max(0.01, finalPt * finalPt), 0.22, 1.0);

        float surfaceFlux = 1.0;
        vSurfaceSplat = vec2(0.0);
        if (uSurfaceSkyMode > 0.5) {
          float lumWeight = clamp(0.36 + lumScale * 0.78, 0.22, 2.25);
          float dprSafe = clamp(uPixelRatio, 1.0, 1.35);
          float sigmaPx;
          if (uIsSkyLayer > 0.5) {
            // Distant background sky layer: delicate sub-pixel Gaussian splat (no flicker, no fogging)
            surfaceFlux = clamp(0.055 + lumWeight * 0.048, 0.04, 0.14);
            sigmaPx = 0.56 * dprSafe;
          } else {
            // Real foreground stars: crisp pinpoint contrast with energy-conserving splat
            surfaceFlux = clamp(pow(11.0 / max(0.35, dist), 0.96) * lumWeight * 0.78, 0.05, 1.65);
            sigmaPx = clamp(0.56 + (surfaceFlux - 0.05) * 0.20, 0.56, 0.96) * dprSafe;
          }
          float boxPx = clamp(sigmaPx * 4.4, 2.6, 5.0);
          finalPt = boxPx;
          subPxCov = 1.0;
          vSurfaceSplat = vec2(boxPx, sigmaPx);
          vSpikeStrength = 0.0;
        } else {
          vSpikeStrength = smoothstep(3.2, 7.4, finalPt) * (aTemp > 6800.0 || isSN ? 0.78 : 0.14);
        }

        float galParity = isGalMember ? mix(0.86, 0.68, smoothstep(8.0, 95.0, dist)) : 1.0;

        gl_PointSize = finalPt;
        vDepthFade = clamp(1.08 - dist / 18000.0, 0.48, 1.0) * subPxCov * lensMag * surfaceFlux * galParity * (1.0 - clamp(aFlags.z, 0.0, 1.0));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vDepthFade;
      varying float vTemp;
      varying vec3 vFlags;
      varying float vSpikeStrength;
      varying vec2 vSurfaceSplat;

      uniform float uOpacity;
      uniform float uRedshift;
      uniform float uBrightness;
      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      uniform float uDiffractionSpikes;
      uniform float uHaloScale;

      ${HAS_BAND_GLSL}
      ${MULTI_BAND_STAR_FRAG_FN}

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        // Derive physical gasWeight instead of blindly reusing membership flag (avoids IR/Radio CPU star spikes)
        float physGasW = (vFlags.x >= 4.5 || (vFlags.x > 0.5 && vFlags.x < 1.5))
          ? 0.62
          : (vFlags.y > 0.45 ? 0.24 : 0.10);
        gl_FragColor = evaluateStarSpectrum(
          uv,
          vColor,
          vTemp,
          vFlags.x,
          physGasW,
          uOpacity,
          vDepthFade,
          uRedshift,
          uBrightness,
          uWavelengthMask,
          uFalseColorMode,
          uDiffractionSpikes,
          vSpikeStrength,
          uHaloScale,
          vSurfaceSplat
        );
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}

/**
 * Packed GPU Hybrid Procedural Starfield Material (35 bytes/vertex -> 2,000,000+ GPU stars):
 * position: [rLocal, baseAngle, yLocal] (Float32 vec3)
 * color: [r, g, b] (Uint8 normalized vec3)
 * aGalOrbit: [galIdx, omegaScale, temp, size] (Float32 vec4)
 * aProps: [gasWeight, kindFlag/10.0, isDisk (0|1), hidden (0|1)] (Uint8 normalized vec4)
 */
export function createGpuGalaxyStarsMaterial(texSize: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uGalTexA: { value: null },
      uGalTexB: { value: null },
      uGalTexC: { value: null },
      uGalTexD: { value: null },
      uTexSize: { value: texSize },
      uPixelRatio: { value: 1.0 },
      uOpacity: { value: 0.94 },
      uRedshift: { value: 0.0 },
      uBrightness: { value: 3.45 },
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
      uSurfaceSkyMode: { value: 0.0 },
      uHostGalIdx: { value: -1.0 },
      uDiffractionSpikes: { value: 1.0 },
      uHaloScale: { value: 1.0 },
      uGravLensEnabled: { value: 1.0 },
      uGravLensCount: { value: 0 },
      uGravLenses: { value: createSharedGravLensUniformArray() },
      uGravLensParams: { value: createSharedGravLensUniformArray() },
    },
    vertexShader: `
      // position encodes [rLocal, baseAngle, yLocal]
      // aGalOrbit: [galIdx, omegaScale, temp, size]
      attribute vec4 aGalOrbit;
      // aProps (Uint8 normalized): [gasWeight, kindFlag / 10.0, isDisk, hidden]
      attribute vec4 aProps;

      uniform sampler2D uGalTexA;
      uniform sampler2D uGalTexB;
      uniform sampler2D uGalTexC;
      uniform sampler2D uGalTexD;
      uniform float uTexSize;
      uniform float uPixelRatio;
      uniform float uWavelengthMask;
      uniform float uSurfaceSkyMode;
      uniform float uHostGalIdx;

      varying vec3 vColor;
      varying float vDepthFade;
      varying float vTemp;
      varying float vGasWeight;
      varying float vKindFlag;
      varying float vSpikeStrength;
      varying vec2 vSurfaceSplat;

      ${HAS_BAND_GLSL}
      ${BLACKBODY_GLSL}
      ${STELLAR_LUM_GLSL}
      ${GR_VERTEX_LENS_GLSL}

      void main() {
        float galIdx = aGalOrbit.x;
        bool isFreeWorld = galIdx < -1.5;
        if ((!isFreeWorld && galIdx < -0.5) || aProps.w > 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        float baseTemp = aGalOrbit.z;
        float starSize = aGalOrbit.w;
        float kindFlag = floor(aProps.y * 10.0 + 0.2);

        if (isFreeWorld) {
          // Shared free-world branch inside the SAME unified GPU shader for dragged/unbound edited stars
          vec4 mvFree = viewMatrix * vec4(position, 1.0);
          float freeLensMag = 1.0;
          applyGravitationalLensViewPos(mvFree, freeLensMag, 0.0);
          float freeDist = max(0.08, -mvFree.z);
          float freeClose = smoothstep(4.5, 0.35, freeDist);
          float freePtRaw = starSize * uPixelRatio * (mix(20.0, 38.0, freeClose) / freeDist);
          float freeMinPt = 1.75 * uPixelRatio;
          float freeMaxPt = mix(3.4, 7.6, freeClose);
          float freeRaw = clamp(freePtRaw, 0.55 * uPixelRatio, freeMaxPt);
          float freeFinal = clamp(freePtRaw, freeMinPt, freeMaxPt);
          float freeCov = clamp((freeRaw * freeRaw) / max(0.01, freeFinal * freeFinal), 0.22, 1.0);

          vColor = baseTemp > 10.0 ? mix(color, blackbodyColor(baseTemp), 0.72) : color;
          vTemp = baseTemp;
          vGasWeight = aProps.x;
          vKindFlag = kindFlag;
          vSpikeStrength = smoothstep(3.2, 7.4, freeFinal) * (baseTemp > 6800.0 ? 0.74 : 0.12);
          vSurfaceSplat = vec2(0.0);
          gl_PointSize = freeFinal;
          vDepthFade = clamp(1.08 - freeDist / 18000.0, 0.48, 1.0) * freeCov * freeLensMag;
          gl_Position = projectionMatrix * mvFree;
          return;
        }

        float rLocal = position.x;
        float baseAngle = position.y;
        float yLocal = position.z;
        float omegaScale = aGalOrbit.y;
        float compCode = aProps.z; // 0.0=bulge/elliptical, 0.33=halo, 0.66=globular, 1.0=disk
        float isDisk = compCode >= 0.83 ? 1.0 : 0.0;
        bool isHalo = compCode >= 0.17 && compCode < 0.5;
        bool isGlobular = compCode >= 0.5 && compCode < 0.83;

        float col = mod(galIdx, uTexSize);
        float row = floor(galIdx / uTexSize);
        vec2 gUv = vec2((col + 0.5) / uTexSize, (row + 0.5) / uTexSize);

        vec4 gPosR = texture2D(uGalTexA, gUv);
        vec4 gSpinPhase = texture2D(uGalTexB, gUv);
        vec4 gTidal = texture2D(uGalTexC, gUv);
        vec4 gMorph = texture2D(uGalTexD, gUv);

        float gRadius = max(0.9, gPosR.w);
        float spinPhase = gSpinPhase.w;
        float tidalHeat = gTidal.w;
        float gType = gMorph.x;
        float numArms = max(2.0, gMorph.y);
        float pitch = max(0.5, gMorph.z);
        float packedMW = gMorph.w;
        float ageNorm = clamp(floor(packedMW * 0.5) / 255.0, 0.0, 1.0);
        float mergerProg = clamp(packedMW - floor(packedMW * 0.5) * 2.0, 0.0, 1.0);

        bool isSpiralDisk = gType < 0.65;
        bool isFlocculent = abs(gType - 0.25) < 0.1;
        bool isBarred = abs(gType - 0.5) < 0.1;

        vec3 spinN = normalize(gSpinPhase.xyz + vec3(0.0, 0.0001, 0.0));
        vec3 refAxis = abs(spinN.x) < 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 basisU = normalize(cross(refAxis, spinN));
        vec3 basisV = cross(spinN, basisU);

        float thetaOrb = baseAngle + spinPhase * omegaScale;
        float thetaEff = thetaOrb;
        float rEff = rLocal;
        float yEff = yLocal;
        float crestBoost = 0.0;
        float interArmDim = 1.0;

        // High-Contrast Trailing Lin-Shu Multi-Arm + Outer Feathered Spur + C1 Continuous Bar
        if (isDisk > 0.5 && isSpiralDisk) {
          float rNorm = rLocal / gRadius;
          float baseCoh = isFlocculent ? 0.86 : isBarred ? 0.94 : 1.0;
          float coherence =
            baseCoh *
            max(0.08, 1.0 - tidalHeat * 0.65) *
            max(0.05, 1.0 - mergerProg * 0.82);

          float phiPattern = 0.82 * spinPhase;
          float thetaRot = thetaOrb - phiPattern;

          float rCore = 0.14;
          float uLog = 0.0;
          if (isBarred) {
            float rBarRef = 0.34;
            float uRaw = 0.5 * log((rNorm * rNorm + rCore * rCore) / (rBarRef * rBarRef + rCore * rCore));
            float s = 5.0 * uRaw;
            uLog = s > 20.0 ? uRaw : log(1.0 + exp(s)) / 5.0;
          } else {
            float rRef = 0.30;
            uLog = 0.5 * log((rNorm * rNorm + rCore * rCore) / (rRef * rRef + rCore * rCore));
          }

          float armPhase = numArms * (thetaRot + pitch * uLog);

          float barPull = 0.0;
          float barStretch = 1.0;
          float barCrest = 0.0;
          float armBlend = 1.0;
          if (isBarred) {
            float barStrength = 0.56;
            float barEndFade = 1.0 - smoothstep(0.16, 0.46, rNorm);
            float bulgeCoreRound = smoothstep(0.03, 0.18, rNorm);
            float barEnv = barEndFade * bulgeCoreRound;
            float barPhase = 2.0 * thetaRot;
            barPull = -0.26 * barStrength * sin(barPhase) * barEnv * coherence;
            barStretch = 1.0 + 0.24 * barStrength * cos(barPhase) * barEnv;
            barCrest = pow(max(0.0, cos(barPhase)), 2.0) * barEndFade;
            armBlend = smoothstep(0.14, 0.46, rNorm);
          }

          float armAmp = isFlocculent ? 0.44 : 0.52;
          float dThetaMain = -(armAmp / numArms) * sin(armPhase) * coherence * armBlend;
          float mainCrest = pow(max(0.0, 0.5 + 0.5 * cos(armPhase)), 2.2) * armBlend;

          float spurFreq = numArms * 2.0 + 1.0;
          float spurPhase = spurFreq * (thetaRot + pitch * 1.18 * uLog) + sin(rNorm * 5.2) * 0.28;
          float spurGain = isFlocculent ? 0.32 : 0.20;
          float spurEnv = smoothstep(0.26, 0.68, rNorm) * (1.0 - mainCrest * 0.58) * armBlend;
          float dThetaSpur = -(spurGain / spurFreq) * sin(spurPhase) * coherence * spurEnv;
          float spurCrest = pow(max(0.0, 0.5 + 0.5 * cos(spurPhase)), 2.8) * (spurGain * 1.25) * spurEnv;

          float radialBunch =
            1.0 - (0.048 * cos(armPhase) * armBlend + 0.022 * cos(spurPhase) * spurEnv) * coherence;

          thetaEff = thetaOrb + barPull + dThetaMain + dThetaSpur;
          rEff = rLocal * barStretch * radialBunch;

          crestBoost = min(1.0, (mainCrest + spurCrest + barCrest * 0.72) * coherence);
          // Lingering smooth gradient between arms (subtle glow without black cutouts or flat frisbee)
          interArmDim = 0.28 + 0.72 * pow(max(0.0, crestBoost), 1.15);

          if (tidalHeat > 0.01 || mergerProg > 0.01) {
            yEff *= (1.0 + tidalHeat * 2.2 + mergerProg * 3.4);
          }
        }

        vec3 localOffset =
          (basisU * cos(thetaEff) + basisV * sin(thetaEff)) * rEff +
          spinN * yEff;

        // Quadrupole tidal bridge & counter-tail deformation during galactic encounters
        if (tidalHeat > 0.01) {
          float rNorm = min(1.4, rLocal / gRadius);
          float proj = dot(localOffset, gTidal.xyz);
          localOffset += gTidal.xyz * (proj * tidalHeat * 0.42 * rNorm * rNorm);
        }

        vec3 worldPos = gPosR.xyz + localOffset;

        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        float lensMag = 1.0;
        applyGravitationalLensViewPos(mvPos, lensMag, 0.0);
        float dist = max(0.08, -mvPos.z);

        vec3 starCol = baseTemp > 10.0 ? mix(color, blackbodyColor(baseTemp), 0.72) : color;
        float effTemp = baseTemp;
        float sizeShock = 1.0;
        float rNormGal = rLocal / gRadius;
        float youngEpoch = clamp(1.22 - ageNorm * 1.45, 0.0, 1.0);

        if (isDisk > 0.5 && isSpiralDisk) {
          // Majority of galaxies stay crisp white / soft pale orange; select younger spirals show blue arms -> white center gradient
          float diskLuma = dot(starCol, vec3(0.299, 0.587, 0.114));
          starCol = mix(vec3(diskLuma), starCol, 0.88);
          float blueArmMix = 1.0 - smoothstep(0.28, 0.46, ageNorm);
          float oldWarmMix = smoothstep(0.50, 0.88, ageNorm);
          float innerWhiteMix = 1.0 - smoothstep(0.10, 0.42, rNormGal);
          vec3 armBase = mix(vec3(0.97, 0.94, 0.89), vec3(0.99, 0.87, 0.72), oldWarmMix);
          vec3 armPalette = mix(armBase, mix(vec3(0.46, 0.72, 1.0), vec3(0.97, 0.97, 1.0), innerWhiteMix), blueArmMix);
          vec3 interArmPalette = mix(vec3(0.94, 0.91, 0.86), vec3(0.97, 0.83, 0.68), smoothstep(0.32, 0.86, ageNorm));
          float crestMix = smoothstep(0.16, 0.76, crestBoost);
          starCol = mix(starCol, mix(interArmPalette, armPalette, crestMix), 0.30);

          if (crestBoost > 0.22 && youngEpoch > 0.05) {
            float obFactor = clamp((effTemp - 4200.0) / 8000.0, 0.0, 1.0) * 0.72 + (kindFlag > 0.5 ? 0.58 : 0.14);
            float boost = crestBoost * obFactor * youngEpoch;
            effTemp = mix(effTemp, min(42000.0, effTemp * 1.32 + 3400.0), boost * 0.70);
            starCol = mix(starCol, blackbodyColor(effTemp), boost * 0.54);
            sizeShock = 1.0 + boost * 0.42;
          } else if (crestBoost < 0.14) {
            sizeShock = 0.82;
          }
        } else if (isDisk < 0.5 && !isHalo && !isGlobular) {
          // Moderate smooth white/ivory -> pale warm gold bulge gradient (cool white center on blue-armed spirals)
          float nuclearProx = 1.0 - smoothstep(0.0, 0.28, rNormGal);
          float oldWarm = smoothstep(0.38, 0.86, ageNorm);
          float coreTemp = mix(6400.0, 5000.0, oldWarm);
          vec3 coreTint = mix(vec3(0.98, 0.97, 0.94), vec3(0.99, 0.89, 0.74), oldWarm);
          starCol = mix(starCol, mix(blackbodyColor(coreTemp), coreTint, 0.46), nuclearProx * 0.50 * (0.45 + 0.55 * ageNorm));
          effTemp = mix(effTemp, coreTemp, nuclearProx * 0.32 * (0.45 + 0.55 * ageNorm));
          sizeShock = 1.0 + nuclearProx * 0.18;
        }

        vColor = starCol;
        vTemp = effTemp;
        vGasWeight = aProps.x;
        vKindFlag = kindFlag;

        bool isYoung = vKindFlag > 0.5 && vKindFlag < 1.5;
        bool isBD = vTemp > 10.0 && vTemp < 2300.0;
        bool isCoolM = vTemp >= 2300.0 && vTemp < 3700.0;
        float lumScale = opticalLumFactor(effTemp, kindFlag);

        float waveBoost = 0.0;
        if (hasBand(uWavelengthMask, 1.0)) {
          waveBoost = max(waveBoost, clamp(0.42 + lumScale * 0.48, 0.40, 1.48));
        }
        if (hasBand(uWavelengthMask, 2.0)) {
          waveBoost = max(waveBoost, isBD ? 1.55 : isCoolM ? 1.28 : isYoung ? 1.32 : 0.66);
        }
        if (hasBand(uWavelengthMask, 4.0)) {
          waveBoost = max(waveBoost, (vTemp > 7500.0 || isYoung) ? 1.52 : (isBD || isCoolM) ? 0.38 : 0.56);
        }
        if (hasBand(uWavelengthMask, 8.0)) {
          waveBoost = max(waveBoost, 0.44);
        }
        if (hasBand(uWavelengthMask, 16.0)) {
          waveBoost = max(waveBoost, isYoung ? 1.38 : 0.58 + vGasWeight * 0.52);
        }
        if (hasBand(uWavelengthMask, 32.0)) {
          waveBoost = max(waveBoost, 0.38);
        }

        waveBoost = max(0.36, waveBoost);
        float closeZoom = smoothstep(4.5, 0.35, dist);
        float scaleNum = mix(20.0, 38.0, closeZoom);
        float ptSize = starSize * sizeShock * waveBoost * uPixelRatio * (scaleNum / dist);
        float minPt = 1.75 * uPixelRatio;
        float maxPt = mix(isHalo ? 2.4 : isGlobular ? 2.8 : 3.4, isHalo ? 4.4 : 7.6, closeZoom);
        float rawPt = clamp(ptSize, 0.52 * uPixelRatio, maxPt);
        float finalPt = clamp(ptSize, minPt, maxPt);
        // Energy-conserving sub-pixel AA keeps stars pinpoint-sharp while stopping rotation flickering
        float subPxCov = clamp((rawPt * rawPt) / max(0.01, finalPt * finalPt), 0.18, 1.0);

        float surfaceFlux = 1.0;
        vSurfaceSplat = vec2(0.0);
        if (uSurfaceSkyMode > 0.5) {
          float lumWeight = clamp(0.36 + lumScale * 0.76, 0.22, 2.20);
          float dprSafe = clamp(uPixelRatio, 1.0, 1.35);
          bool isHostGal = (uHostGalIdx >= -0.25 && abs(galIdx - uHostGalIdx) < 0.25);
          float sigmaPx;
          if (isHostGal) {
            // Host galaxy (Milky Way band & nearby galactic arms): crisp sparkling stars with restrained peak flux
            surfaceFlux = clamp(pow(22.0 / max(1.0, dist), 0.62) * lumWeight * 0.82, 0.09, 1.48);
            sigmaPx = clamp(0.58 + (surfaceFlux - 0.09) * 0.18, 0.58, 0.94) * dprSafe;
          } else {
            // Distant external galaxies: fine powdery Gaussian splat without overlapping white blowouts
            float nearBoost = smoothstep(45.0, 8.0, dist);
            float extFlux = pow(13.0 / max(1.0, dist), 0.94) * lumWeight * 0.68;
            surfaceFlux = clamp(mix(extFlux * 0.72, extFlux * 1.0, nearBoost), 0.028, 0.98);
            sigmaPx = clamp(mix(0.56, 0.80, nearBoost * clamp(surfaceFlux, 0.0, 1.0)), 0.54, 0.84) * dprSafe;
          }
          float boxPx = clamp(sigmaPx * 4.4, 2.6, 4.8);
          finalPt = boxPx;
          subPxCov = 1.0;
          vSurfaceSplat = vec2(boxPx, sigmaPx);
          vSpikeStrength = 0.0;
        } else {
          vSpikeStrength = smoothstep(3.2, 7.4, finalPt) * (vTemp > 6800.0 ? 0.78 : 0.12);
        }
        gl_PointSize = finalPt;

        // Wide rich halo, soft spherical globular clusters, moderate ellipsoidal bulge
        float distCompress = smoothstep(14.0, 140.0, dist);
        float compNorm = 1.0;
        if (isHalo) {
          compNorm = 0.82 * exp(-rNormGal * 0.28);
        } else if (isGlobular) {
          compNorm = 0.96;
        } else if (isDisk < 0.5) {
          compNorm = mix(1.02, 0.74 + 0.22 * smoothstep(0.0, 0.30, rNormGal), distCompress);
        } else {
          compNorm = mix(1.06, 0.80, smoothstep(35.0, 260.0, dist));
        }

        // Suppress abundant cool M-dwarfs at long range so distant galaxies show crisp white/blue-arm structure instead of solid orange
        float farCoolSuppress = (hasBand(uWavelengthMask, 1.0) && vTemp < 3900.0)
          ? mix(1.0, 0.26 + 0.34 * ageNorm, distCompress)
          : 1.0;

        // No far-field smoothstep cutoff: real individual GPU stars stay visible to maximum horizon
        vDepthFade = clamp(1.08 - dist / 24000.0, 0.52, 1.0)
          * compNorm
          * interArmDim
          * farCoolSuppress
          * subPxCov
          * lensMag
          * surfaceFlux;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vDepthFade;
      varying float vTemp;
      varying float vGasWeight;
      varying float vKindFlag;
      varying float vSpikeStrength;
      varying vec2 vSurfaceSplat;

      uniform float uOpacity;
      uniform float uRedshift;
      uniform float uBrightness;
      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      uniform float uDiffractionSpikes;
      uniform float uHaloScale;

      ${HAS_BAND_GLSL}
      ${MULTI_BAND_STAR_FRAG_FN}

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        gl_FragColor = evaluateStarSpectrum(
          uv,
          vColor,
          vTemp,
          vKindFlag,
          vGasWeight,
          uOpacity,
          vDepthFade,
          uRedshift,
          uBrightness,
          uWavelengthMask,
          uFalseColorMode,
          uDiffractionSpikes,
          vSpikeStrength,
          uHaloScale,
          vSurfaceSplat
        );
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}

/**
 * Procedural Spiral Galaxy Dust Lanes & HII Region Clouds (GPU DataTexture bound)
 * Moves rigidly with the Lin-Shu spiral density shock wave (zero Baumkuchen winding!)
 */
export function createSpiralDustMaterial(texSize: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uGalTexA: { value: null },
      uGalTexB: { value: null },
      uGalTexC: { value: null },
      uGalTexD: { value: null },
      uTexSize: { value: texSize },
      uPixelRatio: { value: 1.0 },
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
      uOpacity: { value: 0.20 },
      uGravLensEnabled: { value: 1.0 },
      uGravLensCount: { value: 0 },
      uGravLenses: { value: createSharedGravLensUniformArray() },
      uGravLensParams: { value: createSharedGravLensUniformArray() },
    },
    vertexShader: `
      attribute float aGalIdx;
      attribute vec4 aLocalOrbit;
      // x: cloudScale, y: extinctionWeight, z: seed
      attribute vec3 aCloudProps;

      uniform sampler2D uGalTexA;
      uniform sampler2D uGalTexB;
      uniform sampler2D uGalTexC;
      uniform sampler2D uGalTexD;
      uniform float uTexSize;
      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vDustStrength;
      varying float vAlphaFade;
      varying float vSeed;
      varying vec2 vDustTilt;

      ${GR_VERTEX_LENS_GLSL}

      void main() {
        if (aGalIdx < -0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        float col = mod(aGalIdx, uTexSize);
        float row = floor(aGalIdx / uTexSize);
        vec2 gUv = vec2((col + 0.5) / uTexSize, (row + 0.5) / uTexSize);
        vec4 gPosR = texture2D(uGalTexA, gUv);
        vec4 gSpinPhase = texture2D(uGalTexB, gUv);
        vec4 gTidal = texture2D(uGalTexC, gUv);
        vec4 gMorph = texture2D(uGalTexD, gUv);

        float tidalHeat = gTidal.w;
        float gType = gMorph.x;
        float packedMW = gMorph.w;
        float mergerProg = clamp(packedMW - floor(packedMW * 0.5) * 2.0, 0.0, 1.0);
        // Hide dust lanes on Ellipticals (1.0), Irregulars (1.5), and Dwarfs (2.0/2.5)
        if (gType > 0.85) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        vec3 spinN = normalize(gSpinPhase.xyz + vec3(0.0, 0.0001, 0.0));
        vec3 refAxis = abs(spinN.x) < 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 basisU = normalize(cross(refAxis, spinN));
        vec3 basisV = cross(spinN, basisU);

        // Density-wave dust shock rotates at rigid pattern speed Omega_p = 0.82
        float theta = aLocalOrbit.y + 0.82 * gSpinPhase.w;
        float yLocal = aLocalOrbit.z * (1.0 + tidalHeat * 1.8 + mergerProg * 2.5);
        vec3 localOffset =
          (basisU * cos(theta) + basisV * sin(theta)) * aLocalOrbit.x +
          spinN * yLocal;

        if (tidalHeat > 0.01) {
          float rNorm = min(1.4, aLocalOrbit.x / max(0.9, gPosR.w));
          localOffset += gTidal.xyz * (dot(localOffset, gTidal.xyz) * tidalHeat * 0.42 * rNorm * rNorm);
        }

        vec4 mvPos = viewMatrix * vec4(gPosR.xyz + localOffset, 1.0);
        float lensMag = 1.0;
        applyGravitationalLensViewPos(mvPos, lensMag, 0.0);
        float dist = max(1.6, -mvPos.z);

        // Project spin axis to screen space so edge-on dust clouds foreshorten cleanly into equatorial lanes
        vec3 viewSpin = normalize((viewMatrix * vec4(spinN, 0.0)).xyz + vec3(0.0, 0.0, 0.0001));
        vec3 toCamView = normalize(-mvPos.xyz);
        float viewDot = clamp(abs(dot(toCamView, viewSpin)), 0.14, 1.0);
        vDustTilt = vec2(atan(-viewSpin.x, -viewSpin.y), viewDot);

        vColor = color;
        vDustStrength = clamp(aCloudProps.y, 0.35, 1.0);
        vSeed = aCloudProps.z;
        float diskFade = max(0.08, 1.0 - mergerProg * 0.88);
        vAlphaFade = (1.0 - smoothstep(190.0, 860.0, dist)) * smoothstep(2.2, 10.5, dist) * diskFade;
        gl_PointSize = clamp(aCloudProps.x * uPixelRatio * (118.0 / dist), 2.0, 44.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vDustStrength;
      varying float vAlphaFade;
      varying float vSeed;
      varying vec2 vDustTilt;

      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      uniform float uOpacity;

      ${HAS_BAND_GLSL}

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float ct = cos(vDustTilt.x);
        float st = sin(vDustTilt.x);
        vec2 aligned = vec2(uv.x * ct + uv.y * st, -uv.x * st + uv.y * ct);
        aligned.y /= vDustTilt.y;

        float r2 = dot(aligned, aligned) * 4.0;
        if (r2 > 1.0) discard;

        float filament = pow(1.0 - r2, 2.8) * (0.68 + 0.32 * sin(vSeed * 19.0 + aligned.x * 7.5 - aligned.y * 5.2));
        bool hasOpt = hasBand(uWavelengthMask, 1.0);
        bool hasIR = hasBand(uWavelengthMask, 2.0);
        bool hasRadio = hasBand(uWavelengthMask, 16.0);
        bool useFalse = uFalseColorMode > 0.5;

        if (hasOpt) {
          // Soft silicate dust lane without harsh concentric wire rings on sparse outer disks
          float alpha = filament * uOpacity * vAlphaFade * vDustStrength * 0.72;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(vColor, min(0.28, alpha));
          return;
        }

        vec3 col = vec3(0.0);
        float w = 0.0;
        if (hasIR) {
          col += useFalse ? vec3(0.46, 0.16, 0.05) : vec3(0.32);
          w += 0.72;
        }
        if (hasRadio) {
          col += useFalse ? vec3(0.06, 0.34, 0.32) : vec3(0.28);
          w += 0.68;
        }
        if (w < 0.02) discard;

        float alpha = filament * uOpacity * vAlphaFade * vDustStrength * min(0.48, w * 0.42);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col / max(1.0, w), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexColors: true,
  });
}

/**
 * One-shot equirectangular bake shader for the procedural galactic nebula dome.
 * Encodes (n1, n2, filament, galacticPlane) into linear RGBA channels [0..1]
 * so the runtime backdrop samples a single 2D texel instead of 8x 3D noise/pixel.
 */
export function createNebulaBakeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.06 + vec3(1.7, 9.2, 3.4);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float phi = (vUv.x - 0.5) * 6.28318530718;
        float theta = (vUv.y - 0.5) * 3.14159265359;
        float cosT = cos(theta);
        vec3 d = vec3(cosT * cos(phi), sin(theta), cosT * sin(phi));

        float galacticPlane = exp(-abs(d.y * 0.85 + d.x * 0.32) * 3.4);
        float n1 = fbm(d * 3.2);
        float n2 = fbm(d * 7.4 + vec3(n1 * 1.4));
        float filament = smoothstep(0.38, 0.82, n1 * 0.65 + n2 * 0.45);
        gl_FragColor = vec4(clamp(n1, 0.0, 1.0), clamp(n2, 0.0, 1.0), clamp(filament, 0.0, 1.0), clamp(galacticPlane, 0.0, 1.0));
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
}

/**
 * Procedural Deep-Space FBM Galactic Nebula Backdrop Dome
 * Uses a baked 2048x1024 equirectangular texture when supplied for single-fetch rendering.
 */
export function createNebulaBackdropMaterial(
  bakedMap?: THREE.Texture | null
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
      uOpacity: { value: 0.42 },
      uNebulaInvMV: { value: new THREE.Matrix4() },
      uGravLensEnabled: { value: 1.0 },
      uGravLensCount: { value: 0 },
      uGravLenses: { value: createSharedGravLensUniformArray() },
      uGravLensParams: { value: createSharedGravLensUniformArray() },
      uBakedNebula: { value: bakedMap ?? null },
      uHasBakedNebula: { value: bakedMap ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      varying vec3 vViewRay;
      void main() {
        vDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewRay = mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      varying vec3 vViewRay;
      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      uniform float uOpacity;
      uniform mat4 uNebulaInvMV;
      uniform float uGravLensEnabled;
      uniform int uGravLensCount;
      uniform vec4 uGravLenses[${MAX_VERTEX_LENSES}];
      uniform vec4 uGravLensParams[${MAX_VERTEX_LENSES}];
      uniform sampler2D uBakedNebula;
      uniform float uHasBakedNebula;

      ${HAS_BAND_GLSL}

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      float fbm(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.06 + vec3(1.7, 9.2, 3.4);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (uGravLensEnabled > 0.5 && uGravLensCount > 0) {
          vec3 rayView = normalize(vViewRay);
          vec3 netDeflect = vec3(0.0);
          for (int i = 0; i < ${MAX_VERTEX_LENSES}; i++) {
            if (i >= uGravLensCount) break;
            vec4 lens = uGravLenses[i];
            vec4 params = uGravLensParams[i];
            float dl = params.x;
            float thetaE = lens.w;
            if (thetaE <= 0.0001 || dl <= 0.2) continue;

            vec3 lensDir = normalize(lens.xyz);
            float cosAng = dot(rayView, lensDir);
            if (cosAng <= 0.1) continue;

            vec3 diff = rayView - lensDir * cosAng;
            float b2 = dot(diff, diff);
            float thetaCore = min(params.y, thetaE * 0.72);
            float maxReach = max(thetaE * 5.5, thetaCore * 4.0);
            if (b2 < maxReach * maxReach) {
              float b = sqrt(max(b2, 1e-9));
              float taper = smoothstep(maxReach, thetaE * 1.4, b);
              float alpha = (thetaE * thetaE) / (b2 + thetaCore * thetaCore + 0.42 * thetaE * thetaE);
              netDeflect += diff * (alpha * taper);
            }
          }
          if (dot(netDeflect, netDeflect) > 1e-10) {
            vec3 betaView = normalize(rayView - netDeflect);
            d = normalize((uNebulaInvMV * vec4(betaView, 0.0)).xyz);
          }
        }

        float galacticPlane;
        float n2;
        float filament;
        if (uHasBakedNebula > 0.5) {
          float u = atan(d.z, d.x) * 0.15915494309 + 0.5;
          float v = asin(clamp(d.y, -1.0, 1.0)) * 0.31830988618 + 0.5;
          vec4 baked = texture2D(uBakedNebula, vec2(u, v));
          n2 = baked.g;
          filament = baked.b;
          galacticPlane = baked.a;
        } else {
          galacticPlane = exp(-abs(d.y * 0.85 + d.x * 0.32) * 3.4);
          float n1 = fbm(d * 3.2);
          n2 = fbm(d * 7.4 + vec3(n1 * 1.4));
          filament = smoothstep(0.38, 0.82, n1 * 0.65 + n2 * 0.45);
        }
        float nebula = galacticPlane * filament;

        vec3 colOpt = mix(vec3(0.05, 0.09, 0.22), vec3(0.18, 0.24, 0.48), n2) + vec3(0.24, 0.13, 0.22) * smoothstep(0.58, 0.88, n2);
        vec3 col = vec3(0.0);
        float w = 0.0;

        bool useFalse = uFalseColorMode > 0.5;
        if (hasBand(uWavelengthMask, 1.0)) { col += colOpt; w += 1.0; }
        if (hasBand(uWavelengthMask, 2.0)) { col += useFalse ? mix(vec3(0.18, 0.05, 0.02), vec3(0.52, 0.22, 0.06), n2) : vec3(mix(0.09, 0.34, n2)); w += 1.1; }
        if (hasBand(uWavelengthMask, 4.0)) { col += useFalse ? mix(vec3(0.09, 0.06, 0.26), vec3(0.25, 0.32, 0.62), n2) : vec3(mix(0.08, 0.30, n2)); w += 0.9; }
        if (hasBand(uWavelengthMask, 8.0)) { col += (useFalse ? vec3(0.04, 0.11, 0.24) : vec3(0.12)) * 0.6; w += 0.5; }
        if (hasBand(uWavelengthMask, 16.0)) { col += useFalse ? mix(vec3(0.03, 0.24, 0.22), vec3(0.42, 0.14, 0.34), n2) : vec3(mix(0.08, 0.29, n2)); w += 1.05; }
        if (hasBand(uWavelengthMask, 32.0)) { col += (useFalse ? vec3(0.16, 0.04, 0.28) : vec3(0.11)) * 0.5; w += 0.45; }

        col /= max(1.0, w);
        gl_FragColor = vec4(col * (0.28 + nebula * 1.25), uOpacity * (0.25 + nebula * 0.75));
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}

/**
 * Post-Processing Exact Schwarzschild Black Hole Ray-Tracing Pass
 * Strictly active ONLY for actual Black Holes (zero galaxy black holes, zero fake blue halos,
 * zero RGB chromatic aberration — gravity bends all photon wavelengths identically).
 */
export const MAX_POST_LENSES = 16;

export function createGravitationalLensingPassShader() {
  const initialLenses: THREE.Vector4[] = [];
  const initialLensDepths: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_POST_LENSES; i += 1) {
    initialLenses.push(new THREE.Vector4(-10, -10, 0, 0));
    initialLensDepths.push(new THREE.Vector4(1e9, 0, 0, 0));
  }

  return {
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uEnabled: { value: 1.0 },
      uHasDepth: { value: 0.0 },
      uCameraNear: { value: 0.04 },
      uCameraFar: { value: 38000.0 },
      uAspect: { value: 1.77 },
      uStrength: { value: 1.15 },
      uLensCount: { value: 0 },
      uLenses: { value: initialLenses }, // x, y: screen UV, z: thetaE_uv, w: bCrit_uv (2.598 * r_s)
      uLensDepths: { value: initialLensDepths }, // x: linear view dist, y: r_s, z: 0, w: 0
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform sampler2D tDepth;
      uniform float uEnabled;
      uniform float uHasDepth;
      uniform float uCameraNear;
      uniform float uCameraFar;
      uniform float uAspect;
      uniform float uStrength;
      uniform int uLensCount;
      uniform vec4 uLenses[${MAX_POST_LENSES}];
      uniform vec4 uLensDepths[${MAX_POST_LENSES}];

      varying vec2 vUv;

      float linearizeDepth(float d) {
        float zNdc = d * 2.0 - 1.0;
        return (2.0 * uCameraNear * uCameraFar) / max(1e-6, uCameraFar + uCameraNear - zNdc * (uCameraFar - uCameraNear));
      }

      void main() {
        if (uEnabled < 0.5 || uLensCount <= 0) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }

        vec2 uv = vUv;
        vec2 aspectScale = vec2(uAspect, 1.0);
        vec2 totalDeflect = vec2(0.0);
        float shadowMask = 1.0;
        float nearestActiveLensDist = 1e9;
        float nearestActiveGuard = 0.0;

        float fragDist = uCameraFar;
        if (uHasDepth > 0.5) {
          float rawD = texture2D(tDepth, uv).r;
          fragDist = rawD >= 0.99999 ? uCameraFar : linearizeDepth(rawD);
        }

        for (int i = 0; i < ${MAX_POST_LENSES}; i++) {
          if (i >= uLensCount) break;
          vec4 lens = uLenses[i];
          vec4 lDepth = uLensDepths[i];
          float rE = lens.z;
          float bCrit = lens.w;
          float lensDist = lDepth.x;
          float lensRs = lDepth.y;
          // Exclude lenses right against/behind camera
          if (rE <= 0.0001 || lensDist <= lensRs * 1.8) continue;

          vec2 delta = (uv - lens.xy) * aspectScale;
          float b = length(delta);

          // Strict GR causality: screen-space pixel warping is disabled for non-depth-writing stars/disks;
          // background warping runs physically in 3D view space with exact D_LS/D_S.
          // Here we render ONLY the exact Schwarzschild capture shadow (b < b_c) gated against opaque foreground depth.
          float guard = max(lensRs * 1.35, lensDist * 0.015);
          bool hasOpaqueForeground = uHasDepth > 0.5 && fragDist < uCameraFar * 0.99 && fragDist <= (lensDist + guard);
          if (hasOpaqueForeground) continue;

          if (bCrit > 0.0008 && b < bCrit * 1.12) {
            float capture = smoothstep(bCrit * 0.92, bCrit * 1.04, b);
            shadowMask = min(shadowMask, capture);
          }
        }

        vec4 baseTex = texture2D(tDiffuse, uv);
        gl_FragColor = vec4(baseTex.rgb * shadowMask, baseTex.a);
      }
    `,
  };
}

/**
 * Optional Optical Chromatic Aberration + Observatory Vignette ShaderPass
 */
export function createChromaticVignettePassShader() {
  return {
    uniforms: {
      tDiffuse: { value: null },
      uChromatic: { value: 0.0 },
      uVignette: { value: 0.28 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uChromatic;
      uniform float uVignette;
      varying vec2 vUv;

      void main() {
        vec2 offset = (vUv - 0.5);
        float dist2 = dot(offset, offset);
        vec4 col = texture2D(tDiffuse, vUv);

        if (uChromatic > 0.5) {
          vec2 shift = offset * dist2 * 0.011;
          float r = texture2D(tDiffuse, clamp(vUv + shift, 0.0, 1.0)).r;
          float b = texture2D(tDiffuse, clamp(vUv - shift, 0.0, 1.0)).b;
          col.rgb = vec3(r, col.g, b);
        }

        float vig = 1.0 - dist2 * uVignette;
        col.rgb *= clamp(vig, 0.55, 1.0);
        gl_FragColor = col;
      }
    `,
  };
}

/**
 * Mobile Mode: 8-Tile Hubble Morphology Impostor Atlas (Single 2048x1024 CanvasTexture)
 * Tiles 0..7: SA_grand (Sa), SA_flocculent (Sc), SB_barred (SB), S0_lenticular (S0),
 *             E_giant (E), Irr_starburst (Irr), dIrr_dwarf (dIrr), dSph_ultracompact (dSph)
 */
export interface GalaxyImpostorAtlas {
  atlas: THREE.CanvasTexture;
  dispose: () => void;
}

export function createGalaxyImpostorAtlas(): GalaxyImpostorAtlas {
  const tile = 512;
  const cols = 4;
  const rows = 2;
  const half = tile / 2;
  const canvas = document.createElement('canvas');
  canvas.width = tile * cols;
  canvas.height = tile * rows;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  type MorphKind = 'sa' | 'sc' | 'sb' | 's0' | 'e' | 'irr' | 'dirr' | 'dsph';
  const kinds: MorphKind[] = ['sa', 'sc', 'sb', 's0', 'e', 'irr', 'dirr', 'dsph'];

  for (let tileIdx = 0; tileIdx < kinds.length; tileIdx += 1) {
    const kind = kinds[tileIdx];
    const ox = (tileIdx % cols) * tile;
    const oy = Math.floor(tileIdx / cols) * tile;
    const cx = ox + half;
    const cy = oy + half;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, tile, tile);
    ctx.clip();

    const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, half * 0.88);
    if (kind === 'e' || kind === 's0') {
      coreGrad.addColorStop(0.0, 'rgba(255, 244, 224, 0.88)');
      coreGrad.addColorStop(0.18, 'rgba(245, 218, 178, 0.52)');
      coreGrad.addColorStop(0.52, 'rgba(218, 184, 148, 0.14)');
      coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    } else if (kind === 'sa' || kind === 'sb') {
      coreGrad.addColorStop(0.0, 'rgba(246, 246, 255, 0.88)');
      coreGrad.addColorStop(0.15, 'rgba(212, 224, 255, 0.42)');
      coreGrad.addColorStop(0.46, 'rgba(138, 178, 255, 0.14)');
      coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    } else if (kind === 'sc') {
      coreGrad.addColorStop(0.0, 'rgba(232, 240, 255, 0.78)');
      coreGrad.addColorStop(0.14, 'rgba(176, 206, 255, 0.36)');
      coreGrad.addColorStop(0.46, 'rgba(122, 162, 255, 0.14)');
      coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    } else if (kind === 'dsph') {
      coreGrad.addColorStop(0.0, 'rgba(255, 232, 204, 0.82)');
      coreGrad.addColorStop(0.3, 'rgba(235, 192, 152, 0.28)');
      coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    } else {
      coreGrad.addColorStop(0.0, 'rgba(215, 225, 255, 0.62)');
      coreGrad.addColorStop(0.35, 'rgba(148, 172, 255, 0.22)');
      coreGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    }
    ctx.fillStyle = coreGrad;
    ctx.fillRect(ox, oy, tile, tile);

    let seed = 1337 + tileIdx * 2971;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const starDots = kind === 'dsph' || kind === 'dirr' ? 9500 : 22000;
    const bulgeFrac =
      kind === 's0' ? 0.54 : kind === 'sa' ? 0.34 : kind === 'sb' ? 0.28 : kind === 'sc' ? 0.12 : 0.08;

    for (let i = 0; i < starDots; i += 1) {
      let x = cx;
      let y = cy;
      let color = 'rgba(255, 230, 195, 0.82)';

      if (kind === 'e' || kind === 'dsph') {
        const u = rand();
        const r = (Math.sqrt(0.8 * u) / (1 - Math.sqrt(0.8 * u))) * (half * 0.19);
        const a = rand() * Math.PI * 2;
        x = cx + Math.cos(a) * r * (kind === 'e' ? 1.12 : 1.0);
        y = cy + Math.sin(a) * r * (kind === 'e' ? 0.78 : 0.86);
        color = rand() < 0.6 ? 'rgba(255, 224, 170, 0.78)' : 'rgba(255, 175, 112, 0.62)';
      } else if (kind === 'irr' || kind === 'dirr') {
        const pCount = kind === 'irr' ? 9 : 6;
        const pIdx = i % pCount;
        const pA = ((pIdx * 2.39996 + (tileIdx + 1)) % (Math.PI * 2));
        const pR = half * (0.1 + ((pIdx * 0.37) % 0.55));
        const subR = Math.pow(rand(), 0.9) * half * 0.34;
        const subA = rand() * Math.PI * 2;
        x = cx + Math.cos(pA) * pR + Math.cos(subA) * subR;
        y = cy + Math.sin(pA) * pR + Math.sin(subA) * subR * 0.82;
        color = rand() < 0.38 ? 'rgba(150, 212, 255, 0.86)' : 'rgba(255, 215, 180, 0.64)';
      } else if (rand() < bulgeFrac) {
        const u = rand();
        const r = (Math.sqrt(0.8 * u) / (1 - Math.sqrt(0.8 * u))) * (half * (kind === 's0' ? 0.11 : 0.065));
        const a = rand() * Math.PI * 2;
        const barMul = kind === 'sb' && r < half * 0.28 ? 1 + 0.28 * Math.cos(2 * a) : 1;
        x = cx + Math.cos(a) * r * barMul;
        y = cy + Math.sin(a) * r * 0.76;
        color = rand() < 0.65 ? 'rgba(255, 226, 170, 0.84)' : 'rgba(255, 168, 112, 0.68)';
      } else {
        const u = Math.min(0.95, rand());
        const rNorm = Math.min(0.92, -0.3 * Math.log(1 - u * u * 0.85));
        const r = rNorm * half;
        let theta = rand() * Math.PI * 2;

        if (kind !== 's0') {
          const arms = kind === 'sc' ? 5 : kind === 'sb' ? 2 : 3;
          const kWind = kind === 'sa' ? 5.8 : kind === 'sb' ? 4.2 : 2.6;
          const rCore = 0.14;
          const rRef = kind === 'sb' ? 0.34 : 0.3;
          let uLog = 0.5 * Math.log((rNorm * rNorm + rCore * rCore) / (rRef * rRef + rCore * rCore));
          if (kind === 'sb') {
            const s = 5.0 * uLog;
            uLog = s > 20 ? uLog : Math.log(1 + Math.exp(s)) / 5.0;
          }
          const armPhase = arms * (theta + kWind * uLog);
          const dTheta = -(0.6 / arms) * Math.sin(armPhase) * (kind === 'sb' ? Math.min(1, Math.max(0, (rNorm - 0.18) / 0.24)) : 1);
          const barPull = kind === 'sb' ? -0.3 * Math.sin(2 * theta) * (1 - Math.min(1, Math.max(0, (rNorm - 0.18) / 0.26))) : 0;
          theta += dTheta + barPull;
        }
        x = cx + Math.cos(theta) * r;
        y = cy + Math.sin(theta) * r;
        const hot = rand();
        color =
          kind === 's0'
            ? 'rgba(255, 218, 165, 0.56)'
            : hot < 0.2
            ? 'rgba(155, 208, 255, 0.9)'
            : hot < 0.65
            ? 'rgba(255, 238, 212, 0.7)'
            : 'rgba(255, 160, 110, 0.58)';
      }

      if (x >= ox + 8 && x < ox + tile - 8 && y >= oy + 8 && y < oy + tile - 8) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, rand() < 0.08 ? 1.5 : 1, rand() < 0.08 ? 1.5 : 1);
      }
    }

    if (kind === 'sa' || kind === 'sb' || kind === 'sc') {
      ctx.fillStyle = 'rgba(4, 6, 12, 0.36)';
      const arms = kind === 'sc' ? 5 : kind === 'sb' ? 2 : 3;
      const kWind = kind === 'sa' ? 5.8 : kind === 'sb' ? 4.2 : 2.6;
      const rCore = 0.14;
      const rRef = kind === 'sb' ? 0.34 : 0.3;
      for (let d = 0; d < 700; d += 1) {
        const rNorm = 0.16 + Math.pow(rand(), 0.9) * 0.72;
        const r = rNorm * half;
        let uLog = 0.5 * Math.log((rNorm * rNorm + rCore * rCore) / (rRef * rRef + rCore * rCore));
        if (kind === 'sb') {
          const s = 5.0 * uLog;
          uLog = s > 20 ? uLog : Math.log(1 + Math.exp(s)) / 5.0;
        }
        const arm = d % arms;
        const angle = (arm / arms) * Math.PI * 2 - kWind * uLog - 0.16 / arms + (rand() - 0.5) * 0.08;
        const dx = cx + Math.cos(angle) * r;
        const dy = cy + Math.sin(angle) * r;
        if (dx >= ox + 8 && dx < ox + tile - 8 && dy >= oy + 8 && dy < oy + tile - 8) {
          ctx.fillRect(dx, dy, 2, 2);
        }
      }
    }
    ctx.restore();
  }

  const atlas = new THREE.CanvasTexture(canvas);
  atlas.flipY = false;
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;

  return {
    atlas,
    dispose: () => {
      atlas.dispose();
    },
  };
}

/**
 * Mobile Mode Impostor Material: renders 3,000+ distant galaxies in 1 draw call across 8 Hubble subtypes,
 * smoothly crossfading down where Mobile 3D Hybrid GPU stars take over up close.
 */
export function createMobileImpostorMaterial(atlas: GalaxyImpostorAtlas): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTexAtlas: { value: atlas.atlas },
      uPixelRatio: { value: 1.0 },
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
      uOpacity: { value: 0.92 },
      uGravLensEnabled: { value: 1.0 },
      uGravLensCount: { value: 0 },
      uGravLenses: { value: createSharedGravLensUniformArray() },
      uGravLensParams: { value: createSharedGravLensUniformArray() },
    },
    vertexShader: `
      // x: galaxyRadius, y: morphCode (0..2.5), z: rotAngle, w: brightness/crossfade
      attribute vec4 aGalParams;
      // x: screenTiltAngle, y: minorAxisScale, z: reserved
      attribute vec3 aGalTilt;

      uniform float uPixelRatio;

      varying vec3 vTint;
      varying float vMorph;
      varying float vRot;
      varying float vBright;
      varying float vDepthFade;
      varying vec2 vTilt;

      ${GR_VERTEX_LENS_GLSL}

      void main() {
        vTint = color;
        vMorph = aGalParams.y;
        vRot = aGalParams.z;
        vBright = aGalParams.w;
        vTilt = vec2(aGalTilt.x, max(0.22, aGalTilt.y));

        if (vBright <= 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float lensMag = 1.0;
        applyGravitationalLensViewPos(mvPos, lensMag, 0.0);
        float dist = max(4.0, -mvPos.z);

        float pt = aGalParams.x * uPixelRatio * (680.0 / dist);
        gl_PointSize = clamp(pt, 4.5, 420.0);
        vDepthFade = clamp(1.08 - dist / 14500.0, 0.38, 1.0) * lensMag;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexAtlas;
      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      uniform float uOpacity;

      varying vec3 vTint;
      varying float vMorph;
      varying float vRot;
      varying float vBright;
      varying float vDepthFade;
      varying vec2 vTilt;

      ${HAS_BAND_GLSL}

      void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float ct = cos(vTilt.x);
        float st = sin(vTilt.x);
        vec2 aligned = vec2(
          centered.x * ct + centered.y * st,
          -centered.x * st + centered.y * ct
        );
        aligned.y /= vTilt.y;

        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rotUv = vec2(
          aligned.x * c - aligned.y * s,
          aligned.x * s + aligned.y * c
        ) + vec2(0.5);

        if (rotUv.x < 0.02 || rotUv.x > 0.98 || rotUv.y < 0.02 || rotUv.y > 0.98) discard;

        // Decode morphCode (0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 2.5) to atlas tile 0..7
        float tileIdx = vMorph < 0.12 ? 0.0
          : vMorph < 0.37 ? 1.0
          : vMorph < 0.62 ? 2.0
          : vMorph < 0.87 ? 3.0
          : vMorph < 1.25 ? 4.0
          : vMorph < 1.75 ? 5.0
          : vMorph < 2.25 ? 6.0
          : 7.0;
        float tileCol = mod(tileIdx, 4.0);
        float tileRow = floor(tileIdx / 4.0);
        vec2 atlasUv = vec2((tileCol + rotUv.x) * 0.25, (tileRow + rotUv.y) * 0.5);

        vec4 tex = texture2D(uTexAtlas, atlasUv);
        if (tex.a < 0.015) discard;

        bool isSpiralLike = tileIdx < 3.5;
        bool useFalse = uFalseColorMode > 0.5;
        float texLum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
        vec3 accum = vec3(0.0);
        if (hasBand(uWavelengthMask, 1.0)) {
          // Strong epoch hue expression so distant galaxies never collapse into single orange
          vec3 tintBoost = mix(vec3(dot(vTint, vec3(0.299, 0.587, 0.114))), vTint, 1.25);
          accum += tex.rgb * mix(vec3(1.0), max(vec3(0.15), tintBoost), 0.72);
        }
        if (hasBand(uWavelengthMask, 2.0)) {
          float irVal = clamp(texLum * 1.15, 0.0, 1.0);
          accum += useFalse ? mix(vec3(0.45, 0.06, 0.02), vec3(1.0, 0.72, 0.18), irVal) * (0.45 + texLum * 0.9) : vec3(texLum * 0.92);
        }
        if (hasBand(uWavelengthMask, 4.0)) {
          float uvBias = isSpiralLike ? 1.28 : 0.46;
          accum += useFalse
            ? mix(vec3(0.14, 0.06, 0.52), vec3(0.48, 0.90, 1.0), clamp(texLum * uvBias, 0.0, 1.0)) * (0.38 + texLum * uvBias)
            : vec3(max(0.14, texLum * uvBias));
        }
        if (hasBand(uWavelengthMask, 8.0)) {
          float corePeak = pow(tex.a, 2.6);
          accum += (useFalse ? vec3(0.12, 0.68, 1.0) : vec3(0.88)) * (0.18 + corePeak * 1.55);
        }
        if (hasBand(uWavelengthMask, 16.0)) {
          accum += useFalse
            ? mix(vec3(0.03, 0.42, 0.38), vec3(0.95, 0.22, 0.68), clamp(texLum * (isSpiralLike ? 1.2 : 0.52), 0.0, 1.0)) * (0.34 + texLum * 0.95)
            : vec3(max(0.16, texLum * (isSpiralLike ? 0.95 : 0.72)));
        }
        if (hasBand(uWavelengthMask, 32.0)) {
          float corePeak = pow(tex.a, 3.2);
          accum += (useFalse ? vec3(0.92, 0.20, 0.96) : vec3(0.94)) * (0.16 + corePeak * 1.75);
        }

        vec3 finalCol = accum / pow(max(1.0, countBands(uWavelengthMask)), 0.45);
        gl_FragColor = vec4(finalCol * vBright, tex.a * uOpacity * vDepthFade);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}

/**
 * Cached Procedural Planetary Albedo & Ring Textures for Close-Range Planet Edit Mode
 */
const planetTexCache = new Map<string, THREE.CanvasTexture>();

export function getPlanetAlbedoTexture(
  planetType: PlanetType,
  colorHex: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const key = `${planetType}_${colorHex.toLowerCase()}`;
  const existing = planetTexCache.get(key);
  if (existing) {
    if (existing.anisotropy < maxAnisotropy) {
      existing.anisotropy = Math.max(1, maxAnisotropy);
      existing.needsUpdate = true;
    }
    return existing;
  }

  if (planetTexCache.size > 48) {
    const firstKey = planetTexCache.keys().next().value;
    if (firstKey) {
      planetTexCache.get(firstKey)?.dispose();
      planetTexCache.delete(firstKey);
    }
  }

  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(colorHex);
  const dark = base.clone().multiplyScalar(0.54);
  const midDark = base.clone().multiplyScalar(0.78);
  const light = base.clone().lerp(new THREE.Color(0xffffff), 0.34);

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, w, h);

  let seed = 0;
  for (let i = 0; i < key.length; i += 1) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (planetType === 'gas_giant' || planetType === 'ice_giant') {
    const bandCount = planetType === 'gas_giant' ? 42 : 26;
    for (let y = 0; y < h; y += 1) {
      const lat = (y / h) * Math.PI * 2;
      const bandMix =
        0.5 +
        0.36 * Math.sin(lat * (bandCount * 0.5) + rand() * 0.08) +
        0.14 * Math.cos(lat * bandCount * 0.85);
      const col = dark.clone().lerp(light, THREE.MathUtils.clamp(bandMix, 0, 1));
      ctx.fillStyle = `rgba(${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)}, 0.78)`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let s = 0; s < 14; s += 1) {
      const sy = h * (0.14 + rand() * 0.72);
      const sw = 28 + rand() * 110;
      const sh = 4 + rand() * 10;
      ctx.fillStyle = `rgba(${Math.round(light.r * 255)}, ${Math.round(light.g * 255)}, ${Math.round(light.b * 255)}, ${0.14 + rand() * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(rand() * w, sy, sw, sh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Signature anticyclonic storm oval
    const stormColor = planetType === 'gas_giant' ? new THREE.Color('#E89A68') : light;
    ctx.fillStyle = `rgba(${Math.round(stormColor.r * 255)}, ${Math.round(stormColor.g * 255)}, ${Math.round(stormColor.b * 255)}, 0.62)`;
    ctx.beginPath();
    ctx.ellipse(w * 0.62, h * 0.58, 34, 15, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (planetType === 'ocean') {
    for (let i = 0; i < 48; i += 1) {
      const cx = rand() * w;
      const cy = 22 + rand() * (h - 44);
      const rx = 14 + rand() * 44;
      const ry = 10 + rand() * 26;
      const grad = ctx.createRadialGradient(cx, cy, rx * 0.1, cx, cy, rx);
      grad.addColorStop(0, `rgba(48, 138, 78, ${0.72 + rand() * 0.24})`);
      grad.addColorStop(0.65, `rgba(88, 162, 102, ${0.46 + rand() * 0.25})`);
      grad.addColorStop(1, 'rgba(30, 96, 128, 0.0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Polar caps
    ctx.fillStyle = 'rgba(226, 240, 250, 0.72)';
    ctx.fillRect(0, 0, w, 14);
    ctx.fillRect(0, h - 14, w, 14);
    for (let i = 0; i < 44; i += 1) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.18 + rand() * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 24 + rand() * 58, 4 + rand() * 9, (rand() - 0.5) * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (let i = 0; i < 120; i += 1) {
      const cx = rand() * w;
      const cy = rand() * h;
      const r = 6 + rand() * 28;
      const tone = rand() < 0.45 ? dark : rand() < 0.8 ? midDark : light;
      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0, `rgba(${Math.round(tone.r * 255)}, ${Math.round(tone.g * 255)}, ${Math.round(tone.b * 255)}, 0.44)`);
      grad.addColorStop(1, `rgba(${Math.round(tone.r * 255)}, ${Math.round(tone.g * 255)}, ${Math.round(tone.b * 255)}, 0.0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let c = 0; c < 65; c += 1) {
      const cx = rand() * w;
      const cy = 12 + rand() * (h - 24);
      const r = 3 + rand() * 11;
      ctx.strokeStyle = `rgba(${Math.round(light.r * 255)}, ${Math.round(light.g * 255)}, ${Math.round(light.b * 255)}, 0.28)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(${Math.round(dark.r * 255)}, ${Math.round(dark.g * 255)}, ${Math.round(dark.b * 255)}, 0.32)`;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  planetTexCache.set(key, tex);
  return tex;
}

const cachedRingTexturesByPreset = new Map<string, THREE.CanvasTexture>();

export function getPlanetRingTexture(
  preset: 'saturn' | 'uranus' | 'neptune' | 'jupiter' | 'chariklo' = 'saturn'
): THREE.CanvasTexture {
  const existing = cachedRingTexturesByPreset.get(preset);
  if (existing) return existing;

  const size = 256;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Matches Three.js RingGeometry(0.5, 1.0) normalized radial span so concentric rings align perfectly
  const innerR = 0.5;
  const outerR = 1.0;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const rNorm = Math.hypot(dx, dy);
      const t = (rNorm - innerR) / (outerR - innerR);
      const idx = (y * size + x) * 4;

      if (t <= 0 || t >= 1) {
        data[idx] = 0;
        data[idx + 1] = 0;
        data[idx + 2] = 0;
        data[idx + 3] = 0;
        continue;
      }

      const theta = Math.atan2(dy, dx);
      let cr = 230;
      let cg = 222;
      let cb = 205;
      let a = 0;

      if (preset === 'saturn') {
        const cRing = t > 0.02 && t < 0.24 ? 0.34 : 0;
        const bRing = t >= 0.24 && t < 0.61 ? 0.92 : 0;
        const cassini = t >= 0.61 && t < 0.68 ? 0.05 : 1.0;
        const aRing = t >= 0.68 && t < 0.95 ? 0.72 : 0;
        const encke = t >= 0.87 && t < 0.895 ? 0.08 : 1.0;
        const ripple = 0.76 + 0.24 * Math.sin(t * 95.0) * Math.cos(t * 37.0);
        const edge = Math.min(1, t / 0.04) * Math.min(1, (1 - t) / 0.04);
        a = Math.max(cRing, bRing, aRing) * cassini * encke * ripple * edge * 0.92;
        cr = 206 + t * 34;
        cg = 188 + t * 36;
        cb = 158 + t * 44;
      } else if (preset === 'uranus') {
        const bands = [
          [0.14, 0.024, 0.45],
          [0.32, 0.02, 0.4],
          [0.48, 0.026, 0.56],
          [0.64, 0.022, 0.48],
          [0.84, 0.045, 0.82],
        ];
        for (const [pos, w, op] of bands) {
          const d = Math.abs(t - pos) / w;
          if (d < 1.2) a = Math.max(a, op * Math.max(0, 1 - d * d));
        }
        cr = 128;
        cg = 158;
        cb = 212;
      } else if (preset === 'neptune') {
        const arc = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(theta * 3.0 + 0.8), 2.5);
        const b1 = Math.exp(-Math.pow((t - 0.34) / 0.08, 2)) * 0.25;
        const b2 = Math.exp(-Math.pow((t - 0.74) / 0.045, 2)) * 0.62 * arc;
        a = Math.max(b1, b2);
        cr = 112;
        cg = 134;
        cb = 168;
      } else if (preset === 'jupiter') {
        const halo = Math.exp(-Math.pow((t - 0.45) / 0.32, 2)) * 0.26;
        const main = Math.exp(-Math.pow((t - 0.66) / 0.08, 2)) * 0.38;
        a = Math.max(halo, main);
        cr = 168;
        cg = 132;
        cb = 104;
      } else {
        const r1 = Math.exp(-Math.pow((t - 0.3) / 0.055, 2)) * 0.92;
        const r2 = Math.exp(-Math.pow((t - 0.72) / 0.04, 2)) * 0.84;
        a = Math.max(r1, r2);
        cr = 222;
        cg = 232;
        cb = 245;
      }

      data[idx] = Math.min(255, Math.round(cr));
      data[idx + 1] = Math.min(255, Math.round(cg));
      data[idx + 2] = Math.min(255, Math.round(cb));
      data[idx + 3] = Math.min(255, Math.round(a * 255));
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedRingTexturesByPreset.set(preset, tex);
  return tex;
}

/**
 * Generates a RingGeometry whose UVs are strictly radial polar:
 * u = normalized radius [0 (inner) .. 1 (outer)]
 * v = normalized azimuth [0 .. 1]
 */
export function createPolarRingGeometry(
  innerRadius: number,
  outerRadius: number,
  thetaSegments = 128
): THREE.RingGeometry {
  const geo = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const span = Math.max(1e-5, outerRadius - innerRadius);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const u = Math.max(0, Math.min(1, (r - innerRadius) / span));
    const v = (Math.atan2(y, x) + Math.PI) / (Math.PI * 2);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Physically inspired Planetary Ring Shader with:
 * - Preset radial band/gap profiles (Saturn, Uranus, Neptune arcs, Jupiter dust, Chariklo double)
 * - Exact cylindrical planet-cast umbra/penumbra shadow (primary + binary secondary star)
 * - Directional forward/backward Mie scattering glow
 */
export function createPlanetRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPreset: { value: 0.0 },
      uColorInner: { value: new THREE.Color('#c8b392') },
      uColorOuter: { value: new THREE.Color('#efe6d5') },
      uOpacity: { value: 0.94 },
      uScatterGain: { value: 0.65 },
      uSunDir: { value: new THREE.Vector3(1, 0.2, 0).normalize() },
      uSunColor: { value: new THREE.Color('#FFF7E6') },
      uSunDir2: { value: new THREE.Vector3(-1, 0.1, 0).normalize() },
      uSunColor2: { value: new THREE.Color('#FFD1A0') },
      uSunWeight2: { value: 0.0 },
      uCamLocalPos: { value: new THREE.Vector3(0, 0, 3) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uPreset;
      uniform vec3 uColorInner;
      uniform vec3 uColorOuter;
      uniform float uOpacity;
      uniform float uScatterGain;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir2;
      uniform vec3 uSunColor2;
      uniform float uSunWeight2;
      uniform vec3 uCamLocalPos;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float planetShadow(vec3 p, vec3 L) {
        // Hero planet sphere sits at origin with radius 1.0
        float proj = dot(p, L);
        // Only points on the nightside behind the planet can receive its shadow
        if (proj >= 0.0) return 1.0;
        vec3 closest = p - L * proj;
        float dist = length(closest);
        return smoothstep(0.955, 1.045, dist);
      }

      void main() {
        float r = vUv.x;
        float theta = vUv.y * 6.2831853;
        if (r <= 0.004 || r >= 0.996) discard;

        float optical = 0.0;
        vec3 tint = mix(uColorInner, uColorOuter, r);

        if (uPreset < 0.5) {
          // 0: Saturn — broad C, dense bright B, Cassini Division, A, Encke Gap, delicate F ring
          float ringlets =
            0.78 +
            0.14 * sin(r * 135.0) +
            0.08 * cos(r * 290.0 + 1.1) +
            0.05 * sin(r * 520.0);
          float cRing = smoothstep(0.02, 0.08, r) * (1.0 - smoothstep(0.21, 0.25, r)) * 0.34;
          float bRing = smoothstep(0.22, 0.26, r) * (1.0 - smoothstep(0.585, 0.615, r)) * 0.96;
          float aRing = smoothstep(0.675, 0.70, r) * (1.0 - smoothstep(0.915, 0.945, r)) * 0.74;
          float fRing = exp(-pow((r - 0.972) / 0.009, 2.0)) * 0.42;

          float cassiniGap = 1.0 - (smoothstep(0.595, 0.618, r) * (1.0 - smoothstep(0.665, 0.688, r))) * 0.94;
          float enckeGap = 1.0 - exp(-pow((r - 0.855) / 0.011, 2.0)) * 0.9;
          float keelerGap = 1.0 - exp(-pow((r - 0.928) / 0.005, 2.0)) * 0.75;

          optical = max(max(cRing, bRing), max(aRing, fRing)) * cassiniGap * enckeGap * keelerGap * ringlets;
          vec3 cCol = mix(uColorInner * 0.72, uColorInner * 0.95, r);
          vec3 bCol = mix(uColorOuter * 0.96, vec3(0.96, 0.92, 0.82), 0.5 + 0.5 * sin(r * 65.0));
          vec3 aCol = mix(uColorInner * 0.95, uColorOuter * 0.88, smoothstep(0.68, 0.94, r));
          tint = r < 0.24 ? cCol : (r < 0.64 ? bCol : aCol);
        } else if (uPreset < 1.5) {
          // 1: Uranus — sparse, crisp, dark slate/ice narrow ringlets with wide empty voids
          float b1 = exp(-pow((r - 0.10) / 0.016, 2.0)) * 0.44;
          float b2 = exp(-pow((r - 0.24) / 0.012, 2.0)) * 0.36;
          float b3 = exp(-pow((r - 0.36) / 0.015, 2.0)) * 0.52;
          float b4 = exp(-pow((r - 0.49) / 0.020, 2.0)) * 0.62;
          float b5 = exp(-pow((r - 0.63) / 0.013, 2.0)) * 0.46;
          float eps = exp(-pow((r - 0.86) / 0.036, 2.0)) * (0.86 + 0.14 * sin(theta + 0.4));
          float dust = 0.035 * sin(r * 3.14159);
          optical = max(max(max(b1, b2), max(b3, b4)), max(max(b5, eps), dust));
          tint = mix(uColorInner * 0.82, uColorOuter, smoothstep(0.45, 0.9, r));
        } else if (uPreset < 2.5) {
          // 2: Neptune — faint dusty Galle/Le Verrier/Adams rings with azimuthal arc clumps
          float arcs =
            0.35 +
            0.65 * pow(0.5 + 0.5 * sin(theta * 3.0 + 1.2), 3.0) +
            0.3 * pow(0.5 + 0.5 * sin(theta * 5.0 - 0.7), 4.0);
          float galle = exp(-pow((r - 0.18) / 0.09, 2.0)) * 0.18;
          float leverrier = exp(-pow((r - 0.44) / 0.028, 2.0)) * 0.36;
          float lassell = exp(-pow((r - 0.62) / 0.075, 2.0)) * 0.16;
          float adams = exp(-pow((r - 0.86) / 0.026, 2.0)) * 0.68 * clamp(arcs, 0.0, 1.15);
          optical = max(max(galle, leverrier), max(lassell, adams));
          tint = mix(uColorInner, uColorOuter, smoothstep(0.3, 0.9, r));
        } else if (uPreset < 3.5) {
          // 3: Jupiter — delicate warm dusty halo & main gossamer ring
          float ripple = 0.82 + 0.18 * sin(r * 48.0);
          float halo = exp(-pow((r - 0.34) / 0.28, 2.0)) * 0.30;
          float mainBand = exp(-pow((r - 0.62) / 0.075, 2.0)) * 0.52;
          float gossamer = smoothstep(0.65, 0.75, r) * (1.0 - smoothstep(0.9, 1.0, r)) * 0.18;
          optical = max(max(halo, mainBand), gossamer) * ripple;
          tint = mix(uColorInner, uColorOuter, smoothstep(0.2, 0.85, r));
        } else {
          // 4: Chariklo — razor-sharp double narrow icy bands separated by clear gap
          float ring1 = exp(-pow((r - 0.26) / 0.055, 2.0)) * 0.95;
          float ring2 = exp(-pow((r - 0.74) / 0.036, 2.0)) * 0.84;
          float whisper = exp(-pow((r - 0.50) / 0.18, 2.0)) * 0.06;
          optical = max(max(ring1, ring2), whisper);
          tint = mix(uColorInner, uColorOuter, smoothstep(0.2, 0.8, r));
        }

        float alpha = clamp(optical * uOpacity, 0.0, 0.96);
        if (alpha < 0.008) discard;

        vec3 L = normalize(uSunDir);
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(uCamLocalPos - vWorldPos);

        // Two-sided illumination + soft sunlight transmission across thin ice/dust plane
        float faceLit = 0.35 + 0.65 * abs(dot(N, L));
        float shadow1 = planetShadow(vWorldPos, L);

        // Forward Mie scattering brightens backlit translucent rings when viewed toward the sun
        float forwardScatter = pow(max(0.0, dot(-V, L)), 3.2) * uScatterGain * (1.15 - alpha * 0.45);
        // Keep ring particle colors faithful to inherent composition (neutral white illumination)
        vec3 lit = tint * (0.04 + (faceLit * 1.12 + forwardScatter * 0.85) * shadow1);

        if (uSunWeight2 > 0.005) {
          vec3 L2 = normalize(uSunDir2);
          float f2 = 0.35 + 0.65 * abs(dot(N, L2));
          float sh2 = planetShadow(vWorldPos, L2);
          float fs2 = pow(max(0.0, dot(-V, L2)), 3.2) * uScatterGain * 0.7;
          lit += tint * (f2 * 0.95 + fs2 * 0.6) * sh2 * uSunWeight2;
        }

        gl_FragColor = vec4(lit, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createStarSurfaceMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 1.0 },
      uIntensity: { value: 1.65 },
      uTemp: { value: 5780.0 },
      uIsGiant: { value: 0.0 },
      uIsWhiteDwarf: { value: 0.0 },
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
      uSolarCoreBoost: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;

      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uIntensity;
      uniform float uTemp;
      uniform float uIsGiant;
      uniform float uIsWhiteDwarf;
      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      uniform float uSolarCoreBoost;

      varying vec3 vNormal;
      varying vec3 vLocalPos;
      varying vec3 vViewDir;

      ${HAS_BAND_GLSL}
      ${BLACKBODY_GLSL}

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      void main() {
        float cellScale = uIsGiant > 0.5 ? 2.5 : uIsWhiteDwarf > 0.5 ? 8.0 : 4.2;
        float speed = uIsGiant > 0.5 ? 0.18 : 0.35;
        vec3 p = normalize(vLocalPos) * cellScale + vec3(uTime * speed, uTime * speed * 0.6, -uTime * speed * 0.8);
        float n = noise(p) * 0.65 + noise(p * 2.3) * 0.35;
        float ndotv = max(0.0, dot(normalize(vNormal), normalize(vViewDir)));
        float limbPow = uIsGiant > 0.5 ? 0.72 : uIsWhiteDwarf > 0.5 ? 0.32 : 0.52;
        float limb = pow(ndotv, limbPow);
        float flare = smoothstep(uIsGiant > 0.5 ? 0.42 : 0.58, 0.92, n) * (uIsGiant > 0.5 ? 0.85 : 0.55);

        bool isBD = uTemp > 10.0 && uTemp < 2300.0;
        bool isCoolM = uTemp >= 2300.0 && uTemp < 3700.0;
        bool useFalse = uFalseColorMode > 0.5;
        bool hasOpt = hasBand(uWavelengthMask, 1.0);
        bool hasIR = hasBand(uWavelengthMask, 2.0);

        vec3 spectralBase = uTemp > 10.0 ? mix(uColor, blackbodyColor(uTemp), 0.78) : uColor;
        vec3 accumTint = vec3(0.0);
        float accumW = 0.0;

        // Optical preserves vivid continuous blackbody colors; brown dwarfs stay SOLID & OPAQUE
        if (hasOpt) {
          float w = isBD ? 0.95 : isCoolM ? 0.96 : 1.0;
          vec3 optCol = isBD
            ? mix(spectralBase * 0.42, spectralBase * 1.15, smoothstep(0.2, 0.85, n))
            : uIsGiant > 0.5
            ? mix(spectralBase * 0.55, spectralBase * 1.25, smoothstep(0.25, 0.88, n))
            : spectralBase;
          accumTint += optCol * w;
          accumW += w;
        }
        if (hasIR) {
          float w = isBD ? 1.55 : isCoolM ? 1.3 : 0.88;
          vec3 irCol = useFalse
            ? mix(vec3(1.0, 0.30, 0.10), vec3(1.0, 0.82, 0.36), flare + 0.35)
            : vec3(mix(0.45, 0.98, clamp(0.35 + flare * 0.6 + (isBD ? 0.35 : 0.0), 0.0, 1.0)));
          accumTint += irCol * w;
          accumW += w;
        }
        if (hasBand(uWavelengthMask, 4.0)) {
          float w = uTemp > 7500.0 ? 1.32 : isBD ? 0.28 : 0.52;
          vec3 uvCol = useFalse
            ? mix(vec3(0.45, 0.30, 1.0), vec3(0.75, 0.95, 1.0), limb)
            : vec3(mix(0.46, 0.96, limb));
          accumTint += uvCol * w;
          accumW += w;
        }
        if (hasBand(uWavelengthMask, 8.0)) {
          float w = uTemp > 100000.0 ? 1.45 : uIsWhiteDwarf > 0.5 ? 0.85 : 0.36;
          vec3 xCol = useFalse
            ? mix(vec3(0.25, 0.6, 1.0), vec3(0.95, 0.98, 1.0), flare)
            : vec3(mix(0.55, 1.0, flare));
          accumTint += xCol * w;
          accumW += w;
        }
        if (hasBand(uWavelengthMask, 16.0)) {
          float w = 0.76;
          vec3 rCol = useFalse
            ? mix(vec3(0.12, 0.88, 0.72), vec3(0.96, 0.35, 0.78), flare)
            : vec3(mix(0.50, 0.92, flare));
          accumTint += rCol * w;
          accumW += w;
        }
        if (hasBand(uWavelengthMask, 32.0)) {
          float w = uTemp > 100000.0 ? 1.55 : 0.32;
          vec3 gCol = useFalse
            ? mix(vec3(0.86, 0.25, 1.0), vec3(1.0, 0.96, 1.0), flare)
            : vec3(mix(0.55, 1.0, flare));
          accumTint += gCol * w;
          accumW += w;
        }

        float bandCount = countBands(uWavelengthMask);
        vec3 tint = accumTint / max(0.01, accumW);
        // Solid photospheres remain unmistakably visible across every observation band
        float alphaMul = (hasOpt || hasIR || isBD) ? 1.0 : clamp(accumW / pow(bandCount, 0.4), 0.62, 1.0);

        // Preserve vivid photosphere hue from deep crimson brown dwarfs to violet-blue O-stars
        float coreMix = isBD ? (0.01 + flare * 0.04) : uIsWhiteDwarf > 0.5 ? (0.08 + flare * 0.12) : (0.02 + flare * 0.07);
        vec3 hotCore = mix(tint, vec3(1.0, 0.99, 0.98), coreMix);
        float bdInten = isBD && !hasIR ? 0.92 : 1.0;
        float inten = uIntensity * bdInten * clamp(0.46 + accumW / bandCount * 0.68, 0.42, 1.15);
        float limbProfile = isBD ? pow(ndotv, 0.62) : limb;
        vec3 finalCol = hotCore * ((isBD ? 0.46 : 0.58) + limbProfile * 0.56 + flare * (isBD ? 0.28 : 0.48)) * inten;
        if (uSolarCoreBoost > 0.01) {
          // Blinding incandescent solar core for surface view (heroScene bypasses HDR bloom pass)
          float whiteMask = smoothstep(0.08, 0.86, ndotv);
          vec3 solarBlaze = mix(tint * 1.4 + vec3(0.32), vec3(1.0, 0.99, 0.96), 0.72 + 0.26 * whiteMask);
          finalCol = mix(finalCol, solarBlaze, clamp(uSolarCoreBoost * (0.72 + 0.28 * whiteMask), 0.0, 1.0));
        }
        gl_FragColor = vec4(finalCol, clamp(uOpacity * alphaMul, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: true,
  });
}

/**
 * Procedural Surface-Mode Solar Corona & Atmospheric Glow Shader
 * Smooth isotropic atmospheric glow + subtle organic breathing polar noise streamers (zero artificial spikes or lens flare ghosts)
 */
export function createSolarCoronaShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uColor: { value: new THREE.Color('#fff5e0') },
      uIntensity: { value: 1.0 },
      uOpacity: { value: 1.0 },
      uPressureBar: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uOpacity;
      uniform float uPressureBar;

      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise2D(p);
          p = p * 2.05 + vec2(17.1, 31.7);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = (vUv - 0.5) * 2.0;
        float r = length(uv);
        if (r >= 1.0) discard;

        // Smooth unit direction on circle prevents any angular seam at +-PI
        vec2 dir = r > 0.0001 ? uv / r : vec2(1.0, 0.0);
        float t = uTime * 0.16;

        // Subtle organic polar corona wave modulation (no octagonal/geometric spikes)
        float n1 = fbm(dir * 2.8 + vec2(t, -t * 0.7));
        float n2 = fbm(dir * 5.4 + vec2(-t * 1.1, t * 0.8) + r * 1.4);
        float organicWave = 0.82 + 0.24 * (n1 * 0.65 + n2 * 0.35);

        // High-pressure extinction (>= 10-30+ bar): diffuse glow widens & dims behind dense canopy
        float pHigh = max(0.0, uPressureBar - 8.0);
        float hpTrans = exp(-pHigh * 0.042);
        float soften = mix(1.0, 0.45, 1.0 - hpTrans);

        // Blazing incandescent white core -> smooth atmospheric glow envelope -> soft edge fade
        float edgeFade = 1.0 - smoothstep(0.55, 1.0, r);
        float rSafe = max(0.001, r);
        float core = exp(-rSafe * rSafe * (115.0 * soften));
        float innerHalo = exp(-rSafe * (10.5 * soften)) * 0.88 * organicWave;
        float outerGlow = exp(-rSafe * (3.6 * soften)) * 0.42 * (0.90 + 0.14 * n1);
        float invGlow = (0.018 / (rSafe + 0.06)) * (1.0 - smoothstep(0.38, 1.0, r));

        float radiance = (core * 1.85 + innerHalo + outerGlow + invGlow * 0.72) * edgeFade * uIntensity;
        // Blend blinding white solar core outward into natural star-tinted atmospheric bloom
        float whiteFactor = clamp(core * 1.2 + innerHalo * 0.52, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), whiteFactor);

        // Apply gentle high-pressure transmission attenuation (keeps faint diffused glow at 50-90+ bar)
        float alpha = clamp(radiance * uOpacity * mix(0.14, 1.0, hpTrans), 0.0, 1.0);
        if (alpha < 0.003) discard;

        gl_FragColor = vec4(col * min(1.8, radiance * mix(0.22, 1.0, hpTrans)), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Distant Planet Beacon Dots (reflected starlight points for real-ratio tiny planets)
 */
export function createPlanetBeaconMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: 1.0 },
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vAlpha = aAlpha;
        if (aAlpha <= 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          return;
        }
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.05, -mvPos.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (1.8 / sqrt(dist)), 2.2 * uPixelRatio, 6.2 * uPixelRatio);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uOpacity;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float r2 = dot(uv, uv) * 4.0;
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 6.5);
        float halo = exp(-r2 * 2.2) * 0.38;
        vec3 col = mix(vColor, vec3(1.0), core * 0.25) * 1.45;
        gl_FragColor = vec4(col, (core + halo) * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}

export function createAccretionDiskMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1.0 },
      uWavelengthMask: { value: 1.0 },
      uFalseColorMode: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      void main() {
        vUv = uv;
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uWavelengthMask;
      uniform float uFalseColorMode;
      varying vec2 vUv;
      varying vec3 vLocalPos;

      ${HAS_BAND_GLSL}

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
          mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        float r = length(vLocalPos.xy);
        float angle = atan(vLocalPos.y, vLocalPos.x);
        float inner = 1.05;
        float outer = 3.6;
        float radialMask = smoothstep(inner, inner + 0.35, r) * (1.0 - smoothstep(outer - 0.9, outer, r));
        if (radialMask <= 0.001) discard;

        float omega = 3.2 / pow(max(0.5, r), 1.3);
        float spiral = noise2(vec2(r * 3.5, angle * 2.0 - uTime * omega + r * 2.5));
        float streaks = noise2(vec2(r * 7.0, angle * 4.0 - uTime * omega * 1.4));
        float plasma = 0.45 + 0.55 * (spiral * 0.65 + streaks * 0.35);

        float doppler = 0.8 + 0.38 * cos(angle + 0.6);
        float heat = 1.0 - clamp((r - inner) / (outer - inner), 0.0, 1.0);

        bool useFalse = uFalseColorMode > 0.5;
        vec3 accum = vec3(0.0);
        if (hasBand(uWavelengthMask, 1.0)) {
          vec3 c = mix(vec3(0.75, 0.22, 0.08) * 1.1, vec3(1.0, 0.68, 0.24) * 1.65, smoothstep(0.0, 0.55, heat));
          c = mix(c, vec3(0.85, 0.93, 1.0) * 2.1, smoothstep(0.6, 1.0, heat));
          accum += c;
        }
        if (hasBand(uWavelengthMask, 2.0)) {
          vec3 c = useFalse
            ? mix(mix(vec3(0.65, 0.14, 0.06) * 1.1, vec3(1.0, 0.45, 0.15) * 1.55, smoothstep(0.0, 0.55, heat)), vec3(1.0, 0.88, 0.55) * 1.9, smoothstep(0.6, 1.0, heat))
            : vec3(mix(0.45, 1.85, heat));
          accum += c;
        }
        if (hasBand(uWavelengthMask, 4.0)) {
          vec3 c = useFalse
            ? mix(mix(vec3(0.32, 0.18, 0.75) * 1.1, vec3(0.58, 0.44, 1.0) * 1.75, smoothstep(0.0, 0.55, heat)), vec3(0.82, 0.96, 1.0) * 2.3, smoothstep(0.6, 1.0, heat))
            : vec3(mix(0.42, 2.05, heat));
          accum += c;
        }
        if (hasBand(uWavelengthMask, 8.0)) {
          vec3 c = useFalse
            ? mix(mix(vec3(0.16, 0.42, 0.95) * 1.4, vec3(0.35, 0.78, 1.0) * 2.2, smoothstep(0.0, 0.55, heat)), vec3(0.95, 0.98, 1.0) * 2.8, smoothstep(0.6, 1.0, heat))
            : vec3(mix(0.6, 2.4, heat));
          accum += c;
        }
        if (hasBand(uWavelengthMask, 16.0)) {
          vec3 c = useFalse
            ? mix(mix(vec3(0.08, 0.48, 0.52) * 1.1, vec3(0.14, 0.92, 0.74) * 1.6, smoothstep(0.0, 0.55, heat)), vec3(0.98, 0.42, 0.85) * 2.2, smoothstep(0.6, 1.0, heat))
            : vec3(mix(0.45, 1.85, heat));
          accum += c;
        }
        if (hasBand(uWavelengthMask, 32.0)) {
          vec3 c = useFalse
            ? mix(mix(vec3(0.42, 0.12, 0.72) * 1.4, vec3(0.86, 0.28, 1.0) * 2.3, smoothstep(0.0, 0.55, heat)), vec3(1.0, 0.95, 1.0) * 3.0, smoothstep(0.6, 1.0, heat))
            : vec3(mix(0.65, 2.55, heat));
          accum += c;
        }

        vec3 col = accum / pow(countBands(uWavelengthMask), 0.45);
        gl_FragColor = vec4(col * plasma * doppler, radialMask * plasma * uOpacity * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createLensingRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        // True Schwarzschild critical photon sphere ring (b_c = 2.598 r_s) around dark capture zone
        float photonRing = exp(-pow((r - 0.39) * 18.0, 2.0));
        float shadow = smoothstep(0.32, 0.38, r);
        float halo = exp(-pow((r - 0.44) * 5.2, 2.0)) * 0.28 * shadow;
        float alpha = (photonRing + halo) * uOpacity;
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.96, 0.9), photonRing);
        gl_FragColor = vec4(col * 1.45, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createSupernovaShellMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0.2 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;

      void main() {
        float fresnel = pow(1.0 - max(0.0, dot(normalize(vNormal), normalize(vViewDir))), 2.1);
        float wave = 0.65 + 0.35 * sin(vLocalPos.x * 6.0 + uTime * 4.0) * cos(vLocalPos.y * 6.0 - uTime * 3.0);
        float fade = 1.0 - smoothstep(0.45, 1.0, uProgress);
        vec3 col = mix(vec3(0.35, 0.85, 1.0), vec3(1.0, 0.55, 0.82), fresnel) * 2.2;
        gl_FragColor = vec4(col, (fresnel * 0.85 + 0.12) * wave * fade);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(225, 240, 255, 0.85)');
  grad.addColorStop(0.45, 'rgba(130, 180, 255, 0.28)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const PLANET_NOISE_GLSL = `
  float pHash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float pNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(pHash(i + vec3(0,0,0)), pHash(i + vec3(1,0,0)), f.x),
          mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x),
          mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z
    );
  }

  float pFbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * pNoise(p);
      p = p * 2.08 + vec3(3.1, 7.4, 5.2);
      a *= 0.5;
    }
    return v;
  }

  float pRidged(vec3 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(pNoise(p) * 2.0 - 1.0);
      v += a * n * n;
      p = p * 2.15 + vec3(1.9, 4.3, 8.7);
      a *= 0.5;
    }
    return v;
  }
`;

/**
 * High-Detail Procedural Planetary Terrain & Surface Material
 * Responds dynamically in real time to atmospheric pressure, greenhouse temperature,
 * glacier coverage, liquid ocean sea level, and molten lava fissures.
 */
export function createPlanetTerrainMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: 1.0 },
      uPlanetType: { value: 0 }, // 0=rocky, 1=ocean, 2=gas_giant, 3=ice_giant, 4=desert
      uBaseColor: { value: new THREE.Color('#94A3B8') },
      uCamLocalPos: { value: new THREE.Vector3(0, 0, 3) },
      uSunDir: { value: new THREE.Vector3(1, 0.2, 0).normalize() },
      uSunColor: { value: new THREE.Color('#FFF7E6') },
      uSunDir2: { value: new THREE.Vector3(-1, 0.1, 0).normalize() },
      uSunColor2: { value: new THREE.Color('#FFD1A0') },
      uSunWeight2: { value: 0.0 },
      uScatterColor: { value: new THREE.Color('#38BDF8') },
      uHorizonColor: { value: new THREE.Color('#F59E0B') },
      uTotalPressure: { value: 1.0 },
      uIceCoverage: { value: 0.1 },
      uOceanCoverage: { value: 0.0 },
      uLavaIntensity: { value: 0.0 },
      uHazeDensity: { value: 0.15 },
      uVegetationCoverage: { value: 0.0 },
      uMoistureLevel: { value: 0.0 },
      uCloudDensity: { value: 0.42 },
      uCloudRotY: { value: 0.0 },
      uCloudShadowEnabled: { value: 1.0 },
      uSeasonShiftNorth: { value: 0.0 },
      uSeasonalTempDelta: { value: 0.0 },
      uEclipseDim: { value: 1.0 },
      uLunarEclipse: { value: 0.0 },
      uLunarShadowActive: { value: 0.0 },
      uLunarMoonCenterRp: { value: new THREE.Vector3(0, 0, 5) },
      uLunarMoonRadiusRp: { value: 0.25 },
      uLunarTotality: { value: 0.0 },
      uRocheDisruption: { value: 0.0 },
      uInsolation: { value: 1.0 },
    },
    vertexShader: `
      uniform float uSeed;
      uniform float uPlanetType;
      uniform float uOceanCoverage;
      uniform float uIceCoverage;

      varying vec3 vUnitPos;
      varying vec3 vWorldUnitPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElev;
      varying float vRidge;

      ${PLANET_NOISE_GLSL}

      void main() {
        vec3 unitP = normalize(position);
        vUnitPos = unitP;
        vWorldUnitPos = normalize(mat3(modelMatrix) * unitP);

        float isGiant = step(1.5, uPlanetType) * (1.0 - step(3.5, uPlanetType));
        vec3 sampleP = unitP * 2.8 + vec3(uSeed * 1.37, uSeed * 2.11, uSeed * 0.73);
        float cont = pFbm(sampleP);
        float ridge = pRidged(sampleP * 2.2);
        float detail = pNoise(sampleP * 7.5);
        float elev = mix(cont * 0.72 + ridge * 0.42 + detail * 0.12 - 0.56, 0.0, isGiant);

        float seaLevel = mix(-0.35, 0.22, clamp(uOceanCoverage, 0.0, 1.0));
        float effectiveElev = elev;
        if (isGiant < 0.5 && uOceanCoverage > 0.01 && elev < seaLevel) {
          effectiveElev = mix(elev, seaLevel, 0.85);
        }

        float dispAmp = isGiant > 0.5 ? 0.0 : 0.0032;
        vec3 displacedPos = unitP * (1.0 + clamp(effectiveElev, -0.45, 0.55) * dispAmp);

        vElev = elev;
        vRidge = ridge;

        vec4 worldPosition = modelMatrix * vec4(displacedPos, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uPlanetType;
      uniform vec3 uBaseColor;
      uniform vec3 uCamLocalPos;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir2;
      uniform vec3 uSunColor2;
      uniform float uSunWeight2;
      uniform vec3 uScatterColor;
      uniform vec3 uHorizonColor;
      uniform float uTotalPressure;
      uniform float uIceCoverage;
      uniform float uOceanCoverage;
      uniform float uLavaIntensity;
      uniform float uHazeDensity;
      uniform float uVegetationCoverage;
      uniform float uMoistureLevel;
      uniform float uCloudDensity;
      uniform float uCloudRotY;
      uniform float uCloudShadowEnabled;
      uniform float uSeasonShiftNorth;
      uniform float uSeasonalTempDelta;
      uniform float uEclipseDim;
      uniform float uLunarEclipse;
      uniform float uLunarShadowActive;
      uniform vec3 uLunarMoonCenterRp;
      uniform float uLunarMoonRadiusRp;
      uniform float uLunarTotality;
      uniform float uRocheDisruption;
      uniform float uInsolation;

      varying vec3 vUnitPos;
      varying vec3 vWorldUnitPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vElev;
      varying float vRidge;

      ${PLANET_NOISE_GLSL}

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 L2 = normalize(uSunDir2);
        vec3 V = normalize(uCamLocalPos - vWorldPos);
        vec3 unitP = normalize(vUnitPos);
        vec3 worldUnit = normalize(vWorldUnitPos);

        bool isGas = abs(uPlanetType - 2.0) < 0.4;
        bool isIceGiant = abs(uPlanetType - 3.0) < 0.4;
        bool isDesert = abs(uPlanetType - 4.0) < 0.4;
        bool isOceanType = abs(uPlanetType - 1.0) < 0.4;

        vec3 sp = unitP * 4.5 + vec3(uSeed * 1.37, uSeed * 2.11, uSeed * 0.73);
        float micro = pFbm(sp * 3.2);
        float micro2 = pNoise(sp * 11.0);

        vec3 albedo = uBaseColor;
        vec3 emissive = vec3(0.0);
        float shininess = 12.0;
        float specStrength = 0.08;

        if (isGas || isIceGiant) {
          float lat = unitP.y;
          float turb = pFbm(vec3(unitP.x * 3.5 + uTime * 0.015, lat * 6.0, unitP.z * 3.5));
          float bands = 0.5 + 0.5 * sin(lat * (isGas ? 24.0 : 14.0) + turb * 4.6 + uSeed);
          float storm = smoothstep(0.68, 0.92, pNoise(vec3(unitP.x * 4.2, lat * 5.0, unitP.z * 4.2) + vec3(0.0, 0.0, uSeed)));
          vec3 darkBand = uBaseColor * 0.55;
          vec3 lightBand = mix(uBaseColor, vec3(0.95, 0.92, 0.86), 0.45);
          if (isIceGiant) {
            lightBand = mix(uBaseColor, uScatterColor, 0.48);
          }
          albedo = mix(darkBand, lightBand, bands);
          albedo = mix(albedo, mix(lightBand, vec3(1.0, 0.72, 0.52), 0.5), storm * 0.65);
          albedo = mix(albedo, uScatterColor, clamp(uHazeDensity * 0.28, 0.0, 0.35));
          if (uLavaIntensity > 0.05) {
            emissive += vec3(0.95, 0.28, 0.06) * uLavaIntensity * (1.0 - bands) * 0.45;
          }
          shininess = 18.0;
          specStrength = 0.14;
        } else {
          // Perturb normal slightly for rocky/desert crater & ridge shading
          vec3 gradHint = vec3(micro - 0.5, micro2 - 0.5, vRidge - 0.5);
          N = normalize(N + gradHint * 0.22);

          vec3 rockDark = uBaseColor * 0.52;
          vec3 rockMid = uBaseColor;
          vec3 rockHigh = mix(uBaseColor, vec3(0.84, 0.80, 0.76), 0.44);
          vec3 terrainCol = mix(rockDark, rockMid, smoothstep(-0.22, 0.12, vElev));
          terrainCol = mix(terrainCol, rockHigh, smoothstep(0.14, 0.45, vElev));

          float absLat = abs(unitP.y);
          float seaLevel = mix(-0.35, 0.22, clamp(uOceanCoverage, 0.0, 1.0));
          float altAboveSea = vElev - seaLevel;
          float oceanMask = (uOceanCoverage > 0.01) ? smoothstep(seaLevel + 0.025, seaLevel - 0.018, vElev) : 0.0;

          float humidityNoise = pFbm(sp * 1.65 + vec3(4.2, 1.7, 9.1));
          float localMoisture = clamp(
            uMoistureLevel * 0.95 + (humidityNoise - 0.45) * 0.55 - smoothstep(0.08, 0.34, altAboveSea) * 0.35,
            0.0,
            1.0
          );

          if (isDesert && uVegetationCoverage < 0.15) {
            vec3 dune = mix(vec3(0.76, 0.46, 0.24), vec3(0.92, 0.68, 0.42), micro);
            terrainCol = mix(terrainCol, dune, 0.68);
          } else if (isOceanType && uOceanCoverage > 0.08) {
            vec3 fertileSoil = mix(vec3(0.32, 0.30, 0.20), vec3(0.42, 0.40, 0.28), micro);
            terrainCol = mix(terrainCol, fertileSoil, 0.45 * (1.0 - smoothstep(0.22, 0.42, altAboveSea)));
          }

          // Multi-biome Vegetation Layer (Rainforest -> Temperate -> Taiga/Tundra -> Savanna)
          if (uVegetationCoverage > 0.01 && oceanMask < 0.95) {
            vec3 tropical = vec3(0.05, 0.25, 0.08);
            vec3 temperate = mix(vec3(0.11, 0.35, 0.12), vec3(0.23, 0.42, 0.15), micro2);
            vec3 taiga = mix(vec3(0.08, 0.21, 0.11), vec3(0.30, 0.33, 0.20), smoothstep(0.62, 0.80, absLat));
            vec3 savanna = vec3(0.46, 0.44, 0.18);

            vec3 biomeVeg = mix(tropical, temperate, smoothstep(0.18, 0.38, absLat));
            biomeVeg = mix(biomeVeg, taiga, smoothstep(0.50, 0.72, absLat));
            biomeVeg = mix(savanna, biomeVeg, smoothstep(0.18, 0.56, localMoisture));

            float latBio = 1.0 - smoothstep(0.68, 0.92, absLat);
            float altBio = smoothstep(-0.004, 0.018, altAboveSea) * (1.0 - smoothstep(0.18, 0.38, altAboveSea));
            float canopyNoise = smoothstep(0.20, 0.74, micro * 0.65 + micro2 * 0.35);

            // Automatic seasonal vegetation tone shift (lush summer vs autumn/dormant winter)
            float seasonStrength = clamp(uSeasonalTempDelta / 22.0, 0.0, 1.0);
            float localSeason = unitP.y * uSeasonShiftNorth; // +summer, -winter
            float winterDormant = smoothstep(-0.08, -0.58, localSeason) * seasonStrength * smoothstep(0.16, 0.56, absLat);
            vec3 dormantCol = mix(vec3(0.42, 0.34, 0.16), vec3(0.32, 0.27, 0.20), smoothstep(0.45, 0.78, absLat));
            biomeVeg = mix(biomeVeg, dormantCol, winterDormant * 0.72);
            biomeVeg *= mix(1.0, 1.12, smoothstep(0.15, 0.65, localSeason) * seasonStrength * 0.55);

            float bioMask = clamp(
              uVegetationCoverage * 1.45 * (0.28 + 0.72 * localMoisture) * latBio * altBio * (0.45 + 0.55 * canopyNoise),
              0.0,
              1.0
            ) * (1.0 - oceanMask);
            terrainCol = mix(terrainCol, biomeVeg, bioMask);
          }

          // Dendritic River Channels & Riparian Valleys draining to ocean level
          float riverMask = 0.0;
          if (uMoistureLevel > 0.10 && uIceCoverage < 0.88 && altAboveSea > -0.008 && altAboveSea < 0.30) {
            float rVal1 = 1.0 - abs(pNoise(unitP * 11.5 + vec3(uSeed * 2.1, micro * 1.3, -uSeed * 1.4)) * 2.0 - 1.0);
            float rVal2 = 1.0 - abs(pNoise(unitP * 23.0 + vec3(-uSeed * 1.7, micro2 * 0.8, uSeed * 2.9)) * 2.0 - 1.0);
            float watershed = smoothstep(0.34, 0.72, humidityNoise);
            float slopeFade = smoothstep(-0.006, 0.014, altAboveSea) * (1.0 - smoothstep(0.12, 0.28, altAboveSea));
            float mainRiver = smoothstep(0.925 - uMoistureLevel * 0.038, 0.985, rVal1) * watershed;
            float tributary = smoothstep(0.945 - uMoistureLevel * 0.025, 0.99, rVal2) * watershed * 0.75;
            riverMask = clamp(max(mainRiver, tributary) * slopeFade * (1.0 - oceanMask), 0.0, 1.0);

            if (uVegetationCoverage > 0.03) {
              float riparian = smoothstep(0.84, 0.935, rVal1) * watershed * slopeFade * (1.0 - oceanMask) * (1.0 - riverMask);
              terrainCol = mix(terrainCol, vec3(0.12, 0.38, 0.14), riparian * smoothstep(0.03, 0.25, uVegetationCoverage) * 0.82);
            }
            vec3 riverCol = mix(vec3(0.05, 0.24, 0.44), vec3(0.08, 0.36, 0.56), smoothstep(0.05, 0.0, altAboveSea));
            terrainCol = mix(terrainCol, riverCol, riverMask);
          }

          // Dynamic Liquid Ocean Level
          float shoreDepth = clamp((seaLevel - vElev) * 6.5, 0.0, 1.0);
          vec3 deepSea = mix(vec3(0.03, 0.13, 0.32), vec3(0.06, 0.32, 0.52), 1.0 - shoreDepth);
          vec3 foamLine = vec3(0.68, 0.86, 0.96);
          vec3 oceanCol = mix(deepSea, foamLine, smoothstep(0.08, 0.0, shoreDepth) * 0.45);
          terrainCol = mix(terrainCol, oceanCol, oceanMask);
          float waterMask = max(oceanMask, riverMask);
          shininess = mix(10.0, 64.0, waterMask);
          specStrength = mix(0.06, 0.68, waterMask);

          // Dynamic Glacier & Polar Ice Cap Expansion (modulated by automatic axial-tilt seasons)
          float seasonIceShift = clamp(uSeasonalTempDelta / 36.0, 0.0, 0.30) * (-sign(unitP.y) * uSeasonShiftNorth) * smoothstep(0.05, 0.38, absLat);
          float effectiveIceCov = clamp(uIceCoverage + seasonIceShift, 0.0, 1.0);
          float iceThreshold = 1.18 - effectiveIceCov * 1.38;
          float iceScore = absLat * 0.72 + clamp(vElev, -0.2, 0.6) * 0.48 + micro * 0.18;
          float iceMask = (effectiveIceCov > 0.01) ? smoothstep(iceThreshold, iceThreshold + 0.16, iceScore) : 0.0;
          vec3 iceCol = mix(vec3(0.46, 0.56, 0.68), vec3(0.68, 0.77, 0.86), micro2);
          terrainCol = mix(terrainCol, iceCol, iceMask);
          shininess = mix(shininess, 28.0, iceMask * 0.5);
          specStrength = mix(specStrength, 0.16, iceMask * 0.5);

          // Dynamic Molten Lava Rifts & Magma Oceans (> 880 K)
          if (uLavaIntensity > 0.01) {
            float crackNoise = 1.0 - abs(pNoise(sp * 3.8 + vec3(uTime * 0.03, 0.0, 0.0)) * 2.0 - 1.0);
            float basinMelt = smoothstep(0.18, -0.26, vElev);
            float crackGlow = smoothstep(0.86 - uLavaIntensity * 0.34, 0.98, crackNoise);
            float lavaMask = clamp(max(crackGlow, basinMelt * smoothstep(0.25, 0.95, uLavaIntensity)), 0.0, 1.0) * uLavaIntensity;
            vec3 basalt = mix(vec3(0.09, 0.07, 0.07), vec3(0.22, 0.11, 0.08), micro);
            terrainCol = mix(terrainCol, basalt, clamp(uLavaIntensity * 0.72, 0.0, 0.85));
            vec3 magmaCol = mix(vec3(0.96, 0.22, 0.04), vec3(1.0, 0.78, 0.22), clamp(crackGlow + lavaMask * 0.5, 0.0, 1.0));
            emissive += magmaCol * lavaMask * 1.95;
          }

          albedo = terrainCol;
        }

        // Physical Lighting + Real-Time Projected Cloud Shadows + Twilight Terminator + Optional Binary 2nd Sun
        float ndotl = dot(N, L);
        float diffuse = smoothstep(-0.08, 0.92, ndotl);

        float cloudShadow = 1.0;
        if (uCloudShadowEnabled > 0.5 && uCloudDensity > 0.015 && uTotalPressure > 0.002 && ndotl > -0.05) {
          float sunDotW = max(0.06, dot(worldUnit, L));
          float rayStep = min(0.085, 0.015 / sunDotW);
          vec3 cloudWorldDir = normalize(worldUnit + L * rayStep);
          float cRot = cos(uCloudRotY);
          float sRot = sin(uCloudRotY);
          vec3 cloudLocalDir = vec3(
            cloudWorldDir.x * cRot - cloudWorldDir.z * sRot,
            cloudWorldDir.y,
            cloudWorldDir.x * sRot + cloudWorldDir.z * cRot
          );
          vec3 csp = normalize(cloudLocalDir) * 4.2 + vec3(uTime * 0.025 + uSeed * 1.1, uSeed * 0.7, -uTime * 0.018);
          float cc1 = pFbm(csp);
          float cc2 = pFbm(csp * 2.4 + vec3(cc1 * 1.6));
          float cRaw = cc1 * 0.62 + cc2 * 0.48;
          float cThresh = mix(0.84, 0.34, clamp(uCloudDensity, 0.0, 1.0));
          float cAlpha = smoothstep(cThresh, cThresh + 0.24, cRaw) * clamp(0.28 + uCloudDensity * 0.78, 0.0, 0.94);
          cloudShadow = 1.0 - cAlpha * 0.62 * smoothstep(-0.04, 0.24, ndotl);
        }

        float twilight = exp(-pow((ndotl + 0.02) * 5.2, 2.0)) * smoothstep(0.0, 0.25, uTotalPressure);
        vec3 H = normalize(L + V);
        float spec = pow(max(0.0, dot(N, H)), shininess) * specStrength * smoothstep(-0.02, 0.25, ndotl) * cloudShadow;

        // Close-range surface relief (strictly active near planet surface so orbital view is unchanged)
        float camAlt = max(0.0, length(uCamLocalPos) - 1.0);
        float surfFactor = 1.0 - smoothstep(0.015, 0.22, camAlt);
        if (surfFactor > 0.01 && !isGas && !isIceGiant) {
          float fineA = pNoise(unitP * 58.0 + vec3(uSeed * 2.3));
          float fineB = pNoise(unitP * 165.0 + vec3(-uSeed * 1.7, fineA * 1.4, uSeed * 0.9));
          float ridgeDetail = 1.0 - abs(fineA * 2.0 - 1.0);
          float detailMod = mix(0.68, 1.24, fineA * 0.55 + fineB * 0.30 + ridgeDetail * 0.15);
          albedo *= mix(1.0, detailMod, surfFactor * 0.85);
          N = normalize(N + vec3(fineA - 0.5, fineB - 0.5, ridgeDetail - 0.5) * (0.38 * surfFactor));
        }

        // Keep planetary surface albedo true under neutral white starlight; scale gently by insolation
        // and clamp diffuse below the bloom threshold so ice/snow worlds never erupt into white halos
        float insolLight = clamp(pow(max(0.01, uInsolation), 0.26), 0.28, 1.12);
        vec3 ambient = albedo * (0.048 + 0.042 * clamp(uTotalPressure * 0.4, 0.0, 1.0));
        vec3 direct = (albedo * diffuse * 0.96 * cloudShadow + vec3(spec) * 0.65) * insolLight * uEclipseDim;
        vec3 lit = min(ambient + direct, vec3(0.82));
        lit += albedo * uHorizonColor * twilight * 0.18 * insolLight * uEclipseDim;

        // Secondary binary companion sun contribution (neutral intensity on surface albedo)
        if (uSunWeight2 > 0.005) {
          float ndotl2 = dot(N, L2);
          float diff2 = smoothstep(-0.08, 0.92, ndotl2);
          vec3 H2 = normalize(L2 + V);
          float spec2 = pow(max(0.0, dot(N, H2)), shininess) * specStrength * smoothstep(-0.02, 0.25, ndotl2);
          float twi2 = exp(-pow((ndotl2 + 0.02) * 5.2, 2.0)) * smoothstep(0.0, 0.25, uTotalPressure);
          lit += (albedo * diff2 * 1.05 + vec3(spec2) + albedo * uHorizonColor * twi2 * 0.16) * uSunWeight2;
        }

        float lunarUmbraMask = 0.0;
        if (uLunarShadowActive > 0.5) {
          vec3 qRp = uLunarMoonCenterRp + normalize(vWorldUnitPos) * uLunarMoonRadiusRp;
          float sProj = -dot(qRp, L);
          float sPerp = length(qRp + sProj * L);
          float sUmbraR = 0.96;
          float sPenumbraR = 1.24;
          float inBack = step(0.0, sProj);
          lunarUmbraMask = inBack * (1.0 - smoothstep(sUmbraR - 0.045, sUmbraR + 0.025, sPerp));
          float penumbraMask = inBack * (1.0 - smoothstep(sUmbraR, sPenumbraR, sPerp));
          // Penumbra stays nearly full brightness; umbra cuts a crisp dark/black shadow arc
          lit *= mix(1.0, 0.90, penumbraMask);
          vec3 darkUmbra = lit * 0.038;
          float totalityRed = clamp(uLunarTotality, 0.0, 1.0);
          vec3 bloodUmbra = albedo * vec3(0.62, 0.16, 0.06) * (0.28 + 0.62 * diffuse);
          vec3 umbraFinal = mix(darkUmbra, bloodUmbra, totalityRed);
          lit = mix(lit, umbraFinal, lunarUmbraMask);
        } else if (uLunarEclipse > 0.001) {
          float blood = clamp(uLunarEclipse, 0.0, 1.0);
          vec3 umbraTint = mix(lit * 0.045, albedo * vec3(0.60, 0.16, 0.06) * (0.28 + 0.60 * diffuse), clamp(uLunarTotality, 0.0, 1.0));
          lit = mix(lit, umbraTint, blood * 0.92);
        }

        float ndotv = max(0.0, dot(N, V));
        float atmoScale = smoothstep(0.0, 0.3, uTotalPressure) * clamp(0.42 + 0.30 * log(1.0 + uTotalPressure), 0.32, 0.95);
        float dayLitGate = smoothstep(-0.22, 0.45, max(ndotl, uSunWeight2 > 0.05 ? dot(N, L2) : -1.0));
        // Attenuate grazing orbital fresnel near the surface so terrain never turns into a flat cyan bezel
        float fresnelPow = mix(3.0, 5.5, surfFactor);
        float fresnelGain = mix(0.44, 0.24, surfFactor);
        float eclipseFresnelCut = uLunarShadowActive > 0.5 ? (1.0 - lunarUmbraMask * 0.88) : (1.0 - clamp(uLunarEclipse, 0.0, 1.0) * 0.82);
        float fresnel = pow(1.0 - ndotv, fresnelPow) * atmoScale * dayLitGate * uEclipseDim * eclipseFresnelCut;

        // Tidal disruption fracture glow & molten magma seams inside the Roche limit
        if (uRocheDisruption > 0.005) {
          float rd = clamp(uRocheDisruption, 0.0, 1.0);
          float crackNoiseA = abs(sin((vUnitPos.x * 11.5 + vUnitPos.y * 7.2 + uSeed * 3.1) + pFbm(vUnitPos * 5.2 + vec3(uSeed)) * 4.4));
          float crackNoiseB = abs(sin((vUnitPos.z * 13.0 - vUnitPos.x * 8.4 + uSeed * 1.7) + pFbm(vUnitPos * 8.6 - vec3(uSeed)) * 3.8));
          float fissure = pow(clamp(1.0 - min(crackNoiseA, crackNoiseB), 0.0, 1.0), mix(14.0, 3.2, rd));
          float glowMask = smoothstep(0.25, 0.95, fissure) * (0.35 + 0.65 * rd);
          vec3 magmaCol = mix(vec3(0.95, 0.24, 0.04), vec3(1.0, 0.88, 0.42), clamp(glowMask * 1.2 + rd * 0.35, 0.0, 1.0));
          emissive += magmaCol * glowMask * (0.8 + rd * 2.2);
          // Slight scorching & glowing rim along stretched equator
          float eqStress = pow(1.0 - abs(vUnitPos.y), 2.5) * rd * 0.35;
          emissive += vec3(0.85, 0.22, 0.05) * eqStress;
        }

        vec3 hazeTint = uScatterColor * mix(1.12, 0.65 * insolLight, surfFactor);
        vec3 finalCol = mix(lit, hazeTint, clamp(fresnel * fresnelGain, 0.0, fresnelGain)) + emissive;

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

/**
 * Dynamic Rotating Planetary Cloud & Weather Deck
 */
export function createPlanetCloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: 1.0 },
      uCloudDensity: { value: 0.42 },
      uTotalPressure: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(1, 0.2, 0).normalize() },
      uSunColor: { value: new THREE.Color('#FFF7E6') },
      uSunDir2: { value: new THREE.Vector3(-1, 0.1, 0).normalize() },
      uSunColor2: { value: new THREE.Color('#FFD1A0') },
      uSunWeight2: { value: 0.0 },
      uCloudColor: { value: new THREE.Color('#F1F5F9') },
      uHorizonColor: { value: new THREE.Color('#F59E0B') },
      uInsideSurface: { value: 0.0 },
      uEclipseDim: { value: 1.0 },
      uLunarEclipse: { value: 0.0 },
      uLunarShadowActive: { value: 0.0 },
      uLunarMoonCenterRp: { value: new THREE.Vector3(0, 0, 5) },
      uLunarMoonRadiusRp: { value: 0.25 },
      uLunarTotality: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vUnitPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUnitPos = normalize(position);
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uCloudDensity;
      uniform float uTotalPressure;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir2;
      uniform vec3 uSunColor2;
      uniform float uSunWeight2;
      uniform vec3 uCloudColor;
      uniform vec3 uHorizonColor;
      uniform float uInsideSurface;
      uniform float uEclipseDim;
      uniform float uLunarEclipse;
      uniform float uLunarShadowActive;
      uniform vec3 uLunarMoonCenterRp;
      uniform float uLunarMoonRadiusRp;
      uniform float uLunarTotality;

      varying vec3 vUnitPos;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      ${PLANET_NOISE_GLSL}

      void main() {
        if (uCloudDensity <= 0.015 || uTotalPressure <= 0.002) discard;

        vec3 sp = normalize(vUnitPos) * 4.2 + vec3(uTime * 0.025 + uSeed * 1.1, uSeed * 0.7, -uTime * 0.018);
        float c1 = pFbm(sp);
        float c2 = pFbm(sp * 2.4 + vec3(c1 * 1.6));
        float rawCloud = c1 * 0.62 + c2 * 0.48;

        float thresh = mix(0.84, 0.34, clamp(uCloudDensity, 0.0, 1.0));
        float cloudAlpha = smoothstep(thresh, thresh + 0.24, rawCloud) * clamp(0.28 + uCloudDensity * 0.78, 0.0, 0.94);
        if (cloudAlpha < 0.01) discard;

        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        float ndotl = dot(N, L);
        float dayLit = smoothstep(-0.18, 0.45, ndotl);
        float twilight = exp(-pow((ndotl + 0.04) * 5.0, 2.0));

        float combinedDay = dayLit;
        // Neutral white illumination preserves true cloud deck color under colored stars
        vec3 col = uCloudColor * (0.045 + 0.98 * dayLit * uEclipseDim) + uHorizonColor * twilight * 0.28 * uEclipseDim;
        if (uSunWeight2 > 0.005) {
          float ndotl2 = dot(N, normalize(uSunDir2));
          float day2 = smoothstep(-0.18, 0.45, ndotl2);
          float twi2 = exp(-pow((ndotl2 + 0.04) * 5.0, 2.0));
          col += (uCloudColor * day2 * 0.85 + uHorizonColor * twi2 * 0.18) * uSunWeight2;
          combinedDay = max(combinedDay, day2 * uSunWeight2);
        }
        if (uLunarShadowActive > 0.5) {
          vec3 qRp = uLunarMoonCenterRp + normalize(vWorldNormal) * uLunarMoonRadiusRp;
          float sProj = -dot(qRp, L);
          float sPerp = length(qRp + sProj * L);
          float sUmbraR = 0.96;
          float sPenumbraR = 1.24;
          float inBack = step(0.0, sProj);
          float umbraMask = inBack * (1.0 - smoothstep(sUmbraR - 0.045, sUmbraR + 0.025, sPerp));
          float penumbraMask = inBack * (1.0 - smoothstep(sUmbraR, sPenumbraR, sPerp));
          col *= mix(1.0, 0.90, penumbraMask);
          vec3 darkUmbra = col * 0.045;
          vec3 bloodUmbra = uCloudColor * vec3(0.58, 0.18, 0.08) * (0.28 + 0.52 * dayLit);
          col = mix(col, mix(darkUmbra, bloodUmbra, clamp(uLunarTotality, 0.0, 1.0)), umbraMask);
        } else if (uLunarEclipse > 0.001) {
          float blood = clamp(uLunarEclipse, 0.0, 1.0);
          vec3 umbraTint = mix(col * 0.045, uCloudColor * vec3(0.55, 0.18, 0.09) * (0.28 + 0.52 * dayLit), clamp(uLunarTotality, 0.0, 1.0));
          col = mix(col, umbraTint, blood * 0.90);
        }

        float nightAlphaFade = uInsideSurface > 0.5 ? mix(0.16, 1.0, combinedDay) : mix(0.32, 1.0, combinedDay);
        gl_FragColor = vec4(col, cloudAlpha * nightAlphaFade * (uInsideSurface > 0.5 ? 0.68 : 0.88));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Rayleigh + Mie Planetary Atmosphere Limb (Orbit View) & Inner Sky Dome (Surface Observatory View)
 */
export function createPlanetAtmosphereDomeMaterial(isInnerSky: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCamLocalPos: { value: new THREE.Vector3(0, 0, 3) },
      uSunDir: { value: new THREE.Vector3(1, 0.2, 0).normalize() },
      uSunColor: { value: new THREE.Color('#FFF7E6') },
      uSunDir2: { value: new THREE.Vector3(-1, 0.1, 0).normalize() },
      uSunColor2: { value: new THREE.Color('#FFD1A0') },
      uSunWeight2: { value: 0.0 },
      uScatterColor: { value: new THREE.Color('#38BDF8') },
      uHorizonColor: { value: new THREE.Color('#F59E0B') },
      uTotalPressure: { value: 1.0 },
      uHazeDensity: { value: 0.15 },
      uEclipseDim: { value: 1.0 },
      uShowGround: { value: 1.0 },
      uInsolation: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: isInnerSky
      ? `
        uniform vec3 uCamLocalPos;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir2;
        uniform vec3 uSunColor2;
        uniform float uSunWeight2;
        uniform vec3 uScatterColor;
        uniform vec3 uHorizonColor;
        uniform float uTotalPressure;
        uniform float uHazeDensity;
        uniform float uEclipseDim;
        uniform float uShowGround;
        uniform float uInsolation;

        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        float kastenAirmass(float cosZ) {
          float mu = clamp(cosZ, 0.0, 1.0);
          float elevDeg = asin(mu) * 57.2957795;
          float base = 1.0 / max(0.028, mu + 0.15 * pow(elevDeg + 3.885, -1.253));
          return clamp(base, 1.0, 32.0);
        }

        float phaseRayleigh(float cosTheta) {
          return 0.0596831 * (1.0 + cosTheta * cosTheta);
        }

        float phaseMieHG(float cosTheta, float g) {
          float g2 = g * g;
          float denom = max(0.008, pow(max(0.0001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
          return (1.0 - g2) / (12.5663706 * denom);
        }

        void main() {
          float pBar = max(0.0, uTotalPressure);
          float pGate = smoothstep(0.002, 0.038, pBar);
          float hazeDepth = clamp(uHazeDensity, 0.0, 1.0) * smoothstep(0.01, 0.35, pBar);
          if (pGate <= 0.002 && hazeDepth <= 0.004) discard;

          vec3 obsUp = normalize(uCamLocalPos);
          vec3 rayDir = normalize(vWorldPos - uCamLocalPos);
          vec3 L = normalize(uSunDir);

          float rawRayUp = dot(rayDir, obsUp);
          // Cleanly clear atmosphere beneath the horizon so neither dome nor nadir stars haze over
          float belowFade = smoothstep(-0.08, 0.04, rawRayUp);
          float belowMask = mix(belowFade, smoothstep(-0.14, 0.02, rawRayUp), clamp(uShowGround, 0.0, 1.0));
          float rayUp = clamp(rawRayUp, 0.0, 1.0);
          float horizonBand = pow(1.0 - rayUp, 3.8);
          float viewAir = kastenAirmass(rayUp);

          // Rayleigh lambda^-4 wavelength coefficients (680nm, 550nm, 440nm normalized) blended with planet composition scatter hue
          vec3 scatterPeakNorm = uScatterColor / max(0.05, max(uScatterColor.r, max(uScatterColor.g, uScatterColor.b)));
          vec3 betaRayBase = mix(vec3(0.175, 0.408, 1.0), scatterPeakNorm, 0.62);
          float pScale = pow(pBar, 0.90) * pGate;
          vec3 betaR = betaRayBase * (0.24 * pScale);
          float betaM = (0.036 + hazeDepth * 0.22) * pScale;

          // Optical depth & view transmittance along observer sightline (capped so horizon never becomes a hard opaque wall)
          vec3 tauView = betaR * (min(viewAir, 14.0) * 0.72) + vec3(betaM * min(viewAir, 14.0) * 0.48);
          float tauMean = dot(tauView, vec3(0.28, 0.36, 0.36));
          float scatterFrac = 1.0 - exp(-tauMean * 0.85);
          float rayleighCover = clamp(1.0 - exp(-pBar * 1.95), 0.0, 0.96) * pGate;

          // Primary sun geometry & Beer-Lambert solar transmittance through atmosphere
          float sunElev = dot(obsUp, L);
          float sunAir = kastenAirmass(sunElev);
          float dayVis = smoothstep(-0.20, 0.08, sunElev);
          float starMaskDay = smoothstep(-0.14, 0.14, sunElev);
          float sunAboveHor = smoothstep(-0.14, 0.07, sunElev);
          float cosTheta = dot(rayDir, L);
          float cosSun = max(0.0, cosTheta);

          vec3 tSun = exp(-(betaR * (sunAir * 0.56) + vec3(betaM * sunAir * 0.44)));
          float twiMix = smoothstep(0.32, -0.05, sunElev);
          float twiArg = (sunElev + 0.025) * 5.6;
          float twiBand = exp(-(twiArg * twiArg));

          // Preserve bright true atmospheric scattering hue in daytime; shift cleanly into star-tinted twilight via Beer-Lambert transmittance
          vec3 dayLight = mix(vec3(1.0), uSunColor, 0.12);
          vec3 twiLight = mix(uHorizonColor, uSunColor, 0.58) * mix(vec3(1.0), tSun * 1.65, 0.68);
          vec3 solarIllum = mix(dayLight, twiLight, twiMix * 0.85);

          float pR = phaseRayleigh(cosTheta);
          float gMie = mix(0.72, 0.84, hazeDepth);
          float pM = min(phaseMieHG(cosTheta, gMie), 7.5);

          // Multi-scatter bright sky lift keeps 1 bar daylight bright & luminous (never dark!)
          float multiLift = (1.0 - exp(-pBar * 1.8)) * pGate;
          vec3 horizonGlow = mix(uScatterColor * 0.92, mix(uHorizonColor, uSunColor, 0.42) * 1.18, clamp(twiBand * 0.82 + hazeDepth * 0.55 + horizonBand * 0.28, 0.0, 1.0));
          vec3 rayleighSky = mix(betaRayBase, horizonGlow, horizonBand * 0.68) * (pR * 10.5 + 0.58 + 0.62 * multiLift) * solarIllum;
          vec3 mieSky = mix(vec3(1.0), uSunColor, 0.55) * mix(vec3(1.0), tSun, 0.52) * pM * (0.14 + hazeDepth * 0.48) * (0.45 + 0.55 * scatterFrac) * sunAboveHor;
          float cSafe = max(0.0001, cosSun);
          float solarGlare = (pow(cSafe, 14.0) * 0.58 + pow(cSafe, 96.0) * 1.25 + pow(cSafe, 420.0) * 2.55) * sunAboveHor;
          vec3 glareCol = mix(uSunColor, vec3(1.0, 0.99, 0.96), 0.58) * solarGlare * (0.48 + 0.52 * scatterFrac + 0.35 * hazeDepth);

          vec3 skyHdr = (rayleighSky * (0.76 + 0.68 * scatterFrac + 0.52 * multiLift) + mieSky) * dayVis + glareCol;
          skyHdr += mix(uHorizonColor, uSunColor, 0.52) * twiBand * (0.34 + 0.66 * horizonBand) * clamp(0.32 + multiLift * 0.72, 0.32, 1.0);

          float maxStarMask = starMaskDay * (0.65 + 0.35 * max(horizonBand, cSafe * cSafe));
          float maxDayVis = dayVis;
          float maxTwiBand = twiBand;
          float sunPunch = pow(cSafe, 180.0) * sunAboveHor;

          if (uSunWeight2 > 0.005) {
            vec3 L2 = normalize(uSunDir2);
            float se2 = dot(obsUp, L2);
            float sa2 = kastenAirmass(se2);
            float dVis2 = smoothstep(-0.20, 0.08, se2);
            float sm2 = smoothstep(-0.14, 0.14, se2);
            float sAbove2 = smoothstep(-0.14, 0.07, se2);
            float ct2 = dot(rayDir, L2);
            float cs2 = max(0.0001, ct2);
            vec3 tSun2 = exp(-(betaR * (sa2 * 0.56) + vec3(betaM * sa2 * 0.44)));
            float tm2 = smoothstep(0.32, -0.05, se2);
            float tb2Arg = (se2 + 0.025) * 5.6;
            float tb2 = exp(-(tb2Arg * tb2Arg));
            vec3 dl2 = mix(vec3(1.0), uSunColor2, 0.12);
            vec3 tl2 = mix(uHorizonColor, uSunColor2, 0.58) * mix(vec3(1.0), tSun2 * 1.65, 0.68);
            vec3 si2 = mix(dl2, tl2, tm2 * 0.85);
            float pR2 = phaseRayleigh(ct2);
            float pM2 = min(phaseMieHG(ct2, gMie), 7.5);
            vec3 rSky2 = mix(betaRayBase, horizonGlow, horizonBand * 0.68) * (pR2 * 10.5 + 0.58 + 0.62 * multiLift) * si2;
            vec3 mSky2 = mix(vec3(1.0), uSunColor2, 0.55) * mix(vec3(1.0), tSun2, 0.52) * pM2 * (0.14 + hazeDepth * 0.48) * (0.45 + 0.55 * scatterFrac) * sAbove2;
            float sg2 = (pow(cs2, 14.0) * 0.48 + pow(cs2, 96.0) * 1.05 + pow(cs2, 420.0) * 1.95) * sAbove2;
            vec3 gl2 = mix(uSunColor2, vec3(1.0, 0.99, 0.96), 0.58) * sg2 * (0.48 + 0.52 * scatterFrac + 0.35 * hazeDepth);
            skyHdr += ((rSky2 * (0.76 + 0.68 * scatterFrac + 0.52 * multiLift) + mSky2) * dVis2 + gl2 + mix(uHorizonColor, uSunColor2, 0.52) * tb2 * (0.30 + 0.62 * horizonBand) * clamp(0.32 + multiLift * 0.72, 0.32, 1.0)) * uSunWeight2;
            maxStarMask = max(maxStarMask, sm2 * (0.65 + 0.35 * max(horizonBand, cs2 * cs2)) * clamp(uSunWeight2, 0.0, 1.0));
            maxDayVis = max(maxDayVis, dVis2 * uSunWeight2);
            maxTwiBand = max(maxTwiBand, tb2 * uSunWeight2);
            sunPunch = max(sunPunch, pow(cs2, 180.0) * sAbove2 * clamp(uSunWeight2, 0.0, 1.0));
          }

          // High-pressure atmospheric extinction: gently begins around 8-10 bar, strongly dims sky & sun at 20-30+ bar
          float pHigh = max(0.0, pBar - 8.0);
          float hpTrans = exp(-pHigh * 0.042);

          float insolGain = clamp(pow(max(0.005, uInsolation), 0.38), 0.14, 1.32);
          float eclDim = clamp(uEclipseDim, 0.0, 1.0);
          skyHdr *= mix(0.06, 1.0, eclDim) * mix(0.11, 1.0, hpTrans) * insolGain;
          skyHdr += uHorizonColor * (1.0 - eclDim) * horizonBand * 0.28 * maxDayVis * mix(0.14, 1.0, hpTrans) * insolGain;

          // Keep output in linear HDR so OutputPass applies ACESFilmic ONCE (no double tone-mapping!)
          vec3 skyCol = min(skyHdr * 0.72, vec3(1.15));

          // Scale atmospheric opacity with both pressure & real stellar insolation so dim outer-system
          // planets (e.g. 0.04 S⊕) keep crisp deep-space contrast rather than milky fog
          float zenithCover = clamp(rayleighCover * 0.84 + hazeDepth * 0.10, 0.0, 0.94);
          float horizonCover = clamp(rayleighCover * 1.02 + hazeDepth * 0.18, 0.0, 0.95);
          float baseCover = mix(zenithCover, horizonCover, horizonBand) * mix(0.32, 1.0, clamp(insolGain, 0.0, 1.0));
          float twilightReveal = max(maxStarMask, maxTwiBand * 0.42 * (0.35 + 0.65 * horizonBand));
          float skyAlpha = baseCover * (0.02 + 0.98 * twilightReveal) * mix(0.18, 1.0, eclDim) * belowMask;
          // Punch cleanly through the sky at 1-5 bar; smoothly occluded by dense atmosphere at 10-30+ bar
          skyAlpha *= mix(1.0, 0.16, clamp(sunPunch * eclDim * hpTrans, 0.0, 1.0));
          if (skyAlpha < 0.006) discard;

          gl_FragColor = vec4(skyCol, clamp(skyAlpha, 0.0, 0.96));
        }
      `
      : `
        uniform vec3 uCamLocalPos;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir2;
        uniform vec3 uSunColor2;
        uniform float uSunWeight2;
        uniform vec3 uScatterColor;
        uniform vec3 uHorizonColor;
        uniform float uTotalPressure;
        uniform float uHazeDensity;
        uniform float uEclipseDim;

        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;

        void main() {
          float pVis = smoothstep(0.0, 0.18, uTotalPressure);
          if (pVis <= 0.005) discard;

          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(uCamLocalPos - vWorldPos);
          vec3 L = normalize(uSunDir);

          float ndotv = max(0.0, dot(N, V));
          float limb = pow(1.0 - ndotv, 2.9);
          float ndotl = dot(N, L);
          float daySide = smoothstep(-0.28, 0.48, ndotl);
          float twilight = exp(-pow((ndotl + 0.04) * 5.0, 2.0));

          float thickBoost = clamp(0.65 + 0.35 * log(1.0 + uTotalPressure) + uHazeDensity * 0.5, 0.4, 1.35);
          vec3 col = mix(uScatterColor, uHorizonColor, twilight * 0.72) * uSunColor * 1.25;
          float litWeight = daySide * 0.78 + twilight * 0.45;
          if (uSunWeight2 > 0.005) {
            float ndotl2 = dot(N, normalize(uSunDir2));
            float d2 = smoothstep(-0.28, 0.48, ndotl2);
            float t2 = exp(-pow((ndotl2 + 0.04) * 5.0, 2.0));
            col += mix(uScatterColor, uHorizonColor, t2 * 0.72) * uSunColor2 * (d2 * 0.7 + t2 * 0.38) * uSunWeight2;
            litWeight = max(litWeight, (d2 * 0.65 + t2 * 0.35) * uSunWeight2);
          }

          float alpha = limb * litWeight * pVis * thickBoost * clamp(uEclipseDim, 0.06, 1.0);
          if (alpha < 0.008) discard;

          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
    transparent: true,
    depthWrite: false,
    side: isInnerSky ? THREE.BackSide : THREE.FrontSide,
    blending: isInnerSky ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
}

/**
 * Dual-Pole Composition-Driven Aurora Oval Curtain Material (planet_orbit ONLY).
 * Expects cylinder/skirt UVs where u = seamless longitude [0..1], v = altitude [0..1].
 * Blends primary (lower bright edge) and secondary (upper diffuse glow) gas emission colors.
 */
export function createPlanetAuroraMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 0.8 },
      uPrimaryColor: { value: new THREE.Color('#28f55c') },
      uSecondaryColor: { value: new THREE.Color('#f0343d') },
      uSunDir: { value: new THREE.Vector3(1, 0.2, 0).normalize() },
      uWindIndex: { value: 1.0 },
      uIsSouth: { value: 0.0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWindIndex;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        float theta = uv.x * 6.2831853;
        float drift = uTime * (0.45 + 0.25 * clamp(log(1.0 + uWindIndex), 0.0, 2.2));
        float wave =
          sin(theta * 5.0 + drift * 1.1) * 0.012 +
          cos(theta * 9.0 - drift * 1.7 + uv.y * 2.5) * 0.008;
        // Subtle billowing curtain fold toward higher altitudes
        vec3 displaced = position;
        float radialScale = 1.0 + wave * (0.35 + uv.y * 1.65);
        displaced.x *= radialScale;
        displaced.z *= radialScale;

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform vec3 uSunDir;
      uniform float uWindIndex;
      uniform float uIsSouth;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        if (uIntensity <= 0.01) discard;

        float theta = vUv.x * 6.2831853;
        float h = vUv.y;
        float speed = 0.55 + 0.35 * clamp(log(1.0 + uWindIndex), 0.0, 2.2);
        float t = uTime * speed + uIsSouth * 3.17;

        // Vertical plasma striations (seamless periodic in theta)
        float ray1 = 0.5 + 0.5 * sin(theta * 18.0 + sin(theta * 5.0 + t * 0.7) * 1.8 - t * 1.3);
        float ray2 = 0.5 + 0.5 * sin(theta * 34.0 - cos(theta * 7.0 - t * 0.9) * 1.4 + t * 1.8);
        float ray3 = 0.5 + 0.5 * sin(theta * 60.0 + t * 2.4);
        float rays = pow(ray1, 1.6) * 0.52 + pow(ray2, 2.0) * 0.34 + pow(ray3, 2.6) * 0.14;

        // Large-scale auroral arc patchiness / substorm folds
        float patchMask = 0.38 + 0.62 * smoothstep(
          -0.25,
          0.85,
          sin(theta * 3.0 + t * 0.35) * 0.55 + cos(theta * 6.0 - t * 0.52) * 0.45
        );

        // Bright sharp lower emission edge + long diffuse upper glow fading smoothly out
        float baseEdge = smoothstep(0.0, 0.14, h);
        float bodyFade = exp(-h * 3.1);
        float curtainProfile = baseEdge * bodyFade * (0.45 + 0.95 * rays);

        // Nightside substorm & cusp enhancement so aurora shines vividly across the dark limb
        vec3 pDir = normalize(vWorldPos);
        float nightSide = smoothstep(0.45, -0.55, dot(pDir, normalize(uSunDir)));
        float cuspBoost = 0.62 + 0.58 * nightSide;

        // Soft edge fade when viewed edge-on prevents harsh polygon seams
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float grazing = 0.42 + 0.58 * smoothstep(0.0, 0.6, abs(dot(normalize(vWorldNormal), viewDir)));

        // Vertical dual-tone gas emission blend (primary lower -> secondary upper)
        float colMix = smoothstep(0.10, 0.72, h + (1.0 - rays) * 0.12);
        vec3 emission = mix(uPrimaryColor, uSecondaryColor, colMix);
        // Slightly warmer bright lower ionization filament
        emission += uPrimaryColor * exp(-h * 11.0) * 0.55;

        float alpha = curtainProfile * patchMask * cuspBoost * grazing * uIntensity * 1.18;
        if (alpha < 0.004) discard;

        gl_FragColor = vec4(emission * (0.85 + alpha * 0.95), clamp(alpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Animated Magnetosphere Dipole Field Lines, Bow Shock, and Magnetotail Streamers.
 * Uses vertex colors + per-vertex flow parameter `aFlow` for subtle plasma drift pulses.
 */
export function createMagnetosphereLineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.65 },
      uFlowSpeed: { value: 0.38 },
    },
    vertexShader: `
      attribute float aFlow;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vFlow;
      varying float vAlpha;

      void main() {
        vColor = color;
        vFlow = aFlow;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uFlowSpeed;
      varying vec3 vColor;
      varying float vFlow;
      varying float vAlpha;

      void main() {
        float pulse = 0.5 + 0.5 * sin(vFlow * 16.0 - uTime * uFlowSpeed * 6.2831853);
        float glow = 0.72 + 0.42 * pow(pulse, 3.0);
        float alpha = clamp(vAlpha * uOpacity * glow, 0.0, 0.95);
        if (alpha < 0.006) discard;
        gl_FragColor = vec4(vColor * glow, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
  });
}
