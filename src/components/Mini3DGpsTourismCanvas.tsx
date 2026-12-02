import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TouristSpotItem } from '../types/hologram';

interface Mini3DGpsTourismCanvasProps {
  spots: TouristSpotItem[];
  activeIndex: number;
  userLocation: { lat: number; lng: number } | null;
  onSelectSpot: (index: number) => void;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _mouseVec = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function latLngToSphereVector(
  lat: number,
  lng: number,
  radius: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return target.set(x, y, z);
}

function buildProceduralEarthTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep ocean gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, 512);
  oceanGrad.addColorStop(0, '#071b33');
  oceanGrad.addColorStop(0.5, '#051226');
  oceanGrad.addColorStop(1, '#081d38');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle bathymetric bands
  ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.ellipse(
      ((i * 137) % 920) + 50,
      ((i * 89) % 410) + 50,
      90 + (i % 4) * 30,
      36 + (i % 3) * 18,
      0.3,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Stylized continent silhouettes mapped to equirectangular UV
  const drawPoly = (pts: Array<[number, number]>, fill: string, stroke: string) => {
    ctx.beginPath();
    pts.forEach(([lon, lat], i) => {
      const x = ((lon + 180) / 360) * 1024;
      const y = ((90 - lat) / 180) * 512;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  };

  const landFill = '#0f3b4c';
  const landStroke = '#38bdf8';

  // South America
  drawPoly(
    [
      [-80, 10],
      [-62, 11],
      [-48, 0],
      [-35, -6],
      [-38, -18],
      [-48, -28],
      [-58, -38],
      [-67, -54],
      [-74, -46],
      [-71, -20],
      [-81, -5],
    ],
    '#114b5c',
    '#34d399',
  );

  // North & Central America
  drawPoly(
    [
      [-165, 65],
      [-130, 70],
      [-90, 68],
      [-60, 48],
      [-78, 30],
      [-85, 14],
      [-98, 16],
      [-115, 32],
      [-125, 48],
      [-150, 60],
    ],
    landFill,
    landStroke,
  );

  // Europe
  drawPoly(
    [
      [-9, 37],
      [4, 43],
      [-5, 50],
      [10, 58],
      [28, 70],
      [45, 66],
      [42, 46],
      [25, 38],
      [12, 42],
    ],
    landFill,
    landStroke,
  );

  // Africa
  drawPoly(
    [
      [-17, 15],
      [-6, 35],
      [32, 31],
      [50, 12],
      [40, -12],
      [28, -33],
      [16, -34],
      [11, -6],
      [-8, 5],
    ],
    landFill,
    landStroke,
  );

  // Asia
  drawPoly(
    [
      [40, 45],
      [68, 68],
      [135, 70],
      [170, 65],
      [142, 44],
      [122, 30],
      [105, 12],
      [78, 8],
      [62, 24],
      [38, 32],
    ],
    landFill,
    landStroke,
  );

  // Australia
  drawPoly(
    [
      [114, -22],
      [132, -12],
      [152, -25],
      [148, -38],
      [130, -33],
      [115, -34],
    ],
    landFill,
    landStroke,
  );

  // Geodetic meridian & parallel grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 1;
  for (let lon = -150; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * 1024;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * 512;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material?.dispose();
      }
    }
  });
}

export function Mini3DGpsTourismCanvas({
  spots,
  activeIndex,
  userLocation,
  onSelectSpot,
}: Mini3DGpsTourismCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const spotsRef = useRef<TouristSpotItem[]>(spots);
  const activeIndexRef = useRef<number>(activeIndex);
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(userLocation);
  const onSelectSpotRef = useRef(onSelectSpot);
  const syncMarkersRef = useRef<() => void>(() => {});
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    spotsRef.current = spots;
    activeIndexRef.current = activeIndex;
    userLocationRef.current = userLocation;
    syncMarkersRef.current();
  }, [spots, activeIndex, userLocation]);

  useEffect(() => {
    onSelectSpotRef.current = onSelectSpot;
  }, [onSelectSpot]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = container.clientWidth || 280;
    const height = container.clientHeight || 148;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x040916, 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040916);
    scene.fog = new THREE.FogExp2(0x040916, 0.085);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 50);
    camera.position.set(0, 0.72, 3.15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.minDistance = 2.1;
    controls.maxDistance = 4.8;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;

    // Warm key light + cool sky/ground HemisphereLight + rim accent
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(4, 5, 4);
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x091326, 0.9);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x34d399, 1.1);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    // 1. Globe Root Group
    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const earthTexture = buildProceduralEarthTexture();
    earthTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 48, 36),
      new THREE.MeshStandardMaterial({
        map: earthTexture,
        roughness: 0.42,
        metalness: 0.25,
        emissive: new THREE.Color(0x061b2e),
        emissiveIntensity: 0.45,
      }),
    );
    globeGroup.add(earthMesh);

    const gridWireMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.012, 24, 18),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.12,
      }),
    );
    globeGroup.add(gridWireMesh);

    const atmosphereMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.07, 40, 30),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.16,
        roughness: 0.15,
        metalness: 0.1,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    atmosphereMesh.renderOrder = 2;
    globeGroup.add(atmosphereMesh);

    // 2. Gimbal Rings + Sweeping Radar Arc
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.26, 0.014, 12, 72),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.25,
        metalness: 0.85,
        emissive: new THREE.Color(0x0284c7),
        emissiveIntensity: 0.55,
      }),
    );
    outerRing.rotation.x = Math.PI / 2.2;
    scene.add(outerRing);

    const scanRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.01, 10, 64),
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        roughness: 0.2,
        metalness: 0.8,
        emissive: new THREE.Color(0x059669),
        emissiveIntensity: 0.7,
      }),
    );
    scanRing.rotation.y = Math.PI / 4;
    scene.add(scanRing);

    // 3. Composite 3-Part GPS Satellite orbiting Earth
    const satelliteOrbit = new THREE.Group();
    satelliteOrbit.rotation.z = 0.38;
    scene.add(satelliteOrbit);

    const satelliteGroup = new THREE.Group();
    satelliteGroup.position.set(1.32, 0, 0);

    const satBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.08, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        metalness: 0.92,
        roughness: 0.18,
      }),
    );
    satelliteGroup.add(satBody);

    const solarWingGeo = new THREE.BoxGeometry(0.03, 0.28, 0.09);
    const solarWingMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      metalness: 0.65,
      roughness: 0.35,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.35,
    });
    const wingTop = new THREE.Mesh(solarWingGeo, solarWingMat);
    wingTop.position.set(0, 0.18, 0);
    const wingBottom = new THREE.Mesh(solarWingGeo, solarWingMat);
    wingBottom.position.set(0, -0.18, 0);
    satelliteGroup.add(wingTop, wingBottom);

    const satDish = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.06, 14),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.85,
        roughness: 0.25,
      }),
    );
    satDish.rotation.z = -Math.PI / 2;
    satDish.position.set(-0.08, 0, 0);
    satelliteGroup.add(satDish);
    satelliteOrbit.add(satelliteGroup);

    // 4. Tourist & GPS Marker Beacons Group attached to Globe
    const markersGroup = new THREE.Group();
    globeGroup.add(markersGroup);

    const clickableHitboxes: THREE.Mesh[] = [];
    let targetYaw = 0;
    let targetTilt = 0.3;
    let userDragging = false;
    let pointerDownTime = 0;

    controls.addEventListener('start', () => {
      userDragging = true;
    });
    controls.addEventListener('end', () => {
      userDragging = false;
    });

    const createBeacon = (
      lat: number,
      lng: number,
      colorHex: number,
      scaleFactor: number,
      spotIdx: number | null,
    ) => {
      const beacon = new THREE.Group();
      const pos = latLngToSphereVector(lat, lng, 1.01, _vec3A);
      beacon.position.copy(pos);
      const normal = _vec3B.copy(pos).normalize();
      beacon.quaternion.setFromUnitVectors(_upVec, normal);

      // Part 1: Ground Halo Ring
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.045 * scaleFactor, 0.008 * scaleFactor, 8, 24),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: new THREE.Color(colorHex),
          emissiveIntensity: 0.85,
          roughness: 0.35,
          metalness: 0.5,
        }),
      );
      halo.rotation.x = Math.PI / 2;
      beacon.add(halo);

      // Part 2: Tapered Vertical Spire
      const spireH = 0.18 * scaleFactor;
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006 * scaleFactor, 0.015 * scaleFactor, spireH, 10),
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          metalness: 0.85,
          roughness: 0.25,
        }),
      );
      spire.position.y = spireH * 0.5;
      beacon.add(spire);

      // Part 3: Faceted Diamond Beacon Head
      const head = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.044 * scaleFactor, 0),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: new THREE.Color(colorHex),
          emissiveIntensity: 0.9,
          metalness: 0.3,
          roughness: 0.15,
        }),
      );
      head.position.y = spireH + 0.03 * scaleFactor;
      beacon.add(head);

      if (spotIdx !== null) {
        const hit = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.y = spireH * 0.6;
        hit.layers.set(1);
        hit.userData.spotIndex = spotIdx;
        beacon.add(hit);
        clickableHitboxes.push(hit);
      }

      return beacon;
    };

    const syncMarkers = () => {
      clickableHitboxes.length = 0;
      while (markersGroup.children.length > 0) {
        const child = markersGroup.children[0];
        markersGroup.remove(child);
        disposeObjectTree(child);
      }

      if (userLocationRef.current) {
        markersGroup.add(
          createBeacon(
            userLocationRef.current.lat,
            userLocationRef.current.lng,
            0x10b981,
            1.1,
            null,
          ),
        );
      }

      const list = spotsRef.current;
      const curIdx = activeIndexRef.current;
      list.forEach((spot, idx) => {
        const isActive = idx === curIdx;
        markersGroup.add(
          createBeacon(
            spot.location.lat,
            spot.location.lng,
            isActive ? 0xfbbf24 : 0x38bdf8,
            isActive ? 1.38 : 0.88,
            idx,
          ),
        );
      });

      const focusSpot = list[curIdx];
      const focusLatLng = focusSpot?.location || userLocationRef.current;
      if (focusLatLng) {
        const theta = (focusLatLng.lng + 180) * (Math.PI / 180);
        targetYaw = -theta + Math.PI / 2;
        targetTilt = THREE.MathUtils.clamp(
          (focusLatLng.lat * Math.PI) / 180 * 0.45,
          -0.45,
          0.55,
        );
      }
    };

    syncMarkersRef.current = syncMarkers;
    syncMarkers();

    // Click Raycasting on Layer 1
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    const onPointerDown = () => {
      pointerDownTime = performance.now();
    };
    const onPointerUp = (event: PointerEvent) => {
      if (performance.now() - pointerDownTime > 260) return;
      const rect = renderer.domElement.getBoundingClientRect();
      _mouseVec.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      _mouseVec.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouseVec, camera);
      const hits = raycaster.intersectObjects(clickableHitboxes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.spotIndex;
        if (typeof idx === 'number') {
          onSelectSpotRef.current(idx);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver for responsive miniature viewport
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(100, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      satelliteOrbit.rotation.y = elapsed * 0.72;
      outerRing.rotation.z = elapsed * 0.18;
      scanRing.rotation.x = Math.sin(elapsed * 0.45) * 0.45;

      if (!userDragging) {
        if (spotsRef.current.length > 0 || userLocationRef.current) {
          const diff =
            ((targetYaw - globeGroup.rotation.y + Math.PI * 3) % (Math.PI * 2)) -
            Math.PI;
          globeGroup.rotation.y = THREE.MathUtils.damp(
            globeGroup.rotation.y,
            globeGroup.rotation.y + diff + Math.sin(elapsed * 0.35) * 0.08,
            2.6,
            dt,
          );
          globeGroup.rotation.x = THREE.MathUtils.damp(
            globeGroup.rotation.x,
            targetTilt,
            2.6,
            dt,
          );
        } else {
          globeGroup.rotation.y += dt * 0.28;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      earthTexture.dispose();
      envTex.dispose();
      disposeObjectTree(scene);
      renderer.dispose();
      container.innerHTML = '';
    };
  }, []);

  if (webglFallback) {
    return (
      <div className="w-full h-[104px] sm:h-[112px] bg-[#040916] flex items-center justify-center text-[11px] text-sky-300 px-3 text-center">
        Radar GPS 3D indisponível neste dispositivo. Use os controles abaixo para abrir o mapa.
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      aria-label="Globo GPS 3D interativo de pontos turísticos"
      className="relative w-full h-[104px] sm:h-[112px] bg-[#040916] cursor-grab active:cursor-grabbing select-none"
    />
  );
}
