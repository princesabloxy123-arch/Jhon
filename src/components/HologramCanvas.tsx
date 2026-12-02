import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildRobotHead } from '../scene/robotHead';
import { buildThinkingBrain } from '../scene/thinkingBrain';
import { buildUniverseField } from '../scene/universeField';
import {
  COSMIC_PALETTES,
  type CameraPreset,
  type HologramSettings,
  type RobotActivityState,
} from '../types/hologram';

interface HologramCanvasProps {
  settings: HologramSettings;
  cameraPreset: CameraPreset;
  presetVersion: number;
  activityState: RobotActivityState;
  audioLevelRef: MutableRefObject<number>;
  paused?: boolean;
}

const CAMERA_PRESET_POSITIONS: Record<CameraPreset, [number, number, number]> = {
  frontal: [0, 0.15, 4.75],
  orbital: [2.85, 1.35, 3.95],
  profile: [4.25, 0.25, 1.85],
};

// Module-scope reusable Color instances to guarantee zero GC inside animation loop
const _targetPrimary = new THREE.Color();
const _targetSecondary = new THREE.Color();
const _targetNebulaDeep = new THREE.Color();
const _targetNebulaHighlight = new THREE.Color();
const _cameraGoal = new THREE.Vector3();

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

export function HologramCanvas({
  settings,
  cameraPreset,
  presetVersion,
  activityState,
  audioLevelRef,
  paused = false,
}: HologramCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HologramSettings>(settings);
  const activityStateRef = useRef<RobotActivityState>(activityState);
  const pausedRef = useRef<boolean>(paused);
  const cameraTransitionRef = useRef<{
    active: boolean;
    preset: CameraPreset;
  }>({ active: false, preset: cameraPreset });

  const [contextLost, setContextLost] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    activityStateRef.current = activityState;
  }, [activityState]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    cameraTransitionRef.current = {
      active: true,
      preset: cameraPreset,
    };
  }, [cameraPreset, presetVersion]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const reducedMotionQuery = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    );
    let reducedMotion = reducedMotionQuery.matches;
    const handleReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const pixelRatio = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 2);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      onContextRestored,
    );

    // Scene & Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#03050c');
    scene.fog = new THREE.FogExp2('#03050c', 0.015);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Camera centered on the robot head
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 150);
    const initialPos = CAMERA_PRESET_POSITIONS[cameraPreset];
    camera.position.set(initialPos[0], initialPos[1], initialPos[2]);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -0.06, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = 2.75;
    controls.maxDistance = 9.2;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.78;
    controls.autoRotateSpeed = 0.55;
    controls.update();

    const onControlsStart = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlsStart);

    // Three-point Studio Lighting + Emitter Accent
    const hemiLight = new THREE.HemisphereLight('#7dd3fc', '#0f172a', 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#f8fafc', 1.65);
    keyLight.position.set(3.2, 4.5, 4.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.camera.left = -2.5;
      keyLight.shadow.camera.right = 2.5;
      keyLight.shadow.camera.top = 2.5;
      keyLight.shadow.camera.bottom = -2.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#60a5fa', 1.35);
    rimLight.position.set(-3.5, 2.2, -4.0);
    scene.add(rimLight);

    const initialPalette = COSMIC_PALETTES[settingsRef.current.palette];
    const initPrimary = new THREE.Color(initialPalette.primary);
    const initSecondary = new THREE.Color(initialPalette.secondary);
    const initNebulaDeep = new THREE.Color(initialPalette.nebulaDeep);
    const initNebulaHighlight = new THREE.Color(initialPalette.nebulaHighlight);

    const emitterLight = new THREE.PointLight(initPrimary, 2.6, 8.0, 1.6);
    emitterLight.position.set(0, -1.55, 0.55);
    scene.add(emitterLight);

    // Build Procedural 3D Robot Head, Thinking Brain & Universe Field
    const robotHead = buildRobotHead(initPrimary, initSecondary);
    scene.add(robotHead.root);

    const thinkingBrain = buildThinkingBrain(initPrimary, initSecondary);
    scene.add(thinkingBrain.root);

    const universeField = buildUniverseField(
      initPrimary,
      initSecondary,
      initNebulaDeep,
      initNebulaHighlight,
    );
    scene.add(universeField.root);

    // Post-processing on GPU devices
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.58,
        0.52,
        0.55,
      );
      composer.addPass(bloomPass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      renderer.compile(scene, camera);
    }

    // Pointer tracking for subtle robotic head & eye gaze response
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };
    const onPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    // Resize handling (supports both window resize and split-screen drawer open/close)
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w <= 0 || h <= 0) return;
      const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

      camera.aspect = w / h;
      camera.updateProjectionMatrix();

      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      if (composer) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(w, h);
      }
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // Animation loop (rAF on GPU, afterDraw fence pacing on software WebGL)
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let headBlend = 1.0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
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
    }

    function tick() {
      if (disposed) return;

      if (pausedRef.current || document.hidden) {
        // Drain clock delta so resuming does not cause an animation jump
        clock.getDelta();
        frameId = window.setTimeout(tick, 220);
        return;
      }

      const delta = clock.getDelta();
      const elapsed = clock.getElapsedTime();
      const current = settingsRef.current;
      const palette = COSMIC_PALETTES[current.palette];

      _targetPrimary.set(palette.primary);
      _targetSecondary.set(palette.secondary);
      _targetNebulaDeep.set(palette.nebulaDeep);
      _targetNebulaHighlight.set(palette.nebulaHighlight);

      const lightLerp = 1 - Math.exp(-4.0 * Math.min(delta, 0.1));
      emitterLight.color.lerp(_targetPrimary, lightLerp);
      rimLight.color.lerp(_targetSecondary, lightLerp);

      if (bloomPass) {
        bloomPass.strength = 0.42 + current.holoDensity * 0.24;
      }

      // Smooth camera preset transitions
      if (cameraTransitionRef.current.active) {
        const coords =
          CAMERA_PRESET_POSITIONS[cameraTransitionRef.current.preset];
        _cameraGoal.set(coords[0], coords[1], coords[2]);
        const dampFactor = 1 - Math.exp(-5.0 * Math.min(delta, 0.1));
        camera.position.lerp(_cameraGoal, dampFactor);
        if (camera.position.distanceTo(_cameraGoal) < 0.02) {
          camera.position.copy(_cameraGoal);
          cameraTransitionRef.current.active = false;
        }
      }

      controls.autoRotate =
        current.autoOrbit &&
        !isSoftwareGl &&
        !reducedMotion &&
        !cameraTransitionRef.current.active;
      controls.update();

      const activePixelRatio = renderer.getPixelRatio();
      const isThinkingNow = activityStateRef.current === 'thinking';

      headBlend = THREE.MathUtils.damp(
        headBlend,
        isThinkingNow ? 0.0 : 1.0,
        12.0,
        Math.min(delta, 0.1),
      );
      if (headBlend < 0.02 && isThinkingNow) {
        robotHead.root.visible = false;
      } else {
        robotHead.root.visible = true;
        robotHead.root.scale.setScalar(Math.max(0.001, headBlend));
        robotHead.update({
          elapsed,
          delta,
          pointerX,
          pointerY,
          universeSpeed: current.universeSpeed,
          holoDensity: current.holoDensity,
          expression: current.expression,
          activityState: activityStateRef.current,
          audioLevel: audioLevelRef.current,
          primaryColor: _targetPrimary,
          secondaryColor: _targetSecondary,
          reducedMotion,
        });
      }

      thinkingBrain.update({
        elapsed,
        delta,
        primaryColor: _targetPrimary,
        secondaryColor: _targetSecondary,
        thinkingActive: isThinkingNow,
        reducedMotion,
      });

      universeField.update({
        elapsed,
        delta,
        pixelRatio: activePixelRatio,
        universeSpeed: current.universeSpeed,
        primaryColor: _targetPrimary,
        secondaryColor: _targetSecondary,
        nebulaDeep: _targetNebulaDeep,
        nebulaHighlight: _targetNebulaHighlight,
        reducedMotion,
      });

      if (composer && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      reducedMotionQuery.removeEventListener(
        'change',
        handleReducedMotionChange,
      );
      window.removeEventListener('resize', onResize);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        onContextLost,
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onContextRestored,
      );
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();

      robotHead.dispose();
      thinkingBrain.dispose();
      universeField.dispose();
      envTarget.dispose();
      composer?.dispose();
      renderer.dispose();

      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable || contextLost) {
    const palette = COSMIC_PALETTES[settings.palette];
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#03050c] text-slate-200">
        <div
          className="w-20 h-20 rounded-full border border-white/15 flex items-center justify-center"
          style={{
            boxShadow: `0 0 36px ${palette.primary}45`,
            background: `radial-gradient(circle, ${palette.primary}30, transparent 70%)`,
          }}
        >
          <div
            className="w-7 h-7 rounded-full"
            style={{ backgroundColor: palette.primary }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="w-full h-full cursor-grab active:cursor-grabbing"
      aria-label="Projeção 3D interativa de rosto robótico holográfico no centro do universo"
    />
  );
}
