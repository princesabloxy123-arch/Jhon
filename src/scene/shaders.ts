import * as THREE from 'three';

export function createHologramShellMaterial(
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPrimaryColor: { value: primaryColor.clone() },
      uSecondaryColor: { value: secondaryColor.clone() },
      uDensity: { value: 1.0 },
      uPulse: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vLocalPos = position;

        // Subtle holographic scan-wave micro-displacement
        float wave = sin(position.y * 18.0 - uTime * 2.8) * 0.004;
        float burst = sin(position.y * 9.0 - uTime * 5.5) * 0.008 * uPulse;
        vec3 displaced = position + normal * (wave + burst);

        vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormalView = normalize(normalMatrix * normal);

        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform float uDensity;
      uniform float uPulse;

      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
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
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 viewDir = normalize(vViewPos);
        vec3 normal = normalize(vNormalView);

        // Crisp Fresnel holographic rim
        float ndotv = abs(dot(viewDir, normal));
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.15);

        // Fine holographic scanlines
        float scanFine = 0.5 + 0.5 * sin(vLocalPos.y * 95.0 - uTime * 3.4);
        scanFine = smoothstep(0.25, 0.95, scanFine);

        // Sweeping scanner band
        float sweepPos = mod(uTime * 0.55, 3.2) - 1.6;
        float sweepBand = exp(-pow((vLocalPos.y - sweepPos) * 5.2, 2.0));

        // Cosmic interference flow across the robotic shell
        float cosmicFlow = noise3(vLocalPos * 3.4 + vec3(0.0, -uTime * 0.45, uTime * 0.25));
        float cosmicDetail = noise3(vLocalPos * 7.8 - vec3(uTime * 0.3, uTime * 0.5, 0.0));
        float cosmicVeins = smoothstep(0.54, 0.88, cosmicFlow * 0.65 + cosmicDetail * 0.35);

        // Hex-like grid shimmer
        float gridX = abs(sin(vLocalPos.x * 36.0));
        float gridY = abs(sin(vLocalPos.y * 36.0));
        float circuitGrid = smoothstep(0.94, 0.99, max(gridX, gridY)) * 0.45;

        float colorMix = clamp(0.5 + 0.5 * sin(vLocalPos.y * 2.2 + cosmicFlow * 3.0 - uTime * 0.4), 0.0, 1.0);
        vec3 holoColor = mix(uPrimaryColor, uSecondaryColor, colorMix);
        holoColor += vec3(0.65, 0.85, 1.0) * sweepBand * 0.55;

        float intensity = (fresnel * 0.85 + cosmicVeins * 0.42 + circuitGrid + sweepBand * 0.55 + uPulse * 0.25)
          * (0.68 + 0.32 * scanFine)
          * uDensity;

        float alpha = clamp(intensity * 0.78, 0.04, 0.92);
        gl_FragColor = vec4(holoColor * (0.9 + fresnel * 0.9), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });
}

export function createNebulaDomeMaterial(
  nebulaDeep: THREE.Color,
  nebulaHighlight: THREE.Color,
  primaryColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNebulaDeep: { value: nebulaDeep.clone() },
      uNebulaHighlight: { value: nebulaHighlight.clone() },
      uPrimaryColor: { value: primaryColor.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uNebulaDeep;
      uniform vec3 uNebulaHighlight;
      uniform vec3 uPrimaryColor;
      varying vec3 vWorldDir;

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
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm(vec3 p) {
        float val = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = p * 2.03 + vec3(1.7, 9.2, 4.3);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);

        // Rotate cosmic sky slowly
        float rot = uTime * 0.015;
        float c = cos(rot);
        float s = sin(rot);
        vec3 p = vec3(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c);

        // Galactic plane tilt
        float galacticBand = exp(-pow((p.y * 0.85 + p.x * 0.35) * 3.1, 2.0));

        float n1 = fbm(p * 2.4 + vec3(uTime * 0.012, 0.0, -uTime * 0.008));
        float n2 = fbm(p * 4.8 - vec3(0.0, uTime * 0.018, uTime * 0.01));

        float cloud = smoothstep(0.32, 0.84, n1 * 0.65 + n2 * 0.35);
        float coreGlow = smoothstep(0.45, 0.92, n2) * galacticBand;

        vec3 baseSpace = vec3(0.010, 0.016, 0.038);
        vec3 col = mix(baseSpace, uNebulaDeep, cloud * 0.9);
        col = mix(col, uNebulaHighlight, coreGlow * 0.72);
        col += uPrimaryColor * pow(coreGlow, 2.4) * 0.22;

        // Faint distant micro-stars baked into dome
        float starCell = hash(floor(p * 220.0));
        float microStar = smoothstep(0.9965, 1.0, starCell) * (0.4 + 0.6 * sin(uTime * 1.5 + starCell * 90.0));
        col += vec3(0.75, 0.85, 1.0) * microStar * 0.45;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

export function createCosmicParticlesMaterial(
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOrbitTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uPrimaryColor: { value: primaryColor.clone() },
      uSecondaryColor: { value: secondaryColor.clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uOrbitTime;
      uniform float uPixelRatio;

      attribute float aScale;
      attribute float aOrbitSpeed;
      attribute float aPhase;
      attribute float aColorMix;
      attribute float aSpiralLift;

      varying float vAlpha;
      varying float vColorMix;

      void main() {
        vColorMix = aColorMix;

        // Differential galactic orbital rotation around Y axis
        float angle = uOrbitTime * aOrbitSpeed;
        float c = cos(angle);
        float s = sin(angle);

        vec3 pos = position;
        pos.x = position.x * c - position.z * s;
        pos.z = position.x * s + position.z * c;

        // Gentle cosmic wave oscillation
        pos.y += sin(uTime * 0.6 + aPhase) * aSpiralLift;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(-mvPosition.z, 0.5);

        float twinkle = 0.65 + 0.35 * sin(uTime * 1.8 + aPhase * 6.2831);
        vAlpha = twinkle * clamp(28.0 / dist, 0.15, 1.0);

        gl_PointSize = clamp(aScale * uPixelRatio * (52.0 / dist), 1.2, 18.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;

      varying float vAlpha;
      varying float vColorMix;

      void main() {
        vec2 centered = gl_PointCoord - 0.5;
        float d = length(centered);
        if (d > 0.5) discard;

        float core = exp(-d * d * 24.0);
        float halo = smoothstep(0.5, 0.0, d) * 0.45;
        float glow = core + halo;

        vec3 starWhite = vec3(0.95, 0.98, 1.0);
        vec3 tint = mix(uPrimaryColor, uSecondaryColor, vColorMix);
        vec3 finalColor = mix(tint, starWhite, core * 0.72);

        gl_FragColor = vec4(finalColor, glow * vAlpha * 0.85);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createFaceAuraParticlesMaterial(
  primaryColor: THREE.Color,
  secondaryColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uDensity: { value: 1.0 },
      uPulse: { value: 0.0 },
      uPrimaryColor: { value: primaryColor.clone() },
      uSecondaryColor: { value: secondaryColor.clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uPulse;

      attribute vec3 aNormalDir;
      attribute float aSeed;
      attribute float aSize;

      varying float vAlpha;
      varying float vMix;

      void main() {
        vMix = fract(aSeed * 3.17);

        // Cosmic breathing & holographic shimmer along facial surface normals
        float breath = sin(uTime * 1.4 + position.y * 2.5 + aSeed * 6.28) * 0.025;
        float ripple = sin(position.y * 8.0 - uTime * 3.8) * (0.014 + uPulse * 0.035);
        vec3 pos = position + aNormalDir * (breath + ripple);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(-mvPosition.z, 0.5);

        float flicker = 0.55 + 0.45 * sin(uTime * 3.2 + aSeed * 19.0);
        vAlpha = flicker;

        gl_PointSize = clamp(aSize * uPixelRatio * (26.0 / dist), 1.5, 11.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;
      uniform float uDensity;

      varying float vAlpha;
      varying float vMix;

      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;

        float strength = exp(-d * d * 18.0);
        vec3 col = mix(uPrimaryColor, uSecondaryColor, vMix);
        gl_FragColor = vec4(col * 1.3, strength * vAlpha * 0.72 * uDensity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createEmitterBeamMaterial(
  primaryColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPrimaryColor: { value: primaryColor.clone() },
      uDensity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimaryColor;
      uniform float uDensity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float edge = abs(dot(viewDir, normalize(vNormalView)));
        float rays = 0.65 + 0.35 * sin(vUv.x * 48.0 + uTime * 1.6);
        float vertFade = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float alpha = vertFade * pow(edge, 0.85) * rays * 0.16 * uDensity;
        gl_FragColor = vec4(uPrimaryColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}
