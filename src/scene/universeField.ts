import * as THREE from 'three';
import {
  createCosmicParticlesMaterial,
  createNebulaDomeMaterial,
} from './shaders';

export interface UniverseFieldRig {
  root: THREE.Group;
  update: (params: {
    elapsed: number;
    delta: number;
    pixelRatio: number;
    universeSpeed: number;
    primaryColor: THREE.Color;
    secondaryColor: THREE.Color;
    nebulaDeep: THREE.Color;
    nebulaHighlight: THREE.Color;
    reducedMotion: boolean;
  }) => void;
  dispose: () => void;
}

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function buildUniverseField(
  initialPrimary: THREE.Color,
  initialSecondary: THREE.Color,
  initialNebulaDeep: THREE.Color,
  initialNebulaHighlight: THREE.Color,
): UniverseFieldRig {
  const disposables: { dispose: () => void }[] = [];
  const root = new THREE.Group();

  // 1. Deep Space Nebula Sky Dome
  const domeGeo = new THREE.SphereGeometry(68, 24, 16);
  const domeMat = createNebulaDomeMaterial(
    initialNebulaDeep,
    initialNebulaHighlight,
    initialPrimary,
  );
  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  root.add(domeMesh);
  disposables.push(domeGeo, domeMat);

  // 2. Primary Spiral Galaxy & Deep Starfield (2,200 lightweight particles)
  const totalParticles = 2200;
  const spiralCount = 1400;

  const positions = new Float32Array(totalParticles * 3);
  const scales = new Float32Array(totalParticles);
  const orbitSpeeds = new Float32Array(totalParticles);
  const phases = new Float32Array(totalParticles);
  const colorMixes = new Float32Array(totalParticles);
  const spiralLifts = new Float32Array(totalParticles);

  const branches = 3;

  for (let i = 0; i < totalParticles; i++) {
    const r1 = seededRandom(i * 5 + 1);
    const r2 = seededRandom(i * 5 + 2);
    const r3 = seededRandom(i * 5 + 3);
    const r4 = seededRandom(i * 5 + 4);
    const r5 = seededRandom(i * 5 + 5);

    let x = 0;
    let y = 0;
    let z = 0;

    if (i < spiralCount) {
      // Spiral orbital galaxy arms wrapping around the central robot head
      const radius = 3.0 + Math.pow(r1, 1.35) * 24.0;
      const branchAngle = ((i % branches) / branches) * Math.PI * 2;
      const spinAngle = radius * 0.42;

      const scatterAngle = (r2 - 0.5) * (0.65 + radius * 0.045);
      const theta = branchAngle + spinAngle + scatterAngle;

      // Tilted cosmic plane dispersion
      const verticalSpread = (r3 - 0.5) * (0.9 + radius * 0.24);

      x = Math.cos(theta) * radius;
      z = Math.sin(theta) * radius;
      y = verticalSpread + Math.sin(theta * 2.0) * 0.45;

      // Differential Keplerian rotation: inner cosmic dust moves faster
      orbitSpeeds[i] = (0.045 + 0.24 / (1.0 + radius * 0.22)) * (r4 > 0.1 ? 1 : 1.3);
      scales[i] = 0.75 + r4 * 2.4;
      spiralLifts[i] = 0.08 + r5 * 0.16;
    } else {
      // Spherical deep-space starfield
      const radius = 26.0 + r1 * 34.0;
      const phi = Math.acos(2.0 * r2 - 1.0);
      const theta = r3 * Math.PI * 2.0;

      x = radius * Math.sin(phi) * Math.cos(theta);
      y = radius * Math.cos(phi);
      z = radius * Math.sin(phi) * Math.sin(theta);

      orbitSpeeds[i] = 0.012 + r4 * 0.018;
      scales[i] = 0.6 + r4 * 1.9;
      spiralLifts[i] = 0.02;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    phases[i] = r5;
    colorMixes[i] = r4;
  }

  const galaxyGeo = new THREE.BufferGeometry();
  galaxyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  galaxyGeo.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  galaxyGeo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(orbitSpeeds, 1));
  galaxyGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  galaxyGeo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMixes, 1));
  galaxyGeo.setAttribute('aSpiralLift', new THREE.BufferAttribute(spiralLifts, 1));

  const galaxyMat = createCosmicParticlesMaterial(initialPrimary, initialSecondary);
  const galaxyPoints = new THREE.Points(galaxyGeo, galaxyMat);
  // Slight cosmic inclination so spiral arms frame the central face cinematically
  galaxyPoints.rotation.x = 0.24;
  galaxyPoints.rotation.z = -0.14;
  galaxyPoints.frustumCulled = false;
  root.add(galaxyPoints);
  disposables.push(galaxyGeo, galaxyMat);

  // 3. Secondary Counter-Tilted Stardust Vortex (450 particles) for 3D depth
  const vortexCount = 450;
  const vPos = new Float32Array(vortexCount * 3);
  const vScale = new Float32Array(vortexCount);
  const vSpeed = new Float32Array(vortexCount);
  const vPhase = new Float32Array(vortexCount);
  const vMix = new Float32Array(vortexCount);
  const vLift = new Float32Array(vortexCount);

  for (let i = 0; i < vortexCount; i++) {
    const r1 = seededRandom(i * 7 + 9001);
    const r2 = seededRandom(i * 7 + 9002);
    const r3 = seededRandom(i * 7 + 9003);
    const r4 = seededRandom(i * 7 + 9004);

    const radius = 2.6 + r1 * 11.5;
    const angle = r2 * Math.PI * 2;
    vPos[i * 3] = Math.cos(angle) * radius;
    vPos[i * 3 + 1] = (r3 - 0.5) * 3.8;
    vPos[i * 3 + 2] = Math.sin(angle) * radius;

    vScale[i] = 0.55 + r4 * 1.45;
    vSpeed[i] = -(0.06 + 0.14 / (1.0 + radius * 0.3));
    vPhase[i] = r2;
    vMix[i] = 1.0 - r4;
    vLift[i] = 0.12;
  }

  const vortexGeo = new THREE.BufferGeometry();
  vortexGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
  vortexGeo.setAttribute('aScale', new THREE.BufferAttribute(vScale, 1));
  vortexGeo.setAttribute('aOrbitSpeed', new THREE.BufferAttribute(vSpeed, 1));
  vortexGeo.setAttribute('aPhase', new THREE.BufferAttribute(vPhase, 1));
  vortexGeo.setAttribute('aColorMix', new THREE.BufferAttribute(vMix, 1));
  vortexGeo.setAttribute('aSpiralLift', new THREE.BufferAttribute(vLift, 1));

  const vortexMat = createCosmicParticlesMaterial(initialPrimary, initialSecondary);
  const vortexPoints = new THREE.Points(vortexGeo, vortexMat);
  vortexPoints.rotation.x = -0.52;
  vortexPoints.rotation.z = 0.38;
  vortexPoints.frustumCulled = false;
  root.add(vortexPoints);
  disposables.push(vortexGeo, vortexMat);

  let orbitTime = 0;

  const update: UniverseFieldRig['update'] = ({
    elapsed,
    delta,
    pixelRatio,
    universeSpeed,
    primaryColor,
    secondaryColor,
    nebulaDeep,
    nebulaHighlight,
    reducedMotion,
  }) => {
    const dt = Math.min(delta, 0.1);
    const motionScale = reducedMotion ? 0.12 : 1.0;
    orbitTime += dt * universeSpeed * motionScale;

    const colorLerp = 1 - Math.exp(-4.0 * dt);
    domeMat.uniforms.uTime.value = elapsed * motionScale;
    domeMat.uniforms.uNebulaDeep.value.lerp(nebulaDeep, colorLerp);
    domeMat.uniforms.uNebulaHighlight.value.lerp(nebulaHighlight, colorLerp);
    domeMat.uniforms.uPrimaryColor.value.lerp(primaryColor, colorLerp);

    galaxyMat.uniforms.uTime.value = elapsed * motionScale;
    galaxyMat.uniforms.uOrbitTime.value = orbitTime;
    galaxyMat.uniforms.uPixelRatio.value = pixelRatio;
    galaxyMat.uniforms.uPrimaryColor.value.lerp(primaryColor, colorLerp);
    galaxyMat.uniforms.uSecondaryColor.value.lerp(secondaryColor, colorLerp);

    vortexMat.uniforms.uTime.value = elapsed * motionScale;
    vortexMat.uniforms.uOrbitTime.value = orbitTime;
    vortexMat.uniforms.uPixelRatio.value = pixelRatio;
    vortexMat.uniforms.uPrimaryColor.value.lerp(primaryColor, colorLerp);
    vortexMat.uniforms.uSecondaryColor.value.lerp(secondaryColor, colorLerp);
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    root,
    update,
    dispose,
  };
}
