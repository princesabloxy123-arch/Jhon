import * as THREE from 'three';

export interface ThinkingBrainRig {
  root: THREE.Group;
  update: (params: {
    elapsed: number;
    delta: number;
    primaryColor: THREE.Color;
    secondaryColor: THREE.Color;
    thinkingActive: boolean;
    reducedMotion: boolean;
  }) => void;
  dispose: () => void;
}

/**
 * Generates one sculpted cerebral hemisphere with realistic frontal/temporal/occipital
 * silhouette and cortical gyri/sulci folds.
 */
function createHemisphereGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.68, 48, 36);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);

    let x = v.x;
    let y = v.y;
    let z = v.z;

    // Flatten medial wall facing the longitudinal fissure
    if (side === -1 && x > 0) {
      x *= 0.14;
    } else if (side === 1 && x < 0) {
      x *= 0.14;
    }

    // Anatomical proportions: longer front-to-back, tapered frontal lobe, tucked base
    x *= 0.72;
    y *= 0.84;
    z *= 1.18;

    // Temporal lobe flare on lower outer side
    const outerDist = side === -1 ? Math.max(0, -x) : Math.max(0, x);
    if (y < 0.05 && y > -0.45 && z > -0.25 && z < 0.45) {
      const temporal = Math.exp(-Math.pow((z - 0.08) * 3.2, 2)) * outerDist;
      x += side * temporal * 0.14;
      y -= temporal * 0.08;
    }

    // Taper anterior frontal pole
    if (z > 0.2) {
      const frontTaper = THREE.MathUtils.smoothstep(z, 0.2, 0.85);
      x *= 1 - frontTaper * 0.16;
      y -= frontTaper * 0.06;
    }

    // Cortical gyri/sulci folding waves on outer surface
    const foldA = Math.sin(x * 13.5 + z * 8.2) * Math.cos(y * 12.0 - z * 6.5);
    const foldB = Math.sin(z * 15.0 - y * 9.5) * Math.cos(x * 11.0 + y * 7.0);
    const ridge = (foldA * 0.6 + foldB * 0.4) * 0.036;
    const outerWeight = THREE.MathUtils.smoothstep(outerDist, 0.04, 0.28);

    const len = Math.sqrt(x * x + y * y + z * z) || 1;
    x += (x / len) * ridge * outerWeight;
    y += (y / len) * ridge * outerWeight;
    z += (z / len) * ridge * outerWeight;

    // Shift laterally to leave clean longitudinal fissure
    x += side * 0.055;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

function createCerebellumGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.32, 32, 24);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x * 1.48;
    const ny = v.y * 0.72;
    const nz = v.z * 0.96;
    // Fine horizontal cerebellar folia striations
    const folia = Math.sin(ny * 36.0) * 0.015;
    pos.setXYZ(i, nx + Math.sign(nx) * folia, ny, nz + folia);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildThinkingBrain(
  initialPrimary: THREE.Color,
  initialSecondary: THREE.Color,
): ThinkingBrainRig {
  const disposables: { dispose: () => void }[] = [];

  const root = new THREE.Group();
  root.visible = false;
  root.scale.setScalar(0.001);

  const brainPivot = new THREE.Group();
  brainPivot.position.set(0, 0.14, 0);
  root.add(brainPivot);

  // Materials
  const cortexMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0b1730'),
    emissive: initialPrimary.clone().multiplyScalar(0.45),
    emissiveIntensity: 1.25,
    roughness: 0.22,
    metalness: 0.25,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.86,
  });
  disposables.push(cortexMat);

  const wireCortexMat = new THREE.MeshBasicMaterial({
    color: initialPrimary.clone(),
    wireframe: true,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(wireCortexMat);

  const coreGlowMat = new THREE.MeshStandardMaterial({
    color: initialSecondary.clone(),
    emissive: initialSecondary.clone(),
    emissiveIntensity: 2.2,
    roughness: 0.18,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
  });
  disposables.push(coreGlowMat);

  const axonMat = new THREE.MeshStandardMaterial({
    color: initialPrimary.clone(),
    emissive: initialPrimary.clone(),
    emissiveIntensity: 2.0,
    roughness: 0.2,
    metalness: 0.2,
    transparent: true,
    opacity: 0.85,
  });
  disposables.push(axonMat);

  // 1 & 2. Left & Right Cerebral Hemispheres + Wireframe Neural Shells
  const leftGeo = createHemisphereGeometry(-1);
  const rightGeo = createHemisphereGeometry(1);
  disposables.push(leftGeo, rightGeo);

  const leftHemi = new THREE.Mesh(leftGeo, cortexMat);
  const rightHemi = new THREE.Mesh(rightGeo, cortexMat);
  brainPivot.add(leftHemi, rightHemi);

  const leftWire = new THREE.Mesh(leftGeo, wireCortexMat);
  leftWire.scale.setScalar(1.028);
  const rightWire = new THREE.Mesh(rightGeo, wireCortexMat);
  rightWire.scale.setScalar(1.028);
  brainPivot.add(leftWire, rightWire);

  // 3. Cerebellum
  const cerebellumGeo = createCerebellumGeometry();
  disposables.push(cerebellumGeo);
  const cerebellumMesh = new THREE.Mesh(cerebellumGeo, cortexMat);
  cerebellumMesh.position.set(0, -0.44, -0.42);
  brainPivot.add(cerebellumMesh);

  // 4. Brainstem / Thalamus Core (LatheGeometry)
  const stemPoints = [
    new THREE.Vector2(0.0, -0.92),
    new THREE.Vector2(0.11, -0.92),
    new THREE.Vector2(0.13, -0.62),
    new THREE.Vector2(0.19, -0.35),
    new THREE.Vector2(0.24, -0.08),
    new THREE.Vector2(0.0, 0.04),
  ];
  const stemGeo = new THREE.LatheGeometry(stemPoints, 24);
  disposables.push(stemGeo);
  const stemMesh = new THREE.Mesh(stemGeo, coreGlowMat);
  stemMesh.position.set(0, -0.05, -0.06);
  stemMesh.rotation.x = 0.16;
  brainPivot.add(stemMesh);

  // 5. Internal Corpus Callosum Neural Bridge & Axon Pathways (TubeGeometry)
  const axonCurves = [
    [
      new THREE.Vector3(-0.34, 0.16, 0.45),
      new THREE.Vector3(0, 0.28, 0.25),
      new THREE.Vector3(0.34, 0.16, 0.45),
    ],
    [
      new THREE.Vector3(-0.44, 0.26, 0.05),
      new THREE.Vector3(0, 0.36, -0.04),
      new THREE.Vector3(0.44, 0.26, 0.05),
    ],
    [
      new THREE.Vector3(-0.38, 0.12, -0.46),
      new THREE.Vector3(0, 0.22, -0.28),
      new THREE.Vector3(0.38, 0.12, -0.46),
    ],
    [
      new THREE.Vector3(-0.22, -0.15, 0.56),
      new THREE.Vector3(-0.46, 0.18, 0.02),
      new THREE.Vector3(-0.24, -0.12, -0.58),
    ],
    [
      new THREE.Vector3(0.22, -0.15, 0.56),
      new THREE.Vector3(0.46, 0.18, 0.02),
      new THREE.Vector3(0.24, -0.12, -0.58),
    ],
  ];

  axonCurves.forEach((pts) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.015, 8, false);
    disposables.push(tubeGeo);
    const tube = new THREE.Mesh(tubeGeo, axonMat);
    brainPivot.add(tube);
  });

  // 6. Synaptic Firing Nodes (InstancedMesh distributed across both hemispheres)
  const synapseCount = 42;
  const synapseGeo = new THREE.SphereGeometry(0.032, 12, 12);
  const synapseMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffffff'),
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(synapseGeo, synapseMat);

  const synapseInstances = new THREE.InstancedMesh(
    synapseGeo,
    synapseMat,
    synapseCount,
  );
  const synapsePositions: THREE.Vector3[] = [];
  const synapsePhases: number[] = [];
  const dummy = new THREE.Object3D();
  const instColor = new THREE.Color();

  for (let i = 0; i < synapseCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const u = ((i * 0.6180339887) % 1) * Math.PI * 2;
    const v = Math.acos(1 - 1.6 * (((i + 0.5) / synapseCount) % 1));
    const px = side * (0.14 + Math.abs(Math.sin(v) * Math.cos(u)) * 0.38);
    const py = Math.cos(v) * 0.44 + 0.05;
    const pz = Math.sin(v) * Math.sin(u) * 0.72;
    synapsePositions.push(new THREE.Vector3(px, py, pz));
    synapsePhases.push(i * 0.57);

    dummy.position.set(px, py, pz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    synapseInstances.setMatrixAt(i, dummy.matrix);
    synapseInstances.setColorAt(i, initialPrimary);
  }
  synapseInstances.instanceMatrix.needsUpdate = true;
  if (synapseInstances.instanceColor) {
    synapseInstances.instanceColor.needsUpdate = true;
  }
  brainPivot.add(synapseInstances);

  // 7. Orbiting Neural Pulse Ring around Brain
  const haloRingGeo = new THREE.TorusGeometry(1.12, 0.012, 10, 72);
  disposables.push(haloRingGeo);
  const haloRing = new THREE.Mesh(haloRingGeo, axonMat);
  haloRing.rotation.x = Math.PI * 0.42;
  brainPivot.add(haloRing);

  let visibilityBlend = 0;

  const update: ThinkingBrainRig['update'] = ({
    elapsed,
    delta,
    primaryColor,
    secondaryColor,
    thinkingActive,
    reducedMotion,
  }) => {
    const dt = Math.min(delta, 0.1);
    const targetBlend = thinkingActive ? 1.0 : 0.0;
    visibilityBlend = THREE.MathUtils.damp(visibilityBlend, targetBlend, 12.0, dt);

    if (visibilityBlend < 0.015 && !thinkingActive) {
      root.visible = false;
      root.scale.setScalar(0.001);
      return;
    }

    root.visible = true;
    const popScale = 0.75 + 0.35 * visibilityBlend;
    root.scale.setScalar(popScale);

    const motionScale = reducedMotion ? 0.2 : 1.0;
    const colorLerp = 1 - Math.exp(-6.0 * dt);

    cortexMat.emissive.lerp(primaryColor, colorLerp);
    wireCortexMat.color.lerp(primaryColor, colorLerp);
    coreGlowMat.color.lerp(secondaryColor, colorLerp);
    coreGlowMat.emissive.lerp(secondaryColor, colorLerp);
    axonMat.color.lerp(primaryColor, colorLerp);
    axonMat.emissive.lerp(primaryColor, colorLerp);

    // Pulsing neural cortex glow & breathing float
    const neuralPulse = 0.5 + 0.5 * Math.sin(elapsed * 6.5 * motionScale);
    cortexMat.emissiveIntensity = (1.1 + neuralPulse * 0.9) * visibilityBlend;
    cortexMat.opacity = 0.86 * visibilityBlend;
    wireCortexMat.opacity = (0.28 + neuralPulse * 0.22) * visibilityBlend;
    coreGlowMat.emissiveIntensity = (1.8 + neuralPulse * 1.4) * visibilityBlend;
    axonMat.emissiveIntensity = (1.6 + neuralPulse * 1.3) * visibilityBlend;

    brainPivot.rotation.y += dt * 1.15 * motionScale;
    brainPivot.position.y =
      0.14 + Math.sin(elapsed * 3.2 * motionScale) * 0.055;
    haloRing.rotation.z += dt * 1.8 * motionScale;
    haloRing.rotation.y = Math.sin(elapsed * 1.6 * motionScale) * 0.35;

    // Synaptic wave bursts across the 42 cortical nodes
    for (let i = 0; i < synapseCount; i++) {
      const p = synapsePositions[i];
      const wave = 0.5 + 0.5 * Math.sin(elapsed * 9.0 * motionScale - synapsePhases[i]);
      const nodeScale = (0.55 + Math.pow(wave, 2.2) * 1.45) * visibilityBlend;
      dummy.position.copy(p);
      dummy.scale.setScalar(nodeScale);
      dummy.updateMatrix();
      synapseInstances.setMatrixAt(i, dummy.matrix);

      instColor.copy(primaryColor).lerp(secondaryColor, wave);
      synapseInstances.setColorAt(i, instColor);
    }
    synapseInstances.instanceMatrix.needsUpdate = true;
    if (synapseInstances.instanceColor) {
      synapseInstances.instanceColor.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const item of disposables) {
      item.dispose();
    }
  };

  return {
    root,
    update,
    dispose,
  };
}
