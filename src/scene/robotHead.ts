import * as THREE from 'three';
import {
  createEmitterBeamMaterial,
  createFaceAuraParticlesMaterial,
  createHologramShellMaterial,
} from './shaders';
import type { ExpressionMode, RobotActivityState } from '../types/hologram';

export interface RobotHeadRig {
  root: THREE.Group;
  headPivot: THREE.Group;
  jawGroup: THREE.Group;
  leftEye: {
    group: THREE.Group;
    reticle: THREE.Mesh;
    pupil: THREE.Mesh;
    upperLid: THREE.Mesh;
    lowerLid: THREE.Mesh;
  };
  rightEye: {
    group: THREE.Group;
    reticle: THREE.Mesh;
    pupil: THREE.Mesh;
    upperLid: THREE.Mesh;
    lowerLid: THREE.Mesh;
  };
  mouthBars: THREE.Mesh[];
  astrolabeRings: {
    group: THREE.Group;
    baseTiltX: number;
    baseTiltZ: number;
    speedY: number;
    speedX: number;
  }[];
  holoMaterials: THREE.ShaderMaterial[];
  wireframeMaterial: THREE.MeshBasicMaterial;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  update: (params: {
    elapsed: number;
    delta: number;
    pointerX: number;
    pointerY: number;
    universeSpeed: number;
    holoDensity: number;
    expression: ExpressionMode;
    activityState: RobotActivityState;
    audioLevel: number;
    primaryColor: THREE.Color;
    secondaryColor: THREE.Color;
    reducedMotion: boolean;
  }) => void;
  dispose: () => void;
}

/**
 * Anatomically sculpts a sphere into a futuristic robotic cranium with
 * brow ridge, eye sockets, cheekbones, nasal bridge, and tapered jaw.
 */
function createSculptedCraniumGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 64, 52);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);

    const x = v.x;
    const y = v.y;
    const z = v.z;

    // Elongate vertically into heroic head proportions
    let nx = x * 0.88;
    let ny = y * 1.18;
    let nz = z * 0.96;

    // Taper lower jaw and chin
    if (ny < 0.05) {
      const jawFactor = THREE.MathUtils.smoothstep(-ny, -0.05, 1.18);
      nx *= 1.0 - 0.36 * jawFactor;
      if (nz > 0) {
        nz *= 1.0 - 0.14 * jawFactor;
      }
    }

    // Flatten temples slightly for sleek cybernetic profile
    if (Math.abs(x) > 0.55 && y > -0.25 && y < 0.55) {
      const temple = THREE.MathUtils.smoothstep(Math.abs(x), 0.55, 1.0);
      nx -= Math.sign(x) * temple * 0.065;
    }

    // Front facial plane sculpting
    if (z > 0.2) {
      const frontWeight = THREE.MathUtils.smoothstep(z, 0.2, 0.9);

      // Brow ridge prominence
      const browBand = Math.exp(-Math.pow((y - 0.31) * 6.5, 2));
      nz += browBand * frontWeight * 0.075;

      // Subtle eye socket recess
      const leftSocket = Math.exp(
        -(Math.pow((x + 0.32) * 5.2, 2) + Math.pow((y - 0.13) * 7.0, 2)),
      );
      const rightSocket = Math.exp(
        -(Math.pow((x - 0.32) * 5.2, 2) + Math.pow((y - 0.13) * 7.0, 2)),
      );
      nz -= (leftSocket + rightSocket) * frontWeight * 0.14;

      // Sculpted nose bridge
      const noseX = Math.exp(-Math.pow(x * 11.0, 2));
      const noseY =
        THREE.MathUtils.smoothstep(y, -0.18, 0.02) *
        (1.0 - THREE.MathUtils.smoothstep(y, 0.18, 0.34));
      nz += noseX * noseY * frontWeight * 0.11;

      // Cheekbone facets
      const cheek =
        Math.exp(-Math.pow((Math.abs(x) - 0.46) * 4.5, 2)) *
        Math.exp(-Math.pow((y + 0.06) * 5.0, 2));
      nz += cheek * frontWeight * 0.06;

      // Chin forward bevel
      const chin =
        Math.exp(-Math.pow(x * 4.2, 2)) *
        Math.exp(-Math.pow((y + 0.72) * 5.5, 2));
      nz += chin * frontWeight * 0.09;
    }

    // Back cranium occipital contour
    if (z < -0.2 && y < -0.3) {
      const neckCut = THREE.MathUtils.smoothstep(-y, 0.3, 1.18);
      nz += neckCut * 0.16;
    }

    pos.setXYZ(i, nx, ny, nz);
  }

  geo.computeVertexNormals();
  return geo;
}

function createEarFinGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.28);
  shape.lineTo(0.16, -0.18);
  shape.lineTo(0.22, 0.24);
  shape.lineTo(0.08, 0.42);
  shape.lineTo(-0.04, 0.34);
  shape.lineTo(-0.04, -0.2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createJawGuardGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, 0.16);
  shape.lineTo(-0.22, -0.16);
  shape.lineTo(0.22, -0.16);
  shape.lineTo(0.34, 0.16);
  shape.lineTo(0.26, 0.22);
  shape.lineTo(0.14, 0.04);
  shape.lineTo(-0.14, 0.04);
  shape.lineTo(-0.26, 0.22);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createFaceParticleGeometry(
  sourceGeo: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const srcPos = sourceGeo.attributes.position;
  const srcNorm = sourceGeo.attributes.normal;
  const count = srcPos.count;

  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(srcPos, i);
    n.fromBufferAttribute(srcNorm, i);

    // Deterministic pseudo-random radial scatter
    const seed = Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1;
    const offset = 0.045 + seed * 0.095;
    p.addScaledVector(n, offset);

    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;

    normals[i * 3] = n.x;
    normals[i * 3 + 1] = n.y;
    normals[i * 3 + 2] = n.z;

    seeds[i] = seed;
    sizes[i] = 0.8 + seed * 1.4;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute('aNormalDir', new THREE.BufferAttribute(normals, 3));
  particleGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  particleGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return particleGeo;
}

export function buildRobotHead(
  initialPrimary: THREE.Color,
  initialSecondary: THREE.Color,
): RobotHeadRig {
  const disposables: { dispose: () => void }[] = [];
  const holoMaterials: THREE.ShaderMaterial[] = [];
  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];

  const root = new THREE.Group();
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.1, 0);
  root.add(headPivot);

  // Materials
  const obsidianMetal = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#090f1e'),
    metalness: 0.92,
    roughness: 0.24,
    clearcoat: 0.75,
    clearcoatRoughness: 0.16,
  });
  disposables.push(obsidianMetal);

  const brushedAlloy = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#1a263e'),
    metalness: 0.88,
    roughness: 0.34,
  });
  disposables.push(brushedAlloy);

  const visorGlassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#040a17'),
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  disposables.push(visorGlassMat);

  const eyeEmissiveMat = new THREE.MeshStandardMaterial({
    color: initialPrimary.clone(),
    emissive: initialPrimary.clone(),
    emissiveIntensity: 2.3,
    roughness: 0.15,
    metalness: 0.1,
  });
  disposables.push(eyeEmissiveMat);
  emissiveMaterials.push(eyeEmissiveMat);

  const accentEmissiveMat = new THREE.MeshStandardMaterial({
    color: initialSecondary.clone(),
    emissive: initialSecondary.clone(),
    emissiveIntensity: 1.65,
    roughness: 0.2,
    metalness: 0.2,
  });
  disposables.push(accentEmissiveMat);
  emissiveMaterials.push(accentEmissiveMat);

  const holoShellMat = createHologramShellMaterial(
    initialPrimary,
    initialSecondary,
  );
  holoMaterials.push(holoShellMat);
  disposables.push(holoShellMat);

  const wireframeMat = new THREE.MeshBasicMaterial({
    color: initialPrimary.clone(),
    wireframe: true,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(wireframeMat);

  // 1. Primary Cranium (Core + Holographic Outer Shell + Wireframe + Particle Aura)
  const craniumGeo = createSculptedCraniumGeometry();
  disposables.push(craniumGeo);

  const craniumCore = new THREE.Mesh(craniumGeo, obsidianMetal);
  craniumCore.castShadow = true;
  craniumCore.receiveShadow = true;
  headPivot.add(craniumCore);

  const craniumHoloShell = new THREE.Mesh(craniumGeo, holoShellMat);
  craniumHoloShell.scale.setScalar(1.032);
  craniumHoloShell.renderOrder = 3;
  headPivot.add(craniumHoloShell);

  const craniumWireframe = new THREE.Mesh(craniumGeo, wireframeMat);
  craniumWireframe.scale.setScalar(1.048);
  craniumWireframe.renderOrder = 4;
  headPivot.add(craniumWireframe);

  const faceParticleGeo = createFaceParticleGeometry(craniumGeo);
  disposables.push(faceParticleGeo);
  const faceParticleMat = createFaceAuraParticlesMaterial(
    initialPrimary,
    initialSecondary,
  );
  holoMaterials.push(faceParticleMat);
  disposables.push(faceParticleMat);

  const faceParticles = new THREE.Points(faceParticleGeo, faceParticleMat);
  faceParticles.renderOrder = 5;
  headPivot.add(faceParticles);

  // 2. Forehead Crest / Crown Seam
  const crestGeo = new THREE.BoxGeometry(0.055, 0.56, 0.34);
  disposables.push(crestGeo);
  const crestMesh = new THREE.Mesh(crestGeo, brushedAlloy);
  crestMesh.position.set(0, 0.68, 0.42);
  crestMesh.rotation.x = -0.58;
  headPivot.add(crestMesh);

  const crestTrimGeo = new THREE.BoxGeometry(0.018, 0.48, 0.03);
  disposables.push(crestTrimGeo);
  const crestTrim = new THREE.Mesh(crestTrimGeo, accentEmissiveMat);
  crestTrim.position.set(0, 0.69, 0.59);
  crestTrim.rotation.x = -0.58;
  headPivot.add(crestTrim);

  // 3. Curved Optical Visor Shield & Brow Rim
  const visorGeo = new THREE.CylinderGeometry(
    0.86,
    0.82,
    0.34,
    40,
    1,
    true,
    -Math.PI * 0.34,
    Math.PI * 0.68,
  );
  disposables.push(visorGeo);
  const visorMesh = new THREE.Mesh(visorGeo, visorGlassMat);
  visorMesh.position.set(0, 0.16, 0.08);
  visorMesh.renderOrder = 2;
  headPivot.add(visorMesh);

  const browFrameGeo = new THREE.TorusGeometry(0.84, 0.022, 12, 48, Math.PI * 0.68);
  disposables.push(browFrameGeo);
  const browFrame = new THREE.Mesh(browFrameGeo, brushedAlloy);
  browFrame.rotation.x = Math.PI / 2;
  browFrame.rotation.z = -Math.PI * 0.84;
  browFrame.position.set(0, 0.33, 0.08);
  headPivot.add(browFrame);

  // 4. Twin Expressive Optical Eyes
  const eyeBezelGeo = new THREE.TorusGeometry(0.115, 0.018, 12, 32);
  const eyeReticleGeo = new THREE.RingGeometry(0.068, 0.088, 24, 1, 0, Math.PI * 1.45);
  const eyePupilGeo = new THREE.SphereGeometry(0.056, 24, 24);
  const eyeLidGeo = new THREE.BoxGeometry(0.25, 0.12, 0.06);
  disposables.push(eyeBezelGeo, eyeReticleGeo, eyePupilGeo, eyeLidGeo);

  const createEyeAssembly = (xPos: number) => {
    const group = new THREE.Group();
    group.position.set(xPos, 0.15, 0.78);
    group.rotation.y = xPos > 0 ? 0.22 : -0.22;

    const bezel = new THREE.Mesh(eyeBezelGeo, brushedAlloy);
    group.add(bezel);

    const reticle = new THREE.Mesh(eyeReticleGeo, accentEmissiveMat);
    reticle.position.z = 0.01;
    group.add(reticle);

    const pupil = new THREE.Mesh(eyePupilGeo, eyeEmissiveMat);
    pupil.scale.set(1, 1, 0.45);
    pupil.position.z = 0.012;
    group.add(pupil);

    const upperLid = new THREE.Mesh(eyeLidGeo, obsidianMetal);
    upperLid.position.set(0, 0.13, 0.02);
    group.add(upperLid);

    const lowerLid = new THREE.Mesh(eyeLidGeo, obsidianMetal);
    lowerLid.position.set(0, -0.13, 0.02);
    group.add(lowerLid);

    headPivot.add(group);
    return { group, reticle, pupil, upperLid, lowerLid };
  };

  const leftEye = createEyeAssembly(-0.305);
  const rightEye = createEyeAssembly(0.305);

  // 5. Temple Transducers / Ear Fins
  const earFinGeo = createEarFinGeometry();
  const earHubGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.09, 24);
  const earGlowRingGeo = new THREE.TorusGeometry(0.125, 0.012, 10, 28);
  disposables.push(earFinGeo, earHubGeo, earGlowRingGeo);

  const createEarAssembly = (side: -1 | 1) => {
    const ear = new THREE.Group();
    ear.position.set(side * 0.87, 0.05, -0.04);
    ear.rotation.y = side * (Math.PI / 2 - 0.12);
    ear.rotation.z = side * -0.06;

    const fin = new THREE.Mesh(earFinGeo, brushedAlloy);
    fin.position.set(0, 0.06, -0.02);
    ear.add(fin);

    const hub = new THREE.Mesh(earHubGeo, obsidianMetal);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.02, 0.03);
    ear.add(hub);

    const ring = new THREE.Mesh(earGlowRingGeo, eyeEmissiveMat);
    ring.position.set(0, 0.02, 0.072);
    ear.add(ring);

    headPivot.add(ear);
  };
  createEarAssembly(-1);
  createEarAssembly(1);

  // 6. Articulated Lower Jaw & Chin Guard
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.62, 0.56);
  headPivot.add(jawGroup);

  const jawGuardGeo = createJawGuardGeometry();
  disposables.push(jawGuardGeo);
  const jawGuard = new THREE.Mesh(jawGuardGeo, brushedAlloy);
  jawGuard.rotation.x = -0.24;
  jawGroup.add(jawGuard);

  // 7. Vocal Resonance Matrix (9 harmonic bars)
  const mouthBars: THREE.Mesh[] = [];
  const barGeo = new THREE.BoxGeometry(0.024, 0.075, 0.02);
  disposables.push(barGeo);
  const barCount = 9;
  for (let i = 0; i < barCount; i++) {
    const offset = i - (barCount - 1) / 2;
    const bar = new THREE.Mesh(barGeo, eyeEmissiveMat);
    const arcAngle = offset * 0.085;
    bar.position.set(
      Math.sin(arcAngle) * 0.62,
      -0.36 + Math.abs(offset) * 0.008,
      0.775 - Math.abs(offset) * 0.015,
    );
    bar.rotation.y = arcAngle * 1.1;
    headPivot.add(bar);
    mouthBars.push(bar);
  }

  // 8. Neck Column & Holographic Projection Emitter Base
  const neckPoints = [
    new THREE.Vector2(0.0, -1.72),
    new THREE.Vector2(0.58, -1.72),
    new THREE.Vector2(0.52, -1.58),
    new THREE.Vector2(0.32, -1.52),
    new THREE.Vector2(0.28, -1.12),
    new THREE.Vector2(0.36, -0.96),
  ];
  const neckGeo = new THREE.LatheGeometry(neckPoints, 40);
  disposables.push(neckGeo);
  const neckMesh = new THREE.Mesh(neckGeo, obsidianMetal);
  root.add(neckMesh);

  const emitterRingGeo = new THREE.TorusGeometry(0.68, 0.018, 14, 64);
  disposables.push(emitterRingGeo);
  const emitterRing = new THREE.Mesh(emitterRingGeo, eyeEmissiveMat);
  emitterRing.rotation.x = Math.PI / 2;
  emitterRing.position.y = -1.66;
  root.add(emitterRing);

  const emitterOuterRingGeo = new THREE.TorusGeometry(0.92, 0.008, 10, 72);
  disposables.push(emitterOuterRingGeo);
  const emitterOuterRing = new THREE.Mesh(
    emitterOuterRingGeo,
    accentEmissiveMat,
  );
  emitterOuterRing.rotation.x = Math.PI / 2;
  emitterOuterRing.position.y = -1.72;
  root.add(emitterOuterRing);

  // Upward holographic projection beam cone
  const beamGeo = new THREE.CylinderGeometry(1.38, 0.66, 2.55, 48, 1, true);
  disposables.push(beamGeo);
  const beamMat = createEmitterBeamMaterial(initialPrimary);
  holoMaterials.push(beamMat);
  disposables.push(beamMat);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.y = -0.45;
  beamMesh.renderOrder = 1;
  root.add(beamMesh);

  // 9. Three Orbiting Celestial Astrolabe Rings around the head
  const astrolabeRings: RobotHeadRig['astrolabeRings'] = [];
  const ringConfigs = [
    { radius: 1.62, tube: 0.009, tiltX: 0.42, tiltZ: 0.25, speedY: 0.36, speedX: 0.08, nodes: 3 },
    { radius: 1.94, tube: 0.007, tiltX: -0.58, tiltZ: 0.48, speedY: -0.26, speedX: 0.05, nodes: 4 },
    { radius: 2.26, tube: 0.006, tiltX: 0.22, tiltZ: -0.62, speedY: 0.18, speedX: -0.06, nodes: 2 },
  ];

  const nodeGeo = new THREE.SphereGeometry(0.036, 14, 14);
  disposables.push(nodeGeo);

  ringConfigs.forEach((cfg, idx) => {
    const ringGroup = new THREE.Group();
    ringGroup.position.set(0, 0.1, 0);
    ringGroup.rotation.set(cfg.tiltX, 0, cfg.tiltZ);

    const ringGeo = new THREE.TorusGeometry(cfg.radius, cfg.tube, 10, 96);
    disposables.push(ringGeo);
    const ringMesh = new THREE.Mesh(
      ringGeo,
      idx % 2 === 0 ? eyeEmissiveMat : accentEmissiveMat,
    );
    ringMesh.rotation.x = Math.PI / 2;
    ringGroup.add(ringMesh);

    for (let n = 0; n < cfg.nodes; n++) {
      const a = (n / cfg.nodes) * Math.PI * 2;
      const nodeMesh = new THREE.Mesh(nodeGeo, eyeEmissiveMat);
      nodeMesh.position.set(
        Math.cos(a) * cfg.radius,
        0,
        Math.sin(a) * cfg.radius,
      );
      ringGroup.add(nodeMesh);
    }

    root.add(ringGroup);
    astrolabeRings.push({
      group: ringGroup,
      baseTiltX: cfg.tiltX,
      baseTiltZ: cfg.tiltZ,
      speedY: cfg.speedY,
      speedX: cfg.speedX,
    });
  });

  // Reusable animation state (zero GC in loop)
  let smoothTargetRotY = 0;
  let smoothTargetRotX = 0;
  let smoothDensity = 1.0;
  let smoothPulse = 0.0;
  let blinkTimer = 3.2;
  let blinkAmount = 0;

  const update: RobotHeadRig['update'] = ({
    elapsed,
    delta,
    pointerX,
    pointerY,
    universeSpeed,
    holoDensity,
    expression,
    activityState,
    audioLevel,
    primaryColor,
    secondaryColor,
    reducedMotion,
  }) => {
    const dt = Math.min(delta, 0.1);
    const motionScale = reducedMotion ? 0.12 : 1.0;
    const speed = universeSpeed * motionScale;
    const clampedAudio = THREE.MathUtils.clamp(audioLevel, 0, 1);

    // Smooth color transitions
    const colorLerp = 1 - Math.exp(-4.5 * dt);
    eyeEmissiveMat.color.lerp(primaryColor, colorLerp);
    eyeEmissiveMat.emissive.lerp(primaryColor, colorLerp);
    accentEmissiveMat.color.lerp(secondaryColor, colorLerp);
    accentEmissiveMat.emissive.lerp(secondaryColor, colorLerp);
    wireframeMat.color.lerp(primaryColor, colorLerp);

    for (const mat of holoMaterials) {
      if (mat.uniforms.uPrimaryColor) {
        mat.uniforms.uPrimaryColor.value.lerp(primaryColor, colorLerp);
      }
      if (mat.uniforms.uSecondaryColor) {
        mat.uniforms.uSecondaryColor.value.lerp(secondaryColor, colorLerp);
      }
    }

    // Smooth density & pulse mode intensity driven by state & voice amplitude
    const activityDensityBoost =
      activityState === 'speaking'
        ? 0.25 + clampedAudio * 0.4
        : activityState === 'thinking'
          ? 0.28
          : activityState === 'listening'
            ? 0.12 + clampedAudio * 0.22
            : 0;
    smoothDensity = THREE.MathUtils.damp(
      smoothDensity,
      holoDensity + activityDensityBoost,
      6.0,
      dt,
    );

    const targetPulse =
      activityState === 'thinking'
        ? 0.95
        : activityState === 'speaking'
          ? 0.35 + clampedAudio * 0.85
          : expression === 'pulse'
            ? 1.0
            : expression === 'analysis'
              ? 0.38
              : 0.0;
    smoothPulse = THREE.MathUtils.damp(smoothPulse, targetPulse, 6.0, dt);

    const shaderSpeedBoost = activityState === 'thinking' ? 1.75 : 1.0;
    const shaderTime = elapsed * (0.65 + 0.55 * speed) * shaderSpeedBoost;
    holoShellMat.uniforms.uTime.value = shaderTime;
    holoShellMat.uniforms.uDensity.value = smoothDensity;
    holoShellMat.uniforms.uPulse.value = smoothPulse;

    faceParticleMat.uniforms.uTime.value = shaderTime;
    faceParticleMat.uniforms.uDensity.value = smoothDensity;
    faceParticleMat.uniforms.uPulse.value = smoothPulse;

    beamMat.uniforms.uTime.value = shaderTime;
    beamMat.uniforms.uDensity.value = smoothDensity;

    wireframeMat.opacity = (0.12 + smoothPulse * 0.1) * smoothDensity;

    // Subtle cosmic float & gaze tracking toward pointer
    const idleFloatY =
      Math.sin(elapsed * 0.9 * motionScale) * 0.055 * motionScale;
    const idleTiltY =
      Math.sin(elapsed * 0.42 * motionScale) * 0.08 * motionScale;
    const idleTiltX =
      Math.cos(elapsed * 0.35 * motionScale) * 0.04 * motionScale;

    const goalRotY = pointerX * 0.34 + idleTiltY;
    const goalRotX = -pointerY * 0.22 + idleTiltX;

    smoothTargetRotY = THREE.MathUtils.damp(smoothTargetRotY, goalRotY, 4.5, dt);
    smoothTargetRotX = THREE.MathUtils.damp(smoothTargetRotX, goalRotX, 4.5, dt);

    headPivot.position.y = 0.1 + idleFloatY;
    headPivot.rotation.y = smoothTargetRotY;
    headPivot.rotation.x = smoothTargetRotX;

    // Natural eye blink & expression aperture
    blinkTimer -= dt;
    if (blinkTimer <= 0 && !reducedMotion) {
      blinkTimer = expression === 'analysis' ? 4.8 : 3.1 + ((elapsed * 1.7) % 2.5);
      blinkAmount = 1.0;
    }
    blinkAmount = THREE.MathUtils.damp(blinkAmount, 0, 14.0, dt);

    const focusNarrow =
      activityState === 'thinking'
        ? 0.028
        : activityState === 'listening'
          ? -0.015
          : expression === 'analysis'
            ? 0.032
            : 0.0;
    const lidOffset = 0.132 - focusNarrow - blinkAmount * 0.072;
    leftEye.upperLid.position.y = lidOffset;
    leftEye.lowerLid.position.y = -lidOffset;
    rightEye.upperLid.position.y = lidOffset;
    rightEye.lowerLid.position.y = -lidOffset;

    // Eye reticle rotation & micro-saccade pupil look
    const reticleSpeed =
      activityState === 'thinking'
        ? 3.2
        : activityState === 'speaking'
          ? 1.5 + clampedAudio * 2.0
          : expression === 'analysis'
            ? 1.8
            : expression === 'pulse'
              ? 1.1
              : 0.45;
    leftEye.reticle.rotation.z += dt * reticleSpeed * motionScale;
    rightEye.reticle.rotation.z -= dt * reticleSpeed * motionScale;

    const pupilShiftX = THREE.MathUtils.clamp(pointerX * 0.025, -0.028, 0.028);
    const pupilShiftY = THREE.MathUtils.clamp(pointerY * 0.02, -0.022, 0.022);
    leftEye.pupil.position.x = pupilShiftX;
    leftEye.pupil.position.y = pupilShiftY;
    rightEye.pupil.position.x = pupilShiftX;
    rightEye.pupil.position.y = pupilShiftY;

    const eyeGlowBoost =
      activityState === 'speaking'
        ? 2.4 + clampedAudio * 1.4
        : activityState === 'thinking'
          ? 2.7 + Math.sin(elapsed * 7.0) * 0.5
          : activityState === 'listening'
            ? 2.45 + clampedAudio * 0.9
            : expression === 'pulse'
              ? 2.4 + Math.sin(elapsed * 4.5) * 0.55
              : 2.1;
    eyeEmissiveMat.emissiveIntensity = eyeGlowBoost * (0.7 + 0.3 * smoothDensity);

    // Vocal resonance matrix harmonic wave synced with speaking audio level
    const waveSpeed =
      activityState === 'speaking'
        ? 14.0
        : activityState === 'thinking'
          ? 6.5
          : activityState === 'listening'
            ? 4.0
            : 2.2;
    const waveAmp =
      activityState === 'speaking'
        ? 0.45 + clampedAudio * 1.85
        : activityState === 'listening'
          ? 0.25 + clampedAudio * 0.9
          : activityState === 'thinking'
            ? 0.55
            : 0.22;

    for (let i = 0; i < mouthBars.length; i++) {
      const distFromCenter = Math.abs(i - 4) / 4;
      const envelope = 1.0 - distFromCenter * 0.55;
      const harmonic =
        0.3 +
        (0.5 + 0.5 * Math.sin(elapsed * waveSpeed - i * 0.72)) *
          waveAmp *
          envelope *
          motionScale;
      mouthBars[i].scale.y = harmonic;
    }

    // Subtle jaw articulation when speaking
    const jawSpeakDrop =
      activityState === 'speaking' ? clampedAudio * 0.045 * motionScale : 0;
    jawGroup.position.y =
      -0.62 -
      Math.sin(elapsed * 1.4 * motionScale) * 0.008 -
      smoothPulse * 0.012 -
      jawSpeakDrop;

    // Celestial astrolabe rings orbital motion
    const ringBoost =
      activityState === 'thinking'
        ? 1.8
        : activityState === 'speaking'
          ? 1.25 + clampedAudio * 0.6
          : expression === 'pulse'
            ? 1.55
            : 1.0;
    for (let i = 0; i < astrolabeRings.length; i++) {
      const r = astrolabeRings[i];
      r.group.rotation.y += dt * r.speedY * speed * ringBoost;
      r.group.rotation.x =
        r.baseTiltX + Math.sin(elapsed * 0.35 * speed + i) * 0.12 * motionScale;
      r.group.rotation.z =
        r.baseTiltZ + Math.cos(elapsed * 0.28 * speed + i) * 0.1 * motionScale;
    }
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    root,
    headPivot,
    jawGroup,
    leftEye,
    rightEye,
    mouthBars,
    astrolabeRings,
    holoMaterials,
    wireframeMaterial: wireframeMat,
    emissiveMaterials,
    update,
    dispose,
  };
}
