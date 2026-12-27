# Luma — Living 3D Website Mascot

An interactive, expressive 3D website companion built with **React**, **Three.js**, **React Three Fiber**, **Framer Motion**, and custom **GLSL** shaders.

## Features

- **Organic 3D Character**: Procedural asymmetrical twin-lobe blob geometry with a custom 4-stop cyan-to-blue-to-purple-to-pink GLSL shader, subsurface-scattering-inspired wrap glow, glossy clearcoat reflections, and dynamic ground shadow.
- **Natural Cursor Tracking**: Smooth damped-spring pupil tracking, head tilt, body orientation, directional stretch, and subtle anticipation impulses without unnecessary React re-renders.
- **11-State Expressive Animation Machine**: `idle`, `watching`, `curious`, `happy`, `excited`, `surprised`, `shy`, `dizzy`, `sleeping`, `waking`, and `playful` with priority-based interrupt protection and natural blinking.
- **Touch & Pointer Interactions**: Hover (`curious`), single tap (`happy`), double tap (`excited`), long press (`shy` → cute release pop), and rapid tapping (`dizzy`).
- **Idle Sleep & Wake Cycle**: Configurable inactivity timeout (`idleTimeout`, default `22000` ms) with slow breathing, closed eyes, and floating `Z` particles.
- **Performance & Accessibility**: Pauses rendering when offscreen (`IntersectionObserver`) or tab-hidden, respects `prefers-reduced-motion`, includes keyboard support + screen-reader live region, and falls back gracefully to an interactive Framer Motion SVG mascot when WebGL is unavailable.

## Usage

```jsx
import Mascot from './mascot/Mascot';

function App() {
  return (
    <Mascot
      position="bottom-right"
      size={190}
      mobileSize={132}
      idleTimeout={22000}
      animationSpeed={1}
      enableCursorTracking={true}
      enableSound={true}
      enableInteractions={true}
    />
  );
}
```

## Development

```bash
npm install
npm run dev
npm run build
```
