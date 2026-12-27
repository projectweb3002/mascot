import { useCallback, useEffect, useRef, useState } from 'react';
import { MASCOT_STATES, canTransitionState } from './MascotAnimations';
import { clamp } from './MascotPhysics';

/**
 * Lightweight procedural Web Audio synthesizer for soft, tactile mascot sounds.
 * Never loads external audio assets and only initializes on user gesture.
 */
function createSoundEngine() {
  let ctx = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.06, delay = 0) {
    const audio = ensureContext();
    if (!audio) return;

    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audio.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    play(effect) {
      try {
        switch (effect) {
          case 'tap':
            playTone(390, 620, 0.14, 'sine', 0.065);
            break;
          case 'excited':
            playTone(460, 740, 0.12, 'sine', 0.06, 0);
            playTone(580, 920, 0.16, 'sine', 0.065, 0.11);
            break;
          case 'shy':
            playTone(420, 310, 0.22, 'triangle', 0.04);
            break;
          case 'shyRelease':
            playTone(360, 580, 0.16, 'sine', 0.055);
            break;
          case 'dizzy':
            playTone(520, 320, 0.16, 'sine', 0.05, 0);
            playTone(340, 480, 0.16, 'sine', 0.045, 0.14);
            playTone(480, 290, 0.22, 'sine', 0.04, 0.28);
            break;
          case 'wake':
            playTone(330, 520, 0.2, 'sine', 0.045);
            break;
          default:
            break;
        }
      } catch {
        // Ignore audio blocked errors safely
      }
    },
    dispose() {
      if (ctx && typeof ctx.close === 'function') {
        ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}

/**
 * Custom hook / controller managing mascot state machine, cursor tracking,
 * touch/click gestures, idle sleep detection, visibility throttling, and reduced motion.
 */
export function useMascotController({
  containerRef,
  idleTimeout = 22000,
  animationSpeed = 1,
  enableCursorTracking = true,
  enableSound = true,
  enableInteractions = true,
  onStateChange,
}) {
  const [currentState, setCurrentState] = useState(MASCOT_STATES.IDLE);
  const [isRenderActive, setIsRenderActive] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const soundRef = useRef(null);
  const tapTimestampsRef = useRef([]);
  const longPressTimerRef = useRef(null);
  const longPressActiveRef = useRef(false);
  const pointerDownPosRef = useRef(null);
  const wakingFromTouchRef = useRef(false);
  const lastActivityRef = useRef(Date.now());
  const isHoveredRef = useRef(false);
  const isVisibleRef = useRef(true);
  const isDocVisibleRef = useRef(true);

  const runtimeRef = useRef({
    state: MASCOT_STATES.IDLE,
    stateTime: 0,
    animationSpeed,
    enableCursorTracking,
    reducedMotion: false,
    hasPointerActivity: false,
    playfulCooldown: 10,
    playfulLook: { x: 0.35, y: 0.15 },
    cursor: {
      targetX: 0,
      targetY: 0,
      smoothX: 0,
      smoothY: 0,
      weight: enableCursorTracking ? 0.45 : 0,
    },
  });

  // Sync reactive props into mutable 60fps runtime ref without re-creating listeners
  useEffect(() => {
    runtimeRef.current.animationSpeed = animationSpeed;
  }, [animationSpeed]);

  useEffect(() => {
    runtimeRef.current.enableCursorTracking = enableCursorTracking;
    if (!enableCursorTracking) {
      runtimeRef.current.cursor.targetX = 0;
      runtimeRef.current.cursor.targetY = 0;
    }
  }, [enableCursorTracking]);

  const notifyState = useCallback(
    (nextState) => {
      setCurrentState(nextState);
      onStateChange?.(nextState);
    },
    [onStateChange]
  );

  const transitionTo = useCallback(
    (nextState, { force = false } = {}) => {
      const rt = runtimeRef.current;
      if (rt.state === nextState && !force) return false;
      if (!canTransitionState(rt.state, rt.stateTime, nextState, force)) {
        return false;
      }
      rt.state = nextState;
      rt.stateTime = 0;
      notifyState(nextState);
      return true;
    },
    [notifyState]
  );

  // Sound engine lifecycle
  useEffect(() => {
    if (!soundRef.current) {
      soundRef.current = createSoundEngine();
    }
    return () => {
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, []);

  const playSound = useCallback(
    (effect) => {
      if (!enableSound) return;
      soundRef.current?.play(effect);
    },
    [enableSound]
  );

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReducedMotion(mq.matches);
      runtimeRef.current.reducedMotion = mq.matches;
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Pause or reduce rendering when offscreen or browser tab is hidden
  useEffect(() => {
    const syncActive = () => {
      setIsRenderActive(isVisibleRef.current && isDocVisibleRef.current);
    };

    const handleVisibility = () => {
      isDocVisibleRef.current = document.visibilityState !== 'hidden';
      syncActive();
    };

    document.addEventListener('visibilitychange', handleVisibility);

    let observer = null;
    if (typeof IntersectionObserver !== 'undefined' && containerRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isVisibleRef.current = entry ? entry.isIntersecting : true;
          syncActive();
        },
        { threshold: 0.02 }
      );
      observer.observe(containerRef.current);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      observer?.disconnect();
    };
  }, [containerRef]);

  // Global cursor tracking & activity wake-up + idle sleep timer
  useEffect(() => {
    const markActivity = (wakeSound = false) => {
      lastActivityRef.current = Date.now();
      const rt = runtimeRef.current;
      rt.hasPointerActivity = true;

      if (rt.state === MASCOT_STATES.SLEEPING) {
        if (transitionTo(MASCOT_STATES.WAKING, { force: true })) {
          if (wakeSound) playSound('wake');
        }
      } else if (rt.state === MASCOT_STATES.IDLE && enableCursorTracking) {
        transitionTo(MASCOT_STATES.WATCHING);
      }
    };

    const updateCursorTarget = (clientX, clientY) => {
      const rt = runtimeRef.current;
      if (!enableCursorTracking) return;
      const el = containerRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.45;

      // Normalize distance relative to viewport dimensions so tracking feels natural anywhere
      const normScaleX = Math.max(260, window.innerWidth * 0.45);
      const normScaleY = Math.max(220, window.innerHeight * 0.45);

      const nx = clamp((clientX - cx) / normScaleX, -1, 1);
      const ny = clamp(-(clientY - cy) / normScaleY, -1, 1);

      rt.cursor.targetX = nx;
      rt.cursor.targetY = ny;
    };

    const handlePointerMove = (e) => {
      updateCursorTarget(e.clientX, e.clientY);
      markActivity(false);
    };

    const handleGlobalActivity = (e) => {
      if (e.type === 'pointerdown' && typeof e.clientX === 'number') {
        updateCursorTarget(e.clientX, e.clientY);
      }
      markActivity(false);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handleGlobalActivity, { passive: true });
    window.addEventListener('keydown', handleGlobalActivity, { passive: true });
    window.addEventListener('wheel', handleGlobalActivity, { passive: true });

    // Check idle sleep timeout cleanly at 1Hz (minimal CPU overhead)
    const sleepChecker = window.setInterval(() => {
      const rt = runtimeRef.current;
      if (rt.state === MASCOT_STATES.SLEEPING || rt.state === MASCOT_STATES.WAKING) return;
      if (longPressActiveRef.current) return;

      const elapsedIdle = Date.now() - lastActivityRef.current;
      if (elapsedIdle >= idleTimeout) {
        rt.cursor.targetX = 0;
        rt.cursor.targetY = 0;
        transitionTo(MASCOT_STATES.SLEEPING, { force: true });
      }
    }, 500);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handleGlobalActivity);
      window.removeEventListener('keydown', handleGlobalActivity);
      window.removeEventListener('wheel', handleGlobalActivity);
      window.clearInterval(sleepChecker);
    };
  }, [containerRef, enableCursorTracking, idleTimeout, playSound, transitionTo]);

  // Mascot-specific hover, tap, double-tap, long-press, and dizzy rapid-tap handlers
  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => clearLongPressTimer, []);

  const handlePointerEnter = useCallback(
    (e) => {
      if (!enableInteractions || e.pointerType === 'touch') return;
      isHoveredRef.current = true;
      lastActivityRef.current = Date.now();
      const rt = runtimeRef.current;
      if (rt.state === MASCOT_STATES.SLEEPING) {
        transitionTo(MASCOT_STATES.WAKING, { force: true });
        return;
      }
      transitionTo(MASCOT_STATES.CURIOUS);
    },
    [enableInteractions, transitionTo]
  );

  const handlePointerLeave = useCallback(() => {
    isHoveredRef.current = false;
    clearLongPressTimer();

    if (longPressActiveRef.current) {
      longPressActiveRef.current = false;
      transitionTo(MASCOT_STATES.HAPPY, { force: true });
      return;
    }

    const rt = runtimeRef.current;
    if (rt.state === MASCOT_STATES.CURIOUS) {
      transitionTo(enableCursorTracking ? MASCOT_STATES.WATCHING : MASCOT_STATES.IDLE);
    }
  }, [enableCursorTracking, transitionTo]);

  const triggerTapReaction = useCallback(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    const rt = runtimeRef.current;

    if (rt.state === MASCOT_STATES.SLEEPING) {
      transitionTo(MASCOT_STATES.WAKING, { force: true });
      playSound('wake');
      return;
    }

    // Track taps in a 1.85s rolling window for double-tap & dizzy detection
    const recent = tapTimestampsRef.current.filter((ts) => now - ts < 1850);
    recent.push(now);
    tapTimestampsRef.current = recent;

    if (recent.length >= 4) {
      tapTimestampsRef.current = [];
      transitionTo(MASCOT_STATES.DIZZY, { force: true });
      playSound('dizzy');
      return;
    }

    const prevTap = recent.length >= 2 ? recent[recent.length - 2] : 0;
    if (prevTap && now - prevTap <= 360) {
      transitionTo(MASCOT_STATES.EXCITED, { force: true });
      playSound('excited');
      return;
    }

    transitionTo(MASCOT_STATES.HAPPY, { force: true });
    playSound('tap');
  }, [playSound, transitionTo]);

  const handlePointerDown = useCallback(
    (e) => {
      if (!enableInteractions) return;
      e.stopPropagation();

      lastActivityRef.current = Date.now();
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      longPressActiveRef.current = false;
      clearLongPressTimer();

      // Wake up gently if asleep on initial touch
      if (runtimeRef.current.state === MASCOT_STATES.SLEEPING) {
        wakingFromTouchRef.current = true;
        transitionTo(MASCOT_STATES.WAKING, { force: true });
        playSound('wake');
        return;
      }

      wakingFromTouchRef.current = false;
      longPressTimerRef.current = window.setTimeout(() => {
        longPressActiveRef.current = true;
        transitionTo(MASCOT_STATES.SHY, { force: true });
        playSound('shy');
      }, 420);
    },
    [enableInteractions, playSound, transitionTo]
  );

  const handlePointerUp = useCallback(
    (e) => {
      if (!enableInteractions) return;
      e.stopPropagation();
      clearLongPressTimer();

      if (wakingFromTouchRef.current) {
        wakingFromTouchRef.current = false;
        pointerDownPosRef.current = null;
        return;
      }

      if (longPressActiveRef.current) {
        longPressActiveRef.current = false;
        transitionTo(MASCOT_STATES.HAPPY, { force: true });
        playSound('shyRelease');
        return;
      }

      if (pointerDownPosRef.current) {
        const dist = Math.hypot(
          e.clientX - pointerDownPosRef.current.x,
          e.clientY - pointerDownPosRef.current.y
        );
        pointerDownPosRef.current = null;
        if (dist > 26) return;
      }

      triggerTapReaction();
    },
    [enableInteractions, playSound, transitionTo, triggerTapReaction]
  );

  const handlePointerCancel = useCallback(() => {
    clearLongPressTimer();
    longPressActiveRef.current = false;
    pointerDownPosRef.current = null;
  }, []);

  const handleKeyDown = useCallback(
    (e) => {
      if (!enableInteractions) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerTapReaction();
      } else if (e.key === ' ') {
        e.preventDefault();
      }
    },
    [enableInteractions, triggerTapReaction]
  );

  const handleKeyUp = useCallback(
    (e) => {
      if (!enableInteractions) return;
      if (e.key === ' ') {
        e.preventDefault();
        triggerTapReaction();
      }
    },
    [enableInteractions, triggerTapReaction]
  );

  /**
   * Public imperative helper (used by demo controls or host website integrations).
   */
  const forceState = useCallback(
    (targetState) => {
      lastActivityRef.current = Date.now();
      if (targetState === MASCOT_STATES.SLEEPING) {
        lastActivityRef.current = Date.now() - idleTimeout - 100;
        runtimeRef.current.cursor.targetX = 0;
        runtimeRef.current.cursor.targetY = 0;
      }
      transitionTo(targetState, { force: true });
    },
    [idleTimeout, transitionTo]
  );

  return {
    runtimeRef,
    currentState,
    isRenderActive,
    reducedMotion,
    notifyState,
    forceState,
    handlers: {
      onPointerEnter: handlePointerEnter,
      onPointerLeave: handlePointerLeave,
      onPointerDown: handlePointerDown,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onKeyDown: handleKeyDown,
      onKeyUp: handleKeyUp,
    },
  };
}
