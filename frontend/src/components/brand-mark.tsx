import type { Brand } from "@/lib/types";

type Props = { brand: Brand; className?: string };

/**
 * The brand logo from logoUrl, or the brand name set as a text wordmark.
 * Decorative: every place that uses it shows the brand name next to it.
 */
export function BrandMark({ brand, className = "" }: Props) {
  if (brand.logoUrl) {
    return (
      <div className={`grid place-items-center rounded-tile bg-surface ${className}`}>
        <img src={brand.logoUrl} alt="" className="h-1/2 w-1/2 object-contain" />
      </div>
    );
  }
  return (
    <div className={`grid place-items-center rounded-tile bg-surface p-3 ${className}`} aria-hidden="true">
      <span className="text-center text-lg leading-tight font-semibold tracking-[-0.03em] text-ink">
        {brand.name}
      </span>
    </div>
  );
}
