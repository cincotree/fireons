const GRID = 5;

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: number): number {
  let value = state + 0x6d2b79f5;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return (value ^ (value >>> 14)) >>> 0;
}

export function glyphFor(seed: string) {
  const base = hashSeed(seed.toLowerCase());
  const hue = base % 360;
  const accent = (hue + 40 + (base >>> 9) % 80) % 360;
  const cells: boolean[][] = [];
  let state = base;
  for (let row = 0; row < GRID; row++) {
    const half: boolean[] = [];
    for (let column = 0; column < Math.ceil(GRID / 2); column++) {
      state = nextRandom(state);
      half.push(state % 100 < 55);
    }
    cells.push([...half, ...half.slice(0, Math.floor(GRID / 2)).reverse()]);
  }
  return { hue, accent, cells };
}

export default function Glyph({ seed, size = 32 }: { seed: string; size?: number }) {
  const { hue, accent, cells } = glyphFor(seed);
  const id = `glyph-${hue}-${accent}-${seed.length}`;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={`Profile glyph for ${seed}`}
      data-testid="profile-glyph"
      className="rounded-full flex-shrink-0"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`hsl(${hue} 70% 32%)`} />
          <stop offset="1" stopColor={`hsl(${accent} 75% 48%)`} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${id})`} />
      <g fill="rgba(255,255,255,0.92)">
        {cells.flatMap((row, rowIndex) =>
          row.map((on, columnIndex) =>
            on ? (
              <rect
                key={`${rowIndex}-${columnIndex}`}
                x={15 + columnIndex * 14}
                y={15 + rowIndex * 14}
                width="12"
                height="12"
                rx="3"
              />
            ) : null
          )
        )}
      </g>
    </svg>
  );
}
