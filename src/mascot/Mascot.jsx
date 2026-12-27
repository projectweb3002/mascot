import React, { Component, forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import MascotScene from './MascotScene';
import { useMascotController } from './MascotController';
import { MASCOT_STATES } from './MascotAnimations';
import './MascotStyles.css';

function checkWebGLSupport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { alpha: true }) ||
      canvas.getContext('webgl', { alpha: true }) ||
      canvas.getContext('experimental-webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    return true;
  } catch {
    return false;
  }
}

class MascotErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * Graceful interactive fallback when WebGL is unavailable or disabled.
 * Uses Framer Motion + SVG radial gradients to preserve character personality.
 */
function MascotWebGLFallback({ currentState, runtimeRef, reducedMotion }) {
  const [pupilOffset, setPupilOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (reducedMotion) return undefined;
    let rafId = 0;
    const tick = () => {
      const c = runtimeRef.current?.cursor;
      if (c) {
        setPupilOffset({
          x: Math.max(-7, Math.min(7, c.smoothX * 7 * c.weight)),
          y: Math.max(-6, Math.min(6, -c.smoothY * 6 * c.weight)),
        });
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [reducedMotion, runtimeRef]);

  const variants = {
    idle: { y: [0, -5, 0], scaleX: 1, scaleY: 1, rotate: 0 },
    watching: { y: [0, -3, 0], scaleX: 1, scaleY: 1, rotate: 0 },
    curious: { y: -4, scale: 1.04, rotate: 5 },
    happy: { y: [0, -14, 0], scaleX: [1.14, 0.94, 1], scaleY: [0.84, 1.08, 1], rotate: [0, -3, 0] },
    excited: { y: [0, -18, 0, -14, 0], scaleY: [0.85, 1.12, 0.9, 1.08, 1], rotate: [0, -6, 6, 0] },
    surprised: { y: -10, scaleX: 0.92, scaleY: 1.12, rotate: 0 },
    shy: { y: 7, scale: 0.88, rotate: -7 },
    dizzy: { y: [0, -4, 0], rotate: [-8, 8, -6, 4, 0] },
    sleeping: { y: [8, 11, 8], scaleX: [1.04, 1.06, 1.04], scaleY: [0.92, 0.9, 0.92], rotate: -4 },
    waking: { y: [8, -4, 0], scaleY: [0.92, 1.08, 1], rotate: 0 },
    playful: { y: [0, -8, 0], rotate: [-5, 5, 0] },
  };

  const isClosed = currentState === MASCOT_STATES.SLEEPING;
  const isSquint = currentState === MASCOT_STATES.SHY || currentState === MASCOT_STATES.HAPPY;

  return (
    <div className="luma-mascot-fallback" aria-hidden="true">
      {isClosed && !reducedMotion && (
        <span className="luma-fallback-zzz" aria-hidden="true">
          Z
        </span>
      )}
      <motion.svg
        viewBox="0 0 200 200"
        className="luma-fallback-svg"
        animate={reducedMotion ? { y: 0, scale: 1, rotate: 0 } : variants[currentState] || variants.idle}
        transition={
          currentState === MASCOT_STATES.IDLE || currentState === MASCOT_STATES.SLEEPING
            ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
            : { type: 'spring', stiffness: 260, damping: 16 }
        }
      >
        <defs>
          <radialGradient id="lumaFallbackBody" cx="32%" cy="28%" r="75%">
            <stop offset="0%" stopColor="#72e8ff" />
            <stop offset="42%" stopColor="#5c8dff" />
            <stop offset="72%" stopColor="#a888ff" />
            <stop offset="100%" stopColor="#ffadd9" />
          </radialGradient>
          <radialGradient id="lumaFallbackShadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(95, 110, 165, 0.34)" />
            <stop offset="100%" stopColor="rgba(95, 110, 165, 0)" />
          </radialGradient>
        </defs>
        <ellipse cx="100" cy="176" rx="52" ry="12" fill="url(#lumaFallbackShadow)" />
        <path
          d="M98 28 C134 26 164 52 168 86 C172 118 164 152 134 160 C118 164 106 154 98 154 C89 154 78 164 60 158 C34 150 28 118 33 88 C38 52 64 30 98 28 Z"
          fill="url(#lumaFallbackBody)"
        />
        {isClosed ? (
          <>
            <path d="M62 96 Q75 106 88 96" fill="none" stroke="#2f3f75" strokeWidth="4.5" strokeLinecap="round" />
            <path d="M112 96 Q125 106 138 96" fill="none" stroke="#2f3f75" strokeWidth="4.5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="75" cy="95" rx="16" ry={isSquint ? 12 : 21} fill="#fbfdff" />
            <ellipse cx="125" cy="95" rx="16" ry={isSquint ? 12 : 21} fill="#fbfdff" />
            <g transform={`translate(${pupilOffset.x}, ${pupilOffset.y})`}>
              <ellipse cx="75" cy="95" rx="8.5" ry={isSquint ? 7.5 : 11.5} fill="#0c1022" />
              <ellipse cx="125" cy="95" rx="8.5" ry={isSquint ? 7.5 : 11.5} fill="#0c1022" />
              <circle cx="71.5" cy="90" r="2.8" fill="#ffffff" />
              <circle cx="121.5" cy="90" r="2.8" fill="#ffffff" />
            </g>
          </>
        )}
      </motion.svg>
    </div>
  );
}

const STATE_LABELS = {
  [MASCOT_STATES.IDLE]: 'resting calmly',
  [MASCOT_STATES.WATCHING]: 'watching your cursor',
  [MASCOT_STATES.CURIOUS]: 'leaning in curiously',
  [MASCOT_STATES.HAPPY]: 'bouncing happily',
  [MASCOT_STATES.EXCITED]: 'excitedly bouncing',
  [MASCOT_STATES.SURPRISED]: 'surprised',
  [MASCOT_STATES.SHY]: 'feeling shy',
  [MASCOT_STATES.DIZZY]: 'feeling dizzy',
  [MASCOT_STATES.SLEEPING]: 'sleeping peacefully',
  [MASCOT_STATES.WAKING]: 'waking up',
  [MASCOT_STATES.PLAYFUL]: 'looking around playfully',
};

function resolvePositionStyle(position, zIndex) {
  const base = { zIndex };
  if (typeof position === 'object' && position !== null) {
    return {
      ...base,
      top: position.top ?? 'auto',
      right: position.right ?? 'auto',
      bottom: position.bottom ?? 'auto',
      left: position.left ?? 'auto',
    };
  }

  switch (position) {
    case 'bottom-left':
      return { ...base, bottom: 'max(14px, env(safe-area-inset-bottom, 0px))', left: 'max(14px, env(safe-area-inset-left, 0px))' };
    case 'top-right':
      return { ...base, top: 'max(14px, env(safe-area-inset-top, 0px))', right: 'max(14px, env(safe-area-inset-right, 0px))' };
    case 'top-left':
      return { ...base, top: 'max(14px, env(safe-area-inset-top, 0px))', left: 'max(14px, env(safe-area-inset-left, 0px))' };
    case 'inline':
      return { ...base, position: 'relative' };
    case 'bottom-right':
    default:
      return { ...base, bottom: 'max(14px, env(safe-area-inset-bottom, 0px))', right: 'max(14px, env(safe-area-inset-right, 0px))' };
  }
}

/**
 * Independent, reusable Living 3D Mascot component.
 * Renders transparently in its designated corner with no container/card chrome.
 */
const Mascot = forwardRef(function Mascot(
  {
    position = 'bottom-right',
    size = 190,
    mobileSize = 132,
    idleTimeout = 22000,
    animationSpeed = 1,
    enableCursorTracking = true,
    enableSound = true,
    enableInteractions = true,
    zIndex = 40,
    className = '',
    onStateChange,
  },
  ref
) {
  const containerRef = useRef(null);
  const [webglReady, setWebglReady] = useState(() => checkWebGLSupport());
  const [announcedState, setAnnouncedState] = useState('');

  const {
    runtimeRef,
    currentState,
    isRenderActive,
    reducedMotion,
    notifyState,
    forceState,
    handlers,
  } = useMascotController({
    containerRef,
    idleTimeout,
    animationSpeed,
    enableCursorTracking,
    enableSound,
    enableInteractions,
    onStateChange,
  });

  useImperativeHandle(
    ref,
    () => ({
      triggerState: forceState,
      getState: () => runtimeRef.current.state,
    }),
    [forceState, runtimeRef]
  );

  // Debounced live region updates for screen readers on key interactive state changes
  useEffect(() => {
    const announceable = new Set([
      MASCOT_STATES.HAPPY,
      MASCOT_STATES.EXCITED,
      MASCOT_STATES.SHY,
      MASCOT_STATES.DIZZY,
      MASCOT_STATES.SLEEPING,
      MASCOT_STATES.WAKING,
    ]);
    if (!announceable.has(currentState)) return undefined;
    const timer = window.setTimeout(() => {
      setAnnouncedState(`Mascot is ${STATE_LABELS[currentState] || currentState}`);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [currentState]);

  const positionStyle = useMemo(() => {
    const pos = resolvePositionStyle(position, zIndex);
    return {
      ...pos,
      '--luma-size-desktop': `${size}px`,
      '--luma-size-mobile': `${mobileSize}px`,
    };
  }, [mobileSize, position, size, zIndex]);

  const fallbackElement = (
    <MascotWebGLFallback
      currentState={currentState}
      runtimeRef={runtimeRef}
      reducedMotion={reducedMotion}
    />
  );

  return (
    <div
      ref={containerRef}
      className={`luma-mascot-root ${position === 'inline' ? 'luma-mascot-inline' : ''} ${className}`.trim()}
      style={positionStyle}
      data-mascot-state={currentState}
    >
      <div className="luma-mascot-stage" aria-hidden="true">
        {webglReady ? (
          <MascotErrorBoundary fallback={fallbackElement} onError={() => setWebglReady(false)}>
            <MascotScene
              runtimeRef={runtimeRef}
              active={isRenderActive}
              onStateNotify={notifyState}
              onWebGLFailure={() => setWebglReady(false)}
            />
          </MascotErrorBoundary>
        ) : (
          fallbackElement
        )}
      </div>

      {enableInteractions && (
        <button
          type="button"
          className="luma-mascot-hitbox"
          aria-label={`Interactive 3D mascot, currently ${STATE_LABELS[currentState] || currentState}. Tap or press Enter to interact.`}
          {...handlers}
        />
      )}

      <span className="luma-visually-hidden" aria-live="polite" aria-atomic="true">
        {announcedState}
      </span>
    </div>
  );
});

export default Mascot;
