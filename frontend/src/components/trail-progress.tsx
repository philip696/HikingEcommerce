// The checkout moment: a zigzag trail draws itself up an elevation
// profile to the summit (about 3.4 s). With reduced motion, the finished
// trail shows straight away (see globals.css).

const RIDGE =
  "M0 172 C60 166 110 150 160 128 C210 106 250 96 300 78 C350 60 410 44 470 28 C505 38 545 62 600 84 L600 200 L0 200 Z";
const FAR_RIDGE = "M0 150 C90 140 170 112 250 104 C330 96 380 70 430 62 C500 52 550 66 600 70 L600 200 L0 200 Z";
// Each leg climbs across the slope and turns on a rounded hairpin, like a real mountain trail.
const TRAIL =
  "M28 184 L212 165 Q244 160 212 154 L132 146 Q100 141 132 136 L316 121 Q348 116 316 111 L262 106 Q234 101 262 96 L388 84 Q416 79 390 74 L366 70 Q344 65 368 60 L432 52 Q452 48 470 30";

export function TrailProgress({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-4">
      <svg
        viewBox="0 0 600 200"
        className="w-full overflow-visible"
        role="img"
        aria-label="A trail climbing a mountain to the summit"
      >
        <path d={FAR_RIDGE} fill="var(--color-tint-3)" />
        <path d={RIDGE} fill="var(--color-sand)" />
        <line x1="0" y1="199.5" x2="600" y2="199.5" stroke="var(--color-hairline)" />
        <path
          d={TRAIL}
          pathLength={1}
          className="trail-line"
          style={{ ["--trail-length" as string]: 1 }}
          fill="none"
          stroke="var(--color-ink)"
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <g className="summit-marker">
          <circle cx="470" cy="30" r="11" fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth="2" />
          <circle cx="470" cy="30" r="5" fill="var(--color-copper)" />
        </g>
      </svg>
      <p className="text-center font-semibold" aria-live="polite">
        {label}
      </p>
    </div>
  );
}
