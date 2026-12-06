// Faint topographic rings, drawn once at module load so every render is identical.

function ring(cx: number, cy: number, radius: number, seed: number): string {
  const points: string[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble =
      1 + 0.09 * Math.sin(angle * 3 + seed) + 0.05 * Math.sin(angle * 5 + seed * 1.7);
    const x = cx + Math.cos(angle) * radius * 1.25 * wobble;
    const y = cy + Math.sin(angle) * radius * wobble;
    points.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return points.join(" ") + "Z";
}

const RINGS = Array.from({ length: 9 }, (_, i) => ring(330, 170, 26 + i * 30, 0.6 + i * 0.35));

export function ContourLines({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 420 340" aria-hidden="true" className={className} fill="none">
      {RINGS.map((d, i) => (
        <path key={i} d={d} stroke="var(--color-ink)" strokeOpacity={0.09 + (i % 3) * 0.02} strokeWidth="1.2" />
      ))}
    </svg>
  );
}
