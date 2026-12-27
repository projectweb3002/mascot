import React, { useRef, useState } from 'react';
import Mascot from './mascot/Mascot';
import { MASCOT_STATES } from './mascot/MascotAnimations';

const STATE_LIST = Object.values(MASCOT_STATES);

export default function App() {
  const mascotRef = useRef(null);

  const [liveState, setLiveState] = useState(MASCOT_STATES.IDLE);
  const [position, setPosition] = useState('bottom-right');
  const [size, setSize] = useState(192);
  const [mobileSize, setMobileSize] = useState(134);
  const [idleTimeoutSec, setIdleTimeoutSec] = useState(22);
  const [animationSpeed, setAnimationSpeed] = useState(1.0);
  const [enableCursorTracking, setEnableCursorTracking] = useState(true);
  const [enableSound, setEnableSound] = useState(true);
  const [enableInteractions, setEnableInteractions] = useState(true);
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail('');
  };

  return (
    <div className="site-shell">
      <header className="site-header">
        <a className="brand-mark" href="#top">
          luma
        </a>
        <nav className="site-nav" aria-label="Primary">
          <a href="#personality">Personality</a>
          <a href="#controls">Playground</a>
          <a href="#early-access">Access</a>
        </nav>
      </header>

      <main id="top" className="site-main">
        <section className="hero-section">
          <p className="hero-eyebrow">Real-time WebGL Companion</p>
          <h1 className="hero-title">A living 3D mascot that feels soft, curious, and present.</h1>
          <p className="hero-lead">
            Move your pointer anywhere on the page to watch Luma track you with spring-driven physics,
            volume-preserving squash and stretch, and custom subsurface-scattering shaders.
          </p>

          <div className="hero-actions">
            <a className="btn-primary" href="#controls">
              Configure Companion
            </a>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => mascotRef.current?.triggerState(MASCOT_STATES.EXCITED)}
            >
              Say Hello
            </button>
          </div>
        </section>

        <section id="personality" className="interactions-section" aria-labelledby="personality-heading">
          <div className="section-intro">
            <h2 id="personality-heading">Built for natural play</h2>
            <p>
              Try hovering, tapping, double-tapping, holding a long press, or tapping repeatedly on the
              character in the corner. Leave the page untouched to watch it drift off to sleep.
            </p>
          </div>

          <dl className="gesture-list">
            <div className="gesture-item">
              <dt>Hover</dt>
              <dd>Leans gently forward, widens one eye curiously, and focuses directly on your pointer.</dd>
            </div>
            <div className="gesture-item">
              <dt>Single Tap</dt>
              <dd>Compresses with soft jelly inertia and springs upward into a bright happy bounce.</dd>
            </div>
            <div className="gesture-item">
              <dt>Double Tap</dt>
              <dd>Launches into two energetic hops with enlarged pupils and cheerful wiggle follow-through.</dd>
            </div>
            <div className="gesture-item">
              <dt>Long Press</dt>
              <dd>Shrinks bashfully with half-lidded eyes and rosy cheeks, then pops back on release.</dd>
            </div>
            <div className="gesture-item">
              <dt>Rapid Tapping</dt>
              <dd>Gets playfully dizzy with wobbly secondary motion and counter-rotating crossed pupils.</dd>
            </div>
            <div className="gesture-item">
              <dt>Idle Sleep &amp; Wake</dt>
              <dd>Settles down after inactivity with slow breathing and floating Zs, waking startled on input.</dd>
            </div>
          </dl>
        </section>

        <section id="controls" className="playground-section" aria-labelledby="controls-heading">
          <div className="playground-header">
            <div>
              <h2 id="controls-heading">Live Configuration &amp; State Inspector</h2>
              <p>Tune placement, size, idle sleep duration, tracking, and audio in real time.</p>
            </div>
            <div className="state-readout" aria-live="polite">
              <span className="state-readout-label">Active State</span>
              <strong id="mascot-active-state" className="state-readout-value">
                {liveState}
              </strong>
            </div>
          </div>

          <div className="playground-grid">
            <div className="control-group">
              <label htmlFor="pos-select">Position</label>
              <select
                id="pos-select"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
              >
                <option value="bottom-right">Bottom Right (Default)</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-right">Top Right</option>
                <option value="top-left">Top Left</option>
              </select>

              <label htmlFor="size-range">
                Desktop Size <span>{size}px</span>
              </label>
              <input
                id="size-range"
                type="range"
                min="150"
                max="220"
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
              />

              <label htmlFor="mobile-size-range">
                Mobile Size <span>{mobileSize}px</span>
              </label>
              <input
                id="mobile-size-range"
                type="range"
                min="110"
                max="150"
                value={mobileSize}
                onChange={(e) => setMobileSize(Number(e.target.value))}
              />
            </div>

            <div className="control-group">
              <label htmlFor="idle-range">
                Sleep Timeout <span>{idleTimeoutSec}s</span>
              </label>
              <input
                id="idle-range"
                type="range"
                min="5"
                max="40"
                value={idleTimeoutSec}
                onChange={(e) => setIdleTimeoutSec(Number(e.target.value))}
              />

              <label htmlFor="speed-range">
                Animation Speed <span>{animationSpeed.toFixed(1)}x</span>
              </label>
              <input
                id="speed-range"
                type="range"
                min="0.5"
                max="1.8"
                step="0.1"
                value={animationSpeed}
                onChange={(e) => setAnimationSpeed(Number(e.target.value))}
              />

              <div className="toggle-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={enableCursorTracking}
                    onChange={(e) => setEnableCursorTracking(e.target.checked)}
                  />
                  Cursor Tracking
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={enableSound}
                    onChange={(e) => setEnableSound(e.target.checked)}
                  />
                  Soft Sound Effects
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={enableInteractions}
                    onChange={(e) => setEnableInteractions(e.target.checked)}
                  />
                  Pointer Interactions
                </label>
              </div>
            </div>
          </div>

          <div className="state-triggers">
            <span className="trigger-label">Preview Expression State:</span>
            <div className="trigger-buttons">
              {STATE_LIST.map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`trigger-btn ${liveState === st ? 'is-active' : ''}`}
                  onClick={() => mascotRef.current?.triggerState(st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section id="early-access" className="footer-cta" aria-labelledby="cta-heading">
          <h2 id="cta-heading">Unobtrusive by design</h2>
          <p>
            Even near bottom-right forms and buttons, the mascot stays compact and transparent without
            blocking page controls.
          </p>
          <form className="access-form" onSubmit={handleSubmit}>
            <label htmlFor="demo-email" className="luma-visually-hidden">
              Email address
            </label>
            <input
              id="demo-email"
              type="email"
              placeholder="you@studio.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <button type="submit" className="btn-primary">
              Notify Me
            </button>
          </form>
          {subscribed && (
            <p className="form-confirmation" role="status">
              Thanks! Form interaction verified cleanly alongside the fixed mascot.
            </p>
          )}
        </section>
      </main>

      <Mascot
        ref={mascotRef}
        position={position}
        size={size}
        mobileSize={mobileSize}
        idleTimeout={idleTimeoutSec * 1000}
        animationSpeed={animationSpeed}
        enableCursorTracking={enableCursorTracking}
        enableSound={enableSound}
        enableInteractions={enableInteractions}
        onStateChange={setLiveState}
      />
    </div>
  );
}
