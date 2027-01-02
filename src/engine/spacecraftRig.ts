import * as THREE from 'three';

export interface SpacecraftRig {
  group: THREE.Group;
  plumeLeft: THREE.Mesh;
  plumeRight: THREE.Mesh;
  plumeMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

/**
 * Builds a composite 9-part procedural exploration spacecraft (ZERO primitive boxes).
 * Oriented pointing along -Z (Three.js forward convention) with +Y up.
 */
export function buildSpacecraftRig(): SpacecraftRig {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xdce4ee,
    metalness: 0.72,
    roughness: 0.28,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.85,
    roughness: 0.36,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    metalness: 0.55,
    roughness: 0.32,
    emissive: new THREE.Color(0x0c4a6e),
    emissiveIntensity: 0.45,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: new THREE.Color(0x082f49),
    emissiveIntensity: 0.35,
  });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(hullMat, trimMat, accentMat, canopyMat, plumeMat);

  // 1. Primary sculpted fuselage (Lathe profile tapered toward nose -Z)
  const fusePts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, 1.38), // nose tip
    new THREE.Vector2(0.24, 1.02),
    new THREE.Vector2(0.42, 0.45),
    new THREE.Vector2(0.48, -0.35),
    new THREE.Vector2(0.40, -1.05),
    new THREE.Vector2(0.26, -1.24),
    new THREE.Vector2(0.01, -1.24),
  ];
  const fuseGeo = new THREE.LatheGeometry(fusePts, 16);
  fuseGeo.rotateX(-Math.PI * 0.5);
  fuseGeo.scale(1.18, 0.62, 1.0);
  geometries.push(fuseGeo);
  const fuselage = new THREE.Mesh(fuseGeo, hullMat);
  group.add(fuselage);

  // 2. Tinted teardrop cockpit canopy
  const canopyGeo = new THREE.SphereGeometry(0.32, 18, 12);
  canopyGeo.scale(0.86, 0.56, 1.85);
  geometries.push(canopyGeo);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.22, -0.22);
  group.add(canopy);

  // 3. Swept delta main wings (beveled ExtrudeGeometry)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.28, -0.35);
  wingShape.lineTo(1.58, 0.72);
  wingShape.lineTo(1.42, 1.06);
  wingShape.lineTo(0.28, 0.85);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI * 0.5);
  geometries.push(wingGeo);

  const rightWing = new THREE.Mesh(wingGeo, hullMat);
  rightWing.position.set(0, -0.02, 0.05);
  group.add(rightWing);

  const leftWing = new THREE.Mesh(wingGeo, hullMat);
  leftWing.scale.x = -1;
  leftWing.position.set(0, -0.02, 0.05);
  group.add(leftWing);

  // 4. Twin angled vertical tail stabilizers
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.34, 0);
  finShape.lineTo(0.56, 0.56);
  finShape.lineTo(0.34, 0.56);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  finGeo.rotateY(Math.PI * 0.5);
  geometries.push(finGeo);

  const finR = new THREE.Mesh(finGeo, trimMat);
  finR.position.set(0.72, 0.0, 0.65);
  finR.rotation.z = -0.34;
  group.add(finR);

  const finL = new THREE.Mesh(finGeo, trimMat);
  finL.position.set(-0.72, 0.0, 0.65);
  finL.rotation.z = 0.34;
  group.add(finL);

  // 5. Dorsal sensor spine & wingtip accent strips
  const spineGeo = new THREE.BoxGeometry(0.14, 0.12, 1.15);
  geometries.push(spineGeo);
  const spine = new THREE.Mesh(spineGeo, trimMat);
  spine.position.set(0, 0.25, 0.52);
  group.add(spine);

  const stripGeo = new THREE.BoxGeometry(0.06, 0.035, 0.42);
  geometries.push(stripGeo);
  const stripR = new THREE.Mesh(stripGeo, accentMat);
  stripR.position.set(1.48, -0.02, 0.85);
  const stripL = new THREE.Mesh(stripGeo, accentMat);
  stripL.position.set(-1.48, -0.02, 0.85);
  group.add(stripR, stripL);

  // 6. Nose telemetry probe
  const probeGeo = new THREE.CylinderGeometry(0.012, 0.03, 0.52, 8);
  probeGeo.rotateX(Math.PI * 0.5);
  geometries.push(probeGeo);
  const probe = new THREE.Mesh(probeGeo, trimMat);
  probe.position.set(0, -0.02, -1.52);
  group.add(probe);

  // 7. Twin engine nacelles + nozzles
  const nacelleGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.72, 14);
  nacelleGeo.rotateX(Math.PI * 0.5);
  geometries.push(nacelleGeo);
  const nacelleR = new THREE.Mesh(nacelleGeo, trimMat);
  nacelleR.position.set(0.30, -0.02, 0.92);
  const nacelleL = new THREE.Mesh(nacelleGeo, trimMat);
  nacelleL.position.set(-0.30, -0.02, 0.92);
  group.add(nacelleR, nacelleL);

  // 8. Twin emissive thruster plumes
  const plumeGeo = new THREE.ConeGeometry(0.14, 1.1, 12, 1, true);
  plumeGeo.rotateX(-Math.PI * 0.5);
  plumeGeo.translate(0, 0, 0.55);
  geometries.push(plumeGeo);
  const plumeR = new THREE.Mesh(plumeGeo, plumeMat);
  plumeR.position.set(0.30, -0.02, 1.24);
  const plumeL = new THREE.Mesh(plumeGeo, plumeMat);
  plumeL.position.set(-0.30, -0.02, 1.24);
  group.add(plumeR, plumeL);

  // Local rim lighting so spacecraft reads clearly even in dark intergalactic voids
  const rimLight = new THREE.DirectionalLight(0xe0f2fe, 1.35);
  rimLight.position.set(2, 4, 3);
  group.add(rimLight);
  const backLight = new THREE.DirectionalLight(0xf59e0b, 0.65);
  backLight.position.set(-2, -1.5, 4);
  group.add(backLight);

  group.renderOrder = 20;
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.frustumCulled = false;
      obj.renderOrder = 20;
    }
  });

  return {
    group,
    plumeLeft: plumeL,
    plumeRight: plumeR,
    plumeMat,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Unified surface-mode linear HDR reprojection shader:
 * - uUseAtlas = 0 (<=94.5°): exact 1:1 copy from full-res linear scene+heroScene target
 * - uUseAtlas = 1 (>94.5°): samples camera-space 3x2 linear HDR atlas and transitions smoothly:
 *     95°..135° : pure rectilinear -> horizon-locked cylindrical panorama (angular blending, zero shear)
 *    135°..195° : true flat-horizon wide panorama (smooth zenith compression, zero clamp smear)
 *    195°..360° : slerp morph into zenith-aligned circular dome (sky-dominant framing when ground visible)
 * Outputs RAW LINEAR HDR (toneMapped: false) without black frame masking so bloom runs strictly
 * before the crisp circular frame mask (applied by createSurfaceFrameMaskMaterial).
 */
export function createAllSkyFisheyeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uDirectTex: { value: null },
      uAtlas: { value: null },
      uUseAtlas: { value: 0.0 },
      uFaceRes: { value: 640.0 },
      uAspect: { value: 1.0 },
      uFovRad: { value: THREE.MathUtils.degToRad(56) },
      uObsUp: { value: new THREE.Vector3(0, 1, 0) },
      uFwdH: { value: new THREE.Vector3(0, 0, -1) },
      uRightH: { value: new THREE.Vector3(1, 0, 0) },
      uLookEl: { value: THREE.MathUtils.degToRad(42) },
      uSafeTop: { value: 0.085 },
      uSafeBottom: { value: 0.145 },
      uShowGround: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDirectTex;
      uniform sampler2D uAtlas;
      uniform float uUseAtlas;
      uniform float uFaceRes;
      uniform float uAspect;
      uniform float uFovRad;
      uniform vec3 uObsUp;
      uniform vec3 uFwdH;
      uniform vec3 uRightH;
      uniform float uLookEl;
      uniform float uSafeTop;
      uniform float uSafeBottom;
      uniform float uShowGround;
      varying vec2 vUv;

      const float PI = 3.14159265;
      const float HALF_PI = 1.57079633;

      // Exact camera-space 3x2 atlas layout:
      // Row 0 (bottom): [0: -Z fwd] [1: +Z back] [2: +X right]
      // Row 1 (top):    [3: -X left] [4: +Y up]  [5: -Y down]
      vec3 sampleCameraAtlas(vec3 r) {
        vec3 a = abs(r);
        float u = 0.0;
        float v = 0.0;
        float col = 0.0;
        float row = 0.0;

        if (a.z >= a.x && a.z >= a.y) {
          if (r.z <= 0.0) {
            float denom = max(1e-6, -r.z);
            u = r.x / denom;
            v = r.y / denom;
            col = 0.0;
            row = 0.0;
          } else {
            float denom = max(1e-6, r.z);
            u = -r.x / denom;
            v = r.y / denom;
            col = 1.0;
            row = 0.0;
          }
        } else if (a.x >= a.y) {
          if (r.x >= 0.0) {
            float denom = max(1e-6, r.x);
            u = r.z / denom;
            v = r.y / denom;
            col = 2.0;
            row = 0.0;
          } else {
            float denom = max(1e-6, -r.x);
            u = -r.z / denom;
            v = r.y / denom;
            col = 0.0;
            row = 1.0;
          }
        } else {
          if (r.y >= 0.0) {
            float denom = max(1e-6, r.y);
            u = r.x / denom;
            v = r.z / denom;
            col = 1.0;
            row = 1.0;
          } else {
            float denom = max(1e-6, -r.y);
            u = r.x / denom;
            v = -r.z / denom;
            col = 2.0;
            row = 1.0;
          }
        }

        vec2 tileSize = vec2(1.0 / 3.0, 0.5);
        vec2 uv01 = clamp(vec2(u, v) * 0.5 + 0.5, 0.0, 1.0);
        vec2 halfTexel = vec2(0.5 / (3.0 * uFaceRes), 0.5 / (2.0 * uFaceRes));
        vec2 atlasUv = vec2(col, row) * tileSize + mix(halfTexel, tileSize - halfTexel, uv01);
        return texture2D(uAtlas, atlasUv).rgb;
      }

      // Great-circle slerp between unit vectors (zero shrinking, zero NaN)
      vec3 slerpUnit(vec3 a, vec3 b, float t) {
        float cosT = clamp(dot(a, b), -1.0, 1.0);
        if (cosT > 0.9995) return normalize(mix(a, b, t));
        if (cosT < -0.9995) {
          vec3 ref = abs(a.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 ortho = normalize(cross(a, ref));
          float ang = PI * t;
          return cos(ang) * a + sin(ang) * ortho;
        }
        float theta = acos(cosT);
        float s = sin(theta);
        return (sin((1.0 - t) * theta) * a + sin(t * theta) * b) / max(1e-5, s);
      }

      void main() {
        // <= 94.5°: exact linear copy so bloom + ACESFilmic + sRGB match wide/360° identically
        if (uUseAtlas < 0.5) {
          gl_FragColor = vec4(texture2D(uDirectTex, vUv).rgb, 1.0);
          return;
        }

        float fovDeg = degrees(uFovRad);
        float halfFov = clamp(uFovRad * 0.5, 0.25, PI);
        vec2 ndc = (vUv - 0.5) * 2.0;
        vec2 p = vec2(ndc.x * uAspect, ndc.y);

        vec3 obsUp = normalize(uObsUp);
        vec3 fwdH = normalize(uFwdH);
        vec3 rightH = normalize(uRightH);
        vec3 camFwd = vec3(0.0, 0.0, -1.0);

        // 1. Safe-area circular dome frame geometry (matches createSurfaceFrameMaskMaterial exactly)
        float tDome = smoothstep(195.0, 275.0, fovDeg);
        float safeCenterY = (uSafeBottom - uSafeTop) * tDome;
        float safeMaxR = max(0.28, min(1.0 - uSafeTop - uSafeBottom, uAspect * 0.96) * 0.985);
        float rCorner = length(vec2(uAspect, 1.0)) * 1.05;
        float circleMaxR = mix(rCorner, safeMaxR, tDome);
        vec2 pShifted = vec2(ndc.x * uAspect, ndc.y - safeCenterY);
        vec2 domeP = pShifted / circleMaxR;
        float rDome = length(domeP);

        // 2. Unified conformal stereographic projection across ALL wide FOVs (95°..360°):
        //    - 95°..120°: seamless transition from rectilinear PerspectiveCamera to conformal stereographic
        //    - 120°..195°: pure conformal stereographic (zero 136° horizontal stretch, Sun/Moon stay exact circles)
        //    - 195°..360°: isotropic scaling into the circular safe-area dome:
        //        * Ground ON (Stellarium mode): zenith-centered, rDome = 1.0 is the SOLE horizon (θ = 90°)
        //        * Ground OFF: smoothly expands to full 360° sphere with NO duplicate inner horizon ring
        float showG = clamp(uShowGround, 0.0, 1.0);
        float rP = length(pShifted);
        vec2 dir2 = rP > 1e-5 ? pShifted / rP : vec2(0.0, 1.0);

        float rectHalf = min(halfFov, 0.86);
        float wideHalf = min(halfFov, HALF_PI);
        float tStereo = smoothstep(95.0, 120.0, fovDeg);

        float tanWide = max(1e-4, tan(wideHalf * 0.5));
        float domeTanScale = mix(tanWide, 1.0, showG * tDome);
        float invScaleWide = tanWide;
        float invScaleDome = domeTanScale / max(1e-4, circleMaxR);
        float invScale = mix(invScaleWide, invScaleDome, tDome);

        float rEff = rP * invScale;
        float thetaRect = atan(rP * tan(rectHalf));
        float thetaStereo = 2.0 * atan(rEff);
        float theta = mix(thetaRect, thetaStereo, tStereo);

        // Ground hidden (> 210°): smoothly open past 180° to full 360° sphere without shrinking center
        if (showG < 0.999 && fovDeg > 210.0) {
          float openBlend = (1.0 - showG) * smoothstep(210.0, 355.0, fovDeg);
          float thetaOpen = min(rDome, 1.0) * min(halfFov, PI);
          theta = mix(theta, thetaOpen, openBlend);
        }

        // Smooth pole alignment to zenith:
        //   - Ground ON: always zenith-centered at tDome = 1 so rDome = 1.0 is strictly horizon (elev = 0°)
        //   - Ground OFF: pull toward zenith when looking level or above horizon
        float zenithPullOpen = smoothstep(-0.22, 0.28, uLookEl);
        float zenithPull = tDome * mix(zenithPullOpen, 1.0, showG);
        vec3 domePole = slerpUnit(camFwd, obsUp, zenithPull);
        vec3 domeUp = normalize(cross(rightH, domePole));
        vec3 rayFinal = normalize(
          sin(theta) * (dir2.x * rightH + dir2.y * domeUp) +
          cos(theta) * domePole
        );

        vec3 col = sampleCameraAtlas(rayFinal);

        // Suppress samples outside the active circle immediately during 195°..360° so bloom never bleeds
        if (fovDeg > 195.0) {
          float edgeSuppress = 1.0 - smoothstep(0.992, 1.012, rDome);
          col *= edgeSuppress;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

/**
 * Post-bloom safe-area circular dome frame mask (runs AFTER UnrealBloomPass, BEFORE OutputPass).
 * Eliminates bloom halo bleed over the outer dark corners and keeps the dome border razor sharp.
 */
export function createSurfaceFrameMaskMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uAspect: { value: 1.0 },
      uFovRad: { value: THREE.MathUtils.degToRad(56) },
      uSafeTop: { value: 0.085 },
      uSafeBottom: { value: 0.145 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uAspect;
      uniform float uFovRad;
      uniform float uSafeTop;
      uniform float uSafeBottom;
      varying vec2 vUv;

      void main() {
        vec3 col = texture2D(tDiffuse, vUv).rgb;
        float fovDeg = degrees(uFovRad);
        float tDome = smoothstep(195.0, 275.0, fovDeg);
        if (fovDeg <= 195.0) {
          gl_FragColor = vec4(col, 1.0);
          return;
        }

        vec2 ndc = (vUv - 0.5) * 2.0;
        float safeCenterY = (uSafeBottom - uSafeTop) * tDome;
        float safeMaxR = max(0.28, min(1.0 - uSafeTop - uSafeBottom, uAspect * 0.96) * 0.985);
        float rCorner = length(vec2(uAspect, 1.0)) * 1.05;
        float circleMaxR = mix(rCorner, safeMaxR, tDome);
        vec2 domeP = vec2(ndc.x * uAspect, ndc.y - safeCenterY) / circleMaxR;
        float rDome = length(domeP);

        float outsideMask = smoothstep(0.992, 1.008, rDome);
        float rimVis = smoothstep(195.0, 225.0, fovDeg);
        float rimLine = smoothstep(0.986, 0.997, rDome) * (1.0 - smoothstep(0.997, 1.009, rDome)) * rimVis * 0.28;
        vec3 bgFrame = vec3(0.003, 0.005, 0.011);
        vec3 outCol = mix(col, bgFrame, outsideMask) + vec3(0.16, 0.38, 0.64) * rimLine;
        gl_FragColor = vec4(outCol, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}
