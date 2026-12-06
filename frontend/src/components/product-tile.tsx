import Link from "next/link";

import { LOW_STOCK, formatPrice } from "@/lib/format";
import type { Product } from "@/lib/types";

import { ProductImage } from "./product-image";
import { RatingSummary } from "./stars";

type Props = { product: Product; brandName: string };

// Only real data: the first of these specs the product has, as one short line.
const SPEC_KEYS = ["Volume", "Weight", "Material"] as const;

function specLine(specs: Record<string, string>): string | null {
  const entries = Object.entries(specs ?? {});
  for (const key of SPEC_KEYS) {
    const hit = entries.find(([name, value]) => name.toLowerCase() === key.toLowerCase() && value.trim());
    if (hit) return `${hit[0]} ${hit[1]}`;
  }
  return null;
}

export function ProductTile({ product, brandName }: Props) {
  const spec = specLine(product.specs);
  const lowStock = product.stock > 0 && product.stock <= LOW_STOCK;
  return (
    <article className="group relative flex flex-col gap-3 rounded-tile has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ink">
      <ProductImage
        src={product.images[0]}
        alt=""
        id={product.productID}
        category={product.category}
        className="aspect-square w-full"
        imageClassName="transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
      />
      <div className="flex flex-col gap-0.5">
        <p className="text-sm text-muted">{brandName}</p>
        <h3 className="text-base font-semibold tracking-[-0.01em]">
          <Link
            href={`/products/${encodeURIComponent(product.productID)}`}
            className="after:absolute after:inset-0 after:rounded-tile focus-visible:outline-none group-hover:underline group-hover:underline-offset-4"
          >
            {product.name}
          </Link>
        </h3>
        {spec && <p className="text-sm text-muted">{spec}</p>}
        <p className="tabular font-semibold">{formatPrice(product.priceCents)}</p>
        <RatingSummary rating={product.avgRating} count={product.reviewCount} />
        {lowStock && <p className="text-sm font-semibold text-copper-text">Only {product.stock} left</p>}
      </div>
    </article>
  );
}

type GridProps = { products: Product[]; brandNames: Record<string, string> };

export function ProductGrid({ products, brandNames }: GridProps) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.productID}>
          <ProductTile product={product} brandName={brandNames[product.brandId] ?? ""} />
        </li>
      ))}
    </ul>
  );
}
