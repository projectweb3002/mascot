/**
 * MascotPhysics.js
 * Spring-based soft-body kinematics, anticipation impulses, volume-preserving
 * squash-and-stretch, and secondary follow-through motion for the 3D mascot.
 */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Exponential frame-rate independent smoothing helper.
 */
export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/**
 * Creates a scalar damped spring state.
 */
export function createSpring(initialValue = 0) {
  return {
    value: initialValue,
    velocity: 0,
  };
}

/**
 * Advances a scalar damped harmonic oscillator using semi-implicit Euler
 * with sub-stepping for stability across variable frame rates.
 */
export function stepSpring(spring, target, stiffness = 180, damping = 16, dt = 0.016) {
  const clampedDt = Math.min(dt, 0.05);
  const subSteps = clampedDt > 0.022 ? 2 : 1;
  const h = clampedDt / subSteps;

  for (let i = 0; i < subSteps; i++) {
    const force = (target - spring.value) * stiffness;
    const dampForce = -spring.velocity * damping;
    spring.velocity += (force + dampForce) * h;
    spring.value += spring.velocity * h;
  }

  return spring.value;
}

/**
 * Converts a vertical squash/stretch factor into volume-preserving 3D scale.
 * Compressing Y expands X and Z naturally like soft jelly.
 */
export function computeSquashScale(squashY, uniformScale = 1) {
  const safeY = clamp(squashY, 0.55, 1.48);
  const radial = 1 / Math.sqrt(safeY);
  return {
    x: radial * uniformScale,
    y: safeY * uniformScale,
    z: radial * uniformScale,
  };
}

/**
 * Creates the full runtime physics rig for the mascot.
 * Stored in a mutable ref so 60fps simulation causes zero React re-renders.
 */
export function createMascotPhysicsRig() {
  return {
    // Primary body position & rotation springs
    posX: createSpring(0),
    posY: createSpring(0),
    posZ: createSpring(0),
    rotX: createSpring(0),
    rotY: createSpring(0),
    rotZ: createSpring(0),

    // Soft-body squash & uniform scale
    squashY: createSpring(1),
    uniformScale: createSpring(1),

    // Secondary motion (upper crown / cheeks lag behind acceleration)
    bendX: createSpring(0),
    bendY: createSpring(0),
    bendZ: createSpring(0),

    // Velocity-based directional stretch
    moveStretchX: createSpring(0),
    moveStretchY: createSpring(0),

    // Anticipation impulse before larger cursor sweeps
    anticipationTimer: 0,
    anticipationDirX: 0,
    anticipationDirY: 0,
    lastTargetCursorX: 0,
    lastTargetCursorY: 0,

    // Eye tracking springs (left & right pupils independently for dizzy/cross-eye)
    pupilLX: createSpring(0),
    pupilLY: createSpring(0),
    pupilRX: createSpring(0),
    pupilRY: createSpring(0),
    pupilScale: createSpring(1),

    // Eyelid & expression springs
    eyeOpenL: createSpring(1),
    eyeOpenR: createSpring(1),
    eyeTiltL: createSpring(0),
    eyeTiltR: createSpring(0),
    eyeSmile: createSpring(0),
    blush: createSpring(0),

    // Breathing & float clock
    breathPhase: 0,
    floatPhase: 0,
    sleepBlend: 0,

    // Impulse tracking for secondary wobble
    prevVelX: 0,
    prevVelY: 0,
    prevVelZ: 0,
  };
}

/**
 * Steps the entire physics rig toward the evaluated animation pose and cursor target.
 */
export function stepMascotPhysics(rig, pose, cursor, dt, reducedMotion = false, speed = 1) {
  const effectiveDt = clamp(dt * speed, 0.0001, 0.05);

  // 1. Detect large cursor sweeps to inject subtle anticipation before moving
  const cursorDeltaX = cursor.targetX - rig.lastTargetCursorX;
  const cursorDeltaY = cursor.targetY - rig.lastTargetCursorY;
  const deltaMag = Math.hypot(cursorDeltaX, cursorDeltaY);

  if (!reducedMotion && deltaMag > 0.38 && rig.anticipationTimer <= 0 && cursor.weight > 0.4) {
    rig.anticipationTimer = 0.11;
    rig.anticipationDirX = clamp(cursorDeltaX, -1, 1);
    rig.anticipationDirY = clamp(cursorDeltaY, -1, 1);
    // Subtle preparatory squash impulse
    rig.squashY.velocity -= 0.85;
  }
  rig.lastTargetCursorX = damp(rig.lastTargetCursorX, cursor.targetX, 12, effectiveDt);
  rig.lastTargetCursorY = damp(rig.lastTargetCursorY, cursor.targetY, 12, effectiveDt);

  let antX = 0;
  let antY = 0;
  if (rig.anticipationTimer > 0) {
    rig.anticipationTimer = Math.max(0, rig.anticipationTimer - effectiveDt);
    const antFactor = Math.sin((rig.anticipationTimer / 0.11) * Math.PI);
    antX = -rig.anticipationDirX * 0.06 * antFactor;
    antY = -rig.anticipationDirY * 0.04 * antFactor;
  }

  // 2. Smoothly track cursor with motion-weighted spring
  const motionScale = reducedMotion ? 0.32 : 1.0;
  const trackWeight = cursor.weight;
  const lookX = cursor.smoothX * trackWeight;
  const lookY = cursor.smoothY * trackWeight;

  // Target body rotation toward cursor + pose rotation
  const targetRotY = (lookX * 0.34 + pose.rotOffset[1]) * motionScale + antX * 0.8;
  const targetRotX = (-lookY * 0.22 + pose.rotOffset[0]) * motionScale - antY * 0.6;
  const targetRotZ = (-lookX * 0.11 + pose.rotOffset[2]) * motionScale;

  // Target position (stays anchored in its designated spot, subtle lean/float/bounce)
  const targetPosX = (lookX * 0.09 + pose.posOffset[0]) * motionScale + antX;
  const targetPosY = (lookY * 0.05 + pose.posOffset[1]) * (reducedMotion ? 0.25 : 1.0) + antY;
  const targetPosZ = pose.posOffset[2] * motionScale;

  // Stiffness & damping from current state feel
  const bodyStiff = pose.bodyStiffness ?? 150;
  const bodyDamp = pose.bodyDamping ?? 15;

  stepSpring(rig.posX, targetPosX, bodyStiff, bodyDamp, effectiveDt);
  stepSpring(rig.posY, targetPosY, bodyStiff * 1.1, bodyDamp, effectiveDt);
  stepSpring(rig.posZ, targetPosZ, bodyStiff, bodyDamp, effectiveDt);

  stepSpring(rig.rotX, targetRotX, bodyStiff * 0.9, bodyDamp * 0.95, effectiveDt);
  stepSpring(rig.rotY, targetRotY, bodyStiff * 0.9, bodyDamp * 0.95, effectiveDt);
  stepSpring(rig.rotZ, targetRotZ, bodyStiff * 0.85, bodyDamp * 0.9, effectiveDt);

  // 3. Squash & stretch + subtle stretch in cursor movement direction
  const targetSquash = reducedMotion ? lerp(1, pose.squashY, 0.35) : pose.squashY;
  stepSpring(rig.squashY, targetSquash, pose.squashStiffness ?? 210, pose.squashDamping ?? 13.5, effectiveDt);
  stepSpring(rig.uniformScale, pose.scaleMul, 160, 15, effectiveDt);

  const velStretchX = reducedMotion ? 0 : clamp(rig.posX.velocity * 0.065 + lookX * 0.045, -0.14, 0.14);
  const velStretchY = reducedMotion ? 0 : clamp(rig.posY.velocity * 0.055 + lookY * 0.035, -0.14, 0.14);
  stepSpring(rig.moveStretchX, velStretchX, 170, 15, effectiveDt);
  stepSpring(rig.moveStretchY, velStretchY, 170, 15, effectiveDt);

  // 4. Secondary motion / gelatinous follow-through driven by acceleration
  const accelX = (rig.posX.velocity - rig.prevVelX) / effectiveDt;
  const accelY = (rig.posY.velocity - rig.prevVelY) / effectiveDt;
  const accelZ = (rig.posZ.velocity - rig.prevVelZ) / effectiveDt;
  rig.prevVelX = rig.posX.velocity;
  rig.prevVelY = rig.posY.velocity;
  rig.prevVelZ = rig.posZ.velocity;

  const bendScale = reducedMotion ? 0.15 : 1.0;
  const targetBendX = clamp(-accelX * 0.012 + (pose.bendOffset?.[0] ?? 0) + lookX * 0.085, -0.32, 0.32) * bendScale;
  const targetBendY = clamp(-accelY * 0.01 + (pose.bendOffset?.[1] ?? 0), -0.25, 0.25) * bendScale;
  const targetBendZ = clamp(-accelZ * 0.012 + (pose.bendOffset?.[2] ?? 0) + lookY * 0.04, -0.25, 0.25) * bendScale;

  stepSpring(rig.bendX, targetBendX, 125, 9.5, effectiveDt);
  stepSpring(rig.bendY, targetBendY, 140, 10.5, effectiveDt);
  stepSpring(rig.bendZ, targetBendZ, 125, 9.5, effectiveDt);

  // 5. Eye tracking & expression springs
  const targetPupilLX = pose.pupilOverride ? pose.pupilOverride.lx : lookX * 0.48;
  const targetPupilLY = pose.pupilOverride ? pose.pupilOverride.ly : lookY * 0.42;
  const targetPupilRX = pose.pupilOverride ? pose.pupilOverride.rx : lookX * 0.48;
  const targetPupilRY = pose.pupilOverride ? pose.pupilOverride.ry : lookY * 0.42;

  const eyeStiff = pose.eyeStiffness ?? 250;
  const eyeDamp = pose.eyeDamping ?? 21;

  stepSpring(rig.pupilLX, targetPupilLX, eyeStiff, eyeDamp, effectiveDt);
  stepSpring(rig.pupilLY, targetPupilLY, eyeStiff, eyeDamp, effectiveDt);
  stepSpring(rig.pupilRX, targetPupilRX, eyeStiff, eyeDamp, effectiveDt);
  stepSpring(rig.pupilRY, targetPupilRY, eyeStiff, eyeDamp, effectiveDt);
  stepSpring(rig.pupilScale, pose.pupilScale, 190, 16, effectiveDt);

  const lidStiff = pose.lidStiffness ?? 240;
  const lidDamp = pose.lidDamping ?? 20;
  stepSpring(rig.eyeOpenL, pose.eyeOpenL, lidStiff, lidDamp, effectiveDt);
  stepSpring(rig.eyeOpenR, pose.eyeOpenR, lidStiff, lidDamp, effectiveDt);
  stepSpring(rig.eyeTiltL, pose.eyeTiltL, 180, 17, effectiveDt);
  stepSpring(rig.eyeTiltR, pose.eyeTiltR, 180, 17, effectiveDt);
  stepSpring(rig.eyeSmile, pose.eyeSmile, 170, 16, effectiveDt);
  stepSpring(rig.blush, pose.blush, 110, 14, effectiveDt);

  // 6. Breathing & float phases
  rig.breathPhase += effectiveDt * pose.breathRate;
  rig.floatPhase += effectiveDt * pose.floatRate;
  rig.sleepBlend = damp(rig.sleepBlend, pose.isSleeping ? 1 : 0, 3.2, effectiveDt);

  return rig;
}
