/**
 * MascotAnimations.js
 * 11-state expressive animation state machine with smooth transitions,
 * interrupt protection, natural blinking, and autonomous playful behaviors.
 */

import { lerp } from './MascotPhysics';

export const MASCOT_STATES = {
  IDLE: 'idle',
  WATCHING: 'watching',
  CURIOUS: 'curious',
  HAPPY: 'happy',
  EXCITED: 'excited',
  SURPRISED: 'surprised',
  SHY: 'shy',
  DIZZY: 'dizzy',
  SLEEPING: 'sleeping',
  WAKING: 'waking',
  PLAYFUL: 'playful',
};

/**
 * State metadata defining duration, priority, cursor tracking weight, and transition targets.
 * Higher priority states resist accidental interruption by ambient or idle transitions.
 */
export const STATE_CONFIG = {
  [MASCOT_STATES.IDLE]: {
    duration: null,
    priority: 1,
    cursorWeight: 0.45,
    nextState: null,
  },
  [MASCOT_STATES.WATCHING]: {
    duration: null,
    priority: 2,
    cursorWeight: 1.0,
    nextState: null,
  },
  [MASCOT_STATES.PLAYFUL]: {
    duration: 1.75,
    priority: 2,
    cursorWeight: 0.2,
    nextState: MASCOT_STATES.IDLE,
  },
  [MASCOT_STATES.CURIOUS]: {
    duration: null,
    priority: 3,
    cursorWeight: 1.05,
    nextState: null,
  },
  [MASCOT_STATES.SHY]: {
    duration: null, // Held while long-pressing; release triggers happy pop
    priority: 5,
    cursorWeight: 0.15,
    nextState: null,
  },
  [MASCOT_STATES.HAPPY]: {
    duration: 1.05,
    priority: 5,
    cursorWeight: 0.55,
    nextState: MASCOT_STATES.WATCHING,
  },
  [MASCOT_STATES.EXCITED]: {
    duration: 1.48,
    priority: 6,
    cursorWeight: 0.5,
    nextState: MASCOT_STATES.WATCHING,
  },
  [MASCOT_STATES.SURPRISED]: {
    duration: 0.78,
    priority: 6,
    cursorWeight: 0.7,
    nextState: MASCOT_STATES.WATCHING,
  },
  [MASCOT_STATES.DIZZY]: {
    duration: 2.35,
    priority: 7,
    cursorWeight: 0.0,
    nextState: MASCOT_STATES.WATCHING,
  },
  [MASCOT_STATES.SLEEPING]: {
    duration: null,
    priority: 4,
    cursorWeight: 0.0,
    nextState: null,
  },
  [MASCOT_STATES.WAKING]: {
    duration: 0.92,
    priority: 7,
    cursorWeight: 0.3,
    nextState: MASCOT_STATES.SURPRISED,
  },
};

/**
 * Checks whether a transition from `currentState` to `targetState` is permitted.
 */
export function canTransitionState(currentState, stateTime, targetState, force = false) {
  if (force || currentState === targetState) return true;

  const currentCfg = STATE_CONFIG[currentState] ?? STATE_CONFIG[MASCOT_STATES.IDLE];
  const targetCfg = STATE_CONFIG[targetState] ?? STATE_CONFIG[MASCOT_STATES.IDLE];

  // Sleeping can only transition via waking (unless forced)
  if (currentState === MASCOT_STATES.SLEEPING && targetState !== MASCOT_STATES.WAKING) {
    return false;
  }

  // Waking must finish its wake beat (or be escalated by a tap)
  if (currentState === MASCOT_STATES.WAKING && targetCfg.priority < 6 && stateTime < 0.72) {
    return false;
  }

  // Protect high-priority interaction animations during their core impact window
  if (currentCfg.duration !== null) {
    const progress = stateTime / currentCfg.duration;
    if (progress < 0.72 && targetCfg.priority < currentCfg.priority) {
      return false;
    }
  }

  // Shy state stays active until pointer release or higher priority override
  if (currentState === MASCOT_STATES.SHY && targetCfg.priority < currentCfg.priority) {
    return false;
  }

  return true;
}

/**
 * Manages natural involuntary blinking (with occasional cute double-blinks).
 */
export function createBlinkState() {
  return {
    timer: 2.2,
    active: false,
    progress: 0,
    duration: 0.16,
    doublePending: false,
  };
}

export function stepBlinkState(blink, dt, allowBlink = true) {
  if (!allowBlink) {
    blink.active = false;
    blink.progress = 0;
    return 1.0;
  }

  if (blink.active) {
    blink.progress += dt / blink.duration;
    if (blink.progress >= 1) {
      blink.active = false;
      blink.progress = 0;
      if (blink.doublePending) {
        blink.doublePending = false;
        blink.timer = 0.09;
      } else {
        blink.timer = 2.4 + Math.random() * 3.4;
      }
      return 1.0;
    }
    // Smooth asymmetric blink curve (fast close, gentle open)
    const p = blink.progress;
    const closed = p < 0.42 ? Math.sin((p / 0.42) * (Math.PI / 2)) : Math.cos(((p - 0.42) / 0.58) * (Math.PI / 2));
    return Math.max(0.04, 1 - closed * 0.96);
  }

  blink.timer -= dt;
  if (blink.timer <= 0) {
    blink.active = true;
    blink.progress = 0;
    blink.duration = 0.15 + Math.random() * 0.04;
    if (!blink.doublePending && Math.random() < 0.22) {
      blink.doublePending = true;
    }
  }
  return 1.0;
}

/**
 * Evaluates all target animation channels for the given state at `stateTime`.
 */
export function evaluateStatePose(state, stateTime, rig, context) {
  const {
    reducedMotion = false,
    blinkFactor = 1,
    playfulLook = { x: 0, y: 0, variant: 0 },
    enableCursorTracking = true,
  } = context;

  const t = stateTime;
  const breath = Math.sin(rig.breathPhase);
  const floatWave = Math.sin(rig.floatPhase);
  const floatDriftX = Math.cos(rig.floatPhase * 0.65);

  // Baseline pose
  const pose = {
    eyeOpenL: 1.0,
    eyeOpenR: 1.0,
    eyeTiltL: 0.0,
    eyeTiltR: 0.0,
    eyeSmile: 0.0,
    pupilScale: 1.0,
    pupilOverride: null,
    squashY: 1.0 + breath * 0.024,
    scaleMul: 1.0,
    posOffset: [floatDriftX * 0.015, floatWave * 0.055, 0],
    rotOffset: [breath * 0.02, 0, floatDriftX * 0.022],
    bendOffset: [0, 0, 0],
    blush: 0.08,
    breathRate: 2.1,
    floatRate: 1.65,
    bodyStiffness: 155,
    bodyDamping: 15,
    squashStiffness: 210,
    squashDamping: 13.5,
    eyeStiffness: 260,
    eyeDamping: 21,
    lidStiffness: 260,
    lidDamping: 20,
    cursorWeight: enableCursorTracking ? (STATE_CONFIG[state]?.cursorWeight ?? 0.5) : 0,
    isSleeping: false,
  };

  switch (state) {
    case MASCOT_STATES.IDLE: {
      pose.posOffset = [floatDriftX * 0.022, floatWave * 0.062, 0];
      pose.rotOffset = [breath * 0.025, Math.sin(rig.floatPhase * 0.45) * 0.06, floatDriftX * 0.028];
      pose.pupilOverride = enableCursorTracking
        ? null
        : {
            lx: Math.sin(rig.floatPhase * 0.5) * 0.16,
            ly: Math.cos(rig.floatPhase * 0.4) * 0.08,
            rx: Math.sin(rig.floatPhase * 0.5) * 0.16,
            ry: Math.cos(rig.floatPhase * 0.4) * 0.08,
          };
      break;
    }

    case MASCOT_STATES.WATCHING: {
      pose.posOffset = [floatDriftX * 0.012, floatWave * 0.048, 0.03];
      pose.squashY = 1.0 + breath * 0.018;
      pose.pupilScale = 1.04;
      pose.eyeStiffness = 300;
      pose.eyeDamping = 22;
      break;
    }

    case MASCOT_STATES.CURIOUS: {
      // Leans gently toward cursor with an inquisitive head tilt & asymmetrical wide eyes
      pose.posOffset = [0, 0.04 + floatWave * 0.035, 0.12];
      pose.rotOffset = [-0.06, 0, 0.16];
      pose.bendOffset = [0.06, 0, 0.05];
      pose.eyeOpenL = 1.12;
      pose.eyeOpenR = 1.02;
      pose.eyeTiltL = -0.14;
      pose.eyeTiltR = 0.08;
      pose.pupilScale = 1.12;
      pose.blush = 0.2;
      pose.bodyStiffness = 190;
      pose.bodyDamping = 16;
      break;
    }

    case MASCOT_STATES.PLAYFUL: {
      // Cute spontaneous look-around + tiny joyful wiggle/hop
      const p = Math.min(1, t / 1.75);
      const hop = Math.sin(p * Math.PI * 2) * (1 - p) * 0.14;
      const peek = Math.sin(p * Math.PI * 2);
      pose.posOffset = [peek * 0.06, Math.max(0, hop) + floatWave * 0.03, 0.04];
      pose.rotOffset = [-0.05 * Math.abs(peek), playfulLook.x * 0.24, peek * 0.14];
      pose.squashY = 1.0 + (hop > 0 ? hop * 0.55 : -0.06 * Math.sin(p * Math.PI));
      pose.pupilOverride = {
        lx: playfulLook.x * 0.42 + peek * 0.12,
        ly: playfulLook.y * 0.25 + 0.08,
        rx: playfulLook.x * 0.42 + peek * 0.12,
        ry: playfulLook.y * 0.25 + 0.08,
      };
      pose.eyeOpenL = 1.08;
      pose.eyeOpenR = 1.08;
      pose.eyeSmile = p > 0.35 && p < 0.8 ? 0.55 : 0.0;
      pose.blush = 0.24;
      break;
    }

    case MASCOT_STATES.HAPPY: {
      // Normal tap: initial squish down -> elastic upward bounce -> joyful eye squint & smile
      const p = Math.min(1, t / 1.05);
      if (p < 0.18) {
        // Compress on tap impact
        const imp = Math.sin((p / 0.18) * (Math.PI / 2));
        pose.squashY = 1.0 - 0.24 * imp;
        pose.posOffset = [0, -0.1 * imp, 0.02];
        pose.eyeOpenL = 1.15;
        pose.eyeOpenR = 1.15;
      } else {
        // Rebound hop + happy settle
        const r = (p - 0.18) / 0.82;
        const bounce = Math.sin(r * Math.PI) * Math.exp(-r * 2.2);
        pose.squashY = 1.0 + bounce * 0.22;
        pose.posOffset = [0, bounce * 0.32 + floatWave * 0.03, 0.06];
        pose.rotOffset = [-0.08 * bounce, 0, Math.sin(r * Math.PI * 2) * 0.09 * (1 - r)];
        pose.eyeOpenL = 1.0 + bounce * 0.18;
        pose.eyeOpenR = 1.0 + bounce * 0.18;
        pose.eyeSmile = Math.sin(Math.min(1, r * 1.35) * Math.PI) * 0.92;
      }
      pose.pupilScale = 1.14;
      pose.blush = 0.45 * (1 - p * 0.5);
      pose.squashStiffness = 280;
      pose.squashDamping = 11.5;
      pose.bodyStiffness = 230;
      pose.bodyDamping = 13;
      break;
    }

    case MASCOT_STATES.EXCITED: {
      // Double tap: two snappy energetic bounces, huge sparkling eyes, rapid joyful wiggle
      const p = Math.min(1, t / 1.48);
      const decay = 1 - p * 0.65;
      const twoBounces = Math.abs(Math.sin(p * Math.PI * 2.35)) * decay;
      const impactSquash = Math.cos(p * Math.PI * 4.7) * 0.16 * decay;

      pose.posOffset = [Math.sin(p * Math.PI * 4) * 0.05 * decay, twoBounces * 0.38 - 0.03, 0.1];
      pose.squashY = 1.0 + impactSquash;
      pose.rotOffset = [-0.09 * twoBounces, Math.sin(p * Math.PI * 3) * 0.14 * decay, Math.sin(p * Math.PI * 5) * 0.14 * decay];
      pose.bendOffset = [Math.sin(p * Math.PI * 6) * 0.12 * decay, 0.06 * twoBounces, 0];
      pose.eyeOpenL = 1.24;
      pose.eyeOpenR = 1.24;
      pose.pupilScale = 1.24;
      pose.eyeSmile = p > 0.45 ? Math.sin(((p - 0.45) / 0.55) * Math.PI) * 0.75 : 0;
      pose.blush = 0.55;
      pose.bodyStiffness = 280;
      pose.bodyDamping = 12;
      pose.squashStiffness = 320;
      pose.squashDamping = 11;
      break;
    }

    case MASCOT_STATES.SURPRISED: {
      // Quick vertical stretch, wide eyes, slightly tighter pupils, springy settle
      const p = Math.min(1, t / 0.78);
      const pop = Math.sin(Math.min(1, p * 1.4) * Math.PI) * Math.exp(-p * 2.5);
      pose.posOffset = [0, pop * 0.24, -0.04 * pop];
      pose.squashY = 1.0 + pop * 0.26;
      pose.rotOffset = [-0.14 * pop, 0, Math.sin(p * Math.PI * 3) * 0.05 * (1 - p)];
      pose.eyeOpenL = 1.28;
      pose.eyeOpenR = 1.28;
      pose.pupilScale = 0.76 + p * 0.24;
      pose.blush = 0.15;
      pose.bodyStiffness = 310;
      pose.bodyDamping = 14;
      pose.squashStiffness = 340;
      pose.squashDamping = 12;
      break;
    }

    case MASCOT_STATES.SHY: {
      // Long press: shrinks gently, tucks down, turns slightly aside, half-closed eyes, rosy blush
      const settle = Math.min(1, t / 0.35);
      const shiver = Math.sin(t * 7.5) * 0.015;
      pose.scaleMul = lerp(1.0, 0.87, settle);
      pose.squashY = lerp(1.0, 0.86, settle) + shiver;
      pose.posOffset = [0, lerp(0, -0.13, settle), -0.08 * settle];
      pose.rotOffset = [0.16 * settle, -0.22 * settle, 0.09 * settle];
      pose.eyeOpenL = lerp(1.0, 0.42, settle);
      pose.eyeOpenR = lerp(1.0, 0.38, settle);
      pose.eyeTiltL = 0.22 * settle;
      pose.eyeTiltR = -0.22 * settle;
      pose.pupilOverride = {
        lx: -0.26,
        ly: -0.24,
        rx: -0.26,
        ry: -0.24,
      };
      pose.pupilScale = 1.08;
      pose.blush = lerp(0.1, 0.88, settle);
      pose.bodyStiffness = 120;
      pose.bodyDamping = 16;
      pose.lidStiffness = 150;
      pose.lidDamping = 18;
      break;
    }

    case MASCOT_STATES.DIZZY: {
      // Repeated rapid taps: wobbly figure-8 sway, crossed/rotating pupils, uneven squint
      const p = Math.min(1, t / 2.35);
      const env = Math.sin(Math.min(1, p * 4) * (Math.PI / 2)) * (1 - Math.pow(p, 1.8));
      const spin = t * 11.5;

      pose.posOffset = [Math.sin(spin * 0.5) * 0.14 * env, Math.cos(spin) * 0.06 * env, 0];
      pose.rotOffset = [Math.sin(spin * 0.7) * 0.16 * env, Math.cos(spin * 0.5) * 0.24 * env, Math.sin(spin * 0.6) * 0.26 * env];
      pose.bendOffset = [Math.cos(spin * 0.8) * 0.2 * env, 0, Math.sin(spin * 0.8) * 0.14 * env];
      pose.squashY = 1.0 + Math.sin(spin * 1.4) * 0.11 * env;
      pose.eyeOpenL = 0.76 + Math.sin(spin) * 0.16 * env;
      pose.eyeOpenR = 0.76 - Math.sin(spin) * 0.16 * env;
      pose.eyeTiltL = -0.26 * env;
      pose.eyeTiltR = -0.22 * env;
      pose.pupilScale = 0.82;
      pose.pupilOverride = {
        lx: 0.24 + Math.cos(spin * 1.35) * 0.22 * env,
        ly: Math.sin(spin * 1.35) * 0.22 * env,
        rx: -0.24 + Math.cos(-spin * 1.35 + 1.2) * 0.22 * env,
        ry: Math.sin(-spin * 1.35 + 1.2) * 0.22 * env,
      };
      pose.blush = 0.35 * env;
      pose.bodyStiffness = 140;
      pose.bodyDamping = 9;
      break;
    }

    case MASCOT_STATES.SLEEPING: {
      // Gradual cozy settle: closes eyes smoothly, rests lower, slow gentle breathing & floating
      const settle = Math.min(1, t / 0.95);
      const slowBreath = Math.sin(rig.breathPhase);
      const slowFloat = Math.sin(rig.floatPhase);

      pose.isSleeping = true;
      pose.breathRate = 1.05;
      pose.floatRate = 0.75;
      pose.scaleMul = lerp(1.0, 0.96, settle);
      pose.squashY = lerp(1.0, 0.92, settle) + slowBreath * 0.038;
      pose.posOffset = [0, lerp(0, -0.15, settle) + slowFloat * 0.04, 0];
      pose.rotOffset = [lerp(0, 0.14, settle) + slowBreath * 0.025, 0, lerp(0, -0.08, settle)];
      pose.eyeOpenL = lerp(0.45, 0.02, settle);
      pose.eyeOpenR = lerp(0.45, 0.02, settle);
      pose.eyeTiltL = 0.06;
      pose.eyeTiltR = -0.06;
      pose.pupilOverride = { lx: 0, ly: -0.24, rx: 0, ry: -0.24 };
      pose.blush = 0.34;
      pose.bodyStiffness = 75;
      pose.bodyDamping = 14;
      pose.lidStiffness = 85;
      pose.lidDamping = 14;
      pose.cursorWeight = 0;
      break;
    }

    case MASCOT_STATES.WAKING: {
      // Gradual flutter open + stretch yawn before brief surprise
      const p = Math.min(1, t / 0.92);
      const stretch = Math.sin(p * Math.PI);
      const flutter = p < 0.45 ? 0.22 + Math.sin(p * 18) * 0.1 : lerp(0.3, 1.08, (p - 0.45) / 0.55);

      pose.squashY = 1.0 + stretch * 0.15;
      pose.posOffset = [0, lerp(-0.14, 0.05, p), 0.03 * p];
      pose.rotOffset = [lerp(0.14, -0.08, p), 0, Math.sin(p * Math.PI * 2) * 0.08];
      pose.eyeOpenL = Math.max(0.05, flutter);
      pose.eyeOpenR = Math.max(0.05, flutter);
      pose.pupilScale = lerp(0.9, 1.08, p);
      pose.blush = 0.18;
      pose.bodyStiffness = 120;
      pose.bodyDamping = 13;
      pose.lidStiffness = 130;
      pose.lidDamping = 14;
      break;
    }

    default:
      break;
  }

  // Apply natural involuntary blink (never override sleeping/waking/happy-squint)
  const allowBlink =
    state !== MASCOT_STATES.SLEEPING &&
    state !== MASCOT_STATES.WAKING &&
    state !== MASCOT_STATES.DIZZY &&
    pose.eyeSmile < 0.3;

  if (allowBlink && blinkFactor < 0.999) {
    pose.eyeOpenL *= blinkFactor;
    pose.eyeOpenR *= blinkFactor;
  }

  if (reducedMotion) {
    // Dampen amplitudes while keeping full expressive state clarity
    pose.posOffset = [pose.posOffset[0] * 0.25, pose.posOffset[1] * 0.25, pose.posOffset[2] * 0.35];
    pose.rotOffset = [pose.rotOffset[0] * 0.35, pose.rotOffset[1] * 0.35, pose.rotOffset[2] * 0.25];
    pose.bendOffset = [0, 0, 0];
    pose.squashY = lerp(1, pose.squashY, 0.35);
  }

  return pose;
}
