import type { Brand } from "@/lib/types";

type Props = {
  brand: Brand;
  className?: string;
  /** Tile colour; on a surface panel use a stone or tint so the tile stays visible. */
  tone?: string;
};

/**
 * The brand logo from logoUrl, or the brand name set as a text wordmark.
 * Decorative: every place that uses it shows the brand name next to it.
 */
export function BrandMark({ brand, className = "", tone = "bg-surface" }: Props) {
  if (brand.logoUrl) {
    return (
      <div className={`grid place-items-center rounded-tile ${tone} ${className}`}>
        <img src={brand.logoUrl} alt="" className="h-1/2 w-1/2 object-contain" />
      </div>
    );
  }
  return (
    <div className={`grid place-items-center rounded-tile ${tone} p-3 ${className}`} aria-hidden="true">
      <span className="text-center text-lg leading-tight font-semibold tracking-[-0.03em] text-ink">
        {brand.name}
      </span>
    </div>
  );
}
