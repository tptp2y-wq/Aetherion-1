import { UniverseSceneController } from '../engine/UniverseSceneController';
import { UniverseEngine } from '../simulation/UniverseEngine';
import { PlanetOrbit, StarEntity } from '../types/universe';
import {
  AdCameraMode,
  easeInOutCubic,
  easeOutCubic,
  lerp,
} from './adStoryboard';

export interface AdHeroSelection {
  star: StarEntity | null;
  orbitPlanet: PlanetOrbit | null;
  surfacePlanet: PlanetOrbit | null;
  atmospherePlanet: PlanetOrbit | null;
}

/**
 * Selects hero objects separately so the ringed gas giant stays in the orbital
 * magnetosphere/aurora shot while the final surface sky shot stands on a crisp,
 * low-haze terrestrial rocky planet facing the spiral galaxy.
 */
export function findAdHeroSelection(engine: UniverseEngine): AdHeroSelection {
  const star =
    engine.stars.find(
      (s) => s.name.startsWith('Alpha-Tatooine') && s.planets.length >= 2
    ) ??
    engine.stars.find(
      (s) => s.planets.some((p) => p.hasRing) && s.planets.some((p) => !p.hasRing)
    ) ??
    engine.stars.find((s) => s.planets.length > 0) ??
    engine.stars.find((s) => !s.isGalaxyCore) ??
    engine.stars[0] ??
    null;

  if (!star || star.planets.length === 0) {
    return {
      star,
      orbitPlanet: null,
      surfacePlanet: null,
      atmospherePlanet: null,
    };
  }

  // Keep the ringed planet for the orbital shot (magnetosphere, magnetotail, aurora)
  const orbitPlanet =
    star.planets.find((p) => p.hasRing) ??
    star.planets.find((p) => p.planetType === 'gas_giant') ??
    star.planets.find((p) => p.planetType === 'ice_giant') ??
    star.planets[0] ??
    null;

  // Use a clear terrestrial rocky planet (thin atmosphere, zero milky haze) for the final surface scene
  const surfacePlanet =
    star.planets.find((p) => p.planetType === 'rocky' && !p.hasRing) ??
    star.planets.find((p) => p.planetType === 'ocean' && !p.hasRing) ??
    star.planets.find((p) => p.planetType === 'desert' && !p.hasRing) ??
    star.planets.find((p) => !p.hasRing) ??
    star.planets[0] ??
    null;

  // Show lush ocean/earth-like limb scattering & clouds in deep_80 atmosphere chapter
  const atmospherePlanet =
    star.planets.find((p) => p.planetType === 'ocean' && !p.hasRing) ??
    surfacePlanet;

  return {
    star,
    orbitPlanet,
    surfacePlanet,
    atmospherePlanet,
  };
}

export function getAdGalaxyShowcaseTarget(engine: UniverseEngine): [number, number, number] {
  const g0 = engine.galaxies[0];
  if (g0) return [g0.x, g0.y, g0.z];
  return [-10, 0, 0];
}

export interface AdSurfaceAngles {
  azimuthRad: number;
  elevationRad: number;
}

/**
 * Shared deterministic camera choreography for both live ad playback and offline export.
 * Adjacent cosmic/galaxy modes link start & end poses seamlessly to prevent abrupt jumps.
 */
export function applyAdCameraForMode(
  ctrl: UniverseSceneController,
  engine: UniverseEngine,
  cameraMode: AdCameraMode,
  localProgress: number,
  prevCameraMode: AdCameraMode | null,
  surfaceAngles: AdSurfaceAngles,
  isPortrait: boolean
): void {
  const p = easeInOutCubic(localProgress);
  const g0 = engine.galaxies[0];
  const g1 = engine.galaxies[1];
  const midX = g0 && g1 ? (g0.x + g1.x) * 0.5 : g0?.x ?? 0;
  const midY = g0 && g1 ? (g0.y + g1.y) * 0.5 : g0?.y ?? 0;
  const midZ = g0 && g1 ? (g0.z + g1.z) * 0.5 : g0?.z ?? 0;
  const mergeX = g0 && g1 ? lerp(g0.x, midX, 0.45) : g0?.x ?? 0;
  const mergeY = g0 && g1 ? lerp(g0.y, midY, 0.45) : g0?.y ?? 0;
  const mergeZ = g0 && g1 ? lerp(g0.z, midZ, 0.45) : g0?.z ?? 0;

  // Slightly widen FOV on 9:16 portrait frames so galaxies and rings breathe horizontally
  const fovBoost = isPortrait ? 10 : 0;

  if (cameraMode === 'cosmic_web') {
    ctrl.setAdCameraPose({
      target: [0, 0, 0],
      distance: lerp(2100, 920, easeOutCubic(localProgress)),
      azimuthRad: lerp(-0.55, 0.42, localProgress),
      elevationRad: lerp(0.42, 0.28, p),
      fov: lerp(54, 50, p) + fovBoost,
    });
    return;
  }

  if (cameraMode === 'expansion_timeline') {
    ctrl.setAdCameraPose({
      target: [lerp(0, mergeX, p), lerp(0, mergeY, p), lerp(0, mergeZ, p)],
      distance: lerp(920, 142, easeOutCubic(localProgress)),
      azimuthRad: lerp(0.42, 0.48, localProgress),
      elevationRad: lerp(0.28, 0.48, p),
      fov: 50 + fovBoost,
    });
    return;
  }

  if (cameraMode === 'galaxy_merger') {
    const continuousFromWeb = prevCameraMode === 'cosmic_web';
    ctrl.setAdCameraPose({
      target: continuousFromWeb
        ? [lerp(0, mergeX, Math.min(1, p * 1.4)), lerp(0, mergeY, Math.min(1, p * 1.4)), lerp(0, mergeZ, Math.min(1, p * 1.4))]
        : [mergeX, mergeY, mergeZ],
      distance: lerp(continuousFromWeb ? 420 : 142, 58, easeOutCubic(localProgress)),
      azimuthRad: lerp(0.48, 1.85, localProgress),
      elevationRad: lerp(continuousFromWeb ? 0.28 : 0.48, 0.24, p),
      fov: 50 + fovBoost,
    });
    return;
  }

  if (cameraMode === 'gravitational_lensing') {
    ctrl.setAdCameraPose({
      target: [lerp(mergeX, g0?.x ?? -10, p * 0.5), lerp(mergeY, g0?.y ?? 0, p * 0.5), lerp(mergeZ, g0?.z ?? 0, p * 0.5)],
      distance: lerp(58, 118, p),
      azimuthRad: lerp(1.85, 2.38, localProgress),
      elevationRad: lerp(0.24, 0.34, p),
      fov: lerp(50, 52, p) + fovBoost,
    });
    return;
  }

  if (cameraMode === 'dark_matter') {
    const fromLensing = prevCameraMode === 'gravitational_lensing';
    const startAz = fromLensing ? 2.38 : 1.85;
    const startDist = fromLensing ? 118 : 132;
    const startEl = fromLensing ? 0.34 : 0.24;
    ctrl.setAdCameraPose({
      target: [lerp(fromLensing ? g0?.x ?? -10 : mergeX, midX, p * 0.5), lerp(fromLensing ? g0?.y ?? 0 : mergeY, midY, p * 0.5), lerp(fromLensing ? g0?.z ?? 0 : mergeZ, midZ, p * 0.5)],
      distance: lerp(startDist, 94, p),
      azimuthRad: lerp(startAz, 3.05, localProgress),
      elevationRad: lerp(startEl, 0.52, p),
      fov: 52 + fovBoost,
    });
    return;
  }

  if (cameraMode === 'multi_wavelength') {
    const fromMerger = prevCameraMode === 'galaxy_merger';
    ctrl.setAdCameraPose({
      target: [
        lerp(fromMerger ? mergeX : midX, g0?.x ?? -10, Math.min(1, p * 1.2)),
        lerp(fromMerger ? mergeY : midY, g0?.y ?? 0, Math.min(1, p * 1.2)),
        lerp(fromMerger ? mergeZ : midZ, g0?.z ?? 0, Math.min(1, p * 1.2)),
      ],
      distance: lerp(fromMerger ? 58 : 94, 56, p),
      azimuthRad: lerp(fromMerger ? 1.85 : 3.05, 4.05, localProgress),
      elevationRad: lerp(fromMerger ? 0.24 : 0.52, 0.34, p),
      fov: 50 + fovBoost,
    });
    return;
  }

  if (cameraMode === 'binary_system') {
    const { star } = findAdHeroSelection(engine);
    if (star) {
      const maxOrbit = star.planets.reduce((m, pl) => Math.max(m, pl.semiMajorAxis), 0.018);
      const startDist = Math.min(0.42, Math.max(0.085, maxOrbit * 4.2));
      const endDist = Math.min(0.22, Math.max(0.055, maxOrbit * 1.95));
      ctrl.setAdCameraPose({
        target: [star.x, star.y, star.z],
        distance: lerp(startDist, endDist, p),
        azimuthRad: lerp(0.25, 1.78, localProgress),
        elevationRad: lerp(0.4, 0.2, p),
        fov: 48 + fovBoost,
      });
    }
    return;
  }

  if (cameraMode === 'planet_system') {
    const { star } = findAdHeroSelection(engine);
    if (star) {
      const maxOrbit = star.planets.reduce((m, pl) => Math.max(m, pl.semiMajorAxis), 0.018);
      const startDist = Math.min(0.22, Math.max(0.055, maxOrbit * 1.95));
      const endDist = Math.min(0.14, Math.max(0.036, maxOrbit * 1.15));
      ctrl.setAdCameraPose({
        target: [star.x, star.y, star.z],
        distance: lerp(startDist, endDist, p),
        azimuthRad: lerp(1.78, 3.12, localProgress),
        elevationRad: lerp(0.2, 0.52, p),
        fov: 48 + fovBoost,
      });
    }
    return;
  }

  if (cameraMode === 'planet_atmosphere') {
    ctrl.setAdPlanetOrbitPose(
      lerp(3.2, 2.25, p),
      lerp(0.35, 2.05, localProgress),
      lerp(0.12, 0.28, p),
      50 + fovBoost
    );
    return;
  }

  if (cameraMode === 'planet_orbit') {
    const arc = Math.sin(localProgress * Math.PI);
    ctrl.setAdPlanetOrbitPose(
      lerp(3.5, 2.35, p) - arc * 0.22,
      lerp(0.25, 2.1, localProgress),
      lerp(0.2, 0.4, arc),
      52 + fovBoost
    );
    return;
  }

  if (cameraMode === 'planet_surface') {
    // Gentle cinematic pan centered on the spiral galaxy above the rocky horizon
    ctrl.setAdSurfaceLook(
      surfaceAngles.azimuthRad + lerp(-0.18, 0.16, p),
      Math.max(0.18, surfaceAngles.elevationRad + lerp(-0.08, 0.08, p)),
      lerp(56, 61, p) + (isPortrait ? 8 : 0)
    );
  }
}
