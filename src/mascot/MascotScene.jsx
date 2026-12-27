import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  MASCOT_STATES,
  STATE_CONFIG,
  createBlinkState,
  evaluateStatePose,
  stepBlinkState,
} from './MascotAnimations';
import {
  clamp,
  computeSquashScale,
  createMascotPhysicsRig,
  damp,
  stepMascotPhysics,
} from './MascotPhysics';

/**
 * Evaluates the organic, slightly asymmetrical puffy blob displacement along a unit direction.
 * Uses smooth 3D Cartesian harmonics so there are zero polar pinches or UV seams.
 */
function deformBlobPoint(nx, ny, nz) {
  // Chubby, plush collectible proportions
  let x = nx * 1.14;
  let y = ny * 0.96;
  let z = nz * 0.92;

  // Soft rounded crown slightly shifted left-up for organic asymmetry
  const crownMask = Math.max(0, ny);
  y += Math.pow(crownMask, 1.7) * 0.14 * (1 - 0.16 * nx);
  x -= crownMask * 0.04;

  // Puffy side cheeks (left slightly fuller & lower, right slightly perkier)
  const leftPuff = Math.max(0, -nx) * Math.exp(-Math.pow(ny + 0.06, 2) * 3.0);
  const rightPuff = Math.max(0, nx) * Math.exp(-Math.pow(ny - 0.06, 2) * 3.3);
  x -= leftPuff * 0.2;
  x += rightPuff * 0.17;
  y -= leftPuff * 0.04;
  y += rightPuff * 0.035;

  // Twin soft rounded lower lobes with a gentle central tuck (like reference #3)
  const bottomMask = Math.pow(Math.max(0, -ny), 1.4);
  const twinLobes = Math.exp(-Math.pow(Math.abs(nx) - 0.48, 2) * 5.0);
  const centerTuck = Math.exp(-(nx * nx) * 8.5);
  y -= bottomMask * twinLobes * 0.145;
  y += bottomMask * centerTuck * 0.085;
  // Subtle organic left/right bottom lobe asymmetry
  y -= bottomMask * Math.max(0, nx) * 0.03;

  // Softly cushion the front face area so the two large eyes sit snugly
  const frontMask = Math.max(0, nz);
  const eyeZone = Math.exp(-((nx * nx) * 2.1 + (ny - 0.08) * (ny - 0.08) * 4.2));
  z -= frontMask * eyeZone * 0.045;

  // Subtle plump lower cheeks beneath the eyes
  const cheekZone =
    Math.exp(-((Math.abs(nx) - 0.46) * (Math.abs(nx) - 0.46) * 5.5 + (ny + 0.22) * (ny + 0.22) * 6.0)) *
    Math.max(0, nz);
  z += cheekZone * 0.085;

  return [x, y, z];
}

function createOrganicBlobGeometry() {
  const geometry = new THREE.SphereGeometry(1, 96, 72);
  const pos = geometry.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const len = Math.hypot(vx, vy, vz) || 1;
    const [dx, dy, dz] = deformBlobPoint(vx / len, vy / len, vz / len);
    pos.setXYZ(i, dx, dy, dz);
  }

  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Generates an in-memory studio reflection environment map (no network requests).
 */
function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#7ca3f0');

    // Overhead studio softbox
    const topLight = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshBasicMaterial({ color: '#eef7ff', side: THREE.DoubleSide })
    );
    topLight.position.set(0, 8, 2);
    topLight.rotation.x = Math.PI / 2;
    envScene.add(topLight);

    // Cool sky-cyan left bounce panel
    const leftPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 10),
      new THREE.MeshBasicMaterial({ color: '#5ed9ff', side: THREE.DoubleSide })
    );
    leftPanel.position.set(-8, 1.5, 3);
    leftPanel.rotation.y = Math.PI / 2;
    envScene.add(leftPanel);

    // Warm lavender-pink right/bottom bounce panel
    const rightPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 10),
      new THREE.MeshBasicMaterial({ color: '#f59ed8', side: THREE.DoubleSide })
    );
    rightPanel.position.set(8, -1, 2);
    rightPanel.rotation.y = -Math.PI / 2;
    envScene.add(rightPanel);

    // Crisp front catchlight strip
    const frontStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 3.2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })
    );
    frontStrip.position.set(-2.2, 4.5, 9);
    frontStrip.lookAt(0, 0, 0);
    envScene.add(frontStrip);

    const renderTarget = pmrem.fromScene(envScene, 0.04);
    scene.environment = renderTarget.texture;

    return () => {
      scene.environment = null;
      renderTarget.dispose();
      pmrem.dispose();
      envScene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      });
    };
  }, [gl, scene]);

  return null;
}

/**
 * Creates a crisp, soft-glowing 'Z' canvas texture for sleep particles.
 */
function createSleepZTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 128, 128);
  ctx.shadowColor = 'rgba(72, 105, 225, 0.45)';
  ctx.shadowBlur = 14;

  const grad = ctx.createLinearGradient(24, 24, 104, 104);
  grad.addColorStop(0, '#389cff');
  grad.addColorStop(0.55, '#6b68f5');
  grad.addColorStop(1, '#d866b8');

  ctx.fillStyle = grad;
  ctx.font = '800 88px "Plus Jakarta Sans", "Instrument Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Z', 64, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft dynamic ground shadow directly beneath the floating mascot.
 * StrictMode-safe resource creation inside useEffect.
 */
function GroundShadow({ shadowRef }) {
  const [material, setMaterial] = useState(null);

  useEffect(() => {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uOpacity: { value: 0.32 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uOpacity;
        void main() {
          vec2 centered = (vUv - 0.5) * 2.0;
          centered.y *= 1.22;
          float dist = length(centered);
          float alpha = smoothstep(1.0, 0.0, dist);
          alpha = pow(alpha, 2.2) * uOpacity;
          vec3 shadowTint = mix(vec3(0.36, 0.44, 0.72), vec3(0.58, 0.38, 0.65), vUv.x);
          gl_FragColor = vec4(shadowTint, alpha);
        }
      `,
    });
    setMaterial(mat);
    return () => mat.dispose();
  }, []);

  if (!material) return null;

  return (
    <mesh
      ref={shadowRef}
      position={[0, -1.24, -0.05]}
      rotation={[-Math.PI / 2, 0, 0]}
      material={material}
    >
      <planeGeometry args={[2.55, 2.1]} />
    </mesh>
  );
}

/**
 * Single expressive 3D eye with sclera, ellipsoid-tracked pupil, dual catchlights,
 * ambient contact ring, and StrictMode-safe animated upper/lower eyelids + smile/sleep curve.
 */
function MascotEye({ side, eyeRefs }) {
  const isLeft = side === 'left';
  const xPos = isLeft ? -0.325 : 0.325;
  const yPos = 0.08;
  const zPos = 0.805;
  const baseRotY = isLeft ? -0.15 : 0.15;

  const [materials, setMaterials] = useState(null);

  useEffect(() => {
    const mats = {
      sclera: new THREE.MeshPhysicalMaterial({
        color: '#fcfdff',
        roughness: 0.14,
        metalness: 0.0,
        clearcoat: 0.85,
        clearcoatRoughness: 0.08,
        ior: 1.4,
      }),
      pupil: new THREE.MeshPhysicalMaterial({
        color: '#0b0f21',
        roughness: 0.05,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        ior: 1.5,
      }),
      catchlight: new THREE.MeshBasicMaterial({
        color: '#ffffff',
        toneMapped: false,
      }),
      eyelid: new THREE.MeshPhysicalMaterial({
        color: isLeft ? '#5bb6ff' : '#739bff',
        roughness: 0.25,
        clearcoat: 0.55,
        clearcoatRoughness: 0.18,
      }),
      crease: new THREE.MeshBasicMaterial({
        color: '#25356e',
        transparent: true,
        opacity: 0.0,
      }),
      socket: new THREE.MeshBasicMaterial({
        color: '#3c55a3',
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
      }),
    };
    setMaterials(mats);

    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [isLeft]);

  if (!materials) return null;

  return (
    <group
      ref={(el) => {
        eyeRefs.root = el;
      }}
      position={[xPos, yPos, zPos]}
      rotation={[0, baseRotY, 0]}
    >
      {/* Soft ambient socket ring behind sclera */}
      <mesh position={[0, 0, -0.02]} scale={[0.24, 0.3, 0.06]} material={materials.socket}>
        <sphereGeometry args={[1, 24, 18]} />
      </mesh>

      {/* Main sclera */}
      <mesh
        ref={(el) => {
          eyeRefs.sclera = el;
        }}
        scale={[0.215, 0.275, 0.135]}
        material={materials.sclera}
      >
        <sphereGeometry args={[1, 36, 28]} />
      </mesh>

      {/* Pupil group positioned smoothly along the sclera ellipsoid surface */}
      <group
        ref={(el) => {
          eyeRefs.pupilPivot = el;
        }}
      >
        <group
          ref={(el) => {
            eyeRefs.pupil = el;
          }}
          position={[0, 0, 0.13]}
        >
          <mesh scale={[0.106, 0.142, 0.022]} material={materials.pupil}>
            <sphereGeometry args={[1, 28, 22]} />
          </mesh>
          {/* Primary studio softbox catchlight */}
          <mesh
            position={[-0.034, 0.05, 0.02]}
            rotation={[0, 0, 0.28]}
            scale={[0.032, 0.042, 0.009]}
            material={materials.catchlight}
          >
            <sphereGeometry args={[1, 14, 12]} />
          </mesh>
          {/* Secondary micro sparkle */}
          <mesh position={[0.034, -0.04, 0.019]} scale={[0.014, 0.016, 0.007]} material={materials.catchlight}>
            <sphereGeometry args={[1, 10, 10]} />
          </mesh>
        </group>
      </group>

      {/* Upper eyelid shell (north pole +Y hemisphere: positive rotX tilts forward over +Z) */}
      <group
        ref={(el) => {
          eyeRefs.upperLid = el;
        }}
      >
        <mesh scale={[0.232, 0.292, 0.17]} material={materials.eyelid}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
        </mesh>
      </group>

      {/* Lower eyelid shell (south pole -Y hemisphere: negative rotX tilts forward over +Z) */}
      <group
        ref={(el) => {
          eyeRefs.lowerLid = el;
        }}
      >
        <mesh scale={[0.23, 0.29, 0.168]} material={materials.eyelid}>
          <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, Math.PI * 0.44, Math.PI * 0.56]} />
        </mesh>
      </group>

      {/* Expressive curved crease visible when sleeping (U) or squinting happily (^) */}
      <mesh
        ref={(el) => {
          eyeRefs.crease = el;
        }}
        position={[0, -0.01, 0.176]}
        rotation={[0, 0, Math.PI * 0.14]}
        material={materials.crease}
      >
        <torusGeometry args={[0.142, 0.013, 10, 28, Math.PI * 0.72]} />
      </mesh>
    </group>
  );
}

/**
 * Core 3D Mascot Character running the physics & shader animation loop at 60fps.
 */
function MascotCharacter({ runtimeRef, onStateNotify }) {
  const rootGroupRef = useRef(null);
  const bodyMeshRef = useRef(null);
  const shadowRef = useRef(null);
  const sleepParticlesRef = useRef([]);

  const leftEyeRefs = useRef({});
  const rightEyeRefs = useRef({});
  const rigRef = useRef(createMascotPhysicsRig());
  const blinkRef = useRef(createBlinkState());

  const [blobGeometry, setBlobGeometry] = useState(null);
  const [bodyMaterial, setBodyMaterial] = useState(null);
  const [sleepTexture, setSleepTexture] = useState(null);

  // Shader uniforms stored in a stable ref for zero-allocation updates inside useFrame
  const shaderUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uSquash: { value: new THREE.Vector3(1, 1, 1) },
      uBend: { value: new THREE.Vector3(0, 0, 0) },
      uBlush: { value: 0.08 },
      uSleep: { value: 0 },
      uDizzy: { value: 0 },
    }),
    []
  );

  // StrictMode-safe resource creation & disposal inside useEffect
  useEffect(() => {
    const geom = createOrganicBlobGeometry();
    const zTex = createSleepZTexture();

    const mat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.24,
      metalness: 0.0,
      clearcoat: 0.68,
      clearcoatRoughness: 0.16,
      ior: 1.42,
      sheen: 0.35,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#ffbbe5'),
      envMapIntensity: 0.72,
    });

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shaderUniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform vec3 uSquash;
          uniform vec3 uBend;
          uniform float uDizzy;
          varying vec3 vLocalPos;
          varying vec3 vLocalNormal;
        `
        )
        .replace(
          '#include <beginnormal_vertex>',
          /* glsl */ `
          #include <beginnormal_vertex>
          objectNormal = normalize(objectNormal / max(uSquash, vec3(0.35)));
          vLocalNormal = objectNormal;
        `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vLocalPos = position;
          float hFactor = smoothstep(-0.85, 1.05, position.y);
          float hCurve = hFactor * hFactor;

          // Volume-preserving squash & stretch
          transformed *= uSquash;

          // Secondary gelatinous bend / follow-through
          transformed.x += uBend.x * hCurve;
          transformed.z += uBend.z * hCurve;
          transformed.y += uBend.y * (position.y * 0.16);

          // Subtle organic dizzy wobble wave
          if (uDizzy > 0.01) {
            transformed.x += sin(position.y * 3.8 + uTime * 11.0) * 0.045 * uDizzy;
            transformed.z += cos(position.y * 3.4 + uTime * 9.5) * 0.035 * uDizzy;
          }
        `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform float uTime;
          uniform float uBlush;
          uniform float uSleep;
          varying vec3 vLocalPos;
          varying vec3 vLocalNormal;
        `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          // Rich 4-stop organic collectible gradient inspired by references #3 & #4:
          // Sky cyan (top-left) -> Cerulean blue -> Soft lavender/purple -> Pastel rose pink (bottom-right)
          float gTopLeft = clamp(0.5 + (-vLocalPos.x * 0.48 + vLocalPos.y * 0.56), 0.0, 1.0);
          float gRight   = clamp(0.5 + (vLocalPos.x * 0.52 - vLocalPos.y * 0.16), 0.0, 1.0);
          float gBottom  = clamp(0.5 + (-vLocalPos.y * 0.68 + vLocalPos.x * 0.30), 0.0, 1.0);

          vec3 colCyan   = vec3(0.24, 0.80, 1.00);
          vec3 colBlue   = vec3(0.28, 0.51, 0.98);
          vec3 colPurple = vec3(0.60, 0.45, 0.98);
          vec3 colPink   = vec3(1.00, 0.56, 0.82);

          vec3 grad = mix(colBlue, colCyan, smoothstep(0.28, 0.92, gTopLeft));
          grad = mix(grad, colPurple, smoothstep(0.32, 0.88, gRight) * 0.78);
          grad = mix(grad, colPink, smoothstep(0.36, 0.92, gBottom) * 0.86);

          // Soft pink cheek blush spots below the eyes
          float cheekL = exp(-dot(vLocalPos - vec3(-0.46, -0.20, 0.74), vLocalPos - vec3(-0.46, -0.20, 0.74)) * 11.0);
          float cheekR = exp(-dot(vLocalPos - vec3( 0.46, -0.20, 0.74), vLocalPos - vec3( 0.46, -0.20, 0.74)) * 11.0);
          float cheekMask = clamp(cheekL + cheekR, 0.0, 1.0);
          grad = mix(grad, vec3(1.0, 0.44, 0.68), cheekMask * uBlush * 0.72);

          // Subtle cozy dusk tint when sleeping
          grad = mix(grad, grad * vec3(0.90, 0.91, 1.0), uSleep * 0.35);

          diffuseColor.rgb *= grad;
        `
        )
        .replace(
          '#include <lights_fragment_end>',
          /* glsl */ `
          #include <lights_fragment_end>
          // Subsurface-scattering-inspired translucent wrap glow + pearlescent Fresnel rim
          vec3 sssTint = mix(vec3(0.35, 0.82, 1.0), vec3(1.0, 0.58, 0.86), smoothstep(-0.6, 0.7, vLocalPos.x - vLocalPos.y * 0.7));
          float fresnel = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.6);
          float wrapScatter = pow(saturate(dot(geometryNormal, vec3(0.0, 0.3, -0.85)) * 0.5 + 0.5), 2.0);

          reflectedLight.indirectDiffuse += sssTint * (0.06 + wrapScatter * 0.09);
          reflectedLight.directSpecular += sssTint * fresnel * 0.18;
        `
        );
    };

    mat.customProgramCacheKey = () => 'luma-jelly-sss-v2';

    setBlobGeometry(geom);
    setBodyMaterial(mat);
    setSleepTexture(zTex);

    return () => {
      geom.dispose();
      mat.dispose();
      if (zTex) zTex.dispose();
    };
  }, [shaderUniforms]);

  useFrame((stateObj, rawDelta) => {
    const rt = runtimeRef.current;
    if (!rt) return;

    const dt = Math.min(rawDelta, 0.05);
    const rig = rigRef.current;
    const speed = rt.animationSpeed ?? 1;
    const reducedMotion = Boolean(rt.reducedMotion);

    // Advance state timer & handle timed transitions cleanly
    rt.stateTime += dt * speed;
    const cfg = STATE_CONFIG[rt.state];
    if (cfg && cfg.duration !== null && rt.stateTime >= cfg.duration) {
      const next =
        cfg.nextState ||
        (rt.enableCursorTracking && rt.hasPointerActivity ? MASCOT_STATES.WATCHING : MASCOT_STATES.IDLE);
      rt.state = next;
      rt.stateTime = 0;
      onStateNotify?.(next);
    }

    // Autonomous playful micro-behaviors when awake & idle
    if (rt.state === MASCOT_STATES.IDLE) {
      rt.playfulCooldown -= dt * speed;
      if (rt.playfulCooldown <= 0 && !reducedMotion) {
        rt.playfulCooldown = 9 + Math.random() * 7;
        rt.playfulLook = {
          x: (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.4),
          y: (Math.random() - 0.35) * 0.45,
        };
        rt.state = MASCOT_STATES.PLAYFUL;
        rt.stateTime = 0;
        onStateNotify?.(MASCOT_STATES.PLAYFUL);
      }
    }

    // Smooth cursor coordinates inside frame loop (zero React re-renders!)
    const targetWeight = rt.enableCursorTracking ? (STATE_CONFIG[rt.state]?.cursorWeight ?? 0.5) : 0;
    rt.cursor.weight = damp(rt.cursor.weight, targetWeight, 6.5, dt);
    rt.cursor.smoothX = damp(rt.cursor.smoothX, rt.cursor.targetX, 11, dt);
    rt.cursor.smoothY = damp(rt.cursor.smoothY, rt.cursor.targetY, 11, dt);

    // Step blink scheduler
    const blinkFactor = stepBlinkState(
      blinkRef.current,
      dt * speed,
      !reducedMotion && rt.state !== MASCOT_STATES.SLEEPING
    );

    // Evaluate target pose & step physics rig
    const pose = evaluateStatePose(rt.state, rt.stateTime, rig, {
      reducedMotion,
      blinkFactor,
      playfulLook: rt.playfulLook,
      enableCursorTracking: rt.enableCursorTracking,
    });

    stepMascotPhysics(rig, pose, rt.cursor, dt, reducedMotion, speed);

    // Apply transform to root mascot group
    const root = rootGroupRef.current;
    if (root) {
      root.position.set(rig.posX.value, rig.posY.value, rig.posZ.value);
      root.rotation.set(rig.rotX.value, rig.rotY.value, rig.rotZ.value);
    }

    // Apply squash-and-stretch + directional stretch to body & uniforms
    const squash = computeSquashScale(rig.squashY.value, rig.uniformScale.value);
    const stretchX = squash.x + Math.abs(rig.moveStretchX.value) * 0.45;
    const stretchY = squash.y + Math.abs(rig.moveStretchY.value) * 0.4;
    const stretchZ = squash.z;

    shaderUniforms.uTime.value = stateObj.clock.elapsedTime;
    shaderUniforms.uSquash.value.set(stretchX, stretchY, stretchZ);
    shaderUniforms.uBend.value.set(rig.bendX.value, rig.bendY.value, rig.bendZ.value);
    shaderUniforms.uBlush.value = clamp(rig.blush.value, 0, 1);
    shaderUniforms.uSleep.value = rig.sleepBlend;
    shaderUniforms.uDizzy.value = rt.state === MASCOT_STATES.DIZZY ? Math.max(0, 1 - rt.stateTime / 2.35) : 0;

    // Synchronize eye positions with body squash & secondary bend so eyes stay embedded cleanly!
    const updateEye = (refs, openVal, tiltVal, pupilX, pupilY, sideSign) => {
      if (!refs.root) return;
      const baseX = sideSign * 0.325;
      const baseY = 0.085;
      const baseZ = 0.805;

      // Subtle follow-through offset matching upper face deformation
      refs.root.position.set(
        baseX * stretchX + rig.bendX.value * 0.28,
        baseY * stretchY + rig.bendY.value * 0.08,
        baseZ * stretchZ + rig.bendZ.value * 0.25
      );

      // Gentle sclera widening/narrowing on expression
      if (refs.sclera) {
        const wide = clamp(0.95 + (openVal - 1.0) * 0.22, 0.88, 1.12);
        refs.sclera.scale.set(0.215 * wide, 0.275 * wide, 0.135);
      }

      // Ellipsoid surface pupil tracking across the oval eyeball
      if (refs.pupilPivot && refs.pupil) {
        const px = clamp(pupilX, -0.62, 0.62);
        const py = clamp(pupilY, -0.56, 0.56);
        const ox = px * 0.125;
        const oy = py * 0.16;
        const normSq = clamp((ox / 0.215) ** 2 + (oy / 0.275) ** 2, 0, 0.78);
        const oz = 0.135 * Math.sqrt(1 - normSq);

        refs.pupilPivot.rotation.set(0, 0, 0);
        refs.pupil.position.set(ox, oy, oz - 0.004);
        refs.pupil.rotation.set(-py * 0.36, px * 0.44, 0);
        const pScale = clamp(rig.pupilScale.value, 0.65, 1.35);
        refs.pupil.scale.set(pScale, pScale, 1);
      }

      // Upper & lower eyelid closure + joyful smile arch
      const openClamped = clamp(openVal, 0.02, 1.28);
      const smile = clamp(rig.eyeSmile.value, 0, 1);

      if (refs.upperLid) {
        // -0.62*PI tilts north pole backward behind eye (open); +0.38 tilts forward past equator (closed)
        const openRatio = clamp(openClamped, 0, 1);
        const upperAngle = THREE.MathUtils.lerp(0.38, -Math.PI * 0.62, openRatio);
        refs.upperLid.rotation.set(upperAngle, 0, tiltVal);
      }

      if (refs.lowerLid) {
        // +0.62*PI tilts south pole backward behind eye (open); -0.36 tilts forward over bottom (smile/sleep)
        const lowerLift = Math.max(smile * 0.82, (1 - clamp(openClamped, 0, 1)) * 0.88);
        const lowerAngle = THREE.MathUtils.lerp(Math.PI * 0.62, -0.36, lowerLift);
        refs.lowerLid.rotation.set(lowerAngle, 0, -tiltVal * 0.5);
      }

      if (refs.crease) {
        const showSleepCrease = clamp((0.36 - openClamped) / 0.3, 0, 1);
        const showSmileCrease = clamp((smile - 0.22) / 0.55, 0, 1);
        const creaseOpacity = Math.max(showSleepCrease * 0.9, showSmileCrease * 0.85);
        refs.crease.material.opacity = creaseOpacity;

        if (showSmileCrease >= showSleepCrease) {
          // Happy upward arch ^
          refs.crease.position.y = 0.015;
          refs.crease.rotation.set(0, 0, Math.PI * 0.14);
        } else {
          // Peaceful downward sleep curve U sitting cleanly on the closed lid seam
          refs.crease.position.y = -0.025;
          refs.crease.rotation.set(0, 0, Math.PI * 1.14);
        }
      }
    };

    updateEye(leftEyeRefs.current, rig.eyeOpenL.value, rig.eyeTiltL.value, rig.pupilLX.value, rig.pupilLY.value, -1);
    updateEye(rightEyeRefs.current, rig.eyeOpenR.value, rig.eyeTiltR.value, rig.pupilRX.value, rig.pupilRY.value, 1);

    // Dynamic ground shadow scales inversely with float/jump height
    if (shadowRef.current) {
      const heightFactor = clamp(1 - rig.posY.value * 0.65, 0.62, 1.18);
      shadowRef.current.scale.set(heightFactor * stretchX, heightFactor * stretchZ, 1);
      shadowRef.current.material.uniforms.uOpacity.value = clamp(0.32 * heightFactor, 0.14, 0.4);
    }

    // Floating Z particles cleanly inside the upper-right camera frustum when sleeping
    const elapsed = stateObj.clock.elapsedTime;
    sleepParticlesRef.current.forEach((sprite, idx) => {
      if (!sprite) return;
      if (rig.sleepBlend < 0.08 || reducedMotion) {
        sprite.visible = false;
        return;
      }
      sprite.visible = true;
      const cycle = (elapsed * 0.42 + idx * 0.33) % 1;
      const fade = Math.sin(cycle * Math.PI) * rig.sleepBlend;
      const x = 0.46 + Math.sin(cycle * Math.PI * 2 + idx) * 0.12 + cycle * 0.36;
      const y = 0.48 + cycle * 0.56;
      const z = 0.45 + Math.cos(cycle * 3.0 + idx) * 0.08;
      const s = (0.22 + idx * 0.03) * (0.72 + cycle * 0.48);

      sprite.position.set(x, y, z);
      sprite.scale.set(s, s, 1);
      sprite.material.opacity = fade * 0.92;
    });
  });

  if (!blobGeometry || !bodyMaterial) return null;

  return (
    <>
      <StudioEnvironment />
      <ambientLight intensity={0.38} color="#eef3ff" />
      <directionalLight position={[3.0, 5.0, 4.5]} intensity={0.98} color="#ffffff" />
      <directionalLight position={[-4.0, 2.5, 2.5]} intensity={0.48} color="#58daff" />
      <directionalLight position={[3.5, -2.5, 1.8]} intensity={0.42} color="#ff8fd2" />

      <group ref={rootGroupRef}>
        <mesh ref={bodyMeshRef} geometry={blobGeometry} material={bodyMaterial} />
        <MascotEye side="left" eyeRefs={leftEyeRefs.current} />
        <MascotEye side="right" eyeRefs={rightEyeRefs.current} />
      </group>

      {/* Tiny floating Z sleep particles */}
      {sleepTexture &&
        [0, 1, 2].map((idx) => (
          <sprite
            key={idx}
            ref={(el) => {
              sleepParticlesRef.current[idx] = el;
            }}
            visible={false}
          >
            <spriteMaterial map={sleepTexture} transparent opacity={0} depthWrite={false} />
          </sprite>
        ))}

      <GroundShadow shadowRef={shadowRef} />
    </>
  );
}

/**
 * R3F Canvas wrapper that pauses rendering when offscreen/tab-hidden and handles WebGL context cleanly.
 */
export default function MascotScene({ runtimeRef, active, onStateNotify, onWebGLFailure }) {
  return (
    <Canvas
      className="luma-mascot-canvas"
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'demand'}
      camera={{ position: [0, 0.08, 4.15], fov: 35, near: 0.1, far: 30 }}
      gl={{
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.96,
      }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x000000, 0);
        const canvas = gl.domElement;
        const handleLost = (e) => {
          e.preventDefault();
          onWebGLFailure?.();
        };
        canvas.addEventListener('webglcontextlost', handleLost, { once: true });
      }}
    >
      <MascotCharacter runtimeRef={runtimeRef} onStateNotify={onStateNotify} />
    </Canvas>
  );
}
