import { useEffect, useState } from 'react';

// Decorative motion inside the cover of a trip, depending on its mood. It never leaves the cover:
// the programme and the figures stay on a plain background. Hidden from assistive technology.

export const AMBIENCE_LABELS = { vagues: 'Vagues', feuilles: 'Feuilles', neige: 'Neige', soleil: 'Soleil' };

const WINTER = [12, 1, 2];

export function ambienceFor(preferences) {
  const month = Number(preferences.start_date?.slice(5, 7));
  if (preferences.style === 'plage') return 'vagues';
  if (WINTER.includes(month)) return 'neige';
  if (preferences.style === 'nature') return 'feuilles';
  return 'soleil';
}

const STORAGE_KEY = 'runaway.ambiance';

export function useAmbiencePaused() {
  const [paused, setPaused] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'pause';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, paused ? 'pause' : 'on');
    } catch {
      /* storage unavailable */
    }
  }, [paused]);
  return [paused, setPaused];
}

// Stable pseudo-random values so particles keep their place between renders.
function seeded(index, salt) {
  const x = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function particles(count) {
  return Array.from({ length: count }, (_, i) => ({
    left: `${(seeded(i, 1) * 100).toFixed(2)}%`,
    size: seeded(i, 2),
    duration: seeded(i, 3),
    delay: seeded(i, 4),
    drift: seeded(i, 5) - 0.5,
    tone: i % 3,
  }));
}

const LEAVES = particles(12);
const FLAKES = particles(36);
const SPARKS = particles(9);

function Leaf() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 2C19 7 19.5 15.5 12 22 4.5 15.5 5 7 12 2Z" />
      <path d="M12 5v15M12 10l-3-2.5M12 14l3.2-2.6" className="leaf-vein" />
    </svg>
  );
}

function Particles({ items, kind, render }) {
  return (
    <div className={`ambience-particles ${kind}`}>
      {items.map((p, i) => (
        <span
          key={i}
          className={`particle tone-${p.tone}`}
          style={{
            left: p.left,
            '--size': p.size,
            '--duration': `${(kind === 'leaves' ? 13 : 10) + p.duration * 12}s`,
            '--delay': `${-p.delay * 24}s`,
            '--drift': `${p.drift * 160}px`,
          }}
        >
          <span className="particle-inner">{render(i)}</span>
        </span>
      ))}
    </div>
  );
}

const SPARK = (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" />
  </svg>
);

// « vagues » has no particle: the sea of the landscape moves by itself.
const LAYERS = {
  feuilles: [LEAVES, 'leaves', () => <Leaf />],
  neige: [FLAKES, 'snow', () => <i className="flake-dot" />],
  soleil: [SPARKS, 'sparks', () => SPARK],
};

export function Ambience({ mood }) {
  const layer = LAYERS[mood];
  return (
    <div className={`ambience ambience-${mood}`} aria-hidden="true">
      {layer && <Particles items={layer[0]} kind={layer[1]} render={layer[2]} />}
    </div>
  );
}
