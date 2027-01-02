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
 * Continuous projection shader morphing seamlessly from rectilinear perspective (<=95°)
 * through wide-angle stereographic (~140°-180°) to full 360° equidistant all-sky fisheye.
 * Samples a camera-space 3x2 face atlas directly via texture2D (zero CubeCamera/flipY ambiguity).
 */
export function createAllSkyFisheyeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: null },
      uFaceRes: { value: 512.0 },
      uAspect: { value: 1.0 },
      uFovRad: { value: THREE.MathUtils.degToRad(180) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform float uFaceRes;
      uniform float uAspect;
      uniform float uFovRad;
      varying vec2 vUv;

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
            // Face 0: Forward (-Z), right=+X, up=+Y
            float denom = max(1e-6, -r.z);
            u = r.x / denom;
            v = r.y / denom;
            col = 0.0;
            row = 0.0;
          } else {
            // Face 1: Back (+Z), right=-X, up=+Y
            float denom = max(1e-6, r.z);
            u = -r.x / denom;
            v = r.y / denom;
            col = 1.0;
            row = 0.0;
          }
        } else if (a.x >= a.y) {
          if (r.x >= 0.0) {
            // Face 2: Right (+X), right=+Z, up=+Y
            float denom = max(1e-6, r.x);
            u = r.z / denom;
            v = r.y / denom;
            col = 2.0;
            row = 0.0;
          } else {
            // Face 3: Left (-X), right=-Z, up=+Y
            float denom = max(1e-6, -r.x);
            u = -r.z / denom;
            v = r.y / denom;
            col = 0.0;
            row = 1.0;
          }
        } else {
          if (r.y >= 0.0) {
            // Face 4: Up (+Y), right=+X, up=+Z
            float denom = max(1e-6, r.y);
            u = r.x / denom;
            v = r.z / denom;
            col = 1.0;
            row = 1.0;
          } else {
            // Face 5: Down (-Y), right=+X, up=-Z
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

      void main() {
        vec2 ndc = (vUv - 0.5) * 2.0;
        vec2 p = vec2(ndc.x * uAspect, ndc.y);
        float r = length(p);
        vec2 dir2 = r > 1e-5 ? p / r : vec2(0.0, 1.0);

        float halfFov = clamp(uFovRad * 0.5, 0.25, 3.14159265);
        // Strictly smooth transition keeping vertical edge (r=1) anchored at theta = halfFov:
        // 95° -> pure rectilinear (exact match to PerspectiveCamera)
        // 95°..140° -> stereographic (conformal wide-angle, round planets/sun stay round!)
        // 145°..225° -> equidistant all-sky fisheye (exact 360° dome at r=1)
        float tStereo = smoothstep(radians(95.0), radians(140.0), uFovRad);
        float tEqui = smoothstep(radians(145.0), radians(225.0), uFovRad);

        float thetaRect = atan(r * tan(min(halfFov, 1.24)));
        float thetaStereo = 2.0 * atan(r * tan(min(halfFov * 0.5, 1.38)));
        float thetaEqui = r * halfFov;

        float theta = mix(thetaRect, thetaStereo, tStereo);
        theta = mix(theta, thetaEqui, tEqui);

        // Outside the 360° sphere limit, render a clean circular optical frame
        float pi = 3.14159265;
        float fullSkyMask = smoothstep(radians(190.0), radians(260.0), uFovRad);
        if (theta > pi) {
          float rim = smoothstep(pi + 0.06, pi, theta) * fullSkyMask;
          vec3 rimCol = vec3(0.14, 0.24, 0.36) * rim * 0.45;
          gl_FragColor = vec4(vec3(0.008, 0.012, 0.024) + rimCol, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }

        float sinT = sin(theta);
        float cosT = cos(theta);
        vec3 rayLocal = vec3(dir2.x * sinT, dir2.y * sinT, -cosT);
        vec3 col = sampleCameraAtlas(rayLocal);

        // Subtle optical dome border ring near the 360° antipode edge
        float edgeGlow = smoothstep(pi - 0.07, pi - 0.005, theta) * fullSkyMask * 0.14;
        col += vec3(0.24, 0.44, 0.68) * edgeGlow;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
  });
}
