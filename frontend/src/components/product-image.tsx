"use client";

import { useState } from "react";

import { tintFor } from "@/lib/format";

// Quiet line drawings for tiles without a photo, one per category.
const GLYPHS: Record<string, string> = {
  backpacks: "M20 24c0-7 5-12 12-12s12 5 12 12v22a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4Z M20 26h24 M25 34h14v9H25Z M28 12a4 4 0 0 1 8 0",
  footwear: "M12 42V26h12l4 6 14 4c4 1 8 3 8 6v2H12Z M12 46h38",
  shelter: "M8 48 32 16l24 32Z M32 16v32 M24 48l8-12 8 12",
  apparel: "M24 14l-12 6 4 10 6-3v23h20V27l6 3 4-10-12-6c-1 4-4 6-8 6s-7-2-8-6Z",
  cooking: "M16 28h32v12a8 8 0 0 1-8 8H24a8 8 0 0 1-8-8Z M48 32h6 M26 20c0-3 3-3 3-6 M35 20c0-3 3-3 3-6",
};
const FALLBACK = "M8 46 24 22l8 12 6-8 18 20Z";

type Props = {
  src?: string | null;
  alt: string;
  id: string;
  category?: string;
  className?: string;
  /** Extra classes for the photo, for example a hover zoom inside a tile. */
  imageClassName?: string;
};

export function ProductImage({ src, alt, id, category = "", className = "", imageClassName = "" }: Props) {
  const tint = tintFor(id);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && src !== failedSrc) {
    return (
      <div className={`overflow-hidden rounded-tile ${tint} ${className}`}>
        {/* Images come from the CloudFront domain or any scraped URL, so plain img.
            The whole product shows (contain), and multiply lets a white photo
            background take on the tile tint. */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
          className={`size-full object-contain p-[8%] mix-blend-multiply ${imageClassName}`}
        />
      </div>
    );
  }
  return (
    <div
      {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
      className={`grid place-items-center rounded-tile ${tint} ${className}`}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true" className="w-1/4 max-w-24 text-ink/30" fill="none">
        <path
          d={GLYPHS[category.toLowerCase()] ?? FALLBACK}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
