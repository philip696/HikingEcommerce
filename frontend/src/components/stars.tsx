const STAR = "M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8Z";

type Props = { rating: number; size?: "sm" | "md" };

/** Pine for filled stars (rating rounded to the nearest star), hairline outline for empty. */
export function Stars({ rating, size = "sm" }: Props) {
  const box = size === "sm" ? "size-3.5" : "size-5";
  const filled = Math.round(Math.max(0, Math.min(5, rating)));
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((index) => (
        <svg key={index} viewBox="0 0 20 20" className={box}>
          <path
            d={STAR}
            fill={index < filled ? "var(--color-pine)" : "none"}
            stroke={index < filled ? "var(--color-pine)" : "var(--color-hairline)"}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </span>
  );
}

export function RatingSummary({ rating, count }: { rating: number; count: number }) {
  if (count === 0) return <span className="text-sm text-muted">No reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted">
      <Stars rating={rating} />
      <span className="sr-only">Rated {rating.toFixed(1)} out of 5,</span>
      <span className="tabular">
        {rating.toFixed(1)} ({count})
      </span>
    </span>
  );
}
